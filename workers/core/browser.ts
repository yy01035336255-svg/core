// متصفح الإيجنت — المسار اللي بيشغّل المتصفح الحقيقي وبيحفظ سجله.
//
// ليه هنا وليس في الصفحة: توكن GitHub بتاع التشغيل لازم يفضل على السيرفر.
// الصفحة بتبعت الأمر بجلسة المنصة بس (توكن فايربيس)، والـworker هو اللي
// بينادي GitHub بالتوكن اللي في أسراره (GH_TOKEN). المتصفح مابيشوفش أي توكن.
//
// المسارات:
//   POST /browser/run     (جلسة صاحب المنصة)  → يشغّل مهمة ويرجّع {id}
//   POST /browser/step    (مفتاح تشغيل x-run-key) → المنفّذ بيبعت الخطوات والصور
//   GET  /browser/run?id= (جلسة صاحب المنصة)  → حالة التشغيل وخطواته
//   GET  /browser/shot?run=&i= (جلسة صاحب المنصة) → صورة خطوة
//
// الخصوصية: كل حاجة في Firestore تحت مستندات مالكها، وبتتمسح بعد ساعة
// (browserCleanup من الـcron). مفيش أي صورة أو نص بيتكتب في المستودع العام.

import { json, preflight, readJson, CORS } from "../_shared/http.ts";
import { fsJson } from "../_shared/firebase.ts";
import { putDoc, queryEq, nowISO } from "../_shared/db.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";

const REPO = "yy01035336255-svg/core";
const DISPATCH = "https://api.github.com/repos/" + REPO + "/dispatches";
const MAX_STEPS = 25;
const TTL_MS = 60 * 60 * 1000;          // ساعة وبعدها يتشال
const RUNS = "browser_runs";
const SHOTS = "browser_shots";
const MAX_SHOT_BYTES = 400 * 1024;      // الصورة الواحدة (base64)
const PER_HOUR = 30;

const ALLOWED = ["goto", "click", "type", "press", "read", "extract", "scroll", "wait", "select", "back", "shot", "upload"];

/* مواقع حساسة: الخطوة بتتقفل في المنفّذ إلا لو المستر أكّد */
const DENY_HOSTS = [
  "paypal.com", "stripe.com", "paymob.com", "fawry.com", "instapay",
  "binance.com", "coinbase.com", "bybit.com", "okx.com", "kraken.com",
  "nbe.com.eg", "banquemisr.com", "cibeg.com", "qnb.com.eg", "hsbc.com.eg",
  "alexbank.com", "aaib.com", "misrbank.com", "gov.eg", "moi.gov.eg", "eta.gov.eg",
  "nid.gov.eg", "bank", "wallet",
];

export interface BrowserCtx {
  uid: string;
  ip: string;
  user?: { uid: string; email: string; emailVerified: boolean } | null;
}

function randomKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function runId(): string {
  return "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

function denied(url: string): boolean {
  const host = hostOf(url);
  if (!host) return true;
  return DENY_HOSTS.some((d) => host === d || host.endsWith("." + d) || host.indexOf(d) > -1);
}

function cleanUrl(raw: unknown): string {
  let url = String(raw || "").trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  /* new URL بيتعامل مع المسافات والحروف العربية بالتشفير الصح */
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/* ---------- التحقق من المهمة ---------- */

function normalizeSteps(raw: unknown): { steps: any[] } | { error: string } {
  if (!Array.isArray(raw) || !raw.length) return { error: "مفيش خطوات" };
  if (raw.length > MAX_STEPS) return { error: "أكتر من " + MAX_STEPS + " خطوة" };
  const steps: any[] = [];
  for (const item of raw) {
    const step = (item && typeof item === "object") ? item as Record<string, any> : null;
    if (!step) return { error: "خطوة مش مفهومة" };
    const type = String(step.type || "");
    if (ALLOWED.indexOf(type) === -1) return { error: "نوع خطوة غير مسموح: " + type };
    if (type === "goto" || type === "upload") {
      const url = cleanUrl(step.url);
      if (!url) return { error: "رابط غير صالح في خطوة " + type };
      steps.push({ type, url });
      continue;
    }
    if (type === "type") {
      const value = String(step.value || "");
      if (value.length > 500) return { error: "النص المكتوب طويل" };
      steps.push({ type, text: String(step.text || "").slice(0, 120), value, submit: step.submit === true });
      continue;
    }
    if (type === "click") {
      const text = String(step.text || "").slice(0, 160);
      const selector = String(step.selector || "").slice(0, 160);
      if (!text && !selector) return { error: "خطوة دوس محتاجة اسم أو محدد" };
      steps.push({ type, text, selector });
      continue;
    }
    if (type === "read") { steps.push({ type, selector: String(step.selector || "").slice(0, 160) }); continue; }
    if (type === "extract") { steps.push({ type, selector: String(step.selector || "").slice(0, 160), limit: Math.min(Number(step.limit) || 30, 60) }); continue; }
    if (type === "scroll") { steps.push({ type, dir: step.dir === "up" ? "up" : "down" }); continue; }
    if (type === "wait") { steps.push({ type, ms: Math.min(Math.max(Number(step.ms) || 1000, 200), 5000) }); continue; }
    if (type === "select") { steps.push({ type, text: String(step.text || "").slice(0, 120), value: String(step.value || "").slice(0, 200) }); continue; }
    if (type === "press") { steps.push({ type, key: String(step.key || "Enter").slice(0, 20) }); continue; }
    steps.push({ type });
  }
  return { steps };
}

/* ---------- POST /browser/run ---------- */

export async function browserRun(req: Request, env: any, ctx: BrowserCtx): Promise<Response> {
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const limit = await hit(env, { scope: "browser_run", id: ctx.uid, windowSec: 3600, max: PER_HOUR });
  if (!limit.allowed) return tooMany(limit.retryAfter);

  const token = String(env.GH_TOKEN || "").trim();
  if (!token) return json({ error: "server_token_missing", message: "توكن التشغيل مش متظبط على السيرفر." }, 503);

  const body = await readJson(req);
  const checked = normalizeSteps(body.steps);
  if ("error" in checked) return json({ error: "bad_steps", message: checked.error }, 400);

  const id = runId();
  const key = randomKey();
  const confirm = body.confirm === true;
  const command = String(body.command || "").slice(0, 500);
  const title = String(body.title || "أمر مستر يوسف").slice(0, 120);

  /* المواقع الحساسة: لازم تأكيد صريح قبل ما المهمة تروح للمنفّذ أصلًا */
  if (!confirm) {
    const risky = checked.steps.find((s) => (s.type === "goto" || s.type === "upload") && denied(String(s.url || "")));
    if (risky) {
      return json({
        error: "needs_confirm",
        message: "الموقع ده حساس (" + hostOf(String(risky.url)) + ") — محتاج تأكيدك الأول.",
        host: hostOf(String(risky.url)),
      }, 409);
    }
  }

  const at = nowISO();
  await putDoc(env, RUNS, id, {
    owner: ctx.uid,
    title,
    command,
    confirm,
    status: "queued",
    plan: checked.steps,
    steps: [],
    done: false,
    ok: false,
    note: "",
    url: "",
    finalText: "",
    keyHash: key,
    at,
    expiresAt: Date.now() + TTL_MS,
  });

  const job = { id, key, worker: new URL(req.url).origin, title, command, confirm, steps: checked.steps };
  const res = await fetch(DISPATCH, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "core-worker",
    },
    body: JSON.stringify({ event_type: "browser-job", client_payload: { job } }),
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);

  if (!res || !res.ok) {
    await putDoc(env, RUNS, id, { owner: ctx.uid, status: "failed", plan: checked.steps, steps: [], done: true, ok: false, note: "تشغيل المنفّذ فشل (GitHub " + (res ? res.status : "timeout") + ")", at, expiresAt: Date.now() + TTL_MS });
    return json({ error: "dispatch_failed", message: "مش قادر أشغّل المنفّذ دلوقتي. جرّب تاني بعد شوية." }, 502);
  }

  return json({ id, steps: checked.steps.length });
}

/* ---------- POST /browser/step (المنفّذ) ---------- */

export async function browserStep(req: Request, env: any): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const key = String(req.headers.get("x-run-key") || "").trim();
  const body = await readJson(req);
  const id = String(body.runId || "").trim();
  if (!key || !id) return json({ error: "missing_run" }, 400);

  const rows = await queryEq(env, RUNS, "keyHash", key, { limit: 1 });
  const run = rows.find((r) => r && r.id === id) || rows[0];
  if (!run || String(run.keyHash || "") !== key) return json({ error: "bad_key" }, 403);

  const out = body.out && typeof body.out === "object" ? body.out : {};
  const steps = Array.isArray(out.steps) ? out.steps.slice(0, MAX_STEPS + 2).map((s: any) => ({
    i: Number(s.i) || 0,
    type: String(s.type || ""),
    label: String(s.label || "").slice(0, 200),
    ok: s.ok === true,
    blocked: s.blocked === true,
    ms: Number(s.ms) || 0,
    note: String(s.note || "").slice(0, 400),
    text: String(s.text || "").slice(0, 4000),
    shot: s.shot ? String(s.shot) : "",
  })) : [];

  await putDoc(env, RUNS, id, {
    owner: run.owner,
    title: run.title,
    command: run.command,
    confirm: run.confirm === true,
    status: out.done ? (out.ok ? "done" : "stopped") : "running",
    plan: Array.isArray(run.plan) ? run.plan : [],
    steps,
    done: out.done === true,
    ok: out.ok === true,
    note: String(out.note || "").slice(0, 400),
    url: String(out.url || "").slice(0, 400),
    finalText: String(out.finalText || "").slice(0, 4000),
    keyHash: run.keyHash,
    at: run.at,
    startedAt: String(out.startedAt || ""),
    finishedAt: String(out.finishedAt || ""),
    ms: Number(out.ms) || 0,
    expiresAt: Number(run.expiresAt) || Date.now() + TTL_MS,
  });

  /* الصور: كل صورة في مستند لوحدها عشان حجم المستند يفضل صغير */
  const shots = Array.isArray(body.shots) ? body.shots.slice(0, MAX_STEPS + 2) : [];
  for (const shot of shots) {
    const index = Number(shot && shot.i);
    const b64 = String((shot && shot.b64) || "");
    if (!Number.isFinite(index) || !b64) continue;
    if (b64.length > MAX_SHOT_BYTES) continue;
    await putDoc(env, SHOTS, id + "_" + index, {
      runId: id,
      i: index,
      owner: run.owner,
      b64,
      at: nowISO(),
      expiresAt: Number(run.expiresAt) || Date.now() + TTL_MS,
    });
  }

  return json({ ok: true });
}

