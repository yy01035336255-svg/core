// workers/_shared/auth.ts
var JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
var cached = null;
function b64urlToBytes(input) {
  const s = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - s.length % 4);
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64urlToText(input) {
  return new TextDecoder().decode(b64urlToBytes(input));
}
async function getCerts() {
  const now = Date.now();
  if (cached && cached.expires > now) return cached.keys;
  const res = await fetch(JWKS_URL, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("jwks_unavailable");
  const data = await res.json();
  const keys = {};
  for (const k of data.keys || []) if (k && k.kid) keys[k.kid] = k;
  const cc = res.headers.get("cache-control") || "";
  const m = cc.match(/max-age=(\d+)/);
  const ttl = m ? Number(m[1]) * 1e3 : 3600 * 1e3;
  cached = { keys, expires: now + ttl };
  return keys;
}
async function verifyFirebaseIdToken(token, projectId) {
  if (!token || !projectId) throw new Error("no_token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("bad_token");
  const header = JSON.parse(b64urlToText(parts[0]));
  if (header.alg !== "RS256" || !header.kid) throw new Error("bad_header");
  const keys = await getCerts();
  const jwk = keys[header.kid];
  if (!jwk) throw new Error("unknown_kid");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty || "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const sig = b64urlToBytes(parts[2]);
  const ok2 = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signed);
  if (!ok2) throw new Error("bad_signature");
  const payload = JSON.parse(b64urlToText(parts[1]));
  const now = Math.floor(Date.now() / 1e3);
  if (payload.aud !== projectId) throw new Error("bad_aud");
  if (payload.iss !== "https://securetoken.google.com/" + projectId) throw new Error("bad_iss");
  if (!payload.sub) throw new Error("bad_sub");
  if (!payload.exp || payload.exp < now) throw new Error("expired");
  if (payload.iat && payload.iat > now + 300) throw new Error("bad_iat");
  return {
    uid: payload.sub,
    email: String(payload.email || "").toLowerCase(),
    emailVerified: payload.email_verified === true
  };
}
async function whoami(req, projectId, allow) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try {
    const user = await verifyFirebaseIdToken(token, projectId);
    const email = (allow.email || "").toLowerCase();
    if (email && user.email === email && user.emailVerified) return user;
    if (allow.uid && user.uid === allow.uid) return user;
    return null;
  } catch {
    return null;
  }
}

// workers/_shared/firebase.ts
var session = null;
async function signIn(env) {
  const now = Date.now();
  if (session && session.expires > now + 6e4) return session;
  const res = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + env.FIREBASE_API_KEY,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: env.WORKER_EMAIL, password: env.WORKER_PASSWORD, returnSecureToken: true })
    }
  );
  if (!res.ok) throw new Error("worker_signin_failed");
  const data = await res.json();
  if (!data.idToken) throw new Error("worker_signin_failed");
  const ttl = Number(data.expiresIn || 3600) * 1e3;
  session = { token: data.idToken, expires: now + ttl };
  return session;
}
async function fsFetch(env, path, init = {}) {
  const s = await signIn(env);
  const base = "https://firestore.googleapis.com/v1/projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents";
  const headers = {
    "Authorization": "Bearer " + s.token,
    "Content-Type": "application/json",
    ...init.headers || {}
  };
  return await fetch(base + path, { ...init, headers });
}
async function fsJson(env, path, init = {}) {
  const res = await fsFetch(env, path, init);
  const text2 = await res.text();
  let body = null;
  try {
    body = text2 ? JSON.parse(text2) : null;
  } catch {
    body = { raw: text2 };
  }
  if (!res.ok) throw new Error("firestore_" + res.status);
  return body;
}
function fromValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("mapValue" in v) {
    const out = {};
    const f = v.mapValue.fields || {};
    for (const k of Object.keys(f)) out[k] = fromValue(f[k]);
    return out;
  }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  return null;
}
function docToRow(doc) {
  const fields = doc && doc.fields || {};
  const row = {};
  for (const k of Object.keys(fields)) row[k] = fromValue(fields[k]);
  if (row.id == null && doc && doc.name) row.id = String(doc.name).split("/").pop();
  return row;
}

// workers/_shared/ratelimit.ts
var COLLECTION = "rate_limits";
function safeId(raw) {
  return String(raw || "unknown").replace(/[/\\]/g, "_").slice(0, 120);
}
function bucketOf(windowSec) {
  return Math.floor(Date.now() / (windowSec * 1e3));
}
function docName(env, key) {
  return "projects/" + env.FIREBASE_PROJECT_ID + "/databases/(default)/documents/" + COLLECTION + "/" + key;
}
async function hit(env, rule) {
  const bucket = bucketOf(rule.windowSec);
  const key = safeId(rule.scope + ":" + rule.id + ":" + bucket);
  const retryAfter = Math.max(1, Math.ceil(((bucket + 1) * rule.windowSec * 1e3 - Date.now()) / 1e3));
  const expiresAt = new Date((bucket + 1) * rule.windowSec * 1e3 + 12e4).toISOString();
  const name = docName(env, key);
  const body = {
    writes: [
      {
        update: {
          name,
          fields: {
            scope: { stringValue: String(rule.scope) },
            id: { stringValue: String(rule.id).slice(0, 120) },
            expires_at: { stringValue: expiresAt }
          }
        },
        updateMask: { fieldPaths: ["scope", "id", "expires_at"] }
      },
      {
        transform: {
          document: name,
          fieldTransforms: [{ fieldPath: "count", increment: { integerValue: "1" } }]
        }
      }
    ]
  };
  try {
    const res = await fsFetch(env, ":commit", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw new Error("commit_" + res.status);
    const data = await res.json();
    const results = data && data.writeResults || [];
    const tr = results[1] && results[1].transformResults || [];
    const count = Number(tr[0] && tr[0].integerValue || 1);
    return { allowed: count <= rule.max, count, retryAfter };
  } catch (e) {
    return { allowed: true, count: 0, retryAfter, degraded: true };
  }
}
async function peek(env, rule) {
  const bucket = bucketOf(rule.windowSec);
  const key = safeId(rule.scope + ":" + rule.id + ":" + bucket);
  const retryAfter = Math.max(1, Math.ceil(((bucket + 1) * rule.windowSec * 1e3 - Date.now()) / 1e3));
  try {
    const res = await fsFetch(env, "/" + COLLECTION + "/" + key);
    if (res.status === 404) return { allowed: true, count: 0, retryAfter };
    if (!res.ok) throw new Error("get_" + res.status);
    const data = await res.json();
    const count = Number(data && data.fields && data.fields.count && data.fields.count.integerValue || 0);
    return { allowed: count < rule.max, count, retryAfter };
  } catch (e) {
    return { allowed: true, count: 0, retryAfter, degraded: true };
  }
}
function tooMany(retryAfter) {
  return new Response(JSON.stringify({ error: "rate_limited", retry_after: retryAfter }), {
    status: 429,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
      "Retry-After": String(retryAfter)
    }
  });
}

// workers/_shared/owner.ts
function appUserId(env, user) {
  if (!user) return "";
  const owner = String(env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return String(env.OWNER_APP_UID);
  return user.uid;
}

// workers/_shared/http.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret, x-push-key, x-upsert",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS"
};
function json(body, status = 200) {
  return new Response(JSON.stringify(body == null ? null : body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
function text(body, status = 200, type = "text/plain; charset=utf-8") {
  return new Response(body, { status, headers: { ...CORS, "Content-Type": type } });
}
function preflight() {
  return new Response(null, { status: 204, headers: CORS });
}
function clientIp(req) {
  const raw = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
  return String(raw).split(",")[0].trim() || "unknown";
}
async function readJson(req) {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}
function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// workers/readlink/index.ts
var CORS2 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
function json2(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS2, "Content-Type": "application/json; charset=utf-8" }
  });
}
var ALLOWED_PORTS = ["", "80", "443", "8080", "8443"];
function blockedIp(ip) {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true;
    if (v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return blockedIp(v.slice(7));
    return false;
  }
  return true;
}
function blockedHost(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal" || h === "metadata") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp(h);
  return false;
}
async function resolvesPublic(host) {
  for (const type of ["A", "AAAA"]) {
    let data = null;
    try {
      const r = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { headers: { Accept: "application/dns-json" } }
      );
      if (!r.ok) continue;
      data = await r.json();
    } catch {
      continue;
    }
    const answers = data && data.Answer || [];
    for (const a of answers) {
      if (a && (a.type === 1 || a.type === 28) && blockedIp(String(a.data))) return false;
    }
  }
  return true;
}
function safeUrl(value) {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  let u;
  try {
    u = new URL(raw);
  } catch {
    return "";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (blockedHost(u.hostname)) return "";
  if (ALLOWED_PORTS.indexOf(u.port) === -1) return "";
  return u.toString();
}
var MAX_BYTES = 1e6;
async function safeFetch(start) {
  let current = start;
  for (let hop = 0; hop < 4; hop++) {
    const url = safeUrl(current);
    if (!url) throw new Error("\u0631\u0627\u0628\u0637 \u0645\u0645\u0646\u0648\u0639 \u0623\u0648 \u0645\u0634 \u0635\u062D.");
    const host = new URL(url).hostname;
    if (!await resolvesPublic(host)) throw new Error("\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0628\u064A\u0631\u062C\u0639 \u0644\u0639\u0646\u0648\u0627\u0646 \u062F\u0627\u062E\u0644\u064A.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "core-readlink/2.0 (+dashboard)",
          "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5"
        }
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location") || "";
        if (!next) throw new Error("\u062A\u062D\u0648\u064A\u0644 \u0645\u0646 \u063A\u064A\u0631 \u0639\u0646\u0648\u0627\u0646.");
        current = new URL(next, url).toString();
        continue;
      }
      const length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES) throw new Error("\u0627\u0644\u0635\u0641\u062D\u0629 \u0643\u0628\u064A\u0631\u0629 \u0623\u0648\u064A.");
      const reader = response.body && response.body.getReader ? response.body.getReader() : null;
      if (!reader) return { response, text: "" };
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES) {
            try {
              await reader.cancel();
            } catch {
            }
            break;
          }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(total > MAX_BYTES ? 0 : total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      return { response, text: new TextDecoder().decode(merged) };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("\u062A\u062D\u0648\u064A\u0644\u0627\u062A \u0643\u062A\u064A\u0631 \u2014 \u0648\u0642\u0641\u062A.");
}
function stripHtml(html3) {
  return html3.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<nav[\s\S]*?<\/nav>/gi, " ").replace(/<header[\s\S]*?<\/header>/gi, " ").replace(/<footer[\s\S]*?<\/footer>/gi, " ").replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
var readlink_default = {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS2 });
    if (req.method !== "POST") return json2({ error: "method_not_allowed" }, 405);
    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    if (!user) return json2({ error: "sign_in_required" }, 401);
    let body = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const url = safeUrl(body.url);
    if (!url) return json2({ error: "bad_url" }, 400);
    try {
      const { response, text: raw } = await safeFetch(url);
      if (!response.ok) return json2({ error: "fetch_failed", status: response.status }, 502);
      const type = response.headers.get("content-type") || "";
      if (type.indexOf("text/html") === -1 && type.indexOf("text/plain") === -1) {
        return json2({ error: "not_text", type }, 415);
      }
      const title = stripHtml((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
      const description = stripHtml((raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "");
      const text2 = stripHtml(raw).slice(0, 12e3);
      return json2({ ok: true, url, title, description, text: text2, length: text2.length });
    } catch (error) {
      return json2({ error: "fetch_failed", detail: String(error.message || error).slice(0, 200) }, 502);
    }
  }
};

// workers/a11y/index.ts
var CORS3 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function json3(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS3, "Content-Type": "application/json; charset=utf-8" }
  });
}
var ACTIONS = ["read_screen", "tap", "type", "open_app", "back"];
var NEEDS_CONFIRM = ["read_screen", "tap", "type"];
var DEVICE_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
async function sha256hex(text2) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2));
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}
function sameHash(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
function str(v) {
  if (v === null || v === void 0) return { nullValue: null };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  return { stringValue: String(v) };
}
function toValue(v) {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    return { mapValue: { fields: Object.fromEntries(Object.keys(v).map((k) => [k, toValue(v[k])])) } };
  }
  return str(v);
}
async function patch(env, path, fields) {
  const keys = Object.keys(fields);
  const mask = keys.map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const body = JSON.stringify({ fields: Object.fromEntries(keys.map((k) => [k, toValue(fields[k])])) });
  await fsJson(env, path + "?" + mask, { method: "PATCH", body });
}
async function listCollection(env, collection, pageSize = 300) {
  const res = await fsFetch(env, "/" + collection + "?pageSize=" + pageSize, { method: "GET" });
  const body = await res.json();
  if (!res.ok) throw new Error("list_failed_" + res.status);
  const docs = body && body.documents || [];
  return docs.map((doc) => {
    const f = doc.fields || {};
    const out = { id: String(doc.name || "").split("/").pop() };
    Object.keys(f).forEach((k) => {
      out[k] = fromValue(f[k]);
    });
    return out;
  });
}
async function checkDevice(req, env) {
  const id = String(req.headers.get("x-device-id") || "").trim();
  const secret = String(req.headers.get("x-device-secret") || "");
  if (!id || !secret) return null;
  let doc = null;
  try {
    doc = await fsJson(env, "/a11y_devices/" + encodeURIComponent(id));
  } catch (e) {
    return null;
  }
  const fields = doc && doc.fields || {};
  const stored = String(fromValue(fields.secret_hash) || "");
  if (!stored) return null;
  const got = await sha256hex(secret);
  if (!sameHash(stored, got)) return null;
  const allowRaw = fromValue(fields.allowlist);
  const allowlist = Array.isArray(allowRaw) ? allowRaw.map(String) : String(allowRaw || "").split(",").map((s) => s.trim()).filter(Boolean);
  return { id, allowlist, confirm: fromValue(fields.confirm) === true };
}
function gated(action, payload, device) {
  if (NEEDS_CONFIRM.indexOf(action) === -1) return true;
  if (device.confirm) return true;
  const pkg = String(payload && (payload.app || payload.package) || "").trim();
  if (!pkg) return false;
  return device.allowlist.indexOf(pkg) !== -1;
}
async function register(req, env) {
  if (req.method !== "POST") return json3({ error: "method_not_allowed" }, 405);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const id = String(body && body.device_id || "").trim();
  const secret = String(body && body.secret || "");
  if (!DEVICE_ID_RE.test(id)) return json3({ error: "bad_device_id" }, 400);
  if (secret.length < 32) return json3({ error: "weak_secret" }, 400);
  const existing = await fsJson(env, "/a11y_devices/" + encodeURIComponent(id)).catch(() => null);
  if (existing) return json3({ error: "device_exists" }, 409);
  const fields = {
    device_id: id,
    secret_hash: await sha256hex(secret),
    confirm: false,
    allowlist: "",
    created_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  const label = String(body && body.label || "").trim();
  if (label) fields.label = label.slice(0, 80);
  try {
    await patch(env, "/a11y_devices/" + encodeURIComponent(id), fields);
  } catch (e) {
    return json3({ error: "register_failed" }, 503);
  }
  return json3({ ok: true, device_id: id });
}
async function poll(req, env) {
  const device = await checkDevice(req, env);
  if (!device) return json3({ error: "bad_device_secret" }, 401);
  let rows = [];
  try {
    rows = await listCollection(env, "a11y_commands");
  } catch (e) {
    try {
      rows = await listCollection(env, "a11y_commands");
    } catch (e2) {
      return json3({ error: "queue_unavailable", detail: String(e2 && e2.message || e2) }, 503);
    }
  }
  rows = rows.filter((row) => String(row.device_id || "") === device.id && ["queued", "pending"].indexOf(String(row.status || "")) !== -1).sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  const picked = rows.find((row) => ACTIONS.indexOf(String(row.action || "")) !== -1 && gated(String(row.action), row.payload || {}, device));
  if (!picked) return json3({ command: null });
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(picked.id), { status: "taken", sent_at: (/* @__PURE__ */ new Date()).toISOString() });
  } catch (e) {
    return json3({ error: "queue_unavailable" }, 503);
  }
  let payload = picked.payload || {};
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  return json3({
    command: {
      id: picked.id,
      action: String(picked.action),
      payload,
      created_at: picked.created_at || null
    }
  });
}
async function report(req, env) {
  const device = await checkDevice(req, env);
  if (!device) return json3({ error: "bad_device_secret" }, 401);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const id = String(body && body.command_id || "").trim();
  if (!id) return json3({ error: "missing_command_id" }, 400);
  let doc = null;
  try {
    doc = await fsJson(env, "/a11y_commands/" + encodeURIComponent(id));
  } catch {
    return json3({ error: "unknown_command" }, 404);
  }
  const owner = String(fromValue((doc.fields || {}).device_id) || "");
  if (owner !== device.id) return json3({ error: "not_your_command" }, 403);
  const status = String(body && body.status || "").trim();
  const result = body && body.result || {};
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(id), {
      status: status === "done" ? "done" : "error",
      result,
      result_ok: result.ok === true,
      result_text: String(result.text || ""),
      result_note: String(result.note || ""),
      result_image_url: String(result.image_url || ""),
      reported_at: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (e) {
    return json3({ error: "queue_unavailable" }, 503);
  }
  return json3({ ok: true });
}
async function rotate(req, env) {
  const device = await checkDevice(req, env);
  if (!device) return json3({ error: "bad_device_secret" }, 401);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const next = String(body && body.new_secret || "");
  if (next.length < 32) return json3({ error: "weak_secret" }, 400);
  try {
    await patch(env, "/a11y_devices/" + encodeURIComponent(device.id), {
      secret_hash: await sha256hex(next),
      rotated_at: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (e) {
    return json3({ error: "queue_unavailable" }, 503);
  }
  return json3({ ok: true });
}

// workers/_shared/net.ts
var ALLOWED_PORTS2 = ["", "80", "443", "8080", "8443"];
function blockedIp2(ip) {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true;
    if (v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return blockedIp2(v.slice(7));
    return false;
  }
  return true;
}
function blockedHost2(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal" || h === "metadata") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp2(h);
  return false;
}
async function resolvesPublic2(host) {
  for (const type of ["A", "AAAA"]) {
    let data = null;
    try {
      const r = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { headers: { Accept: "application/dns-json" } }
      );
      if (!r.ok) continue;
      data = await r.json();
    } catch {
      continue;
    }
    const answers = data && data.Answer || [];
    for (const a of answers) {
      if (a && (a.type === 1 || a.type === 28) && blockedIp2(String(a.data))) return false;
    }
  }
  return true;
}
function safeUrl2(value) {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw) || raw.length > 500) return "";
  let u;
  try {
    u = new URL(raw);
  } catch {
    return "";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (blockedHost2(u.hostname)) return "";
  if (ALLOWED_PORTS2.indexOf(u.port) === -1) return "";
  return u.toString();
}
var MAX_BYTES2 = 1e6;
async function safeFetch2(start) {
  let current = start;
  for (let hop = 0; hop < 4; hop++) {
    const url = safeUrl2(current);
    if (!url) throw new Error("\u0631\u0627\u0628\u0637 \u0645\u0645\u0646\u0648\u0639 \u0623\u0648 \u0645\u0634 \u0635\u062D.");
    const host = new URL(url).hostname;
    if (!await resolvesPublic2(host)) throw new Error("\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u0628\u064A\u0631\u062C\u0639 \u0644\u0639\u0646\u0648\u0627\u0646 \u062F\u0627\u062E\u0644\u064A.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    const started = Date.now();
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "core-jobs/1.0 (+dashboard)",
          "Accept": "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5"
        }
      });
      if (response.status >= 300 && response.status < 400) {
        const next = response.headers.get("location") || "";
        if (!next) throw new Error("\u062A\u062D\u0648\u064A\u0644 \u0645\u0646 \u063A\u064A\u0631 \u0639\u0646\u0648\u0627\u0646.");
        current = new URL(next, url).toString();
        continue;
      }
      const length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES2) throw new Error("\u0627\u0644\u0635\u0641\u062D\u0629 \u0643\u0628\u064A\u0631\u0629 \u0623\u0648\u064A.");
      const reader = response.body && response.body.getReader ? response.body.getReader() : null;
      if (!reader) return { response, text: "", ms: Date.now() - started };
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES2) {
            try {
              await reader.cancel();
            } catch {
            }
            break;
          }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(total > MAX_BYTES2 ? 0 : total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      return { response, text: new TextDecoder().decode(merged), ms: Date.now() - started };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("\u062A\u062D\u0648\u064A\u0644\u0627\u062A \u0643\u062A\u064A\u0631 \u2014 \u0648\u0642\u0641\u062A.");
}
function stripHtml2(html3) {
  return String(html3 || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<nav[\s\S]*?<\/nav>/gi, " ").replace(/<header[\s\S]*?<\/header>/gi, " ").replace(/<footer[\s\S]*?<\/footer>/gi, " ").replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

// workers/_shared/fsquery.ts
async function listDocs(env, coll, opts = {}) {
  const max = opts.max || 5e3;
  const out = [];
  let token;
  do {
    const q = "/" + coll + "?pageSize=300" + (token ? "&pageToken=" + encodeURIComponent(token) : "");
    const data = await fsJson(env, q);
    for (const doc of data.documents || []) out.push(docToRow(doc));
    token = data.nextPageToken;
  } while (token && out.length < max);
  let rows = out;
  if (opts.where) {
    const keys = Object.keys(opts.where);
    rows = rows.filter((row) => keys.every((k) => row[k] === opts.where[k]));
  }
  if (opts.order) {
    const { field, desc } = opts.order;
    rows = rows.slice().sort((a, b) => {
      const av = a[field], bv = b[field];
      if (av === bv) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av > bv ? 1 : -1) * (desc ? -1 : 1);
    });
  }
  if (opts.limit) rows = rows.slice(0, opts.limit);
  return rows;
}
function toValue2(v) {
  if (v === null || v === void 0) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue2) } };
  if (typeof v === "object") {
    const fields = {};
    for (const k of Object.keys(v)) fields[k] = toValue2(v[k]);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}
function toFields(row) {
  const fields = {};
  for (const k of Object.keys(row)) if (row[k] !== void 0) fields[k] = toValue2(row[k]);
  return fields;
}
async function createDoc(env, coll, row) {
  const res = await fsJson(env, "/" + coll, { method: "POST", body: JSON.stringify({ fields: toFields(row) }) });
  return docToRow(res);
}
async function patchDoc(env, coll, id, row) {
  const mask = Object.keys(row).map((k) => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id) + "?" + mask, {
    method: "PATCH",
    body: JSON.stringify({ fields: toFields(row) })
  });
}
async function deleteDoc(env, coll, id) {
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id), { method: "DELETE" });
}
async function getDoc(env, coll, id) {
  try {
    return docToRow(await fsJson(env, "/" + coll + "/" + encodeURIComponent(id)));
  } catch {
    return null;
  }
}

// workers/_shared/db.ts
function nowISO() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function toValue3(v) {
  if (v === null || v === void 0) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue3) } };
  if (typeof v === "object") {
    const fields = {};
    for (const k of Object.keys(v)) fields[k] = toValue3(v[k]);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}
async function queryEq(env, coll, field, value, opts = {}) {
  const limit = Math.max(1, Math.min(Number(opts.limit || 300), 3e3));
  const body = {
    structuredQuery: {
      from: [{ collectionId: coll }],
      where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: toValue3(value) } },
      limit
    }
  };
  const res = await fsJson(env, ":runQuery", { method: "POST", body: JSON.stringify(body) });
  const rows = [];
  for (const item of Array.isArray(res) ? res : []) {
    if (item && item.document) rows.push(docToRow(item.document));
  }
  return rows;
}
function sortBy(rows, field, desc = true) {
  return rows.slice().sort((a, b) => {
    const av = a[field], bv = b[field];
    if (av === bv) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return (av > bv ? 1 : -1) * (desc ? -1 : 1);
  });
}
function newestAt(rows, field) {
  let latest = null;
  for (const row of rows) {
    const value = String(row[field] || "");
    if (value && (!latest || value > latest)) latest = value;
  }
  return latest;
}
async function putDoc(env, coll, id, row) {
  await fsJson(env, "/" + coll + "/" + encodeURIComponent(id), {
    method: "PATCH",
    body: JSON.stringify({ fields: toValue3(row) && Object.keys(row).length ? Object.fromEntries(Object.keys(row).map((k) => [k, toValue3(row[k])])) : {} })
  });
}
function docIdOf(value) {
  const clean = String(value || "").trim().replace(/[/\\#?%*:|"<>]/g, "_");
  return clean.slice(0, 400) || "doc";
}

// workers/jobs/index.ts
var KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];
async function runJob(job) {
  const url = safeUrl2(job.params && job.params.url);
  if (!url) throw new Error("\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0634 \u0635\u062D \u2014 \u0644\u0627\u0632\u0645 \u064A\u0628\u062F\u0623 \u0628\u0640 http \u0623\u0648 https.");
  if (job.kind === "fetch_page") {
    const { response, text: text2, ms } = await safeFetch2(url);
    const title = stripHtml2((text2.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const plain = stripHtml2(text2).slice(0, 2e3);
    return "\u0627\u0644\u0639\u0646\u0648\u0627\u0646: " + (title || "\u0628\u062F\u0648\u0646 \u0639\u0646\u0648\u0627\u0646") + "\n\u0627\u0644\u062D\u0627\u0644\u0629: " + response.status + " \xB7 " + ms + " \u0645\u0644\u0644\u064A\n\n" + plain;
  }
  if (job.kind === "probe_url") {
    const { response, text: text2, ms } = await safeFetch2(url);
    return "\u0627\u0644\u062D\u0627\u0644\u0629: " + response.status + " " + response.statusText + "\n\u0627\u0644\u0632\u0645\u0646: " + ms + " \u0645\u0644\u0644\u064A\n\u0627\u0644\u0646\u0648\u0639: " + (response.headers.get("content-type") || "\u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641") + "\n\u0627\u0644\u062D\u062C\u0645: " + text2.length + " \u062D\u0631\u0641";
  }
  if (job.kind === "csv_stats") {
    const { response, text: text2 } = await safeFetch2(url);
    if (!response.ok) throw new Error("\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062C\u064A\u0628 \u0627\u0644\u0645\u0644\u0641: " + response.status);
    const lines = text2.split(/\r?\n/).filter((line) => line.trim() !== "");
    if (!lines.length) throw new Error("\u0627\u0644\u0645\u0644\u0641 \u0641\u0627\u0636\u064A.");
    const delimiter = (lines[0].match(/\t/g) || []).length > (lines[0].match(/,/g) || []).length ? "	" : ",";
    const header = lines[0].split(delimiter).map((cell) => cell.replace(/^"|"$/g, "").trim());
    const rows = lines.slice(1).map((line) => line.split(delimiter));
    const sums = [];
    header.forEach((name, index) => {
      let total = 0;
      let counted = 0;
      rows.forEach((cells) => {
        const value = Number(String(cells[index] || "").replace(/[^\d.-]/g, ""));
        if (!Number.isNaN(value) && String(cells[index] || "").trim() !== "") {
          total += value;
          counted++;
        }
      });
      if (counted && counted === rows.length) sums.push(name + ": " + Math.round(total * 100) / 100);
    });
    return "\u0635\u0641\u0648\u0641: " + rows.length + " \xB7 \u0623\u0639\u0645\u062F\u0629: " + header.length + "\n\u0627\u0644\u0623\u0639\u0645\u062F\u0629: " + header.join(" | ") + (sums.length ? "\n\n\u0645\u062C\u0627\u0645\u064A\u0639:\n" + sums.join("\n") : "");
  }
  if (job.kind === "api_ping") {
    const { response, text: text2, ms } = await safeFetch2(url);
    let shape = "";
    try {
      const data = JSON.parse(text2);
      if (Array.isArray(data)) shape = "\u0645\u0635\u0641\u0648\u0641\u0629 \u0641\u064A\u0647\u0627 " + data.length + " \u0639\u0646\u0635\u0631";
      else if (data && typeof data === "object") shape = "\u0643\u0627\u0626\u0646 \u0628\u0645\u0641\u0627\u062A\u064A\u062D: " + Object.keys(data).slice(0, 8).join(", ");
    } catch {
      shape = "\u0627\u0644\u0631\u062F \u0645\u0634 JSON";
    }
    return "\u0627\u0644\u062D\u0627\u0644\u0629: " + response.status + " \xB7 " + ms + " \u0645\u0644\u0644\u064A\n" + shape + "\n\n" + text2.slice(0, 800);
  }
  throw new Error("\u0646\u0648\u0639 \u0627\u0644\u0645\u0647\u0645\u0629 \u0645\u0634 \u0645\u0639\u0631\u0648\u0641: " + job.kind);
}
async function runQueue(env, limit = 3) {
  const queued = sortBy(await queryEq(env, "job_queue", "status", "queued", { limit: 30 }), "created_at", false);
  const done = [];
  for (const job of queued.slice(0, Math.max(1, Math.min(limit, 5)))) {
    const id = String(job.id || "");
    if (!id) continue;
    await patchDoc(env, "job_queue", id, { status: "running", started_at: nowISO() });
    try {
      const result = String(await runJob(job));
      await patchDoc(env, "job_queue", id, { status: "done", result: result.slice(0, 8e3), finished_at: nowISO() });
      done.push({ id, ok: true, note: result.slice(0, 80) });
    } catch (error) {
      const message = String(error.message || error).slice(0, 500);
      await patchDoc(env, "job_queue", id, { status: "failed", error: message, finished_at: nowISO() });
      done.push({ id, ok: false, note: message.slice(0, 80) });
    }
  }
  return done;
}
async function jobs(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const body = await readJson(req);
  const action = String(body.action || "");
  if (action === "enqueue") {
    const kind = String(body.kind || "");
    if (KINDS.indexOf(kind) === -1) return json({ error: "unknown_kind", kinds: KINDS }, 400);
    const params = body.params && typeof body.params === "object" ? body.params : {};
    const url = safeUrl2(params.url);
    if (!url) return json({ error: "bad_url" }, 400);
    const row = await createDoc(env, "job_queue", {
      user_id: ctx.uid,
      kind,
      params: { url },
      status: "queued",
      created_at: nowISO()
    });
    return json({ ok: true, job: row }, 201);
  }
  if (action === "run") {
    const done = await runQueue(env, 3);
    return json({ ok: true, ran: done.length, done });
  }
  if (action === "list") {
    const rows = sortBy(await queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 60 }), "created_at", true);
    return json({ ok: true, jobs: rows.slice(0, 30) });
  }
  if (action === "cancel") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const mine = (await queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.id) === id);
    const job = mine[0];
    if (!job) return json({ error: "not_found" }, 404);
    if (String(job.status) !== "queued") return json({ ok: true, cancelled: false, status: job.status });
    await patchDoc(env, "job_queue", id, { status: "cancelled", error: "\u0627\u062A\u0644\u063A\u062A", finished_at: nowISO() });
    return json({ ok: true, cancelled: true });
  }
  return json({ error: "unknown_action" }, 400);
}

