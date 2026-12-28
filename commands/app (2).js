/* صفحة الأوامر: السجل والموافقة على السيرفر، والتنفيذ بمحرّك الأوركستراتور الموجود.
   مفيش أي مفتاح هنا: النداء بجلسة صاحب المنصة بس. */
(function () {
  "use strict";
  var FORMS = "https://core.yy01035336255.workers.dev/forms";
  var TABLE = "cmd_items";
  var KEY_NAME = "أوامر الموديلات · ";
  var LOCK_MS = 90000;
  var RUNNER = "r-" + Math.random().toString(36).slice(2, 10);
  var ORCH_KEY = "agent.orch.v1";
  var LABEL = { pending: "مستني موافقة", approved: "شغال", running: "شغال", review: "مستني مراجعتك", done: "خلص", failed: "فشل", rejected: "اترفض" };
  var TASK = { pending: "في الدور", waiting: "مستني موديل خارجي", running: "شغال", reviewing: "وكيل بيراجعه", retrying: "بيعيد", replacing: "وكيل بديل", done: "خلصت", failed: "فشلت" };
  var commands = [], keys = [], working = false, current = null, timer = null, open = {}, lastDraw = "";

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function say(text) { $("msg").textContent = text || ""; $("msg").style.display = text ? "block" : "none"; }

  function token() {
    try { var a = JSON.parse(localStorage.getItem("core.auth.session") || "null"); if (a && a.token) return a.token; } catch (e) {}
    try { var s = JSON.parse(localStorage.getItem("core.sb.session") || "null"); if (s && s.access_token) return s.access_token; } catch (e) {}
    return "";
  }

  /* ---------- التخزين: مجموعة cmd_items بجلسة صاحب المنصة (قواعد Firestore بتمنع أي حد تاني) ---------- */
  function fail(message, code) { var e = new Error(message); e.code = code; return e; }
  function me() { try { return JSON.parse(localStorage.getItem("core.auth.session") || "{}").email || "صاحب المنصة"; } catch (e) { return "صاحب المنصة"; } }
  function now() { return new Date().toISOString(); }
  function newId(prefix) { var a = crypto.getRandomValues(new Uint8Array(12)); return prefix + Array.from(a, function (x) { return (x % 36).toString(36); }).join(""); }
  function note(c, who, text) { c.events = (c.events || []).concat([{ at: now(), who: who, text: String(text).slice(0, 400) }]).slice(-80); }

  function unpack(row) {
    var c = {};
    try { c = JSON.parse(row.doc || "{}"); } catch (e) {}
    c.id = row.id; c.deleted = row.deleted === true;
    return c;
  }
  async function readRows(query) {
    if (!window.YC || !YC.rest) throw fail("طبقة البيانات مش متحمّلة، حدّث الصفحة.");
    return (await YC.rest("/rest/v1/" + TABLE + "?" + query) || []).map(unpack);
  }
  async function readOne(id) { return (await readRows("select=*&id=eq." + encodeURIComponent(id)))[0]; }
  async function put(c) {
    c.updated_at = now();
    var copy = Object.assign({}, c); delete copy.submissions;
    await YC.rest("/rest/v1/" + TABLE, { method: "POST", body: [{ id: c.id, created_at: c.created_at || now(), deleted: c.deleted === true, doc: c.deleted ? "{}" : JSON.stringify(copy) }] });
  }
  function blank(id, text, source, author, at) {
    var c = { id: id, text: String(text).slice(0, 8000), source: source, author: author, status: "pending", tasks: [], final: "", goal: "", events: [], runner: "", heartbeat: 0, created_at: at, approved_at: "", approved_by: "" };
    note(c, author, source === "model" ? "بعت الأمر (موديل خارجي)" : "كتب الأمر");
    return c;
  }

  /* ---------- مفاتيح الموديلات: كل مفتاح هو فورم سري في مسار /forms ---------- */
  /* المالك بيقرا ويكتب user_forms مباشرة بجلسته. الموديل الخارجي بيبعت للـWorker على /forms من غير حساب. */
  async function table(path, opts) { return (await YC.rest("/rest/v1/" + path, opts)) || []; }
  function revokeKey(id) { return table("user_forms?id=eq." + encodeURIComponent(id), { method: "PATCH", body: { is_open: false } }); }

  /* اللي الموديلات بعتته: أمر جديد (مستني موافقة) أو ناتج مهمة */
  async function external(rows) {
    var mine = (await table("user_forms?select=*")).filter(function (f) { return String(f.name).indexOf(KEY_NAME) === 0 && f.is_open === true; });
    var all = [];
    for (var k = 0; k < mine.length; k += 1) all.push(await table("form_submissions?select=*&form_id=eq." + encodeURIComponent(mine[k].id)));
    keys = mine.map(function (f, n) { return { id: f.id, label: String(f.name).slice(KEY_NAME.length), prefix: String(f.slug).slice(0, 6), count: all[n].length }; });
    var results = [];
    var known = {}; rows.forEach(function (c) { known[c.id] = true; });
    for (var i = 0; i < mine.length; i += 1) {
      var label = keys[i].label;
      var subs = all[i];
      for (var j = 0; j < subs.length; j += 1) {
        var d = subs[j].data || {};
        var text = [d.text, d.more, d.more2, d.more3].filter(Boolean).join("");
        if (!text) continue;
        if (d.command_id && d.task_id) { results.push({ command_id: d.command_id, task_id: d.task_id, output: text, by: label, at: subs[j].created_at }); continue; }
        var id = "c_" + subs[j].id;
        if (known[id]) continue;
        var c = blank(id, text, "model", label, subs[j].created_at || now());
        await put(c); rows.push(c); known[id] = true;
      }
    }
    return results;
  }

  async function load() {
    var rows = await readRows("select=*");
    var results = [], extError = "";
    try { results = await external(rows); } catch (e) { extError = "مقدرتش أقرا أوامر الموديلات الخارجية: " + e.message; }
    commands = rows.filter(function (c) { return !c.deleted; })
      .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); })
      .map(function (x) {
        x.submissions = results.filter(function (r) { return r.command_id === x.id; }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
        return current && x.id === current.id ? Object.assign(current, x) : x;
      });
    say(extError); draw(); drawKeys();
  }

  /* كل تغيير من المالك: بنقرا النسخة اللي على السيرفر الأول وبعدين نكتب */
  var OWNER_OPS = {
    approve: function (c) { if (c.status !== "pending") return false; c.status = "approved"; c.approved_at = now(); c.approved_by = me(); note(c, me(), "وافق على التنفيذ"); },
    reject: function (c) { if (c.status !== "pending") return false; c.status = "rejected"; note(c, me(), "رفض الأمر"); },
    accept: function (c) { if (c.status !== "review") return false; c.status = "done"; note(c, me(), "المراجعة النهائية: اعتمد النتيجة"); },
    redo: function (c) { if (!c.approved_at || (c.status !== "review" && c.status !== "failed")) return false; c.status = "approved"; c.tasks = []; c.final = ""; c.final_review = null; c.runner = ""; note(c, me(), "طلب إعادة التنفيذ"); },
    delete: function (c) { c.deleted = true; },
    executor: function (c, o) {
      var t = (c.tasks || []).filter(function (x) { return x.id === o.task_id; })[0];
      if (!t || c.status !== "running" || t.status === "done") return false;
      t.executor = o.executor; t.status = o.executor === "external" ? "waiting" : "pending";
      note(c, me(), "حوّل «" + t.title + "» على " + (o.executor === "external" ? "موديل خارجي" : "المنصة"));
    }
  };

  async function act(action, body) {
    try {
      if (action === "key-revoke") await revokeKey(body.id);
      else {
        var c = await readOne(body.id);
        if (!c || c.deleted || OWNER_OPS[action](c, body) === false) throw fail("حالة الأمر اتغيّرت، حدّث الصفحة.");
        await put(c);
      }
      await load(); tick();
    } catch (e) { say("ماتمّش: " + e.message); }
  }

  function button(text, cls, fn) {
    var b = el("button", cls, text); b.type = "button";
    b.addEventListener("click", function () { b.disabled = true; Promise.resolve(fn()).finally(function () { b.disabled = false; }); });
    return b;
  }
  function fmt(at) { var d = new Date(at); return isNaN(d) ? "" : d.toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function fold(id, title, node) {
    var d = el("details"); d.open = !!open[id];
    d.addEventListener("toggle", function () { open[id] = d.open; });
    d.appendChild(el("summary", "", title)); d.appendChild(node); return d;
  }

  function taskNode(c, t) {
    var box = el("div", "task");
    var head = el("div", "head");
    head.appendChild(el("span", "", t.title));
    head.appendChild(el("span", "chip " + (t.status === "done" ? "done" : t.status === "failed" ? "failed" : "running"), TASK[t.status] || t.status));
    box.appendChild(head);
    var who = t.executor === "external" ? "المنفّذ: موديل خارجي" : "المنفّذ: المنصة";
    if (t.by) who += " · " + t.by;
    if (t.review) who += t.review.source === "unverified" ? " · من غير مراجعة آلية" : (t.review.ok ? " · وكيل المراجعة وافق" : " · المراجعة رفضت");
    box.appendChild(el("div", "muted", who));
    if (t.reason || (t.feedback && t.status !== "done")) box.appendChild(el("div", "muted", t.reason || ("ملاحظات المراجعة: " + t.feedback)));
    if (t.output) box.appendChild(fold(c.id + t.id, "الناتج", el("pre", "", t.output)));
    if (t.artifact) {
      var f = document.createElement("iframe");
      f.setAttribute("sandbox", "allow-scripts"); f.srcdoc = t.artifact;
      box.appendChild(fold(c.id + t.id + "a", "معاينة الملف", f));
    }
    if (c.status === "running" && t.status !== "done") {
      var row = el("div", "row");
      var other = t.executor === "external" ? "platform" : "external";
      if (other === "platform" || keys.length) row.appendChild(button(other === "platform" ? "خليها على المنصة" : "حوّلها لموديل خارجي", "", function () { return act("executor", { id: c.id, task_id: t.id, executor: other }); }));
      if (t.executor === "external") row.appendChild(button("انسخ المهمة للموديل", "", function () {
        var prev = (c.tasks || []).filter(function (d) { return (t.needs || []).indexOf(d.id) !== -1 && d.output; }).map(function (d) { return d.title + ":\n" + d.output; }).join("\n\n");
        return navigator.clipboard.writeText(["command_id: " + c.id, "task_id: " + t.id, "الأمر: " + c.text, "المهمة: " + t.title, t.brief, "معايير القبول: " + (t.accept || []).join(" / "), prev, t.feedback ? "ملاحظات المراجعة: " + t.feedback : ""].filter(Boolean).join("\n"));
      }));
      box.appendChild(row);
    }
    return box;
  }

  function draw() {
    var sig = JSON.stringify([commands, keys.length]);
    if (sig === lastDraw) return;
    lastDraw = sig;
    var list = $("list"); list.textContent = "";
    if (!commands.length) { list.appendChild(el("p", "muted", "مفيش أوامر لسه.")); return; }
    commands.forEach(function (c) {
      var card = el("div", "card"); card.dataset.id = c.id;
      var head = el("div", "head");
      head.appendChild(el("div", "text", c.text));
      head.appendChild(el("span", "chip " + c.status, LABEL[c.status] || c.status));
      card.appendChild(head);
      card.appendChild(el("div", "muted", (c.source === "model" ? "من موديل خارجي: " : "كتبه: ") + c.author + " · " + fmt(c.created_at) + (c.approved_by ? " · وافق: " + c.approved_by : "")));
      (c.tasks || []).forEach(function (t) { card.appendChild(taskNode(c, t)); });
      if (c.final) {
        card.appendChild(el("h2", "", "النتيجة"));
        card.appendChild(el("pre", "", c.final));
        var fr = c.final_review;
        if (fr) card.appendChild(el("div", "muted", fr.source === "unverified" ? "المراجعة الأخيرة الآلية ماحصلتش: " + (fr.note || "") : fr.ok ? "وكيل المراجعة الأخيرة وافق. القرار النهائي ليك." : "ملاحظات وكيل المراجعة الأخيرة: " + (fr.issues || []).join(" · ")));
      }
      var row = el("div", "row");
      if (c.status === "pending") {
        row.appendChild(button("وافق ونفّذ", "ok", function () { return act("approve", { id: c.id }); }));
        row.appendChild(button("ارفض", "", function () { return act("reject", { id: c.id }); }));
      }
      if (c.status === "review") row.appendChild(button("اعتمد النتيجة", "ok", function () { return act("accept", { id: c.id }); }));
      if (c.status === "review" || c.status === "failed") row.appendChild(button("أعد التنفيذ", "", function () { return act("redo", { id: c.id }); }));
      row.appendChild(button("امسح", "", function () { if (confirm("تمسح الأمر ده وسجله؟")) return act("delete", { id: c.id }); }));
      card.appendChild(row);
      var log = el("pre", "", (c.events || []).map(function (e) { return fmt(e.at) + " — " + e.who + ": " + e.text; }).join("\n"));
      card.appendChild(fold(c.id + "log", "السجل", log));
      list.appendChild(card);
    });
  }

  function drawKeys() {
    var box = $("klist"); box.textContent = "";
    keys.forEach(function (k) {
      var row = el("div", "row");
      row.appendChild(el("span", "", k.label + " · " + k.prefix + "…"));
      row.appendChild(el("span", "muted", k.count ? "بعت " + k.count : "لسه ما اتستخدمش"));
      row.appendChild(button("الغيه", "", function () { if (confirm("تلغي مفتاح " + k.label + "؟")) return act("key-revoke", { id: k.id }); }));
      box.appendChild(row);
    });
  }

  function instructions(key) {
    return [
      "أنت متوصل بمنصة مستر يوسف. تقدر تقترح أوامر بس، ومفيش تنفيذ غير بعد موافقة صاحب المنصة.",
      "ابعت أمر: POST " + FORMS,
      "Content-Type: application/json",
      JSON.stringify({ action: "submit", slug: key, data: { text: "<الأمر، لحد 2000 حرف>" } }),
      'لو أطول: كمّل في "more" و"more2" و"more3".',
      "لو اتطلب منك مهمة برقم command_id و task_id، سلّم ناتجها بنفس الطلب وزوّدهم جوه data.",
      "",
      "من غير POST: افتح اللينك ده واملا الفورم: " + FORMS + "?slug=" + key
    ].join("\n");
  }

  /* ---------- التنفيذ ---------- */

  async function progress(c, patch) {
    var fresh = await readOne(c.id);
    if (!fresh || fresh.deleted || (fresh.status !== "approved" && fresh.status !== "running")) throw fail("الأمر اتغيّر", "wrong_status");
    if (!fresh.approved_at) throw fail("من غير موافقة", "wrong_status");
    if (fresh.runner && fresh.runner !== RUNNER && Date.now() - Number(fresh.heartbeat || 0) < LOCK_MS) throw fail("شغال في تاب تاني", "locked");
    patch = patch || {};
    fresh.runner = RUNNER; fresh.heartbeat = Date.now();
    fresh.status = patch.status || "running";
    fresh.tasks = c.tasks || [];
    ["goal", "final", "final_review"].forEach(function (k) { if (patch[k] !== undefined) fresh[k] = patch[k]; });
    (patch.events || []).forEach(function (e) { note(fresh, e.who, e.text); });
    if (fresh.status !== "running" || patch.release) { fresh.runner = ""; fresh.heartbeat = 0; }
    await put(fresh);
    ["status", "tasks", "events", "final", "final_review", "goal"].forEach(function (k) { c[k] = fresh[k]; });
    draw();
  }

  /* المحرّك بيحفظ آخر تشغيل لتاب /agent/، فبنرجّعه زي ما كان */
  async function engine(fn) {
    var saved = localStorage.getItem(ORCH_KEY);
    try { return await fn(Orchestrator._internals); }
    finally {
      Orchestrator._internals.setState(null);
      if (saved == null) localStorage.removeItem(ORCH_KEY); else localStorage.setItem(ORCH_KEY, saved);
    }
  }

  var ASSIGN = "أنت موزّع المهام. وكلاء المنصة يقدروا: يكتبوا ويحللوا ويحسبوا ويبحثوا ويقروا صفحات ويبنوا ملفات ويب. الموديل الخارجي ياخد بس المهام اللي أسهل عليه منهم (مثلًا تعديل كود في المستودع، صور، أو حاجة برّه القدرات دي). " +
    'ردّك JSON بس: {"external":["t2"]}';

  /* من غير موديل شغال مانحرقش الأمر: يا يروح لموديل خارجي، يا يفضل متوافق عليه ومستني */
  async function modelReady() {
    return engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      return E.callModel("رد بكلمة: تم", "", {});
    });
  }

  async function makeTasks(c) {
    var probe = await modelReady();
    if (!probe.ok) {
      if (!keys.length) throw fail("مفيش موديل للمنصة دلوقتي (" + probe.reason + "). ضيف توكن Gemini من صفحة التوكنات، أو ولّد مفتاح لموديل خارجي. الأمر متوافق عليه ومستني.");
      c.tasks = [{ id: "t1", title: "تنفيذ الأمر", brief: c.text, accept: ["الناتج بينفّذ الأمر كامل"], needs: [], tools: ["model"], executor: "external", status: "waiting" }];
      await progress(c, { goal: c.text, events: [{ who: "الأوركستراتور", text: "موديل المنصة مش متاح، فالأمر راح كله لموديل خارجي" }] });
      return;
    }
    await progress(c, { events: [{ who: "الأوركستراتور", text: "بدأ يقسّم الأمر لمهام" }] });
    await engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      var plan = await E.makePlan(c.text);
      var external = [];
      if (keys.length && plan.source !== "fallback") {
        var ask = await E.callModel(plan.tasks.map(function (t) { return t.id + ": " + t.title + " — " + t.brief; }).join("\n"), ASSIGN, {});
        var parsed = ask.ok ? E.jsonFrom(ask.text) : null;
        if (parsed && Array.isArray(parsed.external)) external = parsed.external.map(String);
      }
      c.tasks = plan.tasks.map(function (t) {
        var ext = external.indexOf(t.id) !== -1;
        return { id: t.id, title: t.title, brief: t.brief, accept: t.accept, needs: t.needs, tools: t.tools, executor: ext ? "external" : "platform", status: ext ? "waiting" : "pending" };
      });
      await progress(c, { goal: plan.goal, events: [{ who: "الأوركستراتور", text: "قسّمه " + c.tasks.length + " مهمة، منها " + external.length + " لموديل خارجي" }] });
    });
  }

  function byId(c, id) { return c.tasks.filter(function (t) { return t.id === id; })[0]; }
  function depsReady(c, t) { return (t.needs || []).every(function (id) { var d = byId(c, id); return !d || d.status === "done" || d.status === "failed"; }); }

  async function runPlatform(c, id) {
    var t = byId(c, id);
    await engine(async function (E) {
      var copy = JSON.parse(JSON.stringify(t));
      E.setState({ calls: 0, log: [], plan: { tasks: [copy] } });
      var ctx = { results: {} };
      (t.needs || []).forEach(function (n) { var d = byId(c, n); if (d && d.status === "done") ctx.results[n] = { ok: true, output: d.output }; });
      t.status = "running"; await progress(c);
      var beat = setInterval(function () { progress(c).catch(function () {}); }, 30000);
      var out;
      try { out = await E.runTask(copy, ctx); } finally { clearInterval(beat); }
      t = byId(c, id);
      var r = out.result || {};
      t.status = out.ok ? "done" : "failed";
      t.output = copy.output || r.output || "";
      t.artifact = String(r.artifact || "").slice(0, 60000);
      t.review = out.review || null;
      t.reason = out.ok ? "" : (copy.reason || r.reason || "");
      t.by = copy.agent || "وكيل 1";
      await progress(c, { events: [{ who: "المنصة · " + t.by, text: (out.ok ? "نفّذ «" : "فشل في «") + t.title + "»" + (out.ok && out.review && out.review.source !== "unverified" ? " ووكيل المراجعة وافق" : "") }] });
    });
  }

  async function reviewExternal(c, id, sub) {
    var t = byId(c, id);
    await engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      var review = await E.reviewTask(t, { output: sub.output });
      t.submission_at = sub.at; t.review = review; t.by = sub.by;
      if (review.ok) { t.status = "done"; t.output = sub.output; t.feedback = ""; }
      else t.feedback = (review.issues || []).join(" · ") + (review.fix ? " · المطلوب: " + review.fix : "");
      await progress(c, { events: [{ who: sub.by, text: "سلّم «" + t.title + "»" }, { who: "وكيل المراجعة", text: review.ok ? (review.source === "unverified" ? "المراجعة الآلية ماحصلتش، مستني مراجعتك" : "وافق على «" + t.title + "»") : "رجّع «" + t.title + "»: " + t.feedback }] });
    });
  }

  async function finish(c) {
    var ok = c.tasks.filter(function (t) { return t.status === "done"; });
    if (!ok.length) {
      await progress(c, { status: "failed", events: [{ who: "الأوركستراتور", text: "فشل: " + (c.tasks.map(function (t) { return t.reason; }).filter(Boolean)[0] || "ولا مهمة خلصت") }] });
      return;
    }
    await engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      var out = await E.deliver(c.text, { goal: c.goal, final: "" }, c.tasks);
      var ask = await E.callModel("الأمر:\n" + c.text + "\n\nالتسليم:\n" + out.text + "\n\nقيّم التسليم قصاد الأمر. JSON بس.",
        'أنت المراجع الأخير، بتراجع شغل وكلاء تانيين. ردّك JSON بس: {"ok":true,"issues":["..."]}', {});
      var v = ask.ok ? E.jsonFrom(ask.text) : null;
      var review = v && typeof v.ok === "boolean" ? { ok: v.ok, issues: v.issues || [], source: "model" } : { ok: false, issues: [], source: "unverified", note: ask.reason || "رد المراجع مش مفهوم" };
      await progress(c, { status: "review", final: out.text, final_review: review, events: [{ who: "الأوركستراتور", text: "جمّع النتيجة، مستنية مراجعتك النهائية" }] });
    });
  }

  async function process(c) {
    current = c;
    if (!c.tasks || !c.tasks.length) await makeTasks(c);
    for (;;) {
      if (c.status !== "running") return;
      var next = c.tasks.filter(function (t) { return t.executor === "platform" && t.status !== "done" && t.status !== "failed" && depsReady(c, t); })[0];
      if (next) { await runPlatform(c, next.id); continue; }
      var got = null;
      c.tasks.some(function (t) {
        if (t.executor !== "external" || t.status !== "waiting") return false;
        var sub = (c.submissions || []).filter(function (s) { return s.task_id === t.id && s.at > (t.submission_at || ""); })[0];
        if (sub) got = { id: t.id, sub: sub };
        return !!sub;
      });
      if (got) { await reviewExternal(c, got.id, got.sub); continue; }
      if (c.tasks.every(function (t) { return t.status === "done" || t.status === "failed"; })) await finish(c);
      else await progress(c, { release: true });
      return;
    }
  }

  async function tick() {
    if (working) return;
    working = true; clearTimeout(timer);
    try {
      await load();
      $("live").textContent = "";
      var queue = commands.filter(function (c) { return c.status === "approved" || c.status === "running"; }).reverse();
      for (var i = 0; i < queue.length; i += 1) {
        $("live").textContent = "بينفّذ: " + queue[i].text.slice(0, 80);
        try { await process(queue[i]); }
        catch (e) { if (e.code !== "locked" && e.code !== "wrong_status" && e.code !== "not_found") say("التنفيذ وقف: " + e.message); }
      }
      current = null;
    } catch (e) { say(e.message); }
    working = false; current = null;
    var active = commands.some(function (c) { return c.status === "approved" || c.status === "running"; });
    timer = setTimeout(function () { if (!document.hidden) tick(); }, active ? 15000 : 60000);
  }

  $("send").addEventListener("click", async function () {
    var text = $("cmd").value.trim();
    if (!text) return say("اكتب الأمر الأول.");
    $("send").disabled = true;
    try { await put(blank(newId("c_"), text, "owner", me(), now())); $("cmd").value = ""; await load(); }
    catch (e) { say("ماتسجلش: " + e.message); }
    $("send").disabled = false;
  });
  $("kmake").addEventListener("click", async function () {
    try {
      var label = $("klabel").value.trim() || "موديل خارجي";
      var slug = newId("k").slice(0, 13) + newId("").slice(0, 12);
      var fields = [{ key: "text", label: "الأمر أو الناتج", type: "long", required: true }, { key: "more", label: "تكملة", type: "long" }, { key: "more2", label: "تكملة ٢", type: "long" }, { key: "more3", label: "تكملة ٣", type: "long" },
        { key: "command_id", label: "command_id (للنتايج بس)", type: "text", required: false }, { key: "task_id", label: "task_id (للنتايج بس)", type: "text", required: false }];
      var owner = "";
      try { owner = JSON.parse(localStorage.getItem("core.auth.session") || "{}").uid || ""; } catch (e) {}
      await table("user_forms", { method: "POST", body: [{ id: newId("f_"), user_id: owner, name: KEY_NAME + label, slug: slug, fields: fields, is_open: true, created_at: now() }] });
      $("ktext").textContent = instructions(slug); $("konce").hidden = false; $("klabel").value = "";
      await load();
    } catch (e) { say("ماتولّدش: " + e.message); }
  });
  $("kcopy").addEventListener("click", function () {
    navigator.clipboard.writeText($("ktext").textContent).then(function () { $("kcopy").textContent = "اتنسخ"; });
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });

  var ready = window.CoreShell ? CoreShell.mount({ name: "الأوامر", logo: "../shared/logo.svg", hub: "../hub/" }) : Promise.resolve();
  ready.then(tick);
})();
