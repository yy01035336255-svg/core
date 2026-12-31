/* صفحة الصلاحيات — بتكلم الـWorker بجلسة صاحبها، ومابتشوفش أي توكن. */
(function () {
  var WORKER_API = "https://core.yy01035336255.workers.dev";
  var state = null;

  function $(id) { return document.getElementById(id); }

  function sessionToken() {
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    try {
      var sb = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (sb && sb.access_token) return String(sb.access_token);
    } catch (e) {}
    return "";
  }

  function banner(text, kind) {
    var el = $("banner");
    if (!text) { el.hidden = true; return; }
    el.textContent = text;
    el.className = "banner" + (kind ? " " + kind : "");
    el.hidden = false;
  }

  var toastTimer = null;
  function toast(text) {
    var el = $("toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  async function api(path, init) {
    var token = sessionToken();
    if (!token) throw new Error("no_session");
    var options = init || {};
    var headers = Object.assign({ Authorization: "Bearer " + token }, options.headers || {});
    if (options.body) headers["Content-Type"] = "application/json";
    var res = await fetch(WORKER_API + path, Object.assign({}, options, { headers: headers }));
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401) throw new Error("no_session");
    if (!res.ok) {
      var error = new Error((data && (data.hint || data.reason || data.error)) || ("http " + res.status));
      error.data = data;
      error.status = res.status;
      throw error;
    }
    return data || {};
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function fmtDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return value; }
  }

  /* ---------- إيقاف الوكيل ---------- */
  function renderAgent() {
    var agent = (state && state.agent) || {};
    var chip = $("agent-chip");
    var button = $("agent-toggle");
    var paused = Boolean(agent.paused);
    chip.textContent = paused ? "موقوف" : "شغال";
    chip.className = "chip " + (paused ? "off" : "on");
    button.disabled = false;
    button.textContent = paused ? "شغّله تاني" : "وقّفه دلوقتي";
    button.className = "btn danger" + (paused ? "" : "");
    button.setAttribute("aria-checked", paused ? "true" : "false");
    $("agent-meta").textContent = paused && agent.changed_at
      ? "اتوقف في " + fmtDate(agent.changed_at)
      : "أي تشغيل تلقائي أو مجدول بيقف لو الوكيل موقوف.";
  }

  var confirmArmed = null;
  var confirmTimer = null;

  /* تأكيد على خطوتين بدل نافذة المتصفح: أول ضغطة بتحوّل الزرار، وتاني ضغطة بتنفّذ.
     لو ماضغطش تاني في ٥ ثواني، الزرار بيرجع زي ما كان. */
  function arm(button, label, action) {
    if (confirmArmed === action) {
      clearTimeout(confirmTimer);
      confirmArmed = null;
      action();
      return;
    }
    var original = button.textContent;
    confirmArmed = action;
    button.textContent = label;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(function () {
      if (confirmArmed === action) {
        confirmArmed = null;
        button.textContent = original;
      }
    }, 5000);
  }

  async function toggleAgent() {
    var paused = Boolean(state && state.agent && state.agent.paused);
    var next = !paused;
    var button = $("agent-toggle");
    if (next) { arm(button, "متأكد؟ اضغط تاني", doToggle); return; }
    doToggle();
  }

  async function doToggle() {
    var paused = Boolean(state && state.agent && state.agent.paused);
    var next = !paused;
    var button = $("agent-toggle");
    button.disabled = true;
    try {
      var res = await api("/api/permissions/agent", { method: "POST", body: JSON.stringify({ paused: next }) });
      state.agent = res.agent;
      renderAgent();
      toast(next ? "الوكيل اتوقف" : "الوكيل رجع شغال");
    } catch (error) {
      button.disabled = false;
      toast(error.message === "no_session" ? "سجّل دخولك من اللوحة الأول" : "مقدرتش أعدّل الحالة: " + error.message);
    }
  }

  /* ---------- الخدمات ---------- */
  function chipFor(service) {
    if (service.status === "connected") return el("span", "chip on", "متصل");
    if (service.status === "ready") return el("span", "chip wait", "جاهز للربط");
    if (service.status === "needs_setup") return el("span", "chip wait", "محتاج إعداد");
    return el("span", "chip", "محتاج موافقة");
  }

  function renderServices() {
    var box = $("services");
    box.textContent = "";
    var services = (state && state.services) || [];
    var connected = services.filter(function (s) { return s.status === "connected"; }).length;
    $("services-count").textContent = connected + " من " + services.length + " متصل";

    services.forEach(function (service) {
      var card = el("div", "service");
      var top = el("div", "service-top");
      top.appendChild(el("span", "service-name", service.name));
      top.appendChild(chipFor(service));
      card.appendChild(top);
      card.appendChild(el("p", "service-what", service.what));

      if (service.status === "connected" && service.account) {
        card.appendChild(el("p", "meta", "الحساب: " + service.account));
      }
      if (service.reason && service.status !== "connected") {
        card.appendChild(el("p", "service-reason", service.reason));
      }

      var actions = el("div", "row-actions");
      var main = el("button", "btn", service.status === "connected" ? "افصل" : "وصل");
      main.type = "button";
      if (service.status === "connected") {
        main.addEventListener("click", function () { disconnect(service, main); });
      } else if (service.status === "ready") {
        main.className = "btn primary";
        main.addEventListener("click", function () { startGoogle(main); });
      } else if (service.status === "needs_setup") {
        main.disabled = true;
        var setup = el("button", "btn", "إعداد جوجل");
        setup.type = "button";
        setup.addEventListener("click", function () {
          $("google-card").scrollIntoView({ behavior: "smooth", block: "start" });
        });
        actions.appendChild(setup);
      } else {
        main.disabled = true;
      }
      actions.appendChild(main);
      card.appendChild(actions);
      box.appendChild(card);
    });
  }

  function disconnect(service, button) {
    arm(button, "متأكد؟ اضغط تاني", function () { doDisconnect(service, button); });
  }

  async function doDisconnect(service, button) {
    button.disabled = true;
    try {
      await api("/api/permissions/disconnect", { method: "POST", body: JSON.stringify({ service: service.id }) });
      toast("اتفصلت");
      await load();
    } catch (error) {
      button.disabled = false;
      toast("مقدرتش أفصل: " + error.message);
    }
  }

  async function startGoogle(button) {
    button.disabled = true;
    try {
      var res = await api("/api/permissions/google/start", { method: "POST", body: "{}" });
      if (!res.url) throw new Error("no_url");
      window.location.href = res.url;
    } catch (error) {
      button.disabled = false;
      toast("مقدرتش أبدأ الموافقة: " + error.message);
    }
  }

  /* ---------- إعداد جوجل ---------- */
  function renderGoogle() {
    var google = (state && state.google) || {};
    var chip = $("google-chip");
    var configured = Boolean(google.configured);
    chip.textContent = configured ? "متظبط" : "مش متظبط";
    chip.className = "chip " + (configured ? "on" : "wait");
    $("redirect-uri").textContent = google.redirect_uri || (WORKER_API + "/oauth/google/callback");
    if (configured && google.client_id) {
      $("google-meta").textContent = "Client ID المحفوظ: " + google.client_id;
      $("g-client-id").placeholder = google.client_id;
    } else {
      $("google-meta").textContent = "مفيش إعداد محفوظ. الصفحة دي مش بتقرا الـClient Secret بعد الحفظ.";
    }
  }

  async function saveGoogle(event) {
    event.preventDefault();
    var clientId = $("g-client-id").value.trim();
    var clientSecret = $("g-client-secret").value.trim();
    if (!clientId || !clientSecret) { toast("اكمل الخانتين"); return; }
    var button = $("g-save");
    button.disabled = true;
    try {
      await api("/api/permissions/google/setup", {
        method: "POST",
        body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
      });
      $("g-client-secret").value = "";
      toast("الإعداد اتحفظ على السيرفر");
      await load();
    } catch (error) {
      toast("مقدرتش أحفظ: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  /* ---------- ربط X ولينكدإن (نفس طريقة جوجل) ---------- */
  var OAUTH_LABELS = { x: "X", linkedin: "لينكدإن" };

  function renderOAuth(service) {
    var meta = (state && state.oauth && state.oauth[service]) || {};
    var chip = $(service + "-chip");
    if (!chip) return;
    var configured = Boolean(meta.configured);
    chip.textContent = configured ? "متظبط" : "مش متظبط";
    chip.className = "chip " + (configured ? "on" : "wait");
    $(service + "-redirect").textContent = meta.redirect_uri || (WORKER_API + "/oauth/" + service + "/callback");
    var connected = (state && state.services && state.services[service]) || null;
    $(service + "-meta").textContent = connected
      ? "متصل" + (connected.account ? " بحساب " + connected.account : "") + "."
      : (configured ? "الإعداد محفوظ — اضغط «اربط " + (OAUTH_LABELS[service] || service) + "» عشان توافق." : "مفيش إعداد محفوظ.");
  }

  async function saveOAuth(service, event) {
    event.preventDefault();
    var clientId = $(service + "-client-id").value.trim();
    var clientSecret = $(service + "-client-secret").value.trim();
    if (!clientId || !clientSecret) { toast("اكمل الخانتين"); return; }
    var button = $(service + "-save");
    button.disabled = true;
    try {
      await api("/api/permissions/oauth/setup", {
        method: "POST",
        body: JSON.stringify({ service: service, client_id: clientId, client_secret: clientSecret }),
      });
      $(service + "-client-secret").value = "";
      toast("الإعداد اتحفظ");
      await load();
    } catch (error) {
      toast("مقدرتش أحفظ: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function startOAuth(service, button) {
    button.disabled = true;
    try {
      var res = await api("/api/permissions/oauth/start", { method: "POST", body: JSON.stringify({ service: service }) });
      if (!res.url) throw new Error("no_url");
      window.location.href = res.url;
    } catch (error) {
      button.disabled = false;
      toast("مقدرتش أبدأ الموافقة: " + error.message);
    }
  }

  function copyRedirect() {
    var text = $("redirect-uri").textContent || "";
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("اتنسخ"); }, function () { toast(text); });
    } else {
      toast(text);
    }
  }

  /* ---------- خدمة البحث العامة ----------
     مفتاح واحد على السيرفر (settings/owner.ask_enabled). الصفحة بتقراه
     وبتقلبه، ومفيش أي مفتاح ولا سر هنا. */
  var searchOn = null;
  var searchErr = "";

  function renderSearch() {
    var chip = $("search-chip");
    var button = $("search-toggle");
    var meta = $("search-meta");
    if (!chip || !button || !meta) return;

    if (searchOn === null) {
      /* من غير جلسة: مفيش تحكم، والحالة نفسها مش معروفة.
         عضو مسجّل بس مش صاحب المنصة: الرسالة لازم تقول الحقيقة (403 owner_only). */
      chip.textContent = searchErr === "owner"
        ? "صاحب المنصة بس"
        : (searchErr === "no_session" ? "لازم تدخل حسابك" : "مش قادر أقرا الحالة");
      chip.className = "chip ghost";
      button.hidden = true;
      button.style.display = "none";
      button.disabled = true;
      meta.textContent = "";
      return;
    }

    chip.textContent = searchOn ? "مفتوحة" : "موقوفة";
    chip.className = "chip " + (searchOn ? "on" : "off");
    button.hidden = false;
    button.style.display = "";
    button.disabled = false;
    button.textContent = searchOn ? "وقّف الخدمة" : "شغّل الخدمة";
    button.className = "btn " + (searchOn ? "danger" : "primary");
    button.setAttribute("aria-checked", searchOn ? "false" : "true");
    meta.textContent = searchOn
      ? "مفتوحة للعالم الخارجي: حد ٢٠ سؤال في الساعة لكل IP، وسقف يومي للمنصة كلها."
      : "موقوفة: أي نداء بيرجع «الخدمة موقوفة مؤقتًا» من غير أي صرف.";
  }

  async function loadSearch() {
    try {
      var data = await api("/api/ask/status");
      searchOn = Boolean(data && data.enabled === true);
      searchErr = "";
    } catch (error) {
      searchOn = null;
      if (error && error.status === 403) searchErr = "owner";
      else if (error && error.message === "no_session") searchErr = "no_session";
      else searchErr = "other";
    }
    renderSearch();
  }

  async function doToggleSearch() {
    var button = $("search-toggle");
    var next = !searchOn;
    button.disabled = true;
    try {
      var res = await api("/api/ask/switch", { method: "POST", body: JSON.stringify({ enabled: next }) });
      searchOn = Boolean(res && res.enabled === true);
      renderSearch();
      toast(searchOn ? "الخدمة اشتغلت" : "الخدمة اتوقفت");
    } catch (error) {
      button.disabled = false;
      toast(error.message === "no_session" ? "سجّل دخولك من اللوحة الأول" : "مقدرتش أعدّل الحالة: " + error.message);
    }
  }

  function toggleSearch() {
    if (searchOn === null) return;
    /* الإيقاف بيأثر على الناس اللي بتستخدم الخدمة → تأكيد بضغطة تانية */
    if (searchOn) { arm($("search-toggle"), "متأكد؟ اضغط تاني", doToggleSearch); return; }
    doToggleSearch();
  }

  /* ---------- تحميل ---------- */
  async function load() {
    if (!sessionToken()) {
      banner("سجّل دخولك من اللوحة الأول، وبعدين ارجع للصفحة دي.", "err");
      $("agent-toggle").disabled = true;
      searchOn = null;
      renderSearch();
      return;
    }
    try {
      state = await api("/api/permissions");
      banner("", "");
      renderAgent();
      renderServices();
      renderGoogle();
      renderOAuth("x");
      renderOAuth("linkedin");
      loadSearch();
    } catch (error) {
      if (error.message === "no_session") {
        banner("الجلسة خلصت. سجّل دخولك من اللوحة وارجع.", "err");
      } else {
        banner("مقدرتش أجيب الحالة من السيرفر: " + error.message, "err");
      }
      searchOn = null;
      renderSearch();
    }
  }

  function fromQuery() {
    var params = new URLSearchParams(window.location.search);
    ["x", "linkedin"].forEach(function (service) {
      var result = params.get(service);
      if (!result) return;
      var name = OAUTH_LABELS[service] || service;
      if (result === "connected") banner(name + " اتوصل. التوكن محفوظ مشفّر على السيرفر.", "ok");
      else if (result === "cancelled") banner("الموافقة اتلغت. مفيش حاجة اتغيرت.", "");
      else if (result === "state") banner("الطلب مش معروف أو قديم. ابدأ الموافقة تاني.", "err");
      else banner("ربط " + name + " مكمّلش (" + result + "). جرّب تاني.", "err");
      window.history.replaceState(null, "", window.location.pathname);
    });
    var google = params.get("google");
    if (!google) return;
    if (google === "connected") banner("جوجل اتوصل. التوكنز على السيرفر.", "ok");
    else if (google === "cancelled") banner("الموافقة اتلغت. مفيش حاجة اتغيرت.", "");
    else if (google === "state") banner("الطلب مش معروف أو قديم. ابدأ الموافقة تاني.", "err");
    else banner("الربط مكمّلش (" + google + "). جرّب تاني.", "err");
    window.history.replaceState(null, "", window.location.pathname);
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("agent-toggle").addEventListener("click", toggleAgent);
    $("search-toggle").addEventListener("click", toggleSearch);
    $("google-form").addEventListener("submit", saveGoogle);
    ["x", "linkedin"].forEach(function (service) {
      var form = $(service + "-form");
      var start = $(service + "-start");
      if (form) form.addEventListener("submit", function (event) { saveOAuth(service, event); });
      if (start) start.addEventListener("click", function () { startOAuth(service, start); });
    });
    $("copy-uri").addEventListener("click", copyRedirect);
    fromQuery();
    load();
  });

  /* ---------- المفاتيح: حفظ + اختبار حقيقي ---------- */

  function keyRow(service) {
    var card = el("div", "service");
    var head = el("div", "service-head");
    head.appendChild(el("strong", null, service.name));
    var chip = el("span", "chip " + (service.connected ? "ok" : "ghost"), service.connected ? "متصل" : "مش متصل");
    head.appendChild(chip);
    card.appendChild(head);
    card.appendChild(el("p", "hint", service.what + " · " + service.tools + " أداة"));
    if (service.account) card.appendChild(el("p", "meta", "الحساب: " + service.account));

    var form = el("div", "form");
    (service.fields || []).forEach(function (field) {
      var label = el("label");
      label.appendChild(el("span", null, field.label + (field.required ? " *" : "")));
      var input = document.createElement("input");
      input.type = "password";
      input.autocomplete = "off";
      input.dataset.field = field.key;
      input.placeholder = service.connected ? "محفوظ — سيبه فاضي للاختبار" : (field.hint || "");
      label.appendChild(input);
      form.appendChild(label);
    });
    card.appendChild(form);

    var actions = el("div", "row-actions");
    var save = el("button", "btn", "احفظ واختبر");
    save.type = "button";
    var test = el("button", "btn ghost", "اختبر المحفوظ");
    test.type = "button";
    var remove = el("button", "btn danger", "امسح");
    remove.type = "button";
    actions.appendChild(save); actions.appendChild(test); actions.appendChild(remove);
    card.appendChild(actions);
    var status = el("p", "meta", service.last_error ? ("آخر اختبار: " + service.last_error) : (service.last_test ? ("آخر اختبار: " + service.last_test) : ""));
    card.appendChild(status);

    function values() {
      var out = {};
      form.querySelectorAll("input").forEach(function (input) { out[input.dataset.field] = input.value.trim(); });
      return out;
    }

    save.addEventListener("click", async function () {
      save.disabled = true;
      status.textContent = "بختبر المفتاح…";
      try {
        var res = await api("/api/permissions/keys/save", { method: "POST", body: JSON.stringify({ service: service.id, values: values() }) });
        status.textContent = "شغال" + (res.account ? " — " + res.account : "");
        chip.textContent = "متصل"; chip.className = "chip ok";
        form.querySelectorAll("input").forEach(function (input) { input.value = ""; });
        toast(service.name + ": اتصل");
      } catch (error) {
        var data = (error && error.data) || {};
        status.textContent = "مش شغال: " + String(data.message || data.error || "المفتاح مرفوض");
        chip.textContent = "مش متصل"; chip.className = "chip ghost";
      }
      save.disabled = false;
    });

    test.addEventListener("click", async function () {
      test.disabled = true;
      status.textContent = "بختبر المحفوظ…";
      try {
        var res = await api("/api/permissions/keys/test", { method: "POST", body: JSON.stringify({ service: service.id }) });
        status.textContent = "شغال" + (res.account ? " — " + res.account : "");
      } catch (error) {
        var data = (error && error.data) || {};
        status.textContent = "مش شغال: " + String(data.message || data.error || "المفتاح مرفوض");
      }
      test.disabled = false;
    });

    remove.addEventListener("click", async function () {
      try {
        await api("/api/permissions/keys/delete", { method: "POST", body: JSON.stringify({ service: service.id }) });
        chip.textContent = "مش متصل"; chip.className = "chip ghost";
        status.textContent = "اتمسح";
        toast(service.name + ": اتمسح");
      } catch (error) { toast("مش قادر أمسح — جرّب تاني"); }
    });

    return card;
  }

  async function renderKeys() {
    var box = $("keys");
    if (!box) return;
    var chip = $("keys-count");
    try {
      var data = await api("/api/permissions");
      var list = (data && data.keys) || [];
      box.innerHTML = "";
      list.forEach(function (service) { box.appendChild(keyRow(service)); });
      var connected = list.filter(function (s) { return s.connected; }).length;
      if (chip) chip.textContent = connected + " من " + list.length;
    } catch (error) {
      box.innerHTML = "";
      box.appendChild(el("p", "hint", "محتاج تسجيل دخول على المنصة عشان تشوف المفاتيح."));
      if (chip) chip.textContent = "—";
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderKeys);
  else renderKeys();
})();
