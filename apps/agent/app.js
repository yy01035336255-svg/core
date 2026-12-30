(function () {
  "use strict";
  var FB = {
    apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
    authDomain: "youssef-core.firebaseapp.com",
    projectId: "youssef-core",
    storageBucket: "youssef-core.firebasestorage.app",
    messagingSenderId: "534401738647",
    appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
  };
  var SESSION_KEY = "core.auth.session";
  var PROJECT = FB.projectId;
  var BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }
  function writeSession(s) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
  }
  function token() {
    var s = readSession();
    return (s && s.token) || "";
  }

  /* Firestore REST — طبقة صغيرة بتستخدمها وحدة القناة */
  function toValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === "boolean") return { booleanValue: v };
    if (typeof v === "number") return { doubleValue: v };
    if (typeof v === "object") return { mapValue: { fields: toFields(v) } };
    return { stringValue: String(v) };
  }
  function toFields(obj) {
    var f = {};
    Object.keys(obj || {}).forEach(function (k) { f[k] = toValue(obj[k]); });
    return f;
  }
  function fromFields(fields) {
    var o = {};
    Object.keys(fields || {}).forEach(function (k) {
      var v = fields[k];
      o[k] = v.stringValue !== undefined ? v.stringValue
        : v.booleanValue !== undefined ? v.booleanValue
        : v.doubleValue !== undefined ? v.doubleValue
        : v.integerValue !== undefined ? Number(v.integerValue)
        : v.nullValue !== undefined ? null
        : v.mapValue ? fromFields(v.mapValue.fields) : null;
    });
    return o;
  }
  async function api(path, opts) {
    var t = token();
    if (!t) throw new Error("محتاج تسجيل دخول الأول");
    var res = await fetch(BASE + path, Object.assign({
      headers: { "Authorization": "Bearer " + t, "Content-Type": "application/json" }
    }, opts || {}));
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error((body.error && body.error.message) || ("HTTP " + res.status));
    return body;
  }

  window.YC = window.YC || {};
  window.YC_CONFIG = { firebase: FB };
  window.YC.fb = {
    ready: function () { return !!token(); },
    user: function () { var s = readSession(); return s ? { uid: s.uid || "", email: s.email || "" } : null; },
    setDoc: async function (col, id, data) {
      await api("/" + col + "/" + id + "?updateMask.fieldPaths=" + Object.keys(data).join("&updateMask.fieldPaths="), {
        method: "PATCH",
        body: JSON.stringify({ fields: toFields(data) })
      });
      return true;
    },
    list: async function (col, max) {
      var body = await api("/" + col + "?pageSize=" + (max || 200));
      var out = (body.documents || []).map(function (d) {
        var row = fromFields(d.fields);
        row._id = (d.name || "").split("/").pop();
        return row;
      });
      return out;
    },
    getDoc: async function (col, id) {
      var body = await api("/" + col + "/" + id);
      return fromFields(body.fields);
    }
  };

  var msg = document.getElementById("msg");
  var loginBox = document.getElementById("login");
  var who = document.getElementById("who");
  var cardHost = document.getElementById("card");

  function say(text) { msg.textContent = text || ""; }

  async function signIn(email, password) {
    var res = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(FB.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var m = (body.error && body.error.message) || ("HTTP " + res.status);
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(m)) m = "الإيميل أو الباسورد غلط";
      throw new Error(m);
    }
    writeSession({
      mode: "firebase", email: email, uid: body.localId || "",
      token: body.idToken || "", refresh: body.refreshToken || "",
      at: new Date().toISOString()
    });
    return body;
  }

  function loadQueue() {
    var s = document.createElement("script");
    s.src = "../../assets/a11y-queue.js?v=" + Date.now();
    s.onload = function () { mountCard(); };
    s.onerror = function () { say("مش قادر أحمّل وحدة القناة (assets/a11y-queue.js)."); };
    document.body.appendChild(s);
  }

  function mountCard() {
    if (!window.A11yQueue || !window.A11yQueue.mount) return;
    if (cardHost.getAttribute("data-mounted") === "1") return;
    cardHost.setAttribute("data-mounted", "1");
    var box = document.createElement("div");
    box.style.cssText = "background:#fff;border-radius:16px;padding:16px;margin-top:8px;text-align:right;direction:rtl";
    var head = document.createElement("h3");
    head.textContent = "قناة أوامر الوصولية";
    head.style.cssText = "margin:0 0 6px;font-size:17px;color:#0F172A";
    var note = document.createElement("p");
    note.textContent = "أوامر بتروح للتابلت على Firestore — بسر الجهاز، والمتصفح عمره ما بيشوف السر.";
    note.style.cssText = "margin:0 0 12px;font-size:12.5px;color:#64748B";
    var host = document.createElement("div");
    box.appendChild(head); box.appendChild(note); box.appendChild(host);
    cardHost.appendChild(box);
    window.A11yQueue.mount(host);
  }

  function enter(session) {
    loginBox.classList.add("hidden");
    who.classList.remove("hidden");
    who.textContent = "داخل بحساب ";
    var em = document.createElement("b");
    em.textContent = session.email || "";
    who.appendChild(em);
    loadQueue();
  }

  document.getElementById("go").addEventListener("click", async function () {
    var email = (document.getElementById("em").value || "").trim();
    var pass = document.getElementById("pw").value || "";
    if (!email || pass.length < 6) { say("اكتب الإيميل والباسورد."); return; }
    say("بدخّل…");
    try {
      var body = await signIn(email, pass);
      say("");
      enter({ email: email, uid: body.localId });
    } catch (e) {
      say("مش قادر أدخّلك: " + (e && e.message ? e.message : "خطأ"));
    }
  });

  var s = readSession();
  if (s && s.token) enter(s);
  else loadQueue();
})();
