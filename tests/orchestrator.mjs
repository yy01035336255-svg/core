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


/* ---------- بوابة المصادر: أداة الجرد + إلزام مصدر لكل رقم ---------- */

function fetchStub() {
  const files = {
    "version.json": { version: "9.9.9", at: "2026-12-30" },
    "assets/health.json": { status: "stale", checked_at: "2026-12-25T08:40:13Z", live_version: "1.2.3", main_version: "1.2.0", site_code: "200" },
    "hub/tools.json": { updated: "2026-12-24", tools: [{ id: "a", g: "work" }, { id: "b", g: "work" }, { id: "c", g: "code" }] },
    "workers/core/tool-registry.json": { generated: "2026-12-29", tools: [{ id: 1 }, { id: 2 }] },
    "agent/stages.json": { updated: "2026-12-27", stages: [{ status: "done" }, { status: "done" }, { status: "blocked" }] },
    "progress.json": { updated: "2026-12-24", items: [{ status: "done" }, { status: "done" }] },
    "assets/changelog.json": { updated: "2026-12-30", entries: [{ version: "4.1", date: "2026-12-30", title: "تحديث" }] }
  };
  return async (url) => {
    const u = String(url);
    if (u.indexOf("/api/tokens/health") !== -1) {
      return { ok: true, status: 200, json: async () => ({ ok: true, vault_ready: true, platform_gemini: true }), text: async () => "{}" };
    }
    for (const key of Object.keys(files)) {
      if (u.indexOf(key) !== -1) return { ok: true, status: 200, json: async () => files[key], text: async () => JSON.stringify(files[key]) };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  };
}

async function scenarioInventorySourced() {
  const w = makeWindow();
  w.fetch = fetchStub();
  let toolCalled = 0;
  const model = scriptedModel((kind, text, sys, calls) => {
    if (kind === "plan") {
      return { title: "جرد", goal: "جرد المنصة", kind: "research", final: "تقرير", tasks: [
        { id: "t1", title: "جرد الأدوات", brief: "نفّذ أداة platform", accept: ["أرقام من الأداة"], needs: [], tools: ["platform"] }
      ] };
    }
    if (kind === "agent") {
      const already = calls.filter((c) => c.kind === "agent").length;
      if (already <= 1) { toolCalled += 1; return { action: "tool", tool: "platform", arg: "tools" }; }
      return { action: "done", output: "أدوات الهَب 3 أداة (hub/tools.json) وسجل المنظومة 2 أداة (workers/core/tool-registry.json)." };
    }
    if (kind === "review") return { ok: true, score: 95, unsupported: [], issues: [], fix: "" };
    if (kind === "deliver") return "أدوات الهَب: 3 · سجل المنظومة: 2.";
    return "رد";
  });
  const O = load(w, model);
  const state = await O.run("جيبلي عدد أدوات الهَب والسجل");
  check("جرد: أداة platform اتسجلت في عدة الأدوات", toolCalled >= 1, toolCalled);
  check("جرد: المهمة خلصت", state.plan.tasks[0].status === "done", state.plan.tasks[0].status);
  check("جرد: مفيش أرقام مش موثقة", (state.unverified || []).length === 0, JSON.stringify(state.unverified));
  check("جرد: التسليم بيذكر المصدر", /hub\/tools\.json/.test(state.final), state.final);
  check("جرد: المصدر اتزق جنب الرقم اللي كان من غيره", /المصدر:/.test(state.final), state.final);
  check("جرد: الحالة done", state.status === "done", state.status);
  return state;
}

async function scenarioInventedNumbers() {
  const w = makeWindow();
  w.fetch = fetchStub();
  const model = scriptedModel((kind) => {
    if (kind === "plan") {
      return { title: "تقرير", goal: "تقرير عن المنصة", kind: "research", final: "تقرير", tasks: [
        { id: "t1", title: "تقرير المنصة", brief: "اكتب تقرير عن حالة المنصة", accept: ["تقرير"], needs: [], tools: ["model"] }
      ] };
    }
    if (kind === "agent") return { action: "done", output: "المنصة فيها 12 صفحة، 10 شغالة، 2 فيها مشاكل، وكله تمام والجودة عالية جدًا." };
    if (kind === "review") return { ok: true, score: 100, unsupported: [], issues: [], fix: "" };
    if (kind === "deliver") return "المنصة فيها 12 صفحة، 10 شغالة، 2 فيها مشاكل.";
    return "";
  });
  const O = load(w, model);
  const state = await O.run("اعمل تقرير عن المبيعات");
  const task = state.plan.tasks[0];
  check("مخترع: المراجع الموديل قال 100 بس الكود رفض", task.status === "warned", task.status);
  check("مخترع: مفيش درجة كاذبة", task.review && task.review.score === null, task.review && task.review.score);
  check("مخترع: الأرقام المش موثقة اتسجلت", (state.unverified || []).length >= 2, JSON.stringify(state.unverified));
  check("مخترع: التسليم بدأ بتحذير", String(state.final).indexOf("⚠️") === 0, String(state.final).slice(0, 40));
  check("مخترع: الحالة partial مش done", state.status === "partial", state.status);
  check("مخترع: اتقال للمستخدم إن فيه أرقام مش موثقة", String(state.final).indexOf("مش موثقة") !== -1);
  return state;
}

async function scenarioSplit() {
  const w = makeWindow();
  w.fetch = fetchStub();
  const model = scriptedModel((kind) => {
    if (kind === "plan") {
      return { title: "تقرير", goal: "تقرير", kind: "research", final: "تقرير", tasks: [
        { id: "t1", title: "كل حاجة", brief: "اكتب تقرير عن المنصة", accept: ["تقرير"], needs: [], tools: ["model"] }
      ] };
    }
    if (kind === "agent") return { action: "done", output: "ناتج قصير من غير أدوات ومش مبني على دليل حقيقي خالص." };
    if (kind === "review") return { ok: true, score: 80, unsupported: [], issues: [], fix: "" };
    if (kind === "deliver") return "تسليم.";
    return "";
  });
  const O = load(w, model);
  const state = await O.run("اعمل لي تقرير عن حالة المنصة والأدوات");
  const tasks = (state.plan || {}).tasks || [];
  const platformTasks = tasks.filter((t) => (t.tools || []).indexOf("platform") !== -1);
  check("تقسيم: الخطة اتقسّمت مهام فحص", tasks.length >= 4, tasks.length);
  check("تقسيم: 3 مهام بأداة platform على الأقل", platformTasks.length >= 3, platformTasks.length);
  check("تقسيم: مهمة التجميع بتعتمد على الفحص", tasks.some((t) => (t.needs || []).length >= 2), JSON.stringify(tasks.map((t) => t.needs)));
  return state;
}

function scenarioRawJsonCard(w, O) {
  O._internals.setState({
    id: "x", status: "done", command: "أمر", calls: 3, done: 1,
    plan: { title: "ت", goal: "ت", tasks: [{ id: "t1", title: "مهمة", status: "done", tools: ["model"],
      output: JSON.stringify({ action: "done", output: "ناتج مقروء للمستخدم" }) }] },
    final: "تسليم", finalSource: "model", unverified: [], log: []
  });
  const dyn = w.document.getElementById("orch-dyn");
  const text = dyn ? dyn.textContent : "";
  check("كارت المهمة: مفيش JSON خام", text.indexOf('{"action"') === -1, text.slice(0, 120));
  check("كارت المهمة: الناتج المقروء ظاهر", text.indexOf("ناتج مقروء للمستخدم") !== -1, text.slice(0, 120));
}

const happy = await scenarioHappy();
scenarioUi(happy.w);
await scenarioRetryThenReplace();
await scenarioBadPlan();
await scenarioCancel();
await scenarioNoModel();
await scenarioInventorySourced();
await scenarioInventedNumbers();
await scenarioSplit();
scenarioRawJsonCard(happy.w, happy.O);

console.log("");
console.log(fails.length ? ("فشل " + fails.length + " — نجح " + pass) : ("كله نجح: " + pass));
process.exit(fails.length ? 1 : 0);
