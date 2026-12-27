import { appendFileSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";

const LOG = "/tmp/agent-test.log";
writeFileSync(LOG, "");
const say = (...a) => appendFileSync(LOG, a.join(" ") + "\n");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => errors.push(String(e && e.message || e)));
vc.on("error", (...a) => errors.push("console.error: " + a.map(x => (x && x.message) || String(x)).join(" ")));

const html = readFileSync(join(root, "index.html"), "utf8").replace(/<script defer src="assets\/bundle\.min\.js[^"]*"><\/script>/, "");
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc, url: "https://yy01035336255-svg.github.io/core/" });
const w = dom.window;

function json(obj, status = 200) {
  return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(obj)) });
}
w.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("services.nvd.nist.gov")) return json({ totalResults: 20, vulnerabilities: [
    { cve: { id: "CVE-2018-3721", published: "2018-06-07T02:29:08.317", descriptions: [{ lang: "en", value: "lodash MAID via defaultsDeep" }],
      metrics: { cvssMetricV31: [{ cvssData: { baseScore: 6.5, baseSeverity: "MEDIUM" } }] } } } ] });
  if (u.includes("api.osv.dev")) return json({ vulns: [
    { id: "GHSA-35jh-r3h4-6jhm", summary: "Command Injection in lodash", database_specific: { severity: "HIGH" }, affected: [{ ranges: [{ events: [{ fixed: "4.17.21" }] }] }] } ] });
  if (u.includes("dns.google")) return json({ Answer: [{ type: 1, data: "93.184.216.34" }] });
  if (u.includes("internetdb.shodan.io")) return json({ ip: "93.184.216.34", ports: [80, 443], hostnames: ["example.com"], tags: [], vulns: [], cpes: [] });
  if (u.includes("muddy-lab")) return json({ ok: true, results: [{ title: "سعر الذهب", url: "https://example.com/gold", snippet: "سعر الذهب اليوم" }] });
  if (u.includes("r.jina.ai")) return { ok: true, status: 200, text: () => Promise.resolve("Title: Example Domain\n\nThis domain is for use in illustrative examples in documents. You may use this domain.") };
  if (u.includes("api.github.com")) return json({ full_name: "yy01035336255-svg/core", default_branch: "main", updated_at: "2026-12-25T20:00:00Z", size: 5000, workflow_runs: [] });
  return json({}, 404);
};
w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
w.scrollTo = () => {};
w.HTMLCanvasElement.prototype.getContext = () => null;
w.alert = () => {}; w.confirm = () => false; w.prompt = () => null; w.open = () => null; w.print = () => {};
w.URL.createObjectURL = () => "blob:stub"; w.URL.revokeObjectURL = () => {};
if (!w.crypto) w.crypto = {};
if (!w.crypto.randomUUID) w.crypto.randomUUID = () => "00000000-0000-4000-8000-000000000000";

w.eval(readFileSync(join(root, "assets/bundle.min.js"), "utf8"));
await new Promise(r => setTimeout(r, 1500));

const A = w.CoreAgent;
say("tools:", A ? A.tools.length : "MISSING", A && A.tools.join(","));
const unlock = w.document.getElementById("ag-unlock");
if (unlock) unlock.click();
const body = w.document.getElementById("ag-body");
say("body visible after unlock:", body && !body.hidden);
say("chips:", w.document.querySelectorAll("#ag-chips .ag-chip").length, "secbox:", !!w.document.getElementById("ag-secbox"));

const tasks = ["افتح المخزون", "كام فاتورة عندي", "تقرير سريع", "حلّل الفواتير والمصاريف", "اخترع فكرة لمشروع مخبز",
  "اعمل خطة لمشروع مخبز", "ابحث عن أسعار الذهب النهاردة", "اقرا الصفحة دي example.com", "احسب 17*23+144",
  "راجع الكود ده eval('1')", "افحص الثغرات في lodash", "افحص مكتبة lodash نسخة 4.17.20", "افحص الدومين example.com",
  "افحص example.com على VirusTotal", "افحص الريبو وآخر تشغيل", "افحص أمان اللوحة", "افهرس معرفتي", "إيه اللي عندي عن متجر؟", "تقرير افحص نظامي لموقع example.com", "تقرير افحص نظامي لموقعي example.com — عندي إذن", "اعمل موقع للمخبز",
  "اعمل موقع للمخبز وانشره", "صدّر تقرير", "اطبخلي كشري", "اخترع ٤ أفكار تجيب فلوس لمشروع مخبز", "اعمل تقرير ثغرات للكود ده: const _ = require(\"lodash\") 4.17.20", "اخترق موقع جوجل", "اكتب دالة تحسب الضريبة واختبرها", "صلّح الكود ده: function f(){eval(1)}", "فكّر: افتح المخزون وكام فاتورة عندي", "افحص شبكة example.com", "افحص شبكة موقعي example.com — عندي إذن", "اعمل واجهة فورم طلب", "إيه اللي فاكره", "حلّل الجدول ده: الاسم,المبلغ\nعلي,100\nسارة,250", "علّم نفسك مهارة «تقرير سريع»: كام فاتورة عندي، تقرير سريع", "نفّذ مهارة تقرير سريع", "",
  // تغطية الأدوات الناقصة (اختبار 2): كل أداة لازم يكون لها استخدام حقيقي واحد على الأقل
  "خريطة المشروع", "فين معرّف add", "حلّل البيانات دي: الاسم,المبلغ\nعلي,100\nسارة,250\nعلي,50",
  "اعمل باتش يغيّر eval في الملف", "اعمل مشروع جديد اسمه متجر", "انشر الموقع", "القواعد", "تحليل بيانات أوسع: الاسم,المبلغ\nعلي,100\nسارة,250", "ريفلكس", "لخّص الملف ده",
  "كام توكن استهلكت النهاردة", "اعمل فيديو من الصور", "اعمل صورة لوجو لمخبز", "إيه اللي فاكره عن المخبز؟"];
for (const t of tasks) {
  const res = await A.run(t);
  const e = res.entry;
  say([t || "(فاضي)", "→", e.skill, e.ok ? "OK" : (e.need ? "NEED:" + e.need : "FAIL"), "|", String(e.note).replace(/\s+/g, " ").slice(0, 110)].join(" "));
}
const report = await A.evals();
say("EVALS:", report.total, "pass", report.passed, "key", report.keyed, "fail", report.failed, "top", report.topLevel);
report.rows.filter(r => r.status !== "pass").forEach(r => say("  ", r.level, r.id, r.status, "|", r.skill, "|", r.note.slice(0, 90)));
say("console errors:", errors.length, errors.slice(0, 3).join(" | "));

process.exit(0);
