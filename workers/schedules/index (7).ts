// Worker: الجدولة — إنشاء ومتابعة الجداول الزمنية + tick بيحط المهام في الطابور.
// منقول من النسخة المنشورة على Supabase (schedules)، بنفس الحساب والسلوك.

import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { listDocs, createDoc, patchDoc, deleteDoc, getDoc } from "../_shared/fsquery.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";

interface Env extends FirebaseEnv {
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
  OWNER_APP_UID?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-runner",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

function appUserId(env: Env, user: FirebaseUser): string {
  const owner = (env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return env.OWNER_APP_UID;
  return user.uid;
}

const KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];

function cleanUrl(value: unknown): string {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  return raw;
}

function cleanTime(value: unknown): string {
  const raw = String(value || "09:00").trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : "09:00";
}

const CAIRO_OFFSET_MINUTES = 120;

function nextRunAt(every: string, atTime: string, weekday: number, from = new Date()): string {
  const [hour, minute] = atTime.split(":").map(Number);
  const local = new Date(from.getTime() + CAIRO_OFFSET_MINUTES * 60000);
  const candidate = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, minute, 0));
  let next = new Date(candidate.getTime() - CAIRO_OFFSET_MINUTES * 60000);

  if (every === "hourly") {
    const hourly = new Date(from.getTime());
    hourly.setUTCMinutes(minute, 0, 0);
    if (hourly.getTime() <= from.getTime()) hourly.setUTCHours(hourly.getUTCHours() + 1);
    return hourly.toISOString();
  }

  if (every === "weekly") {
    const targetDay = Number.isFinite(weekday) ? weekday : 0;
    let guard = 0;
    while ((local.getUTCDay() !== targetDay || next.getTime() <= from.getTime()) && guard < 14) {
      next = new Date(next.getTime() + 86400000);
      guard++;
      const check = new Date(next.getTime() + CAIRO_OFFSET_MINUTES * 60000);
      if (check.getUTCDay() === targetDay && next.getTime() > from.getTime()) break;
    }
    return next.toISOString();
  }

  if (next.getTime() <= from.getTime()) next = new Date(next.getTime() + 86400000);
  return next.toISOString();
}

async function runnerToken(env: Env): Promise<string> {
  const row = await getDoc(env, "job_runner_secret", "1");
  return row ? String(row.token || "") : "";
}

async function tick(env: Env): Promise<{ due: number; fired: number }> {
  const now = new Date().toISOString();
  const all = await listDocs(env, "tool_schedules", { where: { enabled: true }, max: 200 });
  const rows = all.filter((r) => String(r.next_run || "") <= now).slice(0, 10);
  let fired = 0;

  for (const row of rows) {
    const params = row.params && typeof row.params === "object" ? row.params : {};
    const url = cleanUrl((params as Record<string, unknown>).url);
    if (url) {
      await createDoc(env, "job_queue", {
        user_id: row.user_id,
        kind: row.kind,
        params: { url, schedule_id: row.id },
        status: "queued",
        created_at: new Date().toISOString(),
      });
      fired++;
    }
    const next = nextRunAt(String(row.every || "daily"), String(row.at_time || "09:00"), Number(row.weekday || 0), new Date());
    await patchDoc(env, "tool_schedules", String(row.id), { last_run: now, next_run: next });
  }

  return { due: rows.length, fired };
}

export async function schedules(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, any> = {};
  try { body = await req.json() as Record<string, any>; } catch { body = {}; }
  const action = String(body.action || "");

  if (action === "tick") {
    try {
      const header = (req.headers.get("x-runner") || "").trim();
      const expected = await runnerToken(env);
      if (!header || !expected || header !== expected) return json({ error: "forbidden" }, 403);
      const result = await tick(env);
      return json({ ok: true, ...result });
    } catch (error) {
      return json({ error: "tick_failed", detail: String((error as Error)?.message || error).slice(0, 200) }, 500);
    }
  }

  const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
  if (!user) return json({ error: "sign_in_required" }, 401);
  const me = appUserId(env, user);

  if (action === "create") {
    const kind = String(body.kind || "fetch_page");
    if (KINDS.indexOf(kind) === -1) return json({ error: "unknown_kind", kinds: KINDS }, 400);
    const url = cleanUrl(body.url);
    if (!url) return json({ error: "bad_url" }, 400);
    const every = ["hourly", "daily", "weekly"].indexOf(String(body.every)) > -1 ? String(body.every) : "daily";
    const atTime = cleanTime(body.at_time);
    const weekday = Math.min(Math.max(Number(body.weekday || 0), 0), 6);
    const next = nextRunAt(every, atTime, weekday, new Date());
    const row = await createDoc(env, "tool_schedules", {
      user_id: me, kind, params: { url }, every, at_time: atTime, weekday, enabled: true,
      next_run: next, created_at: new Date().toISOString(),
    });
    return json({ ok: true, schedule: row }, 201);
  }

  if (action === "list") {
    const rows = await listDocs(env, "tool_schedules", { where: { user_id: me }, order: { field: "created_at", desc: true }, limit: 40 });
    return json({ ok: true, schedules: rows });
  }

  if (action === "toggle") {
    const id = String(body.id || "");
    if (!id) return json({ error: "missing_id" }, 400);
    const row = await getDoc(env, "tool_schedules", id);
    if (!row || row.user_id !== me) return json({ error: "not_found" }, 404);
    const patch: Record<string, unknown> = { enabled: body.enabled === true };
    if (body.enabled === true) {
      patch.next_run = nextRunAt(String(body.every || "daily"), String(body.at_time || "09:00"), Number(body.weekday || 0), new Date());
    }
    await patchDoc(env, "tool_schedules", id, patch);
    return json({ ok: true, schedule: { ...row, ...patch } });
  }

  if (action === "delete") {
    const id = String(body.id || "");
    if (!id) return json({ error: "missing_id" }, 400);
    const row = await getDoc(env, "tool_schedules", id);
    if (!row || row.user_id !== me) return json({ error: "not_found" }, 404);
    await deleteDoc(env, "tool_schedules", id);
    return json({ ok: true, deleted: id });
  }

  return json({ error: "unknown_action" }, 400);
}
