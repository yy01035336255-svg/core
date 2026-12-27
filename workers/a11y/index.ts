// Cloudflare Worker: قناة أوامر الوصولية (a11y) — الجهاز بيسأل، بياخد أمر واحد، وبيرفع النتيجة.
// POST /a11y/poll    → أمر واحد أو null   (X-Device-Id + X-Device-Secret)
// POST /a11y/report  → تسجيل نتيجة الأمر    (نفس الهيدرز)
// POST /a11y/rotate  → تغيير سر الجهاز      (نفس الهيدرز + new_secret)
//
// قواعد الأمان:
//   ١. السر عمره ما بيرجع للعميل ولا بيتخزن خام — Firestore فيه secret_hash (SHA-256) بس.
//   ٢. كل مسار بيرفض 401 من غير device_id + سر مطابق للبصمة، والمقارنة بوقت ثابت.
//   ٣. مفتاح رئيسي مقفول افتراضيًا: أي أمر بيتسجل في الطابور لازم device_id؛ مفيش بث عام.
//   ٤. read_screen / type / tap محتاجين تأكيد على الجهاز أو الحزمة في allowlist — البوابة بترفض غير كده.

import { fsFetch, fsJson, fromValue } from "../_shared/firebase.ts";

interface Env {
  FIREBASE_PROJECT_ID: string;
  FIREBASE_API_KEY: string;
  WORKER_EMAIL: string;
  WORKER_PASSWORD: string;
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

const ACTIONS = ["read_screen", "tap", "type", "open_app", "back"];
const NEEDS_CONFIRM = ["read_screen", "tap", "type"];

async function sha256hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

/* مقارنة بوقت ثابت — مفيش خروج مبكر */
function sameHash(a: string, b: string): boolean {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

type Device = { id: string; allowlist: string[]; confirm: boolean };

async function checkDevice(req: Request, env: Env): Promise<Device | null> {
  const id = String(req.headers.get("x-device-id") || "").trim();
  const secret = String(req.headers.get("x-device-secret") || "");
  if (!id || !secret) return null;
  let doc: any = null;
  try {
    doc = await fsJson(env, "/a11y_devices/" + encodeURIComponent(id));
  } catch (e) {
    return null;
  }
  const fields = (doc && doc.fields) || {};
  const stored = String(fromValue(fields.secret_hash) || "");
  if (!stored) return null;
  const got = await sha256hex(secret);
  if (!sameHash(stored, got)) return null;
  const allowRaw = fromValue(fields.allowlist);
  const allowlist = Array.isArray(allowRaw) ? allowRaw.map(String) : String(allowRaw || "").split(",").map((s) => s.trim()).filter(Boolean);
  return { id, allowlist, confirm: fromValue(fields.confirm) === true };
}

/* الأمر بيتنفذ غير لو الجهاز أكّد أو الحزمة في الـallowlist */
function gated(action: string, payload: any, device: Device): boolean {
  if (NEEDS_CONFIRM.indexOf(action) === -1) return true;
  if (device.confirm) return true;
  const pkg = String((payload && (payload.app || payload.package)) || "").trim();
  if (!pkg) return false;
  return device.allowlist.indexOf(pkg) !== -1;
}

function str(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  return { stringValue: String(v) };
}

async function runQuery(env: Env, collection: string, filters: Array<[string, string, any]>, orderField: string, limit: number): Promise<any[]> {
  const where: any[] = filters.map(([field, op, value]) => ({
    fieldFilter: { field: { fieldPath: field }, op, value: str(value) },
  }));
  const body: any = {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: where.length === 1 ? where[0] : { compositeFilter: { op: "AND", filters: where } },
      orderBy: [{ field: { fieldPath: orderField }, direction: "ASCENDING" }],
      limit,
    },
  };
  const res = await fsFetch(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows = await res.json() as any[];
  if (!res.ok) throw new Error("query_failed");
  return (rows || []).filter((r) => r && r.document).map((r) => {
    const f = r.document.fields || {};
    const out: any = { id: String(r.document.name || "").split("/").pop() };
    Object.keys(f).forEach((k) => { out[k] = fromValue(f[k]); });
    return out;
  });
}

async function patch(env: Env, path: string, fields: Record<string, any>): Promise<void> {
  const keys = Object.keys(fields);
  const mask = keys.map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const body = JSON.stringify({ fields: Object.fromEntries(keys.map((k) => [k, str(fields[k])])) });
  await fsJson(env, path + "?" + mask, { method: "PATCH", body });
}

export async function poll(req: Request, env: Env): Promise<Response> {
  const device = await checkDevice(req, env);
  if (!device) return json({ error: "bad_device_secret" }, 401);
  let rows: any[] = [];
  try {
    rows = await runQuery(env, "a11y_commands", [["device_id", "EQUAL", device.id], ["status", "EQUAL", "queued"]], "created_at", 10);
  } catch (e) {
    return json({ error: "queue_unavailable" }, 503);
  }
  const picked = rows.find((row) => ACTIONS.indexOf(String(row.action || "")) !== -1 && gated(String(row.action), row.payload || {}, device));
  if (!picked) return json({ command: null });
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(picked.id), { status: "sent", sent_at: new Date().toISOString() });
  } catch (e) {
    return json({ error: "queue_unavailable" }, 503);
  }
  let payload: any = picked.payload || {};
  if (typeof payload === "string") { try { payload = JSON.parse(payload); } catch { payload = {}; } }
  return json({
    command: {
      id: picked.id,
      action: String(picked.action),
      payload,
      created_at: picked.created_at || null,
    },
  });
}

export async function report(req: Request, env: Env): Promise<Response> {
  const device = await checkDevice(req, env);
  if (!device) return json({ error: "bad_device_secret" }, 401);
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const id = String((body && body.command_id) || "").trim();
  if (!id) return json({ error: "missing_command_id" }, 400);
  let doc: any = null;
  try { doc = await fsJson(env, "/a11y_commands/" + encodeURIComponent(id)); } catch { return json({ error: "unknown_command" }, 404); }
  const owner = String(fromValue((doc.fields || {}).device_id) || "");
  if (owner !== device.id) return json({ error: "not_your_command" }, 403);
  const status = String((body && body.status) || "").trim();
  const result = (body && body.result) || {};
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(id), {
      status: status === "done" ? "done" : "error",
      result: JSON.stringify(result),
      result_ok: result.ok === true,
      result_text: String(result.text || ""),
      result_note: String(result.note || ""),
      result_image_url: String(result.image_url || ""),
      reported_at: new Date().toISOString(),
    });
  } catch (e) {
    return json({ error: "queue_unavailable" }, 503);
  }
  return json({ ok: true });
}

export async function rotate(req: Request, env: Env): Promise<Response> {
  const device = await checkDevice(req, env);
  if (!device) return json({ error: "bad_device_secret" }, 401);
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const next = String((body && body.new_secret) || "");
  if (next.length < 32) return json({ error: "weak_secret" }, 400);
  try {
    await patch(env, "/a11y_devices/" + encodeURIComponent(device.id), {
      secret_hash: await sha256hex(next),
      rotated_at: new Date().toISOString(),
    });
  } catch (e) {
    return json({ error: "queue_unavailable" }, 503);
  }
  return json({ ok: true });
}