// workers/_shared/cairo.ts
var TZ = "Africa/Cairo";
var FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  weekday: "short"
});
var WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function cairoParts(at) {
  const date = typeof at === "number" ? new Date(at) : at;
  const parts = FMT.formatToParts(date);
  const get2 = (type) => (parts.find((p) => p.type === type) || { value: "" }).value;
  const hour = get2("hour") === "24" ? "00" : get2("hour");
  return {
    y: Number(get2("year")),
    mo: Number(get2("month")),
    d: Number(get2("day")),
    h: Number(hour),
    mi: Number(get2("minute")),
    wd: Math.max(0, WEEKDAYS.indexOf(get2("weekday")))
  };
}
function offsetMinutes(ts) {
  const p = cairoParts(ts);
  const asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  return Math.round((asUTC - Math.floor(ts / 6e4) * 6e4) / 6e4);
}
function cairoToUtc(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMinutes(guess) * 6e4;
  const second = guess - offsetMinutes(first) * 6e4;
  return second;
}
function nextRun(fromMs, every, atTime, weekday) {
  const match = String(atTime || "09:00").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const h = match ? Number(match[1]) : 9;
  const mi = match ? Number(match[2]) : 0;
  const p = cairoParts(fromMs);
  if (every === "hourly") {
    const base = cairoToUtc(p.y, p.mo, p.d, p.h, mi);
    const candidate = base > fromMs ? base : base + 36e5;
    return new Date(candidate).toISOString();
  }
  if (every === "weekly") {
    const target = typeof weekday === "number" && weekday >= 0 && weekday <= 6 ? weekday : p.wd;
    for (let step = 0; step <= 8; step++) {
      const day = new Date(Date.UTC(p.y, p.mo - 1, p.d + step));
      const dp = cairoParts(cairoToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 12, 0));
      if (dp.wd !== target) continue;
      const candidate = cairoToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, mi);
      if (candidate > fromMs) return new Date(candidate).toISOString();
    }
    return new Date(fromMs + 7 * 864e5).toISOString();
  }
  const today = cairoToUtc(p.y, p.mo, p.d, h, mi);
  if (today > fromMs) return new Date(today).toISOString();
  const tomorrow = new Date(Date.UTC(p.y, p.mo - 1, p.d + 1));
  return new Date(cairoToUtc(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), h, mi)).toISOString();
}

// workers/schedules/index.ts
var KINDS2 = ["fetch_page", "probe_url", "csv_stats", "api_ping"];
var EVERY = ["hourly", "daily", "weekly"];
var TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
async function tickSchedules(env) {
  const now = Date.now();
  const rows = await queryEq(env, "tool_schedules", "enabled", true, { limit: 200 });
  let fired = 0;
  for (const row of rows) {
    const id = String(row.id || "");
    if (!id) continue;
    const due = Date.parse(String(row.next_run || ""));
    if (Number.isFinite(due) && due > now) continue;
    const url = safeUrl2(row.params && row.params.url);
    const kind = KINDS2.indexOf(String(row.kind)) !== -1 ? String(row.kind) : "";
    const every = EVERY.indexOf(String(row.every)) !== -1 ? String(row.every) : "daily";
    if (url && kind) {
      try {
        await createDoc(env, "job_queue", {
          user_id: String(row.user_id || ""),
          kind,
          params: { url },
          status: "queued",
          created_at: nowISO(),
          from_schedule: id
        });
        fired++;
      } catch {
      }
    }
    const at = TIME.test(String(row.at_time)) ? String(row.at_time) : "09:00";
    await patchDoc(env, "tool_schedules", id, {
      last_run: nowISO(),
      next_run: nextRun(now + 3e4, every, at, Number(row.weekday))
    });
  }
  return fired;
}
async function schedules(req, env, ctx) {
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
    if (KINDS2.indexOf(kind) === -1) return json({ error: "unknown_kind", kinds: KINDS2 }, 400);
    const every = EVERY.indexOf(String(body.every)) !== -1 ? String(body.every) : "daily";
    const at = TIME.test(String(body.at_time)) ? String(body.at_time) : "09:00";
    const url = safeUrl2(body.url);
    if (!url) return json({ error: "bad_url" }, 400);
    const weekday = Number.isInteger(body.weekday) && body.weekday >= 0 && body.weekday <= 6 ? Number(body.weekday) : void 0;
    const mine = await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 });
    if (mine.length >= 20) return json({ error: "too_many", limit: 20 }, 400);
    const row = await createDoc(env, "tool_schedules", {
      user_id: ctx.uid,
      kind,
      params: { url },
      every,
      at_time: at,
      weekday: weekday === void 0 ? null : weekday,
      enabled: true,
      next_run: nextRun(Date.now(), every, at, weekday),
      created_at: nowISO()
    });
    return json({ ok: true, schedule: row }, 201);
  }
  if (action === "toggle") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const mine = (await queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 })).filter((row2) => String(row2.id) === id);
    const row = mine[0];
    if (!row) return json({ error: "not_found" }, 404);
    const enabled = body.enabled === true;
    const every = EVERY.indexOf(String(row.every)) !== -1 ? String(row.every) : "daily";
    const at = TIME.test(String(row.at_time)) ? String(row.at_time) : "09:00";
    const patch2 = { enabled };
    if (enabled) patch2.next_run = nextRun(Date.now(), every, at, Number(row.weekday));
    await patchDoc(env, "tool_schedules", id, patch2);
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

// workers/board/index.ts
function stateOf(bad, warn, total) {
  if (bad) return "bad";
  if (warn) return "warn";
  return total ? "ok" : "idle";
}
async function board(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const [jobList, scheduleList, formList, tableList, apiList, siteList] = await Promise.all([
    queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 100 }),
    queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "user_forms", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "user_tables", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "published_sites", "user_id", ctx.uid, { limit: 60 })
  ]);
  let submissions = 0;
  for (const form of formList.slice(0, 20)) {
    submissions += (await queryEq(env, "form_submissions", "form_id", String(form.id || ""), { limit: 1e3 })).length;
  }
  let rows = 0;
  for (const table of tableList.slice(0, 20)) {
    rows += (await queryEq(env, "user_rows", "table_id", String(table.id || ""), { limit: 1e3 })).length;
  }
  const failedJobs = jobList.filter((j) => String(j.status) === "failed" && String(j.error || "") !== "\u0627\u062A\u0644\u063A\u062A");
  const cancelledJobs = jobList.filter((j) => String(j.status) === "cancelled" || String(j.error || "") === "\u0627\u062A\u0644\u063A\u062A");
  const queuedJobs = jobList.filter((j) => String(j.status) === "queued" || String(j.status) === "running");
  const stopped = scheduleList.filter((s) => s.enabled === false);
  const openForms = formList.filter((f) => f.is_open === true);
  const projects = [
    {
      key: "serverjobs",
      name: "\u0645\u0647\u0627\u0645 \u0627\u0644\u0633\u064A\u0631\u0641\u0631",
      icon: "\u23F1",
      count: jobList.length,
      unit: "\u0645\u0647\u0645\u0629",
      last: newestAt(jobList, "created_at"),
      state: stateOf(failedJobs.length, queuedJobs.length, jobList.length),
      note: failedJobs.length ? failedJobs.length + " \u0645\u0647\u0645\u0629 \u0641\u0634\u0644\u062A" : queuedJobs.length ? queuedJobs.length + " \u0641\u064A \u0627\u0644\u0637\u0627\u0628\u0648\u0631" : cancelledJobs.length ? cancelledJobs.length + " \u0645\u0644\u063A\u064A\u0629" : ""
    },
    {
      key: "schedules",
      name: "\u0627\u0644\u062C\u062F\u0648\u0644\u0629",
      icon: "\u{1F5D3}",
      count: scheduleList.length,
      unit: "\u062C\u062F\u0648\u0644\u0629",
      last: newestAt(scheduleList, "last_run") || newestAt(scheduleList, "created_at"),
      state: stateOf(0, stopped.length, scheduleList.length),
      note: stopped.length ? stopped.length + " \u062C\u062F\u0648\u0644\u0629 \u0645\u0648\u0642\u0648\u0641\u0629" : ""
    },
    {
      key: "forms",
      name: "\u0641\u0648\u0631\u0645\u0627\u062A",
      icon: "\u{1F4DD}",
      count: formList.length,
      unit: "\u0641\u0648\u0631\u0645",
      extra: submissions + " \u0631\u062F",
      last: newestAt(formList, "created_at"),
      state: stateOf(0, openForms.length, formList.length),
      note: openForms.length ? openForms.length + " \u0641\u0648\u0631\u0645 \u0645\u0641\u062A\u0648\u062D \u0644\u0644\u0631\u062F\u0648\u062F" : ""
    },
    {
      key: "mydb",
      name: "\u0642\u0627\u0639\u062F\u0629 \u0628\u064A\u0627\u0646\u0627\u062A\u064A",
      icon: "\u{1F5C4}\uFE0F",
      count: tableList.length,
      unit: "\u062C\u062F\u0648\u0644",
      extra: rows + " \u0635\u0641",
      last: newestAt(tableList, "created_at"),
      state: stateOf(0, 0, tableList.length),
      note: ""
    },
    {
      key: "mini-api",
      name: "\u0645\u0648\u0644\u0651\u062F API",
      icon: "\u{1F50C}",
      count: apiList.length,
      unit: "API",
      last: newestAt(apiList, "created_at"),
      state: stateOf(0, 0, apiList.length),
      note: ""
    },
    {
      key: "sites",
      name: "\u0627\u0644\u0645\u0648\u0627\u0642\u0639 \u0627\u0644\u0645\u0646\u0634\u0648\u0631\u0629",
      icon: "\u{1F310}",
      count: siteList.length,
      unit: "\u0645\u0648\u0642\u0639",
      last: newestAt(siteList, "created_at"),
      state: stateOf(0, 0, siteList.length),
      note: ""
    }
  ];
  const attention = [];
  if (failedJobs.length) attention.push({ level: "bad", text: failedJobs.length + " \u0645\u0647\u0645\u0629 \u0633\u064A\u0631\u0641\u0631 \u0641\u0634\u0644\u062A \u2014 \u0634\u0648\u0641 \u0633\u0628\u0628\u0647\u0627 \u0641\u064A \xAB\u0645\u0647\u0627\u0645 \u0627\u0644\u0633\u064A\u0631\u0641\u0631\xBB." });
  if (stopped.length) attention.push({ level: "warn", text: stopped.length + " \u062C\u062F\u0648\u0644\u0629 \u0645\u0648\u0642\u0648\u0641\u0629." });
  if (queuedJobs.length) attention.push({ level: "warn", text: queuedJobs.length + " \u0645\u0647\u0645\u0629 \u0644\u0633\u0647 \u0641\u064A \u0627\u0644\u0637\u0627\u0628\u0648\u0631." });
  return json({ ok: true, projects, attention, generated_at: nowISO() });
}

// workers/forms/index.ts
var FIELD_TYPES = ["text", "number", "email", "tel", "date", "long"];
function cleanSlug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}
function cleanFields(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const fields = [];
  for (const item of list.slice(0, 12)) {
    const source = item || {};
    const label = String(source.label || source.key || "").trim().slice(0, 60);
    if (!label) continue;
    const type = FIELD_TYPES.indexOf(String(source.type)) !== -1 ? String(source.type) : "text";
    const key = String(source.key || label).replace(/\s+/g, "_").toLowerCase().slice(0, 40);
    fields.push({ key, label, type, required: source.required === true });
  }
  return fields;
}
function formPage(form, message = "") {
  const inputs = (form.fields || []).map((field) => {
    const required = field.required ? " required" : "";
    if (field.type === "long") {
      return "<label>" + escapeHtml(field.label) + (field.required ? " *" : "") + '</label><textarea name="' + escapeHtml(field.key) + '" rows="4"' + required + "></textarea>";
    }
    const type = ["number", "email", "tel", "date"].indexOf(field.type) !== -1 ? field.type : "text";
    return "<label>" + escapeHtml(field.label) + (field.required ? " *" : "") + '</label><input type="' + type + '" name="' + escapeHtml(field.key) + '"' + required + ">";
  }).join("");
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>' + escapeHtml(form.name) + `</title><style>:root{--accent:#1f6f5f;--bg:#f7f6f2;--card:#fff;--ink:#26251f;--muted:#7b7669;--line:#e5e0d4}*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:var(--bg);color:var(--ink);line-height:1.8}.wrap{max-width:520px;margin:0 auto;padding:24px 18px 48px}h1{font-size:22px;margin:0 0 6px}p.sub{color:var(--muted);font-size:13px;margin:0 0 18px}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}label{display:block;font-size:13px;color:var(--muted);margin:12px 0 6px}input,textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;font:inherit;background:#fff}button{width:100%;margin-top:18px;padding:14px;border:0;border-radius:14px;background:var(--accent);color:#fff;font:inherit;font-weight:700}.note{margin-top:14px;padding:12px;border-radius:12px;background:rgba(0,0,0,.05);font-size:13px}footer{margin-top:26px;text-align:center;font-size:12px;color:var(--muted)}</style></head><body><div class="wrap"><h1>` + escapeHtml(form.name) + '</h1><p class="sub">\u0627\u0645\u0644\u0623 \u0627\u0644\u062D\u0642\u0648\u0644 \u0648\u0627\u0628\u0639\u062A \u2014 \u0627\u0644\u0631\u062F \u064A\u0648\u0635\u0644 \u0644\u0635\u0627\u062D\u0628 \u0627\u0644\u0641\u0648\u0631\u0645.</p><div class="card"><form method="POST" action="?slug=' + encodeURIComponent(form.slug) + '">' + inputs + '<button type="submit">\u0627\u0628\u0639\u062A</button></form>' + (message ? '<div class="note">' + escapeHtml(message) + "</div>" : "") + "</div><footer>\u0627\u0644\u0641\u0648\u0631\u0645 \u062F\u0647 \u062E\u0627\u0635 \u2014 \u0627\u0644\u0644\u064A\u0646\u0643 \u0628\u064A\u062A\u0634\u0627\u0631\u0643 \u0628\u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631 \u0628\u0633.</footer></div></body></html>";
}
async function findBySlug(env, slug) {
  const rows = await queryEq(env, "user_forms", "slug", slug, { limit: 1 });
  return rows[0] || null;
}
async function forms(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);
  if (req.method === "GET") {
    const slug = cleanSlug(url.searchParams.get("slug"));
    if (!slug) return html(formPage({ name: "\u0627\u0644\u0641\u0648\u0631\u0645", slug: "", fields: [] }, "\u0645\u0641\u064A\u0634 \u0641\u0648\u0631\u0645 \u0628\u0627\u0644\u0644\u064A\u0646\u0643 \u062F\u0647."), 404);
    const form = await findBySlug(env, slug);
    if (!form) return html(formPage({ name: "\u0627\u0644\u0641\u0648\u0631\u0645", slug: "", fields: [] }, "\u0645\u0641\u064A\u0634 \u0641\u0648\u0631\u0645 \u0628\u0627\u0644\u0644\u064A\u0646\u0643 \u062F\u0647."), 404);
    if (form.is_open !== true) return html(formPage({ name: String(form.name || ""), slug: "", fields: [] }, "\u0627\u0644\u0641\u0648\u0631\u0645 \u062F\u0647 \u0645\u0642\u0641\u0648\u0644 \u062F\u0644\u0648\u0642\u062A\u064A \u2014 \u0645\u0634 \u0628\u064A\u0627\u062E\u062F \u0631\u062F\u0648\u062F."), 403);
    return html(formPage({ name: String(form.name || ""), slug, fields: Array.isArray(form.fields) ? form.fields : [] }));
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const contentType = req.headers.get("content-type") || "";
  let body = {};
  let formPosted = false;
  if (contentType.indexOf("application/x-www-form-urlencoded") > -1 || contentType.indexOf("multipart/form-data") > -1) {
    try {
      const formData = await req.formData();
      formData.forEach((value, key) => {
        body[String(key).slice(0, 60)] = String(value).slice(0, 2e3);
      });
    } catch {
      body = {};
    }
    body.action = "submit";
    body.slug = url.searchParams.get("slug") || "";
    formPosted = true;
  } else {
    body = await readJson(req);
  }
  const action = String(body.action || "");
  if (action === "submit") {
    const slug = cleanSlug(body.slug);
    if (!slug) return formPosted ? html(formPage({ name: "\u0627\u0644\u0641\u0648\u0631\u0645", slug: "", fields: [] }, "\u0645\u0641\u064A\u0634 \u0641\u0648\u0631\u0645 \u0628\u0627\u0644\u0644\u064A\u0646\u0643 \u062F\u0647."), 404) : json({ error: "missing_slug" }, 400);
    const form = await findBySlug(env, slug);
    if (!form) return formPosted ? html(formPage({ name: "\u0627\u0644\u0641\u0648\u0631\u0645", slug: "", fields: [] }, "\u0645\u0641\u064A\u0634 \u0641\u0648\u0631\u0645 \u0628\u0627\u0644\u0644\u064A\u0646\u0643 \u062F\u0647."), 404) : json({ error: "not_found" }, 404);
    const name = String(form.name || "");
    const fields = Array.isArray(form.fields) ? form.fields : [];
    if (form.is_open !== true) return formPosted ? html(formPage({ name, slug: "", fields: [] }, "\u0627\u0644\u0641\u0648\u0631\u0645 \u0645\u0642\u0641\u0648\u0644 \u2014 \u0645\u0634 \u0628\u064A\u0627\u062E\u062F \u0631\u062F\u0648\u062F."), 403) : json({ error: "form_closed" }, 403);
    const verdict = await hit(env, { scope: "form_submit", id: String(form.id || slug), windowSec: 60, max: 30 });
    if (!verdict.allowed) {
      const message = "\u0627\u0644\u0641\u0648\u0631\u0645 \u0628\u064A\u0627\u062E\u062F \u0631\u062F\u0648\u062F \u0643\u062A\u064A\u0631 \u062F\u0644\u0648\u0642\u062A\u064A \u2014 \u062C\u0631\u0628 \u0628\u0639\u062F \u062F\u0642\u064A\u0642\u0629.";
      return formPosted ? html(formPage({ name, slug, fields }, message), 429) : json({ error: "rate_limited", retry_after: verdict.retryAfter }, 429);
    }
    const data = {};
    for (const field of fields) {
      const source = body.data && typeof body.data === "object" ? body.data : body;
      const value = String(source[field.key] ?? "").slice(0, 2e3).trim();
      if (field.required && !value) {
        const message = "\u0645\u062D\u062A\u0627\u062C \u062A\u0643\u062A\u0628: " + field.label;
        return formPosted ? html(formPage({ name, slug, fields }, message), 400) : json({ error: "missing_field", field: field.key }, 400);
      }
      data[field.key] = value;
    }
    await createDoc(env, "form_submissions", { form_id: String(form.id || ""), data, created_at: nowISO() });
    return formPosted ? html(formPage({ name, slug: "", fields: [] }, "\u0648\u0635\u0644 \u0631\u062F\u0643 \u2713 \u0634\u0643\u0631\u0627\u064B.")) : json({ ok: true }, 201);
  }
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const mine = await queryEq(env, "user_forms", "user_id", ctx.uid, { limit: 60 });
  if (action === "create_form") {
    const name = String(body.name || "").trim().slice(0, 60);
    const fields = cleanFields(body.fields);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!fields.length) return json({ error: "missing_fields" }, 400);
    if (mine.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const base = cleanSlug(body.slug || name) || "f";
    const slug = base + "-" + Math.random().toString(36).slice(2, 6);
    const row = await createDoc(env, "user_forms", { user_id: ctx.uid, name, slug, fields, is_open: false, created_at: nowISO() });
    return json({ ok: true, form: row }, 201);
  }
  if (action === "list_forms") {
    const list = [];
    for (const form of sortBy(mine, "created_at", true)) {
      const subs = await queryEq(env, "form_submissions", "form_id", String(form.id || ""), { limit: 1e3 });
      list.push({ ...form, submissions: subs.length });
    }
    return json({ ok: true, forms: list });
  }
  if (action === "list_submissions") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    const rows = sortBy(await queryEq(env, "form_submissions", "form_id", id, { limit: 300 }), "created_at", true);
    return json({ ok: true, form, submissions: rows });
  }
  if (action === "toggle") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    await patchDoc(env, "user_forms", id, { is_open: body.open === true });
    return json({ ok: true, form: { ...form, is_open: body.open === true } });
  }
  if (action === "delete_form") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const form = mine.filter((row) => String(row.id) === id)[0];
    if (!form) return json({ error: "not_found" }, 404);
    for (const sub of await queryEq(env, "form_submissions", "form_id", id, { limit: 1e3 })) {
      await deleteDoc(env, "form_submissions", String(sub.id));
    }
    await deleteDoc(env, "user_forms", id);
    return json({ ok: true, deleted: id });
  }
  return json({ error: "unknown_action" }, 400);
}

// workers/smalldb/index.ts
var TYPES = ["text", "number", "date", "bool"];
function cleanColumns(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const columns = [];
  for (const item of list.slice(0, 12)) {
    const source = item || {};
    const label = String(source.label || source.key || "").trim().slice(0, 60);
    if (!label) continue;
    const type = TYPES.indexOf(String(source.type)) !== -1 ? String(source.type) : "text";
    const key = String(source.key || label).replace(/\s+/g, "_").toLowerCase().slice(0, 40);
    if (columns.some((c) => c.key === key)) continue;
    columns.push({ key, label, type });
  }
  return columns;
}
function cleanRow(columns, raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const data = {};
  for (const column of columns) {
    const value = source[column.key];
    if (column.type === "number") {
      const num3 = Number(value);
      data[column.key] = value === "" || value === null || value === void 0 || Number.isNaN(num3) ? null : num3;
    } else if (column.type === "bool") {
      data[column.key] = value === true || value === "true" || value === "on" || value === 1;
    } else {
      data[column.key] = String(value ?? "").slice(0, 2e3);
    }
  }
  return data;
}
async function smalldb(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const body = await readJson(req);
  const action = String(body.action || "");
  const tables = await queryEq(env, "user_tables", "user_id", ctx.uid, { limit: 60 });
  if (action === "list_tables") {
    const list = [];
    for (const table2 of sortBy(tables, "created_at", true)) {
      const rows = await queryEq(env, "user_rows", "table_id", String(table2.id || ""), { limit: 1e3 });
      list.push({ ...table2, row_count: rows.length });
    }
    return json({ ok: true, tables: list });
  }
  if (action === "create_table") {
    const name = String(body.name || "").trim().slice(0, 60);
    const columns = cleanColumns(body.columns);
    if (!name) return json({ error: "missing_name" }, 400);
    if (!columns.length) return json({ error: "missing_columns" }, 400);
    if (tables.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const row = await createDoc(env, "user_tables", { user_id: ctx.uid, name, columns, created_at: nowISO() });
    return json({ ok: true, table: { ...row, row_count: 0 } }, 201);
  }
  if (action === "delete_table") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const table2 = tables.filter((row) => String(row.id) === id)[0];
    if (!table2) return json({ error: "not_found" }, 404);
    for (const row of await queryEq(env, "user_rows", "table_id", id, { limit: 1e3 })) {
      await deleteDoc(env, "user_rows", String(row.id));
    }
    await deleteDoc(env, "user_tables", id);
    return json({ ok: true, deleted: id });
  }
  const tableId = String(body.table_id || "").slice(0, 200);
  const table = tables.filter((row) => String(row.id) === tableId)[0];
  if (action === "add_row") {
    if (!table) return json({ error: "not_found" }, 404);
    const columns = Array.isArray(table.columns) ? table.columns : [];
    const data = cleanRow(columns, body.data);
    const row = await createDoc(env, "user_rows", { table_id: tableId, data, created_at: nowISO() });
    return json({ ok: true, row }, 201);
  }
  if (action === "list_rows") {
    if (!table) return json({ error: "not_found" }, 404);
    const rows = sortBy(await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 }), "created_at", false);
    return json({ ok: true, rows });
  }
  if (action === "delete_row") {
    const id = String(body.id || "").slice(0, 200);
    if (!id || !table) return json({ error: "not_found" }, 404);
    const rows = await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 });
    if (!rows.some((row) => String(row.id) === id)) return json({ error: "not_found" }, 404);
    await deleteDoc(env, "user_rows", id);
    return json({ ok: true, deleted: id });
  }
  if (action === "stats") {
    if (!table) return json({ error: "not_found" }, 404);
    const columns = Array.isArray(table.columns) ? table.columns : [];
    const rows = await queryEq(env, "user_rows", "table_id", tableId, { limit: 500 });
    const numeric = {};
    for (const column of columns) {
      if (column.type !== "number") continue;
      let sum = 0;
      for (const row of rows) {
        const value = Number(row.data && row.data[column.key]);
        if (Number.isFinite(value)) sum += value;
      }
      numeric[column.label] = { sum };
    }
    return json({ ok: true, rows: rows.length, numeric });
  }
  return json({ error: "unknown_action" }, 400);
}

