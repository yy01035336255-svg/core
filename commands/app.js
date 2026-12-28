/* صفحة الأوامر: السجل والموافقة على السيرفر، والتنفيذ بمحرّك الأوركستراتور الموجود.
   مفيش أي مفتاح هنا: النداء بجلسة صاحب المنصة بس. */
(function () {
  "use strict";
  var FORMS = "https://core.yy01035336255.workers.dev/forms";
  var TABLE = "cmd_items";
  var KEY_NAME = "أوامر الموديلات · ";
  var LOCK_MS = 90000;
  var WORKER = "https://core.yy01035336255.workers.dev";
  var NAMES = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", openai: "OpenAI", anthropic: "Claude" };
  var PARALLEL = 3;
  var avail = null, roles = { planner: null, executors: [], reviewer: null };
  var down = {};      // موديل وقع → لحد امتى مانجربوش
  var moves = [];     // تنقلات لسه مااتسجلتش في سجل الأمر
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
        if (String(d.command_id).indexOf("x_") === 0) { await applyReport(rows, d.command_id, d.task_id, text, label, subs[j].created_at); continue; }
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
    var cfg = rows.filter(function (c) { return c.id === "cfg_roles"; })[0];
    if (cfg && cfg.roles) roles = cfg.roles;
    await loadProviders();
    ext = rows.filter(function (c) { return !c.deleted && c.id.indexOf("x_") === 0; }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
    commands = rows.filter(function (c) { return !c.deleted && c.id.indexOf("c_") === 0; })
      .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); })
      .map(function (x) {
        x.submissions = results.filter(function (r) { return r.command_id === x.id; }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
        return current && x.id === current.id ? Object.assign(current, x) : x;
      });
    say(extError); draw(); drawKeys(); drawRoles(); drawExt();
  }

  /* كل تغيير من المالك: بنقرا النسخة اللي على السيرفر الأول وبعدين نكتب */
  var OWNER_OPS = {
    approve: function (c) { if (c.status !== "pending") return false; c.status = "approved"; c.approved_at = now(); c.approved_by = me(); note(c, me(), "وافق على التنفيذ"); },
    reject: function (c) { if (c.status !== "pending") return false; c.status = "rejected"; note(c, me(), "رفض الأمر"); },
    accept: function (c) { if (c.status !== "review") return false; c.status = "done"; note(c, me(), "المراجعة النهائية: اعتمد النتيجة"); },
    redo: function (c) { if (!c.approved_at || (c.status !== "review" && c.status !== "failed")) return false; c.status = "approved"; c.tasks = []; c.final = ""; c.final_review = null; c.runner = ""; note(c, me(), "طلب إعادة التنفيذ"); },
    delete: function (c) { c.deleted = true; },
    outside: function (c) { if (c.status !== "approved") return false; c.external_only = true; note(c, me(), "اختار ينفّذه بموديل خارجي"); },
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

  /* ---------- الموديلات: المفاتيح على السيرفر بس. الصفحة بتعرف أسماء المزوّدين المتاحين لا أكتر ---------- */
  async function loadProviders() {
    try {
      var res = await fetch(WORKER + "/api/tokens/state", { headers: { Authorization: "Bearer " + token() }, cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var d = await res.json(), seen = {};
      (d.my_tokens || []).forEach(function (t) { if (t.status === "active" && NAMES[t.provider]) seen[t.provider] = 1; });
      (d.outgoing || []).forEach(function (g) { if (g.status === "approved" && NAMES[g.provider] && g.token_id !== "platform:gemini") seen[g.provider] = 1; });
      if (d.platform && d.platform.gemini) seen.gemini = 1;
      avail = Object.keys(seen);
    } catch (e) { avail = null; }
  }

  function alive() { return auto().concat(executorSlots()).some(function (s) { return !(down[s.provider + "/" + (s.model || "")] > Date.now()); }); }
  function slotName(s) { return (NAMES[s.provider] || s.provider) + (s.model ? " (" + s.model + ")" : ""); }
  function usable(list) {
    var seen = {};
    return list.filter(function (s) {
      if (!s || !avail || avail.indexOf(s.provider) === -1) return false;
      var k = s.provider + "/" + (s.model || "");
      if (seen[k]) return false;
      return (seen[k] = true);
    });
  }
  function auto() { return (avail || []).map(function (p) { return { provider: p, model: "" }; }); }
  function executorSlots() { var chosen = usable(roles.executors || []); return chosen.length ? chosen : auto(); }

  async function generate(slot, prompt, system) {
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 60000);
    try {
      var res = await fetch(WORKER + "/api/model/generate", { method: "POST", signal: stop.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token() },
        body: JSON.stringify({ provider: slot.provider, model: slot.model || "", prompt: String(prompt).slice(0, 29000), system: system || "", maxTokens: 4096 }) });
      var d = await res.json().catch(function () { return {}; });
      if (res.ok && String(d.text || "").trim()) return { ok: true, text: String(d.text).trim(), model: d.model || slot.model };
      if (res.status === 401) return { ok: false, auth: true, why: "محتاج تسجيل دخول" };
      if (d.error === "rate_limited") return { ok: false, wait: Math.min(Number(d.retry_after) || 20, 60), why: "حد المنصة للنداءات" };
      var code = Number(d.status || res.status);
      var why = d.error === "no_token" ? "مفيش مفتاح" : code === 401 || code === 403 ? "المفتاح غلط" : code === 429 ? "الحصة خلصت" : d.error === "model_error" ? String(d.message || "المزوّد رفض").slice(0, 100) : res.ok ? "رد فاضي" : "HTTP " + res.status;
      return { ok: false, why: why, rest: code === 429 ? 2 : res.ok ? 0 : 10 };
    } catch (e) { return { ok: false, why: "المزوّد اتأخر أو الشبكة قطعت", rest: 2 }; }
    finally { clearTimeout(timer); }
  }

  /* نداء بدور: المفضّل الأول، ولو وقع بننقل للي بعده ونسجّل ده */
  function asker(preferred, label, seen) {
    seen = seen || {};
    return async function (prompt, system) {
      var order = usable(preferred.concat(executorSlots(), auto()));
      var failed = [];
      for (var i = 0; i < order.length; i += 1) {
        var slot = order[i], k = slot.provider + "/" + (slot.model || "");
        if (down[k] > Date.now()) continue;
        var r = await generate(slot, prompt, system);
        if (r.wait) { await new Promise(function (ok) { setTimeout(ok, r.wait * 1000); }); r = await generate(slot, prompt, system); }
        if (r.ok) {
          seen.used = slotName({ provider: slot.provider, model: r.model });
          var from = failed[0] || (preferred[0] && (preferred[0].provider + "/" + (preferred[0].model || "")) !== k && down[preferred[0].provider + "/" + (preferred[0].model || "")] > Date.now() ? { slot: preferred[0], why: "وقع قبل كده" } : null);
          if (from) {
            var text = slotName(from.slot) + " فشل (" + from.why + ")، «" + label + "» اتنقلت لـ" + slotName(slot);
            if (seen.moved !== text) { seen.moved = text; moves.push({ who: "التوزيع", text: text }); }
          }
          return { ok: true, text: r.text, provider: slot.provider };
        }
        if (r.auth) return { ok: false, text: "", reason: r.why };
        down[k] = Date.now() + (r.rest || 0) * 60000;
        failed.push({ slot: slot, why: r.why });
      }
      seen.dead = true;
      return { ok: false, text: "", reason: "مفيش موديل شغال" + (failed.length ? " (" + failed.map(function (f) { return slotName(f.slot) + ": " + f.why; }).join("، ") + ")" : "") };
    };
  }
  function plannerAsk(label, seen) { return asker(usable([roles.planner]).concat(auto()).slice(0, 1), label, seen); }
  /* المراجع لازم يكون غير المنفّذ طول ما فيه موديل تاني */
  function reviewerAsk(label, seen, executor) {
    var list = usable([roles.reviewer].concat(auto().slice().reverse()));
    var other = list.filter(function (s) { return !executor || s.provider !== executor.provider || (s.model || "") !== (executor.model || ""); });
    return asker(other.length ? other : list, "مراجعة " + label, seen);
  }

  function options(select, value) {
    select.textContent = "";
    var first = el("option", "", "تلقائي"); first.value = ""; select.appendChild(first);
    (avail || []).concat(value && (avail || []).indexOf(value) === -1 ? [value] : []).forEach(function (p) {
      var o = el("option", "", NAMES[p] + ((avail || []).indexOf(p) === -1 ? " (مالوش مفتاح)" : "")); o.value = p; select.appendChild(o);
    });
    select.value = value || "";
  }
  function roleRow(title, slot, role) {
    var row = el("div", "row role"); row.dataset.role = role;
    row.appendChild(el("span", "rname", title));
    var s = el("select"); options(s, slot && slot.provider); row.appendChild(s);
    var m = el("input"); m.placeholder = "اسم الموديل (اختياري)"; m.value = (slot && slot.model) || ""; m.dir = "ltr"; row.appendChild(m);
    return row;
  }
  var rolesDirty = false, rolesSig = "";
  function drawRoles() {
    var box = $("roles"), none = avail && !avail.length;
    $("nokey").hidden = !none;
    $("rolesbox").hidden = !avail || none;
    var sig = JSON.stringify([avail, roles]);
    if (rolesDirty || sig === rolesSig || !avail) return;
    rolesSig = sig; box.textContent = "";
    $("have").textContent = "المتاح دلوقتي: " + avail.map(function (p) { return NAMES[p]; }).join("، ");
    box.appendChild(roleRow("التخطيط", roles.planner, "planner"));
    var ex = (roles.executors || []).slice(); while (ex.length < Math.max(3, avail.length)) ex.push(null);
    ex.forEach(function (s, i) { box.appendChild(roleRow("تنفيذ " + (i + 1), s, "executor")); });
    box.appendChild(roleRow("المراجعة", roles.reviewer, "reviewer"));
  }
  async function saveRoles() {
    var next = { planner: null, executors: [], reviewer: null };
    Array.prototype.forEach.call($("roles").querySelectorAll(".role"), function (row) {
      var p = row.querySelector("select").value, m = row.querySelector("input").value.trim();
      if (!p) return;
      var slot = { provider: p, model: m };
      if (row.dataset.role === "executor") next.executors.push(slot); else next[row.dataset.role] = slot;
    });
    await put({ id: "cfg_roles", roles: next, created_at: now() });
    roles = next; rolesDirty = false; rolesSig = ""; down = {};
    $("saved").textContent = "اتحفظ"; drawRoles();
  }

  /* ---------- أوامر لموديل خارجي: نص جاهز للنسخ + قفل على الملفات + تقرير راجع ---------- */
  var ext = [], drafts = {}, extSig = "";
  var XLABEL = { ready: "جاهز للنسخ", sent: "اتبعت", working: "شغال", reported: "رجع بتقرير", done: "خلص", cancelled: "اتلغى" };
  var XCHIP = { ready: "pending", sent: "running", working: "running", reported: "review", done: "done", cancelled: "failed" };
  function isOpen(x) { return !x.deleted && x.status !== "done" && x.status !== "cancelled"; }
  function cleanPaths(text) {
    var seen = {};
    return String(text || "").split(/[\n,،]+/).map(function (p) { return p.trim().replace(/[`"']/g, "").replace(/^https?:\/\/github\.com\/[^/]+\/[^/]+\/(blob|tree)\/[^/]+\//, "").replace(/^(\.?\/)+/, "").replace(/\/{2,}/g, "/"); })
      .filter(function (p) { var k = p.toLowerCase(); if (!p || seen[k]) return false; return (seen[k] = true); });
  }
  /* مجلد (آخره /) أو * بيغطي كل اللي جواه */
  function overlaps(a, b) {
    a = a.toLowerCase().replace(/\*+$/, ""); b = b.toLowerCase().replace(/\*+$/, "");
    if (a === "" || b === "" || a === b) return true;
    return b.indexOf(a.replace(/\/$/, "") + "/") === 0 || a.indexOf(b.replace(/\/$/, "") + "/") === 0;
  }
  function clashes(files, list, self) {
    var out = [];
    list.forEach(function (x) {
      if (x.id === self || !isOpen(x)) return;
      var hit = files.filter(function (f) { return (x.files || []).some(function (g) { return overlaps(f, g); }); });
      if (hit.length) out.push({ x: x, files: hit });
    });
    return out;
  }
  function commandText(x, list) {
    var others = [];
    list.forEach(function (y) { if (y.id !== x.id && isOpen(y)) others = others.concat(y.files || []); });
    return [
      "أنت (" + x.model + ") بتشتغل على مستودع GitHub: yy01035336255-svg/core، فرع main. معاك وكلاء تانيين على نفس المشروع.",
      "رقم الأمر: " + x.id,
      "",
      "المطلوب:",
      x.desc,
      "",
      "ملفات مسؤوليتك (عدّل دول بس):",
      x.files.map(function (f) { return "- " + f; }).join("\n"),
      others.length ? "\nملفات محجوزة لأوامر تانية، ممنوع تلمسها:\n" + others.map(function (f) { return "- " + f; }).join("\n") : "",
      "",
      "قواعد:",
      "- اقرا آخر نسخة من كل ملف قبل ما تعدّله، وماتستبدلوش بنسخة قديمة.",
      "- لو محتاج ملف برّه القايمة، وقف وقول في التقرير، ماتعدّلوش.",
      "- ماتمسحش شغل موجود، وماتحطش أي مفتاح أو سر في الكود.",
      "- جرّب اللي عملته قبل ما تقول نجح.",
      "",
      "لما تخلص رد بالشكل ده بالظبط:",
      "النتيجة: نجح أو فشل",
      "اللي اتعمل: ...",
      "الملفات اللي اتغيّرت: مسار، مسار",
      "",
      "(لو معاك طريقة الإرسال المباشر: command_id=" + x.id + " و task_id=result)"
    ].join("\n");
  }
  function parseReport(text) {
    var verdict = /النتيجة\s*[:：]\s*(.*)/.exec(text), files = /الملفات[^:：\n]*[:：]\s*([\s\S]*)/.exec(text);
    var v = verdict ? verdict[1] : "";
    return { ok: /فشل|مانجحش|ما نجحش/.test(v) ? false : /نجح/.test(v) ? true : null,
      files: files ? cleanPaths(files[1].split(/\n\s*\n/)[0].replace(/^\s*[-•*]\s*/gm, "")) : [] };
  }
  function setReport(x, text, ok, who) {
    var p = parseReport(text);
    x.report = { text: String(text).slice(0, 8000), ok: ok === null ? p.ok : ok, files: p.files, at: now(), by: who };
    x.status = "reported";
    note(x, who, "رجّع تقرير: " + (x.report.ok === true ? "نجح" : x.report.ok === false ? "فشل" : "من غير نتيجة واضحة"));
  }
  async function applyReport(rows, id, kind, text, who, at) {
    var x = rows.filter(function (r) { return r.id === id; })[0];
    if (!x || !isOpen(x) || String(at) <= String(x.external_at || "")) return;
    x.external_at = at;
    if (kind === "start") { x.status = "working"; note(x, who, "بدأ الشغل"); }
    else setReport(x, text, null, who);
    await put(x);
  }
  async function createExt() {
    var desc = $("xdesc").value.trim(), files = cleanPaths($("xfiles").value), model = $("xmodel").value.trim() || "ChatGPT";
    var warn = $("xwarn"); warn.hidden = true;
    var stop = function (m) { warn.textContent = m; warn.hidden = false; };
    if (!desc) return stop("اكتب وصف المطلوب.");
    if (!files.length) return stop("اكتب ملفات المسؤولية، من غيرها مفيش حماية من التعارض.");
    var fresh = (await readRows("select=*")).filter(function (r) { return !r.deleted && r.id.indexOf("x_") === 0; });
    var bad = clashes(files, fresh, "");
    if (bad.length) return stop("ماتعملش: تعارض على نفس الملف. " + bad.map(function (b) { return b.files.join("، ") + " محجوز لأمر «" + b.x.desc.slice(0, 50) + "» (" + XLABEL[b.x.status] + ")"; }).join(" · ") + ". اقفل الأمر ده الأول أو غيّر الملفات.");
    var x = { id: newId("x_"), desc: desc.slice(0, 4000), files: files, model: model.slice(0, 40), status: "ready", created_at: now(), events: [] };
    note(x, me(), "جهّز الأمر");
    await put(x);
    /* لو اتنين اتعملوا في نفس اللحظة، الأقدم هو اللي يفضل */
    var after = (await readRows("select=*")).filter(function (r) { return !r.deleted && r.id.indexOf("x_") === 0 && (r.created_at < x.created_at || (r.created_at === x.created_at && r.id < x.id)); });
    var late = clashes(files, after, x.id);
    if (late.length) { x.deleted = true; await put(x); await load(); return stop("ماتعملش: أمر تاني اتحجز على " + late[0].files.join("، ") + " في نفس اللحظة."); }
    $("xdesc").value = ""; $("xfiles").value = "";
    await load();
  }
  async function actExt(id, change) {
    try {
      var x = await readOne(id);
      if (!x || x.deleted || change(x) === false) throw fail("حالة الأمر اتغيّرت، حدّث الصفحة.");
      await put(x); await load();
    } catch (e) { say("ماتمّش: " + e.message); }
  }
  function drawExt() {
    var sig = JSON.stringify(ext);
    if (sig === extSig) return;
    extSig = sig;
    var list = $("xlist"); list.textContent = "";
    if (!ext.length) { list.appendChild(el("p", "muted", "مفيش أوامر لموديل خارجي لسه.")); return; }
    ext.forEach(function (x) {
      var card = el("div", "card xcard");
      var head = el("div", "head");
      head.appendChild(el("div", "text", x.desc));
      head.appendChild(el("span", "chip " + XCHIP[x.status], XLABEL[x.status] || x.status));
      card.appendChild(head);
      card.appendChild(el("div", "muted", x.model + " · " + fmt(x.created_at)));
      var files = el("div", "files", "ملفات المسؤولية: " + x.files.join("  |  ")); files.dir = "auto"; card.appendChild(files);
      var clash = isOpen(x) ? clashes(x.files, ext, x.id) : [];
      if (clash.length) card.appendChild(el("div", "warn", "تعارض: نفس الملف في أمر تاني مفتوح (" + clash.map(function (b) { return b.files.join("، "); }).join(" · ") + "). اقفل واحد منهم."));
      if (x.report) {
        var r = x.report;
        card.appendChild(el("div", r.ok === false ? "warn" : "muted", "تقرير " + r.by + ": " + (r.ok === true ? "نجح" : r.ok === false ? "فشل" : "من غير نتيجة واضحة") + (r.files.length ? " · اتغيّر: " + r.files.join("، ") : " · ماذكرش ملفات")));
        var outside = r.files.filter(function (f) { return !x.files.some(function (g) { return overlaps(f, g); }); });
        if (outside.length) card.appendChild(el("div", "warn", "عدّل ملفات برّه مسؤوليته: " + outside.join("، ")));
        card.appendChild(fold(x.id + "r", "نص التقرير", el("pre", "", r.text)));
      }
      var text = commandText(x, ext);
      card.appendChild(fold(x.id + "t", "نص الأمر", el("pre", "", text)));
      var row = el("div", "row");
      if (isOpen(x)) {
        row.appendChild(button("انسخ الأمر", "ok", async function () {
          var copied = true;
          try { await navigator.clipboard.writeText(text); } catch (e) { copied = false; open[x.id + "t"] = true; extSig = ""; drawExt(); say("المتصفح منع النسخ. النص مفتوح تحت، انسخه بإيدك."); }
          if (copied && x.status === "ready") return actExt(x.id, function (y) { if (y.status !== "ready") return false; y.status = "sent"; note(y, me(), "نسخ الأمر وبعته"); });
        }));
        if (x.status === "ready" || x.status === "sent") row.appendChild(button("بدأ يشتغل", "", function () { return actExt(x.id, function (y) { if (!isOpen(y)) return false; y.status = "working"; note(y, me(), "علّم إنه شغال"); }); }));
        card.appendChild(row);
        var reply = el("textarea"); reply.placeholder = "الزق رد الموديل هنا"; reply.value = drafts[x.id] || "";
        reply.addEventListener("input", function () { drafts[x.id] = reply.value; });
        card.appendChild(reply);
        var send = el("div", "row"), verdict = el("select");
        [["", "النتيجة من الرد"], ["1", "نجح"], ["0", "فشل"]].forEach(function (o) { var n = el("option", "", o[1]); n.value = o[0]; verdict.appendChild(n); });
        send.appendChild(verdict);
        send.appendChild(button("سجّل التقرير", "", function () {
          var body = reply.value.trim();
          if (!body) return say("الزق الرد الأول.");
          drafts[x.id] = "";
          return actExt(x.id, function (y) { if (!isOpen(y)) return false; setReport(y, body, verdict.value === "" ? null : verdict.value === "1", y.model); });
        }));
        card.appendChild(send);
        var close = el("div", "row");
        if (x.status === "reported") close.appendChild(button("اعتمد وافتح الملفات", "primary", function () { return actExt(x.id, function (y) { if (y.status !== "reported") return false; y.status = "done"; note(y, me(), "اعتمد وفتح الملفات"); }); }));
        close.appendChild(button("الغي الأمر", "", function () { if (confirm("تلغي الأمر وتفتح ملفاته؟")) return actExt(x.id, function (y) { y.status = "cancelled"; note(y, me(), "لغى الأمر"); }); }));
        card.appendChild(close);
      } else {
        row.appendChild(button("امسح", "", function () { if (confirm("تمسح الأمر؟")) return actExt(x.id, function (y) { y.deleted = true; }); }));
        card.appendChild(row);
      }
      card.appendChild(fold(x.id + "log", "السجل", el("pre", "", (x.events || []).map(function (e) { return fmt(e.at) + " — " + e.who + ": " + e.text; }).join("\n"))));
      list.appendChild(card);
    });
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
    if (t.model && t.executor !== "external") who += " · " + t.model;
    if (t.review) who += t.review.source === "none" || t.review.source === "unverified" ? " · من غير مراجعة آلية، راجعها بنفسك" : (t.review.ok ? " · وافق المراجع" : " · المراجع رفض") + (t.review.by ? " " + t.review.by : "");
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
    var sig = JSON.stringify([commands, keys.length, avail]);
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
      if (avail && !avail.length && (c.status === "approved" || (c.status === "running" && (c.tasks || []).some(function (t) { return t.executor === "platform" && t.status !== "done" && t.status !== "failed"; })))) {
        card.appendChild(el("div", "warn", "محتاج مفتاح موديل. الأمر متوافق عليه ومستني."));
        var go = el("a", "btnlink", "افتح صفحة التوكنات"); go.href = "../tokens/"; row.appendChild(go);
        if (keys.length && !(c.tasks || []).length && !c.external_only) row.appendChild(button("نفّذها بموديل خارجي", "", function () { return act("outside", { id: c.id }); }));
      }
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

  var chain = Promise.resolve();
  function progress(c, patch) {
    var next = chain.then(function () { return writeProgress(c, patch); });
    chain = next.catch(function () {});
    return next;
  }
  async function writeProgress(c, patch) {
    var fresh = await readOne(c.id);
    if (!fresh || fresh.deleted || (fresh.status !== "approved" && fresh.status !== "running")) throw fail("الأمر اتغيّر", "wrong_status");
    if (!fresh.approved_at) throw fail("من غير موافقة", "wrong_status");
    if (fresh.runner && fresh.runner !== RUNNER && Date.now() - Number(fresh.heartbeat || 0) < LOCK_MS) throw fail("شغال في تاب تاني", "locked");
    patch = patch || {};
    fresh.runner = RUNNER; fresh.heartbeat = Date.now();
    fresh.status = patch.status || "running";
    fresh.tasks = c.tasks || [];
    ["goal", "final", "final_review"].forEach(function (k) { if (patch[k] !== undefined) fresh[k] = patch[k]; });
    moves.splice(0).concat(patch.events || []).forEach(function (e) { note(fresh, e.who, e.text); });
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

  function byId(c, id) { return c.tasks.filter(function (t) { return t.id === id; })[0]; }
  function depsReady(c, t) { return (t.needs || []).every(function (id) { var d = byId(c, id); return !d || d.status === "done" || d.status === "failed"; }); }

  async function makeTasks(c) {
    if (!avail.length) {
      if (!c.external_only) return;
      c.tasks = [{ id: "t1", title: "تنفيذ الأمر", brief: c.text, accept: ["الناتج بينفّذ الأمر كامل"], needs: [], tools: ["model"], executor: "external", status: "waiting" }];
      await progress(c, { goal: c.text, events: [{ who: "الأوركستراتور", text: "مهمة واحدة لموديل خارجي (مفيش موديل للمنصة)" }] });
      return;
    }
    if (!alive()) throw fail("كل الموديلات واقعة دلوقتي، الأمر مستني وهنجرب تاني.", "no_model");
    await progress(c, { events: (c.events || []).some(function (e) { return e.text === "بدأ يقسّم الأمر لمهام"; }) ? [] : [{ who: "الأوركستراتور", text: "بدأ يقسّم الأمر لمهام" }] });
    await engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      var seen = {};
      var ask = plannerAsk("التخطيط", seen);
      var plan = await E.makePlan(c.text, ask);
      if (seen.dead) throw fail("التخطيط وقف: " + (plan.note || "مفيش موديل شغال"), "no_model");
      var external = [];
      if (keys.length && plan.source !== "fallback") {
        var answer = await ask(plan.tasks.map(function (t) { return t.id + ": " + t.title + " — " + t.brief; }).join("\n"), ASSIGN);
        var parsed = answer.ok ? E.jsonFrom(answer.text) : null;
        if (parsed && Array.isArray(parsed.external)) external = parsed.external.map(String);
      }
      c.tasks = plan.tasks.map(function (t) {
        var ext = external.indexOf(t.id) !== -1;
        return { id: t.id, title: t.title, brief: t.brief, accept: t.accept, needs: t.needs, tools: t.tools, executor: ext ? "external" : "platform", status: ext ? "waiting" : "pending" };
      });
      await progress(c, { goal: plan.goal, events: [{ who: "المخطِّط · " + seen.used, text: "قسّمه " + c.tasks.length + " مهمة، منها " + external.length + " لموديل خارجي" }] });
    });
  }

  /* المهام الجاهزة بتشتغل مع بعض، كل واحدة على موديل مختلف بالدور */
  async function runBatch(c, ids) {
    var slots = executorSlots(), dead = null;
    await engine(async function (E) {
      var jobs = ids.map(function (id) {
        var t = byId(c, id), index = c.tasks.indexOf(t);
        var slot = slots[index % slots.length];
        var copy = JSON.parse(JSON.stringify(t)), seen = {}, checked = {};
        var ctx = { results: {}, ask: asker([slot], copy.title, seen), reviewAsk: reviewerAsk(copy.title, checked, slot) };
        (t.needs || []).forEach(function (n) { var d = byId(c, n); if (d && d.status === "done") ctx.results[n] = { ok: true, output: d.output }; });
        t.status = "running"; t.model = slotName(slot);
        return { id: id, copy: copy, ctx: ctx, seen: seen, checked: checked };
      });
      E.setState({ calls: 0, log: [], plan: { tasks: jobs.map(function (j) { return j.copy; }) } });
      await progress(c);
      var beat = setInterval(function () { progress(c).catch(function () {}); }, 20000);
      try {
        await Promise.all(jobs.map(async function (job) {
          var out = await E.runTask(job.copy, job.ctx);
          var t = byId(c, job.id), r = out.result || {};
          if (!out.ok && job.seen.dead) { t.status = "pending"; dead = job.copy.reason || r.reason || "مفيش موديل شغال"; return; }
          t.status = out.ok ? "done" : "failed";
          t.output = job.copy.output || r.output || "";
          t.artifact = String(r.artifact || "").slice(0, 60000);
          t.review = out.review || null;
          if (t.review && job.checked.used) t.review.by = job.checked.used;
          t.reason = out.ok ? "" : (job.copy.reason || r.reason || "");
          t.by = job.copy.agent || "وكيل 1";
          t.model = job.seen.used || t.model;
          await progress(c, { events: [{ who: t.by + " · " + t.model, text: (out.ok ? "نفّذ «" : "فشل في «") + t.title + "»" + (out.ok && job.checked.used ? "، وراجعه " + job.checked.used : "") }] });
        }));
      } finally { clearInterval(beat); }
    });
    if (dead) { await progress(c, { release: true }); throw fail(dead, "no_model"); }
  }

  async function reviewExternal(c, id, sub) {
    var t = byId(c, id), checked = {};
    var review = { ok: true, source: "none", issues: [] };
    if (avail.length) {
      await engine(async function (E) {
        E.setState({ calls: 0, log: [], plan: null });
        review = await E.reviewTask(t, { output: sub.output }, reviewerAsk(t.title, checked));
      });
      if (checked.used) review.by = checked.used;
    }
    t.submission_at = sub.at; t.review = review; t.by = sub.by;
    if (review.ok) { t.status = "done"; t.output = sub.output; t.feedback = ""; }
    else t.feedback = (review.issues || []).join(" · ") + (review.fix ? " · المطلوب: " + review.fix : "");
    await progress(c, { events: [{ who: sub.by, text: "سلّم «" + t.title + "»" }, { who: "المراجعة" + (checked.used ? " · " + checked.used : ""), text: !review.ok ? "رجّع «" + t.title + "»: " + t.feedback : review.source === "model" ? "وافق على «" + t.title + "»" : "مفيش مراجعة آلية، مستني مراجعتك" }] });
  }

  async function finish(c) {
    var ok = c.tasks.filter(function (t) { return t.status === "done"; });
    if (!ok.length) {
      await progress(c, { status: "failed", events: [{ who: "الأوركستراتور", text: "فشل: " + (c.tasks.map(function (t) { return t.reason; }).filter(Boolean)[0] || "ولا مهمة خلصت") }] });
      return;
    }
    await engine(async function (E) {
      E.setState({ calls: 0, log: [], plan: null });
      var text, review = { ok: false, issues: [], source: "unverified", note: "مفيش موديل متاح" };
      if (!avail.length) text = E.localDeliver({ goal: c.goal }, c.tasks);
      else {
        var checked = {};
        var out = await E.deliver(c.text, { goal: c.goal, final: "" }, c.tasks, plannerAsk("التجميع", {}));
        text = out.text;
        var answer = await reviewerAsk("النتيجة النهائية", checked)("الأمر:\n" + c.text + "\n\nالتسليم:\n" + text + "\n\nقيّم التسليم قصاد الأمر. JSON بس.",
          'أنت المراجع الأخير، بتراجع شغل وكلاء تانيين. ردّك JSON بس: {"ok":true,"issues":["..."]}');
        var v = answer.ok ? E.jsonFrom(answer.text) : null;
        if (v && typeof v.ok === "boolean") review = { ok: v.ok, issues: v.issues || [], source: "model" };
        else review.note = answer.reason || "رد المراجع مش مفهوم";
      }
      await progress(c, { status: "review", final: text, final_review: review, events: [{ who: "الأوركستراتور", text: "جمّع النتيجة، مستنية مراجعتك النهائية" }] });
    });
  }

  async function process(c) {
    current = c;
    if (!c.tasks || !c.tasks.length) await makeTasks(c);
    for (;;) {
      if (c.status !== "running") return;
      var ready = avail.length ? c.tasks.filter(function (t) { return t.executor === "platform" && t.status !== "done" && t.status !== "failed" && depsReady(c, t); }).slice(0, PARALLEL) : [];
      if (ready.length && !alive()) { await progress(c, { release: true }); throw fail("كل الموديلات واقعة دلوقتي، الأمر مستني وهنجرب تاني.", "no_model"); }
      if (ready.length) { await runBatch(c, ready.map(function (t) { return t.id; })); continue; }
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
      var queue = avail === null ? [] : commands.filter(function (c) { return c.status === "approved" || c.status === "running"; }).reverse();
      if (avail === null) say("مقدرتش أعرف الموديلات المتاحة، فالتنفيذ مستني.");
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
  $("xmake").addEventListener("click", function () { $("xmake").disabled = true; createExt().catch(function (e) { say("ماتعملش: " + e.message); }).finally(function () { $("xmake").disabled = false; }); });
  $("roles").addEventListener("input", function () { rolesDirty = true; $("saved").textContent = ""; });
  $("rsave").addEventListener("click", function () { saveRoles().catch(function (e) { say("ماتحفظش: " + e.message); }); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });

  var ready = window.CoreShell ? CoreShell.mount({ name: "الأوامر", logo: "../shared/logo.svg", hub: "../hub/" }) : Promise.resolve();
  ready.then(tick);
})();
