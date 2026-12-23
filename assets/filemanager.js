/* ============================================================
   مستر يوسف — مدير الملفات (v3.57.0)
   ------------------------------------------------------------
   ملفاتك على جهازك: اسحب ملفات أو اختارها، شوفها، نزّلها،
   غيّر اسمها، امسحها. التخزين في المتصفح (IndexedDB) — مفيش
   أي ملف بيطلع من الجهاز ولا سيرفر ولا مفتاح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  var DB_NAME = "mf-files";
  var DB_STORE = "files";
  var DB_VERSION = 1;
  var TEXT_TYPES = ["text/", "application/json", "application/xml", "application/javascript", "application/csv"];
  var TEXT_EXT = ["txt", "md", "csv", "json", "js", "css", "html", "xml", "log", "yml", "yaml", "sql", "py"];

  /* ---------- تخزين: IndexedDB ولو مش متاح، في الذاكرة ---------- */
  function makeStore() {
    var memory = new Map();
    var dbPromise = null;
    var mode = "memory";

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        if (typeof window.indexedDB === "undefined" || !window.indexedDB) { reject(new Error("no-idb")); return; }
        var request;
        try { request = window.indexedDB.open(DB_NAME, DB_VERSION); } catch (error) { reject(error); return; }
        request.onupgradeneeded = function () {
          var db = request.result;
          if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: "id" });
        };
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error || new Error("idb-open")); };
      }).then(function (db) {
        mode = "indexeddb";
        return db;
      });
      return dbPromise;
    }

    function tx(db, modeName) {
      return db.transaction(DB_STORE, modeName).objectStore(DB_STORE);
    }

    function put(record) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var req = tx(db, "readwrite").put(record);
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error || new Error("put")); };
        });
      }).catch(function () {
        memory.set(record.id, record);
        return false;
      });
    }

    function all() {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var req = tx(db, "readonly").getAll();
          req.onsuccess = function () { resolve(req.result || []); };
          req.onerror = function () { reject(req.error || new Error("getAll")); };
        });
      }).catch(function () {
        return Array.from(memory.values());
      });
    }

    function del(id) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var req = tx(db, "readwrite").delete(id);
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error || new Error("delete")); };
        });
      }).catch(function () {
        memory.delete(id);
        return false;
      });
    }

    function clearAll() {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var req = tx(db, "readwrite").clear();
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error || new Error("clear")); };
        });
      }).catch(function () {
        memory.clear();
        return false;
      });
    }

    return { put: put, all: all, del: del, clearAll: clearAll, mode: function () { return mode; } };
  }

  /* ---------- مساعدات ---------- */
  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function formatSize(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return arNum(n) + " بايت";
    if (n < 1024 * 1024) return arNum((n / 1024).toFixed(1)) + " كيلو";
    return arNum((n / (1024 * 1024)).toFixed(1)) + " ميجا";
  }

  function formatDate(ms) {
    var d = new Date(Number(ms) || Date.now());
    var pad = function (v) { return v < 10 ? "0" + v : String(v); };
    return arNum(d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate())) + " · " +
      arNum(pad(d.getHours()) + ":" + pad(d.getMinutes()));
  }

  function extOf(name) {
    var parts = String(name || "").split(".");
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";
  }

  function isText(name, type) {
    var t = String(type || "");
    for (var i = 0; i < TEXT_TYPES.length; i += 1) if (t.indexOf(TEXT_TYPES[i]) === 0) return true;
    return TEXT_EXT.indexOf(extOf(name)) > -1;
  }

  function isImage(name, type) {
    return String(type || "").indexOf("image/") === 0;
  }

  function readText(blob) {
    return new Promise(function (resolve, reject) {
      if (!blob) { resolve(""); return; }
      if (typeof blob.text === "function") {
        blob.text().then(resolve).catch(function () { reject(new Error("read")); });
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("read")); };
      reader.readAsText(blob);
    });
  }

  function newId() {
    return "f" + Date.now().toString(36) + Math.floor(Math.random() * 100000).toString(36);
  }

  function safeName(name) {
    var out = String(name || "ملف").replace(/[\\/:*?"<>|]+/g, "-").trim();
    return out || "ملف";
  }

  function initFilesPanel() {
    var dropEl = $("mf-drop"), inputEl = $("mf-input"), listEl = $("mf-list"), statusEl = $("mf-status");
    var previewEl = $("mf-preview"), previewWrap = $("mf-preview-wrap"), statsEl = $("mf-stats");
    var searchEl = $("mf-search");
    if (!dropEl || !listEl) return;

    var store = makeStore();
    var files = [];
    var filter = "";
    var previewUrl = null;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function clearPreview() {
      if (previewUrl) {
        try { URL.revokeObjectURL(previewUrl); } catch (error) { /* مفيش */ }
        previewUrl = null;
      }
      if (previewEl) previewEl.innerHTML = "";
      if (previewWrap) previewWrap.hidden = true;
    }

    function renderStats() {
      if (!statsEl) return;
      var total = files.reduce(function (sum, f) { return sum + (Number(f.size) || 0); }, 0);
      statsEl.textContent = arNum(files.length) + " ملف · " + formatSize(total) +
        (store.mode() === "indexeddb" ? " · متخزّنة على الجهاز" : " · في الذاكرة لحد ما تقفل الصفحة");
    }

    function visibleFiles() {
      var q = filter.trim().toLowerCase();
      if (!q) return files;
      return files.filter(function (f) {
        return String(f.name || "").toLowerCase().indexOf(q) > -1 || String(f.type || "").toLowerCase().indexOf(q) > -1;
      });
    }

    function renderList() {
      listEl.innerHTML = "";
      var shown = visibleFiles();
      if (!shown.length) {
        var empty = document.createElement("p");
        empty.className = "hint mf-empty";
        empty.textContent = files.length ? "مفيش ملفات بالاسم ده." : "لسه مفيش ملفات — اسحب ملفات هنا أو اختارها.";
        listEl.appendChild(empty);
        renderStats();
        return;
      }
      shown.sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
      shown.forEach(function (file) {
        var row = document.createElement("div");
        row.className = "mf-row";
        row.setAttribute("data-id", file.id);

        var icon = document.createElement("span");
        icon.className = "mf-icon";
        icon.textContent = isImage(file.name, file.type) ? "🖼" : isText(file.name, file.type) ? "📄" : "📦";

        var main = document.createElement("div");
        main.className = "mf-main";
        var name = document.createElement("div");
        name.className = "mf-name";
        name.textContent = file.name;
        var meta = document.createElement("div");
        meta.className = "mf-meta";
        meta.textContent = formatSize(file.size) + " · " + formatDate(file.addedAt) + (file.type ? " · " + file.type : "");
        main.appendChild(name);
        main.appendChild(meta);

        var actions = document.createElement("div");
        actions.className = "mf-actions";
        [["عرض", "preview"], ["تنزيل", "download"], ["تسمية", "rename"], ["امسح", "delete"]].forEach(function (pair) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mini";
          btn.textContent = pair[0];
          btn.setAttribute("data-act", pair[1]);
          btn.setAttribute("data-id", file.id);
          actions.appendChild(btn);
        });

        row.appendChild(icon);
        row.appendChild(main);
        row.appendChild(actions);
        listEl.appendChild(row);
      });
      renderStats();
    }

    function refresh() {
      return store.all().then(function (records) {
        files = records.filter(function (r) { return r && r.id; });
        renderList();
      }).catch(function () {
        renderList();
      });
    }

    function addFiles(fileList) {
      var items = Array.prototype.slice.call(fileList || []);
      if (!items.length) return Promise.resolve();
      var added = 0;
      var chain = Promise.resolve();
      items.forEach(function (file) {
        chain = chain.then(function () {
          var record = {
            id: newId(),
            name: safeName(file.name),
            size: file.size || 0,
            type: file.type || "",
            addedAt: Date.now(),
            blob: file
          };
          return store.put(record).then(function () { added += 1; });
        });
      });
      return chain.then(function () {
        setStatus("اتضاف " + arNum(added) + " ملف ✓", "ok");
        return refresh();
      }).catch(function () {
        setStatus("مش قادر أضيف الملفات.", "bad");
      });
    }

    function previewFile(id) {
      var file = files.find(function (f) { return f.id === id; });
      if (!file || !previewEl || !previewWrap) return;
      clearPreview();
      previewWrap.hidden = false;
      var title = document.createElement("div");
      title.className = "mf-preview-title";
      title.textContent = file.name + " · " + formatSize(file.size);
      previewEl.appendChild(title);
      if (isImage(file.name, file.type)) {
        try {
          previewUrl = URL.createObjectURL(file.blob);
          var img = document.createElement("img");
          img.className = "mf-preview-img";
          img.alt = file.name;
          img.src = previewUrl;
          previewEl.appendChild(img);
          setStatus("معاينة صورة ✓", "ok");
        } catch (error) {
          setStatus("مش قادر أعرض الصورة.", "bad");
        }
        return;
      }
      if (isText(file.name, file.type)) {
        readText(file.blob).then(function (text) {
          var pre = document.createElement("pre");
          pre.className = "mf-preview-text";
          pre.textContent = text.slice(0, 20000);
          previewEl.appendChild(pre);
          setStatus(text.length > 20000 ? "أول ٢٠٠٠٠ حرف بس من الملف الكبير." : "معاينة نص ✓", "ok");
        }).catch(function () { setStatus("مش قادر أقرا الملف.", "bad"); });
        return;
      }
      var note = document.createElement("p");
      note.className = "hint";
      note.textContent = "النوع ده مش بيتعرض جوه اللوحة — نزّله وافتحه على جهازك.";
      previewEl.appendChild(note);
      setStatus("مفيش معاينة للنوع ده.", "");
    }

    function downloadFile(id) {
      var file = files.find(function (f) { return f.id === id; });
      if (!file) return;
      try {
        var url = URL.createObjectURL(file.blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setStatus("نزّل " + file.name + " ✓", "ok");
      } catch (error) {
        setStatus("التنزيل اتمنع.", "bad");
      }
    }

    function renameFile(id) {
      var file = files.find(function (f) { return f.id === id; });
      if (!file) return;
      var next = window.prompt("الاسم الجديد:", file.name);
      if (next == null) return;
      var clean = safeName(next);
      if (!clean || clean === file.name) return;
      var record = { id: file.id, name: clean, size: file.size, type: file.type, addedAt: file.addedAt, blob: file.blob };
      store.put(record).then(function () {
        setStatus("الاسم اتغيّر لـ " + clean + " ✓", "ok");
        return refresh();
      }).catch(function () { setStatus("مش قادر أغيّر الاسم.", "bad"); });
    }

    function deleteFile(id) {
      var file = files.find(function (f) { return f.id === id; });
      if (!file) return;
      if (!window.confirm("هتمسح «" + file.name + "» من جهازك. متأكد؟")) return;
      store.del(id).then(function () {
        setStatus("اتمسح ✓", "ok");
        clearPreview();
        return refresh();
      }).catch(function () { setStatus("مش قادر أمسح الملف.", "bad"); });
    }

    listEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-act]") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var act = btn.getAttribute("data-act");
      if (act === "preview") previewFile(id);
      else if (act === "download") downloadFile(id);
      else if (act === "rename") renameFile(id);
      else if (act === "delete") deleteFile(id);
    });

    var pickBtn = $("mf-pick");
    if (pickBtn && inputEl) {
      pickBtn.addEventListener("click", function () { inputEl.click(); });
      inputEl.addEventListener("change", function () {
        addFiles(inputEl.files);
        inputEl.value = "";
      });
    }

    ["dragenter", "dragover"].forEach(function (name) {
      dropEl.addEventListener(name, function (event) {
        event.preventDefault();
        dropEl.classList.add("mf-drop-active");
      });
    });
    ["dragleave", "drop"].forEach(function (name) {
      dropEl.addEventListener(name, function (event) {
        event.preventDefault();
        dropEl.classList.remove("mf-drop-active");
      });
    });
    dropEl.addEventListener("drop", function (event) {
      var data = event.dataTransfer;
      if (!data || !data.files || !data.files.length) { setStatus("مفيش ملفات في السحب.", "bad"); return; }
      addFiles(data.files);
    });

    if (searchEl) {
      searchEl.addEventListener("input", function () {
        filter = searchEl.value || "";
        renderList();
      });
    }

    var clearBtn = $("mf-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!files.length) { setStatus("مفيش ملفات أصلاً.", "bad"); return; }
        if (!window.confirm("هتمسح كل الملفات من المتصفح. متأكد؟")) return;
        store.clearAll().then(function () {
          clearPreview();
          setStatus("كل الملفات اتمسحت ✓", "ok");
          return refresh();
        }).catch(function () { setStatus("مش قادر أمسح.", "bad"); });
      });
    }

    var closePreview = $("mf-preview-close");
    if (closePreview) closePreview.addEventListener("click", clearPreview);

    refresh();
  }

  window.CoreFiles = {
    init: initFilesPanel,
    formatSize: formatSize,
    formatDate: formatDate,
    isText: isText,
    isImage: isImage,
    extOf: extOf,
    safeName: safeName,
    makeStore: makeStore
  };

  try { initFilesPanel(); } catch (error) { console.error("files panel failed", error); }
})();
