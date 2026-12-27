#!/usr/bin/env node
/* ============================================================
   فحص خزنة المفاتيح — tests/vault.mjs
   ------------------------------------------------------------
   بيتأكد من ٤ حاجات قبل أي نشر:
   ١) لستة المفاتيح القديمة (نص صريح) بتتشفّر، والنص الصريح بيتمسح.
   ٢) الخزنة بتتفتح بالرمز الصح وبتقف على الرمز الغلط.
   ٣) مفتاح التاب (sessionStorage) بيفتحها تاني من غير ما يسأل.
   ٤) الخزنة المقفولة بترفض الكتابة — يعني مفيش لستة فاضية تمسح المفاتيح.
   الاستخدام: node tests/vault.mjs
   ============================================================ */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { TextEncoder, TextDecoder } from "node:util";
import { JSDOM, VirtualConsole } from "jsdom";

const root = process.env.CORE_DIR || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then((detail) => { results.push({ name, ok: true }); console.log("PASS  " + name + (detail ? " — " + detail : "")); })
    .catch((error) => { results.push({ name, ok: false }); console.log("FAIL  " + name + " — " + error.message); });
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const html = read("index.html").replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
const bundle = read("assets/bundle.min.js");
const ORIGIN = "https://yy01035336255-svg.github.io/core/";
const SECRET = "gsk_vault_test_0123456789";

async function boot(seed) {
  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on("jsdomError", (e) => errors.push(String((e && e.message) || e)));
  const dom = new JSDOM(html, {
    url: ORIGIN,
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(w) {
      Object.defineProperty(w, "crypto", { value: webcrypto, configurable: true });
      if (!w.TextEncoder) w.TextEncoder = TextEncoder;
      if (!w.TextDecoder) w.TextDecoder = TextDecoder;
      w.fetch = async () => ({ ok: false, status: 0, json: async () => ({}), text: async () => "" });
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.alert = () => {}; w.confirm = () => false; w.prompt = () => null; w.open = () => null;
      w.URL.createObjectURL = () => "blob:stub";
      w.URL.revokeObjectURL = () => {};
    }
  });
  const w = dom.window;
  seed(w);
  w.eval(bundle);
  await sleep(400);
  return { w, dom, errors };
}

const list = [{ id: "groq:456789", provider: "groq", key: SECRET, role: "chat", tested: true, added: 1 }];

/* ---------- ١) التشفير الأول ---------- */
const first = await boot((w) => {
  w.localStorage.setItem("core.keys.v1", JSON.stringify(list));
  w.localStorage.setItem("core.keys.active", "groq:456789");
});

await check("شاشة إعداد الخزنة بتظهر لما فيه مفاتيح نص صريح", () => {
  assert(first.w.document.getElementById("core-vault"), "مفيش شاشة إعداد");
});

await check("المفاتيح بتتشفّر والنص الصريح بيتمسح", async () => {
  const w = first.w;
  w.document.getElementById("cv-pin").value = "123456";
  w.document.getElementById("cv-pin2").value = "123456";
  w.document.getElementById("cv-go").click();
  await sleep(1800);
  const pack = w.localStorage.getItem("core.vault.v1");
  assert(pack, "مفيش خزنة اتكتبت");
  const parsed = JSON.parse(pack);
  assert(parsed.ct && parsed.salt && parsed.iv, "الخزنة ناقصة حقول");
  assert(pack.indexOf(SECRET) === -1, "المفتاح باين نص صريح جوه الخزنة");
  assert(w.localStorage.getItem("core.keys.v1") === null, "النسخة النصية لسه موجودة");
  const rows = w.CoreKeys.list();
  assert(rows.length === 1 && rows[0].key === SECRET, "المفاتيح مش راجعة في الذاكرة");
  return "الخزنة " + Math.round(pack.length / 1024) + " كيلو";
});

const sessionKey = first.w.sessionStorage.getItem("core.vault.sk");
const packRaw = first.w.localStorage.getItem("core.vault.v1");

