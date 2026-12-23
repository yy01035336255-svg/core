/* ============================================================
   مستر يوسف — نسخ احتياطي واسترجاع (v3.61.0)
   ------------------------------------------------------------
   نسخة واحدة بملف JSON فيها كل شغلك: المشاريع، الوقت، الجداول،
   المستندات، العروض، والذاكرة. ترجّعها في أي وقت، وتختار
   اللي عايز ترجّعه بالظبط. مفاتيح الموديلات مستثناة افتراضياً.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var APP_TAG = "mr-youssef-dashboard";
  var FORMAT = 1;
  var LAST_KEY = "core.backup.last";

  var ITEMS = [
    { key: "workspace.projects.v1", label: "مساحة المشروع (مشاريع ومهام)", group: "شغل" },
    { key: "timetrack.v1", label: "تتبّع الوقت (جلسات ومؤقّت)", group: "شغل" },
    { key: "sheets.v1", label: "الجداول الإلكترونية", group: "شغل" },
    { key: "doc.editor.v1", label: "المستندات", group: "شغل" },
    { key: "slides.v1", label: "العروض التقديمية", group: "شغل" },
    { key: "core.memory", label: "الذاكرة", group: "التطبيق" },
    { key: "core.notes", label: "الملاحظات", group: "التطبيق" },
    { key: "core.tasks", label: "المهام القديمة", group: "التطبيق" },
    { key: "core.files", label: "ملفات المكتبة", group: "التطبيق" },
    { key: "core.history", label: "سجل المحادثة", group: "التطبيق" },
    { key: "core.threads", label: "المحادثات", group: "التطبيق" },
    { key: "core.current", label: "المحادثة المفتوحة", group: "التطبيق" },
    { key: "core.toollog", label: "سجل الأدوات", group: "التطبيق" },
    { key: "core.plan.state", label: "حالة الخطة", group: "التطبيق" },
    { key: "core.site.last", label: "آخر موقع مولّد", group: "التطبيق" },
    { key: "core.site.published", label: "آخر موقع منشور", group: "التطبيق" },
    { key: "core.tab", label: "آخر قسم مفتوح", group: "التطبيق" },
    { key: "voice.mute.v1", label: "إعداد صوت المساعد", group: "إعدادات" },
    { key: "core.push.on", label: "حالة الإشعارات", group: "إعدادات" },
    { key: "core.provider", label: "إعدادات المزوّد (مفاتيح)", group: "مفاتيح", secret: true }
  ];

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return arNum(n) + " بايت";
    if (n < 1024 * 1024) return arNum((n / 1024).toFixed(1)) + " كيلو";
    return arNum((n / (1024 * 1024)).toFixed(2)) + " ميجا";
  }

  function formatWhen(iso) {
    if (!iso) return "لسه مفيش نسخة";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "لسه مفيش نسخة";
    var pad = function (v) { return v < 10 ? "0" + v : String(v); };
    return arNum(d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + " · " + pad(d.getHours()) + ":" + pad(d.getMinutes()));
  }

  function buildBackup(readStore, opts) {
    var settings = opts || {};
    var includeSecrets = !!settings.includeSecrets;
    var items = {};
    var count = 0;
    ITEMS.forEach(function (item) {
      if (item.secret && !includeSecrets) return;
      var raw = readStore(item.key, "");
      if (!raw) return;
      items[item.key] = { label: item.label, group: item.group, data: String(raw) };
      count += 1;
    });
    return {
      app: APP_TAG,
      format: FORMAT,
      createdAt: new Date().toISOString(),
      counts: { items: count, secretsIncluded: includeSecrets },
      items: items
    };
  }

  function validateBackup(data) {
    if (!data || typeof data !== "object") return { ok: false, error: "الملف مش نسخة احتياطية." };
    if (data.app !== APP_TAG) return { ok: false, error: "الملف ده مش من لوحة مستر يوسف." };
    if (!data.items || typeof data.items !== "object") return { ok: false, error: "النسخة مفيهاش بيانات." };
    var known = {};
    ITEMS.forEach(function (item) { known[item.key] = item; });
    var entries = [];
    Object.keys(data.items).forEach(function (key) {
      var item = data.items[key];
      if (!item || typeof item.data !== "string") return;
      entries.push({
        key: key,
        label: known[key] ? known[key].label : (item.label || key),
        group: known[key] ? known[key].group : (item.group || "غير معروف"),
        secret: !!(known[key] && known[key].secret),
        bytes: item.data.length,
        known: !!known[key]
      });
    });
    return { ok: true, createdAt: data.createdAt || "", entries: entries, counts: data.counts || {} };
  }

  function restoreItems(writeStore, data, keys) {
    var wanted = Array.isArray(keys) ? keys : null;
    var done = 0;
    var failed = 0;
    Object.keys((data && data.items) || {}).forEach(function (key) {
      if (wanted && wanted.indexOf(key) === -1) return;
      var item = data.items[key];
      if (!item || typeof item.data !== "string") return;
      var ok = writeStore(key, item.data);
      if (ok) done += 1; else failed += 1;
    });
    return { done: done, failed: failed };
  }

  function initBackupPanel() {
    var exportEl = $("bk-export"), secretsEl = $("bk-secrets"), statusEl = $("bk-status");
    var fileEl = $("bk-file"), pickEl = $("bk-pick"), previewEl = $("bk-preview"), listEl = $("bk-list");
    var restoreEl = $("bk-restore"), cancelEl = $("bk-cancel"), lastEl = $("bk-last"), sizeEl = $("bk-size");
    if (!exportEl || !listEl) return;

    var pending = null;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function readStore(key, fallback) { return store.get(key, fallback); }
    function writeStore(key, value) { return store.set(key, value); }

    function refreshLast() {
      var raw = store.get(LAST_KEY, "");
      var info = null;
      try { info = raw ? JSON.parse(raw) : null; } catch (error) { info = null; }
      if (lastEl) lastEl.textContent = info && info.at ? "آخر نسخة: " + formatWhen(info.at) : "لسه معملتش نسخة.";
      if (sizeEl) sizeEl.textContent = info && info.bytes ? "حجمها: " + formatBytes(info.bytes) : "";
    }

    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (error) { return false; }
    }

    exportEl.addEventListener("click", function () {
      var includeSecrets = !!(secretsEl && secretsEl.checked);
      var backup = buildBackup(readStore, { includeSecrets: includeSecrets });
      var text = JSON.stringify(backup, null, 2);
      if (!backup.counts.items) { setStatus("مفيش بيانات تتعملها نسخة لسه.", "bad"); return; }
      var stamp = backup.createdAt.slice(0, 10);
      var ok = download(text, "backup-" + stamp + ".json", "application/json;charset=utf-8");
      if (!ok) { setStatus("التنزيل اتمنع.", "bad"); return; }
      store.set(LAST_KEY, JSON.stringify({ at: backup.createdAt, bytes: text.length, items: backup.counts.items }));
      refreshLast();
      setStatus("نزلت نسخة فيها " + arNum(backup.counts.items) + " جزء (" + formatBytes(text.length) + ")" + (includeSecrets ? " — وفيها إعدادات المزوّد." : " — من غير أي مفاتيح."), "ok");
    });

    function renderPreview(info, data) {
      if (!previewEl || !listEl) return;
      listEl.innerHTML = "";
      previewEl.hidden = false;
      info.entries.forEach(function (entry) {
        var row = document.createElement("label");
        row.className = "bk-row";
        var box = document.createElement("input");
        box.type = "checkbox";
        box.checked = true;
        box.setAttribute("data-key", entry.key);
        var name = document.createElement("span");
        name.className = "bk-name";
        name.textContent = entry.label + (entry.secret ? " ⚠️" : "");
        var meta = document.createElement("span");
        meta.className = "bk-meta";
        meta.textContent = entry.group + " · " + formatBytes(entry.bytes);
        row.appendChild(box);
        row.appendChild(name);
        row.appendChild(meta);
        listEl.appendChild(row);
      });
      if (restoreEl) restoreEl.hidden = false;
      if (cancelEl) cancelEl.hidden = false;
      setStatus("النسخة من " + formatWhen(info.createdAt) + " — فيها " + arNum(info.entries.length) + " جزء. اختار اللي عايز ترجّعه.", "ok");
    }

    if (pickEl && fileEl) {
      pickEl.addEventListener("click", function () { fileEl.click(); });
      fileEl.addEventListener("change", function () {
        var file = fileEl.files && fileEl.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var data = null;
          try { data = JSON.parse(String(reader.result || "{}")); } catch (error) { data = null; }
          var info = validateBackup(data);
          if (!info.ok) { setStatus(info.error, "bad"); return; }
          if (!info.entries.length) { setStatus("النسخة فاضية.", "bad"); return; }
          pending = data;
          renderPreview(info, data);
        };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(file);
        fileEl.value = "";
      });
    }

    if (restoreEl) {
      restoreEl.addEventListener("click", function () {
        if (!pending) { setStatus("مفيش نسخة محمّلة.", "bad"); return; }
        var keys = Array.prototype.slice.call(listEl.querySelectorAll("input[type=checkbox]"))
          .filter(function (box) { return box.checked; })
          .map(function (box) { return box.getAttribute("data-key"); });
        if (!keys.length) { setStatus("اختار جزء واحد على الأقل.", "bad"); return; }
        if (!window.confirm("هيتم استبدال " + arNum(keys.length) + " جزء باللي في النسخة. متأكد؟")) return;
        var result = restoreItems(writeStore, pending, keys);
        pending = null;
        if (previewEl) previewEl.hidden = true;
        restoreEl.hidden = true;
        if (cancelEl) cancelEl.hidden = true;
        setStatus("اترجّع " + arNum(result.done) + " جزء ✓" + (result.failed ? " وفشل " + arNum(result.failed) : "") + " — اعمل تحديث للصفحة عشان تشوف البيانات.", result.failed ? "bad" : "ok");
      });
    }

    if (cancelEl) {
      cancelEl.addEventListener("click", function () {
        pending = null;
        if (previewEl) previewEl.hidden = true;
        restoreEl.hidden = true;
        cancelEl.hidden = true;
        setStatus("اتلغى الاسترجاع.", "");
      });
    }

    refreshLast();
    setStatus("دوس «نزّل نسخة» وهتلاقي ملف واحد فيه كل شغلك.", "");
  }

  window.CoreBackupRestore = {
    init: initBackupPanel,
    buildBackup: buildBackup,
    validateBackup: validateBackup,
    restoreItems: restoreItems,
    formatBytes: formatBytes,
    formatWhen: formatWhen,
    ITEMS: ITEMS,
    APP_TAG: APP_TAG
  };

  try { initBackupPanel(); } catch (error) { console.error("backup panel failed", error); }
})();
