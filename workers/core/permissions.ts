// صفحة «الصلاحيات»: حالة كل خدمة، إيقاف الوكيل، والقفل المالي.
//
// قواعد ثابتة في الملف ده:
// ١) التوكنز بتتخزن على السيرفر مشفّرة بمفتاح الـWorker، ومابترجعش لأي صفحة أبدًا.
//    الصفحة بتشوف «متصل / مش متصل» بس — مش التوكن ولا جزء منه.
// ٢) القفل المالي ثابت في الكود: مفيش مسار بيغيّره ومفيش إعداد في الواجهة بيلغيه.
// ٣) إيقاف الوكيل حالة واحدة على السيرفر، ومحرّك الأتمتة بيسأل عنها قبل أي تشغيل.

import { fsJson, docToRow } from "../_shared/firebase.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { putDoc, nowISO } from "../_shared/db.ts";
import { json, preflight, readJson } from "../_shared/http.ts";
import { keysAction, publicKeys } from "./keys.ts";

const COLL = "permissions";
const DOC = "owner";

/* ------------------------------------------------------------------ */
/* القفل المالي — ثابت، مش إعداد                                      */
/* ------------------------------------------------------------------ */

export const MONEY_LOCK = Object.freeze({
  locked: true,
  configurable: false,
  note: "أي دفع أو استلام فلوس بيقف ويطلب موافقة مستر يوسف. القفل ده في الكود مش إعداد في الواجهة.",
});

/* أنواع العُقد اللي معناها فلوس */
const MONEY_NODE = /(^|[^a-z])(pay|payment|purchase|checkout|transfer|refund|payout|wallet|subscribe|billing)([^a-z]|$)/i;

/* مضيفات دفع معروفة — أي نداء ليها بيتقفل */
const MONEY_HOSTS = [
  "stripe.com", "paypal.com", "paypal.me", "paymob.com", "fawry.com", "checkout.com",
  "tap.company", "moyasar.com", "hyperpay.com", "2checkout.com", "paddle.com", "lemonsqueezy.com",
];

/* حقول كارت أو محفظة — وجودها في الإدخال معناه إن ده إجراء فلوس */
const MONEY_FIELDS = /(^|_)(card|card_number|cvv|cvc|iban|wallet|payout|payment_method)(_|$)/i;

function stringsOf(value: unknown, out: string[], depth = 0): void {
  if (depth > 4 || value == null) return;
  if (typeof value === "string") { out.push(value); return; }
  if (Array.isArray(value)) { for (const item of value) stringsOf(item, out, depth + 1); return; }
  if (typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) stringsOf((value as Record<string, unknown>)[key], out, depth + 1);
  }
}

/* بيرجّع سبب القفل، أو نص فاضي لو الإجراء مفيهوش فلوس.
   الفحص على نوع العقدة وخدمة الدفع وحقول الكارت بس — مش على أي كلمة
   فيها «سعر» أو «فاتورة»، عشان الووركفلوهات العادية ماتتقفلش بالغلط. */
export function moneyLockHit(workflow: any, input: any): string {
  const nodes = Array.isArray(workflow && workflow.nodes) ? workflow.nodes : [];
  for (const node of nodes) {
    const type = String((node && (node.type || node.kind)) || "");
    if (MONEY_NODE.test(type)) return "نوع عقدة فيه فلوس: " + type.slice(0, 40);
    const urls: string[] = [];
    stringsOf(node && (node.params || node.data || node), urls);
    for (const raw of urls) {
      const low = String(raw || "").toLowerCase();
      if (low.indexOf("http") !== 0) continue;
      for (const host of MONEY_HOSTS) if (low.indexOf(host) !== -1) return "خدمة دفع: " + host;
    }
  }
  if (input && typeof input === "object" && !Array.isArray(input)) {
    for (const key of Object.keys(input)) {
      if (MONEY_FIELDS.test(key)) return "حقل كارت أو محفظة: " + key.slice(0, 40);
    }
  }
  return "";
}

/* ------------------------------------------------------------------ */
/* التشفير — مفتاح الـWorker مش موجود في أي صفحة                      */
/* ------------------------------------------------------------------ */

