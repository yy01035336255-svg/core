(function () {
  "use strict";
  var KEY = null;
  function read(n, f) { try { var v = CoreTenant.get(n, null); return v == null ? f : v; } catch (e) { return f; } }
  function write(n, v) { try { CoreTenant.set(n, v); } catch (e) {} }
  function b64(buf) { var b = new Uint8Array(buf), s = ""; for (var i = 0; i < b.length; i += 1) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(s) { var raw = atob(s), b = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i += 1) b[i] = raw.charCodeAt(i); return b; }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function state() { var s = read("api.vault", null) || {}; if (!s.secrets) s.secrets = {}; return s; }
  function tools() { return read("api.tools", []); }
  function setTools(l) { write("api.tools", l); }

  function derive(pass, saltB64) {
    var enc = new TextEncoder();
    var salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    return crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: 150000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }).then(function (k) { KEY = k; return { key: k, salt: b64(salt) }; });
  }
  function encrypt(text) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, KEY, new TextEncoder().encode(String(text))).then(function (ct) {
      return { iv: b64(iv), ct: b64(ct) };
    });
  }
  function decrypt(entry) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(entry.iv) }, KEY, unb64(entry.ct)).then(function (pt) {
      return new TextDecoder().decode(pt);
    });
  }

  function headerRows() {
    return Array.prototype.slice.call(document.querySelectorAll("#ap-headers .ap-hdr"));
  }
  function collect() {
    var headers = {};
    headerRows().forEach(function (row) {
      var ins = row.querySelectorAll("input");
      var k = ins[0].value.trim(), v = ins[1].value.trim();
      if (k) headers[k] = v;
    });
    return {
      name: document.getElementById("ap-name").value.trim(),
      url: document.getElementById("ap-url").value.trim(),
      method: document.getElementById("ap-method").value,
      param: document.getElementById("ap-param").value.trim(),
      body: document.getElementById("ap-body").value.trim(),
      headers: headers
    };
  }
  function resolveSecrets(headers) {
    var jobs = Object.keys(headers).map(function (k) {
      var v = headers[k];
      var m = /^\{\{secret:([^}]+)\}\}$/.exec(v);
      if (!m) return Promise.resolve([k, v]);
      var s = state();
      var entry = s.secrets[m[1]];
      if (!entry) return Promise.resolve([k, "{{missing:" + m[1] + "}}"]);
      if (!KEY) return Promise.resolve([k, "{{locked:" + m[1] + "}}"]);
      return decrypt(entry).then(function (plain) { return [k, plain]; });
    });
    return Promise.all(jobs).then(function (pairs) {
      var out = {};
      pairs.forEach(function (p) { out[p[0]] = p[1]; });
      return out;
    });
  }

  function explain(err) {
    var msg = String((err && err.message) || err);
    if (/failed to fetch|networkerror/i.test(msg)) {
      return "الطلب ما وصلش. أشهر سبب: الـAPI مش مسامح إنك تناديه من المتصفح (CORS) — يعني محتاج وسيط صغير (سيرفر) يمرّر الطلب. جرّب تكتب اللينك في تاب جديد: لو فتح عادي، فالمشكلة CORS مش اللينك.";
    }
    if (/404/.test(msg)) return "الرابط مش موجود (404). راجع المسار حرف بحرف.";
    if (/401|403/.test(msg)) return "المفتاح مرفوض أو مش موجود. لو المفتاح في الخزنة، افتحها الأول.";
    return "حصل خطأ: " + msg;
  }

  function run(req, outEl, msgEl) {
    var url = req.url;
    if (req.param) url += (url.indexOf("?") > -1 ? "&" : "?") + req.param;
    if (!/^https?:\/\//i.test(url)) { msgEl.className = "ap-hint ap-hint--bad"; msgEl.textContent = "الرابط لازم يبدأ بـhttps://"; return; }
    var t0 = performance.now();
    msgEl.className = "ap-hint";
    msgEl.textContent = "بينفّذ الطلب…";
    resolveSecrets(req.headers).then(function (headers) {
      var opts = { method: req.method, headers: headers, cache: "no-store" };
      if (req.body && req.method !== "GET") opts.body = req.body;
      return fetch(url, opts);
    }).then(function (res) {
      var ms = Math.round(performance.now() - t0);
      return res.text().then(function (text) {
        var pretty = text;
        try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (e) {}
        outEl.hidden = false;
        outEl.textContent = "HTTP " + res.status + " · " + ms + " مللي · " + (text.length) + " حرف\n\n" + pretty.slice(0, 4000);
        msgEl.className = res.ok ? "ap-hint ap-hint--ok" : "ap-hint ap-hint--bad";
        msgEl.textContent = res.ok ? ("نجح — " + res.status + " في " + ms + " مللي") : ("السيرفر رد بـ" + res.status + " — شوف الرد تحت");
      });
    }).catch(function (e) {
      outEl.hidden = true;
      msgEl.className = "ap-hint ap-hint--bad";
      msgEl.textContent = explain(e);
    });
  }

  function renderTools() {
    var list = tools();
    var el = document.getElementById("ap-list");
    if (!list.length) { el.innerHTML = '<p class="ap-hint">لسه مفيش أدوات محفوظة.</p>'; return; }
    el.innerHTML = list.map(function (t, i) {
      return '<div class="ap-tool"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">' +
        '<b>' + esc(t.name) + '</b><span class="ap-chip">' + esc(t.method) + '</span></div>' +
        '<p class="ap-hint" dir="ltr" style="text-align:left;margin:6px 0 8px">' + esc(t.url) + (t.param ? "?" + esc(t.param) : "") + '</p>' +
        '<div class="ap-row" style="margin:0"><button class="ap-btn ap-btn--sm" type="button" data-run="' + i + '">نفّذ</button>' +
        '<button class="ap-btn ap-btn--g ap-btn--sm" type="button" data-del="' + i + '">امسح</button></div>' +
        '<pre class="ap-out" id="ap-tout-' + i + '" hidden></pre></div>';
    }).join("");
    el.querySelectorAll("[data-run]").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = tools()[Number(b.getAttribute("data-run"))];
        var out = document.getElementById("ap-tout-" + b.getAttribute("data-run"));
        var msg = document.getElementById("ap-msg");
        run(t, out, msg);
      });
    });
    el.querySelectorAll("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var l = tools(); l.splice(Number(b.getAttribute("data-del")), 1); setTools(l); renderTools();
      });
    });
  }

  function renderSecrets() {
    var s = state();
    var names = Object.keys(s.secrets || {});
    var el = document.getElementById("ap-sec-list");
    el.innerHTML = names.length ? names.map(function (n) {
      return '<div class="ap-hdr"><input class="ap-in" value="' + esc(n) + '" readonly dir="ltr" style="text-align:left"><button class="ap-btn ap-btn--g ap-btn--sm" type="button" data-secdel="' + esc(n) + '">امسح</button></div>';
    }).join("") : '<p class="ap-hint">مفيش مفاتيح محفوظة.</p>';
    el.querySelectorAll("[data-secdel]").forEach(function (b) {
      b.addEventListener("click", function () {
        var st = state();
        delete st.secrets[b.getAttribute("data-secdel")];
        write("api.vault", st);
        renderSecrets();
      });
    });
  }

  document.getElementById("ap-unlock").addEventListener("click", function () {
    var pass = document.getElementById("ap-pass").value;
    var stEl = document.getElementById("ap-vault-state");
    if (pass.length < 6) { stEl.className = "ap-hint ap-hint--bad"; stEl.textContent = "كلمة السر ٦ حروف على الأقل."; return; }
    var s = state();
    derive(pass, s.salt).then(function (res) {
      var st = state();
      if (!st.salt) { st.salt = res.salt; write("api.vault", st); }
      stEl.className = "ap-hint ap-hint--ok";
      stEl.textContent = "الخزنة مفتوحة — المفاتيح جاهزة للاستخدام.";
      renderSecrets();
    }).catch(function (e) { stEl.className = "ap-hint ap-hint--bad"; stEl.textContent = "مش قادر أفتح: " + e.message; });
  });
  document.getElementById("ap-lock").addEventListener("click", function () {
    KEY = null;
    document.getElementById("ap-pass").value = "";
    var el = document.getElementById("ap-vault-state");
    el.className = "ap-hint";
    el.textContent = "الخزنة مقفولة.";
  });
  document.getElementById("ap-addh").addEventListener("click", function () {
    var row = document.createElement("div");
    row.className = "ap-hdr";
    row.innerHTML = '<input class="ap-in" placeholder="اسم الهيدر" dir="ltr" style="text-align:left"><input class="ap-in" placeholder="القيمة — أو {{secret:اسم المفتاح}}" dir="ltr" style="text-align:left">';
    document.getElementById("ap-headers").appendChild(row);
  });
  document.getElementById("ap-test").addEventListener("click", function () {
    run(collect(), document.getElementById("ap-out"), document.getElementById("ap-msg"));
  });
  document.getElementById("ap-save").addEventListener("click", function () {
    var req = collect();
    var msg = document.getElementById("ap-msg");
    if (!req.name || !req.url) { msg.className = "ap-hint ap-hint--bad"; msg.textContent = "الاسم والرابط مطلوبين."; return; }
    var list = tools();
    list.push(req);
    setTools(list);
    renderTools();
    msg.className = "ap-hint ap-hint--ok";
    msg.textContent = "اتحفظت كأداة — هتلاقيها تحت، وتقدر تنفّذها بضغطة.";
  });
  document.getElementById("ap-sec-add").addEventListener("click", function () {
    var name = document.getElementById("ap-sec-name").value.trim();
    var val = document.getElementById("ap-sec-val").value;
    var msg = document.getElementById("ap-sec-msg");
    if (!KEY) { msg.className = "ap-hint ap-hint--bad"; msg.textContent = "افتح الخزنة الأول."; return; }
    if (!name || !val) { msg.className = "ap-hint ap-hint--bad"; msg.textContent = "اكتب اسم المفتاح وقيمته."; return; }
    encrypt(val).then(function (enc) {
      var st = state();
      st.secrets[name] = enc;
      write("api.vault", st);
      document.getElementById("ap-sec-name").value = "";
      document.getElementById("ap-sec-val").value = "";
      msg.className = "ap-hint ap-hint--ok";
      msg.textContent = "اتحفظ مشفّر. استخدمه في الهيدر كده: {{secret:" + name + "}}";
      renderSecrets();
    });
  });

  renderTools();
  renderSecrets();
  if (window.CoreShell) CoreShell.mount({ name: "APIs", logo: "../shared/logo.svg", hub: "../hub/" });
})();
