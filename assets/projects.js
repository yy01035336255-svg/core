/* ============================================================
   المشاريع: ارفع ملف ZIP، اتفك في المتصفح، شوف الملفات وانسخها.
   ------------------------------------------------------------
   مفيش مكتبات خارجية ومفيش سيرفر: فك الضغط بيتم بـ DecompressionStream
   اللي موجود في المتصفح نفسه. الملفات بتفضل في الذاكرة لحد ما تقفل
   الصفحة (الحفظ الدائم في سوبابيز هو الخطوة الجاية).
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var $ = B.$ , el = B.el;

  var statusEl, listEl, viewEl, nameEl;
  var project = null;   // { name, files: [{path, size, dir, text, bytes}] }
  var current = null;

  var TEXT_EXT = /\.(txt|md|markdown|json|js|mjs|cjs|ts|tsx|jsx|css|scss|html|htm|xml|svg|csv|yml|yaml|py|sh|sql|env|gitignore|toml|ini|cfg|log)$/i;

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function human(size) {
    if (size < 1024) return size + " بايت";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " كيلو";
    return (size / (1024 * 1024)).toFixed(1) + " ميجا";
  }

  // ---------------------------------------------------------------- فك ZIP
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("المتصفح ده مابيدعمش فك الضغط.");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    var buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  }

  function findEocd(view) {
    for (var i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 66000); i--) {
      if (view.getUint32(i, true) === 0x06054b50) return i;
    }
    return -1;
  }

  async function unzip(arrayBuffer) {
    var view = new DataView(arrayBuffer);
    var bytes = new Uint8Array(arrayBuffer);
    var eocd = findEocd(view);
    if (eocd === -1) throw new Error("الملف مش ZIP صالح.");
    var count = view.getUint16(eocd + 10, true);
    var offset = view.getUint32(eocd + 16, true);
    var files = [];
    var decoder = new TextDecoder("utf-8");

    for (var i = 0; i < count; i++) {
      if (view.getUint32(offset, true) !== 0x02014b50) break;
      var method = view.getUint16(offset + 10, true);
      var compressedSize = view.getUint32(offset + 20, true);
      var uncompressedSize = view.getUint32(offset + 24, true);
      var nameLen = view.getUint16(offset + 28, true);
      var extraLen = view.getUint16(offset + 30, true);
      var commentLen = view.getUint16(offset + 32, true);
      var localOffset = view.getUint32(offset + 42, true);
      var name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
      offset += 46 + nameLen + extraLen + commentLen;

      if (name.charAt(name.length - 1) === "/") { files.push({ path: name, dir: true, size: 0 }); continue; }
      if (compressedSize === 0 && uncompressedSize === 0) { files.push({ path: name, dir: false, size: 0, bytes: new Uint8Array(0) }); continue; }
      if (compressedSize > 25 * 1024 * 1024) { files.push({ path: name, dir: false, size: uncompressedSize, skipped: true }); continue; }

      // رأس الملف المحلي: بنحسب بداية البيانات من أطوال الاسم والـ extra
      var localNameLen = view.getUint16(localOffset + 26, true);
      var localExtraLen = view.getUint16(localOffset + 28, true);
      var dataStart = localOffset + 30 + localNameLen + localExtraLen;
      var raw = bytes.subarray(dataStart, dataStart + compressedSize);

      var data;
      try {
        data = method === 0 ? raw : await inflateRaw(raw);
      } catch (error) {
        files.push({ path: name, dir: false, size: uncompressedSize, error: true });
        continue;
      }
      files.push({ path: name, dir: false, size: data.length || uncompressedSize, bytes: data });
    }
    return files;
  }

  function asText(file) {
    if (!file.bytes) return null;
    var name = file.path.toLowerCase();
    if (!TEXT_EXT.test(name) && name.indexOf(".") > -1) {
      // ممكن يكون نص من غير امتداد معروف: بنشوف فيه أصفار
      for (var i = 0; i < Math.min(file.bytes.length, 400); i++) {
        if (file.bytes[i] === 0) return null;
      }
    }
    try { return new TextDecoder("utf-8", { fatal: false }).decode(file.bytes); } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- العرض
  function renderList() {
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!project) {
      listEl.appendChild(el("p", "muted", "مفيش مشروع مفتوح. ارفع ملف ZIP وابدأ."));
      return;
    }
    var rows = project.files.filter(function (file) { return !file.dir; });
    var dirs = project.files.filter(function (file) { return file.dir; });
    listEl.appendChild(el("p", "status", rows.length + " ملف · " + dirs.length + " مجلد · " + project.name));
    rows.slice(0, 300).forEach(function (file) {
      var row = el("div", "zip-row");
      var open = el("button", "zip-name", file.path);
      open.type = "button";
      open.addEventListener("click", function () { show(file); });
      row.appendChild(open);
      row.appendChild(el("span", "zip-size", file.skipped ? "كبير — متخطى" : human(file.size)));
      listEl.appendChild(row);
    });
    if (rows.length > 300) listEl.appendChild(el("p", "muted", "معروض أول ٣٠٠ ملف بس."));
  }

  function show(file) {
    if (!viewEl) return;
    current = file;
    viewEl.innerHTML = "";
    if (nameEl) nameEl.textContent = file.path;
    var text = asText(file);
    if (text === null) {
      viewEl.appendChild(el("p", "muted", "ده ملف مش نصي (" + human(file.size) + "). تقدر تنزّله."));
      var dl = el("button", "ghost small", "نزّل الملف");
      dl.type = "button";
      dl.addEventListener("click", function () { download(file); });
      viewEl.appendChild(dl);
      return;
    }
    var pre = el("pre", "zip-view");
    pre.textContent = text.length > 60000 ? text.slice(0, 60000) + "\n\n… (مقطوع للعرض)" : text;
    viewEl.appendChild(pre);
    var copy = el("button", "ghost small", "انسخ المحتوى");
    copy.type = "button";
    copy.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(text);
        setStatus("اتنسخ ✓", "ok");
      } catch (error) {
        setStatus("المتصفح رفض النسخ — جرّب تحدد النص وتنسخه بإيدك.", "bad");
      }
    });
    viewEl.appendChild(copy);
  }

  function download(file) {
    if (!file.bytes) return;
    var blob = new Blob([file.bytes], { type: "application/octet-stream" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = file.path.split("/").pop() || "file";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  async function handleFile(file) {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) { setStatus("الملف لازم يكون ZIP.", "bad"); return; }
    setStatus("بفك الضغط…");
    try {
      var buffer = await file.arrayBuffer();
      var files = await unzip(buffer);
      project = { name: file.name, files: files };
      setStatus("اتفك ✓ — " + files.filter(function (f) { return !f.dir; }).length + " ملف. اضغط على أي ملف تشوفه.", "ok");
      renderList();
      if (viewEl) viewEl.innerHTML = "";
      if (nameEl) nameEl.textContent = "";
    } catch (error) {
      setStatus("مش قادر أفك الملف: " + error.message, "bad");
    }
  }

  function init() {
    statusEl = $("zip-status");
    listEl = $("zip-list");
    viewEl = $("zip-view-wrap");
    nameEl = $("zip-file-name");
    var input = $("zip-input");
    var pick = $("zip-pick");
    if (!input || !pick) return;

    pick.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      handleFile(input.files && input.files[0]);
      input.value = "";
    });

    // سحب وإفلات
    var drop = $("zip-card");
    if (drop) {
      ["dragover", "dragenter"].forEach(function (type) {
        drop.addEventListener(type, function (event) { event.preventDefault(); drop.classList.add("zip-over"); });
      });
      ["dragleave", "drop"].forEach(function (type) {
        drop.addEventListener(type, function (event) { event.preventDefault(); drop.classList.remove("zip-over"); });
      });
      drop.addEventListener("drop", function (event) {
        var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file) handleFile(file);
      });
    }
    renderList();
  }

  try { init(); } catch (error) { console.error("projects failed", error); }

  window.CoreZip = { unzip: unzip, asText: asText, human: human };
})();
