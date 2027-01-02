/* اختبار وحدة لـ shared/auth.js — بقاء الجلسة وتجديدها، بدون شبكة وبدون متصفح.
   بيحمّل الملف في صندوق معزول بـlocalStorage وfetch مزيّفين، وبيقيس:
   ١) الجلسة بتفضل بعد "إعادة تشغيل" (تحميل جديد بنفس التخزين)
   ٢) التوكن اللي عدّى ساعته مبيطردش المستخدم، وبيتجدد على securetoken مش سوبابيز
   ٣) نجاح التجديد بيكتب التوكن الجديد · رفض ٤٠٠ بيمسح · خطأ شبكة ميمسحش
   التشغيل: node auth-session.test.mjs
*/
import vm from "node:vm";
import { readFileSync } from "node:fs";

const SRC = readFileSync(process.argv[2] || new URL("./auth.js", import.meta.url), "utf8");
const SESSION_KEY = "core.auth.session";

function jwt(expSeconds) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return b64({ alg: "none", typ: "JWT" }) + "." + b64({ exp: expSeconds, sub: "u1", email: "a@b.c" }) + ".sig";
}

function makeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] || null,
    get length() { return map.size; },
    _dump: () => Object.fromEntries(map),
  };
}

/* fetch مزيّف: بيسجّل كل نداء ويرجّع رد مبرمج */
function makeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), method: (init && init.method) || "GET", body: String((init && init.body) || "") });
    return handler(String(url), init, calls.length);
  };
  fn.calls = calls;
  return fn;
}

function boot(storage, fetchImpl) {
  const doc = {
    readyState: "complete",
    addEventListener() {},
    dispatchEvent() { return true; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {} } },
    documentElement: { style: {}, classList: { add() {}, remove() {} } },
    head: { appendChild() {} },
  };
  const sandbox = {
    localStorage: storage,
    sessionStorage: makeStorage(),
    document: doc,
    location: { href: "https://mr-youssef.pages.dev/", pathname: "/", hash: "", hostname: "mr-youssef.pages.dev", replace() {} },
    navigator: { userAgent: "node" },
    fetch: fetchImpl,
    atob: (s) => Buffer.from(String(s), "base64").toString("binary"),
    btoa: (s) => Buffer.from(String(s), "binary").toString("base64"),
    TextEncoder, TextDecoder, crypto: globalThis.crypto,
    setTimeout, clearTimeout, Promise, console,
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    YC_CONFIG: { firebase: { apiKey: "test-key", authDomain: "x.firebaseapp.com", projectId: "x" } },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: "auth.js" });
  return sandbox;
}

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; console.log("✓ " + name); } else { fails.push(name + (extra ? " — " + extra : "")); console.log("✗ " + name + (extra ? " — " + extra : "")); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + " ≠ " + JSON.stringify(b));

const now = Math.floor(Date.now() / 1000);

/* ١) جلسة سارية: بتفضل بعد إعادة التشغيل ومنمسحهاش عند التحميل */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "firebase", email: "a@b.c", uid: "u1", token: jwt(now + 3000), refresh: "RT-1", at: new Date().toISOString() }) });
  const f = makeFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  const w = boot(storage, f);
  ok("جلسة سارية: isSignedIn = true بعد تحميل جديد", w.CoreAuth.isSignedIn() === true);
  ok("جلسة سارية: السجل لسه في التخزين (مفيش مسح عند التحميل)", !!storage.getItem(SESSION_KEY));
  ok("جلسة سارية: مفيش أي نداء شبكة", f.calls.length === 0, JSON.stringify(f.calls.map((c) => c.url)));
}

/* ٢) توكن منتهي + ريفريش: المستخدم يفضل داخل، والتجديد على securetoken مش سوبابيز */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "firebase", email: "a@b.c", uid: "u1", token: jwt(now - 120), refresh: "RT-2", at: new Date(Date.now() - 4000e3).toISOString() }) });
  const f = makeFetch(async (url) => {
    if (String(url).indexOf("securetoken.googleapis.com") > -1) return { ok: true, status: 200, json: async () => ({ id_token: jwt(now + 3000), refresh_token: "RT-3", expires_in: "3600" }) };
    return { ok: false, status: 500, json: async () => ({}) };
  });
  const w = boot(storage, f);
  ok("توكن منتهي: isSignedIn = true (مفيش طرد)", w.CoreAuth.isSignedIn() === true);
  await new Promise((r) => setTimeout(r, 60));
  const urls = f.calls.map((c) => c.url);
  ok("التجديد راح على securetoken", urls.some((u) => u.indexOf("securetoken.googleapis.com") > -1), JSON.stringify(urls));
  ok("مفيش أي نداء على سوبابيز", !urls.some((u) => u.indexOf("/auth/v1/token") > -1), JSON.stringify(urls));
  const rec = JSON.parse(storage.getItem(SESSION_KEY) || "{}");
  ok("التوكن الجديد اتكتب في الجلسة", rec.refresh === "RT-3" && rec.mode === "firebase", JSON.stringify(rec).slice(0, 160));
}

/* ٣) الريفريش مرفوض ٤٠٠ → الجلسة تتمسح (والمستخدم يدخل تاني) */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "firebase", email: "a@b.c", uid: "u1", token: jwt(now - 120), refresh: "RT-bad", at: new Date().toISOString() }) });
  const f = makeFetch(async () => ({ ok: false, status: 400, json: async () => ({ error: "INVALID_REFRESH_TOKEN" }) }));
  const w = boot(storage, f);
  w.CoreAuth.isSignedIn();
  await new Promise((r) => setTimeout(r, 80));
  ok("رفض ٤٠٠: الجلسة اتمسحت", !storage.getItem(SESSION_KEY));
}

/* ٤) خطأ شبكة أثناء التجديد → الجلسة تفضل (مش بنطرد المستخدم) */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "firebase", email: "a@b.c", uid: "u1", token: jwt(now - 120), refresh: "RT-4", at: new Date().toISOString() }) });
  const f = makeFetch(async () => { throw new Error("network down"); });
  const w = boot(storage, f);
  w.CoreAuth.isSignedIn();
  await new Promise((r) => setTimeout(r, 80));
  ok("خطأ شبكة: الجلسة لسه موجودة", !!storage.getItem(SESSION_KEY));
}

/* ٥) جلسة سوبابيز قديمة (mode supabase) لسه مقبولة */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "supabase", email: "a@b.c", token: jwt(now + 3000), at: new Date().toISOString() }) });
  const f = makeFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  const w = boot(storage, f);
  ok("جلسة سوبابيز: isSignedIn = true", w.CoreAuth.isSignedIn() === true);
}

/* ٦) سجل ناقص (بدون توكن) بيتمسح عند التحميل */
{
  const storage = makeStorage({ [SESSION_KEY]: JSON.stringify({ mode: "device", email: "a@b.c" }) });
  const f = makeFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  boot(storage, f);
  ok("سجل بدون توكن بيتمسح عند التحميل", !storage.getItem(SESSION_KEY));
}

console.log("\nنتيجة: " + pass + " نجح، " + fails.length + " فشل");
if (fails.length) { console.log(fails.map((f) => " - " + f).join("\n")); process.exit(1); }