async function secretKey(env: any): Promise<CryptoKey | null> {
  const raw = String((env && (env.PERMISSIONS_KEY || env.PUSH_TRIGGER_KEY)) || "");
  if (raw.length < 16) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("permissions-v1:" + raw));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

function toB64(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += String.fromCharCode(byte);
  return btoa(out);
}

function fromB64(text: string): Uint8Array {
  const bin = atob(String(text || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function seal(env: any, value: unknown): Promise<{ iv: string; ct: string } | null> {
  const key = await secretKey(env);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const enc = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { iv: toB64(iv), ct: toB64(new Uint8Array(enc)) };
}

export async function unseal(env: any, box: any): Promise<any | null> {
  const key = await secretKey(env);
  if (!key || !box || !box.iv || !box.ct) return null;
  try {
    const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(box.iv) }, key, fromB64(box.ct));
    return JSON.parse(new TextDecoder().decode(dec));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* الحالة                                                             */
/* ------------------------------------------------------------------ */

type Stored = Record<string, any>;

async function readState(env: any): Promise<Stored> {
  try {
    const doc = await fsJson(env as FirebaseEnv, "/" + COLL + "/" + DOC);
    return doc ? docToRow(doc) : {};
  } catch {
    return {};
  }
}

async function writeState(env: any, next: Stored): Promise<void> {
  const row: Stored = Object.assign({}, next);
  delete row.id;
  row.updated_at = nowISO();
  await putDoc(env as FirebaseEnv, COLL, DOC, row);
}

/* ------------------------------------------------------------------ */
/* مفاتيح صفحة «المفاتيح» ← المحرك                                   */
/* ------------------------------------------------------------------ */

/* اسم الخدمة في صفحة المفاتيح ← أسماء المفاتيح اللي عُقد الأتمتة بتدور عليها.
   (كل عقدة بتقرا ctx.secrets[الاسم] — من غير السلك ده كل عقدة محتاجة مفتاح بتفشل.) */
const KEY_ENV: Record<string, Record<string, string>> = {
  facebook: { token: "facebookToken" },
  instagram: { token: "instagramToken" },
  x: { token: "xToken" },
  linkedin: { token: "linkedinToken" },
  tiktok: { token: "tiktokToken" },
  youtube: { token: "googleToken" },
  whatsapp: { token: "whatsappToken", phone_id: "whatsappPhoneId" },
  telegram: { token: "telegramToken" },
  bluesky: { identifier: "blueskyHandle", app_password: "blueskyPassword" },
};

/* يوتيوب: التوكن بيخلص كل ساعة. لو معانا refresh_token بنجيب access جديد قبل التشغيل. */
async function freshGoogleToken(values: Record<string, string>): Promise<string> {
  const token = String(values.token || "").trim();
  const refresh = String(values.refresh_token || "").trim();
  const clientId = String(values.client_id || "").trim();
  const clientSecret = String(values.client_secret || "").trim();
  if (!refresh || !clientId || !clientSecret) return token;
  try {
    const body = new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      refresh_token: refresh, grant_type: "refresh_token",
    });
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const data: any = await res.json().catch(() => null);
    const next = String((data && data.access_token) || "").trim();
    return next || token;
  } catch {
    return token;
  }
}

/* X: التوكن بيخلص بعد ساعتين — لو معانا refresh_token وبيانات التطبيق بنجدّده قبل التشغيل. */
async function freshXToken(values: Record<string, string>): Promise<string> {
  const token = String(values.token || "").trim();
  const refresh = String(values.refresh_token || "").trim();
  const clientId = String(values.client_id || "").trim();
  const clientSecret = String(values.client_secret || "").trim();
  if (!refresh || !clientId || !clientSecret) return token;
  try {
    const basic = toB64(new TextEncoder().encode(clientId + ":" + clientSecret));
    const res = await fetch("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + basic },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }).toString(),
    });
    const data: any = await res.json().catch(() => null);
    const next = String((data && data.access_token) || "").trim();
    return next || token;
  } catch {
    return token;
  }
}

