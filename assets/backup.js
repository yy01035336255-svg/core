/* ============================================================
   نسخة احتياطية وتصدير: ملف واحد فيه كل بياناته.
   ------------------------------------------------------------
   بيجمع: مهام المراقبة، التقارير، مكتبة المعرفة (المستندات + القطع)،
   ومحادثات وذاكرة التطبيق من المتصفح. وبينزّله كملف JSON.
   مش بيتضمن أي مفتاح ولا توكن — المفاتيح بتتحفظ في ⚙️ ومش بتتصدّر.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store, $ = B.$ , el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var SKIP_KEYS = [/^core\.sb\.session$/, /^core\.key\./];

  var statusEl;

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  async function rest(path) {
    var s = session();
    if (!s) throw new Error("no-session");
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    var response = await fetch(url + path, {
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Accept": "application/json"
      }
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  }

  function localData() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key.indexOf("core.") !== 0) continue;
        if (SKIP_KEYS.some(function (re) { return re.test(key); })) continue;
        out[key] = localStorage.getItem(key);
      }
    } catch (e) {}
    return out;
  }

  function stamp() {
    var date = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "-" + pad(date.getHours()) + pad(date.getMinutes());
  }

  async function collect() {
    var bundle = {
      app: "مستر يوسف",
      kind: "backup",
      exported_at: new Date().toISOString(),
      version: (document.getElementById("version-badge") || {}).textContent || "",
      account: session() ? (session().user || {}).email || "" : "",
      local: localData(),
      cloud: { tasks: [], reports: [], docs: [], chunks: [] }
    };
    if (session()) {
      try { bundle.cloud.tasks = await rest("/rest/v1/watch_tasks?select=*&order=created_at"); } catch (e) {}
      try { bundle.cloud.reports = await rest("/rest/v1/watch_reports?select=*&order=created_at"); } catch (e) {}
      try { bundle.cloud.docs = await rest("/rest/v1/kb_docs?select=*&order=created_at"); } catch (e) {}
      try {
        var chunks = await rest("/rest/v1/kb_chunks?select=id,doc_id,ord,text&order=ord&limit=2000");
        bundle.cloud.chunks = Array.isArray(chunks) ? chunks : [];
      } catch (e) {}
    }
    return bundle;
  }

  function download(bundle) {
    var text = JSON.stringify(bundle, null, 2);
    var blob = new Blob([text], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "youssef-backup-" + stamp() + ".json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return text.length;
  }

  async function run() {
    if (statusEl) {
      statusEl.textContent = "بجهّز النسخة…";
      statusEl.className = "status";
    }
    try {
      var bundle = await collect();
      var size = download(bundle);
      var count = bundle.cloud.tasks.length + bundle.cloud.reports.length + bundle.cloud.docs.length;
      var kb = Math.round(size / 1024);
      store.set("core.backup.last", new Date().toISOString());
      if (statusEl) {
        statusEl.textContent = "اتنزلت ✓ — " + count + " عنصر من السحابة + بيانات المتصفح (" + kb + " كيلوبايت). المفاتيح مش متضمنة.";
        statusEl.className = "status ok";
      }
      return bundle;
    } catch (error) {
      if (statusEl) {
        statusEl.textContent = "مش قادر أجهّز النسخة: " + error.message;
        statusEl.className = "status bad";
      }
      return null;
    }
  }

  function insert(path, rows) {
    if (!rows || !rows.length) return Promise.resolve(0);
    var s = session();
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    return fetch(url + path, {
      method: "POST",
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(rows)
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status + " (" + path + ")");
      return rows.length;
    });
  }

  async function restore(bundle) {
    if (!bundle || bundle.kind !== "backup") throw new Error("الملف مش نسخة احتياطية من التطبيق.");
    var s = session();
    if (!s) throw new Error("سجّل دخولك من ⚙️ الأول عشان الاسترجاع يتحفظ في حسابك.");
    var user = s.user.id;
    var counts = { tasks: 0, reports: 0, docs: 0, chunks: 0, local: 0 };

    var tasks = (bundle.cloud && bundle.cloud.tasks) || [];
    if (tasks.length) {
      counts.tasks = await insert("/rest/v1/watch_tasks", tasks.map(function (row) {
        return { user_id: user, title: row.title, kind: row.kind, params: row.params || {}, every: row.every || "day", at_time: row.at_time || "09:00", enabled: row.enabled !== false, notify: row.notify !== false };
      }));
    }

    var reports = (bundle.cloud && bundle.cloud.reports) || [];
    if (reports.length) {
      counts.reports = await insert("/rest/v1/watch_reports", reports.map(function (row) {
        return { user_id: user, title: row.title, kind: row.kind, body: row.body };
      }));
    }

    var docs = (bundle.cloud && bundle.cloud.docs) || [];
    var chunks = (bundle.cloud && bundle.cloud.chunks) || [];
    if (docs.length) {
      var order = [];
      for (var i = 0; i < docs.length; i++) {
        var created = await insert("/rest/v1/kb_docs", [{ user_id: user, title: docs[i].title, source: docs[i].source || "restore", body: docs[i].body }]);
        counts.docs += created;
        order.push(docs[i].id);
      }
      var base = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
      var fresh = await (await fetch(base + "/rest/v1/kb_docs?select=id&order=created_at.desc&limit=" + docs.length, {
        headers: { "apikey": store.get("core.sb.key", "") || SB_KEY, "Authorization": "Bearer " + s.access_token }
      })).json();
      var map = {};
      if (Array.isArray(fresh)) {
        for (var j = 0; j < docs.length && j < fresh.length; j++) map[order[j]] = fresh[fresh.length - 1 - j].id;
      }
      var rows = chunks.filter(function (chunk) { return map[chunk.doc_id]; }).map(function (chunk) {
        return { user_id: user, doc_id: map[chunk.doc_id], ord: chunk.ord || 0, text: chunk.text };
      });
      if (rows.length) counts.chunks = await insert("/rest/v1/kb_chunks", rows);
    }

    var local = bundle.local || {};
    Object.keys(local).forEach(function (key) {
      if (SKIP_KEYS.some(function (re) { return re.test(key); })) return;
      try { localStorage.setItem(key, local[key]); counts.local++; } catch (e) {}
    });
    return counts;
  }

  function pickFile() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", async function () {
      var file = input.files && input.files[0];
      if (!file) return;
      if (statusEl) { statusEl.textContent = "بقرا الملف…"; statusEl.className = "status"; }
      try {
        var text = await file.text();
        var bundle = JSON.parse(text);
        var counts = await restore(bundle);
        if (statusEl) {
          statusEl.textContent = "رجعت ✓ — " + counts.tasks + " مهمة، " + counts.reports + " تقرير، " + counts.docs + " مستند، " + counts.chunks + " قطعة، " + counts.local + " إعداد محلي.";
          statusEl.className = "status ok";
        }
      } catch (error) {
        if (statusEl) {
          statusEl.textContent = "الاسترجاع ماقدرش يكمل: " + error.message;
          statusEl.className = "status bad";
        }
      }
    });
    input.click();
  }

  function init() {
    statusEl = $("backup-status");
    var btn = $("backup-download");
    var restoreBtn = $("backup-restore");
    if (!btn) return;
    btn.addEventListener("click", run);
    if (restoreBtn) restoreBtn.addEventListener("click", pickFile);
    var last = store.get("core.backup.last", "");
    if (statusEl && last) {
      var date = new Date(last);
      if (!isNaN(date.getTime())) {
        try {
          statusEl.textContent = "آخر نسخة: " + date.toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
        } catch (e) {}
      }
    }
  }

  try { init(); } catch (error) { console.error("backup failed", error); }

  window.CoreBackup = { collect: collect, download: download, run: run, restore: restore };
})();
