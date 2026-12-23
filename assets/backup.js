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

  function init() {
    statusEl = $("backup-status");
    var btn = $("backup-download");
    if (!btn) return;
    btn.addEventListener("click", run);
    var last = store.get("core.backup.last", "");
    if (statusEl && last) {
      var date = new Date(last);
      if (!isNaN(date.getTime())) {
        try {
          statusEl.textContent = "آخر نسخة: " + date.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
        } catch (e) {}
      }
    }
  }

  try { init(); } catch (error) { console.error("backup failed", error); }

  window.CoreBackup = { collect: collect, download: download, run: run };
})();
