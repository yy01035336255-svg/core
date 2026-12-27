// Supabase Edge Function: بيبعت إشعار Web Push للتليفون لما تقرير جديد ينزل.
// المفتاح الخاص لـ VAPID موجود في أسرار سوبابيز بس — مش في الصفحة ولا في الريبو.
// بينده عليه pg_cron بهيدر x-push-key، والكود ده مش بياخد أي حاجة من المستخدم.

const te = new TextEncoder();

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const PRIVATE_JWK = JSON.parse(Deno.env.get("VAPID_PRIVATE_JWK") || "null");
const PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:hello@example.com";
const TRIGGER_KEY = Deno.env.get("PUSH_TRIGGER_KEY") || "";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

function b64uEncode(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(text: string) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function concat(...arrays: Uint8Array[]) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}

async function vapidJwt(audience: string) {
  const header = { typ: "JWT", alg: "ES256" };
  const payload = { aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT };
  const input = b64uEncode(te.encode(JSON.stringify(header))) + "." + b64uEncode(te.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("jwk", PRIVATE_JWK, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(input));
  return input + "." + b64uEncode(new Uint8Array(sig));
}

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

async function encryptPayload(plaintext: string, p256dh: string, auth: string) {
  const uaPublic = b64uDecode(p256dh);
  const authSecret = b64uDecode(auth);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const asPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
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

async function sb(path: string, init: RequestInit = {}) {
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: {
      "apikey": SERVICE_KEY,
      "Authorization": "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { ok: response.ok, status: response.status, data };
}

async function sendOne(sub: any, report: any) {
  const payload = JSON.stringify({
    title: "مستر يوسف — " + (report.title || "تقرير جديد"),
    body: String(report.body || "").replace(/\s+/g, " ").slice(0, 160),
    url: "./?src=push",
    tag: report.id,
  });
  const body = await encryptPayload(payload, sub.p256dh, sub.auth);
  const audience = new URL(sub.endpoint).origin;
  const jwt = await vapidJwt(audience);
  const response = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "TTL": "86400",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Authorization": "vapid t=" + jwt + ", k=" + PUBLIC_KEY,
    },
    body,
  });
  return { status: response.status, ok: response.ok };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  // fail-closed: لو المفتاح مش متسطب، الدالة بتقفل مش بتفتح
  if (!TRIGGER_KEY || req.headers.get("x-push-key") !== TRIGGER_KEY) return json({ error: "forbidden" }, 403);
  if (!PRIVATE_JWK || !PUBLIC_KEY) return json({ error: "vapid_missing" }, 501);

  const subs = await sb("/rest/v1/push_subs?select=user_id,endpoint,p256dh,auth");
  if (!subs.ok) return json({ error: "subs_failed", status: subs.status }, 502);
  const list = Array.isArray(subs.data) ? subs.data : [];
  if (!list.length) return json({ ok: true, sent: 0, reason: "no_subscriptions" });

  const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  let sent = 0, failed = 0, removed = 0;

  for (const sub of list) {
    // بنجيب آخر ٤ تقارير مش متبعتة، مش واحد بس — عشان ملخصات الأقسام
    // (برمجة/أتمتة/محتوى) توصل كلها في نفس الليلة مش واحد بس.
    const reports = await sb("/rest/v1/watch_reports?select=id,title,body,created_at&user_id=eq." + sub.user_id + "&created_at=gte." + since + "&order=created_at.desc&limit=4");
    const recent = Array.isArray(reports.data) ? reports.data : [];
    if (!recent.length) continue;

    const ids = recent.map((row: any) => row.id).join(",");
    const logged = await sb("/rest/v1/push_log?select=report_id&user_id=eq." + sub.user_id + "&report_id=in.(" + ids + ")");
    const done = new Set((Array.isArray(logged.data) ? logged.data : []).map((row: any) => row.report_id));

    let thisRun = 0;
    for (const report of recent) {
      if (done.has(report.id)) continue;
      if (thisRun >= 3) break;

      let outcome;
      try { outcome = await sendOne(sub, report); }
      catch (error) { outcome = { status: 0, ok: false }; }

      await sb("/rest/v1/push_log", { method: "POST", headers: { "Prefer": "return=minimal" }, body: JSON.stringify({ user_id: sub.user_id, report_id: report.id, status: String(outcome.status) }) });

      thisRun++;
      if (outcome.ok) sent++;
      else {
        failed++;
        if (outcome.status === 404 || outcome.status === 410) {
          await sb("/rest/v1/push_subs?endpoint=eq." + encodeURIComponent(sub.endpoint), { method: "DELETE" });
          removed++;
          break;
        }
      }
    }
  }

  return json({ ok: true, subscriptions: list.length, sent, failed, removed });
});
