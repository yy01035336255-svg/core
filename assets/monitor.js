/* ============================================================
   وكيل المراقبة: راقب صفحة أو كلمة، ووصلك تقرير لما يحصل تغيير.
   ------------------------------------------------------------
   المهمة بتتخزن في watch_tasks (نوع page_watch) وبتتفحص من سوبابيز
   نفسها كل ٥ دقايق — من غير أي مفتاح ولا سيرفر عندك.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store, $ = B.$ , el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";

  var statusEl, listEl;

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  async function rest(path, options) {
    var s = session();
    if (!s) throw new Error("سجّل دخولك من الإعدادات الأول.");
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    var response = await fetch(url + path, {
      method: (options && options.method) || "GET",
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": (options && options.prefer) || "return=representation"
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var text = await response.text();
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) {}
    if (!response.ok) throw new Error((data && (data.message || data.hint)) || ("HTTP " + response.status));
    return data;
  }

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function cleanUrl(value) {
    var url = String(value || "").trim();
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    var parsed;
    try { parsed = new URL(url); } catch (e) { throw new Error("الرابط مش مفهوم. اكتبه كامل: https://example.com/page"); }
    if (!parsed.hostname || parsed.hostname.indexOf(".") === -1) throw new Error("الرابط مش كامل — لازم يكون فيه دومين.");
    return parsed.toString();
  }

  async function addMonitor(url, needle, every) {
    var s = session();
    if (!s) throw new Error("سجّل دخولك من الإعدادات الأول.");
    var params = { url: url };
    if (needle) params.needle = needle;
    var title = needle ? ("راقب «" + needle + "»") : ("راقب " + new URL(url).hostname);
    var row = {
      user_id: s.user.id,
      title: title.slice(0, 60),
      kind: "page_watch",
      params: params,
      every: every === "hour" ? "hour" : "day",
      at_time: every === "hour" ? "00:00" : "09:00",
      enabled: true,
      notify: true
    };
    var saved = await rest("/rest/v1/watch_tasks", { method: "POST", body: [row] });
    var savedRow = Array.isArray(saved) ? saved[0] : saved;
    if (window.YC && window.YC.fb) window.YC.fb.mirror("watch_tasks", savedRow && savedRow.id, row);
    return saved;
  }

  async function listMonitors() {
    var rows = await rest("/rest/v1/watch_tasks?select=id,title,params,every,at_time,enabled,last_run&kind=eq.page_watch&order=created_at.desc&limit=20");
    return Array.isArray(rows) ? rows : [];
  }

  async function removeMonitor(id) {
    var out = await rest("/rest/v1/watch_tasks?id=eq." + id, { method: "DELETE", prefer: "return=minimal" });
    if (window.YC && window.YC.fb) window.YC.fb.setDoc("watch_tasks", String(id), { deleted: true }).catch(function () {});
    return out;
  }

  function describe(row) {
    var parts = [];
    parts.push(row.every === "hour" ? "كل ساعة" : ("كل يوم " + (row.at_time || "09:00")));
    if (row.last_run) {
      var date = new Date(row.last_run);
      if (!isNaN(date.getTime())) {
        try {
          parts.push("آخر فحص " + date.toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" }));
        } catch (e) {}
      }
    } else {
      parts.push("لسه ما اتفحصتش");
    }
    return parts.join(" · ");
  }

  async function renderList() {
    if (!listEl) return;
    if (!session()) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p","muted","سجّل دخولك من الإعدادات عشان تضيف مراقبة."));
      return;
    }
    try {
      var rows = await listMonitors();
      listEl.innerHTML = "";
      if (!rows.length) {
        listEl.appendChild(el("p", "muted", "مفيش مراقبة لسه. حط رابط فوق وابدأ."));
        return;
      }
      rows.forEach(function (row) {
        var item = el("div", "mon-row");
        var main = el("div", "mon-main");
        main.appendChild(el("span", "mon-title", row.title));
        main.appendChild(el("span", "mon-meta", describe(row)));
        item.appendChild(main);
        var del = el("button", "mini", "امسح");
        del.type = "button";
        del.addEventListener("click", async function () {
          try { await removeMonitor(row.id); renderList(); setStatus("اتشالت","ok"); }
          catch (error) { setStatus(error.message, "bad"); }
        });
        item.appendChild(del);
        listEl.appendChild(item);
      });
    } catch (error) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "مش قادر أجيب المراقبات: " + error.message));
    }
  }

  function init() {
    statusEl = $("mon-status");
    listEl = $("mon-list");
    var urlEl = $("mon-url");
    var needleEl = $("mon-needle");
    var everyEl = $("mon-every");
    var addBtn = $("mon-add");
    if (!urlEl || !addBtn) return;

    addBtn.addEventListener("click", async function () {
      var url;
      try { url = cleanUrl(urlEl.value); } catch (error) { setStatus(error.message, "bad"); return; }
      var needle = (needleEl && needleEl.value.trim()) || "";
      setStatus("بحفظ المراقبة…");
      try {
        await addMonitor(url, needle, everyEl ? everyEl.value : "day");
        urlEl.value = "";
        if (needleEl) needleEl.value = "";
        setStatus("اتحفظت — أول فحص في خلال ٥–١٠ دقايق، وأي تغيير هيوصلك في التنبيهات.","ok");
        renderList();
      } catch (error) {
        setStatus(error.message, "bad");
      }
    });

    document.addEventListener("core:auth-changed", renderList);
    var tab = document.querySelector('.tab[data-section="automation"]');
    if (tab) tab.addEventListener("click", renderList);
    renderList();
  }

  try { init(); } catch (error) { console.error("monitor failed", error); }

  window.CoreMonitor = { add: addMonitor, list: listMonitors, cleanUrl: cleanUrl, remove: removeMonitor };
})();
