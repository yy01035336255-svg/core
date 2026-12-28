/* ============================================================
   اختبار الشاشة الحقيقية — agent/index.html نفسه
   ------------------------------------------------------------
   بياخد الصفحة الحقيقية، بيشيل كل السكربتات القديمة، وبيحقن
   CoreAgent مبرمج + orchestrator.js + orchestrator-ui.js.
   التشغيل: node tests/orchestrator-page.mjs
   ============================================================ */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

let pass = 0;
const fails = [];
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log("OK  " + name); }
  else { fails.push(name); console.log("BAD " + name + (detail ? " — " + detail : "")); }
}

const page = read("agent/index.html").replace(/<script[\s\S]*?<\/script>/g, "");

const STUB = [
  "window.CoreAgent = {",
  '  models: function () { return { build: "groq", review: "groq" }; },',
  '  providers: function () { return [{ id: "groq", label: "Groq", paid: false, hasKey: true }]; },',
  "  askModel: async function (provider, prompt, system) {",
  '    var sys = String(system || "");',
  '    if (sys.indexOf("عقل الأوركستراتور") !== -1) {',
  '      return { ok: true, text: JSON.stringify({ title: "مخزن", goal: "برنامج مخزن", kind: "build", final: "رد", tasks: [',
  '        { id: "t1", title: "شاشة المخزن", brief: "اعمل شاشة", accept: ["فيها أصناف"], needs: [], tools: ["model"] },',
  '        { id: "t2", title: "التقرير", brief: "اعمل تقرير", accept: ["فيه أرقام"], needs: ["t1"], tools: ["model"] }',
  "      ] }), provider: \"stub\" };",
  "    }",
  '    if (sys.indexOf("وكيل فرعي") !== -1) {',
  '      return { ok: true, text: JSON.stringify({ action: "done", output: "ناتج جاهز ومكتمل للمهمة دي بالتفصيل: فيه الأصناف والأسعار والطباعة." }), provider: "stub" };',
  "    }",
  '    if (sys.indexOf("مراجع صارم") !== -1) {',
  '      return { ok: true, text: JSON.stringify({ ok: true, score: 88, issues: [], fix: "" }), provider: "stub" };',
  "    }",
  '    return { ok: true, text: "التسليم النهائي: كل المهام خلصت.", provider: "stub" };',
  "  }",
  "};"
].join("\n");

const dom = new JSDOM(page, { runScripts: "outside-only", url: "https://yy01035336255-svg.github.io/core/agent/" });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => "" });
w.eval(STUB);
w.eval(read("agent/orchestrator.js"));
w.eval(read("agent/orchestrator-ui.js"));

await new Promise((r) => setTimeout(r, 80));

const doc = w.document;
check("الصفحة الحقيقية: تاب الأوركستراتور موجود", !!doc.querySelector('#ag-nav [data-ag-view="orch"]'));
check("الصفحة الحقيقية: الشاشة اتحقنت جوه .ag-wrap", !!doc.querySelector(".ag-wrap #orch-panel"));
check("الصفحة الحقيقية: صندوق الأمر موجود", !!doc.getElementById("orch-cmd"));

const cmd = doc.getElementById("orch-cmd");
cmd.value = "اعمل برنامج مخزن وطباعة فاتورة، واعمل تقرير";
doc.getElementById("orch-run").click();
for (let i = 0; i < 25; i += 1) {
  await new Promise((r) => setTimeout(r, 200));
  const st = w.Orchestrator.state();
  if (st && (st.status === 'done' || st.status === 'partial' || st.status === 'error' || st.status === 'stopped')) break;
}
const stDbg = w.Orchestrator.state();
console.log('   [حالة] ' + stDbg.status + ' · نداءات ' + stDbg.calls + ' · ' + JSON.stringify(((stDbg.plan || {}).tasks || []).map((t) => t.id + ':' + t.status)));

const dyn = doc.getElementById("orch-dyn");
const text = dyn ? dyn.textContent : "";
check("الصفحة الحقيقية: الخطة ظهرت (شاشة المخزن)", text.indexOf("شاشة المخزن") !== -1, text.slice(0, 80));
check("الصفحة الحقيقية: المهمة التانية ظهرت", text.indexOf("التقرير") !== -1);
check("الصفحة الحقيقية: التسليم ظهر", text.indexOf("كل المهام خلصت") !== -1, text.slice(-90));
check("الصفحة الحقيقية: التاب اتفعّل", doc.querySelector(".ag-wrap").className.indexOf("ag-v-orch") !== -1);

const state = w.Orchestrator.state();
check("الصفحة الحقيقية: الحالة النهائية done", state.status === "done", state.status);
check("الصفحة الحقيقية: مهمتين خلصوا", state.plan && state.plan.tasks.filter((t) => t.status === "done").length === 2);

console.log("");
console.log(fails.length ? ("فشل " + fails.length + " — نجح " + pass) : ("كله نجح: " + pass));
process.exit(fails.length ? 1 : 0);
