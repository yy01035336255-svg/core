(function () {
    var msgs = document.getElementById("ag-msgs");
    var planEl = document.getElementById("ag-plan");
    var stateChip = document.getElementById("ag-state");
    var frame = document.getElementById("ag-frame");
    var card = document.getElementById("ag-artifact-card");

    function esc(v) { return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

    var stopBtn = document.getElementById("ag-stop");
    if (stopBtn) stopBtn.addEventListener("click", function () {
      if (window.CoreAgent && typeof CoreAgent.cancel === "function") CoreAgent.cancel();
      render();
    });

    function render() {
      var s = CoreAgent.state();
      if (stopBtn) stopBtn.hidden = s.status !== "running";
      msgs.innerHTML = "";
      s.messages.forEach(function (m) {
        var row = document.createElement("div");
        row.className = "ag-msg ag-msg--" + (m.role === "user" ? "me" : "agent");
        row.textContent = m.text;
        /* أثر حقيقي في الشات: صورة مولّدة، أو لينك موقع/برنامج منشور */
        if (m.image) {
          var img = document.createElement("img");
          img.src = m.image;
          img.alt = "صورة مولّدة";
          img.loading = "eager";
          img.style.cssText = "display:block;max-width:100%;height:auto;border-radius:12px;margin-top:8px;background:rgba(0,0,0,.06)";
          row.appendChild(img);
        }
        if (m.link) {
          var a = document.createElement("a");
          a.href = m.link;
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = "افتح اللينك ↗";
          a.style.cssText = "display:inline-block;margin-top:8px;color:inherit;font-weight:700;text-decoration:underline;word-break:break-all";
          row.appendChild(a);
        }
        msgs.appendChild(row);
      });
      msgs.scrollTop = msgs.scrollHeight;

      planEl.innerHTML = "";
      (s.plan || []).forEach(function (step) {
        var li = document.createElement("li");
        li.className = "ag-step ag-step--" + step.status;
        li.innerHTML = '<span class="ag-step__title">' + esc(step.title) + '</span>' +
          '<span class="ag-step__status">' + esc(statusLabel(step.status)) + '</span>' +
          (step.evidence ? '<span class="ag-step__ev">' + esc(step.evidence) + '</span>' : "");
        planEl.appendChild(li);
      });
      if (!(s.plan || []).length) planEl.innerHTML = '<li class="ag-step ag-step--pending">الخطة هتظهر بعد ما تجاوب الأسئلة.</li>';

      stateChip.textContent = statusLabel(s.status === "asking" ? "asking" : s.status);
      if (s.artifact) { card.hidden = false; frame.srcdoc = s.artifact; }
    }

    // تحديث حي أثناء توزيع الملفات (التخطيط → الكتابة → النتيجة)
    if (window.CoreAgent) CoreAgent.onChange = function () { render(); };

    function statusLabel(status) {
      return ({ idle: "جاهز", pending: "منتظر", running: "شغال", done: "خلص", failed: "فشل", blocked: "موقوف", asking: "بتسأل", ready: "جاهز", paused: "وقفت", finished: "خلصت" })[status] || status;
    }

    document.getElementById("ag-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.getElementById("ag-input");
      var text = input.value.trim();
      if (!text) return;
      input.value = "";
      render();
      var pending = Promise.resolve(CoreAgent.answer(text));
      setTimeout(render, 60);            /* زرار «وقّف» يظهر أول ما الحالة تبقى running */
      pending.then(render).catch(function () { render(); });
    });

    document.getElementById("ag-run").addEventListener("click", async function () {
      var btn = this;
      btn.disabled = true;
      CoreAgent.run().then(function () { render(); btn.disabled = false; })
        .catch(function (error) { render(); btn.disabled = false; alert(error && error.message ? error.message : "خطأ"); });
      setTimeout(render, 300);
    });

    document.getElementById("ag-reset").addEventListener("click", function () {
      CoreAgent.reset();
      CoreAgent.start();
      card.hidden = true;
      render();
    });

    document.getElementById("ag-open").addEventListener("click", function () {
      var s = CoreAgent.state();
      if (!s.artifact) return;
      var url = s.link || URL.createObjectURL(new Blob([s.artifact], { type: "text/html;charset=utf-8" }));
      window.open(url, "_blank", "noopener");
    });

    document.getElementById("ag-download").addEventListener("click", function () {
      var s = CoreAgent.state();
      if (!s.artifact) return;
      var blob = new Blob([s.artifact], { type: "text/html;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "نتيجة-الإيجنت.html";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    });

    // الموديلات والمفاتيح
    function refreshModelOptions() {
      var list = [{ id: "local", label: "محلي (من غير مفتاح)" }].concat(CoreAgent.providers().map(function (p) {
        var mark = p.paid ? " (مدفوع)" : (p.hasKey ? " ✓" : "");
        return { id: p.id, label: p.label + mark };
      }));
      [["ag-build-model", "البناء"], ["ag-review-model", "المراجعة"]].forEach(function (pair) {
        var sel = document.getElementById(pair[0]);
        if (!sel) return;
        var cur = sel.value;
        var html = list.map(function (o) {
          var label = o.id === "local" ? (pair[1] === "المراجعة" ? "قواعد محلية" : "محلي (من غير مفتاح)") : o.label;
          return '<option value="' + o.id + '">' + label + "</option>";
        }).join("");
        sel.innerHTML = html;
        var saved = CoreAgent.models();
        var want = pair[0] === "ag-build-model" ? (saved.build || "local") : (saved.review || "local");
        var valid = function (id) {
          if (!id || !list.some(function (o) { return o.id === id; })) return false;
          return id === "local" || CoreAgent.hasKey(id);
        };
        if (!valid(want)) want = valid(cur) ? cur : "local";
        sel.value = want;
        var field = pair[0] === "ag-build-model" ? "build" : "review";
        if (saved[field] !== want) { saved[field] = want; CoreAgent.setModels(saved); }
      });
    }
    function refreshModelNote() {
      var cur = CoreAgent.models();
      var ready = (cur.build === "local" || CoreAgent.hasKey(cur.build)) && (cur.review === "local" || CoreAgent.hasKey(cur.review));
      document.getElementById("ag-models-note").textContent = ready ? "جاهز" : "محتاج مفتاح";
      document.getElementById("ag-paid").textContent = ready
        ? "المفاتيح بتفضل في الصفحة دي بس (مش متخزنة في المتصفح). المدفوع مقفول لحد ما تفتحه بنفسك."
        : "الموديل المختار مالوش مفتاح — المسار المحلي شغال، وهنقول بصراحة إن المراجعة حصلت محليًا.";
    }
    function renderKeyList() {
      var host = document.getElementById("ag-key-list");
      if (!host) return;
      var rows = window.CoreKeys ? CoreKeys.list() : [];
      if (!rows.length) { host.innerHTML = ""; return; }
      host.innerHTML = rows.map(function (row) {
        return '<div class="ag-keyrow"><b>' + row.label + '</b> — <span dir="ltr">' + row.masked + "</span> " +
          '<span class="ag-chip">في الذاكرة</span>' +
          (row.free ? ' <span class="ag-hint">' + row.free + "</span>" : "") +
          ' <button class="ag-btn ag-btn--ghost ag-btn--sm" type="button" data-keydel="' + row.id + '">امسح</button></div>';
      }).join("");
    }
    var purged = window.CoreKeys && CoreKeys.purgeLegacy ? CoreKeys.purgeLegacy() : 0;
    if (purged) {
      var legacy = document.getElementById("ag-key-msg");
      if (legacy) legacy.textContent = "مسحت مفاتيح كانت متخزنة قبل كده في المتصفح — من دلوقتي المفتاح بيفضل في الصفحة دي بس.";
    }
    refreshModelOptions();
    refreshModelNote();
    renderKeyList();

    document.getElementById("ag-key-detect").addEventListener("click", async function () {
      var input = document.getElementById("ag-key-any");
      var msg = document.getElementById("ag-key-msg");
      var btn = this;
      var key = input.value.trim();
      if (!key) { msg.textContent = "الصق المفتاح الأول."; return; }
      btn.disabled = true;
      msg.textContent = "بقرأ شكل المفتاح على جهازك (من غير أي إرسال)…";
      var res;
      try { res = CoreKeys.detect(key); }
      catch (e) { res = { ok: false, kind: "error", reason: "حصلت مشكلة وأنا بقرا المفتاح." }; }
      btn.disabled = false;
      if (!res || !res.ok) {
        if (res && res.kind === "ambiguous") {
          msg.textContent = res.reason;
          var pick = document.createElement("div");
          pick.id = "ag-pick";
          pick.style.marginTop = "8px";
          pick.innerHTML = res.candidates.map(function (c) {
            return '<button class="ag-btn ag-btn--ghost ag-btn--sm" type="button" data-pick="' + c.id + '">' + c.label + "</button>";
          }).join(" ");
          msg.appendChild(pick);
          pick.querySelectorAll("[data-pick]").forEach(function (b) {
            b.addEventListener("click", function () {
              var id = b.getAttribute("data-pick");
              var saved = CoreKeys.save(key, { provider: id });
              if (!saved.ok) { msg.textContent = saved.reason; return; }
              msg.textContent = "اتحفظ في ذاكرة الصفحة على إنه " + saved.entry.label + ". مفيش أي حاجة اتبعتت لحد.";
              input.value = "";
              refreshModelOptions();
              refreshModelNote();
              renderKeyList();
            });
          });
          return;
        }
        if (res && res.kind === "forbidden") {
          msg.textContent = "مش هحفظ المفتاح ده: " + res.reason;
          return;
        }
        msg.textContent = (res && res.reason ? res.reason : "مش عارف المفتاح ده.");
        return;
      }
      var saved2 = CoreKeys.save(key, res);
      if (!saved2.ok) { msg.textContent = saved2.reason; return; }
      /* المفتاح اللي اتعرف عليه يبقى هو موديل الشغل لو لسه محلي */
      try {
        var cur = CoreAgent.models();
        var pid = (saved2.entry && saved2.entry.provider) || res.provider || "";
        if (cur.build === "local" && pid) { cur.build = pid; CoreAgent.setModels(cur); }
      } catch (e) {}
      msg.textContent = "المفتاح ده بتاع " + res.label + " — عرفته من شكله على جهازك" + (res.detail ? " (" + res.detail + ")" : "") + ". اتحفظ في ذاكرة الصفحة بس، ومفيش حاجة اتبعتت لأي مزوّد." + (res.routable ? " واتظبط في المسار." : "");
      input.value = "";
      refreshModelOptions();
      refreshModelNote();
      renderKeyList();
    });

    document.getElementById("ag-key-list").addEventListener("click", function (event) {
      var del = event.target.closest("[data-keydel]");
      if (!del) return;
      CoreKeys.remove(del.getAttribute("data-keydel"));
      refreshModelOptions();
      refreshModelNote();
      renderKeyList();
    });

    document.getElementById("ag-build-model").addEventListener("change", function () {
      var cur = CoreAgent.models();
      cur.build = this.value;
      CoreAgent.setModels(cur);
      refreshModelNote();
    });
    document.getElementById("ag-review-model").addEventListener("change", function () {
      var cur = CoreAgent.models();
      cur.review = this.value;
      CoreAgent.setModels(cur);
      refreshModelNote();
    });
    document.getElementById("ag-paid-toggle").checked = CoreAgent.paidEnabled();
    document.getElementById("ag-paid-toggle").addEventListener("change", function () {
      CoreAgent.setPaid(this.checked);
      refreshModelNote();
    });

    // الصوت
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    var mic = document.getElementById("ag-mic");
    var hint = document.getElementById("ag-hint");
    if (!Recognition) {
      mic.disabled = true;
      hint.textContent = "المتصفح ده مش بيدعم الكلام — اكتب عادي، وكل حاجة تانية شغالة.";
    } else {
      mic.addEventListener("click", function () {
        var rec = new Recognition();
        rec.lang = "ar-EG";
        rec.interimResults = false;
        hint.textContent = "بسمعك…";
        rec.onresult = function (event) {
          var text = event.results[0][0].transcript;
          document.getElementById("ag-input").value = text;
          hint.textContent = "اتكتب: " + text;
        };
        rec.onerror = function () { hint.textContent = "مش سامعك — جرّب تاني أو اكتب."; };
        rec.onend = function () { if (hint.textContent === "بسمعك…") hint.textContent = "الإيجنت بيسأل، مش بيملا خانات."; };
        try { rec.start(); } catch (e) { hint.textContent = "الميكروفون مش متاح دلوقتي."; }
      });
    }


    if (window.CoreQuota) {
      CoreQuota.register("groq", { label: "Groq", limit: 1000, unit: "طلب/يوم" });
      CoreQuota.register("gemini", { label: "Gemini", limit: 1500, unit: "طلب/يوم" });
      CoreQuota.register("openrouter", { label: "OpenRouter", limit: 50, unit: "طلب/يوم" });
      CoreQuota.register("claude", { label: "Claude", limit: 0 });
      CoreQuota.register("deepseek", { label: "DeepSeek", limit: 0 });

      window.__renderQuota = function () {
        var ids = ["groq", "gemini", "openrouter"];
        var rows = ids.map(function (id) { return CoreQuota.state(id); }).filter(function (s) { return s.used > 0; });
        var body = document.getElementById("ag-quota-body");
        var card = document.getElementById("ag-quota-card");
        if (!rows.length) { card.hidden = true; return; }
        card.hidden = false;
        body.innerHTML = rows.map(function (s) {
          var pct = s.pct == null ? "—" : s.pct + "%";
          return '<div class="ag-quota"><b>' + s.label + '</b> — باقي ' + pct + ' (تقدير محلي: ' + s.used + ' من ' + s.limit + ' ' + s.unit + ')' +
            '<div class="ag-row" style="padding:6px 0 0"><button class="ag-btn ag-btn--ghost ag-btn--sm" type="button" data-stop="' + s.id + '">وقّف المزوّد</button>' +
            '<button class="ag-btn ag-btn--ghost ag-btn--sm" type="button" data-switch="' + s.id + '">حوّل لمزوّد تاني</button></div></div>';
        }).join("");
      };
      CoreQuota.onAlert(function (alert) { window.__renderQuota(); });
      document.getElementById("ag-quota-body").addEventListener("click", function (event) {
        var stop = event.target.closest("[data-stop]");
        var sw = event.target.closest("[data-switch]");
        var m = CoreAgent.models();
        if (stop) {
          var id = stop.getAttribute("data-stop");
          if (m.build === id) m.build = "local";
          if (m.review === id) m.review = "local";
        } else if (sw) {
          var cur = sw.getAttribute("data-switch");
          var alt = cur === "groq" ? "gemini" : "groq";
          if (m.build === cur) m.build = alt;
          if (m.review === cur) m.review = alt;
        } else { return; }
        CoreAgent.setModels(m);
        document.getElementById("ag-build-model").value = m.build;
        document.getElementById("ag-review-model").value = m.review;
        window.__renderQuota();
      });
    }

    CoreAgent.start();
    render();
    if (window.__renderQuota) window.__renderQuota();

    if (window.CoreShell) CoreShell.mount({ name: "إيجنت", logo: "../shared/logo.svg", hub: "../hub/" });
  })();


(function () {
  "use strict";
  var wrap = document.querySelector(".ag-wrap");
  var nav = document.getElementById("ag-nav");
  var back = document.getElementById("ag-nav-back");
  if (!wrap || !nav) return;
  function show(view) {
    wrap.classList.remove("ag-v-chat", "ag-v-plan", "ag-v-models");
    wrap.classList.add("ag-v-" + view);
    [].forEach.call(nav.querySelectorAll("[data-ag-view]"), function (b) {
      b.classList.toggle("ag-nav--on", b.getAttribute("data-ag-view") === view);
    });
    back.hidden = view === "chat";
    try { window.CoreTenant.set("agent.view", view); } catch (e) {}
  }
  nav.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ag-view]");
    if (!b) return;
    show(b.getAttribute("data-ag-view"));
  });
  back.addEventListener("click", function () { show("chat"); });
  show("chat");
})();


/* قواعد التعلم في اللوحة: بتقرا نفس الملف اللي الإيجنت بيقراه قبل كل تشغيل */
(function () {
  function esc(v) { return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  var count = document.getElementById("ag-rules-count");
  var list = document.getElementById("ag-rules-list");
  var note = document.getElementById("ag-rules-note");
  if (!count || !list) return;
  fetch("../agent/rules.json", { cache: "no-store" })
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (data) {
      var items = (data && data.items) || [];
      var live = items.filter(function (r) { return !r.disabled; });
      count.textContent = live.length + " مفعّلة";
      if (!live.length) {
        list.innerHTML = '<li class="ag-step">مفيش قواعد لسه — أول فشل هيسجّل واحدة.</li>';
        return;
      }
      list.innerHTML = live.slice(-6).reverse().map(function (rule) {
        var hits = rule.hits ? " · اتطبقت " + rule.hits + " مرة" : "";
        var why = rule.why ? "<br><span class=\"ag-hint\">" + esc(rule.why) + "</span>" : "";
        return '<li class="ag-step"><span class="ag-step__title">#' + rule.id + " — " + esc(rule.text) + hits + why + "</span></li>";
      }).join("");
      note.textContent = "القواعد دي بتتحقن في برومبت كل تشغيل — مش مجرد ملاحظات.";
    })
    .catch(function () { count.textContent = "مش مقروء"; });
})();
