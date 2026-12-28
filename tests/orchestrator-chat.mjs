/* ============================================================
   اختبار الربط بالمحادثة — agent/index.html + agent.js الحقيقي
   ------------------------------------------------------------
   بيتأكد إن الأمر اللي فيه أكتر من جزء بيتحوّل للأوركستراتور،
   وإن السؤال العادي بيفضل في المحادثة العادية.
   التشغيل: node tests/orchestrator-chat.mjs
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
const dom = new JSDOM(page, { runScripts: "outside-only", url: "https://yy01035336255-svg.github.io/core/agent/" });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => "" });
w.eval(read("agent/agent.js"));
/* مفتاح في ذاكرة الصفحة: الأوركستراتور بيمنع نفسه من غير موديل، والاختبار مش عايز شبكة */
w.CoreAgent.setMemoryKey("groq", "test-key");

const calls = [];
w.CoreAgent.askModel = async (provider, prompt, system) => {
  const sys = String(system || "");
  let kind = "chat";
  if (sys.indexOf("عقل الأوركستراتور") !== -1) kind = "plan";
  else if (sys.indexOf("وكيل فرعي") !== -1) kind = "agent";
  else if (sys.indexOf("مراجع صارم") !== -1) kind = "review";
  else if (sys.indexOf("بتسلّم للمستخدم") !== -1) kind = "deliver";
  calls.push(kind);
  if (kind === "plan") {
    return { ok: true, text: JSON.stringify({ title: "مهمتين", goal: "مهمتين", final: "رد", tasks: [
      { id: "t1", title: "المهمة الأولى", brief: "ا", accept: ["فيها تفاصيل"], needs: [], tools: ["model"] },
      { id: "t2", title: "المهمة التانية", brief: "ب", accept: ["فيها أرقام"], needs: ["t1"], tools: ["model"] }
    ] }), provider: "stub" };
  }
  if (kind === "agent") return { ok: true, text: JSON.stringify({ action: "done", output: "ناتج كامل للمهمة: تفاصيل وأرقام وخطوات واضحة للمستخدم." }), provider: "stub" };
  if (kind === "review") return { ok: true, text: JSON.stringify({ ok: true, score: 90, issues: [], fix: "" }), provider: "stub" };
  if (kind === "deliver") return { ok: true, text: "التسليم النهائي من الأوركستراتور.", provider: "stub" };
  return { ok: true, text: "رد المحادثة العادي.", provider: "stub" };
};

w.eval(read("agent/orchestrator.js"));
w.eval(read("agent/orchestrator-ui.js"));
await new Promise((r) => setTimeout(r, 80));

/* ١) سؤال عادي: يفضل في المحادثة */
const chatState = await w.CoreAgent.answer("إيه الوقت دلوقتي؟");
const chatMsgs = (chatState.messages || []).map((m) => m.text).join(" | ");
check("سؤال عادي: مردّش على الأوركستراتور", !w.Orchestrator.state() || !w.Orchestrator.state().command, w.Orchestrator.state() && w.Orchestrator.state().command);
check("سؤال عادي: اترد في المحادثة (مش في الأوركستراتور)", chatMsgs.indexOf("الأوركستراتور") === -1 && chatMsgs.length > 20, chatMsgs.slice(-90));

/* ٢) أمر فيه أكتر من جزء: يروح للأوركستراتور */
const bigState = await w.CoreAgent.answer("اعمل برنامج مخزن وأصناف وأسعار، واعمل تقرير مبيعات، وجهّز خطة تسويق");
const bigMsgs = (bigState.messages || []).map((m) => m.text).join(" | ");
check("أمر كبير: المحادثة قالت إنه راح للأوركستراتور", bigMsgs.indexOf("الأوركستراتور") !== -1, bigMsgs.slice(-90));
check("أمر كبير: التاب اتفعّل", w.document.querySelector(".ag-wrap").className.indexOf("ag-v-orch") !== -1);

for (let i = 0; i < 30; i += 1) {
  await new Promise((r) => setTimeout(r, 200));
  const st = w.Orchestrator.state();
  if (st && ["done", "partial", "error", "stopped"].indexOf(st.status) !== -1) break;
}
const st = w.Orchestrator.state();
check("أمر كبير: الأوركستراتور خلّص", st && st.status === "done", st && st.status);
check("أمر كبير: مهمتين اتعملوا", st && st.plan && st.plan.tasks.filter((t) => t.status === "done").length === 2);
check("أمر كبير: التسليم ظهر على الشاشة", (w.document.getElementById("orch-dyn") || {}).textContent.indexOf("التسليم النهائي") !== -1);

console.log("");
console.log(fails.length ? ("فشل " + fails.length + " — نجح " + pass) : ("كله نجح: " + pass));
process.exit(fails.length ? 1 : 0);