/* ---------- GET /browser/run?id= ---------- */

export async function browserGet(env: any, url: URL, ctx: BrowserCtx): Promise<Response> {
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return json({ error: "missing_id" }, 400);

  const res = await fsJson(env, "/" + RUNS + "/" + encodeURIComponent(id), { method: "GET" }).catch(() => null);
  const row = res && res.fields ? docRow(res) : null;
  if (!row || row.owner !== ctx.uid) return json({ error: "not_found" }, 404);

  return json({
    id,
    title: row.title || "",
    command: row.command || "",
    status: row.status || "",
    done: row.done === true,
    ok: row.ok === true,
    note: row.note || "",
    url: row.url || "",
    finalText: row.finalText || "",
    steps: Array.isArray(row.steps) ? row.steps : [],
    plan: Array.isArray(row.plan) ? row.plan : [],
    ms: Number(row.ms) || 0,
  });
}

/* ---------- GET /browser/shot?run=&i= ---------- */

export async function browserShot(env: any, url: URL, ctx: BrowserCtx): Promise<Response> {
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const run = String(url.searchParams.get("run") || "").trim();
  const index = Number(url.searchParams.get("i"));
  if (!run || !Number.isFinite(index)) return json({ error: "missing_args" }, 400);

  const res = await fsJson(env, "/" + SHOTS + "/" + encodeURIComponent(run + "_" + index), { method: "GET" }).catch(() => null);
  const row = res && res.fields ? docRow(res) : null;
  if (!row || row.owner !== ctx.uid || !row.b64) return json({ error: "not_found" }, 404);

  const bin = atob(String(row.b64));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    status: 200,
    headers: { ...CORS, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" },
  });
}

/* ---------- تنضيف: كل حاجة أقدم من ساعة ---------- */

export async function browserCleanup(env: any): Promise<number> {
  const cutoff = Date.now() - TTL_MS;
  let removed = 0;
  const runs = await queryEq(env, RUNS, "owner", String(env.OWNER_APP_UID || ""), { limit: 50 }).catch(() => []);
  for (const row of runs) {
    if (Number(row.expiresAt || 0) > cutoff) continue;
    const shots = await queryEq(env, SHOTS, "runId", String(row.id || ""), { limit: 60 }).catch(() => []);
    for (const shot of shots) {
      await fsJson(env, "/" + SHOTS + "/" + encodeURIComponent(String(shot.id || "")), { method: "DELETE" }).catch(() => null);
    }
    await fsJson(env, "/" + RUNS + "/" + encodeURIComponent(String(row.id || "")), { method: "DELETE" }).catch(() => null);
    removed += 1;
  }
  return removed;
}

/* تحويل مستند Firestore لصف عادي */
function docRow(doc: any): Record<string, any> {
  const out: Record<string, any> = {};
  const name = String(doc.name || "");
  out.id = name.slice(name.lastIndexOf("/") + 1);
  const fields = doc.fields || {};
  for (const key of Object.keys(fields)) out[key] = fromValue(fields[key]);
  return out;
}

function fromValue(value: any): any {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("nullValue" in value) return null;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(fromValue);
  if ("mapValue" in value) {
    const obj: Record<string, any> = {};
    const fields = value.mapValue.fields || {};
    for (const key of Object.keys(fields)) obj[key] = fromValue(fields[key]);
    return obj;
  }
  return null;
}