/** كل المفاتيح المحفوظة مفكوكة، بأسماء عُقد الأتمتة. بتتحط في env المحرك بس — مش بترجع لأي صفحة. */
export async function savedSecrets(env: any): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const state = await readState(env);
  const saved = (state && state.keys) || {};
  for (const id of Object.keys(saved)) {
    const map = KEY_ENV[id];
    const row = saved[id];
    if (!map || !row || !row.secret) continue;
    const values = await unseal(env, row.secret);
    if (!values || typeof values !== "object") continue;
    const flat = values as Record<string, string>;
    const token = id === "youtube"
      ? await freshGoogleToken(flat)
      : id === "x" ? await freshXToken(flat) : String(flat.token || "");
    for (const field of Object.keys(map)) {
      const value = field === "token" ? token : String(flat[field] || "").trim();
      if (value) out[map[field]] = value;
    }
  }
  /* جوجل: لو اتربط من زرار «ربط جوجل» في صفحة الصلاحيات، توكنه بيغذّي googleToken
     كمان — من غير ما المستخدم يلزق refresh token بإيده. */
  if (!out.googleToken) {
    const box = state && state.services && state.services.google ? state.services.google.token : null;
    const setup = state ? state.google_setup : null;
    if (box && setup) {
      const svc = await unseal(env, box);
      const cfg = await unseal(env, setup);
      if (svc && cfg) {
        const token = await freshGoogleToken({
          token: String(svc.access_token || ""),
          refresh_token: String(svc.refresh_token || ""),
          client_id: String(cfg.client_id || ""),
          client_secret: String(cfg.client_secret || ""),
        });
        if (token) out.googleToken = token;
      }
    }
  }
  return out;
}

export async function agentPaused(env: any): Promise<boolean> {
  const state = await readState(env);
  const agent = state && state.agent;
  return Boolean(agent && agent.paused);
}

/* ------------------------------------------------------------------ */
/* كتالوج الخدمات — الـWorker والصفحة بيتكلموا بنفس الأسماء            */
/* ------------------------------------------------------------------ */

const SERVICES = [
  {
    id: "google",
    name: "جوجل ويوتيوب",
    what: "يقرا الجيميل، يرفع فيديو على يوتيوب، ويقرا التقويم — بحسابك انت.",
    kind: "oauth",
    scopes: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/calendar.readonly",
    ],
    reason: "",
  },
  {
    id: "x",
    name: "X (تويتر)",
    what: "ينشر بوست نصي (+رابط) على حسابك في X.",
    kind: "oauth",
    scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
    reason: "",
  },
  {
    id: "linkedin",
    name: "لينكدإن",
    what: "ينشر بوست على حسابك أو صفحتك في لينكدإن.",
    kind: "oauth",
    scopes: ["openid", "profile", "w_member_social"],
    reason: "",
  },
  {
    id: "meta",
    name: "ميتا (فيسبوك وإنستجرام)",
    what: "ينشر بوست أو صورة على صفحة فيسبوك أو حساب إنستجرام.",
    kind: "approval",
    reason: "محتاج Meta app ومراجعة صلاحيات (pages_manage_posts) — والموافقة دي بتيجي من ميتا نفسها.",
  },
  {
    id: "tiktok",
    name: "تيك توك",
    what: "يرفع فيديو وينشره على حسابك.",
    kind: "approval",
    reason: "محتاج TikTok app ومراجعة من تيك توك قبل أي رفع.",
  },
  {
    id: "whatsapp",
    name: "واتساب",
    what: "يبعت ويستقبل رسائل الشغل من رقم مخصص.",
    kind: "approval",
    reason: "محتاج WhatsApp Business API ورقم مخصص — مش رقمك الشخصي.",
  },
];

const SERVICE_IDS = SERVICES.map((s) => s.id);

function redirectUri(url: URL): string {
  return url.origin + "/oauth/google/callback";
}

/* الـredirect بقى لكل مزوّد لوحده: /oauth/<المزوّد>/callback */
function redirectFor(url: URL, service: string): string {
  return url.origin + "/oauth/" + service + "/callback";
}

