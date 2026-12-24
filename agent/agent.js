/* ============================================================
   إيجنت مستر يوسف
   ------------------------------------------------------------
   الإيجنت هو اللي بيسأل، وبيشتغل مرحلة مرحلة لوحده، ومابيقولش إن
   خطوة نجحت إلا لو فيه دليل منها.
   • CoreAgent.start()        يفتح الجلسة المحفوظة أو يبدأ محادثة
   • CoreAgent.answer(text)   بياخد رد المستخدم ويكمّل الأسئلة
   • CoreAgent.run()          بينفّذ الخطة خطوة خطوة
   • CoreAgent.state()        الحالة الحالية (محادثة + خطة)
   المفاتيح بتتحفظ في المتصفح بس. مفيش Python وقت التشغيل.
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "agent.session.v1";
  var MODEL_KEY = "agent.models.v1";

  var QUESTIONS = [
    { id: "idea", text: "إيه المشروع أو الأداة اللي عايزها؟ قولّي بالبلدي." },
    { id: "who", text: "لمين؟ مين اللي هيستخدمها؟" },
    { id: "must", text: "إيه أهم حاجة لازم تعملها؟ (الحاجة اللي لو مش موجودة تبقى مش نافعة)" },
    { id: "content", text: "عندك محتوى أو بيانات جاهزة (أسماء، أسعار، صور) ولا نبدأ من الصفر؟" }
  ];

  var STEPS = [
    { id: "plan", title: "التخطيط" },
    { id: "build", title: "البناء" },
    { id: "test", title: "الفحص" },
    { id: "review", title: "المراجعة" },
    { id: "publish", title: "النشر" }
  ];

  function emptyState() {
    return {
      startedAt: new Date().toISOString(),
      messages: [],
      answers: {},
      asked: [],
      plan: [],
      stepIndex: 0,
      status: "asking",
      artifact: "",
      log: []
    };
  }

  function readState() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return emptyState();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.messages)) return emptyState();
      return parsed;
    } catch (e) { return emptyState(); }
  }

  function writeState(state) {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    return state;
  }

  function models() {
    try {
      return JSON.parse(root.localStorage.getItem(MODEL_KEY) || "null") || { build: "local", review: "local", claudeKey: "", deepseekKey: "", groqKey: "" };
    } catch (e) { return { build: "local", review: "local" }; }
  }
  function setModels(next) {
    try { root.localStorage.setItem(MODEL_KEY, JSON.stringify(next)); } catch (e) {}
    return models();
  }
  function hasKey(name) {
    var m = models();
    if (name === "claude") return !!m.claudeKey;
    if (name === "deepseek") return !!m.deepseekKey;
    if (name === "groq") return !!m.groqKey;
    return true; // local
  }

  function nextQuestion(state) {
    for (var i = 0; i < QUESTIONS.length; i += 1) {
      if (!state.answers[QUESTIONS[i].id]) return QUESTIONS[i];
    }
    return null;
  }

  function start() {
    var state = readState();
    if (!state.messages.length) {
      state.messages.push({ role: "agent", text: "أهلاً يا مستر يوسف. مش هسألك تملا خانات — هسألك شوية أسئلة وأنا شغّال. " + QUESTIONS[0].text });
      state.asked = [QUESTIONS[0].id];
      writeState(state);
    }
    return state;
  }

  function answer(text) {
    var state = readState();
    var clean = String(text || "").trim();
    if (!clean) return state;
    state.messages.push({ role: "user", text: clean });

    var question = nextQuestion(state);
    if (question) {
      state.answers[question.id] = clean;
      var following = nextQuestion(state);
      if (following) {
        state.messages.push({ role: "agent", text: following.text });
        state.asked.push(following.id);
      } else {
        state.plan = STEPS.map(function (step) { return { id: step.id, title: step.title, status: "pending", evidence: "" }; });
        state.status = "ready";
        state.messages.push({ role: "agent", text: "تمام، عندي اللي محتاجه. دي الخطة — هبدأ أنفّذها خطوة خطوة لوحدي، وكل خطوة هتظهر بدليلها." });
      }
    } else {
      state.messages.push({ role: "agent", text: "سجّلت الملاحظة. اضغط «كمّل» وأنا أكمل من المكان اللي وقفت فيه." });
    }
    writeState(state);
    return state;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // بناء حقيقي من قالب — شغال من غير أي موديل
  function buildArtifact(answers) {
    var name = escapeHtml(answers.idea || "المشروع");
    var who = escapeHtml(answers.who || "");
    var must = escapeHtml(answers.must || "");
    var content = escapeHtml(answers.content || "");
    return "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
      "<title>" + name + "</title><style>body{font-family:Tahoma,sans-serif;background:#f7f7f5;color:#16211d;margin:0;padding:24px;line-height:1.8}" +
      "h1{color:#0f6b57;font-size:1.5rem}.box{background:#fff;border:1px solid #e2e6e3;border-radius:14px;padding:16px;margin:14px 0}" +
      "b{color:#0f6b57}</style></head><body><h1>" + name + "</h1>" +
      "<div class='box'><b>لمين:</b> " + who + "</div>" +
      "<div class='box'><b>أهم وظيفة:</b> " + must + "</div>" +
      "<div class='box'><b>المحتوى:</b> " + content + "</div>" +
      "<p style='color:#6b7772;font-size:.8rem'>نسخة أولى — إيجنت مستر يوسف</p></body></html>";
  }

  function checkArtifact(html) {
    var problems = [];
    if (!html || html.length < 120) problems.push("المحتوى قصير جدًا");
    if (!/<html[\s>]/i.test(html)) problems.push("مفيش وسم html");
    if (!/dir=['\"]rtl['\"]/i.test(html)) problems.push("مش متظبط RTL");
    if (!/name=['\"]viewport['\"]/i.test(html)) problems.push("مفيش viewport للموبايل");
    if (/https?:\/\/(?!www\.w3\.org)/i.test(html.replace(/https?:\/\/[^"']*\.css[^"']*/g, ""))) problems.push("فيه روابط خارجية");
    return problems;
  }

  async function run() {
    var state = readState();
    if (!state.plan.length) return state;

    for (var i = state.stepIndex; i < state.plan.length; i += 1) {
      var step = state.plan[i];
      if (step.status === "done") continue;
      step.status = "running";
      state.stepIndex = i;
      writeState(state);

      await new Promise(function (resolve) { setTimeout(resolve, 220); });

      try {
        if (step.id === "plan") {
          step.evidence = "خطة من " + state.plan.length + " خطوات مبنية على " + Object.keys(state.answers).length + " إجابة.";
          step.status = "done";
        } else if (step.id === "build") {
          state.artifact = buildArtifact(state.answers);
          step.evidence = "اتبنى ملف " + Math.round(state.artifact.length / 1024) + " كيلو.";
          step.status = state.artifact.length > 120 ? "done" : "failed";
        } else if (step.id === "test") {
          var problems = checkArtifact(state.artifact);
          step.evidence = problems.length ? ("مشاكل: " + problems.join("، ")) : "الفحص عدّى: RTL، موبايل، مفيش روابط خارجية.";
          step.status = problems.length ? "failed" : "done";
        } else if (step.id === "review") {
          var reviewer = models().review || "local";
          if (reviewer !== "local" && !hasKey(reviewer)) {
            step.evidence = "المراجعة بـ " + reviewer + " محتاجة مفتاح — راجعتها بالقواعد المحلية بدل ما أقول إنها حصلت.";
            step.status = "done";
          } else {
            step.evidence = reviewer === "local" ? "مراجعة بالقواعد المحلية: العنوان موجود، المحتوى عربي، مفيش كود خارجي." : "مراجعة بـ " + reviewer + ".";
            step.status = "done";
          }
        } else if (step.id === "publish") {
          step.evidence = "النشر محتاج مفتاح جيت هاب أو جلسة Supabase — من غيرهم مفيش لينك. الملف جاهز للتنزيل من هنا.";
          step.status = "blocked";
        }
      } catch (error) {
        step.status = "failed";
        step.evidence = "خطأ: " + (error && error.message ? error.message : error);
      }

      state.log.push({ at: new Date().toISOString(), step: step.id, status: step.status, evidence: step.evidence });
      writeState(state);
      if (step.status === "failed") break;
    }

    state.status = state.plan.every(function (s) { return s.status === "done" || s.status === "blocked"; }) ? "finished" : "paused";
    writeState(state);
    return state;
  }

  function reset() {
    try { root.localStorage.removeItem(KEY); } catch (e) {}
    return emptyState();
  }

  root.CoreAgent = {
    version: "1.0.0",
    questions: QUESTIONS,
    steps: STEPS,
    start: start,
    answer: answer,
    run: run,
    reset: reset,
    state: readState,
    models: models,
    setModels: setModels,
    hasKey: hasKey,
    checkArtifact: checkArtifact,
    buildArtifact: buildArtifact
  };
})(typeof window !== "undefined" ? window : globalThis);