// workers/mini-api/index.ts
function cleanSlug2(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}
async function miniApi(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);
  if (req.method === "GET") {
    if (url.searchParams.get("mine")) {
      if (!ctx.uid) return json({ error: "unauthorized" }, 401);
      const mine2 = sortBy(await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 }), "created_at", true);
      const out = [];
      for (const api of mine2) {
        const rows3 = await queryEq(env, "mini_api_rows", "api_id", String(api.id || ""), { limit: 1e3 });
        out.push({ id: api.id, slug: api.slug, title: api.title, created_at: api.created_at, is_public: api.is_public === true, rows: rows3.length });
      }
      return json({ apis: out });
    }
    const slug2 = cleanSlug2(url.searchParams.get("slug"));
    if (!slug2) return json({ error: "missing_slug" }, 400);
    const found2 = (await queryEq(env, "mini_apis", "slug", slug2, { limit: 1 }))[0];
    if (!found2) return json({ error: "not_found", slug: slug2 }, 404);
    const isPublic = found2.is_public === true;
    if (!isPublic && (!ctx.uid || ctx.uid !== String(found2.user_id || ""))) return json({ error: "private", slug: slug2 }, 403);
    const rows2 = sortBy(await queryEq(env, "mini_api_rows", "api_id", String(found2.id || ""), { limit: 200 }), "created_at", true);
    return json({
      api: { slug: slug2, title: found2.title, created_at: found2.created_at },
      count: rows2.length,
      rows: rows2.slice(0, 200).map((row2) => ({ id: row2.id, payload: row2.payload || {}, created_at: row2.created_at }))
    });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!ctx.uid) return json({ error: "unauthorized" }, 401);
  const body = await readJson(req);
  if (body.action === "create") {
    const slug2 = cleanSlug2(body.slug);
    const title = String(body.title || "").trim().slice(0, 80);
    if (!slug2 || slug2.length < 3) return json({ error: "slug_short" }, 400);
    if (!title) return json({ error: "title_missing" }, 400);
    if ((await queryEq(env, "mini_apis", "slug", slug2, { limit: 1 })).length) return json({ error: "slug_taken", slug: slug2 }, 409);
    const mine2 = await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 });
    if (mine2.length >= 30) return json({ error: "too_many", limit: 30 }, 400);
    const row2 = await createDoc(env, "mini_apis", { user_id: ctx.uid, slug: slug2, title, is_public: body.is_public === true, created_at: nowISO() });
    return json({ ok: true, api: row2 }, 201);
  }
  if (body.action === "visibility" || body.action === "delete") {
    const slug2 = cleanSlug2(body.slug);
    if (!slug2) return json({ error: "missing_slug" }, 400);
    const mine2 = (await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 })).filter((row2) => String(row2.slug) === slug2);
    const found2 = mine2[0];
    if (!found2) return json({ error: "not_found" }, 404);
    if (body.action === "delete") {
      for (const row2 of await queryEq(env, "mini_api_rows", "api_id", String(found2.id || ""), { limit: 1e3 })) {
        await deleteDoc(env, "mini_api_rows", String(row2.id));
      }
      await deleteDoc(env, "mini_apis", String(found2.id));
      return json({ ok: true, deleted: slug2 });
    }
    await patchDoc(env, "mini_apis", String(found2.id), { is_public: body.is_public === true });
    return json({ ok: true, slug: slug2, is_public: body.is_public === true });
  }
  const slug = cleanSlug2(body.slug);
  if (!slug) return json({ error: "missing_slug" }, 400);
  const mine = (await queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 })).filter((row2) => String(row2.slug) === slug);
  const found = mine[0];
  if (!found) return json({ error: "not_found" }, 404);
  const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
  const rows = await queryEq(env, "mini_api_rows", "api_id", String(found.id || ""), { limit: 1e3 });
  if (rows.length >= 2e3) return json({ error: "rows_limit", limit: 2e3 }, 400);
  const row = await createDoc(env, "mini_api_rows", { api_id: String(found.id || ""), payload, created_at: nowISO() });
  return json({ ok: true, row }, 201);
}

// workers/site/index.ts
var MAX_HTML = 9e5;
function cleanName(raw) {
  const name = String(raw || "").replace(/^\/+/, "").trim();
  if (!name || name.length > 200) return "";
  if (name.indexOf("..") > -1) return "";
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) return "";
  return name;
}
async function site(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  const url = new URL(req.url);
  if (req.method === "GET" || req.method === "HEAD") {
    const name2 = cleanName(url.searchParams.get("name"));
    if (!name2) return text("\u0645\u062D\u062A\u0627\u062C \u0627\u0633\u0645 \u0627\u0644\u0645\u0644\u0641", 400);
    const doc = await getDoc(env, "published_sites", docIdOf(name2));
    if (!doc) return text("\u0627\u0644\u0645\u0648\u0642\u0639 \u0645\u0634 \u0645\u0646\u0634\u0648\u0631", 404);
    const isPublic = doc.is_public === true;
    const owner = String(doc.user_id || "");
    if (!isPublic && (!ctx.uid || ctx.uid !== owner)) return text("\u0627\u0644\u0645\u0648\u0642\u0639 \u062E\u0627\u0635", 403);
    const body2 = String(doc.html || "");
    if (!body2) return text("\u0627\u0644\u0645\u0648\u0642\u0639 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F", 404);
    return new Response(req.method === "HEAD" ? null : body2, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": isPublic ? "public, max-age=60" : "private, no-store",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer"
      }
    });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const body = await readJson(req);
  const name = cleanName(body.name);
  if (!name) return json({ error: "bad_path" }, 400);
  const first = name.split("/")[0] || "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(first)) return json({ error: "bad_path" }, 400);
  const id = docIdOf(name);
  const existing = await getDoc(env, "published_sites", id);
  const owners = [ctx.uid, ctx.user && ctx.user.uid || ""].filter(Boolean);
  if (existing && owners.indexOf(String(existing.user_id || "")) === -1) return json({ error: "not_found" }, 404);
  if (typeof body.html === "string") {
    const page = body.html;
    if (page.length < 20 || page.length > MAX_HTML) return json({ error: "bad_html", max: MAX_HTML }, 400);
    if (page.indexOf("<") === -1) return json({ error: "bad_html" }, 400);
    const isPublic = existing ? existing.is_public === true : false;
    await putDoc(env, "published_sites", id, {
      path: name,
      user_id: ctx.uid,
      is_public: isPublic,
      html: page,
      created_at: existing && existing.created_at || nowISO(),
      updated_at: nowISO()
    });
    return json({ ok: true, path: name, is_public: isPublic, bytes: page.length }, 201);
  }
  if (typeof body.is_public === "boolean") {
    if (!existing) return json({ error: "not_found" }, 404);
    if (String(existing.user_id || "") !== ctx.uid) return json({ error: "not_found" }, 404);
    await patchDoc(env, "published_sites", id, { is_public: body.is_public, updated_at: nowISO() });
    return json({ ok: true, path: name, is_public: body.is_public });
  }
  return json({ error: "bad_request" }, 400);
}

// workers/push/index.ts
var te = new TextEncoder();
function b64uEncode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64uDecode(text2) {
  const padded = text2.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text2.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
function concat(...arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const a of arrays) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}
async function sha256Hex(text2) {
  const digest = await crypto.subtle.digest("SHA-256", te.encode(text2));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function vapidJwt(audience, privateJwk, subject) {
  const header = { typ: "JWT", alg: "ES256" };
  const payload = { aud: audience, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: subject };
  const input = b64uEncode(te.encode(JSON.stringify(header))) + "." + b64uEncode(te.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(input));
  return input + "." + b64uEncode(new Uint8Array(sig));
}
async function hkdf(ikm, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}
async function encryptPayload(plaintext, p256dh, auth) {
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
var PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com", "web.push.apple.com"];
function cleanEndpoint(raw) {
  const value = String(raw || "").trim();
  if (!/^https:\/\//i.test(value) || value.length > 800) return "";
  let url;
  try {
    url = new URL(value);
  } catch {
    return "";
  }
  const host = url.hostname.toLowerCase();
  if (!PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed))) return "";
  return value;
}
function cleanKey(raw) {
  const value = String(raw || "").trim();
  return /^[A-Za-z0-9_-]{16,200}$/.test(value) ? value : "";
}
async function sendOne(env, sub, report2) {
  const payload = JSON.stringify({
    title: "\u0645\u0633\u062A\u0631 \u064A\u0648\u0633\u0641 \u2014 " + String(report2.title || "\u062A\u0642\u0631\u064A\u0631 \u062C\u062F\u064A\u062F"),
    body: String(report2.body || "").replace(/\s+/g, " ").slice(0, 160),
    url: "./?src=push",
    tag: String(report2.id || "")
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
      "Authorization": "vapid t=" + jwt + ", k=" + String(env.VAPID_PUBLIC_KEY || "")
    },
    body
  });
  return { status: response.status, ok: response.ok };
}
async function sendPushes(env) {
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY) return { sent: 0, failed: 0, removed: 0, subs: 0 };
  const subs = await listDocs(env, "push_subs", { max: 500 });
  if (!subs.length) return { sent: 0, failed: 0, removed: 0, subs: 0 };
  const since = new Date(Date.now() - 6 * 3600 * 1e3).toISOString();
  let sent = 0, failed = 0, removed = 0;
  for (const sub of subs) {
    const endpoint = cleanEndpoint(sub.endpoint);
    if (!endpoint) continue;
    const uid = String(sub.user_id || "");
    if (!uid) continue;
    const reports = sortBy(await queryEq(env, "watch_reports", "user_id", uid, { limit: 20 }), "created_at", true).filter((row) => String(row.created_at || "") >= since).slice(0, 4);
    if (!reports.length) continue;
    const logged = await queryEq(env, "push_log", "user_id", uid, { limit: 60 });
    const done = new Set(logged.map((row) => String(row.report_id || "")));
    let thisRun = 0;
    for (const report2 of reports) {
      const reportId = String(report2.id || "");
      if (!reportId || done.has(reportId)) continue;
      if (thisRun >= 3) break;
      let outcome = { status: 0, ok: false };
      try {
        outcome = await sendOne(env, { ...sub, endpoint }, report2);
      } catch {
        outcome = { status: 0, ok: false };
      }
      try {
        await createDoc(env, "push_log", { user_id: uid, report_id: reportId, status: String(outcome.status), at: nowISO() });
      } catch {
      }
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
async function push(req, env, ctx) {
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
    const p256dh = cleanKey(body.p256dh || body.keys && body.keys.p256dh);
    const auth = cleanKey(body.auth || body.keys && body.keys.auth);
    if (!p256dh || !auth) return json({ error: "bad_keys" }, 400);
    const id = await sha256Hex(endpoint);
    await putDoc(env, "push_subs", id, {
      user_id: ctx.uid || "",
      endpoint,
      p256dh,
      auth,
      user_agent: String(req.headers.get("user-agent") || "").slice(0, 200),
      at: nowISO()
    });
    return json({ ok: true }, 201);
  }
  return json({ error: "unknown_action" }, 400);
}

// workers/cf_publish/index.ts
var API = "https://api.cloudflare.com/client/v4";
function cleanName2(raw) {
  const name = String(raw || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return name.slice(0, 40);
}
async function sha256Hex2(text2) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function cf(path, token, init = {}) {
  const response = await fetch(API + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, ...init.headers || {} }
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}
async function cfPublish(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);
  const body = await readJson(req);
  const token = String(body.token || "").trim();
  const account = String(body.account || "").trim();
  const name = cleanName2(body.name);
  const html3 = typeof body.html === "string" ? body.html : "";
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return json({ error: "bad_token" }, 400);
  if (!/^[a-f0-9]{32}$/.test(account)) return json({ error: "bad_account" }, 400);
  if (!name || name.length < 2) return json({ error: "bad_name" }, 400);
  if (html3.length < 100 || html3.length > 5e5 || html3.indexOf("<") === -1) return json({ error: "bad_html", max: 5e5 }, 400);
  const project = await cf("/accounts/" + account + "/pages/projects", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, production_branch: "main" })
  });
  if (!project.ok) {
    const message = String(project.data && project.data.errors && project.data.errors[0] && project.data.errors[0].message || "");
    const already = /exist|already/i.test(message);
    if (!already) {
      if (project.status === 401 || project.status === 403) return json({ error: "token_rejected", status: project.status }, 403);
      return json({ error: "project_failed", detail: message.slice(0, 200) }, 502);
    }
  }
  const hash = await sha256Hex2(html3);
  const form = new FormData();
  form.append(hash, new Blob([html3], { type: "text/html" }), "index.html");
  form.append("manifest", JSON.stringify({ "/index.html": hash }));
  const deployment = await cf("/accounts/" + account + "/pages/projects/" + name + "/deployments", token, {
    method: "POST",
    body: form
  });
  if (!deployment.ok) {
    const message = String(deployment.data && deployment.data.errors && deployment.data.errors[0] && deployment.data.errors[0].message || "HTTP " + deployment.status);
    if (deployment.status === 401 || deployment.status === 403) return json({ error: "token_rejected", status: deployment.status }, 403);
    return json({ error: "deploy_failed", detail: message.slice(0, 200) }, 502);
  }
  const url = String(deployment.data && deployment.data.result && deployment.data.result.url || "https://" + name + ".pages.dev");
  return json({ ok: true, url, name });
}

