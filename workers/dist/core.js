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
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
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

// workers/readlink/index.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" }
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
function stripHtml(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<nav[\s\S]*?<\/nav>/gi, " ").replace(/<header[\s\S]*?<\/header>/gi, " ").replace(/<footer[\s\S]*?<\/footer>/gi, " ").replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
var readlink_default = {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    if (!user) return json({ error: "sign_in_required" }, 401);
    let body = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const url = safeUrl(body.url);
    if (!url) return json({ error: "bad_url" }, 400);
    try {
      const { response, text: raw } = await safeFetch(url);
      if (!response.ok) return json({ error: "fetch_failed", status: response.status }, 502);
      const type = response.headers.get("content-type") || "";
      if (type.indexOf("text/html") === -1 && type.indexOf("text/plain") === -1) {
        return json({ error: "not_text", type }, 415);
      }
      const title = stripHtml((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
      const description = stripHtml((raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] || "");
      const text = stripHtml(raw).slice(0, 12e3);
      return json({ ok: true, url, title, description, text, length: text.length });
    } catch (error) {
      return json({ error: "fetch_failed", detail: String(error.message || error).slice(0, 200) }, 502);
    }
  }
};

// workers/a11y/index.ts
var CORS2 = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function json2(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS2, "Content-Type": "application/json; charset=utf-8" }
  });
}
var ACTIONS = ["read_screen", "tap", "type", "open_app", "back"];
var NEEDS_CONFIRM = ["read_screen", "tap", "type"];
var DEVICE_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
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
  if (req.method !== "POST") return json2({ error: "method_not_allowed" }, 405);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const id = String(body && body.device_id || "").trim();
  const secret = String(body && body.secret || "");
  if (!DEVICE_ID_RE.test(id)) return json2({ error: "bad_device_id" }, 400);
  if (secret.length < 32) return json2({ error: "weak_secret" }, 400);
  const existing = await fsJson(env, "/a11y_devices/" + encodeURIComponent(id)).catch(() => null);
  if (existing) return json2({ error: "device_exists" }, 409);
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
    return json2({ error: "register_failed" }, 503);
  }
  return json2({ ok: true, device_id: id });
}
async function poll(req, env) {
  const device = await checkDevice(req, env);
  if (!device) return json2({ error: "bad_device_secret" }, 401);
  let rows = [];
  try {
    rows = await listCollection(env, "a11y_commands");
  } catch (e) {
    try {
      rows = await listCollection(env, "a11y_commands");
    } catch (e2) {
      return json2({ error: "queue_unavailable", detail: String(e2 && e2.message || e2) }, 503);
    }
  }
  rows = rows.filter((row) => String(row.device_id || "") === device.id && ["queued", "pending"].indexOf(String(row.status || "")) !== -1).sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  const picked = rows.find((row) => ACTIONS.indexOf(String(row.action || "")) !== -1 && gated(String(row.action), row.payload || {}, device));
  if (!picked) return json2({ command: null });
  try {
    await patch(env, "/a11y_commands/" + encodeURIComponent(picked.id), { status: "taken", sent_at: (/* @__PURE__ */ new Date()).toISOString() });
  } catch (e) {
    return json2({ error: "queue_unavailable" }, 503);
  }
  let payload = picked.payload || {};
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  return json2({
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
  if (!device) return json2({ error: "bad_device_secret" }, 401);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const id = String(body && body.command_id || "").trim();
  if (!id) return json2({ error: "missing_command_id" }, 400);
  let doc = null;
  try {
    doc = await fsJson(env, "/a11y_commands/" + encodeURIComponent(id));
  } catch {
    return json2({ error: "unknown_command" }, 404);
  }
  const owner = String(fromValue((doc.fields || {}).device_id) || "");
  if (owner !== device.id) return json2({ error: "not_your_command" }, 403);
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
    return json2({ error: "queue_unavailable" }, 503);
  }
  return json2({ ok: true });
}
async function rotate(req, env) {
  const device = await checkDevice(req, env);
  if (!device) return json2({ error: "bad_device_secret" }, 401);
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const next = String(body && body.new_secret || "");
  if (next.length < 32) return json2({ error: "weak_secret" }, 400);
  try {
    await patch(env, "/a11y_devices/" + encodeURIComponent(device.id), {
      secret_hash: await sha256hex(next),
      rotated_at: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (e) {
    return json2({ error: "queue_unavailable" }, 503);
  }
  return json2({ ok: true });
}

// workers/core/index.ts
var ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "daily-digest", "cf_publish"];
var LIMITS = {
  a11yPerDevice: { windowSec: 60, max: 60 },
  // /a11y/poll و /a11y/report لنفس الجهاز
  a11yFailPerIp: { windowSec: 600, max: 10 },
  // سر غلط: ١٠ محاولات في ١٠ دقايق لنفس IP
  authedPerUid: { windowSec: 60, max: 30 }
  // /readlink و /jobs و /board لنفس الحساب
};
var LIMITED_A11Y = ["poll", "report"];
var LIMITED_AUTHED = ["readlink", "jobs", "board"];
function routerJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}
function clientIp(req) {
  const raw = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
  return String(raw).split(",")[0].trim() || "unknown";
}
var core_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });
    const limiterEnv = env;
    if (route === "a11y") {
      if (req.method === "OPTIONS") return routerJson({}, 204);
      const ip = clientIp(req);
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
    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    if (route === "readlink") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const v = await hit(limiterEnv, { scope: "uid_readlink", id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
      return await readlink_default.fetch(req, env);
    }
    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);
    if (!user) return routerJson({ error: "sign_in_required" }, 401);
    if (LIMITED_AUTHED.indexOf(route) !== -1) {
      const v = await hit(limiterEnv, { scope: "uid_" + route, id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
    }
    return routerJson({ error: "not_migrated_yet", route }, 501);
  }
};
export {
  core_default as default
};