/* إعداد OAuth لأي مزوّد (client_id + client_secret مشفّرين على السيرفر) */
async function oauthSetup(env: any, state: Stored, service: string): Promise<{ clientId: string; clientSecret: string } | null> {
  const box = state && state.oauth_setup ? state.oauth_setup[service] : null;
  if (box) {
    const opened = await unseal(env, box);
    if (opened && opened.client_id && opened.client_secret) {
      return { clientId: String(opened.client_id), clientSecret: String(opened.client_secret) };
    }
  }
  if (service === "google") return googleConfig(state);
  return null;
}

/* PKCE: challenge = base64url(sha256(verifier)) */
async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(48));
  const verifier = toB64(new Uint8Array(bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = toB64(new Uint8Array(digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { verifier, challenge };
}

function googleConfig(state: Stored): { clientId: string; clientSecret: string } | null {
  const g = state && state.google_setup;
  if (!g || !g.client_id || !g.client_secret) return null;
  return { clientId: String(g.client_id), clientSecret: String(g.client_secret) };
}

function publicState(state: Stored, url: URL) {
  const services = state.services && typeof state.services === "object" ? state.services : {};
  const google = googleConfig(state);
  const rows = SERVICES.map((service) => {
    const saved = services[service.id];
    const connected = Boolean(saved && saved.token);
    let status = "not_connected";
    let reason = "";
    if (connected) status = "connected";
    else if (service.kind === "oauth") status = google ? "ready" : "needs_setup";
    else status = "needs_approval";
    if (!connected) reason = service.kind === "oauth"
      ? (google ? "جاهز — اضغط «وصل بحساب جوجل»." : "محتاج Client ID وClient Secret من Google Cloud (وضع Testing) الأول.")
      : service.reason;
    return {
      id: service.id,
      name: service.name,
      what: service.what,
      kind: service.kind,
      status,
      reason,
      connected_at: connected ? String(saved.connected_at || "") : "",
      account: connected ? String(saved.account || "") : "",
      scopes: connected ? (saved.scopes || []) : [],
    };
  });

  const agent = state.agent || {};
  return {
    ok: true,
    agent: {
      paused: Boolean(agent.paused),
      changed_at: String(agent.changed_at || ""),
      changed_by: String(agent.changed_by || ""),
    },
    services: rows,
    keys: publicKeys(state),
    money_lock: MONEY_LOCK,
    storage: {
      server_side: true,
      encrypted: true,
      note: "التوكنز على السيرفر مشفّرة. الصفحة بتشوف الحالة بس.",
    },
    google: {
      configured: Boolean(google),
      client_id: google ? google.clientId : "",
      redirect_uri: redirectUri(url),
    },
    /* كل مزوّد OAuth: متظبط ولا لأ + الـredirect اللي يتحط في لوحة المزوّد */
    oauth: {
      x: { configured: Boolean(state.oauth_setup && state.oauth_setup.x), redirect_uri: redirectFor(url, "x") },
      linkedin: { configured: Boolean(state.oauth_setup && state.oauth_setup.linkedin), redirect_uri: redirectFor(url, "linkedin") },
    },
    updated_at: String(state.updated_at || ""),
  };
}

/* ------------------------------------------------------------------ */
/* مسار الصفحة                                                        */
/* ------------------------------------------------------------------ */

export async function permissionsRoute(req: Request, env: any, ctx: { uid: string }): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+/, "").split("/");
  const action = (parts[2] || "").toLowerCase();
  const tail = (parts[3] || "").toLowerCase();

  const state = await readState(env);

  /* GET /api/permissions */
  if (!action && req.method === "GET") {
    const payload: any = publicState(state, url);
    payload.storage.encrypted = Boolean(await secretKey(env));
    return json(payload);
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  /* المفاتيح: /api/permissions/keys[/save|/test|/delete] */
  const keyRes = await keysAction(req, env, ctx, action, state, {
    seal: (v: unknown) => seal(env, v),
    unseal: (box: any) => unseal(env, box),
    writeState: (next: any) => writeState(env, next),
  });
  if (keyRes) return keyRes;

  /* POST /api/permissions/agent  {paused} — زرار الإيقاف الكلي */
  if (action === "agent") {
    const body = await readJson(req);
    if (typeof body.paused !== "boolean") return json({ error: "paused_required" }, 400);
    const next: Stored = Object.assign({}, state, {
      agent: { paused: Boolean(body.paused), changed_at: nowISO(), changed_by: ctx.uid },
    });
    await writeState(env, next);
    return json({ ok: true, agent: next.agent });
  }

  /* POST /api/permissions/google/setup  {client_id, client_secret} */
  if (action === "google" && tail === "setup") {
    const body = await readJson(req);
    const clientId = String(body.client_id || "").trim();
    const clientSecret = String(body.client_secret || "").trim();
    if (!/\.apps\.googleusercontent\.com$/.test(clientId)) return json({ error: "bad_client_id", hint: "Client ID بينتهي بـ.apps.googleusercontent.com" }, 400);
    if (clientSecret.length < 10) return json({ error: "bad_client_secret" }, 400);
    const box = await seal(env, { client_id: clientId, client_secret: clientSecret });
    if (!box) return json({ error: "storage_not_ready", hint: "مفتاح التشفير مش متظبط على الـWorker." }, 503);
    const next: Stored = Object.assign({}, state, { google_setup: box });
    await writeState(env, next);
    return json({ ok: true, configured: true, client_id: clientId });
  }

  /* POST /api/permissions/connect  {service, token} — الخدمات اللي بتقبل توكن مباشر */
  if (action === "connect") {
    const body = await readJson(req);
    const service = String(body.service || "").toLowerCase();
    if (SERVICE_IDS.indexOf(service) === -1) return json({ error: "unknown_service" }, 400);
    const meta = SERVICES.find((s) => s.id === service)!;
    if (meta.kind === "approval") return json({ error: "needs_approval", reason: meta.reason }, 409);
    if (service === "google") {
      return json({ error: "needs_oauth", hint: "جوجل بيدخل بموافقة OAuth مش بتوكن. استخدم /api/permissions/google/start." }, 409);
    }
    const token = String(body.token || "").trim();
    if (token.length < 20) return json({ error: "token_required" }, 400);
    const box = await seal(env, { token });
    if (!box) return json({ error: "storage_not_ready" }, 503);
    const services = Object.assign({}, (state.services || {}), {
      [service]: { token: box, connected_at: nowISO(), account: String(body.account || ""), scopes: [] },
    });
    await writeState(env, Object.assign({}, state, { services }));
    return json({ ok: true, service, status: "connected" });
  }

  /* POST /api/permissions/disconnect  {service} */
  if (action === "disconnect") {
    const body = await readJson(req);
    const service = String(body.service || "").toLowerCase();
    if (SERVICE_IDS.indexOf(service) === -1) return json({ error: "unknown_service" }, 400);
    const services = Object.assign({}, (state.services || {}));
    delete services[service];
    await writeState(env, Object.assign({}, state, { services }));
    return json({ ok: true, service, status: "not_connected" });
  }

  /* POST /api/permissions/oauth/setup {service, client_id, client_secret} */
  if (action === "oauth" && tail === "setup") {
    const body = await readJson(req);
    const service = String(body.service || "").toLowerCase();
    if (service !== "x" && service !== "linkedin") return json({ error: "unknown_service" }, 400);
    const clientId = String(body.client_id || "").trim();
    const clientSecret = String(body.client_secret || "").trim();
    if (clientId.length < 8) return json({ error: "bad_client_id", hint: "Client ID قصير — انسخه كامل." }, 400);
    if (clientSecret.length < 8) return json({ error: "bad_client_secret", hint: "Client Secret قصير — انسخه كامل." }, 400);
    const box = await seal(env, { client_id: clientId, client_secret: clientSecret });
    if (!box) return json({ error: "storage_not_ready", hint: "مفتاح التشفير مش متظبط على الـWorker." }, 503);
    const oauthSetupNext = Object.assign({}, (state.oauth_setup || {}), { [service]: box });
    await writeState(env, Object.assign({}, state, { oauth_setup: oauthSetupNext }));
    return json({ ok: true, service, configured: true, client_id: clientId, redirect_uri: redirectFor(url, service) });
  }

  /* POST /api/permissions/oauth/start {service} — بيرجّع لينك الموافقة */
  if (action === "oauth" && tail === "start") {
    const body = await readJson(req);
    const service = String(body.service || "").toLowerCase();
    const meta = SERVICES.find((s) => s.id === service);
    if (!meta || meta.kind !== "oauth") return json({ error: "unknown_service" }, 400);
    const cfg = await oauthSetup(env, state, service);
    if (!cfg) return json({ error: "not_configured", hint: "ضيف Client ID وClient Secret الأول." }, 409);
    const { verifier, challenge } = await pkcePair();
    const nonce = crypto.randomUUID().replace(/-/g, "");
    const pending = Object.assign({}, (state.oauth_pending || {}), {
      [nonce]: { at: nowISO(), uid: ctx.uid, service, verifier },
    });
    await writeState(env, Object.assign({}, state, { oauth_pending: pending }));
    const target = new URL(service === "x"
      ? "https://x.com/i/oauth2/authorize"
      : "https://www.linkedin.com/oauth/v2/authorization");
    target.searchParams.set("response_type", "code");
    target.searchParams.set("client_id", cfg.clientId);
    target.searchParams.set("redirect_uri", redirectFor(url, service));
    target.searchParams.set("scope", meta.scopes.join(" "));
    target.searchParams.set("state", nonce);
    if (service === "x") {
      target.searchParams.set("code_challenge", challenge);
      target.searchParams.set("code_challenge_method", "S256");
    }
    return json({ ok: true, service, url: target.toString(), redirect_uri: redirectFor(url, service) });
  }

  /* POST /api/permissions/google/start — بيرجّع لينك موافقة جوجل */
  if (action === "google" && tail === "start") {
    const google = googleConfig(state);
    if (!google) return json({ error: "not_configured", hint: "ضيف Client ID وClient Secret الأول." }, 409);
    const nonce = crypto.randomUUID().replace(/-/g, "");
    const pending = Object.assign({}, (state.oauth_pending || {}), {
      [nonce]: { at: nowISO(), uid: ctx.uid },
    });
    await writeState(env, Object.assign({}, state, { oauth_pending: pending }));
    const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    target.searchParams.set("client_id", google.clientId);
    target.searchParams.set("redirect_uri", redirectUri(url));
    target.searchParams.set("response_type", "code");
    const googleMeta = SERVICES.find((s) => s.id === "google")!;
    target.searchParams.set("scope", googleMeta.scopes.join(" "));
    target.searchParams.set("access_type", "offline");
    target.searchParams.set("prompt", "consent");
    target.searchParams.set("include_granted_scopes", "true");
    target.searchParams.set("state", nonce);
    return json({ ok: true, url: target.toString(), redirect_uri: redirectUri(url) });
  }

  return json({ error: "not_found", action }, 404);
}

/* ------------------------------------------------------------------ */
/* رجوع جوجل — من غير جلسة، بيتحقق من الـstate المخزّن على السيرفر     */
/* ------------------------------------------------------------------ */

export async function oauthRoute(req: Request, env: any, url: URL): Promise<Response> {
  const parts = url.pathname.replace(/^\/+/, "").split("/");
  const provider = (parts[1] || "").toLowerCase();
  const step = (parts[2] || "").toLowerCase();
  const ALLOWED = ["google", "x", "linkedin"];
  if (ALLOWED.indexOf(provider) === -1 || step !== "callback") return json({ error: "not_found" }, 404);

  const back = "https://yy01035336255-svg.github.io/core/permissions/";
  const failBack = (code: string) => Response.redirect(back + "?" + provider + "=" + encodeURIComponent(code), 302);

  const state = await readState(env);
  const nonce = String(url.searchParams.get("state") || "");
  const pending = (state.oauth_pending || {})[nonce];
  if (!nonce || !pending) return failBack("state");

  const code = String(url.searchParams.get("code") || "");
  if (!code) return failBack("cancelled");

  const cfg = await oauthSetup(env, state, provider);
  if (!cfg) return failBack("not_configured");

  const redirect = url.origin + "/oauth/" + provider + "/callback";
  let tokens: any = null;
  try {
    if (provider === "google") {
      const form = new URLSearchParams();
      form.set("code", code);
      form.set("client_id", cfg.clientId);
      form.set("client_secret", cfg.clientSecret);
      form.set("redirect_uri", redirect);
      form.set("grant_type", "authorization_code");
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      tokens = await res.json();
      if (!res.ok || !tokens || !tokens.access_token) return failBack("exchange");
    } else if (provider === "x") {
      const form = new URLSearchParams();
      form.set("grant_type", "authorization_code");
      form.set("code", code);
      form.set("redirect_uri", redirect);
      form.set("code_verifier", String((pending as any).verifier || ""));
      const basic = toB64(new TextEncoder().encode(cfg.clientId + ":" + cfg.clientSecret));
      const res = await fetch("https://api.x.com/2/oauth2/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: "Basic " + basic,
        },
        body: form.toString(),
      });
      tokens = await res.json();
      if (!res.ok || !tokens || !tokens.access_token) return failBack("exchange");
    } else {
      const form = new URLSearchParams();
      form.set("grant_type", "authorization_code");
      form.set("code", code);
      form.set("redirect_uri", redirect);
      form.set("client_id", cfg.clientId);
      form.set("client_secret", cfg.clientSecret);
      const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      tokens = await res.json();
      if (!res.ok || !tokens || !tokens.access_token) return failBack("exchange");
    }
  } catch {
    return failBack("network");
  }

  /* اسم الحساب للعرض بس */
  let account = "";
  try {
    if (provider === "google") {
      const idToken = String(tokens.id_token || "");
      const payload = idToken.split(".")[1] || "";
      const json1 = JSON.parse(new TextDecoder().decode(fromB64(payload.replace(/-/g, "+").replace(/_/g, "/"))));
      account = String(json1.email || "");
    } else if (provider === "x") {
      const who = await fetch("https://api.x.com/2/users/me", { headers: { Authorization: "Bearer " + String(tokens.access_token) } });
      const body: any = await who.json().catch(() => null);
      const user = (body && body.data) || {};
      account = user.username ? "@" + String(user.username) : String(user.id || "");
    } else {
      const who = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: "Bearer " + String(tokens.access_token) } });
      const body: any = await who.json().catch(() => null);
      account = String((body && (body.name || body.sub)) || "");
    }
  } catch { /* الاسم مش شرط */ }

  const box = await seal(env, {
    refresh_token: String(tokens.refresh_token || ""),
    access_token: String(tokens.access_token || ""),
    expires_at: new Date(Date.now() + Number(tokens.expires_in || 0) * 1000).toISOString(),
  });
  if (!box) return failBack("storage");

  /* نفس التوكن بيتحفظ في مكانين: services (صفحة الصلاحيات) وkeys (المحرك) —
     عشان عُقد الأتمتة تلاقيه من غير ما المستخدم يلزقه بإيده. */
  const keyBox = await seal(env, {
    token: String(tokens.access_token || ""),
    refresh_token: String(tokens.refresh_token || ""),
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });

  const services = Object.assign({}, (state.services || {}), {
    [provider]: {
      token: box,
      connected_at: nowISO(),
      account,
      scopes: String(tokens.scope || "").split(" ").filter(Boolean),
    },
  });
  const keys = Object.assign({}, (state.keys || {}));
  if (keyBox) {
    keys[provider] = {
      secret: keyBox,
      account,
      connected_at: nowISO(),
      connected_by: String((pending as any).uid || ""),
      last_test: nowISO(),
      last_error: "",
    };
  }
  const pendingLeft = Object.assign({}, (state.oauth_pending || {}));
  delete pendingLeft[nonce];
  await writeState(env, Object.assign({}, state, { services, keys, oauth_pending: pendingLeft }));

  return Response.redirect(back + "?" + provider + "=connected", 302);
}