// automation/engine/engine.js
var ENGINE_VERSION = "1.0.0";
var DEFAULT_LIMITS = {
  maxNodes: 100,
  // أقصى عدد عُقد في الووركفلو
  maxSteps: 200,
  // أقصى عدد خطوات تنفيذ (بيمنع اللف المفتوح)
  maxNodeMs: 2e4,
  // أقصى وقت لعقدة واحدة
  maxRunMs: 45e3,
  // أقصى وقت للتشغيل كله
  maxOutputChars: 1e5,
  // أقصى حجم لمخرج عقدة واحدة
  maxTotalChars: 4e5,
  // أقصى حجم لكل المخرجات في التشغيل
  maxRetries: 3,
  // أقصى عدد محاولات إضافية للعقدة
  maxLoopItems: 20,
  // أقصى عدد عناصر بتلف عليها عقدة loop في التشغيل الواحد
  maxBackoffMs: 5e3
};
var EngineError = class extends Error {
  constructor(message, code = "engine_error", extra = {}) {
    super(message);
    this.name = "EngineError";
    this.code = code;
    this.extra = extra;
  }
};
var nowISO2 = () => (/* @__PURE__ */ new Date()).toISOString();
var safeString = (value, max = 400) => String(value == null ? "" : value).slice(0, max);
var BLOCKED_PORTS = ["", "80", "443", "8080", "8443"];
function blockedIp3(ip) {
  const v = String(ip || "").trim().toLowerCase();
  if (!v) return true;
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.indexOf(":") > -1) {
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true;
    if (v.startsWith("fe80")) return true;
    if (v.startsWith("::ffff:")) return blockedIp3(v.slice(7));
    return false;
  }
  return true;
}
function blockedHost3(host) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan")) return true;
  if (h === "metadata" || h === "metadata.google.internal") return true;
  if (/^[\d.]+$/.test(h) || h.indexOf(":") > -1) return blockedIp3(h);
  return false;
}
function checkUrl(value) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) throw new EngineError("\u0627\u0644\u0639\u0642\u062F\u0629 \u0645\u062D\u062A\u0627\u062C\u0629 \u0631\u0627\u0628\u0637 (url) \u0648\u0627\u0646\u062A \u0645\u0643\u062A\u0628\u062A\u0647\u0648\u0634.", "bad_url");
  if (raw.length > 1e3) throw new EngineError("\u0627\u0644\u0631\u0627\u0628\u0637 \u0637\u0648\u064A\u0644 \u0623\u0648\u064A.", "bad_url");
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new EngineError("\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0634 \u0635\u062D: " + safeString(raw, 120), "bad_url");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new EngineError("\u0644\u0627\u0632\u0645 \u0627\u0644\u0631\u0627\u0628\u0637 \u064A\u0628\u062F\u0623 \u0628\u0640 http \u0623\u0648 https \u2014 " + u.protocol + " \u0645\u0634 \u0645\u0633\u0645\u0648\u062D.", "bad_url");
  }
  if (u.username || u.password) throw new EngineError("\u0645\u0645\u0646\u0648\u0639 \u062A\u062D\u0637 \u0627\u0633\u0645 \u0645\u0633\u062A\u062E\u062F\u0645 \u0623\u0648 \u0643\u0644\u0645\u0629 \u0633\u0631 \u062C\u0648\u0647 \u0627\u0644\u0631\u0627\u0628\u0637.", "bad_url");
  if (blockedHost3(u.hostname)) throw new EngineError("\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u062F\u0647 \u062F\u0627\u062E\u0644\u064A \u0623\u0648 \u0645\u062D\u062C\u0648\u0628: " + u.hostname, "blocked_host");
  if (BLOCKED_PORTS.indexOf(u.port) === -1) throw new EngineError("\u0627\u0644\u0645\u0646\u0641\u0630 " + u.port + " \u0645\u0634 \u0645\u0633\u0645\u0648\u062D \u2014 \u0627\u0644\u0645\u0633\u0645\u0648\u062D 80 \u0648443 \u06488080 \u06488443.", "blocked_port");
  return u.toString();
}
var SECRET_KEY = /(pass(word)?|secret|token|api[_-]?key|apikey|authorization|cookie|private[_-]?key|access[_-]?key)/i;
var SECRET_TEXT = [
  /(bearer\s+)[A-Za-z0-9._\-~+/=]{8,}/gi,
  /(sk-[A-Za-z0-9_\-]{12,})/g,
  /(ghp_[A-Za-z0-9]{20,})/g,
  /(xox[baprs]-[A-Za-z0-9\-]{10,})/g,
  /(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})/g
];
function redactValue(value, secrets = [], depth = 0) {
  if (depth > 8) return "[\u0639\u0645\u064A\u0642 \u0623\u0648\u064A]";
  if (value == null) return value;
  if (typeof value === "string") return redactText(value, secrets);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => redactValue(v, secrets, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).slice(0, 200)) {
      out[key] = SECRET_KEY.test(key) ? "***" : redactValue(value[key], secrets, depth + 1);
    }
    return out;
  }
  return String(value);
}
function redactText(text2, secrets = []) {
  let out = String(text2 == null ? "" : text2);
  for (const pattern of SECRET_TEXT) out = out.replace(pattern, "$1***");
  for (const secret of secrets) {
    const s = String(secret || "");
    if (s.length >= 6 && out.indexOf(s) > -1) out = out.split(s).join("***");
  }
  return out;
}
function lookupPath(scope, path) {
  const parts = String(path || "").trim().split(".").filter(Boolean);
  let cur = scope;
  for (const part of parts) {
    if (cur == null) return void 0;
    if (Array.isArray(cur)) {
      const index = Number(part);
      if (!Number.isInteger(index) || index < 0 || index >= cur.length) return void 0;
      cur = cur[index];
      continue;
    }
    if (typeof cur !== "object") return void 0;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return void 0;
    cur = cur[part];
  }
  return cur;
}
function renderTemplate(template2, scope) {
  if (typeof template2 !== "string") return template2;
  return template2.replace(/\{\{\s*([A-Za-z0-9_.\-]+)\s*\}\}/g, (match, path) => {
    const value = lookupPath(scope, path);
    if (value === void 0 || value === null) return "";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  });
}
function renderDeep(value, scope, depth = 0) {
  if (depth > 6) return value;
  if (typeof value === "string") return renderTemplate(value, scope);
  if (Array.isArray(value)) return value.map((v) => renderDeep(v, scope, depth + 1));
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = renderDeep(value[key], scope, depth + 1);
    return out;
  }
  return value;
}
function normalizeWorkflow(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawNodes = Array.isArray(source.nodes) ? source.nodes : [];
  const nodes = rawNodes.map((node15, index) => {
    const rawParams = node15 && (node15.params || node15.parameters || node15.config);
    const params = rawParams && typeof rawParams === "object" ? rawParams : {};
    return {
      id: String(node15 && node15.id || node15 && node15.name || "n" + (index + 1)),
      type: String(node15 && node15.type || ""),
      name: String(node15 && node15.name || node15 && node15.title || node15 && node15.type || "\u0639\u0642\u062F\u0629"),
      params,
      retry: {
        max: Math.max(0, Math.min(Number(node15 && node15.retry && node15.retry.max || params.retries || 0), DEFAULT_LIMITS.maxRetries)),
        backoff_ms: Math.max(0, Math.min(Number(node15 && node15.retry && node15.retry.backoff_ms || params.backoff_ms || 300), DEFAULT_LIMITS.maxBackoffMs))
      },
      onError: ["stop", "continue", "branch"].indexOf(String(node15 && node15.onError || "")) > -1 ? String(node15.onError) : "stop",
      timeout_ms: Math.max(1e3, Math.min(Number(node15 && node15.timeout_ms || DEFAULT_LIMITS.maxNodeMs), DEFAULT_LIMITS.maxNodeMs)),
      disabled: node15 && node15.disabled === true
    };
  });
  let edges = [];
  if (Array.isArray(source.edges)) {
    edges = source.edges.map((edge) => ({
      from: String(edge && edge.from || ""),
      to: String(edge && edge.to || ""),
      port: String(edge && edge.port || "out")
    }));
  } else if (source.connections && typeof source.connections === "object") {
    for (const from of Object.keys(source.connections)) {
      const entry = source.connections[from] || {};
      const main = Array.isArray(entry.main) ? entry.main : [];
      main.forEach((branch, index) => {
        const port = index === 0 ? "out" : index === 1 ? "false" : "out";
        for (const link of Array.isArray(branch) ? branch : []) {
          if (link && link.node) edges.push({ from, to: String(link.node), port });
        }
      });
    }
  }
  edges = edges.filter((edge) => edge.from && edge.to);
  return {
    id: String(source.id || ""),
    name: String(source.name || source.title || "\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0628\u062F\u0648\u0646 \u0627\u0633\u0645").slice(0, 120),
    nodes,
    edges,
    settings: source.settings && typeof source.settings === "object" ? source.settings : {},
    entry: String(source.entry || source.settings && source.settings.entry || ""),
    version: Number(source.version || 1),
    updated_at: source.updated_at || null
  };
}
function validateWorkflow(workflow) {
  const errors = [];
  const wf = normalizeWorkflow(workflow);
  if (!wf.nodes.length) errors.push({ code: "empty", message: "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0641\u0627\u0636\u064A \u2014 \u0636\u064A\u0641 \u0639\u0642\u062F\u0629 \u0648\u0627\u062D\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644." });
  if (wf.nodes.length > DEFAULT_LIMITS.maxNodes) {
    errors.push({ code: "too_many_nodes", message: "\u0639\u062F\u062F \u0627\u0644\u0639\u064F\u0642\u062F \u0623\u0643\u0628\u0631 \u0645\u0646 " + DEFAULT_LIMITS.maxNodes + " \u2014 \u0642\u0633\u0651\u0645\u0647 \u0644\u0623\u0643\u062A\u0631 \u0645\u0646 \u0648\u0648\u0631\u0643\u0641\u0644\u0648." });
  }
  const ids = /* @__PURE__ */ new Set();
  for (const node15 of wf.nodes) {
    if (!node15.type) errors.push({ code: "missing_type", node_id: node15.id, message: "\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + node15.name + "\xBB \u0645\u0646 \u063A\u064A\u0631 \u0646\u0648\u0639." });
    if (ids.has(node15.id)) errors.push({ code: "duplicate_id", node_id: node15.id, message: "\u0641\u064A\u0647 \u0639\u0642\u062F\u062A\u064A\u0646 \u0628\u0646\u0641\u0633 \u0627\u0644\u0645\u0639\u0631\u0651\u0641: " + node15.id });
    ids.add(node15.id);
  }
  for (const edge of wf.edges) {
    if (!ids.has(edge.from)) errors.push({ code: "edge_from", message: "\u0648\u0635\u0644\u0629 \u0645\u0646 \u0639\u0642\u062F\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629: " + edge.from });
    if (!ids.has(edge.to)) errors.push({ code: "edge_to", message: "\u0648\u0635\u0644\u0629 \u0644\u0639\u0642\u062F\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629: " + edge.to });
  }
  const trigger = pickEntry(wf);
  if (!trigger) errors.push({ code: "no_trigger", message: "\u0645\u0641\u064A\u0634 \u0639\u0642\u062F\u0629 \u0628\u062F\u0627\u064A\u0629 \u2014 \u0636\u064A\u0641 trigger.manual \u0623\u0648 \u062D\u062F\u062F \u0639\u0642\u062F\u0629 \u0627\u0644\u0628\u062F\u0627\u064A\u0629." });
  if (trigger && wf.edges.some((edge) => edge.to === trigger.id)) {
    errors.push({ code: "trigger_has_input", message: "\u0639\u0642\u062F\u0629 \u0627\u0644\u0628\u062F\u0627\u064A\u0629 \xAB" + trigger.name + "\xBB \u0645\u064A\u0646\u0641\u0639\u0634 \u064A\u064A\u062C\u064A\u0647\u0627 \u0648\u0635\u0644\u0629." });
  }
  return { ok: errors.length === 0, errors, workflow: wf };
}
function pickEntry(wf) {
  if (wf.entry) {
    const found = wf.nodes.find((node15) => node15.id === wf.entry);
    if (found) return found;
  }
  return wf.nodes.find((node15) => (node15.type === "trigger" || node15.type.indexOf("trigger.") === 0) && !node15.disabled) || null;
}
function withTimeout(promise, ms, message, code) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new EngineError(message, code)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function clampOutput(value, limit) {
  let json4;
  try {
    json4 = JSON.stringify(value);
  } catch {
    json4 = JSON.stringify({ note: String(value) });
  }
  if (json4 == null) json4 = "null";
  if (json4.length <= limit) return { value, chars: json4.length, truncated: false };
  return { value: { truncated: true, preview: json4.slice(0, limit) + "\u2026" }, chars: limit, truncated: true };
}
async function runWorkflow(workflow, options = {}) {
  const startedAt = Date.now();
  const limits = Object.assign({}, DEFAULT_LIMITS, options.limits || {});
  const registry = Object.assign({}, options.registry || {});
  const env = options.env && typeof options.env === "object" ? options.env : {};
  const secrets = Object.keys(env).map((key) => env[key]).filter((v) => typeof v === "string");
  const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch.bind(null) : null);
  const runId = options.runId || "run_" + startedAt.toString(36) + Math.random().toString(36).slice(2, 8);
  const onEvent = typeof options.onEvent === "function" ? options.onEvent : null;
  const check = validateWorkflow(workflow);
  const wf = check.workflow;
  const run = {
    id: runId,
    workflow_id: String(options.workflowId || wf.id || ""),
    workflow_name: wf.name,
    engine: ENGINE_VERSION,
    status: "success",
    started_at: nowISO2(),
    finished_at: null,
    duration_ms: 0,
    input: redactValue(options.input == null ? {} : options.input, secrets),
    output: null,
    nodes: [],
    edges_taken: [],
    notes: [],
    error: null
  };
  if (!check.ok) {
    run.status = "failed";
    run.finished_at = nowISO2();
    run.duration_ms = Date.now() - startedAt;
    run.error = { code: "invalid_workflow", message: check.errors[0].message, details: check.errors };
    return run;
  }
  const vars = {};
  const nodeIndex = new Map(wf.nodes.map((node15) => [node15.id, node15]));
  const ran = /* @__PURE__ */ new Set();
  const incoming = /* @__PURE__ */ new Map();
  for (const edge of wf.edges) {
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to).push(edge);
  }
  const emit = (event) => {
    if (onEvent) {
      try {
        onEvent(event);
      } catch {
      }
    }
  };
  const queue = [];
  const entry = pickEntry(wf);
  queue.push({ nodeId: entry.id, from: null, port: null, payload: run.input });
  let steps = 0;
  let totalChars = 0;
  let finalOutput = run.input;
  function followEdges(node15, port, payload, target) {
    const sink = target || queue;
    const outgoing = wf.edges.filter((edge) => edge.from === node15.id && samePort(edge.port, port));
    for (const edge of outgoing) {
      run.edges_taken.push({ from: edge.from, to: edge.to, port: edge.port });
      sink.push({ nodeId: edge.to, from: edge.from, port: edge.port, payload });
    }
  }
  async function executeNode(node15, payload) {
    const nodeStarted = Date.now();
    const record = {
      node_id: node15.id,
      name: node15.name,
      type: node15.type,
      status: "running",
      attempts: 0,
      started_at: nowISO2(),
      duration_ms: 0,
      port: "out",
      output: null,
      error: null
    };
    run.nodes.push(record);
    emit({ type: "node_start", node_id: node15.id, name: node15.name });
    const executor = registry[node15.type];
    const scope = { input: payload, vars, env, run: { id: run.id }, now: nowISO2() };
    let outcome = null;
    let lastError = null;
    if (!executor) {
      lastError = new EngineError(
        "\u0646\u0648\u0639 \u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + node15.type + "\xBB \u0645\u0634 \u0645\u0639\u0631\u0648\u0641. \u0627\u0644\u0645\u062A\u0627\u062D: " + Object.keys(registry).join("\u060C "),
        "unknown_type"
      );
    } else {
      const attempts = 1 + node15.retry.max;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        record.attempts = attempt;
        try {
          const ctx = {
            node: node15,
            params: renderDeep(node15.params, scope),
            rawParams: node15.params,
            input: payload,
            vars,
            env,
            scope,
            run: { id: run.id, workflow_id: run.workflow_id },
            limits,
            fetch: fetchImpl,
            now: nowISO2,
            log: (message) => {
              run.notes.push({ node_id: node15.id, at: nowISO2(), message: redactText(String(message), secrets).slice(0, 500) });
            },
            setVar: (name, value) => {
              vars[String(name)] = value;
            },
            render: (value) => renderDeep(value, scope)
          };
          const result = await withTimeout(
            Promise.resolve(executor(ctx)),
            node15.timeout_ms,
            "\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + node15.name + "\xBB \u062E\u062F\u062A \u0623\u0643\u062A\u0631 \u0645\u0646 " + Math.round(node15.timeout_ms / 1e3) + " \u062B\u0627\u0646\u064A\u0629 \u0648\u0627\u062A\u0648\u0642\u0641\u062A.",
            "node_timeout"
          );
          outcome = result && typeof result === "object" ? result : { output: result };
          lastError = null;
          break;
        } catch (error) {
          lastError = error instanceof EngineError ? error : new EngineError(String(error && error.message || error), "node_error");
          if (attempt < attempts) {
            const backoff = Math.min(node15.retry.backoff_ms * Math.pow(2, attempt - 1), limits.maxBackoffMs);
            run.notes.push({ node_id: node15.id, at: nowISO2(), message: "\u0645\u062D\u0627\u0648\u0644\u0629 " + attempt + " \u0641\u0634\u0644\u062A (" + lastError.message + ") \u2014 \u0625\u0639\u0627\u062F\u0629 \u0628\u0639\u062F " + backoff + " \u0645\u0644\u0644\u064A." });
            await sleep(backoff);
          }
        }
      }
    }
    record.duration_ms = Date.now() - nodeStarted;
    if (lastError) {
      record.status = "failed";
      record.error = { code: lastError.code || "node_error", message: redactText(lastError.message, secrets).slice(0, 800) };
      emit({ type: "node_failed", node_id: node15.id, message: record.error.message });
      return { ok: false, record, error: record.error };
    }
    record.status = "success";
    const outputValue = outcome.output === void 0 ? payload : outcome.output;
    record.port = String(outcome.port || "out");
    if (outcome.vars && typeof outcome.vars === "object") {
      for (const key of Object.keys(outcome.vars)) vars[key] = outcome.vars[key];
    }
    const clamped = clampOutput(redactValue(outputValue, secrets), limits.maxOutputChars);
    record.output = clamped.value;
    record.truncated = clamped.truncated || void 0;
    totalChars += clamped.chars;
    emit({ type: "node_success", node_id: node15.id, port: record.port });
    return { ok: true, record, output: outputValue, port: record.port, stop: outcome.stop === true, reason: outcome.reason };
  }
  async function runLoopBody(node15, item, index) {
    const entries = wf.edges.filter((edge) => edge.from === node15.id && edge.port === "each").map((edge) => edge.to);
    if (!entries.length) return [];
    const localQueue = entries.map((id) => ({ nodeId: id, payload: item }));
    const visited = /* @__PURE__ */ new Set();
    const outputs = [];
    let localSteps = 0;
    while (localQueue.length && localSteps < limits.maxSteps) {
      localSteps += 1;
      const step = localQueue.shift();
      const target = nodeIndex.get(step.nodeId);
      if (!target || target.disabled || visited.has(target.id)) continue;
      visited.add(target.id);
      const result = await executeNode(target, step.payload);
      if (!result.ok) {
        throw new EngineError("\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + target.name + "\xBB \u0641\u0634\u0644\u062A \u062C\u0648\u0647 \u0627\u0644\u0644\u0641\u0629 \u0631\u0642\u0645 " + (index + 1) + ": " + result.error.message, result.error.code);
      }
      outputs.push(result.output);
      if (result.stop) break;
      followEdges(target, result.port, result.output, localQueue);
    }
    return outputs;
  }
  while (queue.length) {
    if (steps >= limits.maxSteps) {
      run.status = "failed";
      run.error = { code: "too_many_steps", message: "\u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0644\u0641 \u0623\u0643\u062A\u0631 \u0645\u0646 " + limits.maxSteps + " \u062E\u0637\u0648\u0629 \u2014 \u0627\u062A\u0648\u0642\u0641 \u0639\u0634\u0627\u0646 \u0645\u064A\u0639\u0645\u0644\u0634 \u0644\u0641 \u0645\u0641\u062A\u0648\u062D." };
      break;
    }
    if (Date.now() - startedAt > limits.maxRunMs) {
      run.status = "failed";
      run.error = { code: "run_timeout", message: "\u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u062E\u062F \u0623\u0643\u062A\u0631 \u0645\u0646 " + Math.round(limits.maxRunMs / 1e3) + " \u062B\u0627\u0646\u064A\u0629 \u0648\u0627\u062A\u0648\u0642\u0641." };
      break;
    }
    const step = queue.shift();
    steps += 1;
    const node15 = nodeIndex.get(step.nodeId);
    if (!node15) continue;
    if (node15.disabled) {
      run.nodes.push({ node_id: node15.id, name: node15.name, type: node15.type, status: "skipped", reason: "\u0645\u062A\u0639\u0637\u0651\u0644\u0629", attempts: 0, duration_ms: 0 });
      continue;
    }
    if (ran.has(node15.id)) {
      run.nodes.push({ node_id: node15.id, name: node15.name, type: node15.type, status: "skipped", reason: "\u0627\u062A\u0646\u0641\u0651\u0630\u062A \u0642\u0628\u0644 \u0643\u062F\u0647 \u0641\u064A \u0646\u0641\u0633 \u0627\u0644\u062A\u0634\u063A\u064A\u0644", attempts: 0, duration_ms: 0 });
      continue;
    }
    ran.add(node15.id);
    const result = await executeNode(node15, step.payload);
    if (!result.ok) {
      if (node15.onError === "continue" || node15.onError === "branch") {
        result.record.port = node15.onError === "branch" ? "error" : "out";
        const errorPayload = { error: result.error, node_id: node15.id, input: redactValue(step.payload, secrets) };
        const clampedError = clampOutput(errorPayload, limits.maxOutputChars);
        result.record.output = clampedError.value;
        totalChars += clampedError.chars;
        if (node15.onError === "continue") result.record.status = "failed_continued";
        followEdges(node15, result.record.port, errorPayload);
        continue;
      }
      run.status = "failed";
      run.error = {
        code: result.error.code,
        node_id: node15.id,
        node_name: node15.name,
        message: "\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + node15.name + "\xBB \u0641\u0634\u0644\u062A: " + result.error.message
      };
      break;
    }
    if (totalChars > limits.maxTotalChars) {
      run.status = "failed";
      run.error = { code: "output_too_big", message: "\u0645\u062E\u0631\u062C\u0627\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0643\u0628\u0631\u062A \u0639\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u2014 \u0642\u0644\u0651\u0644 \u062D\u062C\u0645 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0644\u064A \u0628\u062A\u062A\u0646\u0642\u0644 \u0628\u064A\u0646 \u0627\u0644\u0639\u064F\u0642\u062F." };
      break;
    }
    finalOutput = result.record.output;
    if (result.stop === true) {
      run.status = "stopped";
      run.notes.push({ node_id: node15.id, at: nowISO2(), message: redactText(String(result.reason || "\u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0627\u062A\u0648\u0642\u0641 \u0639\u0646\u062F \u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + node15.name + "\xBB."), secrets) });
      break;
    }
    const loopItems = result.output && typeof result.output === "object" && Array.isArray(result.output.items) ? result.output.items : null;
    const hasEach = wf.edges.some((edge) => edge.from === node15.id && edge.port === "each");
    if (loopItems && hasEach) {
      const batches = result.output && Array.isArray(result.output.batches) && result.output.batches.length ? result.output.batches : null;
      const listToWalk = batches || loopItems;
      const capped = listToWalk.slice(0, limits.maxLoopItems);
      const results = [];
      let loopError = null;
      for (let index = 0; index < capped.length; index++) {
        if (Date.now() - startedAt > limits.maxRunMs) {
          loopError = new EngineError("\u0627\u0644\u0644\u0641\u0629 \u062E\u062F\u062A \u0623\u0643\u062A\u0631 \u0645\u0646 \u0648\u0642\u062A \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u0633\u0645\u0648\u062D.", "run_timeout");
          break;
        }
        try {
          const itemResults = await runLoopBody(node15, capped[index], index);
          results.push({ index, output: itemResults.length ? itemResults[itemResults.length - 1] : null, steps: itemResults.length });
        } catch (error) {
          loopError = error instanceof EngineError ? error : new EngineError(String(error && error.message || error), "loop_error");
          break;
        }
      }
      if (loopError) {
        run.status = "failed";
        run.error = { code: loopError.code, node_id: node15.id, node_name: node15.name, message: loopError.message };
        break;
      }
      const loopOutput = {
        ...result.output,
        items: capped,
        results,
        count: capped.length,
        mode: batches ? "batch" : "each",
        skipped: Math.max(0, listToWalk.length - capped.length)
      };
      const clampedLoop = clampOutput(redactValue(loopOutput, secrets), limits.maxOutputChars);
      result.record.output = clampedLoop.value;
      totalChars += clampedLoop.chars;
      finalOutput = clampedLoop.value;
      followEdges(node15, "done", loopOutput);
      continue;
    }
    followEdges(node15, result.port, result.output);
  }
  run.status = run.status === "success" && run.error ? "failed" : run.status;
  run.finished_at = nowISO2();
  run.duration_ms = Date.now() - startedAt;
  run.output = finalOutput;
  run.summary = summarize(run);
  return run;
}
function samePort(a, b) {
  const left = String(a || "out"), right = String(b || "out");
  if (left === right || left === "*" || right === "*") return true;
  const single = ["out", "main"];
  return single.indexOf(left) > -1 && single.indexOf(right) > -1;
}
function summarize(run) {
  const total = run.nodes.length;
  const ok2 = run.nodes.filter((node15) => node15.status === "success").length;
  const failed = run.nodes.filter((node15) => node15.status === "failed" || node15.status === "failed_continued").length;
  const skipped = run.nodes.filter((node15) => node15.status === "skipped").length;
  const label = run.status === "success" ? "\u0646\u062C\u062D" : run.status === "stopped" ? "\u0627\u062A\u0648\u0642\u0641" : "\u0641\u0634\u0644";
  return {
    label,
    text: label + " \xB7 " + ok2 + "/" + total + " \u0639\u0642\u062F\u0629 \u0646\u062C\u062D\u062A" + (failed ? " \xB7 " + failed + " \u0641\u0634\u0644\u062A" : "") + (skipped ? " \xB7 " + skipped + " \u0627\u062A\u062E\u0637\u0651\u062A" : "") + " \xB7 " + run.duration_ms + " \u0645\u0644\u0644\u064A",
    ok: ok2,
    failed,
    skipped,
    total
  };
}

// automation/engine/nodes-core.js
var asNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
var toText = (value) => {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};
function compare(left, op, right) {
  const a = left, b = right;
  switch (op) {
    case "eq":
      return String(a) === String(b) || a === b;
    case "neq":
      return !(String(a) === String(b) || a === b);
    case "gt":
      return Number(a) > Number(b);
    case "gte":
      return Number(a) >= Number(b);
    case "lt":
      return Number(a) < Number(b);
    case "lte":
      return Number(a) <= Number(b);
    case "contains":
      return toText(a).indexOf(toText(b)) > -1;
    case "not_contains":
      return toText(a).indexOf(toText(b)) === -1;
    case "starts_with":
      return toText(a).startsWith(toText(b));
    case "ends_with":
      return toText(a).endsWith(toText(b));
    case "exists":
      return a !== void 0 && a !== null && toText(a) !== "";
    case "empty":
      return a === void 0 || a === null || toText(a) === "" || Array.isArray(a) && a.length === 0;
    case "in":
      return Array.isArray(b) ? b.map(String).indexOf(toText(a)) > -1 : toText(b).split(",").map((s) => s.trim()).indexOf(toText(a)) > -1;
    case "matches":
      try {
        return new RegExp(toText(b), "i").test(toText(a));
      } catch {
        throw new EngineError("\u0627\u0644\u062A\u0639\u0628\u064A\u0631 \u0627\u0644\u0646\u0645\u0637\u064A \u0645\u0634 \u0635\u062D: " + toText(b), "bad_regex");
      }
    default:
      throw new EngineError("\u0645\u0642\u0627\u0631\u0646\u0629 \u0645\u0634 \u0645\u0639\u0631\u0648\u0641\u0629: " + op, "bad_operator");
  }
}
async function triggerManual(ctx) {
  const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
  return { output: { started_at: ctx.now(), trigger: "manual", ...input } };
}
async function triggerSchedule(ctx) {
  const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
  return { output: { started_at: ctx.now(), trigger: "schedule", cron: String(ctx.params.cron || ""), ...input } };
}
async function httpRequest(ctx) {
  const method = String(ctx.params.method || "GET").toUpperCase();
  if (["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].indexOf(method) === -1) {
    throw new EngineError("\u0646\u0648\u0639 \u0627\u0644\u0637\u0644\u0628 " + method + " \u0645\u0634 \u0645\u0633\u0645\u0648\u062D.", "bad_method");
  }
  let url = checkUrl(ctx.params.url);
  const query = ctx.params.query && typeof ctx.params.query === "object" ? ctx.params.query : null;
  if (query) {
    const u = new URL(url);
    for (const key of Object.keys(query)) u.searchParams.set(key, String(query[key]));
    url = u.toString();
  }
  const headers = { "Accept": "application/json, text/plain;q=0.9, */*;q=0.5" };
  const given = ctx.params.headers && typeof ctx.params.headers === "object" ? ctx.params.headers : {};
  for (const key of Object.keys(given)) {
    if (/^(host|content-length|connection)$/i.test(key)) continue;
    headers[key] = String(given[key]);
  }
  let body;
  if (ctx.params.body != null && method !== "GET" && method !== "HEAD") {
    if (typeof ctx.params.body === "string") {
      body = ctx.params.body;
      if (!headers["Content-Type"] && !headers["content-type"]) headers["Content-Type"] = "application/json";
    } else {
      body = JSON.stringify(ctx.params.body);
      headers["Content-Type"] = headers["Content-Type"] || headers["content-type"] || "application/json";
    }
  }
  if (!ctx.fetch) throw new EngineError("\u0627\u0644\u0634\u0628\u0643\u0629 \u0645\u0634 \u0645\u062A\u0627\u062D\u0629 \u0641\u064A \u0627\u0644\u0645\u0643\u0627\u0646 \u062F\u0647.", "no_fetch");
  const startedAt = Date.now();
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), Math.min(asNumber(ctx.params.timeout_ms, 15e3), 15e3)) : null;
  let response;
  try {
    response = await ctx.fetch(url, { method, headers, body, signal: controller ? controller.signal : void 0, redirect: "follow" });
  } catch (error) {
    const message = String(error && error.message || error);
    if (/abort/i.test(message)) throw new EngineError("\u0627\u0644\u0637\u0644\u0628 \u062E\u062F \u0648\u0642\u062A \u0623\u0643\u062A\u0631 \u0645\u0646 \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0648\u0627\u062A\u0644\u063A\u0649.", "request_timeout");
    throw new EngineError("\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0648\u0635\u0644 \u0644\u0644\u0631\u0627\u0628\u0637: " + message.slice(0, 200), "network_error");
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text2 = await response.text();
  let parsed = null;
  let isJson = false;
  const contentType = String(response.headers.get("content-type") || "");
  if (contentType.indexOf("json") > -1 || /^[\s]*[[{]/.test(text2)) {
    try {
      parsed = JSON.parse(text2);
      isJson = true;
    } catch {
      isJson = false;
    }
  }
  const capped = text2.slice(0, 6e4);
  if (!response.ok && !ctx.params.allow_error) {
    throw new EngineError("\u0627\u0644\u0633\u064A\u0631\u0641\u0631 \u0631\u062F " + response.status + (response.statusText ? " " + response.statusText : "") + ".", "http_status", { status: response.status });
  }
  return {
    output: {
      url,
      status: response.status,
      ok: response.ok,
      content_type: contentType,
      ms: Date.now() - startedAt,
      json: isJson ? parsed : null,
      text: isJson ? void 0 : capped,
      bytes: text2.length
    }
  };
}
async function logicCondition(ctx) {
  const left = ctx.params.left !== void 0 ? ctx.params.left : ctx.params.field !== void 0 ? ctx.scope.input : void 0;
  const right = ctx.params.right !== void 0 ? ctx.params.right : ctx.params.value;
  const op = String(ctx.params.op || "eq");
  const passed = compare(left, op, right);
  const payload = ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {};
  return {
    /* بنمرّر بيانات العقدة اللي قبلها زي ما هي، وبنضيف نتيجة الشرط جنبها */
    output: { ...payload, passed, op, left: left === void 0 ? null : left, right: right === void 0 ? null : right, input: ctx.input },
    port: passed ? "true" : "false"
  };
}
async function dataSet(ctx) {
  const values = ctx.params.values && typeof ctx.params.values === "object" ? ctx.params.values : {};
  const base = ctx.params.replace === true ? {} : ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {};
  return { output: { ...base, ...values } };
}
async function dataPick(ctx) {
  const paths = Array.isArray(ctx.params.paths) ? ctx.params.paths : String(ctx.params.paths || "").split(",").map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (const path of paths) {
    const parts = String(path).split(".").filter(Boolean);
    let cur = ctx.input;
    let ok2 = true;
    for (const part of parts) {
      if (cur == null || typeof cur !== "object" || !(part in cur)) {
        ok2 = false;
        break;
      }
      cur = cur[part];
    }
    if (ok2) {
      let target = out;
      for (let i = 0; i < parts.length - 1; i++) {
        target[parts[i]] = target[parts[i]] || {};
        target = target[parts[i]];
      }
      target[parts[parts.length - 1]] = cur;
    }
  }
  return { output: out };
}
async function dataFilter(ctx) {
  const listPath = String(ctx.params.path || "items");
  const list = listPath.split(".").reduce((cur, part) => cur && typeof cur === "object" ? cur[part] : void 0, ctx.input);
  if (!Array.isArray(list)) throw new EngineError("\u0645\u0641\u064A\u0634 \u0642\u0627\u0626\u0645\u0629 \u0641\u064A \xAB" + listPath + "\xBB \u2014 \u0627\u0644\u0639\u0642\u062F\u0629 \u0645\u062D\u062A\u0627\u062C\u0629 \u0645\u0635\u0641\u0648\u0641\u0629.", "no_list");
  const field = String(ctx.params.field || "");
  const op = String(ctx.params.op || "exists");
  const value = ctx.params.value;
  const kept = list.filter((item) => {
    const left = field ? field.split(".").reduce((cur, part) => cur && typeof cur === "object" ? cur[part] : void 0, item) : item;
    return compare(left, op, value);
  });
  return { output: { ...ctx.input && typeof ctx.input === "object" ? ctx.input : {}, items: kept, count: kept.length, total: list.length } };
}
async function textTemplate(ctx) {
  const template2 = String(ctx.params.template || "");
  const text2 = template2;
  const base = ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input) ? ctx.input : {};
  return { output: { ...base, text: text2 } };
}
async function flowDelay(ctx) {
  const ms = Math.max(0, Math.min(asNumber(ctx.params.ms, 500), 5e3));
  await new Promise((resolve) => setTimeout(resolve, ms));
  return { output: ctx.input, vars: {} };
}
async function flowStop(ctx) {
  return { output: ctx.input, stop: true, reason: String(ctx.params.reason || "\u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0627\u062A\u0648\u0642\u0641 \u0628\u0646\u062C\u0627\u062D \u0639\u0646\u062F \u0627\u0644\u0639\u0642\u062F\u0629 \u0627\u0644\u0644\u064A \u0642\u0628\u0644 \u0627\u0644\u0623\u062E\u064A\u0631\u0629.") };
}
async function logNote(ctx) {
  const message = toText(ctx.params.message);
  ctx.log(message);
  return { output: ctx.input };
}
var CORE_NODES = {
  "trigger.manual": triggerManual,
  "trigger.schedule": triggerSchedule,
  "http.request": httpRequest,
  "logic.condition": logicCondition,
  "data.set": dataSet,
  "data.pick": dataPick,
  "data.filter": dataFilter,
  "text.template": textTemplate,
  "flow.delay": flowDelay,
  "flow.stop": flowStop,
  "log.note": logNote
};

// automation/engine/bridge.js
function registryFromNodes(nodes, options = {}) {
  const registry = {};
  for (const node15 of nodes || []) {
    if (!node15 || !node15.id || typeof node15.execute !== "function") continue;
    registry[node15.id] = async (ctx) => {
      let result;
      try {
        result = await node15.execute({
          input: ctx.input,
          params: ctx.params,
          vars: ctx.vars,
          secrets: ctx.env || {},
          http: ctx.fetch,
          runIsolated: options.runIsolated,
          log: ctx.log,
          request: options.request || {}
        });
      } catch (error) {
        throw error instanceof EngineError ? error : new EngineError(
          "\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + (node15.name || node15.id) + "\xBB \u0648\u0642\u0639\u062A: " + String(error && error.message || error).slice(0, 300),
          "node_threw"
        );
      }
      if (!result || typeof result !== "object") {
        throw new EngineError("\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + (node15.name || node15.id) + "\xBB \u0631\u062C\u0651\u0639\u062A \u0631\u062F \u0645\u0634 \u0645\u0641\u0647\u0648\u0645.", "bad_node_result");
      }
      if (result.ok === false) {
        throw new EngineError(String(result.error || "\u0627\u0644\u0639\u0642\u062F\u0629 \xAB" + (node15.name || node15.id) + "\xBB \u0641\u0634\u0644\u062A."), "node_failed");
      }
      let data = result.data === void 0 ? null : result.data;
      const branch = data && typeof data === "object" && data.branch != null ? String(data.branch) : "main";
      if (branch !== "main" && data && typeof data === "object" && !Array.isArray(data) && ctx.input && typeof ctx.input === "object" && !Array.isArray(ctx.input)) {
        data = { ...ctx.input, ...data };
      }
      return { output: data, port: branch };
    };
  }
  return registry;
}
function serverBlockedNode(id, name, reason) {
  return async () => {
    throw new EngineError(reason, "node_not_on_server", { node_type: id, node_name: name });
  };
}

// automation/engine/server-nodes.js
var SERVER_NODES = {
  code: serverBlockedNode("code", "\u0643\u0648\u062F JS", "\u0639\u0642\u062F\u0629 \u0627\u0644\u0643\u0648\u062F \u0628\u062A\u0634\u062A\u063A\u0644 \u0645\u0639\u0632\u0648\u0644\u0629 \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D \u0628\u0633 \u2014 \u0627\u0644\u0633\u064A\u0631\u0641\u0631 \u0645\u0627\u0628\u064A\u0646\u0641\u0651\u0630\u0634 \u0643\u0648\u062F \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 (\u0635\u0641\u0631 eval). \u0634\u064A\u0644 \u0627\u0644\u0639\u0642\u062F\u0629 \u0623\u0648 \u0634\u063A\u0651\u0644 \u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0645\u0646 \u0627\u0644\u0644\u0648\u062D\u0629."),
  ai: serverBlockedNode("ai", "\u0648\u0643\u064A\u0644 \u0630\u0643\u0627\u0621 \u0627\u0635\u0637\u0646\u0627\u0639\u064A", "\u0639\u0642\u062F\u0629 \u0627\u0644\u0630\u0643\u0627\u0621 \u0645\u062D\u062A\u0627\u062C\u0629 \u0645\u0641\u062A\u0627\u062D \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A\u0643\u060C \u0648\u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0645\u0634 \u0628\u062A\u0648\u0635\u0644 \u0644\u0644\u0633\u064A\u0631\u0641\u0631. \u0634\u063A\u0651\u0644\u0647\u0627 \u0645\u0646 \u0627\u0644\u0644\u0648\u062D\u0629 \u0623\u0648 \u0627\u0633\u062A\u0628\u062F\u0644\u0647\u0627 \u0628\u0639\u0642\u062F\u0629 \u0637\u0644\u0628 HTTP.")
};

// automation/nodes/_util.js
function ok(data) {
  return { ok: true, data: data === void 0 ? null : data, error: null };
}
function fail(error, data) {
  var msg = error && error.message ? error.message : error;
  return { ok: false, data: data === void 0 ? null : data, error: String(msg == null ? "\u062E\u0637\u0623 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641" : msg) };
}
function isObj(v) {
  return v != null && typeof v === "object" && !Array.isArray(v);
}
function splitPath(path) {
  return String(path == null ? "" : path).replace(/\[(\d+)\]/g, ".$1").split(".").filter(function(s) {
    return s !== "";
  });
}
function get(obj, path, fallback) {
  if (path == null || path === "") return obj === void 0 ? fallback : obj;
  var parts = splitPath(path);
  var cur = obj;
  for (var i = 0; i < parts.length; i++) {
    if (cur == null) return fallback;
    cur = cur[parts[i]];
  }
  return cur === void 0 ? fallback : cur;
}
function setPath(obj, path, value) {
  var parts = splitPath(path);
  if (!parts.length) return obj;
  var cur = obj;
  for (var i = 0; i < parts.length - 1; i++) {
    var k = parts[i];
    if (cur[k] == null || typeof cur[k] !== "object") cur[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}
function toText2(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v, null, 2);
  } catch (e) {
    return String(v);
  }
}
function parseJson(text2) {
  if (typeof text2 !== "string") return { ok: true, value: text2 };
  var t = text2.trim();
  if (!t) return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(t) };
  } catch (e) {
    return { ok: false, error: "\u0646\u0635 JSON \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: " + e.message };
  }
}
function maskSecret(v) {
  if (v == null) return v;
  var s = String(v);
  if (s.length <= 8) return "\u2022\u2022\u2022\u2022";
  return "\u2022\u2022\u2022\u2022" + s.slice(-4);
}
function scrub(text2, secrets) {
  var out = String(text2 == null ? "" : text2);
  if (!secrets) return out;
  Object.keys(secrets).forEach(function(k) {
    var v = secrets[k];
    if (typeof v === "string" && v.length >= 8) out = out.split(v).join("\u2022\u2022\u2022\u2022");
  });
  return out;
}
function num(v) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))) return Number(v);
  return null;
}
var OPERATORS = [
  { value: "eq", label: "\u064A\u0633\u0627\u0648\u064A (=)" },
  { value: "neq", label: "\u0644\u0627 \u064A\u0633\u0627\u0648\u064A (\u2260)" },
  { value: "gt", label: "\u0623\u0643\u0628\u0631 \u0645\u0646 (>)" },
  { value: "lt", label: "\u0623\u0635\u063A\u0631 \u0645\u0646 (<)" },
  { value: "gte", label: "\u0623\u0643\u0628\u0631 \u0623\u0648 \u064A\u0633\u0627\u0648\u064A (\u2265)" },
  { value: "lte", label: "\u0623\u0635\u063A\u0631 \u0623\u0648 \u064A\u0633\u0627\u0648\u064A (\u2264)" },
  { value: "contains", label: "\u064A\u062D\u062A\u0648\u064A" },
  { value: "not_contains", label: "\u0644\u0627 \u064A\u062D\u062A\u0648\u064A" },
  { value: "starts_with", label: "\u064A\u0628\u062F\u0623 \u0628\u0640" },
  { value: "ends_with", label: "\u064A\u0646\u062A\u0647\u064A \u0628\u0640" },
  { value: "empty", label: "\u0641\u0627\u0636\u064A" },
  { value: "not_empty", label: "\u0645\u0634 \u0641\u0627\u0636\u064A" },
  { value: "in", label: "\u0636\u0645\u0646 \u0642\u0627\u0626\u0645\u0629" },
  { value: "regex", label: "\u064A\u0637\u0627\u0628\u0642 \u0646\u0645\u0637" }
];
function compare2(left, op, right) {
  var a = left, b = right;
  switch (op) {
    case "eq":
      return looseEq(a, b);
    case "neq":
      return !looseEq(a, b);
    case "gt":
      return cmp(a, b) > 0;
    case "lt":
      return cmp(a, b) < 0;
    case "gte":
      return cmp(a, b) >= 0;
    case "lte":
      return cmp(a, b) <= 0;
    case "contains":
      if (Array.isArray(a)) return a.some(function(x) {
        return looseEq(x, b);
      });
      return toText2(a).toLowerCase().indexOf(toText2(b).toLowerCase()) !== -1;
    case "not_contains":
      if (Array.isArray(a)) return !a.some(function(x) {
        return looseEq(x, b);
      });
      return toText2(a).toLowerCase().indexOf(toText2(b).toLowerCase()) === -1;
    case "starts_with":
      return toText2(a).toLowerCase().indexOf(toText2(b).toLowerCase()) === 0;
    case "ends_with": {
      var sa = toText2(a).toLowerCase(), sb = toText2(b).toLowerCase();
      return sb === "" || sa.slice(-sb.length) === sb;
    }
    case "empty":
      return a == null || a === "" || Array.isArray(a) && a.length === 0 || isObj(a) && Object.keys(a).length === 0;
    case "not_empty":
      return !(a == null || a === "" || Array.isArray(a) && a.length === 0 || isObj(a) && Object.keys(a).length === 0);
    case "in": {
      var list = Array.isArray(b) ? b : String(b == null ? "" : b).split(",").map(function(s) {
        return s.trim();
      });
      return list.some(function(x) {
        return looseEq(x, a);
      });
    }
    case "regex":
      try {
        return new RegExp(String(b == null ? "" : b)).test(toText2(a));
      } catch (e) {
        return false;
      }
    default:
      return false;
  }
}
function looseEq(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a === "object" || typeof b === "object") {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch (e) {
      return false;
    }
  }
  var na = num(a), nb = num(b);
  if (na !== null && nb !== null) return na === nb;
  return toText2(a).trim().toLowerCase() === toText2(b).trim().toLowerCase();
}
function cmp(a, b) {
  var na = num(a), nb = num(b);
  if (na !== null && nb !== null) return na === nb ? 0 : na > nb ? 1 : -1;
  var sa = toText2(a), sb = toText2(b);
  return sa === sb ? 0 : sa > sb ? 1 : -1;
}
function template(str2, scope) {
  return String(str2 == null ? "" : str2).replace(/\{\{\s*([^}]+?)\s*\}\}/g, function(m, expr) {
    var v = get(scope, expr.trim(), void 0);
    if (v === void 0) return m;
    return typeof v === "object" ? toText2(v) : String(v);
  });
}
async function httpCall(ctx, req) {
  var doFetch = ctx && typeof ctx.http === "function" ? ctx.http : typeof fetch === "function" ? fetch : null;
  if (!doFetch) return { ok: false, error: "\u0637\u0644\u0628 \u0627\u0644\u0634\u0628\u0643\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u0641\u064A \u0628\u064A\u0626\u0629 \u0627\u0644\u062A\u0634\u063A\u064A\u0644" };
  var ms = Number(req.timeoutMs) || 3e4;
  var ctrl = typeof AbortController === "function" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function() {
    ctrl.abort();
  }, ms) : null;
  try {
    var res = await doFetch(req.url, {
      method: req.method || "GET",
      headers: req.headers || {},
      body: req.body == null ? void 0 : req.body,
      signal: ctrl ? ctrl.signal : void 0
    });
    var text2 = await res.text();
    if (timer) clearTimeout(timer);
    return { ok: res.ok, status: res.status, statusText: res.statusText, headers: res.headers, text: text2 };
  } catch (e) {
    if (timer) clearTimeout(timer);
    var m = e && e.name === "AbortError" ? "\u0627\u0646\u062A\u0647\u062A \u0645\u0647\u0644\u0629 \u0627\u0644\u0637\u0644\u0628 (" + ms + " \u0645\u0644\u0644\u064A)" : e && e.message ? e.message : "\u0641\u0634\u0644 \u0627\u0644\u0637\u0644\u0628";
    return { ok: false, error: m };
  }
}
function headerGet(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return headers.get(name) || "";
  var want = String(name).toLowerCase();
  var keys = Object.keys(headers);
  for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === want) return headers[keys[i]];
  return "";
}

