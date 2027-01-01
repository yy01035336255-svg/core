// إشعارات Web Push — الاشتراك بيتحفظ، والإرسال بيتم من الـcron (أو من نداء داخلي بمفتاح).
// المفتاح الخاص لـVAPID في أسرار الـworker بس، وعمره ما بيرجع في أي رد.

import { json, preflight, readJson } from "../_shared/http.ts";
import { listDocs, createDoc } from "../_shared/fsquery.ts";
import { queryEq, sortBy, putDoc, nowISO, queryFieldGte } from "../_shared/db.ts";

const te = new TextEncoder();

export interface PushCtx { uid: string; ip: string }

function b64uEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function vapidJwt(audience: string, privateJwk: any, subject: string): Promise<string> {
  const header = { typ: "JWT", alg: "ES256" };
  const payload = { aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject };
  const input = b64uEncode(te.encode(JSON.stringify(header))) + "." + b64uEncode(te.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(input));
  return input + "." + b64uEncode(new Uint8Array(sig));
}

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

async function encryptPayload(plaintext: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPublic = b64uDecode(p256dh);
  const authSecret = b64uDecode(auth);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const asPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", asPair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPair.privateKey, 256));
  const keyInfo = concat(te.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(shared, authSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdf(ikm, salt, te.encode("Content-Encoding: aes128gcm\0"), 32);
  const cek = await hkdf(prk, new Uint8Array(0), te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(prk, new Uint8Array(0), te.encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const record = concat(te.encode(plaintext), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record));
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com", "web.push.apple.com"];

function cleanEndpoint(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!/^https:\/\//i.test(value) || value.length > 800) return "";
  let url: URL;
  try { url = new URL(value); } catch { return ""; }
  const host = url.hostname.toLowerCase();
  if (!PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed))) return "";
  return value;
}

function cleanKey(raw: unknown): string {
  const value = String(raw || "").trim();
  return /^[A-Za-z0-9_-]{16,200}$/.test(value) ? value : "";
}

export async function sendOne(env: any, sub: Record<string, any>, report: Record<string, any>): Promise<{ status: number; ok: boolean }> {
  const payload = JSON.stringify({
    title: "مستر يوسف — " + String(report.title || "تقرير جديد"),
    body: String(report.body || "").replace(/\s+/g, " ").slice(0, 160),
    url: "./?src=push",
    tag: String(report.id || ""),
  });
  const body = await encryptPayload(payload, String(sub.p256dh || ""), String(sub.auth || ""));
  const audience = new URL(String(sub.endpoint)).origin;
  const jwt = await vapidJwt(audience, JSON.parse(String(env.VAPID_PRIVATE_JWK || "null")), String(env.VAPID_SUBJECT || "mailto:hello@example.com"));
  const response = await fetch(String(sub.endpoint), {
    method: "POST",
    headers: {
      "TTL": "86400",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Authorization": "vapid t=" + jwt + ", k=" + String(env.VAPID_PUBLIC_KEY || ""),
    },
    body,
  });
  return { status: response.status, ok: response.ok };
}

/** بيبعت إشعار لكل تقرير جديد لسه ما اتبعتش. بيرجّع ملخص. */
export async function sendPushes(env: any): Promise<{ sent: number; failed: number; removed: number; subs: number }> {
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) return { sent: 0, failed: 0, removed: 0, subs: 0 };
  const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  /* بوابة رخيصة: لو مفيش أي تقرير جديد في آخر ٦ ساعات، مفيش حاجة تتبعت.
     قبل كده كنا بنمسح كل المشتركين ونسأل لكل واحد عن تقاريره كل ٥ دقايق
     (مشترك × ٢٠ قراءة × ٢٨٨ دورة في اليوم). الاستعلام لوحده = قراءة واحدة. */
  let fresh: Record<string, any>[] = [];
  try { fresh = await queryFieldGte(env, "watch_reports", "created_at", since, { limit: 1 }); }
  catch { fresh = [{ __fallback: true }]; }
  if (!fresh.length) return { sent: 0, failed: 0, removed: 0, subs: 0 };
  const subs = await listDocs(env, "push_subs", { max: 500 });
  if (!subs.length) return { sent: 0, failed: 0, removed: 0, subs: 0 };
  let sent = 0, failed = 0, removed = 0;

  for (const sub of subs) {
    const endpoint = cleanEndpoint(sub.endpoint);
    if (!endpoint) continue;
    const uid = String(sub.user_id || "");
    if (!uid) continue;
    const reports = sortBy(await queryEq(env, "watch_reports", "user_id", uid, { limit: 20 }), "created_at", true)
      .filter((row) => String(row.created_at || "") >= since)
      .slice(0, 4);
    if (!reports.length) continue;
    const logged = await queryEq(env, "push_log", "user_id", uid, { limit: 60 });
    const done = new Set(logged.map((row) => String(row.report_id || "")));
    let thisRun = 0;
    for (const report of reports) {
      const reportId = String(report.id || "");
      if (!reportId || done.has(reportId)) continue;
      if (thisRun >= 3) break;
      let outcome = { status: 0, ok: false };
      try { outcome = await sendOne(env, { ...sub, endpoint }, report); } catch { outcome = { status: 0, ok: false }; }
      try {
        await createDoc(env, "push_log", { user_id: uid, report_id: reportId, status: String(outcome.status), at: nowISO() });
      } catch { /* السجل مش حرج */ }
      thisRun++;
      if (outcome.ok) sent++;
      else {
        failed++;
        if (outcome.status === 404 || outcome.status === 410) {
          await putDoc(env, "push_subs", await sha256Hex(endpoint), {});
          removed++;
          break;
        }
      }
    }
  }
  return { sent, failed, removed, subs: subs.length };
}

export default async function push(req: Request, env: any, ctx: PushCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const body = await readJson(req);
  const action = String(body.action || "");

  if (action === "send") {
    const key = String(req.headers.get("x-push-key") || "");
    if (!env.PUSH_TRIGGER_KEY || key !== String(env.PUSH_TRIGGER_KEY)) return json({ error: "forbidden" }, 403);
    const result = await sendPushes(env);
    return json({ ok: true, ...result });
  }

  const endpoint = cleanEndpoint(body.endpoint);
  if (!endpoint) return json({ error: "bad_endpoint" }, 400);

  if (action === "unsubscribe") {
    await putDoc(env, "push_subs", await sha256Hex(endpoint), {});
    return json({ ok: true });
  }

  if (action === "subscribe") {
    /* الاشتراك بجلسة صاحبها بس: قبل كده أي حد على النت كان يقدر يكتب
       مستندات في push_subs من غير حساب. الاشتراك نفسه مالوش لازمة من غير
       user_id، فالقفل ده مش بيشيل وظيفة. */
    if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
    const p256dh = cleanKey(body.p256dh || (body.keys && body.keys.p256dh));
    const auth = cleanKey(body.auth || (body.keys && body.keys.auth));
    if (!p256dh || !auth) return json({ error: "bad_keys" }, 400);
    const id = await sha256Hex(endpoint);
    await putDoc(env, "push_subs", id, {
      user_id: ctx.uid || "",
      endpoint,
      p256dh,
      auth,
      user_agent: String(req.headers.get("user-agent") || "").slice(0, 200),
      at: nowISO(),
    });
    return json({ ok: true }, 201);
  }

  return json({ error: "unknown_action" }, 400);
}