/* ---------- ٢) فتح تلقائي بمفتاح التاب ---------- */
const second = await boot((w) => {
  w.localStorage.setItem("core.vault.v1", packRaw);
  if (sessionKey) w.sessionStorage.setItem("core.vault.sk", sessionKey);
});
await check("مفتاح التاب بيفتح الخزنة من غير ما يسأل", async () => {
  await sleep(600);
  assert(!second.w.document.getElementById("core-vault"), "الشاشة ظهرت مع إن مفتاح التاب موجود");
  const rows = second.w.CoreKeys.list();
  assert(rows.length === 1 && rows[0].key === SECRET, "المفاتيح مش راجعة");
});

/* ---------- ٣) رمز غلط ---------- */
const third = await boot((w) => { w.localStorage.setItem("core.vault.v1", packRaw); });
await check("الرمز الغلط مابيفتحش الخزنة", async () => {
  const w = third.w;
  assert(w.document.getElementById("core-vault"), "مفيش شاشة فتح");
  w.document.getElementById("cv-pin").value = "999999";
  w.document.getElementById("cv-go").click();
  await sleep(1800);
  assert(w.CoreKeys.list().length === 0, "الخزنة اتفتحت برمز غلط");
  assert(w.document.getElementById("core-vault"), "الشاشة اتقفلت برمز غلط");
});

/* ---------- ٤) الخزنة المقفولة بترفض الكتابة ---------- */
await check("الخزنة المقفولة مابتسمحش بكتابة لستة فاضية", async () => {
  const w = third.w;
  const before = w.localStorage.getItem("core.vault.v1");
  const ok = w.CoreBridge.store.set("core.keys.v1", "[]");
  assert(ok === false, "الكتابة عدّت والخزنة مقفولة");
  await sleep(300);
  assert(w.localStorage.getItem("core.vault.v1") === before, "الخزنة اتغيرت");
});

/* ---------- ٥) الرمز الصح ---------- */
await check("الرمز الصح بيفتح الخزنة والمفاتيح بترجع", async () => {
  const w = third.w;
  w.document.getElementById("cv-pin").value = "123456";
  w.document.getElementById("cv-go").click();
  await sleep(1800);
  const rows = w.CoreKeys.list();
  assert(rows.length === 1 && rows[0].key === SECRET, "المفاتيح مش رجعت");
  assert(!w.document.getElementById("core-vault"), "الشاشة لسه مفتوحة");
});

/* ---------- ٦) تعديل بعد الفتح بيتشفر ---------- */
await check("أي تعديل بعد الفتح بيتحفظ مشفّر", async () => {
  const w = third.w;
  w.CoreBridge.store.set("core.keys.v1", JSON.stringify(list.concat([{ id: "google:abcdef", provider: "google", key: "AIzaTESTKEY1234567890", role: "projects", added: 2 }])));
  await sleep(1200);
  const pack = w.localStorage.getItem("core.vault.v1");
  assert(pack.indexOf("AIzaTESTKEY") === -1, "المفتاح الجديد باين نص صريح");
  assert(w.localStorage.getItem("core.keys.v1") === null, "اتكتبت نسخة نصية");
});

/* ---------- ٧) تشفير مفاتيح السيرفر ---------- */
await check("مفاتيح السيرفر بتتشفر وتتفك بنفس الرمز", async () => {
  const w = third.w;
  const pack = await w.CoreVault.encryptJSON({ groq: "gsk_SERVER_TEST", github: "ghp_SERVER_TEST" });
  assert(pack && pack.enc, "مفيش تشفير");
  assert(JSON.stringify(pack).indexOf("gsk_SERVER_TEST") === -1, "المفتاح باين جوه الحزمة");
  const back = await w.CoreVault.decryptJSON(pack);
  assert(back && back.groq === "gsk_SERVER_TEST" && back.github === "ghp_SERVER_TEST", "الفك رجع غلط");
});

await check("الخزنة المقفولة مابتفكش مفاتيح السيرفر", async () => {
  const locked = await boot((w) => { w.localStorage.setItem("core.vault.v1", packRaw); });
  await sleep(400);
  const pack = { v: 1, enc: "AAAA.BBBB" };
  const out = await locked.w.CoreVault.decryptJSON(pack);
  assert(out === null, "فك تشفير والخزنة مقفولة");
  const enc = await locked.w.CoreVault.encryptJSON({ a: 1 });
  assert(enc === null, "شفّر والخزنة مقفولة");
});

const failed = results.filter((r) => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " فحص خزنة ناجح");
process.exit(failed ? 1 : 0);