// automation/nodes/trigger.js
var WEEKDAYS2 = [
  { value: "0", label: "\u0627\u0644\u0623\u062D\u062F" },
  { value: "1", label: "\u0627\u0644\u0627\u062B\u0646\u064A\u0646" },
  { value: "2", label: "\u0627\u0644\u062B\u0644\u0627\u062B\u0627\u0621" },
  { value: "3", label: "\u0627\u0644\u0623\u0631\u0628\u0639\u0627\u0621" },
  { value: "4", label: "\u0627\u0644\u062E\u0645\u064A\u0633" },
  { value: "5", label: "\u0627\u0644\u062C\u0645\u0639\u0629" },
  { value: "6", label: "\u0627\u0644\u0633\u0628\u062A" }
];
var node = {
  id: "trigger",
  group: "trigger",
  name: "\u0627\u0644\u0645\u064F\u0634\u063A\u0650\u0651\u0644",
  icon: "\u26A1",
  color: "#f59e0b",
  description: "\u064A\u0628\u062F\u0623 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u0645\u0633\u0627\u0631: \u064A\u062F\u0648\u064A\u064B\u0627\u060C \u0628\u062C\u062F\u0648\u0644\u0629 \u0632\u0645\u0646\u064A\u0629\u060C \u0623\u0648 \u0639\u0646 \u0637\u0631\u064A\u0642 \u0648\u064A\u0628 \u0647\u0648\u0643.",
  inputs: 0,
  outputs: [{ id: "main", label: "\u0628\u062F\u0627\u064A\u0629" }],
  fields: [
    {
      key: "mode",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u062A\u0634\u063A\u064A\u0644",
      type: "select",
      required: true,
      default: "manual",
      options: [{ value: "manual", label: "\u064A\u062F\u0648\u064A" }, { value: "schedule", label: "\u062C\u062F\u0648\u0644\u0629" }, { value: "webhook", label: "\u0648\u064A\u0628 \u0647\u0648\u0643" }]
    },
    {
      key: "preset",
      label: "\u0627\u0644\u062A\u0643\u0631\u0627\u0631",
      type: "select",
      required: true,
      default: "hourly",
      options: [
        { value: "hourly", label: "\u0643\u0644 \u0633\u0627\u0639\u0629" },
        { value: "daily", label: "\u0643\u0644 \u064A\u0648\u0645" },
        { value: "weekly", label: "\u0643\u0644 \u0623\u0633\u0628\u0648\u0639" },
        { value: "cron", label: "\u062A\u0639\u0628\u064A\u0631 cron" }
      ],
      showIf: { field: "mode", equals: "schedule" }
    },
    {
      key: "time",
      label: "\u0627\u0644\u0648\u0642\u062A (HH:MM)",
      type: "text",
      required: false,
      default: "09:00",
      placeholder: "09:00",
      showIf: { field: "preset", in: ["daily", "weekly"] }
    },
    {
      key: "weekday",
      label: "\u0627\u0644\u064A\u0648\u0645",
      type: "select",
      required: false,
      default: "0",
      options: WEEKDAYS2,
      showIf: { field: "preset", equals: "weekly" }
    },
    {
      key: "cron",
      label: "\u062A\u0639\u0628\u064A\u0631 cron",
      type: "text",
      required: true,
      default: "0 * * * *",
      placeholder: "\u062F\u0642\u064A\u0642\u0629 \u0633\u0627\u0639\u0629 \u064A\u0648\u0645 \u0634\u0647\u0631 \u0623\u0633\u0628\u0648\u0639",
      help: "\u0645\u062B\u0627\u0644: 0 9 * * * = \u0643\u0644 \u064A\u0648\u0645 \u0669 \u0635\u0628\u0627\u062D\u064B\u0627",
      showIf: { field: "preset", equals: "cron" }
    },
    {
      key: "timezone",
      label: "\u0627\u0644\u0645\u0646\u0637\u0642\u0629 \u0627\u0644\u0632\u0645\u0646\u064A\u0629",
      type: "text",
      required: false,
      default: "Africa/Cairo",
      showIf: { field: "mode", equals: "schedule" }
    },
    {
      key: "payload",
      label: "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0628\u062F\u0627\u064A\u0629 (JSON)",
      type: "code",
      required: false,
      default: "",
      placeholder: '{"text":"\u0645\u0631\u062D\u0628\u0627"}',
      help: "\u0627\u062E\u062A\u064A\u0627\u0631\u064A \u2014 \u062A\u064F\u0645\u0631\u064E\u0651\u0631 \u0643\u0645\u062F\u062E\u0644 \u0644\u0644\u0645\u0633\u0627\u0631."
    },
    {
      key: "webhookSecret",
      label: "\u0633\u0631 \u0627\u0644\u0648\u064A\u0628 \u0647\u0648\u0643",
      type: "password",
      required: false,
      default: "",
      help: "\u0644\u0648 \u0645\u062D\u062F\u062F\u060C \u0644\u0627\u0632\u0645 \u064A\u064A\u062C\u064A \u0641\u064A \u0647\u064A\u062F\u0631 x-webhook-secret.",
      showIf: { field: "mode", equals: "webhook" }
    }
  ],
  /* المحرك بيقرأ دي عشان يسجّل الجدولة */
  schedule: function(params) {
    var p = params || {};
    if (p.mode !== "schedule") return null;
    var tz = p.timezone || "Africa/Cairo";
    if (p.preset === "hourly") return { kind: "interval", minutes: 60, timezone: tz };
    if (p.preset === "daily") return { kind: "cron", expr: minuteHour(p.time, "daily"), timezone: tz };
    if (p.preset === "weekly") return { kind: "cron", expr: minuteHour(p.time, "weekly", p.weekday), timezone: tz };
    if (p.preset === "cron") return { kind: "cron", expr: String(p.cron || "0 * * * *").trim(), timezone: tz };
    return null;
  },
  /* وصف قصير يظهر على الكانفاس */
  subtitle: function(params) {
    var p = params || {};
    if (p.mode === "manual") return "\u064A\u062F\u0648\u064A";
    if (p.mode === "webhook") return "\u0648\u064A\u0628 \u0647\u0648\u0643";
    if (p.preset === "hourly") return "\u0643\u0644 \u0633\u0627\u0639\u0629";
    if (p.preset === "daily") return "\u0643\u0644 \u064A\u0648\u0645 " + (p.time || "09:00");
    if (p.preset === "weekly") return "\u0643\u0644 \u0623\u0633\u0628\u0648\u0639 " + (p.time || "09:00");
    return "cron: " + (p.cron || "");
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var mode = p.mode || "manual";
    var at = (/* @__PURE__ */ new Date()).toISOString();
    if (mode === "manual") {
      var payload = ctx.input == null ? null : ctx.input;
      if (p.payload && String(p.payload).trim()) {
        var parsed = parseJson(p.payload);
        if (!parsed.ok) return fail("\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0628\u062F\u0627\u064A\u0629 \u0645\u0634 JSON \u0635\u0627\u0644\u062D");
        payload = parsed.value;
      }
      return ok({ startedBy: "manual", at, payload });
    }
    if (mode === "schedule") {
      var sched = node.schedule(p);
      if (!sched) return fail("\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u062C\u062F\u0648\u0644\u0629 \u0646\u0627\u0642\u0635\u0629");
      return ok({ startedBy: "schedule", at, schedule: sched, payload: ctx.input == null ? null : ctx.input });
    }
    var req = ctx && ctx.request || {};
    var headers = req.headers || {};
    var secret = String(p.webhookSecret || "");
    var given = headerOf(headers, "x-webhook-secret");
    if (secret && given !== secret) return fail("\u0633\u0631 \u0627\u0644\u0648\u064A\u0628 \u0647\u0648\u0643 \u063A\u064A\u0631 \u0645\u0637\u0627\u0628\u0642", { startedBy: "webhook" });
    return ok({
      startedBy: "webhook",
      at,
      method: req.method || "POST",
      query: req.query || {},
      headers,
      payload: ctx.input == null ? null : ctx.input
    });
  }
};
function minuteHour(time, preset, weekday) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(time || "09:00").trim());
  var hh = m ? Number(m[1]) : 9;
  var mm = m ? Number(m[2]) : 0;
  if (hh < 0 || hh > 23) hh = 9;
  if (mm < 0 || mm > 59) mm = 0;
  if (preset === "weekly") return mm + " " + hh + " * * " + (weekday == null ? "0" : String(weekday));
  return mm + " " + hh + " * * *";
}
function headerOf(headers, name) {
  var want = String(name).toLowerCase();
  var keys = Object.keys(headers || {});
  for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === want) return headers[keys[i]];
  return "";
}
var trigger_default = node;

// automation/nodes/http.js
var SENSITIVE = /authorization|api[-_]?key|token|secret|cookie|password/i;
var node2 = {
  id: "http",
  group: "dev",
  name: "\u0637\u0644\u0628 HTTP",
  icon: "\u{1F310}",
  color: "#3b82f6",
  description: "\u064A\u0628\u0639\u062A \u0637\u0644\u0628 \u0644\u062E\u062F\u0645\u0629 \u062E\u0627\u0631\u062C\u064A\u0629 \u0648\u064A\u0631\u062C\u0651\u0639 \u0627\u0644\u0631\u062F (JSON \u0623\u0648 \u0646\u0635).",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0627\u0644\u0631\u062F" }],
  fields: [
    {
      key: "method",
      label: "\u0646\u0648\u0639 \u0627\u0644\u0637\u0644\u0628",
      type: "select",
      required: true,
      default: "GET",
      options: [
        { value: "GET", label: "GET" },
        { value: "POST", label: "POST" },
        { value: "PUT", label: "PUT" },
        { value: "DELETE", label: "DELETE" },
        { value: "PATCH", label: "PATCH" }
      ]
    },
    {
      key: "url",
      label: "\u0627\u0644\u0631\u0627\u0628\u0637",
      type: "text",
      required: true,
      placeholder: "https://api.example.com/v1/items",
      help: "\u062A\u0642\u062F\u0631 \u062A\u0633\u062A\u062E\u062F\u0645 {{input.field}} \u062C\u0648\u0647 \u0627\u0644\u0631\u0627\u0628\u0637."
    },
    {
      key: "headers",
      label: "\u0627\u0644\u0647\u064A\u062F\u0631\u0632",
      type: "keyvalue",
      required: false,
      default: [],
      help: "\u0645\u062B\u0627\u0644: Authorization = Bearer ..."
    },
    { key: "query", label: "\u0628\u0627\u0631\u0627\u0645\u064A\u062A\u0631\u0627\u062A \u0627\u0644\u0631\u0627\u0628\u0637", type: "keyvalue", required: false, default: [] },
    {
      key: "bodyType",
      label: "\u0646\u0648\u0639 \u0627\u0644\u062C\u0633\u0645",
      type: "select",
      required: false,
      default: "none",
      options: [
        { value: "none", label: "\u0628\u062F\u0648\u0646" },
        { value: "json", label: "JSON" },
        { value: "text", label: "\u0646\u0635" },
        { value: "form", label: "\u0646\u0645\u0648\u0630\u062C (form)" }
      ]
    },
    {
      key: "body",
      label: "\u0627\u0644\u062C\u0633\u0645",
      type: "code",
      required: false,
      default: "",
      placeholder: '{"name":"{{input.name}}"}',
      showIf: { field: "bodyType", in: ["json", "text", "form"] }
    },
    { key: "timeoutMs", label: "\u0627\u0644\u0645\u0647\u0644\u0629 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)", type: "number", required: false, default: 3e4 },
    { key: "failOnError", label: "\u064A\u0641\u0634\u0644 \u0644\u0648 \u0627\u0644\u0631\u062F \u0641\u064A\u0647 \u062E\u0637\u0623", type: "boolean", required: false, default: true },
    {
      key: "responsePath",
      label: "\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u062D\u0642\u0644 \u0645\u0646 \u0627\u0644\u0631\u062F",
      type: "text",
      required: false,
      default: "",
      placeholder: "data.items",
      help: "\u0627\u062E\u062A\u064A\u0627\u0631\u064A \u2014 \u064A\u0631\u062C\u0651\u0639 \u0627\u0644\u062D\u0642\u0644 \u062F\u0647 \u0628\u0633 \u0641\u064A data.result."
    }
  ],
  subtitle: function(p) {
    return (p && p.method ? p.method : "GET") + " " + String(p && p.url || "").replace(/^https?:\/\//, "").slice(0, 40);
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var scope = { input: ctx.input, params: p, vars: ctx.vars || {} };
    var url = template(p.url, scope);
    if (!url) return fail("\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0637\u0644\u0648\u0628");
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    var qs = toPairs(p.query, scope);
    if (qs.length) {
      var sep = url.indexOf("?") === -1 ? "?" : "&";
      url += sep + qs.map(function(kv) {
        return encodeURIComponent(kv[0]) + "=" + encodeURIComponent(kv[1]);
      }).join("&");
    }
    var headers = {};
    toPairs(p.headers, scope).forEach(function(kv) {
      if (kv[0]) headers[kv[0]] = kv[1];
    });
    var bodyType = p.bodyType || "none";
    var body;
    if (bodyType === "json") {
      var raw = template(p.body, scope);
      var parsed = parseJson(raw);
      if (!parsed.ok) return fail("\u062C\u0633\u0645 JSON \u063A\u064A\u0631 \u0635\u0627\u0644\u062D: " + parsed.error);
      body = JSON.stringify(parsed.value);
      if (!headerGet(headers, "content-type")) headers["Content-Type"] = "application/json";
    } else if (bodyType === "form") {
      body = new URLSearchParams(toPairs(p.body, scope)).toString();
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else if (bodyType === "text") {
      body = template(p.body, scope);
      if (!headerGet(headers, "content-type")) headers["Content-Type"] = "text/plain; charset=utf-8";
    }
    var res = await httpCall(ctx, { url, method: String(p.method || "GET").toUpperCase(), headers, body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(res.error, { url });
    var ctype = headerGet(res.headers, "content-type");
    var parsedBody = null;
    if (/json/i.test(ctype) || /^\s*[\[{]/.test(res.text || "")) parsedBody = parseJson(res.text).value;
    var safeHeaders = {};
    Object.keys(headers || {}).forEach(function(k) {
      safeHeaders[k] = SENSITIVE.test(k) ? maskSecret(headers[k]) : headers[k];
    });
    var data = {
      status: res.status,
      ok: !!res.ok,
      url,
      requestHeaders: safeHeaders,
      contentType: ctype,
      json: parsedBody,
      text: res.text,
      body: parsedBody === null ? res.text : parsedBody
    };
    if (p.responsePath) data.result = get(parsedBody === null ? res.text : parsedBody, p.responsePath, null);
    if (!res.ok && p.failOnError !== false) {
      return fail("HTTP " + res.status + (res.statusText ? " " + res.statusText : ""), data);
    }
    return ok(data);
  }
};
function toPairs(v, scope) {
  if (!v) return [];
  if (isObj(v)) {
    if (Array.isArray(v.items)) return toPairs(v.items, scope);
    return Object.keys(v).map(function(k) {
      return [k, template(v[k], scope)];
    });
  }
  if (Array.isArray(v)) {
    return v.map(function(row) {
      if (Array.isArray(row)) return [template(row[0], scope), template(row[1], scope)];
      if (isObj(row)) return [template(row.key || row.name, scope), template(row.value, scope)];
      var s = String(row);
      var i = s.indexOf("=");
      return i === -1 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
    }).filter(function(kv) {
      return kv[0];
    });
  }
  return String(v).split("\n").map(function(line) {
    var i = line.indexOf("=");
    return i === -1 ? [line.trim(), ""] : [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }).filter(function(kv) {
    return kv[0];
  });
}
var http_default = node2;

// automation/nodes/condition.js
var node3 = {
  id: "condition",
  group: "logic",
  name: "\u0634\u0631\u0637 (If)",
  icon: "\u{1F500}",
  color: "#8b5cf6",
  description: "\u064A\u0642\u0627\u0631\u0646 \u0642\u064A\u0645 \u0648\u064A\u0642\u0633\u0651\u0645 \u0627\u0644\u0645\u0633\u0627\u0631 \u0644\u0641\u0631\u0639\u064A\u0646: \u0635\u062D \u0623\u0648 \u062E\u0637\u0623.",
  inputs: 1,
  outputs: [
    { id: "true", label: "\u0635\u062D", color: "#22c55e" },
    { id: "false", label: "\u062E\u0637\u0623", color: "#ef4444" }
  ],
  fields: [
    {
      key: "combinator",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u062C\u0645\u0639",
      type: "select",
      required: true,
      default: "and",
      options: [{ value: "and", label: "\u0643\u0644 \u0627\u0644\u0634\u0631\u0648\u0637 (\u0648)" }, { value: "or", label: "\u0623\u064A \u0634\u0631\u0637 (\u0623\u0648)" }]
    },
    {
      key: "conditions",
      label: "\u0627\u0644\u0634\u0631\u0648\u0637",
      type: "conditionlist",
      required: true,
      default: [{ left: "input.value", op: "eq", right: "" }],
      help: "\u064A\u0633\u0627\u0631: \u0645\u0633\u0627\u0631 \u0632\u064A input.status \u0623\u0648 {{input.total}} \u2014 \u064A\u0645\u064A\u0646: \u0627\u0644\u0642\u064A\u0645\u0629 \u0627\u0644\u0644\u064A \u062A\u0642\u0627\u0631\u0646 \u0628\u064A\u0647\u0627."
    },
    { key: "invert", label: "\u0627\u0639\u0643\u0633 \u0627\u0644\u0646\u062A\u064A\u062C\u0629", type: "boolean", required: false, default: false }
  ],
  operators: OPERATORS,
  subtitle: function(p) {
    var rows = p && p.conditions || [];
    if (!rows.length) return "\u0628\u062F\u0648\u0646 \u0634\u0631\u0648\u0637";
    var first = rows[0];
    var txt = String(first.left || "") + " " + opLabel(first.op) + " " + toText2(first.right);
    return rows.length > 1 ? txt + " (+" + (rows.length - 1) + ")" : txt;
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var rows = Array.isArray(p.conditions) ? p.conditions : [];
    if (!rows.length) return fail("\u0645\u0641\u064A\u0634 \u0634\u0631\u0648\u0637 \u0645\u062D\u062F\u062F\u0629");
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var results = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      var left = resolveLeft(r.left, scope);
      var right = r.right;
      var pass = compare2(left, r.op || "eq", right);
      results.push({ left: r.left, op: r.op || "eq", right, value: left, pass });
    }
    var result = p.combinator === "or" ? results.some(function(x) {
      return x.pass;
    }) : results.every(function(x) {
      return x.pass;
    });
    if (p.invert === true) result = !result;
    return ok({ result, branch: result ? "true" : "false", rows: results });
  }
};
function resolveLeft(left, scope) {
  var s = String(left == null ? "" : left).trim();
  var m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(s);
  if (m) return get(scope, m[1]);
  if (!s) return void 0;
  var v = get(scope, s, void 0);
  if (v !== void 0) return v;
  if (s.indexOf("input.") === 0) return get(scope.input, s.slice(6), void 0);
  if (s.indexOf("vars.") === 0) return get(scope.vars, s.slice(5), void 0);
  return s;
}
function opLabel(op) {
  var hit2 = OPERATORS.filter(function(o) {
    return o.value === op;
  })[0];
  return hit2 ? hit2.label : "=";
}
var condition_default = node3;

// automation/nodes/code.js
var node4 = {
  id: "code",
  group: "logic",
  name: "\u0643\u0648\u062F JS",
  icon: "\u{1F9E9}",
  color: "#0ea5e9",
  description: "\u062A\u0634\u063A\u064A\u0644 \u0643\u0648\u062F JavaScript \u0642\u0635\u064A\u0631 \u0641\u064A \u0628\u064A\u0626\u0629 \u0645\u0639\u0632\u0648\u0644\u0629 (\u0628\u062F\u0648\u0646 DOM) \u0648\u062A\u0631\u062C\u064A\u0639 \u0627\u0644\u0646\u0627\u062A\u062C.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0627\u0644\u0646\u0627\u062A\u062C" }],
  fields: [
    {
      key: "code",
      label: "\u0627\u0644\u0643\u0648\u062F",
      type: "code",
      required: true,
      language: "javascript",
      default: "return { total: (input.items || []).length };",
      help: "\u0627\u0644\u0645\u062A\u0627\u062D: input\u060C vars\u060C params\u060C console.log. \u0644\u0627\u0632\u0645 \u062A\u0633\u062A\u062E\u062F\u0645 return \u0644\u0644\u0646\u0627\u062A\u062C."
    },
    {
      key: "outputMode",
      label: "\u0646\u0648\u0639 \u0627\u0644\u0646\u0627\u062A\u062C",
      type: "select",
      required: false,
      default: "auto",
      options: [{ value: "auto", label: "\u062A\u0644\u0642\u0627\u0626\u064A" }, { value: "json", label: "JSON" }, { value: "text", label: "\u0646\u0635" }]
    },
    { key: "timeoutMs", label: "\u0627\u0644\u0645\u0647\u0644\u0629 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)", type: "number", required: false, default: 5e3 }
  ],
  subtitle: function() {
    return "\u0643\u0648\u062F \u0645\u062E\u0635\u0635";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var code = String(p.code == null ? "" : p.code);
    if (!code.trim()) return fail("\u0627\u0644\u0643\u0648\u062F \u0641\u0627\u0636\u064A");
    var scope = { input: ctx.input == null ? null : ctx.input, vars: ctx.vars || {}, params: p };
    var timeoutMs = Math.max(200, Number(p.timeoutMs) || 5e3);
    var run = null;
    if (ctx && typeof ctx.runIsolated === "function") {
      run = await ctx.runIsolated(code, scope, timeoutMs);
    } else {
      run = await runInWorker(code, scope, timeoutMs);
    }
    if (run.error) return fail(run.error);
    var out = run.result;
    var mode = p.outputMode || "auto";
    if (mode === "json" && typeof out === "string") {
      var parsed = parseJson(out);
      if (!parsed.ok) return fail("\u0627\u0644\u0646\u0627\u062A\u062C \u0645\u0634 JSON \u0635\u0627\u0644\u062D");
      out = parsed.value;
    } else if (mode === "text") {
      out = typeof out === "object" ? JSON.stringify(out) : String(out == null ? "" : out);
    }
    return ok({ result: out === void 0 ? null : out, logs: scrub((run.logs || []).join("\n"), ctx && ctx.secrets) });
  }
};
function runInWorker(code, scope, timeoutMs) {
  return new Promise(function(resolve) {
    if (typeof Worker !== "function" || typeof Blob !== "function") {
      return resolve(runInline(code, scope));
    }
    var src = [
      "self.onmessage = async function (e) {",
      "  var logs = [];",
      "  var clog = console.log;",
      "  console.log = function () { logs.push(Array.prototype.map.call(arguments, function (a) {",
      '    try { return typeof a === "object" ? JSON.stringify(a) : String(a); } catch (x) { return String(a); } }).join(" ")); };',
      "  try {",
      '    var fn = new Function("input", "vars", "params", "console",',
      '      "return (async function () {" + e.data.code + "})();");',
      "    var out = await fn(e.data.scope.input, e.data.scope.vars, e.data.scope.params, console);",
      "    self.postMessage({ ok: true, result: out === undefined ? null : out, logs: logs });",
      "  } catch (err) {",
      "    self.postMessage({ ok: false, error: String((err && err.message) || err), logs: logs });",
      "  }",
      "};"
    ].join("\n");
    var url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    var worker;
    var done = false;
    var timer = setTimeout(function() {
      if (done) return;
      done = true;
      try {
        worker.terminate();
      } catch (e) {
      }
      URL.revokeObjectURL(url);
      resolve({ error: "\u0627\u0644\u0643\u0648\u062F \u0623\u062E\u062F \u0648\u0642\u062A \u0623\u0637\u0648\u0644 \u0645\u0646 " + timeoutMs + " \u0645\u0644\u0644\u064A \u0648\u0627\u062A\u0648\u0642\u0641" });
    }, timeoutMs);
    try {
      worker = new Worker(url);
    } catch (e) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      return resolve(runInline(code, scope));
    }
    worker.onmessage = function(ev) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        worker.terminate();
      } catch (e) {
      }
      URL.revokeObjectURL(url);
      var d = ev.data || {};
      resolve(d.ok ? { result: safeClone(d.result), logs: d.logs || [] } : { error: d.error, logs: d.logs || [] });
    };
    worker.onerror = function(ev) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        worker.terminate();
      } catch (e) {
      }
      URL.revokeObjectURL(url);
      resolve({ error: ev && ev.message || "\u062E\u0637\u0623 \u0641\u064A \u062A\u0646\u0641\u064A\u0630 \u0627\u0644\u0643\u0648\u062F" });
    };
    worker.postMessage({ code, scope });
  });
}
async function runInline(code, scope) {
  var logs = [];
  var fakeConsole = { log: function() {
    logs.push(Array.prototype.slice.call(arguments).map(String).join(" "));
  } };
  try {
    var fn = new Function("input", "vars", "params", "console", "return (async function () {\n" + code + "\n})();");
    var out = await fn(scope.input, scope.vars, scope.params, fakeConsole);
    return { result: out === void 0 ? null : out, logs };
  } catch (e) {
    return { error: String(e && e.message || e), logs };
  }
}
function safeClone(v) {
  try {
    return JSON.parse(JSON.stringify(v));
  } catch (e) {
    return null;
  }
}
var code_default = node4;

