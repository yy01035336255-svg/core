/* ============================================================
   مستر يوسف — لوحة المشاريع (v3.51.0)
   ------------------------------------------------------------
   كل المشاريع في شاشة واحدة: العدّاد، آخر نشاط، والحالة،
   ومعاها «محتاج نظرة» — أي حاجة فاشلة أو واقفة.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;
  var store = B.store;

  var SITE_HOST = "https://jbmhwoxrvcokvsaerlla.supabase.co";

  function session() {
    try {
      var value = JSON.parse(store.get("core.sb.session", ""));
      return value && value.access_token ? value : null;
    } catch (error) { return null; }
  }

  async function callBoard() {
    var current = session();
    if (!current) throw new Error("سجّل دخولك من ⚙️ الأول عشان تشوف أرقامك.");
    var response = await fetch(SITE_HOST + "/functions/v1/board", {
      method: "POST",
      headers: { "Authorization": "Bearer " + current.access_token, "Content-Type": "application/json" },
      body: "{}"
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason === "sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من ⚙️ تاني.");
      throw new Error("السيرفر رفض الطلب (" + reason + ")");
    }
    return data || {};
  }

  function ago(iso) {
    if (!iso) return "لسه ما اشتغلتش";
    var when = new Date(iso).getTime();
    if (!when) return "";
    var minutes = Math.round((Date.now() - when) / 60000);
    if (minutes < 1) return "دلوقتي";
    if (minutes < 60) return "من " + minutes + " دقيقة";
    var hours = Math.round(minutes / 60);
    if (hours < 24) return "من " + hours + " ساعة";
    return "من " + Math.round(hours / 24) + " يوم";
  }

  var STATE = {
    ok: { label: "شغال", cls: "board-ok" },
    warn: { label: "محتاج ضبط", cls: "board-warn" },
    bad: { label: "فيه مشكلة", cls: "board-bad" },
    idle: { label: "لسه ما اتستخدمش", cls: "board-idle" }
  };

  function localCounts() {
    try {
      var items = JSON.parse(store.get("core.memory.items", "[]"));
      if (!Array.isArray(items)) return {};
      var counts = {};
      items.forEach(function (item) {
        if (!item || !item.kind) return;
        counts[item.kind] = (counts[item.kind] || 0) + 1;
      });
      return counts;
    } catch (error) { return {}; }
  }

  function renderLocal(counts) {
    var grid = $("board-grid");
    if (!grid) return;
    var kinds = [
      { key: "site", name: "مولّد مواقع", icon: "🌐" },
      { key: "ui", name: "المصمّم", icon: "🎨" },
      { key: "plan", name: "المخطّط", icon: "🗂️" },
      { key: "review", name: "مراجع الكود", icon: "🔍" }
    ];
    kinds.forEach(function (kind) {
      var count = counts[kind.key] || 0;
      var card = el("div", "board-card " + (count ? "board-ok" : "board-idle"));
      var head = el("div", "board-head");
      head.appendChild(el("span", "board-icon", kind.icon));
      head.appendChild(el("span", "board-name", kind.name));
      card.appendChild(head);
      card.appendChild(el("div", "board-count", String(count)));
      card.appendChild(el("div", "board-unit", count ? "اتعملت على جهازه" : "لسه ما اتستخدمش"));
      grid.appendChild(card);
    });
  }

  function initBoardPanel() {
    var grid = $("board-grid"), refreshBtn = $("board-refresh"), statusEl = $("board-status");
    var attentionEl = $("board-attention"), whenEl = $("board-when");
    if (!grid || !refreshBtn) return;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function render(data) {
      grid.innerHTML = "";
      renderLocal(localCounts());

      (data.projects || []).forEach(function (project) {
        var state = STATE[project.state] || STATE.idle;
        var card = el("div", "board-card " + state.cls);
        var head = el("div", "board-head");
        head.appendChild(el("span", "board-icon", project.icon || "•"));
        head.appendChild(el("span", "board-name", project.name));
        card.appendChild(head);
        card.appendChild(el("div", "board-count", String(project.count || 0)));
        card.appendChild(el("div", "board-unit", (project.unit || "") + (project.extra ? " · " + project.extra : "")));
        card.appendChild(el("div", "board-last", ago(project.last)));
        card.appendChild(el("div", "board-state", state.label + (project.note ? " — " + project.note : "")));
        grid.appendChild(card);
      });

      if (attentionEl) {
        var items = data.attention || [];
        attentionEl.innerHTML = "";
        attentionEl.hidden = !items.length;
        if (items.length) {
          attentionEl.appendChild(el("div", "board-attention-title", "محتاج نظرة"));
          var list = document.createElement("ul");
          items.forEach(function (item) {
            var li = document.createElement("li");
            li.className = item.level === "bad" ? "board-bad-text" : "board-warn-text";
            li.textContent = item.text;
            list.appendChild(li);
          });
          attentionEl.appendChild(list);
        }
      }

      if (whenEl) {
        whenEl.hidden = false;
        whenEl.textContent = "آخر تحديث: " + ago(data.generated_at);
      }
    }

    async function load() {
      if (!session()) {
        grid.innerHTML = "";
        renderLocal(localCounts());
        if (attentionEl) attentionEl.hidden = true;
        if (whenEl) whenEl.hidden = true;
        setStatus("سجّل دخولك من ⚙️ عشان أرقام السيرفر تظهر — اللي فوق من جهازك.", "bad");
        return;
      }
      setStatus("بجيب الأرقام…");
      try {
        var data = await callBoard();
        render(data);
        setStatus("تم ✓", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب الأرقام.", "bad");
      }
    }

    refreshBtn.addEventListener("click", load);
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "board") load();
    });
    document.addEventListener("core:auth-changed", load);
    load();
  }

  window.CoreBoard = { init: initBoardPanel, refresh: callBoard };

  try { initBoardPanel(); } catch (error) { console.error("board panel failed", error); }
})();
