/* ============================================================
   اختبار عقل الأوركستراتور — من غير أي شبكة ولا مفتاح
   ------------------------------------------------------------
   بيحمّل الواجهة في JSDOM بموديل مبرمج (stub) وبيتأكد إن:
     ١) الأمر بيتحوّل خطة مهام.
     ٢) كل مهمة بتتوزّع على وكيل وبترجع ناتج.
     ٣) الأوركستراتور بيراجع بنفسه قبل التسليم.
     ٤) وكيل فشل بيتعاد، وبعدها بيتبدّل، والفشل بيوصل بصراحة.
     ٥) خطة الموديل لو باظت، فيه خطة احتياطية والتسليم بيكمل.
     ٦) الإلغاء بيوقف التشغيل.
     ٧) الشاشة بتظهر: التاب، الخطة، حالات المهام، والتسليم.
   التشغيل: node tests/orchestrator.mjs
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
  else { fails.push(name + (detail ? " — " + detail : "")); console.log("BAD " + name + (detail ? " — " + detail : "")); }
}

const SHELL = [
  '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>agent</title></head><body class="ag-page">',
  '<div class="ag-wrap">',
  '  <div class="ag-nav" id="ag-nav">',
  '    <button type="button" data-ag-view="chat" class="ag-nav--on">المحادثة</button>',
  '    <button type="button" data-ag-view="plan">الخطة</button>',
  '    <button type="button" id="ag-nav-back" hidden>رجوع</button>',
  '    <a href="live/">لوحة الإيجنت</a>',
  '  </div>',
  '  <div class="ag-chat"><div class="ag-msgs" id="ag-msgs"></div><form id="ag-form"><input id="ag-input"></form></div>',
  '  <aside class="ag-side"><section class="ag-card"><div class="ag-body">side</div></section></aside>',
  '</div></body></html>'
].join("\n");

function makeWindow() {
  const dom = new JSDOM(SHELL, { runScripts: "outside-only", url: "https://yy01035336255-svg.github.io/core/agent/" });
  const w = dom.window;
  w.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => "" });
  return w;
}

function scriptedModel(script) {
  const calls = [];
  const ask = async (provider, prompt, system) => {
    if (script.delayMs) await new Promise((r) => setTimeout(r, script.delayMs));
    const sys = String(system || "");
    const text = String(prompt || "");
    let kind = "other";
    if (sys.indexOf("عقل الأوركستراتور") !== -1) kind = "plan";
    else if (sys.indexOf("وكيل فرعي") !== -1) kind = "agent";
    else if (sys.indexOf("مراجع صارم") !== -1) kind = "review";
    else if (sys.indexOf("بتسلّم للمستخدم") !== -1) kind = "deliver";
    calls.push({ kind, text: text.slice(0, 120) });
    const reply = script(kind, text, sys, calls);
    if (reply === null || reply === undefined) return { ok: false, reason: "الموديل مش رادّ (اختبار)" };
    return { ok: true, text: typeof reply === "string" ? reply : JSON.stringify(reply), provider: "stub" };
  };
  return { ask, calls };
}

function load(w, model) {
  w.CoreAgent = {
    models: () => ({ build: "groq", review: "groq" }),
    providers: () => [{ id: "groq", label: "Groq", paid: false, hasKey: true }],
    askModel: model.ask
  };
  w.eval(read("agent/orchestrator.js"));
  w.eval(read("agent/orchestrator-ui.js"));
  return w.Orchestrator;
}

async function scenarioHappy() {
  const w = makeWindow();
  const model = scriptedModel((kind) => {
    if (kind === "plan") {
      return {
        title: "مخزن وفاتورة",
        goal: "برنامج مخزن وطباعة فاتورة",
        kind: "build",
        final: "رد فيه الملفات والخطة",
        tasks: [
          { id: "t1", title: "برنامج المخزن", brief: "اعمل برنامج مخزن", accept: ["فيه أصناف وأسعار", "فيه طباعة فاتورة"], needs: [], tools: ["model"] },
          { id: "t2", title: "خطة التسويق", brief: "اكتب خطة تسويق", accept: ["ثلاث خطوات قابلة للتنفيذ"], needs: ["t1"], tools: ["model"] }
        ]
      };
    }
    if (kind === "agent") return { action: "done", output: "ناتج كامل: أصناف وأسعار وطباعة فاتورة جاهزة، وخطوات التسويق مكتوبة بالتفصيل." };
    if (kind === "review") return { ok: true, score: 90, issues: [], fix: "" };
    if (kind === "deliver") return "خلصت: برنامج المخزن جاهز وخطة التسويق مكتوبة.";
    return "رد عام";
  });
  const O = load(w, model);
  const state = await O.run("اعمل برنامج مخزن وطباعة فاتورة، واكتب خطة تسويق");
  check("خطة: مهمتين اتعملوا", state.plan && state.plan.tasks.length === 2, state.plan && state.plan.tasks.length);
  check("توزيع: كل مهمة خلصت", state.plan.tasks.every((t) => t.status === "done"), state.plan.tasks.map((t) => t.status).join(","));
  check("مراجعة: كل مهمة معاها تقييم", state.plan.tasks.every((t) => t.review && t.review.ok === true));
  check("تسليم: النص النهائي موجود", String(state.final).indexOf("خلصت") === 0, state.final);
  check("حالة: done", state.status === "done", state.status);
  const agentCalls = model.calls.filter((c) => c.kind === "agent");
  check("اعتماد: كل مهمة ندت وكيلها", agentCalls.length >= 2, agentCalls.length);
  return { w, O, state };
}

async function scenarioRetryThenReplace() {
  const w = makeWindow();
  let agentCalls = 0;
  const model = scriptedModel((kind) => {
    if (kind === "plan") {
      return { title: "ت", goal: "ت", kind: "mixed", final: "رد", tasks: [{ id: "t1", title: "المهمة الصعبة", brief: "اعملها", accept: ["ناتج دقيق"], needs: [], tools: ["model"] }] };
    }
    if (kind === "agent") { agentCalls += 1; return { action: "done", output: "محاولة رقم " + agentCalls + ": ناتج عام مش دقيق بالدرجة الكافية." }; }
    if (kind === "review") return { ok: false, score: 40, issues: ["الناتج عام مش دقيق"], fix: "اكتب أرقام وخطوات محددة" };
    if (kind === "deliver") return "التسليم: المهمة دي ما اتقفلتش.";
    return "";
  });
  const O = load(w, model);
  const state = await O.run("اعمل مهمة صعبة");
  const task = state.plan.tasks[0];
  check("إعادة: الوكيل اتعاد واتبدّل (٣ محاولات)", agentCalls >= 3, agentCalls);
  check("إعادة: المهمة اتعلمت فاشلة", task.status === "failed", task.status);
  check("إعادة: سبب الفشل متسجل", !!(task.review && task.review.issues && task.review.issues.length));
  check("إعادة: التسليم قال بصراحة إنها فشلت", /ما اتقفلتش|مقدرتش أنفّذ/.test(state.final), state.final);
  check("إعادة: الحالة جزئي/فشل", state.status === "partial" || state.status === "error", state.status);
}

async function scenarioBadPlan() {
  const w = makeWindow();
  const model = scriptedModel((kind) => {
    if (kind === "plan") return "مش عارف أخطط، دي شوية كلام من غير JSON";
    if (kind === "agent") return { action: "done", output: "رد مفيد كامل: دي إجابة مباشرة على الأمر اللي اتطلب بالتفصيل." };
    if (kind === "review") return { ok: true, score: 80, issues: [], fix: "" };
    if (kind === "deliver") return "التسليم من الخطة الاحتياطية.";
    return "";
  });
  const O = load(w, model);
  const state = await O.run("قوللي حاجة سريعة عن الوقت");
  check("خطة احتياطية: مهمة واحدة", state.plan.tasks.length === 1, state.plan.tasks.length);
  check("خطة احتياطية: متعلم عليها", state.plan.source === "fallback", state.plan.source);
  check("خطة احتياطية: التسليم كمل", !!state.final, state.final);
}

async function scenarioCancel() {
  const w = makeWindow();
  const model = scriptedModel((kind) => {
    if (kind === "plan") {
      return { title: "طويلة", goal: "طويلة", kind: "mixed", final: "رد", tasks: [
        { id: "t1", title: "أ", brief: "أ", accept: ["x"], needs: [], tools: ["model"] },
        { id: "t2", title: "ب", brief: "ب", accept: ["y"], needs: ["t1"], tools: ["model"] }
      ] };
    }
    if (kind === "agent") return { action: "done", output: "ناتج كامل للمهمة بالتفصيل المطلوب والمزيد." };
    if (kind === "review") return { ok: true, score: 80, issues: [], fix: "" };
    return "تسليم";
  });
  const inner = model.ask;
  const slow = { calls: model.calls, ask: async (a, b, c) => { await new Promise((r) => setTimeout(r, 150)); return inner(a, b, c); } };
  const O = load(w, slow);
  const p = O.run("شغل طويل");
  setTimeout(() => O.cancel(), 30);
  const state = await p;
  check("إلغاء: الحالة متوقف", state.status === "stopped" || state.status === "partial", state.status);
}

function scenarioUi(w) {
  const panel = w.document.getElementById("orch-panel");
  check("شاشة: التاب اتحقن", !!w.document.querySelector('[data-ag-view="orch"]'));
  check("شاشة: الشاشة اتحقنت", !!panel);
  const dyn = w.document.getElementById("orch-dyn");
  check("شاشة: الخطة ظاهرة", !!dyn && dyn.textContent.indexOf("برنامج المخزن") !== -1, dyn ? dyn.textContent.slice(0, 90) : "مفيش");
  check("شاشة: التسليم ظاهر", !!dyn && dyn.textContent.indexOf("التسليم") !== -1);
  check("شاشة: زرار التشغيل والصندوق موجودين", !!w.document.getElementById("orch-run") && !!w.document.getElementById("orch-cmd"));
}

async function scenarioNoModel() {
  const w = makeWindow();
  const calls = [];
  w.CoreAgent = {
    models: () => ({ build: "local", review: "local" }),
    providers: () => [{ id: "groq", label: "Groq", paid: false, hasKey: false }],
    hasKey: () => false,
    askModel: async () => { calls.push(1); return { ok: true, text: "{}" }; }
  };
  w.eval(read("agent/orchestrator.js"));
  w.eval(read("agent/orchestrator-ui.js"));
  const O = w.Orchestrator;
  const state = await O.run("اعمل حاجة كبيرة");
  check("مفيش موديل: بيوقف فورًا بحالة خطأ", state.status === "error", state.status);
  check("مفيش موديل: الرسالة بتقول محتاج تسجيل دخول", String(state.error).indexOf("تسجيل دخول") !== -1, state.error);
  check("مفيش موديل: مفيش أي نداء موديل", calls.length === 0, calls.length);
  check("مفيش موديل: مفيش خطة وهمية", !state.plan, !!state.plan);
}

const happy = await scenarioHappy();
scenarioUi(happy.w);
await scenarioRetryThenReplace();
await scenarioBadPlan();
await scenarioCancel();
await scenarioNoModel();

console.log("");
console.log(fails.length ? ("فشل " + fails.length + " — نجح " + pass) : ("كله نجح: " + pass));
process.exit(fails.length ? 1 : 0);