// automation/nodes/transform.js
var node5 = {
  id: "transform",
  group: "logic",
  name: "\u062A\u062D\u0648\u064A\u0644",
  icon: "\u{1F504}",
  color: "#14b8a6",
  description: "\u064A\u0627\u062E\u062F \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0648\u064A\u062D\u0648\u0651\u0644\u0647\u0627: \u064A\u062E\u062A\u0627\u0631 \u062D\u0642\u0648\u0644\u060C \u064A\u062F\u0645\u062C\u060C \u064A\u0639\u064A\u062F \u062A\u0633\u0645\u064A\u0629\u060C \u0623\u0648 \u064A\u062D\u0648\u0651\u0644 JSON \u2194 \u0646\u0635.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0627\u0644\u0646\u0627\u062A\u062C" }],
  fields: [
    {
      key: "mode",
      label: "\u0646\u0648\u0639 \u0627\u0644\u062A\u062D\u0648\u064A\u0644",
      type: "select",
      required: true,
      default: "pick",
      options: [
        { value: "pick", label: "\u0627\u062E\u062A\u064A\u0627\u0631 \u062D\u0642\u0648\u0644" },
        { value: "rename", label: "\u0625\u0639\u0627\u062F\u0629 \u062A\u0633\u0645\u064A\u0629" },
        { value: "merge", label: "\u062F\u0645\u062C" },
        { value: "json2text", label: "JSON \u2190 \u0646\u0635" },
        { value: "text2json", label: "\u0646\u0635 \u2190 JSON" }
      ]
    },
    {
      key: "paths",
      label: "\u0627\u0644\u062D\u0642\u0648\u0644",
      type: "text",
      required: true,
      default: "",
      placeholder: "id, name, data.items[0].title",
      help: "\u0645\u0633\u0627\u0631\u0627\u062A \u0645\u0641\u0635\u0648\u0644\u0629 \u0628\u0641\u0627\u0635\u0644\u0629 \u0623\u0648 \u0633\u0637\u0631 \u062C\u062F\u064A\u062F. \u062A\u0642\u062F\u0631 \u062A\u0643\u062A\u0628 newName=old.path \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u0633\u0645\u064A\u0629.",
      showIf: { field: "mode", in: ["pick", "rename"] }
    },
    {
      key: "indent",
      label: "\u0627\u0644\u0645\u0633\u0627\u0641\u0627\u062A",
      type: "number",
      required: false,
      default: 2,
      showIf: { field: "mode", equals: "json2text" }
    },
    {
      key: "textPath",
      label: "\u0645\u0633\u0627\u0631 \u0627\u0644\u0646\u0635",
      type: "text",
      required: false,
      default: "",
      placeholder: "body",
      help: "\u0644\u0648 \u0641\u0627\u0636\u064A\u060C \u0628\u064A\u062A\u0639\u0627\u0645\u0644 \u0645\u0639 \u0627\u0644\u0645\u062F\u062E\u0644 \u0646\u0641\u0633\u0647 \u0643\u0646\u0635.",
      showIf: { field: "mode", equals: "text2json" }
    }
  ],
  subtitle: function(p) {
    var m = { pick: "\u0627\u062E\u062A\u064A\u0627\u0631 \u062D\u0642\u0648\u0644", rename: "\u0625\u0639\u0627\u062F\u0629 \u062A\u0633\u0645\u064A\u0629", merge: "\u062F\u0645\u062C", json2text: "JSON \u2190 \u0646\u0635", text2json: "\u0646\u0635 \u2190 JSON" };
    return m[p && p.mode || "pick"] || "\u062A\u062D\u0648\u064A\u0644";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var mode = p.mode || "pick";
    var input = ctx.input;
    if (mode === "pick" || mode === "rename") {
      var spec = parsePaths(p.paths);
      if (!spec.length) return fail("\u062D\u062F\u062F \u062D\u0642\u0644 \u0648\u0627\u062D\u062F \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644");
      var src = isObj(input) ? input : {};
      var out = {};
      spec.forEach(function(s) {
        var v = get(src, s.from);
        setPath(out, s.to, v === void 0 ? null : v);
      });
      return ok({ result: out, mode });
    }
    if (mode === "merge") {
      var merged = {};
      [ctx.vars || {}, isObj(input) ? input : {}, isObj(ctx.params) ? {} : {}].forEach(function(o) {
        Object.keys(o).forEach(function(k) {
          merged[k] = o[k];
        });
      });
      return ok({ result: merged, mode });
    }
    if (mode === "json2text") {
      var indent = Number(p.indent);
      if (isNaN(indent)) indent = 2;
      return ok({ result: JSON.stringify(input === void 0 ? null : input, null, indent), mode });
    }
    if (mode === "text2json") {
      var raw = p.textPath ? get(input, p.textPath, "") : input;
      if (isObj(raw) || Array.isArray(raw)) return ok({ result: raw, mode });
      var parsed = parseJson(toText2(raw));
      if (!parsed.ok) return fail(parsed.error);
      return ok({ result: parsed.value, mode });
    }
    return fail("\u0646\u0648\u0639 \u062A\u062D\u0648\u064A\u0644 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641: " + mode);
  }
};
function parsePaths(v) {
  if (Array.isArray(v)) v = v.join("\n");
  return String(v == null ? "" : v).split(/[\n,]/).map(function(s) {
    return s.trim();
  }).filter(Boolean).map(function(s) {
    var i = s.indexOf("=");
    if (i === -1) return { from: s, to: s.replace(/\[\d+\]/g, "").split(".").pop() };
    return { to: s.slice(0, i).trim(), from: s.slice(i + 1).trim() };
  }).filter(function(x) {
    return x.from && x.to;
  });
}
var transform_default = node5;

// automation/nodes/ai.js
var PROVIDERS = [
  {
    value: "openrouter",
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    models: ["openai/gpt-4o-mini", "anthropic/claude-3.5-sonnet", "google/gemini-2.0-flash-001", "meta-llama/llama-3.3-70b-instruct"]
  },
  {
    value: "groq",
    label: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"]
  },
  {
    value: "gemini",
    label: "Google Gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models",
    models: ["gemini-2.0-flash", "gemini-1.5-flash"]
  },
  { value: "custom", label: "\u0645\u0632\u0648\u062F \u0645\u062E\u0635\u0635 (OpenAI-compatible)", endpoint: "", models: [] }
];
var node6 = {
  id: "ai",
  group: "action",
  name: "\u0648\u0643\u064A\u0644 \u0630\u0643\u0627\u0621 \u0627\u0635\u0637\u0646\u0627\u0639\u064A",
  icon: "\u{1F916}",
  color: "#a855f7",
  description: "\u064A\u0628\u0639\u062A \u0631\u0633\u0627\u0644\u0629 \u0644\u0645\u0648\u062F\u064A\u0644 \u0630\u0643\u0627\u0621 \u0627\u0635\u0637\u0646\u0627\u0639\u064A \u0648\u064A\u0631\u062C\u0651\u0639 \u0627\u0644\u0631\u062F. \u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0648\u0645\u0634 \u0628\u064A\u0638\u0647\u0631 \u0641\u064A \u0623\u064A \u0631\u062F.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0627\u0644\u0631\u062F" }],
  requiresKey: true,
  fields: [
    {
      key: "provider",
      label: "\u0627\u0644\u0645\u0632\u0648\u062F",
      type: "select",
      required: true,
      default: "openrouter",
      options: PROVIDERS.map(function(p) {
        return { value: p.value, label: p.label };
      })
    },
    {
      key: "model",
      label: "\u0627\u0644\u0645\u0648\u062F\u064A\u0644",
      type: "text",
      required: true,
      default: "openai/gpt-4o-mini",
      placeholder: "openai/gpt-4o-mini"
    },
    {
      key: "endpoint",
      label: "\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0640 API",
      type: "text",
      required: false,
      default: "",
      placeholder: "https://api.example.com/v1/chat/completions",
      showIf: { field: "provider", equals: "custom" }
    },
    {
      key: "keyName",
      label: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A",
      type: "text",
      required: false,
      default: "aiKey",
      help: "\u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0646\u0641\u0633\u0647 \u0645\u0634 \u0628\u064A\u062A\u0643\u062A\u0628 \u0647\u0646\u0627 \u2014 \u0628\u064A\u062A\u062D\u0641\u0638 \u0641\u064A \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629."
    },
    { key: "system", label: "\u0627\u0644\u062A\u0639\u0644\u064A\u0645\u0627\u062A (System)", type: "code", required: false, default: "\u0627\u0646\u062A \u0645\u0633\u0627\u0639\u062F \u0645\u062E\u062A\u0635\u0631 \u0648\u062F\u0642\u064A\u0642\u060C \u0628\u062A\u0631\u062F \u0628\u0627\u0644\u0639\u0631\u0628\u064A." },
    {
      key: "prompt",
      label: "\u0627\u0644\u0631\u0633\u0627\u0644\u0629",
      type: "code",
      required: true,
      default: "{{input}}",
      help: "\u062A\u0642\u062F\u0631 \u062A\u0633\u062A\u062E\u062F\u0645 {{input.field}} \u0648 {{vars.name}}."
    },
    { key: "temperature", label: "\u062F\u0631\u062C\u0629 \u0627\u0644\u0625\u0628\u062F\u0627\u0639", type: "number", required: false, default: 0.3 },
    { key: "maxTokens", label: "\u0623\u0642\u0635\u0649 \u0637\u0648\u0644 \u0644\u0644\u0631\u062F", type: "number", required: false, default: 800 },
    { key: "timeoutMs", label: "\u0627\u0644\u0645\u0647\u0644\u0629 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)", type: "number", required: false, default: 6e4 }
  ],
  providers: PROVIDERS,
  subtitle: function(p) {
    return p && p.model || "\u0645\u0648\u062F\u064A\u0644";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var provider = p.provider || "openrouter";
    var key = readKey(ctx, p.keyName || "aiKey");
    if (!key) return fail("\u0645\u0641\u062A\u0627\u062D \u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637 \u2014 \u0636\u064A\u0641\u0647 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629 (\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D: " + (p.keyName || "aiKey") + ")");
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var prompt = template(p.prompt == null ? "{{input}}" : p.prompt, scope);
    var system = p.system ? template(p.system, scope) : "";
    var model = String(p.model || "openai/gpt-4o-mini").trim();
    var secrets = ctx.secrets || {};
    var req;
    if (provider === "gemini") {
      req = {
        url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: system ? { parts: [{ text: system }] } : void 0,
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: num2(p.temperature, 0.3), maxOutputTokens: num2(p.maxTokens, 800) }
        })
      };
    } else {
      var endpoint = provider === "custom" ? String(p.endpoint || "").trim() : (PROVIDERS.filter(function(x) {
        return x.value === provider;
      })[0] || {}).endpoint;
      if (!endpoint) return fail("\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0640 API \u0645\u0637\u0644\u0648\u0628 \u0644\u0644\u0645\u0632\u0648\u062F \u0627\u0644\u0645\u062E\u0635\u0635");
      var messages = [];
      if (system) messages.push({ role: "system", content: system });
      messages.push({ role: "user", content: prompt });
      req = {
        url: endpoint,
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({ model, messages, temperature: num2(p.temperature, 0.3), max_tokens: num2(p.maxTokens, 800) })
      };
    }
    var res = await httpCall(ctx, { url: req.url, method: req.method, headers: req.headers, body: req.body, timeoutMs: num2(p.timeoutMs, 6e4) });
    if (res.error) return fail(scrub(res.error, secrets));
    var parsed = parseJson(res.text);
    var body = parsed.ok ? parsed.value : null;
    if (!res.ok) {
      var msg = pickError(body) || "HTTP " + res.status;
      return fail(scrub("\u0641\u0634\u0644 \u0627\u0644\u0645\u0648\u062F\u064A\u0644: " + msg, secrets));
    }
    if (!body) return fail("\u0631\u062F \u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u0645\u0634 JSON \u0645\u0641\u0647\u0648\u0645");
    var text2 = provider === "gemini" ? ((((body.candidates || [])[0] || {}).content || {}).parts || []).map(function(x) {
      return x.text || "";
    }).join("") : (((body.choices || [])[0] || {}).message || {}).content || "";
    var data = {
      text: scrub(String(text2 || "").trim(), secrets),
      provider,
      model: body.model || model,
      usage: body.usage || body.usageMetadata || null,
      keyMasked: maskSecret(key)
    };
    if (!data.text) return fail("\u0631\u062F \u0641\u0627\u0636\u064A \u0645\u0646 \u0627\u0644\u0645\u0648\u062F\u064A\u0644", data);
    return ok(data);
  }
};
function readKey(ctx, name) {
  var s = ctx && ctx.secrets || {};
  var v = s[name] || s.aiKey || s.openrouter || s.groq || s.gemini;
  return typeof v === "string" && v.trim() ? v.trim() : "";
}
function num2(v, d) {
  var n = Number(v);
  return isNaN(n) ? d : n;
}
function pickError(body) {
  if (!body) return "";
  if (typeof body.error === "string") return body.error;
  if (body.error && body.error.message) return body.error.message;
  if (body.message) return String(body.message);
  return "";
}
var ai_default = node6;

// automation/nodes/delay.js
var node7 = {
  id: "delay",
  group: "logic",
  name: "\u062A\u0623\u062E\u064A\u0631",
  icon: "\u23F3",
  color: "#eab308",
  description: "\u064A\u0633\u062A\u0646\u0649 \u0645\u062F\u0629 \u0642\u0628\u0644 \u0645\u0627 \u064A\u0643\u0645\u0651\u0644\u060C \u0623\u0648 \u0644\u062D\u062F \u0648\u0642\u062A \u0645\u062D\u062F\u062F \u0641\u064A \u0627\u0644\u064A\u0648\u0645.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0628\u0639\u062F \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631" }],
  fields: [
    {
      key: "mode",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631",
      type: "select",
      required: true,
      default: "duration",
      options: [{ value: "duration", label: "\u0645\u062F\u0629" }, { value: "until", label: "\u0644\u062D\u062F \u0648\u0642\u062A" }]
    },
    {
      key: "amount",
      label: "\u0627\u0644\u0645\u0642\u062F\u0627\u0631",
      type: "number",
      required: true,
      default: 1,
      showIf: { field: "mode", equals: "duration" }
    },
    {
      key: "unit",
      label: "\u0627\u0644\u0648\u062D\u062F\u0629",
      type: "select",
      required: true,
      default: "minutes",
      options: [
        { value: "seconds", label: "\u062B\u0627\u0646\u064A\u0629" },
        { value: "minutes", label: "\u062F\u0642\u064A\u0642\u0629" },
        { value: "hours", label: "\u0633\u0627\u0639\u0629" },
        { value: "days", label: "\u064A\u0648\u0645" }
      ],
      showIf: { field: "mode", equals: "duration" }
    },
    {
      key: "until",
      label: "\u0627\u0644\u0648\u0642\u062A (HH:MM)",
      type: "text",
      required: true,
      default: "09:00",
      placeholder: "09:00",
      showIf: { field: "mode", equals: "until" }
    },
    {
      key: "maxMs",
      label: "\u0623\u0642\u0635\u0649 \u0627\u0646\u062A\u0638\u0627\u0631 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)",
      type: "number",
      required: false,
      default: 3e5,
      help: "\u062D\u0645\u0627\u064A\u0629: \u0644\u0648 \u0627\u0644\u062D\u0633\u0627\u0628 \u0637\u0644\u0639 \u0623\u0637\u0648\u0644 \u0645\u0646 \u0643\u062F\u0647\u060C \u0627\u0644\u0639\u0642\u062F\u0629 \u062A\u0641\u0634\u0644 \u0628\u062F\u0644 \u0645\u0627 \u062A\u0639\u0644\u0651\u0642 \u0627\u0644\u0645\u0633\u0627\u0631."
    }
  ],
  subtitle: function(p) {
    if (!p) return "\u0627\u0646\u062A\u0638\u0627\u0631";
    if (p.mode === "until") return "\u0644\u062D\u062F " + (p.until || "09:00");
    var u = { seconds: "\u062B", minutes: "\u062F", hours: "\u0633", days: "\u064A" }[p.unit || "minutes"];
    return (p.amount || 1) + " " + u;
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var waitMs = 0;
    var resumeAt;
    if (p.mode === "until") {
      var m = /^(\d{1,2}):(\d{2})$/.exec(String(p.until || "").trim());
      if (!m) return fail("\u0627\u0644\u0648\u0642\u062A \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0628\u0635\u064A\u063A\u0629 HH:MM");
      var now = /* @__PURE__ */ new Date();
      var target = new Date(now.getTime());
      target.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
      waitMs = target.getTime() - now.getTime();
      resumeAt = target.toISOString();
    } else {
      var factor = { seconds: 1e3, minutes: 6e4, hours: 36e5, days: 864e5 }[p.unit || "minutes"] || 6e4;
      waitMs = Math.max(0, Number(p.amount || 0) * factor);
      resumeAt = new Date(Date.now() + waitMs).toISOString();
    }
    var maxMs = Number(p.maxMs);
    if (isNaN(maxMs) || maxMs <= 0) maxMs = 3e5;
    if (waitMs > maxMs) return fail("\u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0644\u0645\u0637\u0644\u0648\u0628 \u0623\u0637\u0648\u0644 \u0645\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D (" + Math.round(maxMs / 1e3) + " \u062B\u0627\u0646\u064A\u0629)");
    if (ctx && typeof ctx.sleep === "function") {
      await ctx.sleep(waitMs);
    } else if (waitMs > 0) {
      await new Promise(function(r) {
        setTimeout(r, waitMs);
      });
    }
    return ok({ waitedMs: waitMs, resumeAt });
  }
};
var delay_default = node7;

// automation/nodes/loop.js
var node8 = {
  id: "loop",
  group: "logic",
  name: "\u062A\u0643\u0631\u0627\u0631",
  icon: "\u{1F501}",
  color: "#6366f1",
  description: "\u064A\u0644\u0641 \u0639\u0644\u0649 \u0642\u0627\u0626\u0645\u0629 \u0648\u064A\u0634\u063A\u0651\u0644 \u0627\u0644\u0641\u0631\u0639 \u0644\u0643\u0644 \u0639\u0646\u0635\u0631\u060C \u0623\u0648 \u0639\u0644\u0649 \u062F\u0641\u0639\u0627\u062A.",
  inputs: 1,
  outputs: [{ id: "each", label: "\u0644\u0643\u0644 \u0639\u0646\u0635\u0631" }, { id: "done", label: "\u0628\u0639\u062F \u0627\u0644\u062E\u0644\u0627\u0635" }],
  fields: [
    {
      key: "path",
      label: "\u0645\u0633\u0627\u0631 \u0627\u0644\u0642\u0627\u0626\u0645\u0629",
      type: "text",
      required: true,
      default: "input.items",
      placeholder: "input.items",
      help: "\u0644\u0648 \u0641\u0627\u0636\u064A \u0628\u064A\u0627\u062E\u062F \u0627\u0644\u0645\u062F\u062E\u0644 \u0646\u0641\u0633\u0647 \u0644\u0648 \u0645\u0635\u0641\u0648\u0641\u0629."
    },
    {
      key: "mode",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u0644\u0641",
      type: "select",
      required: true,
      default: "each",
      options: [{ value: "each", label: "\u0639\u0646\u0635\u0631 \u0639\u0646\u0635\u0631" }, { value: "batch", label: "\u062F\u0641\u0639\u0627\u062A" }]
    },
    {
      key: "batchSize",
      label: "\u062D\u062C\u0645 \u0627\u0644\u062F\u0641\u0639\u0629",
      type: "number",
      required: false,
      default: 10,
      showIf: { field: "mode", equals: "batch" }
    },
    {
      key: "maxIterations",
      label: "\u0623\u0642\u0635\u0649 \u0639\u062F\u062F \u0644\u0641\u0627\u062A",
      type: "number",
      required: false,
      default: 100,
      help: "\u062D\u0645\u0627\u064A\u0629 \u0645\u0646 \u0627\u0644\u0644\u0641 \u0627\u0644\u0644\u0627\u0646\u0647\u0627\u0626\u064A."
    }
  ],
  subtitle: function(p) {
    if (!p) return "\u062A\u0643\u0631\u0627\u0631";
    return (p.mode === "batch" ? "\u062F\u0641\u0639\u0627\u062A " + (p.batchSize || 10) : "\u0639\u0646\u0635\u0631 \u0639\u0646\u0635\u0631") + " \xB7 " + (p.path || "input.items");
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var list = p.path ? get(scope, p.path, void 0) : ctx.input;
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = list.split("\n");
      }
    }
    if (!Array.isArray(list)) return fail('\u0627\u0644\u0645\u0633\u0627\u0631 "' + (p.path || "input") + '" \u0645\u0634 \u0641\u064A\u0647 \u0642\u0627\u0626\u0645\u0629');
    var max = Number(p.maxIterations) || 100;
    var items = list.slice(0, max);
    var batchSize = Math.max(1, Number(p.batchSize) || 10);
    var batches = [];
    if (p.mode === "batch") {
      for (var i = 0; i < items.length; i += batchSize) batches.push(items.slice(i, i + batchSize));
    }
    return ok({
      items,
      count: items.length,
      truncated: list.length > items.length,
      mode: p.mode || "each",
      batchSize,
      batches: p.mode === "batch" ? batches : void 0,
      branch: "each"
    });
  }
};
var loop_default = node8;

