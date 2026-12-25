/* ============================================================
   مستر يوسف — الجولة التعريفية (أول مرة بس)
   ------------------------------------------------------------
   تلات خطوات بسيطة: البرامج، المحادثة، والفلوس.
   بتظهر مرة واحدة وتتحفظ علامتها، وتقدر تفتحها تاني من أي وقت.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var FLAG = "core.onboarded.v1";

  var STEPS = [
    { title: "١) البرامج", text: "من ☰ فوق هتلاقي كل برامجك: المخزون، الفواتير، الحسابات، الملفات. كل برنامج بمفتاح تشغيل/إيقاف." },
    { title: "٢) المحادثة", text: "اكتب أمر عادي زي «ضيف صنف سكر 6 كيلو 40» أو «دوّر على فلفل» — بيتنفّذ على جهازك من غير أي موديل." },
    { title: "٣) الفلوس", text: "أي فاتورة بتخصم من المخزون وبتتسجل على العميل، ولو آجلة بتتحول دين في دفتر الديون. ولوحة النهاردة فوق بتجمع كل ده." }
  ];

  function seen() {
    try { return localStorage.getItem(FLAG) === "1"; } catch (e) { return true; }
  }

  function markSeen() {
    try { localStorage.setItem(FLAG, "1"); } catch (e) {}
  }

  function render(index, host) {
    var step = STEPS[index];
    host.innerHTML = "";
    var card = document.createElement("div");
    card.style.cssText = "max-width:420px;background:#fff;border-radius:16px;padding:18px 20px;box-shadow:0 12px 40px rgba(16,33,29,.25);text-align:right";
    var h = document.createElement("h3");
    h.style.cssText = "margin:0 0 8px;font-size:1rem";
    h.textContent = step.title;
    var p = document.createElement("p");
    p.style.cssText = "margin:0 0 14px;line-height:1.9;font-size:.88rem;color:#374151";
    p.textContent = step.text;
    var row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;justify-content:flex-start";
    var next = document.createElement("button");
    next.type = "button";
    next.className = "primary";
    next.textContent = index === STEPS.length - 1 ? "يلا نبدأ" : "التالي";
    next.addEventListener("click", function () {
      if (index === STEPS.length - 1) { markSeen(); host.remove(); }
      else render(index + 1, host);
    });
    var skip = document.createElement("button");
    skip.type = "button";
    skip.className = "mini";
    skip.textContent = "تخطّي";
    skip.addEventListener("click", function () { markSeen(); host.remove(); });
    row.appendChild(next);
    row.appendChild(skip);
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(row);
    host.appendChild(card);
    return card;
  }

  function show(force) {
    if (!force && seen()) return null;
    var host = document.createElement("div");
    host.id = "onboard-host";
    host.style.cssText = "position:fixed;inset:0;background:rgba(16,33,29,.45);z-index:120;display:flex;align-items:center;justify-content:center;padding:16px";
    document.body.appendChild(host);
    return render(0, host);
  }

  window.CoreOnboard = { steps: STEPS, seen: seen, markSeen: markSeen, show: show };

  function boot() {
    if (seen()) return;
    // بنستنى ثانية عشان الصفحة تخلص تحميل قبل ما نغطيها
    setTimeout(function () { try { show(false); } catch (e) {} }, 900);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
