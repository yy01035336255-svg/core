// الجدولة — أداة بتتكرر (كل ساعة/يوم/أسبوع) على ميعاد بتوقيت القاهرة.
// الـcron بينده tickSchedules كل دقيقة: بتحوّل المستحق لمهمة في الطابور وتحدّد الميعاد الجاي.

import { json, preflight, readJson } from "../_shared/http.ts";
import { safeUrl } from "../_shared/net.ts";
import { createDoc, patchDoc, deleteDoc } from "../_shared/fsquery.ts";
import { queryEq, queryFieldLte, sortBy, nowISO } from "../_shared/db.ts";
import { nextRun } from "../_shared/cairo.ts";

const KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];
const EVERY = ["hourly", "daily", "weekly"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface SchCtx { uid: string; ip: string }

/** المستحق دلوقتي → مهمة في الطابور + الميعاد الجاي */
export async function tickSchedules(env: any): Promise<number> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  /* المسار الرخيص: المستحق بس. استعلام نطاق على حقل واحد (next_run) — من غير
     فهرس مركّب، وبيرجّع اللي وقته جه بدل ما نقرا كل الجدولات المفعّلة كل دقيقة. */
  let rows: Record<string, any>[] = [];
  try {
    rows = await queryFieldLte(env, "tool_schedules", "next_run", nowIso, { limit: 200 });
  } catch {
    /* الاستعلام وقع؟ منسيبش الجدولة تتعطل — نرجع للمسحة القديمة. */
    rows = await queryEq(env, "tool_schedules", "enabled", true, { limit: 200 });
  }

  /* مرة كل ساعة: مسحة كاملة بتصلّح أي جدولة مفعّلة من غير next_run (مش هتظهر
     في استعلام النطاق أبدًا)، فمفيش جدولة بتتوه. */
  if (new Date(now).getUTCMinutes() === 0) {
    try {
      const all = await queryEq(env, "tool_schedules", "enabled", true, { limit: 200 });
      let fixed = 0;
      for (const row of all) {
        const id = String(row.id || "");
        if (!id || fixed >= 25) continue;
        if (Number.isFinite(Date.parse(String(row.next_run || "")))) continue;
        const every = EVERY.indexOf(String(row.every)) !== -1 ? String(row.every) : "daily";
        const at = TIME.test(String(row.at_time)) ? String(row.at_time) : "09:00";
        try {
          await patchDoc(env, "tool_schedules", id, { next_run: nextRun(now, every, at, Number(row.weekday)) });
          fixed++;
        } catch { /* نحاول في الساعة الجاية */ }
      }
    } catch { /* المسحة مش حرجة */ }
  }

  let fired = 0;
  for (const row of rows) {
    const id = String(row.id || "");
    if (!id) continue;
    /* استعلام النطاق مش بيفلتر على enabled — أي جدولة متقفلة بتتخطى هنا */
    if (row && row.enabled === false) continue;
    const due = Date.parse(String(row.next_run || ""));
    if (Number.isFinite(due) && due > now) continue;
    const url = safeUrl(row.params && row.params.url);
    const kind = KINDS.indexOf(String(row.kind)) !== -1 ? String(row.kind) : "";
    const every = EVERY.indexOf(String(row.every)) !== -1 ? String(row.every) : "daily";
    if (url && kind) {
      try {
        await createDoc(env, "job_queue", {
          user_id: String(row.user_id || ""), kind, params: { url },
          status: "queued", created_at: nowISO(), from_schedule: id,
        });
        fired++;
      } catch { /* لو الطابور وقع، بنأجّل للدورة الجاية */ }
    }
    const at = TIME.test(String(row.at_time)) ? String(row.at_time) : "09:00";
    await patchDoc(env, "tool_schedules", id, {
      last_run: nowISO(),
      next_run: nextRun(now + 30000, every, at, Number(row.weekday)),
    });
  }
  return fired;
}

export default async function schedules(req: Request, env: any, ctx: SchCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const body = await readJson(req);
  const action = String(body.action || "");

  if (action === "list") {
    const rows = sortBy(await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 }), "created_at", true);
    return json({ ok: true, schedules: rows });
  }

  if (action === "create") {
    const kind = String(body.kind || "probe_url");
    if (KINDS.indexOf(kind) === -1) return json({ error: "unknown_kind", kinds: KINDS }, 400);
    const every = EVERY.indexOf(String(body.every)) !== -1 ? String(body.every) : "daily";
    const at = TIME.test(String(body.at_time)) ? String(body.at_time) : "09:00";
    const url = safeUrl(body.url);
    if (!url) return json({ error: "bad_url" }, 400);
    const weekday = Number.isInteger(body.weekday) && body.weekday >= 0 && body.weekday <= 6 ? Number(body.weekday) : undefined;
    const mine = await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 });
    if (mine.length >= 20) return json({ error: "too_many", limit: 20 }, 400);
    const row = await createDoc(env, "tool_schedules", {
      user_id: ctx.uid, kind, params: { url }, every, at_time: at,
      weekday: weekday === undefined ? null : weekday,
      enabled: true, next_run: nextRun(Date.now(), every, at, weekday), created_at: nowISO(),
    });
    return json({ ok: true, schedule: row }, 201);
  }

  if (action === "toggle") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const mine = (await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.id) === id);
    const row = mine[0];
    if (!row) return json({ error: "not_found" }, 404);
    const enabled = body.enabled === true;
    const every = EVERY.indexOf(String(row.every)) !== -1 ? String(row.every) : "daily";
    const at = TIME.test(String(row.at_time)) ? String(row.at_time) : "09:00";
    const patch: Record<string, any> = { enabled };
    if (enabled) patch.next_run = nextRun(Date.now(), every, at, Number(row.weekday));
    await patchDoc(env, "tool_schedules", id, patch);
    return json({ ok: true, enabled });
  }

  if (action === "delete") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const mine = (await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.id) === id);
    if (!mine.length) return json({ error: "not_found" }, 404);
    await deleteDoc(env, "tool_schedules", id);
    return json({ ok: true, deleted: id });
  }

  return json({ error: "unknown_action" }, 400);
}