// automation/nodes/merge.js
var node9 = {
  id: "merge",
  group: "logic",
  name: "\u062F\u0645\u062C",
  icon: "\u2795",
  color: "#10b981",
  description: "\u064A\u062F\u0645\u062C \u0642\u0648\u0627\u0626\u0645 \u0623\u0648 \u0643\u0627\u0626\u0646\u0627\u062A \u0645\u0646 \u0623\u0643\u062A\u0631 \u0645\u0646 \u0639\u0642\u062F\u0629 \u0641\u064A \u0646\u0627\u062A\u062C \u0648\u0627\u062D\u062F.",
  inputs: 2,
  outputs: [{ id: "main", label: "\u0627\u0644\u0646\u0627\u062A\u062C" }],
  fields: [
    {
      key: "mode",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u062F\u0645\u062C",
      type: "select",
      required: true,
      default: "append",
      options: [
        { value: "append", label: "\u0644\u0635\u0642 \u0642\u0648\u0627\u0626\u0645" },
        { value: "objects", label: "\u062F\u0645\u062C \u0643\u0627\u0626\u0646\u0627\u062A" },
        { value: "byKey", label: "\u062F\u0645\u062C \u0635\u0641\u0648\u0641 \u0639\u0644\u0649 \u0645\u0641\u062A\u0627\u062D" },
        { value: "deep", label: "\u062F\u0645\u062C \u0639\u0645\u064A\u0642" }
      ]
    },
    {
      key: "sources",
      label: "\u0627\u0644\u0645\u0635\u0627\u062F\u0631",
      type: "text",
      required: true,
      default: "input.a, input.b",
      placeholder: "input.a, vars.step1.items",
      help: "\u0645\u0633\u0627\u0631\u0627\u062A \u0645\u0641\u0635\u0648\u0644\u0629 \u0628\u0641\u0627\u0635\u0644\u0629\u060C \u0628\u0627\u0644\u062A\u0631\u062A\u064A\u0628."
    },
    {
      key: "key",
      label: "\u0627\u0644\u0645\u0641\u062A\u0627\u062D",
      type: "text",
      required: true,
      default: "id",
      showIf: { field: "mode", equals: "byKey" }
    },
    {
      key: "prefer",
      label: "\u0639\u0646\u062F \u0627\u0644\u062A\u0639\u0627\u0631\u0636",
      type: "select",
      required: false,
      default: "last",
      options: [{ value: "last", label: "\u0627\u0644\u0642\u064A\u0645\u0629 \u0627\u0644\u0623\u062D\u062F\u062B" }, { value: "first", label: "\u0627\u0644\u0642\u064A\u0645\u0629 \u0627\u0644\u0623\u0648\u0644\u0649" }],
      showIf: { field: "mode", equals: "byKey" }
    }
  ],
  subtitle: function(p) {
    var m = { append: "\u0644\u0635\u0642 \u0642\u0648\u0627\u0626\u0645", objects: "\u062F\u0645\u062C \u0643\u0627\u0626\u0646\u0627\u062A", byKey: "\u062F\u0645\u062C \u0639\u0644\u0649 \u0645\u0641\u062A\u0627\u062D", deep: "\u062F\u0645\u062C \u0639\u0645\u064A\u0642" };
    return m[p && p.mode || "append"] || "\u062F\u0645\u062C";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var paths = String(p.sources || "").split(",").map(function(s) {
      return s.trim();
    }).filter(Boolean);
    if (paths.length < 2) return fail("\u0645\u062D\u062A\u0627\u062C \u0645\u0635\u062F\u0631\u064A\u0646 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644");
    var values = paths.map(function(path) {
      return get(scope, path, void 0);
    });
    var mode = p.mode || "append";
    if (mode === "append") {
      var out = [];
      values.forEach(function(v) {
        if (Array.isArray(v)) out = out.concat(v);
        else if (v !== void 0 && v !== null) out.push(v);
      });
      return ok({ result: out, count: out.length, mode });
    }
    if (mode === "objects") {
      var obj = {};
      values.forEach(function(v) {
        if (isObj(v)) Object.keys(v).forEach(function(k) {
          obj[k] = v[k];
        });
      });
      return ok({ result: obj, count: Object.keys(obj).length, mode });
    }
    if (mode === "deep") {
      var deep = {};
      values.forEach(function(v) {
        if (isObj(v)) deepMerge(deep, v);
      });
      return ok({ result: deep, count: Object.keys(deep).length, mode });
    }
    if (mode === "byKey") {
      var key = p.key || "id";
      var map = /* @__PURE__ */ new Map();
      values.forEach(function(v) {
        (Array.isArray(v) ? v : [v]).forEach(function(row) {
          if (!isObj(row)) return;
          var k = row[key];
          if (k === void 0 || k === null) return;
          var kk = String(k);
          if (!map.has(kk)) map.set(kk, row);
          else if ((p.prefer || "last") === "last") map.set(kk, Object.assign({}, map.get(kk), row));
        });
      });
      var rows = Array.from(map.values());
      return ok({ result: rows, count: rows.length, mode });
    }
    return fail("\u0637\u0631\u064A\u0642\u0629 \u062F\u0645\u062C \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641\u0629: " + mode);
  }
};
function deepMerge(target, src) {
  Object.keys(src).forEach(function(k) {
    var v = src[k];
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  });
  return target;
}
var merge_default = node9;

// automation/nodes/split.js
var node10 = {
  id: "split",
  group: "logic",
  name: "\u062A\u0642\u0633\u064A\u0645",
  icon: "\u2702\uFE0F",
  color: "#f472b6",
  description: "\u064A\u0642\u0633\u0651\u0645 \u0646\u0635 \u0623\u0648 \u0642\u0627\u0626\u0645\u0629 \u0644\u0623\u062C\u0632\u0627\u0621 \u0635\u063A\u064A\u0631\u0629 \u0639\u0634\u0627\u0646 \u062A\u062A\u0644\u0641 \u0639\u0644\u064A\u0647\u0627 \u0639\u0642\u062F\u0629 \u062A\u0643\u0631\u0627\u0631.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u0623\u062C\u0632\u0627\u0621" }],
  fields: [
    {
      key: "mode",
      label: "\u0646\u0648\u0639 \u0627\u0644\u062A\u0642\u0633\u064A\u0645",
      type: "select",
      required: true,
      default: "text",
      options: [
        { value: "text", label: "\u0646\u0635 \u0644\u0641\u0627\u0635\u0644" },
        { value: "lines", label: "\u0623\u0633\u0637\u0631" },
        { value: "chunks", label: "\u062F\u064F\u0641\u0639\u0627\u062A \u0645\u0646 \u0642\u0627\u0626\u0645\u0629" },
        { value: "json", label: "\u0646\u0635 JSON" }
      ]
    },
    {
      key: "path",
      label: "\u0645\u0633\u0627\u0631 \u0627\u0644\u0646\u0635/\u0627\u0644\u0642\u0627\u0626\u0645\u0629",
      type: "text",
      required: false,
      default: "",
      placeholder: "body",
      help: "\u0644\u0648 \u0641\u0627\u0636\u064A\u060C \u0627\u0644\u0639\u0642\u062F\u0629 \u062A\u0627\u062E\u062F \u0627\u0644\u0645\u062F\u062E\u0644 \u0646\u0641\u0633\u0647."
    },
    {
      key: "delimiter",
      label: "\u0627\u0644\u0641\u0627\u0635\u0644",
      type: "text",
      required: false,
      default: ",",
      showIf: { field: "mode", equals: "text" }
    },
    {
      key: "chunkSize",
      label: "\u062D\u062C\u0645 \u0627\u0644\u062F\u0641\u0639\u0629",
      type: "number",
      required: false,
      default: 10,
      showIf: { field: "mode", equals: "chunks" }
    },
    { key: "trim", label: "\u064A\u0634\u064A\u0644 \u0627\u0644\u0645\u0633\u0627\u0641\u0627\u062A \u0627\u0644\u0632\u064A\u0627\u062F\u0629", type: "boolean", required: false, default: true }
  ],
  subtitle: function(p) {
    var m = { text: "\u0646\u0635", lines: "\u0623\u0633\u0637\u0631", chunks: "\u062F\u0641\u0639\u0627\u062A", json: "JSON" };
    return "\u062A\u0642\u0633\u064A\u0645 " + (m[p && p.mode || "text"] || "");
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var raw = p.path ? get({ input: ctx.input, vars: ctx.vars || {} }, p.path, void 0) : ctx.input;
    var mode = p.mode || "text";
    var items = [];
    if (mode === "lines") {
      items = toText2(raw).split(/\r?\n/);
    } else if (mode === "text") {
      var d = p.delimiter == null || p.delimiter === "" ? "," : p.delimiter;
      items = toText2(raw).split(d);
    } else if (mode === "json") {
      if (Array.isArray(raw)) items = raw;
      else {
        var parsed = parseJson(toText2(raw));
        if (!parsed.ok) return fail("\u0627\u0644\u0646\u0635 \u0645\u0634 JSON \u0635\u0627\u0644\u062D");
        items = Array.isArray(parsed.value) ? parsed.value : [parsed.value];
      }
    } else if (mode === "chunks") {
      if (!Array.isArray(raw)) return fail("\u0627\u0644\u062A\u0642\u0633\u064A\u0645 \u0644\u062F\u064F\u0641\u0639\u0627\u062A \u0645\u062D\u062A\u0627\u062C \u0642\u0627\u0626\u0645\u0629");
      var size = Math.max(1, Number(p.chunkSize) || 10);
      for (var i = 0; i < raw.length; i += size) items.push(raw.slice(i, i + size));
    } else {
      return fail("\u0646\u0648\u0639 \u062A\u0642\u0633\u064A\u0645 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641: " + mode);
    }
    if (p.trim !== false && mode !== "chunks" && mode !== "json") {
      items = items.map(function(s) {
        return String(s).trim();
      }).filter(function(s) {
        return s !== "";
      });
    }
    return ok({ items, count: items.length, mode });
  }
};
var split_default = node10;

// automation/nodes/slack.js
var node11 = {
  id: "slack",
  group: "integration",
  name: "Slack",
  icon: "\u{1F4AC}",
  color: "#4a154b",
  description: "\u064A\u0628\u0639\u062A \u0631\u0633\u0627\u0644\u0629 \u0639\u0644\u0649 \u0642\u0646\u0627\u0629 Slack.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u062A\u0645" }],
  requiresKey: true,
  fields: [
    {
      key: "mode",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0627\u0644\u0625\u0631\u0633\u0627\u0644",
      type: "select",
      required: true,
      default: "webhook",
      options: [{ value: "webhook", label: "\u0648\u064A\u0628 \u0647\u0648\u0643 (\u0623\u0633\u0647\u0644)" }, { value: "bot", label: "\u062A\u0648\u0643\u0646 \u0628\u0648\u062A + \u0642\u0646\u0627\u0629" }]
    },
    {
      key: "keyName",
      label: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A",
      type: "text",
      required: false,
      default: "slackWebhook",
      help: "\u0648\u064A\u0628 \u0647\u0648\u0643: slackWebhook \xB7 \u0628\u0648\u062A: slackToken."
    },
    {
      key: "channel",
      label: "\u0627\u0644\u0642\u0646\u0627\u0629",
      type: "text",
      required: false,
      default: "",
      placeholder: "#general",
      showIf: { field: "mode", equals: "bot" }
    },
    {
      key: "text",
      label: "\u0646\u0635 \u0627\u0644\u0631\u0633\u0627\u0644\u0629",
      type: "code",
      required: true,
      default: "{{input}}",
      help: "\u062A\u0642\u062F\u0631 \u062A\u0633\u062A\u062E\u062F\u0645 {{input.field}}."
    },
    { key: "timeoutMs", label: "\u0627\u0644\u0645\u0647\u0644\u0629 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)", type: "number", required: false, default: 2e4 }
  ],
  subtitle: function(p) {
    return p && p.mode === "bot" ? "\u0628\u0648\u062A " + (p.channel || "") : "\u0648\u064A\u0628 \u0647\u0648\u0643";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var secrets = ctx.secrets || {};
    var keyName = p.keyName || (p.mode === "bot" ? "slackToken" : "slackWebhook");
    var key = secrets[keyName] || secrets.slackWebhook || secrets.slackToken || "";
    if (!key) return fail("\u0645\u0641\u062A\u0627\u062D Slack \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637 \u2014 \u0636\u064A\u0641\u0647 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629 (\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D: " + keyName + ")");
    var text2 = template(p.text, { input: ctx.input, vars: ctx.vars || {}, params: p });
    if (!String(text2 || "").trim()) return fail("\u0646\u0635 \u0627\u0644\u0631\u0633\u0627\u0644\u0629 \u0641\u0627\u0636\u064A");
    var req;
    if (p.mode === "bot") {
      if (!p.channel) return fail("\u062D\u062F\u062F \u0627\u0644\u0642\u0646\u0627\u0629");
      req = {
        url: "https://slack.com/api/chat.postMessage",
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8", Authorization: "Bearer " + key },
        body: JSON.stringify({ channel: p.channel, text: text2 })
      };
    } else {
      req = { url: key, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text2 }) };
    }
    var res = await httpCall(ctx, { url: req.url, method: req.method, headers: req.headers, body: req.body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(scrub(res.error, secrets));
    var body = parseJson(res.text).value;
    if (!res.ok) return fail(scrub("Slack \u0631\u0641\u0636 \u0627\u0644\u0637\u0644\u0628: " + (res.text || res.status).toString().slice(0, 200), secrets));
    if (body && body.ok === false) return fail(scrub("Slack: " + (body.error || "\u062E\u0637\u0623 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641"), secrets));
    return ok({ sent: true, mode: p.mode || "webhook", channel: body && body.channel || p.channel || null, ts: body && body.ts || null, keyMasked: maskSecret(key) });
  }
};
var slack_default = node11;

// automation/nodes/sheets.js
var node12 = {
  id: "sheets",
  group: "integration",
  name: "Google Sheets",
  icon: "\u{1F4CA}",
  color: "#0f9d58",
  description: "\u064A\u0636\u064A\u0641 \u0635\u0641 \u0628\u064A\u0627\u0646\u0627\u062A \u0641\u064A \u062C\u062F\u0648\u0644 Google Sheets.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u062A\u0645" }],
  requiresKey: true,
  fields: [
    {
      key: "keyName",
      label: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A",
      type: "text",
      required: false,
      default: "googleToken",
      help: "\u062A\u0648\u0643\u0646 OAuth \u0628\u064A\u0628\u062F\u0623 \u0628\u0640 ya29. \u2014 \u0628\u064A\u062A\u062D\u0641\u0638 \u0641\u064A \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629."
    },
    {
      key: "spreadsheetId",
      label: "\u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u062C\u062F\u0648\u0644",
      type: "text",
      required: true,
      default: "",
      placeholder: "1AbC...xyz",
      help: "\u0627\u0644\u062C\u0632\u0621 \u0627\u0644\u0644\u064A \u0628\u064A\u0646 /d/ \u0648 /edit \u0641\u064A \u0631\u0627\u0628\u0637 \u0627\u0644\u0634\u064A\u062A."
    },
    { key: "range", label: "\u0627\u0633\u0645 \u0627\u0644\u0634\u064A\u062A", type: "text", required: true, default: "Sheet1" },
    {
      key: "values",
      label: "\u0627\u0644\u0635\u0641",
      type: "code",
      required: true,
      default: "[{{input}}]",
      help: "JSON: \u0635\u0641 \u0648\u0627\u062D\u062F [\u0642\u064A\u0645\u06291, \u0642\u064A\u0645\u06292] \u0623\u0648 \u0635\u0641\u0648\u0641 [[...],[...]]."
    },
    {
      key: "valueInputOption",
      label: "\u0637\u0631\u064A\u0642\u0629 \u0625\u062F\u062E\u0627\u0644 \u0627\u0644\u0642\u064A\u0645",
      type: "select",
      required: false,
      default: "USER_ENTERED",
      options: [{ value: "USER_ENTERED", label: "\u064A\u0641\u0647\u0645 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0648\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E" }, { value: "RAW", label: "\u0646\u0635 \u062E\u0627\u0645" }]
    }
  ],
  subtitle: function(p) {
    return p && p.range ? p.range : "Sheet1";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || "googleToken"] || secrets.googleToken || "";
    if (!token) return fail("\u062A\u0648\u0643\u0646 Google \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637 \u2014 \u0636\u064A\u0641\u0647 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629 (\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D: " + (p.keyName || "googleToken") + ")");
    if (!p.spreadsheetId) return fail("\u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u062C\u062F\u0648\u0644 \u0645\u0637\u0644\u0648\u0628");
    var raw = template(p.values, { input: ctx.input, vars: ctx.vars || {}, params: p });
    var parsed = parseJson(raw);
    if (!parsed.ok) return fail("\u0627\u0644\u0635\u0641 \u0645\u0634 JSON \u0635\u0627\u0644\u062D");
    var rows = parsed.value;
    if (!Array.isArray(rows)) rows = [[rows]];
    else if (!Array.isArray(rows[0])) rows = [rows];
    var range = String(p.range || "Sheet1");
    var url = "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(p.spreadsheetId) + "/values/" + encodeURIComponent(range) + ":append?valueInputOption=" + encodeURIComponent(p.valueInputOption || "USER_ENTERED") + "&insertDataOption=INSERT_ROWS";
    var res = await httpCall(ctx, {
      url,
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ values: rows }),
      timeoutMs: 3e4
    });
    if (res.error) return fail(scrub(res.error, secrets));
    var body = parseJson(res.text).value;
    if (!res.ok) {
      var msg = body && body.error && body.error.message || String(res.text || "").slice(0, 200);
      return fail(scrub("Sheets \u0631\u0641\u0636 \u0627\u0644\u0637\u0644\u0628: " + msg, secrets));
    }
    var up = body && body.updates || {};
    return ok({ updatedRows: up.updatedRows == null ? rows.length : up.updatedRows, updatedRange: up.updatedRange || range, keyMasked: maskSecret(token) });
  }
};
var sheets_default = node12;

// automation/nodes/gmail.js
var node13 = {
  id: "gmail",
  group: "integration",
  name: "Gmail (\u0625\u0631\u0633\u0627\u0644)",
  icon: "\u2709\uFE0F",
  color: "#ea4335",
  description: "\u064A\u0628\u0639\u062A \u0625\u064A\u0645\u064A\u0644 \u0645\u0646 \u062D\u0633\u0627\u0628 Gmail \u0628\u062A\u0627\u0639 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u062A\u0645" }],
  requiresKey: true,
  fields: [
    { key: "keyName", label: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A", type: "text", required: false, default: "googleToken" },
    { key: "to", label: "\u0627\u0644\u0645\u0633\u062A\u0644\u0645", type: "text", required: true, default: "", placeholder: "name@example.com" },
    { key: "cc", label: "\u0646\u0633\u062E\u0629 (CC)", type: "text", required: false, default: "" },
    { key: "subject", label: "\u0627\u0644\u0645\u0648\u0636\u0648\u0639", type: "text", required: true, default: "" },
    { key: "body", label: "\u0627\u0644\u0646\u0635", type: "code", required: true, default: "{{input}}" },
    { key: "html", label: "\u0627\u0644\u0646\u0635 HTML", type: "boolean", required: false, default: false }
  ],
  subtitle: function(p) {
    return p && p.subject || "\u0625\u064A\u0645\u064A\u0644";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var secrets = ctx.secrets || {};
    var token = secrets[p.keyName || "googleToken"] || secrets.googleToken || "";
    if (!token) return fail("\u062A\u0648\u0643\u0646 Google \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637 \u2014 \u0636\u064A\u0641\u0647 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0644\u0648\u062D\u0629 (\u0627\u0633\u0645 \u0627\u0644\u0645\u0641\u062A\u0627\u062D: " + (p.keyName || "googleToken") + ")");
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var to = template(p.to, scope).trim();
    if (!to || to.indexOf("@") === -1) return fail("\u0627\u0644\u0645\u0633\u062A\u0644\u0645 \u0645\u0637\u0644\u0648\u0628 \u0648\u0628\u0631\u064A\u062F \u0635\u062D\u064A\u062D");
    var subject = template(p.subject, scope);
    var bodyText = template(p.body, scope);
    var from = ctx.settings && ctx.settings.email || "";
    var headers = [
      "To: " + to,
      p.cc ? "Cc: " + template(p.cc, scope) : null,
      from ? "From: " + from : null,
      "Subject: =?UTF-8?B?" + b64(subject) + "?=",
      "MIME-Version: 1.0",
      "Content-Type: " + (p.html ? "text/html" : "text/plain") + '; charset="UTF-8"',
      "Content-Transfer-Encoding: base64"
    ].filter(Boolean).join("\r\n");
    var mime = headers + "\r\n\r\n" + b64(bodyText);
    var raw = b64url(mime);
    var res = await httpCall(ctx, {
      url: "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ raw }),
      timeoutMs: 3e4
    });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) {
      var msg = out && out.error && out.error.message || String(res.text || "").slice(0, 200);
      return fail(scrub("Gmail \u0631\u0641\u0636 \u0627\u0644\u0625\u0631\u0633\u0627\u0644: " + msg, secrets));
    }
    return ok({ sent: true, messageId: out && out.id || null, threadId: out && out.threadId || null, to, keyMasked: maskSecret(token) });
  }
};
function b64(s) {
  var str2 = String(s == null ? "" : s);
  if (typeof btoa === "function") return btoa(unescape(encodeURIComponent(str2)));
  return Buffer.from(str2, "utf8").toString("base64");
}
function b64url(s) {
  return b64(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
var gmail_default = node13;

// automation/nodes/webhook-out.js
var node14 = {
  id: "webhook-out",
  group: "integration",
  name: "\u0648\u064A\u0628 \u0647\u0648\u0643 \u0644\u0644\u062E\u0627\u0631\u062C",
  icon: "\u{1F4E4}",
  color: "#0891b2",
  description: "\u064A\u0628\u0639\u062A \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0633\u0627\u0631 \u0644\u0623\u064A \u062E\u062F\u0645\u0629 \u062E\u0627\u0631\u062C\u064A\u0629 \u0639\u0628\u0631 \u0631\u0627\u0628\u0637 \u0648\u064A\u0628 \u0647\u0648\u0643.",
  inputs: 1,
  outputs: [{ id: "main", label: "\u062A\u0645" }],
  requiresKey: false,
  fields: [
    { key: "url", label: "\u0627\u0644\u0631\u0627\u0628\u0637", type: "text", required: true, default: "", placeholder: "https://example.com/hook" },
    {
      key: "method",
      label: "\u0646\u0648\u0639 \u0627\u0644\u0637\u0644\u0628",
      type: "select",
      required: false,
      default: "POST",
      options: [{ value: "POST", label: "POST" }, { value: "PUT", label: "PUT" }, { value: "PATCH", label: "PATCH" }]
    },
    {
      key: "payload",
      label: "\u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A",
      type: "code",
      required: false,
      default: "{{input}}",
      help: "JSON\u060C \u0648\u064A\u0642\u062F\u0631 \u064A\u0633\u062A\u062E\u062F\u0645 {{input.field}}."
    },
    {
      key: "secretName",
      label: "\u0627\u0633\u0645 \u0627\u0644\u0633\u0631 \u0641\u064A \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A",
      type: "text",
      required: false,
      default: "webhookSecret",
      help: "\u0627\u062E\u062A\u064A\u0627\u0631\u064A \u2014 \u0644\u0648 \u0645\u0648\u062C\u0648\u062F\u060C \u0628\u064A\u062A\u0628\u0639\u062A \u0641\u064A \u0647\u064A\u062F\u0631 x-signature (HMAC-SHA256) \u0648\u0641\u064A x-webhook-secret."
    },
    { key: "timeoutMs", label: "\u0627\u0644\u0645\u0647\u0644\u0629 (\u0645\u0644\u0644\u064A \u062B\u0627\u0646\u064A\u0629)", type: "number", required: false, default: 2e4 }
  ],
  subtitle: function(p) {
    return String(p && p.url || "").replace(/^https?:\/\//, "").slice(0, 40) || "\u0648\u064A\u0628 \u0647\u0648\u0643";
  },
  async execute(ctx) {
    var p = ctx && ctx.params || {};
    var secrets = ctx.secrets || {};
    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var url = template(p.url, scope);
    if (!url) return fail("\u0627\u0644\u0631\u0627\u0628\u0637 \u0645\u0637\u0644\u0648\u0628");
    var raw = template(p.payload, scope);
    var parsed = parseJson(raw);
    var body = parsed.ok && parsed.value !== null ? JSON.stringify(parsed.value) : JSON.stringify({ text: raw });
    var headers = { "Content-Type": "application/json" };
    var secret = secrets[p.secretName || "webhookSecret"] || "";
    if (secret) {
      headers["x-webhook-secret"] = secret;
      headers["x-signature"] = await hmac(body, secret);
    }
    var res = await httpCall(ctx, { url, method: String(p.method || "POST").toUpperCase(), headers, body, timeoutMs: p.timeoutMs });
    if (res.error) return fail(scrub(res.error, secrets));
    if (!res.ok) return fail(scrub("\u0627\u0644\u062E\u062F\u0645\u0629 \u0631\u0641\u0636\u062A \u0627\u0644\u0637\u0644\u0628: HTTP " + res.status, secrets), { status: res.status });
    return ok({ sent: true, status: res.status, response: parseJson(res.text).value, signed: !!secret, secretMasked: secret ? maskSecret(secret) : null });
  }
};
async function hmac(text2, key) {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return "";
    var enc = new TextEncoder();
    var k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    var sig = await crypto.subtle.sign("HMAC", k, enc.encode(text2));
    return Array.from(new Uint8Array(sig)).map(function(b) {
      return b.toString(16).padStart(2, "0");
    }).join("");
  } catch (e) {
    return "";
  }
}
var webhook_out_default = node14;

// automation/nodes/index.js
var NODES = [
  trigger_default,
  http_default,
  condition_default,
  code_default,
  transform_default,
  ai_default,
  delay_default,
  loop_default,
  merge_default,
  split_default,
  slack_default,
  sheets_default,
  gmail_default,
  webhook_out_default
];
var NODE_MAP = NODES.reduce(function(m, n) {
  m[n.id] = n;
  return m;
}, {});
function getNode(id) {
  return NODE_MAP[id] || null;
}
function catalog() {
  return NODES.map(function(n) {
    return {
      id: n.id,
      group: n.group,
      name: n.name,
      icon: n.icon,
      color: n.color,
      description: n.description,
      inputs: n.inputs,
      outputs: n.outputs,
      fields: n.fields,
      requiresKey: !!n.requiresKey
    };
  });
}
function validate(id, params) {
  var n = getNode(id);
  if (!n) return ["\u0639\u0642\u062F\u0629 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641\u0629: " + id];
  var p = params || {};
  var errs = [];
  n.fields.forEach(function(f) {
    if (!f.required) return;
    if (f.showIf && !visible(f.showIf, p)) return;
    var v = p[f.key];
    var empty = v == null || v === "" || Array.isArray(v) && v.length === 0;
    if (empty) errs.push("\u0627\u0644\u062D\u0642\u0644 \u0645\u0637\u0644\u0648\u0628: " + f.label);
  });
  return errs;
}
function visible(showIf, params) {
  if (!showIf) return true;
  var v = (params || {})[showIf.field];
  if (showIf.equals !== void 0) return v === showIf.equals;
  if (showIf.in) return showIf.in.indexOf(v) !== -1;
  if (showIf.notEquals !== void 0) return v !== showIf.notEquals;
  return true;
}
if (typeof window !== "undefined") {
  window.AutomationNodes = { NODES, NODE_MAP, getNode, catalog, validate };
}

// workers/core/automation-fetch.ts
var MAX_BYTES3 = 1e6;
var MAX_HOPS = 3;
async function resolvesPublic3(host) {
  for (const type of ["A", "AAAA"]) {
    let data = null;
    try {
      const res = await fetch(
        "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(host) + "&type=" + type,
        { headers: { Accept: "application/dns-json" } }
      );
      if (!res.ok) continue;
      data = await res.json();
    } catch {
      continue;
    }
    for (const answer of data && data.Answer || []) {
      if (answer && (answer.type === 1 || answer.type === 28) && blockedIp2(String(answer.data))) return false;
    }
  }
  return true;
}
async function safeRequest(startUrl, init = {}) {
  let current = String(startUrl || "");
  const method = String(init.method || "GET").toUpperCase();
  let body = init.body;
  const baseHeaders = {
    "User-Agent": "core-automation/1.0 (+dashboard)",
    ...init.headers && typeof init.headers === "object" ? init.headers : {}
  };
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const url = safeUrl2(current);
    if (!url) throw new Error("\u0631\u0627\u0628\u0637 \u0645\u0645\u0646\u0648\u0639 \u0623\u0648 \u0645\u0634 \u0635\u062D: " + String(current).slice(0, 120));
    const host = new URL(url).hostname;
    if (!await resolvesPublic3(host)) throw new Error("\u0627\u0644\u0639\u0646\u0648\u0627\u0646 \u062F\u0647 \u0628\u064A\u0631\u062C\u0639 \u0644\u0639\u0646\u0648\u0627\u0646 \u062F\u0627\u062E\u0644\u064A \u2014 \u0645\u0631\u0641\u0648\u0636.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15e3);
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: baseHeaders,
        body: method === "GET" || method === "HEAD" ? void 0 : body,
        redirect: "manual",
        signal: controller.signal
      });
    } catch (error) {
      clearTimeout(timer);
      const message = String(error.message || error);
      if (/abort/i.test(message)) throw new Error("\u0627\u0644\u0637\u0644\u0628 \u062E\u062F \u0648\u0642\u062A \u0623\u0643\u062A\u0631 \u0645\u0646 \u0661\u0665 \u062B\u0627\u0646\u064A\u0629 \u0648\u0627\u062A\u0644\u063A\u0649.");
      throw new Error("\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0648\u0635\u0644 \u0644\u0644\u0631\u0627\u0628\u0637: " + message.slice(0, 160));
    }
    clearTimeout(timer);
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location") || "";
      if (!next) throw new Error("\u062A\u062D\u0648\u064A\u0644 \u0645\u0646 \u063A\u064A\u0631 \u0639\u0646\u0648\u0627\u0646.");
      current = new URL(next, url).toString();
      if (response.status === 303 || response.status === 301 || response.status === 302) {
        body = void 0;
      }
      continue;
    }
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_BYTES3) throw new Error("\u0627\u0644\u0631\u062F \u0643\u0628\u064A\u0631 \u0623\u0648\u064A (\u0623\u0643\u062A\u0631 \u0645\u0646 \u0661 \u0645\u064A\u062C\u0627).");
    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    let text2 = "";
    if (reader) {
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_BYTES3) {
            try {
              await reader.cancel();
            } catch {
            }
            break;
          }
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(Math.min(total, MAX_BYTES3));
      let offset = 0;
      for (const chunk of chunks) {
        const slice = chunk.subarray(0, Math.max(0, merged.length - offset));
        merged.set(slice, offset);
        offset += slice.length;
        if (offset >= merged.length) break;
      }
      text2 = new TextDecoder().decode(merged);
    }
    const headerMap = /* @__PURE__ */ new Map();
    response.headers.forEach((value, key) => headerMap.set(key.toLowerCase(), value));
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText || "",
      url,
      headers: { get: (name) => headerMap.get(String(name).toLowerCase()) ?? null },
      text: async () => text2,
      json: async () => {
        try {
          return JSON.parse(text2);
        } catch {
          throw new Error("\u0627\u0644\u0631\u062F \u0645\u0634 JSON \u0635\u062D.");
        }
      }
    };
  }
  throw new Error("\u062A\u062D\u0648\u064A\u0644\u0627\u062A \u0643\u062A\u064A\u0631 \u2014 \u0648\u0642\u0641\u062A.");
}

