/* ============================================================
   بوابة الأداة — بتمنع فتح صفحة موقوفة بالمسار
   ------------------------------------------------------------
   الاستخدام في أي صفحة (في <head>):
     <script src="../shared/tool-gate.js" data-tool="page-academy" data-name="الأكاديمية"></script>
   بتقرا نفس حالة اللوحة (core.switches.v1) من نفس الأصل، ولو الأداة
   موقوفة أو المفتاح الرئيسي مقفول، بتعرض رسالة «الأداة موقوفة» في طبقة
   فوق كل حاجة — فوق بوابة الدخول كمان — بزرار يرجع للوحة.
   ============================================================ */
(function (root) {
  "use strict";
  var doc = root.document;
  var me = doc.currentScript;
  var id = me && me.getAttribute ? me.getAttribute("data-tool") : "";
  if (!id) return;
  var KEY = "core.switches.v1";

  function state() {
    try { return JSON.parse(root.localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; }
  }
  function isOff() {
    var st = state();
    if (st.master === false) return true;
    return (st.tools || {})[id] === false;
  }
  if (!isOff()) return;

  /* نخفي الصفحة فورًا قبل ما ترسم (الطبقة بتظهر فوقها بعد كده) */
  var st = doc.createElement("style");
  st.textContent = "html.tool-gated body{visibility:hidden !important}";
  (doc.head || doc.documentElement).appendChild(st);
  doc.documentElement.classList.add("tool-gated");

  function base() {
    var src = (me && me.src) || "";
    var i = src.indexOf("shared/tool-gate.js");
    return i > -1 ? src.slice(0, i) : "";
  }
  function name() {
    var given = me && me.getAttribute ? me.getAttribute("data-name") : "";
    if (given) return given;
    var list = root.CORE_TOOLS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return "";
  }

  function show() {
    if (doc.getElementById("tool-gate-screen")) return;
    var wrap = doc.createElement("div");
    wrap.id = "tool-gate-screen";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.style.cssText = "position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;" +
      "justify-content:center;padding:20px;background:#fffdf7;font-family:inherit;visibility:visible";
    var card = doc.createElement("div");
    card.style.cssText = "width:100%;max-width:420px;background:#fffaee;border:1px solid #eee0b8;" +
      "border-radius:14px;padding:20px;color:#2b2617;text-align:start";
    var h = doc.createElement("h1");
    h.textContent = "الأداة موقوفة";
    h.style.cssText = "margin:0 0 8px;font-size:18px;font-weight:800;color:#2b2617";
    var p = doc.createElement("p");
    var n = name();
    p.textContent = (n ? "«" + n + "»" : "الصفحة دي") + " متوقفة من مفاتيح الأدوات. شغّلها من اللوحة عشان تفتح.";
    p.style.cssText = "margin:0 0 16px;font-size:13.5px;line-height:1.85;color:#4a432f";
    var a = doc.createElement("a");
    a.href = base() + "index.html";
    a.textContent = "افتح اللوحة";
    a.style.cssText = "display:inline-block;background:#111111;color:#fffdf7;border-radius:10px;" +
      "padding:10px 18px;text-decoration:none;font-weight:800;font-size:14px";
    card.appendChild(h); card.appendChild(p); card.appendChild(a);
    wrap.appendChild(card);
    /* برّه body: كده إخفاء الصفحة أو بوابة الدخول مايخفيوهاش */
    (doc.documentElement || doc.body).appendChild(wrap);
    try {
      doc.documentElement.classList.remove("tool-gated");
      doc.documentElement.style.overflow = "hidden";
      if (doc.body) doc.body.style.visibility = "hidden";
    } catch (e) {}
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", show);
  else show();
})(typeof window !== "undefined" ? window : this);
