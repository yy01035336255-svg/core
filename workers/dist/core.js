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
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, signed);
  if (!ok) throw new Error("bad_signature");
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
  const get = (type) => (parts.find((p) => p.type === type) || { value: "" }).value;
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    y: Number(get("year")),
    mo: Number(get("month")),
    d: Number(get("day")),
    h: Number(hour),
    mi: Number(get("minute")),
    wd: Math.max(0, WEEKDAYS.indexOf(get("weekday")))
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
      const num = Number(value);
      data[column.key] = value === "" || value === null || value === void 0 || Number.isNaN(num) ? null : num;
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

// workers/core/index.ts
var ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "cf_publish"];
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
var core_default = {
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
      const fail = await peek(limiterEnv, { scope: "a11y_fail", id: ip, ...LIMITS.a11yFailPerIp });
      if (!fail.allowed) return tooMany(fail.retryAfter);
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
  core_default as default
};
