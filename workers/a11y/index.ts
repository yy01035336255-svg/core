// Cloudflare Worker: قناة أوامر الوصولية (a11y).
// POST /a11y/register → تسجيل جهاز أول مرة (device_id + secret) — البصمة بس بتتخزن
// POST /a11y/poll     → أمر واحد أو null   (X-Device-Id + X-Device-Secret)
// POST /a11y/report   → تسجيل نتيجة الأمر    (نفس الهيدرز)
// POST /a11y/rotate   → تغيير سر الجهاز      (نفس الهيدرز + new_secret)
//
// قواعد الأمان:
//   ١. السر عمره ما بيرجع للعميل ولا بيتخزن خام — Firestore فيه secret_hash (SHA-256) بس.
//   ٢. poll/report/rotate بيرفضوا 401 من غير device_id + سر مطابق، والمقارنة بوقت ثابت.
//   ٣. مفتاح رئيسي مقفول افتراضيًا: كل أمر لازم يكون له device_id؛ مفيش بث عام ولا تنفيذ من غير جهاز.
//   ٤. read_screen / tap / type محتاجين تأكيد على الجهاز (confirm) أو الحزمة في allowlist.

import { fsFetch, fsJson, fromValue } from "../_shared/firebase.ts";
import { hit } from "../_shared/ratelimit.ts";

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

const ACTIONS = ["read_screen", "tap", "type", "open_app", "back", "scroll", "swipe", "screenshot", "wait_for"];
const NEEDS_CONFIRM = ["read_screen", "tap", "type", "scroll", "swipe", "screenshot"];
const DEVICE_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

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

function str(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  return { stringValue: String(v) };
}

function toValue(v: any): any {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    return { mapValue: { fields: Object.fromEntries(Object.keys(v).map((k) => [k, toValue(v[k])])) } };
  }
  return str(v);
}

async function patch(env: Env, path: string, fields: Record<string, any>): Promise<void> {
  const keys = Object.keys(fields);
  const mask = keys.map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const body = JSON.stringify({ fields: Object.fromEntries(keys.map((k) => [k, toValue(fields[k])])) });
  await fsJson(env, path + "?" + mask, { method: "PATCH", body });
}

/* قراءة المجموعة كاملة (بدون استعلام) — مفيش فهرس مركّب مطلوب، والفلترة والترتيب في الكود */
async function listCollection(env: Env, collection: string, pageSize = 300): Promise<any[]> {
  const res = await fsFetch(env, "/" + collection + "?pageSize=" + pageSize, { method: "GET" });
  const body = await res.json() as any;
  if (!res.ok) throw new Error("list_failed_" + res.status);
  const docs = (body && body.documents) || [];
  return docs.map((doc: any) => {
    const f = doc.fields || {};
    const out: any = { id: String(doc.name || "").split("/").pop() };
    Object.keys(f).forEach((k) => { out[k] = fromValue(f[k]); });
    return out;
  });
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
  const allowlist = Array.isArray(allowRaw)
    ? allowRaw.map(String)
    : String(allowRaw || "").split(",").map((s) => s.trim()).filter(Boolean);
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

export async function register(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const id = String((body && body.device_id) || "").trim();
  const secret = String((body && body.secret) || "");
  if (!DEVICE_ID_RE.test(id)) return json({ error: "bad_device_id" }, 400);
  if (secret.length < 32) return json({ error: "weak_secret" }, 400);
  /* حد صارم للتسجيل: الجهاز بيتسجل مرة واحدة في عمره.
     من غير الحد ده أي حد على النت كان يقدر يعمل أجهزة وهمية بالمئات في
     فايرستور. ٣ أجهزة في اليوم لنفس الـIP و١٠ للمنصة كلها كفاية. */
  const ip = String(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim() || "unknown";
  const perIp = await hit(env as any, { scope: "a11y_register_ip", id: ip, windowSec: 86400, max: 3 });
  const perDay = await hit(env as any, { scope: "a11y_register_day", id: "day", windowSec: 86400, max: 10 });
  if (!perIp.allowed || !perDay.allowed) {
    return json({ error: "too_many", retry_after: Math.max(perIp.retryAfter, perDay.retryAfter) }, 429);
  }
  const existing = await fsJson(env, "/a11y_devices/" + encodeURIComponent(id)).catch(() => null);
  if (existing) return json({ error: "device_exists" }, 409);
  const fields: Record<string, any> = {
    device_id: id,
    secret_hash: await sha256hex(secret),
    confirm: false,
    allowlist: "",
    created_at: new Date().toISOString(),
  };
  const label = String((body && body.label) || "").trim();
  if (label) fields.label = label.slice(0, 80);
  try {
    await patch(env, "/a11y_devices/" + encodeURIComponent(id), fields);
  } catch (e) {
    return json({ error: "register_failed" }, 503);
  }
  return json({ ok: true, device_id: id });
}

export async function poll(req: Request, env: Env): Promise<Response> {
  const device = await checkDevice(req, env);
  if (!device) return json({ error: "bad_device_secret" }, 401);
  let rows: any[] = [];
  try {
    rows = await listCollection(env, "a11y_commands");
  } catch (e) {
    try {
      rows = await listCollection(env, "a11y_commands");
    } catch (e2) {
      return json({ error: "queue_unavailable", detail: String((e2 && (e2 as any).message) || e2) }, 503);
    }
  }
  rows = rows
    .filter((row) => String(row.device_id || "") === device.id && ["queued", "pending"].indexOf(String(row.status || "")) !== -1)
    .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  const picked = rows.find((row) => ACTIONS.indexOf(String(row.action || "")) !== -1 && gated(String(row.action), row.payload || {}, device));
  if (!picked) {
    /* أوامر واقفة لأن الجهاز مش مسموح له: بنعلّمها مرة واحدة عشان اللوحة تقول السبب بدل ما تفضل ساكتة */
    const blocked = rows.filter((row) => ACTIONS.indexOf(String(row.action || "")) !== -1 && !gated(String(row.action), row.payload || {}, device));
    for (const row of blocked.slice(0, 5)) {
      try { await patch(env, "/a11y_commands/" + encodeURIComponent(row.id), { status: "needs_confirm", blocked_at: new Date().toISOString() }); } catch (e) { }
    }
    return json({ command: null, blocked: blocked.length });
  }
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(picked.id), { status: "taken", sent_at: new Date().toISOString() });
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
      result,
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
