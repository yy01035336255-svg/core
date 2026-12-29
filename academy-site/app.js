/* ============================================================
   محتوى الأكاديمية — صفحة التعديل (v2)
   ------------------------------------------------------------
   • الافتراضي: academy/content/ui.json (نفس اللي الشاشات بتقراه)
   • اللي بيتحفظ من هنا بيوصل من الـWorker ويغلب الملف لكل المستخدمين
   • الحفظ بيفرّق: بيبعت اللي اتغيّر بس، عشان أي خانة جديدة في ui.json
     تظهر بقيمتها الافتراضية من غير ما تتدفن تحت نسخة قديمة
   • الكتابة بتوكن صاحب المنصة بس — السيرفر هو اللي بيرفض أي حد تاني
   ============================================================ */
(function () {
  "use strict";

  var CFG = (window.YC_CONFIG && window.YC_CONFIG.firebase) || {};
  var KEY = CFG.apiKey || "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c";
  var WORKER = "https://core.yy01035336255.workers.dev";
  var API = WORKER + "/api/academy/site";
  var DASH_KEY = "core.auth.session";
  var OWN_KEY = "academy.site.session.v1";
  var DEFAULTS_URL = "../academy/content/ui.json";
  var MAX_B64 = 860000;

  var defaults = null;
  var model = null;
  var dirty = {};
  var version = "";

  var LABELS = {
    brand: "الهوية (الاسم واللوجو)",
    tabs: "الشريط السفلي",
    home: "الرئيسية",
    sections: "الأقسام",
    fav: "المفضلة",
    account: "حسابي",
    info: "شاشات المعلومات",
    hero: "الهيرو",
    tiles: "المربعات الأربعة",
    row: "صف الاختبارات",
    banner: "اللافتة",
    menu: "القائمة",
    groups: "الأقسام",
    lessonsCard: "كارت دروسـي",
    title: "العنوان",
    sub: "السطر الصغير",
    label: "النص",
    name: "الاسم",
    tagline: "السطر تحت الاسم",
    icon: "الأيقونة",
    image: "الصورة",
    logo: "اللوجو",
    cta: "نص الزر",
    href: "الرابط",
    id: "المعرّف",
    paths: "المسارات",
    body: "النصوص",
    empty: "نص إنها فاضية",
    emptyTitle: "عنوان الحالة الفاضية",
    emptySub: "السطر تحت العنوان",
    notifications: "الإشعارات",
    help: "المساعدة والدعم",
    about: "عن الأكاديمية",
    action: "الأمر"
  };

  var IMAGE_KEYS = { image: 1, logo: 1, photo: 1, cover: 1, src: 1, avatar: 1 };

  var $ = function (id) { return document.getElementById(id); };

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function toast(text, tone) {
    var el = $("toast");
    if (!el) return;
    el.textContent = text || "";
    el.className = "toast" + (tone ? " " + tone : "");
    el.hidden = !text;
    clearTimeout(toast.t);
    if (text) toast.t = setTimeout(function () { el.hidden = true; }, 3400);
  }

  function state(text, tone) {
    var el = $("state");
    if (!el) return;
    el.textContent = text || "";
    el.className = "state" + (tone ? " " + tone : "");
  }

  /* ---------- أدوات الشجرة ---------- */
  function clone(v) { return JSON.parse(JSON.stringify(v == null ? null : v)); }

  function isPlain(v) { return v && typeof v === "object" && !Array.isArray(v); }

  function merge(base, over) {
    if (over == null) return base;
    if (!isPlain(over)) return over;
    var out = isPlain(base) ? clone(base) : {};
    Object.keys(over).forEach(function (k) {
      var v = over[k];
      if (v === "" || v == null) return;
      out[k] = isPlain(v) ? merge(out[k], v) : v;
    });
    return out;
  }

  function getPath(root, path) {
    var parts = String(path).split(".");
    var cur = root;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setPath(root, path, value) {
    var parts = String(path).split(".");
    var cur = root;
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      if (!isPlain(cur[k]) && !Array.isArray(cur[k])) cur[k] = {};
      cur = cur[k];
    }
    cur[parts[parts.length - 1]] = value;
  }

  /* الفرق بين الموديل والافتراضي — ده اللي بيتبعت للسيرفر */
  function diff(base, next) {
    if (Array.isArray(next)) {
      if (JSON.stringify(base) === JSON.stringify(next)) return null;
      return clone(next);
    }
    if (isPlain(next)) {
      var out = {};
      var any = false;
      Object.keys(next).forEach(function (k) {
        var d = diff(isPlain(base) ? base[k] : undefined, next[k]);
        if (d !== null) { out[k] = d; any = true; }
      });
      return any ? out : null;
    }
    if (next === base) return null;
    if (next === "" && (base === undefined || base === "")) return null;
    return next;
  }

  /* ---------- الجلسة ---------- */
  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }

  function session() {
    var s = readJson(DASH_KEY);
    if (s && s.token) return s;
    return readJson(OWN_KEY);
  }

  function saveSession(obj) {
    try { localStorage.setItem(OWN_KEY, JSON.stringify(obj)); } catch (e) {}
  }

  function expOf(jwt) {
    try {
      var body = String(jwt).split(".")[1] || "";
      body = body.replace(/-/g, "+").replace(/_/g, "/");
      var pad = body.length % 4 ? "=".repeat(4 - (body.length % 4)) : "";
      var data = JSON.parse(decodeURIComponent(escape(atob(body + pad))));
      return Number(data.exp || 0) * 1000;
    } catch (e) { return 0; }
  }

  function refreshToken(s) {
    if (!s || !s.refresh) return Promise.resolve("");
    return fetch("https://securetoken.googleapis.com/v1/token?key=" + KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "refresh_token", refresh_token: s.refresh })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.id_token) return "";
      var next = { token: d.id_token, refresh: d.refresh_token || s.refresh, email: s.email || "", at: Date.now(), mode: "firebase" };
      saveSession(next);
      return next.token;
    }).catch(function () { return ""; });
  }

  function ensureToken() {
    var s = session();
    if (!s || !s.token) return Promise.resolve("");
    if (expOf(s.token) - 60000 > Date.now()) return Promise.resolve(s.token);
    return refreshToken(s);
  }

  function apiCall(action, body, method) {
    return ensureToken().then(function (tok) {
      if (!tok) throw new Error("sign_in_required");
      return fetch(WORKER + "/api/academy/" + action, {
        method: method || "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + tok },
        body: body ? JSON.stringify(body) : undefined
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data || {} };
      });
    });
  }

  /* ---------- التحميل ---------- */
  function loadDefaults() {
    return fetch(DEFAULTS_URL + "?v=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (doc) { defaults = (doc && typeof doc === "object") ? doc : {}; })
      .catch(function () { defaults = {}; });
  }

  function loadServer() {
    return fetch(API + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (doc) {
        version = String((doc && doc.version) || "");
        var over = (doc && doc.ui) || {};
        model = merge(defaults, over);
      })
      .catch(function () { model = clone(defaults); });
  }

  /* ---------- الرسم ---------- */
  function labelOf(key, fallback) {
    return LABELS[key] || fallback || key;
  }

  function looksImage(key, value) {
    if (IMAGE_KEYS[key]) return true;
    return /\.(png|jpe?g|webp|svg|gif)$/i.test(String(value || ""));
  }

  function imgUrl(value) {
    var v = String(value || "");
    if (!v) return "";
    if (/^https?:\/\//i.test(v)) return v;
    if (v.charAt(0) === "/") return WORKER + v;
    return "../academy/" + v;
  }

  function fieldHtml(path, key, value) {
    var def = getPath(defaults, path);
    var changed = dirty[path];
    if (looksImage(key, value)) {
      var url = imgUrl(value);
      return '<div class="imgfield' + (changed ? " dirty" : "") + '">' +
        '<div class="head"><b>' + esc(labelOf(key)) + "</b>" +
        (value !== def ? '<span class="hint">الأصلية: ' + esc(String(def || "")) + "</span>" : "") +
        "</div>" +
        '<div class="body">' +
        '<div class="thumb" style="' + (url ? "background-image:url('" + esc(url) + "')" : "") + '">' + (url ? "" : "مفيش صورة") + "</div>" +
        '<div class="actions">' +
        '<label class="btn small ghost">اختار صورة<input type="file" accept="image/*" hidden data-pick="' + esc(path) + '"></label>' +
        (value !== def ? '<button type="button" class="btn small ghost" data-reset="' + esc(path) + '">رجّع الأصلية</button>' : "") +
        "</div></div>" +
        '<div class="path">' + esc(String(value || "(فاضية)")) + "</div>" +
        "</div>";
    }
    var text = value == null ? "" : String(value);
    var long = text.length > 60 || text.indexOf("\n") > -1 || String(def || "").length > 60;
    var html = '<label class="field' + (changed ? " dirty" : "") + '">' +
      "<span>" + esc(labelOf(key)) + "</span>";
    if (long) {
      html += '<textarea rows="2" data-path="' + esc(path) + '">' + esc(text) + "</textarea>";
    } else {
      html += '<input type="text" data-path="' + esc(path) + '" value="' + esc(text) + '">';
    }
    if (value !== def && def !== undefined) html += '<div class="def">الأصلي: ' + esc(String(def)) + "</div>";
    return html + "</label>";
  }

  function nodeHtml(path, key, value) {
    if (Array.isArray(value)) {
      var html = '<div class="group"><h2>' + esc(labelOf(key)) + "</h2>";
      if (!value.length) return html + '<p class="loading">مفيش عناصر.</p></div>';
      value.forEach(function (item, idx) {
        var ipath = path + "." + idx;
        if (isPlain(item)) {
          var head = item.title || item.label || item.name || item.id || ("#" + (idx + 1));
          html += '<div class="item"><h3>' + esc(String(head)) + "</h3>";
          Object.keys(item).forEach(function (k) {
            if (k === "id" && !LABELS.id) return;
            html += nodeHtml(ipath + "." + k, k, item[k]);
          });
          html += "</div>";
        } else {
          html += fieldHtml(ipath, key, item);
        }
      });
      return html + "</div>";
    }
    if (isPlain(value)) {
      var h = "";
      var keys = Object.keys(value);
      var onlyFields = keys.every(function (k) { return !isPlain(value[k]) && !Array.isArray(value[k]); });
      if (!onlyFields) h += '<div class="group"><h2>' + esc(labelOf(key)) + "</h2>";
      keys.forEach(function (k) {
        var v = value[k];
        var p = path ? path + "." + k : k;
        if (isPlain(v) || Array.isArray(v)) h += nodeHtml(p, k, v);
        else h += fieldHtml(p, k, v);
      });
      if (!onlyFields) h += "</div>";
      return h;
    }
    return fieldHtml(path, key, value);
  }

  function render() {
    var app = $("app");
    if (!app) return;
    if (!model) {
      app.innerHTML = '<p class="loading">ملف المحتوى مش بيتحمّل — جرّب تحديث الصفحة.</p>';
      return;
    }
    var html = "";
    Object.keys(model).forEach(function (k) {
      var v = model[k];
      if (k === "v" || k === "updated" || k === "note") return;
      var id = "g-" + k;
      if (isPlain(v) || Array.isArray(v)) {
        html += '<section id="' + esc(id) + '">' + nodeHtml(k, k, v) + "</section>";
      } else {
        html += '<section id="' + esc(id) + '"><div class="group"><h2>' + esc(labelOf(k)) + "</h2>" + fieldHtml(k, k, v) + "</div></section>";
      }
    });
    app.innerHTML = html;
    bind();
    paintChips();
    paintDirty();
  }

  function bind() {
    var inputs = document.querySelectorAll("[data-path]");
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener("input", function () {
        var path = this.getAttribute("data-path");
        setPath(model, path, this.value);
        dirty[path] = true;
        var box = this.closest(".field");
        if (box) box.className = "field dirty";
        paintDirty();
      });
    }
    var picks = document.querySelectorAll("[data-pick]");
    for (var p = 0; p < picks.length; p++) {
      picks[p].addEventListener("change", function () {
        var path = this.getAttribute("data-pick");
        var file = this.files && this.files[0];
        this.value = "";
        if (file) upload(path, file);
      });
    }
    var resets = document.querySelectorAll("[data-reset]");
    for (var r = 0; r < resets.length; r++) {
      resets[r].addEventListener("click", function () {
        var path = this.getAttribute("data-reset");
        setPath(model, path, getPath(defaults, path));
        delete dirty[path];
        render();
      });
    }
  }

  function paintChips() {
    var box = $("chips");
    if (!box || !model) return;
    var keys = Object.keys(model).filter(function (k) { return k !== "v" && k !== "updated" && k !== "note"; });
    var html = "";
    keys.forEach(function (k, idx) {
      html += '<button type="button" class="chip' + (idx === 0 ? " on" : "") + '" data-g="' + esc(k) + '">' + esc(labelOf(k)) + "</button>";
    });
    box.innerHTML = html;
    var chips = box.querySelectorAll(".chip");
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener("click", function () {
        for (var j = 0; j < chips.length; j++) chips[j].className = "chip";
        this.className = "chip on";
        var target = document.getElementById("g-" + this.getAttribute("data-g"));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function countDirty() {
    return Object.keys(dirty).filter(function (k) { return dirty[k]; }).length;
  }

  function paintDirty() {
    var n = countDirty();
    var bar = $("savebar");
    var txt = $("savebar-text");
    if (txt) txt.textContent = n ? "فيه " + n + " تغيير لسه ما اتحفظش" : "كله محفوظ";
    if (bar) bar.hidden = n === 0;
    var s1 = $("save");
    if (s1) s1.disabled = n === 0;
  }

  /* ---------- الحفظ ---------- */
  function save() {
    var payload = diff(defaults, model) || {};
    if (!Object.keys(payload).length) {
      toast("مفيش تغييرات تتحفظ.", "ok");
      return Promise.resolve(false);
    }
    state("بنحفظ…");
    return apiCall("save-site", { ui: payload }).then(function (res) {
      if (!res.ok) {
        var code = res.data && res.data.error ? String(res.data.error) : ("HTTP " + res.status);
        state("فشل الحفظ", "bad");
        toast(code === "forbidden" ? "الحساب ده مش صاحب المنصة — السيرفر رفض الحفظ." : "الحفظ فشل: " + code, "bad");
        return false;
      }
      version = String(res.data.version || "");
      dirty = {};
      state("اتحفظ " + new Date().toLocaleTimeString("ar-EG") + " · نسخة " + version, "ok");
      toast("اتحفظ — التغيير ظاهر لكل المستخدمين ✓", "ok");
      return true;
    }, function (e) {
      state("مفيش اتصال", "bad");
      toast(e && e.message === "sign_in_required" ? "لازم تسجّل دخول تاني." : "الحفظ فشل — جرّب تاني.", "bad");
      return false;
    }).then(function (ok) {
      paintDirty();
      return ok;
    });
  }

  /* ---------- الصور ---------- */
  function shrink(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || 1, h = img.naturalHeight || 1;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement("canvas");
        c.width = cw; c.height = ch;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        var q = 0.86;
        var data = c.toDataURL("image/jpeg", q).split(",")[1] || "";
        while (data.length > MAX_B64 && q > 0.45) {
          q -= 0.12;
          data = c.toDataURL("image/jpeg", q).split(",")[1] || "";
        }
        resolve({ mime: "image/jpeg", data: data, w: cw, h: ch });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("image_read_failed"));
      };
      img.src = url;
    });
  }

  function storageKey(path) {
    return String(path).replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "image";
  }

  function upload(path, file) {
    var maxSide = /logo/i.test(path) ? 512 : 1280;
    state("بنجهّز الصورة…");
    shrink(file, maxSide).then(function (img) {
      state("بنرفع الصورة…");
      return apiCall("save-image", { key: storageKey(path), mime: img.mime, data: img.data }).then(function (res) {
        if (!res.ok) {
          var code = res.data && res.data.error ? String(res.data.error) : ("HTTP " + res.status);
          state("الرفع فشل", "bad");
          toast("الصورة ما اترفعتش: " + code, "bad");
          return false;
        }
        setPath(model, path, String(res.data.url || ""));
        dirty[path] = true;
        render();
        toast("الصورة اترفعت (" + Math.round(img.data.length / 1024) + " ك.ب) — بنحفظها دلوقتي", "ok");
        return save();
      });
    }).catch(function () {
      state("الصورة مش مقروءة", "bad");
      toast("مش عارف أقرا الصورة دي — جرّب صورة تانية.", "bad");
    });
  }

  /* ---------- الدخول ---------- */
  function showAuth(on) {
    var el = $("auth");
    if (el) el.hidden = !on;
  }

  function signIn() {
    var emailEl = $("au-email"), passEl = $("au-pass"), errEl = $("au-err");
    var em = String((emailEl && emailEl.value) || "").trim();
    var pw = String((passEl && passEl.value) || "");
    if (errEl) errEl.textContent = "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { if (errEl) errEl.textContent = "اكتب إيميل مظبوط."; return; }
    if (pw.length < 6) { if (errEl) errEl.textContent = "كلمة السر لازم ٦ حروف أو أكتر."; return; }
    fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: em, password: pw, returnSecureToken: true })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.idToken) {
        if (errEl) errEl.textContent = "الإيميل أو كلمة السر غلط.";
        return;
      }
      saveSession({ token: d.idToken, refresh: d.refreshToken || "", email: String(d.email || em).toLowerCase(), at: Date.now(), mode: "firebase" });
      showAuth(false);
      boot();
    }).catch(function () {
      if (errEl) errEl.textContent = "مفيش اتصال — جرّب تاني.";
    });
  }

  /* ---------- التشغيل ---------- */
  function boot() {
    ensureToken().then(function (tok) {
      if (!tok) { showAuth(true); state("محتاج تسجيل دخول", "bad"); return; }
      apiCall("me", null, "GET").then(function (res) {
        if (res.status === 401) { showAuth(true); state("محتاج تسجيل دخول", "bad"); return; }
        var user = (res.data && res.data.user) || {};
        var isOwner = String(user.role || "") === "owner";
        var who = $("who");
        if (who) who.textContent = (user.email || "حساب") + (isOwner ? " · صاحب المنصة" : " · " + (user.role || ""));
        if (!isOwner) {
          showAuth(true);
          var err = $("au-err");
          if (err) err.textContent = "الحساب ده مش صاحب المنصة. سجّل دخول بحساب صاحب المنصة.";
          state("مش صاحب المنصة", "bad");
          return;
        }
        showAuth(false);
        loadDefaults().then(loadServer).then(function () {
          render();
          var n = document.querySelectorAll("[data-path]").length;
          state(n + " خانة قابلة للتعديل" + (version ? " · نسخة " + version : ""), "ok");
        });
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var s1 = $("save"), s2 = $("save2");
    if (s1) s1.addEventListener("click", save);
    if (s2) s2.addEventListener("click", save);
    var go = $("au-go");
    if (go) go.addEventListener("click", signIn);
    var pass = $("au-pass");
    if (pass) pass.addEventListener("keydown", function (e) { if (e.key === "Enter") signIn(); });
    window.addEventListener("beforeunload", function (e) {
      if (countDirty()) { e.preventDefault(); e.returnValue = ""; }
    });
    boot();
  });
})();
