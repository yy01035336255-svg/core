/* ============================================================
   مكتبة المكوّنات الموحّدة — مستر يوسف
   ملف واحد مستقل، من غير أي مكتبة خارجية ومن غير أي اتصال بالنت.
   بيشتغل لوحده في أي صفحة: <script src="ui.js"></script>
   اللي بيوفره على window.CoreUI:
     CoreUI.modal.open(id, opts)   فتح مودال بالـ id
     CoreUI.modal.close(id)        قفل مودال
     CoreUI.modal.confirm(opts)    مودال تأكيد بيرجع Promise<boolean>
     CoreUI.toast(text, kind)      تنبيه صغير فوق تحت ("ok" | "bad" | فاضي)
     CoreUI.table(rows, cols)      بناء جدول من بيانات
     CoreUI.card({title, body, foot})  بناء كارت
     CoreUI.escape(text)           تأمين النص قبل ما يتحط في HTML
   ============================================================ */
(function (root) {
  "use strict";
  var doc = root.document;

  function escape(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function byId(id) { return doc.getElementById(id); }

  var lastFocus = null;

  function open(id, opts) {
    var el = byId(id);
    if (!el) return false;
    lastFocus = doc.activeElement;
    el.setAttribute("data-open", "1");
    el.setAttribute("aria-hidden", "false");
    var focusTarget = el.querySelector("[data-autofocus]") || el.querySelector("button, input, select, textarea");
    if (focusTarget && focusTarget.focus) { try { focusTarget.focus(); } catch (e) {} }
    if (opts && typeof opts.onOpen === "function") opts.onOpen(el);
    return true;
  }

  function close(id) {
    var el = byId(id);
    if (!el) return false;
    el.setAttribute("data-open", "0");
    el.setAttribute("aria-hidden", "true");
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    return true;
  }

  // أي عنصر فيه data-ui-close جوه أي مودال بيقفله
  doc.addEventListener("click", function (event) {
    var closer = event.target.closest && event.target.closest("[data-ui-close]");
    if (closer) {
      var modal = closer.closest(".ui-modal");
      if (modal && modal.id) { close(modal.id); return; }
    }
    // الضغط على الخلفية بيقفل
    if (event.target.classList && event.target.classList.contains("ui-modal")) {
      if (event.target.id) close(event.target.id);
    }
  });

  // Esc بيقفل آخر مودال مفتوح
  doc.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    var openModals = doc.querySelectorAll('.ui-modal[data-open="1"]');
    if (openModals.length) close(openModals[openModals.length - 1].id);
  });

  function confirmBox(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var id = "ui-confirm-" + Math.random().toString(36).slice(2, 8);
      var host = doc.createElement("div");
      host.className = "ui-modal";
      host.id = id;
      host.setAttribute("aria-hidden", "true");
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-modal", "true");
      host.innerHTML =
        '<div class="ui-modal__box">' +
          '<div class="ui-modal__head"><h3 class="ui-modal__title">' + escape(opts.title || "تأكيد") + '</h3>' +
            '<button class="ui-modal__x" type="button" data-ui-close aria-label="قفل">×</button></div>' +
          '<div class="ui-modal__body">' + escape(opts.body || "") + '</div>' +
          '<div class="ui-modal__foot">' +
            '<button class="ui-btn ui-btn--secondary" type="button" data-ui-close data-answer="0">' + escape(opts.cancel || "إلغاء") + '</button>' +
            '<button class="ui-btn ' + (opts.danger ? "ui-btn--danger" : "ui-btn--primary") + '" type="button" data-autofocus data-answer="1">' + escape(opts.ok || "تمام") + '</button>' +
          '</div>' +
        '</div>';
      doc.body.appendChild(host);
      host.addEventListener("click", function (event) {
        var btn = event.target.closest && event.target.closest("[data-answer]");
        if (btn) { var yes = btn.getAttribute("data-answer") === "1"; close(id); host.remove(); resolve(yes); }
        else if (event.target === host) { close(id); host.remove(); resolve(false); }
      });
      open(id);
    });
  }

  function toast(text, kind) {
    var host = doc.querySelector(".ui-toasts");
    if (!host) { host = doc.createElement("div"); host.className = "ui-toasts"; doc.body.appendChild(host); }
    var el = doc.createElement("div");
    el.className = "ui-toast" + (kind ? " ui-toast--" + kind : "");
    el.textContent = String(text == null ? "" : text);
    host.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
    return el;
  }

  // cols: [{key, label, num?}] — rows: مصفوفة كائنات
  function table(rows, cols) {
    cols = cols || [];
    var head = "<thead><tr>" + cols.map(function (c) { return "<th>" + escape(c.label || c.key) + "</th>"; }).join("") + "</tr></thead>";
    var body = "<tbody>" + (rows || []).map(function (row) {
      return "<tr>" + cols.map(function (c) {
        return '<td class="' + (c.num ? "ui-num" : "") + '">' + escape(row[c.key]) + "</td>";
      }).join("") + "</tr>";
    }).join("") + "</tbody>";
    return '<div class="ui-tablewrap"><table class="ui-table ui-table--striped">' + head + body + "</table></div>";
  }

  function card(opts) {
    opts = opts || {};
    return '<section class="ui-card">' +
      (opts.title ? '<div class="ui-card__head"><h3 class="ui-card__title">' + escape(opts.title) + "</h3>" +
        (opts.action ? '<span class="ui-chip">' + escape(opts.action) + "</span>" : "") + "</div>" : "") +
      '<div class="ui-card__body">' + (opts.body || "") + "</div>" +
      (opts.foot ? '<div class="ui-card__foot">' + opts.foot + "</div>" : "") +
      "</section>";
  }

  root.CoreUI = {
    version: "1.0.0",
    escape: escape,
    modal: { open: open, close: close, confirm: confirmBox },
    toast: toast,
    table: table,
    card: card
  };
})(typeof window !== "undefined" ? window : globalThis);
