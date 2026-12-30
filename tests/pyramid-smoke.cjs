/* فحص محلي للصفحة قبل النشر: بيرندر HTML، بيشغّل app.js، وبيجرّب مسار المراجعة كامل */
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const dir = path.join(__dirname, "..", "agent", "pyramid");
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const appjs = fs.readFileSync(path.join(dir, "app.js"), "utf8");
const data = fs.readFileSync(path.join(dir, "data.json"), "utf8");
const identity = fs.readFileSync(path.join(__dirname, "..", "agent", "identity.json"), "utf8");

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => errors.push("jsdomError: " + e.message));
vc.on("error", (m) => errors.push("console.error: " + m));

const dom = new JSDOM(html, { runScripts: "outside-only", virtualConsole: vc, url: "https://example.test/core/agent/pyramid/" });
const { window } = dom;
window.fetch = (u) => Promise.resolve({ json: () => JSON.parse(u.includes("identity") ? identity : data) });
window.URL.createObjectURL = () => "blob:x";
window.navigator.clipboard = { writeText: () => Promise.resolve() };

window.eval(appjs);
const $ = (id) => window.document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) { errors.push("FAIL: " + msg); }
function ok(cond, msg) { if (!cond) fail(msg); else console.log("ok - " + msg); }

(async () => {
  await wait(120);
  const doc = window.document;

  ok(doc.querySelectorAll(".py-step").length === 5, "الهرم فيه 5 مستويات");
  ok($("py-level-name").textContent.includes("مستر يوسف") || $("py-level-name").textContent.length > 2, "كارت المستوى اتملا: " + $("py-level-name").textContent);
  ok(doc.querySelectorAll(".py-item").length === 5, "5 بنود شغل");
  ok(doc.querySelectorAll("#py-log-body tr").length === 12, "12 مراجعة في السجل (عدد الصفوف=" + doc.querySelectorAll("#py-log-body tr").length + ")");
  ok($("py-intro").textContent.includes("أنا إيجنت مستر يوسف"), "نص الهوية ظاهر");
  ok($("py-count-log").textContent === "12", "عدّاد السجل = 12");

  // فلتر المرجوع
  $("py-filter-rejected").click();
  const rejectedRows = doc.querySelectorAll("#py-log-body tr").length;
  ok(rejectedRows === 1, "فلتر المرجوع بيرجّع صف واحد (طلع " + rejectedRows + ")");
  $("py-filter-all").click();

  // مسار: قدّم البند التجريبي
  const demoBtn = doc.querySelector('[data-act="submit"][data-id="demo1"]');
  ok(!!demoBtn, "زرار التقديم موجود للبند التجريبي");
  demoBtn.click();
  await wait(20);
  ok(!!doc.querySelector('[data-act="approve"][data-id="demo1"]'), "بانت مراجعة المشرف بعد التقديم");
  const approveBtn = doc.querySelector('[data-act="approve"][data-id="demo1"]');
  ok(approveBtn.disabled === true, "الاعتماد مقفول قبل الفحوص");

  // رجوع من غير سبب = مرفوض
  doc.querySelector('[data-act="reject"][data-id="demo1"]').click();
  await wait(20);
  ok(doc.querySelectorAll("#py-log-body tr").length === 12, "الرجوع من غير سبب ماتسجلش");

  // الفحوص كلها
  doc.querySelectorAll('[data-chk="demo1"]').forEach((c) => { c.checked = true; c.dispatchEvent(new window.Event("change")); });
  await wait(20);
  ok(doc.querySelector('[data-act="approve"][data-id="demo1"]').disabled === false, "الاعتماد اتفتح بعد الفحوص");

  // رجوع بسبب
  const reason = doc.querySelector('[data-reason="demo1"]');
  reason.value = "الدليل ناقص — محتاج سكرينة";
  doc.querySelector('[data-act="reject"][data-id="demo1"]').click();
  await wait(20);
  ok(doc.querySelectorAll("#py-log-body tr").length === 13, "الرجوع بالسبب اتسجل");
  ok(doc.querySelector('[data-item="demo1"]').textContent.includes("مرجوع"), "البند بقى مرجوع");

  // رجّعه للمراجعة واعتمده 3 مرات لحد الإيجنت
  for (let i = 0; i < 3; i++) {
    const re = doc.querySelector('[data-act="resubmit"][data-id="demo1"]') || doc.querySelector('[data-act="submit"][data-id="demo1"]');
    if (re) re.click();
    await wait(20);
    doc.querySelectorAll('[data-chk="demo1"]').forEach((c) => { c.checked = true; c.dispatchEvent(new window.Event("change")); });
    await wait(20);
    const ap = doc.querySelector('[data-act="approve"][data-id="demo1"]');
    if (!ap) { fail("زرار الاعتماد مش موجود في الدورة " + (i + 1)); break; }
    ap.click();
    await wait(20);
  }
  const demo = doc.querySelector('[data-item="demo1"]');
  ok(demo.textContent.includes("موقّع وجاهز"), "البند التجريبي وصل للإيجنت واتوقّع");
  ok(doc.querySelectorAll("#py-log-body tr").length === 16, "كل المراجعات اتسجلت (متوقع 16، طلع " + doc.querySelectorAll("#py-log-body tr").length + ")");

  // الحفظ
  const savedLog = window.localStorage.getItem("agent.reviews.v1");
  const savedWork = window.localStorage.getItem("agent.work.v1");
  ok(!!savedLog && JSON.parse(savedLog).length >= 16, "السجل محفوظ في التخزين");
  ok(!!savedWork && JSON.parse(savedWork).demo1.stage === 4, "حالة البنود محفوظة");

  // تحميل تاني بنفس التخزين: لازم يفضل
  const dom2 = new JSDOM(html, { runScripts: "outside-only", url: "https://example.test/core/agent/pyramid/" });
  dom2.window.fetch = window.fetch;
  dom2.window.localStorage.setItem("agent.reviews.v1", savedLog);
  dom2.window.localStorage.setItem("agent.work.v1", savedWork);
  dom2.window.eval(appjs);
  await wait(120);
  const rows2 = dom2.window.document.querySelectorAll("#py-log-body tr").length;
  ok(rows2 === 16, "بعد إعادة التحميل السجل لسه 16 (طلع " + rows2 + ")");
  ok(dom2.window.document.querySelector('[data-item="demo1"]').textContent.includes("موقّع وجاهز"), "بعد إعادة التحميل حالة البند محفوظة");

  console.log("\n== errors: " + errors.length);
  errors.forEach((e) => console.log(" - " + e));
  process.exit(errors.length ? 1 : 0);
})();
