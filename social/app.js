/* صفحة النشر اليومي — بتكلم الـWorker بجلسة صاحبها، ومابتشوفش أي سر. */
(function () {
  var API = "https://core.yy01035336255.workers.dev/api/social";
  var state = null;

  function $(id) { return document.getElementById(id); }

  function token() {
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    return "";
  }

  function banner(text, kind) {
    var el = $("banner");
    if (!text) { el.hidden = true; return; }
    el.textContent = text;
    el.className = "banner " + (kind || "info");
    el.hidden = false;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  async function api(body) {
    var t = token();
    if (!t) throw new Error("no_session");
    var res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + t },
      body: JSON.stringify(body || {}),
    });
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401) throw new Error("no_session");
    if (!res.ok) {
      var err = new Error((data && (data.hint || data.error || data.detail)) || ("http " + res.status));
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  /* ---------- رسم المنصات ---------- */
  function renderPlatforms(platforms) {
    var host = $("platforms");
    host.innerHTML = "";
    var connected = 0;

    platforms.forEach(function (platform) {
      var card = el("div", "plat");
      var top = el("div", "plat-top");
      var name = el("div", "plat-name");
      var dot = el("span", "dot");
      dot.style.background = platform.color;
      name.appendChild(dot);
      name.appendChild(el("span", null, platform.label));
      top.appendChild(name);

      var anyOn = platform.providers.some(function (p) { return p.connected; });
      if (anyOn) connected++;
      top.appendChild(el("span", "chip " + (anyOn ? "on" : "off"), anyOn ? "موصول" : "مش موصول"));
      card.appendChild(top);
      card.appendChild(el("p", "plat-note", platform.note));

      platform.providers.forEach(function (provider) {
        var box = el("div", "prov");
        var head = el("div", "plat-top");
        head.appendChild(el("div", "prov-name", provider.label));
        var chip = el("span", "chip " + (provider.connected ? "on" : (provider.status === "error" ? "off" : "")),
          provider.connected ? "موصول" : (provider.status === "error" ? "فيه مشكلة" : "فاضي"));
        head.appendChild(chip);
        box.appendChild(head);

        if (provider.connected || provider.account) {
          var line = provider.account ? "الحساب: " + provider.account : "";
          var metrics = provider.metrics || {};
          var bits = [];
          if (metrics.followers != null) bits.push("متابعين " + metrics.followers);
          if (metrics.subscribers != null) bits.push("مشتركين " + metrics.subscribers);
          if (metrics.views != null) bits.push("مشاهدات " + metrics.views);
          if (metrics.videos != null) bits.push("فيديوهات " + metrics.videos);
          if (bits.length) line += (line ? " · " : "") + bits.join(" · ");
          if (line) box.appendChild(el("p", "plat-note", line));
        }
        if (provider.last_error) box.appendChild(el("p", "plat-note", "آخر خطأ: " + provider.last_error));

        /* الحقول اللي محتاجينها منه */
        var grid = el("div", "grid");
        var inputs = {};
        (provider.needs || []).forEach(function (field) {
          var label = el("label", "f");
          label.appendChild(el("span", null, field.label + (field.required ? " *" : "")));
          var input = document.createElement("input");
          input.type = field.secret ? "password" : "text";
          input.placeholder = field.hint || field.example || "";
          input.autocomplete = "off";
          label.appendChild(input);
          grid.appendChild(label);
          inputs[field.key] = input;
        });
        (provider.metaFields || []).forEach(function (field) {
          var label = el("label", "f");
          label.appendChild(el("span", null, field.label));
          var input = document.createElement("input");
          input.type = "text";
          input.placeholder = field.hint || "";
          label.appendChild(input);
          grid.appendChild(label);
          inputs["meta:" + field.key] = input;
        });
        if (grid.children.length) box.appendChild(grid);

        var docs = el("details");
        docs.appendChild(el("summary", null, "إيه اللي محتاجه بالظبط من المنصة دي؟"));
        var ul = el("ul");
        (provider.docs || []).forEach(function (line) { ul.appendChild(el("li", null, line)); });
        docs.appendChild(ul);
        box.appendChild(docs);

        var actions = el("div", "row-actions");
        var saveBtn = el("button", "btn primary sm", provider.connected ? "حدّث البيانات" : "وصّل");
        saveBtn.type = "button";
        saveBtn.addEventListener("click", async function () {
          var creds = {};
          var meta = {};
          Object.keys(inputs).forEach(function (key) {
            var value = inputs[key].value.trim();
            if (!value) return;
            if (key.indexOf("meta:") === 0) meta[key.slice(5)] = value;
            else creds[key] = value;
          });
          saveBtn.disabled = true;
          saveBtn.textContent = "بيتحقق…";
          try {
            var res = await api({ action: "save", platform: platform.id, provider: provider.id, creds: creds, meta: meta });
            banner("تم وصّل " + platform.label + (res.account ? " — " + res.account : "") + ".", "ok");
            await load();
          } catch (error) {
            var data = error.data || {};
            banner("مقدرتش أوصّل " + platform.label + ": " + (data.missing ? "ناقص " + data.missing.join(" · ") : (data.detail || data.hint || error.message)), "err");
          } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = provider.connected ? "حدّث البيانات" : "وصّل";
          }
        });
        actions.appendChild(saveBtn);

        if (provider.connected) {
          var verifyBtn = el("button", "btn sm", "تحقق");
          verifyBtn.type = "button";
          verifyBtn.addEventListener("click", async function () {
            verifyBtn.disabled = true;
            try {
              var res = await api({ action: "verify", platform: platform.id, provider: provider.id });
              banner(res.ok ? "الاتصال سليم — " + (res.account || platform.label) : ("الاتصال فيه مشكلة: " + res.detail), res.ok ? "ok" : "err");
              await load();
            } catch (error) { banner(error.message, "err"); }
            verifyBtn.disabled = false;
          });
          actions.appendChild(verifyBtn);

          var planBtn = el("button", "btn sm", "اعرض الطلب");
          planBtn.type = "button";
          planBtn.addEventListener("click", async function () {
            planBtn.disabled = true;
            try {
              var res = await api({ action: "plan", platform: platform.id, provider: provider.id });
              var out = $("run-out");
              out.hidden = false;
              out.textContent = res.error ? ("مش جاهز: " + res.error) : res.steps.map(function (step) {
                return step.label + "\n" + step.method + " " + step.url + "\n" + JSON.stringify(step.headers || {}) + "\n" + (typeof step.body === "string" ? step.body : JSON.stringify(step.body || {}, null, 2));
              }).join("\n\n────────\n\n");
              out.scrollIntoView({ behavior: "smooth", block: "center" });
            } catch (error) { banner(error.message, "err"); }
            planBtn.disabled = false;
          });
          actions.appendChild(planBtn);

          var offBtn = el("button", "btn danger sm", "فصل");
          offBtn.type = "button";
          offBtn.addEventListener("click", async function () {
            if (!window.confirm("تفصل " + platform.label + "؟ المفاتيح هتتشال من السيرفر.")) return;
            offBtn.disabled = true;
            try { await api({ action: "disconnect", platform: platform.id, provider: provider.id }); banner("اتفصل " + platform.label + ".", "ok"); await load(); }
            catch (error) { banner(error.message, "err"); }
            offBtn.disabled = false;
          });
          actions.appendChild(offBtn);
        }

        box.appendChild(actions);
        card.appendChild(box);
      });

      host.appendChild(card);
    });

    $("conn-count").textContent = connected + " من " + platforms.length + " منصات موصولة";
  }

  /* ---------- التشغيلات ---------- */
  function renderRuns(runs) {
    var host = $("runs");
    host.innerHTML = "";
    $("runs-chip").textContent = (runs || []).length + " تشغيل";
    if (!runs || !runs.length) {
      host.appendChild(el("p", "hint", "لسه مفيش تشغيل. جرّب «جرّب من غير نشر» الأول."));
      return;
    }
    runs.forEach(function (run) {
      var box = el("div", "run");
      var top = el("div", "run-top");
      top.appendChild(el("strong", null, (run.day || "") + " · " + (run.live ? "نشر حقيقي" : "تجربة")));
      var okCount = (run.published || []).length;
      var badCount = (run.failed || []).length;
      top.appendChild(el("span", "chip " + (badCount ? "off" : "on"), okCount + " نجح · " + badCount + " فشل"));
      box.appendChild(top);
      (run.published || []).forEach(function (item) { box.appendChild(el("div", null, "✓ " + item.platform + ": " + item.detail)); });
      (run.failed || []).forEach(function (item) { box.appendChild(el("div", null, "✗ " + item.platform + ": " + item.detail)); });
      (run.skipped || []).forEach(function (item) { box.appendChild(el("div", null, "— " + item.platform + ": " + item.reason)); });
      if (run.digest_detail) box.appendChild(el("div", null, "تقرير: " + run.digest_detail));
      host.appendChild(box);
    });
  }

  /* ---------- الحالة ---------- */
  async function load() {
    var data = await api({ action: "status" });
    state = data;
    renderPlatforms(data.platforms || []);
    $("caption").value = (data.settings && data.settings.post && data.settings.post.caption) || "";
    $("title").value = (data.settings && data.settings.post && data.settings.post.title) || "";
    $("hashtags").value = (data.settings && data.settings.post && data.settings.post.hashtags) || "";
    $("media").value = ((data.settings && data.settings.post && data.settings.post.media) || []).join("\n");
    $("at-time").value = (data.settings && data.settings.at_time) || "09:00";
    $("enabled").value = data.settings && data.settings.enabled ? "on" : "off";
    $("sched-chip").textContent = data.settings && data.settings.enabled ? "شغّال " + data.settings.at_time : "متوقف";

    var host = $("sched-platforms");
    host.innerHTML = "";
    ["tiktok", "facebook", "youtube", "bluesky"].forEach(function (id) {
      var label = el("label", "switch");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.value = id;
      box.checked = (data.settings.platforms || []).indexOf(id) !== -1;
      label.appendChild(box);
      label.appendChild(el("span", null, id === "tiktok" ? "تيك توك" : id === "facebook" ? "فيسبوك" : id === "youtube" ? "يوتيوب" : "بلوسكاي"));
      host.appendChild(label);
    });

    var post = data.post || {};
    $("post-chip").textContent = post.video_url ? "فيديو" : (post.image_url ? "صورة" : "نص");
    $("post-source").textContent = "المصدر: " + (data.post_source || "") + " — " + (post.title || "");

    $("digest").textContent = (data.digest || {}).text || "";
    $("digest-chip").textContent = data.digest && data.digest.text ? "جاهز" : "…";
    renderRuns(data.runs || []);
  }

  function wire() {
    $("save-post").addEventListener("click", async function () {
      try {
        await api({
          action: "settings",
          post: {
            caption: $("caption").value,
            title: $("title").value,
            hashtags: $("hashtags").value,
            media: $("media").value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean),
          },
        });
        banner("اتحفظ المنشور.", "ok");
        await load();
      } catch (error) { banner(error.message, "err"); }
    });

    $("save-sched").addEventListener("click", async function () {
      var chosen = [];
      Array.prototype.forEach.call($("sched-platforms").querySelectorAll("input"), function (box) {
        if (box.checked) chosen.push(box.value);
      });
      try {
        await api({ action: "settings", enabled: $("enabled").value === "on", at_time: $("at-time").value.trim(), platforms: chosen });
        banner("اتحفظت الجدولة.", "ok");
        await load();
      } catch (error) { banner(error.message, "err"); }
    });

    async function run(live) {
      var out = $("run-out");
      out.hidden = false;
      out.textContent = live ? "بيشغّل وينشر…" : "بيجرب…";
      try {
        var res = await api({ action: "run", live: live });
        var result = res.result || {};
        var lines = [];
        lines.push("اليوم: " + result.day + " · " + (live ? "نشر حقيقي" : "تجربة من غير نشر"));
        (result.published || []).forEach(function (item) { lines.push("✓ " + item.platform + " (" + item.provider + "): " + item.detail); });
        (result.failed || []).forEach(function (item) { lines.push("✗ " + item.platform + ": " + item.detail); });
        (result.skipped || []).forEach(function (item) { lines.push("— " + item.platform + ": " + item.reason); });
        lines.push("التقرير: " + ((result.digest || {}).detail || ""));
        out.textContent = lines.join("\n");
        banner(live ? "خلصت الدورة — النتيجة تحت." : "التجربة خلصت — مفيش أي نشر حصل.", "ok");
        await load();
      } catch (error) {
        out.textContent = error.message;
        banner(error.message, "err");
      }
    }

    $("dry-run").addEventListener("click", function () { run(false); });
    $("live-run").addEventListener("click", function () { run(true); });

    $("digest-refresh").addEventListener("click", async function () {
      try {
        var res = await api({ action: "digest" });
        $("digest").textContent = res.text || "";
      } catch (error) { banner(error.message, "err"); }
    });

    $("digest-send").addEventListener("click", async function () {
      try {
        var res = await api({ action: "digest", send: true });
        banner(res.sent ? "اتبعت على واتساب." : ("مبعتش: " + (res.detail || "")), res.sent ? "ok" : "err");
      } catch (error) {
        var data = error.data || {};
        banner("مبعتش: " + (data.detail || error.message), "err");
      }
    });
  }

  async function boot() {
    wire();
    if (!token()) {
      banner("محتاج تسجّل دخولك من اللوحة الأول — الصفحة دي بتقرا جلسة اللوحة.", "err");
      return;
    }
    try { await load(); }
    catch (error) {
      banner(error.message === "no_session" ? "الجلسة انتهت — سجّل دخولك من اللوحة." : ("مقدرتش أقرا الحالة: " + error.message), "err");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
