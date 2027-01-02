/* اختبار وحدة لـ academy/cloud.js — الجلسة مبتتمسحش على 401 عابر.
   التشغيل: node academy-session.test.mjs [path]
*/
import vm from "node:vm";
import { readFileSync } from "node:fs";

const SRC = readFileSync(process.argv[2] || new URL("./cloud.js", import.meta.url), "utf8");
const SKEY = "academy.session.v1";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (exp) => b64({ alg: "none", typ: "JWT" }) + "." + b64({ exp, sub: "u1" }) + ".sig";
const now = Math.floor(Date.now() / 1000);

function storage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => Array.from(m.keys())[i] || null, get length() { return m.size; } };
}

function boot(store, fetchImpl) {
  const sandbox = {
    localStorage: store, sessionStorage: storage(), fetch: fetchImpl,
    atob: (s) => Buffer.from(String(s), "base64").toString("binary"),
    btoa: (s) => Buffer.from(String(s), "binary").toString("base64"),
    location: { origin: "https://mr-youssef.pages.dev", hash: "", reload() {} },
    navigator: { userAgent: "node" }, document: { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement() { return {}; } },
    setTimeout, clearTimeout, Promise, console, TextEncoder, TextDecoder,
    YC_CONFIG: { firebase: { apiKey: "k" } },
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: "cloud.js" });
  return sandbox.AcademyCloud || sandbox.window.AcademyCloud;
}

let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; console.log("✓ " + n); } else { fails.push(n + (x ? " — " + x : "")); console.log("✗ " + n + (x ? " — " + x : "")); } };

/* ١) توكن منتهي + ريفريش شغال: الـworker بيرفض القديم (401) ويقبل الجديد */
{
  const store = storage({ [SKEY]: JSON.stringify({ uid: "u1", idToken: jwt(now - 120), refreshToken: "RT-ok", expiresAt: Date.now() - 120000 }) });
  const calls = [];
  const f = async (url, init) => {
    const u = String(url); const auth = (init && init.headers && init.headers.Authorization) || "";
    calls.push({ u, auth });
    if (u.indexOf("securetoken") > -1) return { ok: true, status: 200, json: async () => ({ id_token: jwt(now + 3000), refresh_token: "RT-new", user_id: "u1", expires_in: "3600" }) };
    if (u.indexOf("/api/academy") > -1) {
      if (auth.indexOf(jwt(now + 3000)) > -1) return { ok: true, status: 200, json: async () => ({ user: { uid: "u1", role: "student", name: "س" } }) };
      return { ok: false, status: 401, json: async () => ({ error: "unauthorized" }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const C = boot(store, f);
  let out = null, err = null;
  try { out = await C.me(); } catch (e) { err = e; }
  ok("٤٠١ على التوكن القديم: الجلسة لسه موجودة", !!store.getItem(SKEY), JSON.stringify(store.getItem(SKEY) || "").slice(0, 60));
  ok("٤٠١: التجديد اتعمل على securetoken", calls.some((c) => c.u.indexOf("securetoken") > -1), JSON.stringify(calls.map((c) => c.u.slice(0, 50))));
  ok("٤٠١: النداء اتعاد بالتوكن الجديد ونجح", !!(out && out.user), "err=" + (err && err.message));
}

/* ٢) ريفريش مرفوض ٤٠٠ → الجلسة تتمسح */
{
  const store = storage({ [SKEY]: JSON.stringify({ uid: "u1", idToken: jwt(now - 120), refreshToken: "RT-bad", expiresAt: Date.now() - 120000 }) });
  const f = async (url) => (String(url).indexOf("securetoken") > -1
    ? { ok: false, status: 400, json: async () => ({ error: "INVALID_REFRESH_TOKEN" }) }
    : { ok: false, status: 401, json: async () => ({}) });
  const C = boot(store, f);
  try { await C.me(); } catch (e) {}
  ok("رفض ٤٠٠: الجلسة اتمسحت", !store.getItem(SKEY));
}

/* ٣) فشل شبكة في التجديد → الجلسة تفضل */
{
  const store = storage({ [SKEY]: JSON.stringify({ uid: "u1", idToken: jwt(now - 120), refreshToken: "RT-1", expiresAt: Date.now() - 120000 }) });
  const f = async (url) => { if (String(url).indexOf("securetoken") > -1) return { ok: false, status: 503, json: async () => ({}) }; return { ok: false, status: 401, json: async () => ({}) }; };
  const C = boot(store, f);
  try { await C.me(); } catch (e) {}
  ok("فشل شبكة: الجلسة لسه موجودة", !!store.getItem(SKEY));
}

/* ٥) التوكن شكله سليم على الجهاز بس الـworker بيرفضه (401) — الحالة الحقيقية:
      قبل الإصلاح كان أي 401 بيمسح الجلسة؛ بعد الإصلاح بيجدد مرة ويحاول تاني. */
{
  const stale = jwt(now + 3000); /* لسه شكله صالح */
  const fresh = jwt(now + 3600);
  const store = storage({ [SKEY]: JSON.stringify({ uid: "u1", idToken: stale, refreshToken: "RT-x", expiresAt: Date.now() + 3000000 }) });
  const f = async (url, init) => {
    const u = String(url); const auth = (init && init.headers && init.headers.Authorization) || "";
    if (u.indexOf("securetoken") > -1) return { ok: true, status: 200, json: async () => ({ id_token: fresh, refresh_token: "RT-y", user_id: "u1", expires_in: "3600" }) };
    if (auth.indexOf(fresh) > -1) return { ok: true, status: 200, json: async () => ({ user: { uid: "u1" } }) };
    return { ok: false, status: 401, json: async () => ({ error: "unauthorized" }) };
  };
  const C = boot(store, f);
  let out = null;
  try { out = await C.me(); } catch (e) {}
  ok("٤٠١ على توكن شكله صالح: الجلسة فضلت", !!store.getItem(SKEY));
  ok("٤٠١ على توكن شكله صالح: النداء نجح بعد التجديد", !!(out && out.user));
}

/* ٤) جلسة سليمة: مفيش أي نداء تجديد */
{
  const store = storage({ [SKEY]: JSON.stringify({ uid: "u1", idToken: jwt(now + 3000), refreshToken: "RT-1", expiresAt: Date.now() + 3000000 }) });
  const calls = [];
  const f = async (url, init) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({ user: { uid: "u1" } }) }; };
  const C = boot(store, f);
  await C.me();
  ok("جلسة سليمة: مفيش تجديد ولا مسح", !calls.some((u) => u.indexOf("securetoken") > -1) && !!store.getItem(SKEY));
}

console.log("\nنتيجة: " + pass + " نجح، " + fails.length + " فشل");
if (fails.length) { console.log(fails.map((f) => " - " + f).join("\n")); process.exit(1); }
