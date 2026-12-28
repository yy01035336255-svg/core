/* اختبار المحرك — بينفّذ ووركفلوهات حقيقية على الشبكة.
   التشغيل: node automation/engine/test.mjs */
import { runWorkflow, validateWorkflow, checkUrl, normalizeWorkflow } from "./engine.js";
import { CORE_NODES } from "./nodes-core.js";
import { registryFromNodes } from "./bridge.js";
import { SERVER_NODES } from "./server-nodes.js";
import { NODES } from "../nodes/index.js";

/* نفس السجل اللي الـWorker بيستخدمه */
const SERVER_REGISTRY = { ...CORE_NODES, ...registryFromNodes(NODES), ...SERVER_NODES };

const results = [];
const check = async (name, fn) => {
  try { const detail = await fn(); results.push({ name, ok: true, detail }); console.log("PASS  " + name + (detail ? " — " + detail : "")); }
  catch (e) { results.push({ name, ok: false, detail: e.message }); console.log("FAIL  " + name + " — " + e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

// 1) تشغيل حقيقي: طلب شبكة فعلي + شرط + فرعين
await check("تشغيل حقيقي: طلب HTTP + شرط يروح فرع true", async () => {
  const wf = {
    name: "ip",
    nodes: [
      { id: "s", type: "trigger.manual", name: "بداية" },
      { id: "f", type: "http.request", name: "هات IP", params: { url: "https://api.ipify.org?format=json" }, retry: { max: 1, backoff_ms: 200 } },
      { id: "p", type: "data.pick", name: "اختار", params: { paths: ["json.ip", "status"] } },
      { id: "c", type: "logic.condition", name: "نجح؟", params: { left: "{{input.status}}", op: "eq", right: "200" } },
      { id: "ok", type: "text.template", name: "نجاح", params: { template: "IP={{input.json.ip}}" } },
      { id: "no", type: "text.template", name: "فشل", params: { template: "حالة {{input.status}}" } },
    ],
    edges: [
      { from: "s", to: "f" }, { from: "f", to: "p" }, { from: "p", to: "c" },
      { from: "c", to: "ok", port: "true" }, { from: "c", to: "no", port: "false" },
    ],
  };
  const run = await runWorkflow(wf, { registry: CORE_NODES });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const okNode = run.nodes.find((n) => n.node_id === "ok");
  const noNode = run.nodes.find((n) => n.node_id === "no");
  assert(okNode && okNode.status === "success", "فرع true مش اتنفّذ");
  assert(!noNode, "فرع false اتنفّذ غلط");
  assert(/^IP=\d+\.\d+\.\d+\.\d+$/.test(String(okNode.output.text)), "النص: " + okNode.output.text);
  return okNode.output.text + " · " + run.summary.text;
});

// 2) منع العناوين الداخلية
await check("منع 127.0.0.1 و169.254.169.254 و*.local", async () => {
  for (const bad of ["http://127.0.0.1/x", "http://169.254.169.254/latest/meta-data", "http://db.local/", "http://10.0.0.5/", "file:///etc/passwd"]) {
    let blocked = false;
    try { checkUrl(bad); } catch { blocked = true; }
    assert(blocked, "مااتمنعش: " + bad);
  }
  const run = await runWorkflow({
    nodes: [{ id: "s", type: "trigger.manual" }, { id: "f", type: "http.request", params: { url: "http://169.254.169.254/latest/meta-data" } }],
    edges: [{ from: "s", to: "f" }],
  }, { registry: CORE_NODES });
  assert(run.status === "failed", "التشغيل ما فشلش");
  assert(/داخلي|محجوب/.test(run.error.message), "الرسالة: " + run.error.message);
  return run.error.message;
});

// 3) فشل عقدة: retry ثم رسالة عربي مفهومة
await check("فشل HTTP 404 → retry + رسالة عربية", async () => {
  const run = await runWorkflow({
    nodes: [
      { id: "s", type: "trigger.manual" },
      { id: "f", type: "http.request", name: "صفحة مش موجودة", params: { url: "https://api.github.com/definitely-not-here-xyz" }, retry: { max: 2, backoff_ms: 100 } },
    ],
    edges: [{ from: "s", to: "f" }],
  }, { registry: CORE_NODES });
  assert(run.status === "failed", "الحالة: " + run.status);
  const node = run.nodes.find((n) => n.node_id === "f");
  assert(node.attempts === 3, "المحاولات: " + node.attempts);
  assert(/فشلت/.test(run.error.message), "الرسالة: " + run.error.message);
  return node.attempts + " محاولات · " + run.error.message;
});

// 4) فرع الخطأ: onError=branch
await check("onError=branch يوجّه لمسار الخطأ بدل ما يوقف", async () => {
  const run = await runWorkflow({
    nodes: [
      { id: "s", type: "trigger.manual" },
      { id: "f", type: "http.request", name: "طلب", params: { url: "https://api.github.com/nope-404-xyz" }, onError: "branch" },
      { id: "h", type: "text.template", name: "معالجة الخطأ", params: { template: "الكود: {{input.error.code}}" } },
      { id: "n", type: "text.template", name: "المسار العادي", params: { template: "تمام" } },
    ],
    edges: [{ from: "s", to: "f" }, { from: "f", to: "h", port: "error" }, { from: "f", to: "n", port: "out" }],
  }, { registry: CORE_NODES });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  assert(run.nodes.find((x) => x.node_id === "h")?.status === "success", "مسار الخطأ مش اتنفّذ");
  assert(!run.nodes.find((x) => x.node_id === "n"), "المسار العادي اتنفّذ غلط");
  return "اتوجّه لمسار الخطأ";
});

// 5) تشميع المفاتيح
await check("أي مفتاح في الهيدر أو الرد بيتشال من السجل", async () => {
  const run = await runWorkflow({
    nodes: [
      { id: "s", type: "trigger.manual" },
      { id: "f", type: "http.request", params: { url: "https://httpbin.org/get", headers: { Authorization: "Bearer sk-test-1234567890abcdef" } } },
    ],
    edges: [{ from: "s", to: "f" }],
  }, { registry: CORE_NODES });
  const text = JSON.stringify(run);
  assert(text.indexOf("sk-test-1234567890abcdef") === -1, "المفتاح ظهر في السجل");
  assert(text.indexOf("Bearer sk-") === -1, "الهيدر ظهر زي ما هو");
  return "المفتاح مش موجود في السجل";
});

// 6) ووركفلو غلط → رسالة مفهومة
await check("ووركفلو من غير بداية → رسالة عربية", async () => {
  const v = validateWorkflow({ nodes: [{ id: "a", type: "data.set" }, { id: "b", type: "data.set" }], edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }] });
  assert(!v.ok, "اتقبل");
  return v.errors[0].message;
});

// 7) حدود المخرج
await check("مخرج كبير بيتقص عند الحد", async () => {
  const run = await runWorkflow({
    nodes: [
      { id: "s", type: "trigger.manual" },
      { id: "f", type: "http.request", params: { url: "https://httpbin.org/bytes/200000" } },
    ],
    edges: [{ from: "s", to: "f" }],
  }, { registry: CORE_NODES, limits: { maxOutputChars: 5000 } });
  const node = run.nodes.find((n) => n.node_id === "f");
  assert(node.truncated === true, "ما اتقصش");
  return "اتقص لـ ٥٠٠٠ حرف";
});

// 8) ووركفلو بشكل الكانفاس (trigger -> http -> condition -> transform) على نفس سجل السيرفر
await check("ووركفلو بشكل الكانفاس بيشتغل على سجل السيرفر", async () => {
  const wf = {
    name: "canvas-shape",
    nodes: [
      { id: "t1", type: "trigger", name: "المُشغِّل", params: { mode: "manual" } },
      { id: "h1", type: "http", name: "طلب HTTP", params: { method: "GET", url: "https://api.ipify.org?format=json", bodyType: "none" } },
      { id: "c1", type: "condition", name: "شرط", params: { combinator: "and", conditions: [{ left: "input.status", op: "eq", right: "200" }] } },
      { id: "x1", type: "transform", name: "تحويل", params: { mode: "pick", paths: "json.ip" } },
    ],
    edges: [
      { from: "t1", to: "h1", port: "main" },
      { from: "h1", to: "c1", port: "main" },
      { from: "c1", to: "x1", port: "true" },
    ],
  };
  const run = await runWorkflow(wf, { registry: SERVER_REGISTRY });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const last = run.nodes[run.nodes.length - 1];
  assert(last.node_id === "x1" && last.status === "success", "التحويل مش اتنفّذ");
  assert(/^\d+\.\d+\.\d+\.\d+$/.test(String(last.output.result.ip)), "الناتج: " + JSON.stringify(last.output));
  return "المخرج النهائي: " + JSON.stringify(last.output.result);
});

// 9) عقدة الكود على السيرفر -> رسالة عربية واضحة
await check("عقدة الكود على السيرفر بترجّع رسالة عربية مش خطأ تقني", async () => {
  const run = await runWorkflow({
    nodes: [{ id: "t", type: "trigger" }, { id: "c", type: "code", params: { code: "return 1" } }],
    edges: [{ from: "t", to: "c" }],
  }, { registry: SERVER_REGISTRY });
  assert(run.status === "failed", "الحالة: " + run.status);
  assert(/المتصفح|eval/.test(run.error.message), "الرسالة: " + run.error.message);
  return run.error.message.slice(0, 60);
});


// 10) عقدة loop: اللف على العناصر وتشغيل مخرج each لكل عنصر بعدين done
await check("loop: each لكل عنصر بعدين done مرة واحدة", async () => {
  const wf = {
    name: "loop-test",
    nodes: [
      { id: "t", type: "trigger", params: { mode: "manual" } },
      { id: "sp", type: "split", params: { mode: "lines", path: "input.payload.text" } },
      { id: "lp", type: "loop", params: { path: "input.items", mode: "each" } },
      { id: "body", type: "text.template", name: "جسم اللفة", params: { template: "• {{input}}" } },
      { id: "after", type: "text.template", name: "بعد الخلاص", params: { template: "عدد: {{input.count}}" } },
    ],
    edges: [
      { from: "t", to: "sp", port: "main" },
      { from: "sp", to: "lp", port: "main" },
      { from: "lp", to: "body", port: "each" },
      { from: "lp", to: "after", port: "done" },
    ],
  };
  const run = await runWorkflow(wf, { input: { text: "أ\nب\nج" }, registry: SERVER_REGISTRY });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const bodyRuns = run.nodes.filter((n) => n.node_id === "body");
  assert(bodyRuns.length === 3, "جسم اللفة اتنفّذ " + bodyRuns.length + " مرة بدل ٣");
  assert(bodyRuns.map((n) => n.output.text).join("|") === "• أ|• ب|• ج", "النصوص: " + JSON.stringify(bodyRuns.map((n) => n.output.text)));
  const after = run.nodes.find((n) => n.node_id === "after");
  assert(after && after.output.text === "عدد: 3", "بعد الخلاص: " + JSON.stringify(after && after.output));
  return "٣ لفات + done مرة واحدة";
});

// 11) split + loop بوضع الدفعات
await check("loop بوضع الدفعات: ٥ عناصر بحجم ٢ = ٣ لفات", async () => {
  const wf = {
    name: "batch-test",
    nodes: [
      { id: "t", type: "trigger" },
      { id: "lp", type: "loop", params: { path: "input.payload.items", mode: "batch", batchSize: 2 } },
      { id: "body", type: "text.template", name: "دفعة", params: { template: "دفعة" } },
      { id: "after", type: "log.note", name: "خلص", params: { message: "تم" } },
    ],
    edges: [
      { from: "t", to: "lp", port: "main" },
      { from: "lp", to: "body", port: "each" },
      { from: "lp", to: "after", port: "done" },
    ],
  };
  const run = await runWorkflow(wf, { input: { items: [1, 2, 3, 4, 5] }, registry: SERVER_REGISTRY });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const bodyRuns = run.nodes.filter((n) => n.node_id === "body");
  assert(bodyRuns.length === 3, "الدفعات: " + bodyRuns.length);
  assert(bodyRuns.every((n) => n.output.text === "دفعة"), "الدفعات: " + JSON.stringify(bodyRuns.map((n) => n.output.text)));
  return "٣ دفعات (٢+٢+١)";
});

// 12) فشل جوه اللفة بيوقف التشغيل برسالة فيها رقم اللفة
await check("فشل جوه اللفة بيقول رقم اللفة", async () => {
  const wf = {
    name: "loop-fail",
    nodes: [
      { id: "t", type: "trigger" },
      { id: "lp", type: "loop", params: { path: "input.payload.items", mode: "each" } },
      { id: "body", type: "http.request", name: "طلب جوه اللفة", params: { url: "http://127.0.0.1/x" } },
    ],
    edges: [
      { from: "t", to: "lp", port: "main" },
      { from: "lp", to: "body", port: "each" },
    ],
  };
  const run = await runWorkflow(wf, { input: { items: ["a", "b"] }, registry: SERVER_REGISTRY });
  assert(run.status === "failed", "الحالة: " + run.status);
  assert(/اللفة رقم 1/.test(run.error.message), "الرسالة: " + run.error.message);
  return run.error.message.slice(0, 60);
});


// 13) شكل الكانفاس: العقدة بتيجي بـconfig مش params (زر «جرّب العقدة»)
await check("شكل الكانفاس: config بدل params", async () => {
  const wf = {
    name: "canvas-config",
    nodes: [
      { id: "t1", type: "trigger", title: "المُشغِّل", x: 10, y: 10, config: { mode: "manual", payload: "{\"text\":\"سطر١\\nسطر٢\"}" } },
      { id: "h1", type: "http", title: "طلب", config: { method: "GET", url: "https://api.ipify.org?format=json", bodyType: "none" } },
      { id: "c1", type: "condition", title: "شرط", config: { combinator: "and", conditions: [{ left: "input.status", op: "eq", right: "200" }] } },
      { id: "x1", type: "transform", title: "تحويل", config: { mode: "pick", paths: "json.ip" } },
    ],
    edges: [
      { from: "t1", to: "h1", port: "main" },
      { from: "h1", to: "c1", port: "main" },
      { from: "c1", to: "x1", port: "true" },
    ],
  };
  const run = await runWorkflow(wf, { registry: SERVER_REGISTRY });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const last = run.nodes[run.nodes.length - 1];
  assert(last.node_id === "x1" && /^\d+\.\d+\.\d+\.\d+$/.test(String(last.output.result.ip)), "الناتج: " + JSON.stringify(last.output));
  return "اشتغل بـconfig: " + last.output.result.ip;
});


// 14) كل أنواع المكتبة مسجّلة + كل عقدة بتاخد ctx.http (البروكسي) — مطلوب لـX/لينكدإن/تيك توك
await check("كل أنواع المكتبة مسجّلة وctx.http بيوصل لكل عقدة", async () => {
  const types = Object.keys(SERVER_REGISTRY);
  for (const id of ["x-post", "linkedin", "tiktok", "facebook", "instagram", "youtube", "slack-bot", "sheets-rows", "notion", "airtable", "telegram", "discord", "email", "gmail-box"]) {
    assert(types.indexOf(id) > -1, "نوع ناقص في السجل: " + id);
  }
  assert(types.length >= 36, "عدد الأنواع " + types.length);
  let called = 0;
  const stubFetch = async (url, init) => {
    called += 1;
    return {
      ok: true, status: 200, statusText: "OK", url: String(url),
      headers: { get: () => "application/json" },
      text: async () => JSON.stringify({ via: "stub", method: (init && init.method) || "GET" }),
      json: async () => ({ via: "stub" }),
    };
  };
  const run = await runWorkflow({
    nodes: [
      { id: "t", type: "trigger" },
      { id: "h", type: "http", config: { method: "POST", url: "https://api.x.com/2/tweets", bodyType: "json", body: '{"text":"تجربة"}' } },
    ],
    edges: [{ from: "t", to: "h", port: "main" }],
  }, { registry: SERVER_REGISTRY, fetchImpl: stubFetch });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  assert(called === 1, "البروكسي اتنادى " + called + " مرة");
  const node = run.nodes.find((n) => n.node_id === "h");
  assert(node.output.json && node.output.json.via === "stub", "المخرج: " + JSON.stringify(node.output).slice(0, 200));
  assert(node.output.json.method === "POST", "النوع: " + node.output.json.method);
  return types.length + " نوع · البروكسي اشتغل (" + node.output.status + ")";
});


// 15) F3: الحفظ بيحتفظ بإحداثيات العقد وحقولها (x, y, title, config)
await check("F3: إحداثيات العقد وحقولها بتتحفظ", async () => {
  const wf = normalizeWorkflow({
    name: "layout",
    nodes: [
      { id: "t", type: "trigger", title: "المُشغِّل", x: 40, y: 120, config: { mode: "manual" } },
      { id: "h", type: "http", title: "طلب", x: 320, y: 140, config: { url: "https://api.github.com/zen" } },
    ],
    edges: [{ from: "t", to: "h", port: "main" }],
  });
  const t = wf.nodes[0], h = wf.nodes[1];
  assert(t.x === 40 && t.y === 120 && t.title === "المُشغِّل", "العقدة الأولى: " + JSON.stringify(t).slice(0, 160));
  assert(h.x === 320 && h.y === 140 && h.config && h.config.url === "https://api.github.com/zen", "العقدة التانية: " + JSON.stringify(h).slice(0, 160));
  assert(h.params && h.params.url === "https://api.github.com/zen", "config ما اتحولش لـparams");
  return "x/y/title/config اتحفظوا";
});

// 16) F5: ووركفلو من عقدة واحدة (زر «جرّب العقدة») بيتقبل
await check("F5: ووركفلو من عقدة واحدة بيتقبل", async () => {
  const run = await runWorkflow({
    nodes: [{ id: "only", type: "http", title: "طلب", x: 0, y: 0, config: { method: "GET", url: "https://api.github.com/zen", bodyType: "none" } }],
    edges: [],
  }, { registry: SERVER_REGISTRY });
  assert(run.status === "success", "الحالة: " + run.status + " " + JSON.stringify(run.error));
  const node = run.nodes[0];
  assert(node.node_id === "only" && node.status === "success" && node.output.status === 200, "المخرج: " + JSON.stringify(node.output).slice(0, 160));
  return "عقدة واحدة اشتغلت (HTTP " + node.output.status + ")";
});

// 17) F8: النداء الذاتي للـworker برسالة عربية مفهومة
await check("F8: النداء الذاتي للـworker رسالة مفهومة", async () => {
  const run = await runWorkflow({
    nodes: [
      { id: "t", type: "trigger" },
      { id: "h", type: "http", config: { url: "https://core.yy01035336255.workers.dev/" } },
    ],
    edges: [{ from: "t", to: "h", port: "main" }],
  }, { registry: SERVER_REGISTRY });
  assert(run.status === "failed", "الحالة: " + run.status);
  assert(/ينده نفسه|مابيقدرش/.test(run.error.message), "الرسالة: " + run.error.message);
  return run.error.message.slice(0, 50);
});

console.log("\n=== " + results.filter((r) => r.ok).length + "/" + results.length + " نجح ===");
process.exit(results.every((r) => r.ok) ? 0 : 1);