// workers/core/automation-engine.ts
var WORKFLOWS = "automation_workflows";
var RUNS = "automation_runs";
var MAX_BODY = 3e5;
var MAX_WORKFLOW_CHARS = 2e5;
var MAX_RUN_DOC = 22e4;
var CAIRO = "Africa/Cairo";
var REGISTRY = {
  ...CORE_NODES,
  ...registryFromNodes([trigger_default, http_default, condition_default, transform_default, loop_default, split_default]),
  ...SERVER_NODES
};
function uiTypes() {
  return catalog().map((node15) => ({
    type: node15.id,
    label: node15.name,
    icon: node15.icon || "",
    desc: node15.description || "",
    group: node15.group,
    color: node15.color,
    ports: (node15.outputs || []).map((port) => ({ id: port.id, label: port.label })),
    fields: (node15.fields || []).map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      options: field.options || null,
      def: field.default === void 0 ? null : field.default,
      required: Boolean(field.required),
      placeholder: field.placeholder || "",
      help: field.help || "",
      showIf: field.showIf || null
    })),
    requiresKey: Boolean(node15.requiresKey),
    server: Object.prototype.hasOwnProperty.call(REGISTRY, node15.id)
  }));
}
function fail2(code, message, status = 400, extra = {}) {
  return json({ ok: false, error: code, message, ...extra }, status);
}
function uiRun(run) {
  const nodes = {};
  for (const node15 of run.nodes || []) {
    const status = node15.status === "success" ? "ok" : node15.status === "skipped" ? "skipped" : "failed";
    nodes[node15.node_id] = {
      node_id: node15.node_id,
      name: node15.name,
      type: node15.type,
      status,
      output: node15.output === void 0 ? null : node15.output,
      error: node15.error ? node15.error.message : null,
      error_code: node15.error ? node15.error.code : null,
      ms: node15.duration_ms,
      attempts: node15.attempts,
      port: node15.port,
      at: node15.started_at
    };
  }
  return {
    id: run.id,
    workflow_id: run.workflow_id,
    workflow_name: run.workflow_name,
    status: run.status,
    started_at: run.started_at,
    finished_at: run.finished_at,
    duration_ms: run.duration_ms,
    nodes,
    output: run.output === void 0 ? null : run.output,
    notes: run.notes || [],
    edges_taken: run.edges_taken || [],
    error: run.error || null,
    summary: run.summary || null,
    engine: run.engine || ENGINE_VERSION
  };
}
function uniqueWorkflows(rows) {
  const byKey = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const key = String(row.id || "");
    const current = byKey.get(key);
    if (!current || String(row.updated_at || "") > String(current.updated_at || "")) byKey.set(key, row);
  }
  return Array.from(byKey.values());
}
function summarizeRun(run) {
  return {
    id: run.id,
    workflow_id: run.workflow_id,
    workflow_name: run.workflow_name,
    status: run.status,
    started_at: run.started_at,
    finished_at: run.finished_at,
    duration_ms: run.duration_ms,
    summary: run.summary || null,
    error: run.error || null
  };
}
function trimRunForStorage(run) {
  let body = JSON.stringify(run);
  if (body.length <= MAX_RUN_DOC) return run;
  const trimmed = { ...run, output: null, notes: (run.notes || []).slice(0, 40) };
  trimmed.nodes = (run.nodes || []).map((node15) => ({
    ...node15,
    output: node15.output == null ? null : { note: "\u0627\u0644\u0645\u062E\u0631\u062C \u0643\u0628\u064A\u0631 \u2014 \u0627\u062A\u0642\u0635 \u0641\u064A \u0627\u0644\u0633\u062C\u0644. \u0634\u0648\u0641\u0647 \u0641\u064A \u0631\u062F \u0627\u0644\u062A\u0634\u063A\u064A\u0644." }
  }));
  body = JSON.stringify(trimmed);
  if (body.length <= MAX_RUN_DOC) return trimmed;
  return { ...trimmed, nodes: trimmed.nodes.map((node15) => ({ ...node15, output: null })) };
}
function cairoNow(now = /* @__PURE__ */ new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short"
  }).formatToParts(now);
  const get2 = (type) => parts.find((part) => part.type === type)?.value || "";
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { h: Number(get2("hour")) % 24, mi: Number(get2("minute")), dow: days[get2("weekday")] ?? 0 };
}
function nextDueAt(schedule, now = /* @__PURE__ */ new Date()) {
  const every = String(schedule.every || "hourly");
  if (every === "hourly") {
    const next = new Date(now.getTime());
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next.toISOString();
  }
  const at = /^(\d{1,2}):(\d{2})$/.exec(String(schedule.at_time || "09:00")) || ["", "9", "0"];
  const targetH = Math.min(23, Math.max(0, Number(at[1])));
  const targetM = Math.min(59, Math.max(0, Number(at[2])));
  const local = cairoNow(now);
  const targetDow = every === "weekly" ? Math.min(6, Math.max(0, Number(schedule.weekday ?? 0))) : null;
  let minutesAhead = (targetH - local.h) * 60 + (targetM - local.mi);
  if (minutesAhead <= 0) minutesAhead += 24 * 60;
  if (targetDow !== null) {
    const daysAhead = (targetDow - local.dow + 7) % 7;
    if (daysAhead > 0) minutesAhead += daysAhead * 24 * 60;
  }
  return new Date(now.getTime() + minutesAhead * 60 * 1e3).toISOString();
}
async function executeAndStore(env, uid, workflowId, source, input) {
  const run = await runWorkflow(source, {
    input,
    workflowId,
    registry: REGISTRY,
    fetchImpl: safeRequest,
    limits: { maxRunMs: 4e4 }
  });
  const stored = trimRunForStorage(run);
  let runDocId = "";
  try {
    const created = await createDoc(env, RUNS, {
      user_id: uid,
      workflow_id: workflowId,
      workflow_name: run.workflow_name,
      status: run.status,
      started_at: run.started_at,
      finished_at: run.finished_at,
      duration_ms: run.duration_ms,
      summary: run.summary,
      error: run.error,
      nodes: (stored.nodes || []).map((node15) => ({
        node_id: node15.node_id,
        name: node15.name,
        type: node15.type,
        status: node15.status,
        attempts: node15.attempts,
        duration_ms: node15.duration_ms,
        port: node15.port,
        error: node15.error || null
      })),
      notes: stored.notes,
      input: stored.input,
      output: stored.output,
      engine: ENGINE_VERSION,
      trigger: input && input.__scheduled ? "schedule" : "manual"
    });
    runDocId = String(created.id || "");
  } catch (error) {
    run.notes.push({ node_id: "", at: nowISO(), message: "\u062A\u062D\u0630\u064A\u0631: \u0633\u062C\u0644 \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0645\u0634 \u0627\u062A\u0643\u062A\u0628 \u0641\u064A \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A (" + String(error.message).slice(0, 80) + ")." });
  }
  return { run, runDocId };
}
async function runDueAutomations(env) {
  const now = Date.now();
  let rows = [];
  try {
    rows = await listDocs(env, WORKFLOWS, { limit: 400 });
  } catch {
    return 0;
  }
  const due = rows.filter((row) => {
    const schedule = row.schedule;
    return schedule && schedule.enabled === true && schedule.next_due_at && Date.parse(String(schedule.next_due_at)) <= now;
  }).slice(0, 2);
  let ran = 0;
  for (const row of due) {
    const id = String(row.id || "");
    if (!id) continue;
    const next = nextDueAt(row.schedule || {}, /* @__PURE__ */ new Date());
    try {
      await patchDoc(env, WORKFLOWS, id, { schedule: { ...row.schedule, next_due_at: next, last_run_at: nowISO() } });
    } catch {
    }
    try {
      await executeAndStore(env, String(row.user_id || ""), id, row, { __scheduled: true, at: nowISO() });
      ran += 1;
    } catch {
    }
  }
  return ran;
}
async function automationEngine(req, env, ctx) {
  if (req.method === "OPTIONS") return preflight();
  if (!ctx.uid) return fail2("sign_in_required", "\u0644\u0627\u0632\u0645 \u062A\u0633\u062C\u0651\u0644 \u062F\u062E\u0648\u0644\u0643 \u0627\u0644\u0623\u0648\u0644.", 401);
  const url = new URL(req.url);
  const sub = (url.pathname.replace(/^\/+/, "").split("/")[2] || "").toLowerCase();
  if (req.method === "GET") {
    if (sub === "runs") {
      const rows = await listDocs(env, RUNS, { where: { user_id: ctx.uid }, order: { field: "started_at", desc: true }, limit: 20 });
      return json({ ok: true, runs: rows.map(summarizeRun) });
    }
    if (sub === "list") {
      const rows = uniqueWorkflows(await listDocs(env, WORKFLOWS, { where: { user_id: ctx.uid }, order: { field: "updated_at", desc: true }, limit: 120 }));
      return json({ ok: true, workflows: rows.slice(0, 60).map((row) => ({ id: row.id, name: row.name, updated_at: row.updated_at, node_count: row.node_count, schedule: row.schedule || null })) });
    }
    if (sub && sub !== "ping" && sub !== "types") return fail2("method_not_allowed", "\u0627\u0633\u062A\u062E\u062F\u0645 POST \u0644\u0644\u0623\u0645\u0631 \u062F\u0647.", 405);
    return json({
      ok: true,
      engine: ENGINE_VERSION,
      worker: "core",
      route: "automation",
      limits: DEFAULT_LIMITS,
      types: uiTypes(),
      node_types: Object.keys(REGISTRY),
      actions: ["types", "ping", "save", "list", "get", "delete", "run", "runs", "run_get", "schedule", "template"]
    });
  }
  if (req.method !== "POST") return fail2("method_not_allowed", "\u0627\u0644\u0637\u0631\u064A\u0642\u0629 \u062F\u064A \u0645\u0634 \u0645\u062F\u0639\u0648\u0645\u0629 \u2014 \u0627\u0633\u062A\u062E\u062F\u0645 POST.", 405);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail2("body_too_big", "\u0627\u0644\u0637\u0644\u0628 \u0643\u0628\u064A\u0631 \u0623\u0648\u064A \u2014 \u0642\u0644\u0651\u0644 \u062D\u062C\u0645 \u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648.", 413);
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return fail2("bad_json", "\u0627\u0644\u062C\u0633\u0645 \u0645\u0634 JSON \u0635\u062D.", 400);
  }
  const action = String(body.action || "ping");
  if (action === "ping") {
    return json({ ok: true, engine: ENGINE_VERSION, uid: ctx.uid, node_types: Object.keys(REGISTRY), limits: DEFAULT_LIMITS });
  }
  if (action === "types") return json({ ok: true, types: uiTypes() });
  if (action === "template") return json({ ok: true, workflow: DEMO_WORKFLOW });
  if (action === "save") {
    const incoming = body.workflow && typeof body.workflow === "object" ? body.workflow : body;
    const text2 = JSON.stringify(incoming);
    if (text2.length > MAX_WORKFLOW_CHARS) return fail2("workflow_too_big", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0662\u0660\u0660 \u0643\u064A\u0644\u0648 \u2014 \u0642\u0633\u0651\u0645\u0647.", 413);
    const wf = normalizeWorkflow(incoming);
    const check = validateWorkflow(wf);
    if (!check.ok) return fail2("invalid_workflow", check.errors[0].message, 400, { errors: check.errors });
    const id = docIdOf(String(body.id || wf.id || "wf_" + Date.now().toString(36)));
    const existing = await getDoc(env, WORKFLOWS, id);
    if (existing && String(existing.user_id) !== ctx.uid) return fail2("not_found", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u062F\u0647 \u0645\u0634 \u0628\u062A\u0627\u0639\u0643.", 404);
    const row = {
      user_id: ctx.uid,
      name: wf.name,
      nodes: wf.nodes,
      edges: wf.edges,
      settings: wf.settings,
      entry: wf.entry,
      node_count: wf.nodes.length,
      updated_at: nowISO()
    };
    if (existing) {
      if (existing.schedule) row.schedule = existing.schedule;
      if (existing.created_at) row.created_at = existing.created_at;
      await putDoc(env, WORKFLOWS, id, { ...row, id });
    } else {
      await putDoc(env, WORKFLOWS, id, { ...row, id, created_at: nowISO() });
    }
    return json({ ok: true, id, workflow: { id, name: wf.name, node_count: wf.nodes.length, updated_at: row.updated_at } }, existing ? 200 : 201);
  }
  if (action === "list") {
    const rows = uniqueWorkflows(await listDocs(env, WORKFLOWS, { where: { user_id: ctx.uid }, order: { field: "updated_at", desc: true }, limit: 120 }));
    return json({ ok: true, workflows: rows.slice(0, 60).map((row) => ({ id: row.id, name: row.name, updated_at: row.updated_at, node_count: row.node_count, schedule: row.schedule || null })) });
  }
  if (action === "get") {
    const id = docIdOf(String(body.id || ""));
    const row = await getDoc(env, WORKFLOWS, id);
    if (!row || String(row.user_id) !== ctx.uid) return fail2("not_found", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F.", 404);
    return json({ ok: true, workflow: row });
  }
  if (action === "delete") {
    const id = docIdOf(String(body.id || ""));
    const row = await getDoc(env, WORKFLOWS, id);
    if (!row || String(row.user_id) !== ctx.uid) return fail2("not_found", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F.", 404);
    await deleteDoc(env, WORKFLOWS, id);
    return json({ ok: true, deleted: id });
  }
  if (action === "run") {
    let source = null;
    let workflowId = "";
    if (body.workflow && typeof body.workflow === "object") {
      source = body.workflow;
      workflowId = String(body.id || source.id || "draft");
    } else {
      workflowId = docIdOf(String(body.id || body.workflow_id || ""));
      if (!workflowId) return fail2("missing_id", "\u0645\u062D\u062A\u0627\u062C \u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0623\u0648 \u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0646\u0641\u0633\u0647.", 400);
      const row = await getDoc(env, WORKFLOWS, workflowId);
      if (!row || String(row.user_id) !== ctx.uid) return fail2("not_found", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F.", 404);
      source = row;
    }
    const check = validateWorkflow(source);
    if (!check.ok) return fail2("invalid_workflow", check.errors[0].message, 400, { errors: check.errors });
    const input = body.input && typeof body.input === "object" ? body.input : {};
    if (JSON.stringify(input).length > 5e4) return fail2("input_too_big", "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u062F\u062E\u0644 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0665\u0660 \u0643\u064A\u0644\u0648.", 413);
    const { run, runDocId } = await executeAndStore(env, ctx.uid, workflowId, source, input);
    return json({ ok: run.status !== "failed", run: uiRun(run), run_id: runDocId || run.id, saved: Boolean(runDocId) });
  }
  if (action === "runs") {
    const limit = Math.max(1, Math.min(Number(body.limit || 20), 50));
    const where = { user_id: ctx.uid };
    const workflowId = body.id || body.workflow_id;
    if (workflowId) where.workflow_id = docIdOf(String(workflowId));
    const rows = await listDocs(env, RUNS, { where, order: { field: "started_at", desc: true }, limit });
    return json({ ok: true, runs: rows.map(summarizeRun) });
  }
  if (action === "run_get") {
    const id = docIdOf(String(body.run_id || body.id || ""));
    const row = await getDoc(env, RUNS, id);
    if (!row || String(row.user_id) !== ctx.uid) return fail2("not_found", "\u0633\u062C\u0644 \u0627\u0644\u062A\u0634\u063A\u064A\u0644 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F.", 404);
    return json({ ok: true, run: row });
  }
  if (action === "schedule") {
    const id = docIdOf(String(body.id || ""));
    const row = await getDoc(env, WORKFLOWS, id);
    if (!row || String(row.user_id) !== ctx.uid) return fail2("not_found", "\u0627\u0644\u0648\u0648\u0631\u0643\u0641\u0644\u0648 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F.", 404);
    const enabled = body.enabled !== false;
    const every = ["hourly", "daily", "weekly"].indexOf(String(body.every || "")) > -1 ? String(body.every) : "daily";
    const at_time = /^\d{1,2}:\d{2}$/.test(String(body.at_time || "")) ? String(body.at_time) : "09:00";
    const weekday = Number.isInteger(Number(body.weekday)) ? Math.min(6, Math.max(0, Number(body.weekday))) : 0;
    const schedule = {
      enabled,
      every,
      at_time,
      weekday,
      timezone: CAIRO,
      next_due_at: enabled ? nextDueAt({ every, at_time, weekday }) : null,
      updated_at: nowISO()
    };
    await patchDoc(env, WORKFLOWS, id, { schedule });
    return json({ ok: true, schedule });
  }
  return fail2("unknown_action", "\u0627\u0644\u0623\u0645\u0631 \xAB" + action + "\xBB \u0645\u0634 \u0645\u0639\u0631\u0648\u0641.", 400, {
    actions: ["types", "ping", "save", "list", "get", "delete", "run", "runs", "run_get", "schedule", "template"]
  });
}
var DEMO_WORKFLOW = {
  name: "\u062A\u062C\u0631\u0628\u0629: \u0637\u0644\u0628 + \u0634\u0631\u0637 + \u0641\u0631\u0639\u064A\u0646",
  nodes: [
    { id: "start", type: "trigger", name: "\u0627\u0644\u0645\u064F\u0634\u063A\u0650\u0651\u0644", params: { mode: "manual" } },
    { id: "fetch", type: "http", name: "\u0647\u0627\u062A IP", params: { method: "GET", url: "https://api.ipify.org?format=json", bodyType: "none" }, retry: { max: 1, backoff_ms: 500 } },
    { id: "is_ok", type: "condition", name: "\u0627\u0644\u0637\u0644\u0628 \u0646\u062C\u062D\u061F", params: { combinator: "and", conditions: [{ left: "input.status", op: "eq", right: "200" }] } },
    { id: "good", type: "transform", name: "\u0627\u062E\u062A\u0627\u0631 \u0627\u0644\u0640IP", params: { mode: "pick", paths: "json.ip" } },
    { id: "bad", type: "text.template", name: "\u0631\u0633\u0627\u0644\u0629 \u0641\u0634\u0644", params: { template: "\u0627\u0644\u0637\u0644\u0628 \u0631\u062C\u0639 \u0628\u062D\u0627\u0644\u0629 {{input.status}}" } }
  ],
  edges: [
    { from: "start", to: "fetch", port: "main" },
    { from: "fetch", to: "is_ok", port: "main" },
    { from: "is_ok", to: "good", port: "true" },
    { from: "is_ok", to: "bad", port: "false" }
  ]
};

// workers/core/index.ts
var ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "cf_publish", "automation"];
var LIMITS = {
  a11yPerDevice: { windowSec: 60, max: 60 },
  // /a11y/poll و /a11y/report لنفس الجهاز
  a11yFailPerIp: { windowSec: 600, max: 10 },
  // سر غلط: ١٠ محاولات في ١٠ دقايق لنفس IP
  authedPerUid: { windowSec: 60, max: 60 },
  // المسارات اللي بجلسة صاحبها
  publicPerIp: { windowSec: 60, max: 120 }
  // الصفحات والردود العامة
};
var LIMITED_A11Y = ["poll", "report"];
var PUBLIC_ROUTES = ["forms", "site", "mini-api", "push"];
function routerJson(body, status = 200) {
  return json(body, status);
}
function clientIpOf(req) {
  return clientIp(req);
}
var index_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });
    const limiterEnv = env;
    const ip = clientIpOf(req);
    if (route === "a11y") {
      if (req.method === "OPTIONS") return routerJson({}, 204);
      const deviceId = String(req.headers.get("x-device-id") || "").trim();
      const fail3 = await peek(limiterEnv, { scope: "a11y_fail", id: ip, ...LIMITS.a11yFailPerIp });
      if (!fail3.allowed) return tooMany(fail3.retryAfter);
      if (deviceId && LIMITED_A11Y.indexOf(sub) !== -1) {
        const v = await hit(limiterEnv, { scope: "a11y_" + sub, id: deviceId, ...LIMITS.a11yPerDevice });
        if (!v.allowed) return tooMany(v.retryAfter);
      }
      let res;
      if (sub === "poll") res = await poll(req, env);
      else if (sub === "report") res = await report(req, env);
      else if (sub === "rotate") res = await rotate(req, env);
      else if (sub === "register") res = await register(req, env);
      else return routerJson({ error: "not_found", route: "a11y", sub }, 404);
      if (res.status === 401) await hit(limiterEnv, { scope: "a11y_fail", id: ip, ...LIMITS.a11yFailPerIp });
      return res;
    }
    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);
    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    const ctx = { user, uid: appUserId(env, user), ip };
    if (route === "readlink") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const v = await hit(limiterEnv, { scope: "uid_readlink", id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
      return await readlink_default.fetch(req, env);
    }
    if (req.method !== "OPTIONS") {
      if (user) {
        const v = await hit(limiterEnv, { scope: "uid_" + route, id: user.uid, ...LIMITS.authedPerUid });
        if (!v.allowed) return tooMany(v.retryAfter);
      } else if (PUBLIC_ROUTES.indexOf(route) !== -1) {
        const v = await hit(limiterEnv, { scope: "ip_" + route, id: ip, ...LIMITS.publicPerIp });
        if (!v.allowed) return tooMany(v.retryAfter);
      } else {
        return routerJson({ error: "sign_in_required" }, 401);
      }
    }
    if (req.method === "OPTIONS") return preflight();
    if (route === "jobs") return await jobs(req, env, ctx);
    if (route === "schedules") return await schedules(req, env, ctx);
    if (route === "board") return await board(req, env, ctx);
    if (route === "forms") return await forms(req, env, ctx);
    if (route === "smalldb") return await smalldb(req, env, ctx);
    if (route === "mini-api") return await miniApi(req, env, ctx);
    if (route === "site") return await site(req, env, ctx);
    if (route === "push") return await push(req, env, ctx);
    if (route === "cf_publish") return await cfPublish(req, env, ctx);
    if (route === "automation") return await automationEngine(req, env, ctx);
    return routerJson({ error: "not_found", route }, 404);
  },
  /* ---------- الـcron: كل دقيقة ----------
     بيحوّل الجدولة المستحقة لمهام، بينفّذ الطابور، وكل ٥ دقايق يبعت إشعارات. */
  async scheduled(event, env, ctx) {
    const run = async () => {
      try {
        await tickSchedules(env);
      } catch {
      }
      try {
        await runQueue(env, 5);
      } catch {
      }
      try {
        await runDueAutomations(env);
      } catch {
      }
      const minute = new Date(Number(event && event.scheduledTime) || Date.now()).getUTCMinutes();
      if (minute % 5 === 0) {
        try {
          await sendPushes(env);
        } catch {
        }
      }
    };
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(run());
    else await run();
  }
};
export {
  index_default as default
};
