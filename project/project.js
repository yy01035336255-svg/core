/* ============================================================
   مشروع ZIP — مستر يوسف
   ------------------------------------------------------------
   بترفع مشروع مضغوط (.zip)، بتفكّه في المتصفح، بتعدّل ملفاته،
   وبتنزّله تاني كـ zip. كله محلي: مفيش سيرفر ومفيش نت بعد التحميل.
   المكتبة: JSZip متنسّخة جوه المجلد (vendor/jszip.min.js).
   • CoreProject.open(file)        فك ضغط ملف
   • CoreProject.files()           قايمة الملفات
   • CoreProject.read(path)        قراءة نص ملف
   • CoreProject.write(path, text) تعديل وحفظ
   • CoreProject.exportZip()       تنزيل المشروع zip
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "core.project.v1";
  var MAX_BYTES = 20 * 1024 * 1024;       // أقصى حجم للـ zip
  var MAX_TEXT = 400 * 1024;              // أقصى حجم لملف نصي بنعدّله
  var SKIP_DIRS = ["node_modules/", ".git/", "dist/", "build/", ".next/", "vendor/"];

  var TEXT_EXT = /\.(html?|css|js|mjs|cjs|json|md|txt|svg|xml|yml|yaml|py|ts|tsx|jsx|sh|env|ini|toml|csv)$/i;

  function now() { return new Date().toISOString(); }

  function empty() { return { name: "", files: {}, order: [], saved_at: null, skipped: 0, bytes: 0 }; }

  function read() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return empty();
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.files) return empty();
      parsed.order = parsed.order || Object.keys(parsed.files);
      return parsed;
    } catch (e) { return empty(); }
  }

  function write(state) {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }

  function isSkipped(path) {
    var lower = path.toLowerCase();
    return SKIP_DIRS.some(function (dir) { return lower.indexOf(dir) === 0 || lower.indexOf("/" + dir) > -1; });
  }

  async function open(file) {
    if (!root.JSZip) return { ok: false, reason: "no-lib" };
    if (!file) return { ok: false, reason: "no-file" };
    if (file.size > MAX_BYTES) return { ok: false, reason: "too-big", size: file.size };
    if (!/\.zip$/i.test(file.name || "")) return { ok: false, reason: "not-zip" };

    // قراءة الملف: arrayBuffer في المتصفحات الحديثة، وFileReader كاحتياطي
    var buffer;
    if (typeof file.arrayBuffer === "function") {
      buffer = await file.arrayBuffer();
    } else {
      buffer = await new Promise(function (resolve, reject) {
        var reader = new root.FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = function () { reject(reader.error || new Error("فشل قراءة الملف")); };
        reader.readAsArrayBuffer(file);
      });
    }
    var zip = await root.JSZip.loadAsync(buffer);
    var state = empty();
    state.name = (file.name || "مشروع").replace(/\.zip$/i, "");
    var skipped = 0;

    var paths = Object.keys(zip.files).sort();
    for (var i = 0; i < paths.length; i += 1) {
      var path = paths[i];
      var entry = zip.files[path];
      if (entry.dir) continue;
      if (isSkipped(path)) { skipped += 1; continue; }
      if (!TEXT_EXT.test(path)) { skipped += 1; continue; }
      if (entry._data && entry._data.uncompressedSize > MAX_TEXT) { skipped += 1; continue; }
      var text = await entry.async("string");
      state.files[path] = text;
      state.order.push(path);
      state.bytes += text.length;
    }

    state.skipped = skipped;
    state.saved_at = now();
    write(state);
    return { ok: true, files: state.order.length, skipped: skipped, bytes: state.bytes, name: state.name };
  }

  function files() {
    var state = read();
    return state.order.map(function (path) {
      return { path: path, size: (state.files[path] || "").length };
    });
  }

  function readFile(path) {
    var state = read();
    return state.files[path] == null ? null : state.files[path];
  }

  function writeFile(path, text) {
    var state = read();
    if (!state.files[path] && state.order.indexOf(path) === -1) state.order.push(path);
    state.files[path] = text;
    state.saved_at = now();
    write(state);
    return true;
  }

  function removeFile(path) {
    var state = read();
    delete state.files[path];
    state.order = state.order.filter(function (item) { return item !== path; });
    write(state);
    return true;
  }

  function stats() {
    var state = read();
    var bytes = 0;
    state.order.forEach(function (path) { bytes += (state.files[path] || "").length; });
    return { name: state.name, files: state.order.length, bytes: bytes, skipped: state.skipped, savedAt: state.saved_at };
  }

  function clear() {
    try { root.localStorage.removeItem(KEY); } catch (e) {}
    return true;
  }

  async function exportZip() {
    var state = read();
    if (!root.JSZip) return { ok: false, reason: "no-lib" };
    var zip = new root.JSZip();
    state.order.forEach(function (path) { zip.file(path, state.files[path] || ""); });
    var blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    var url = root.URL.createObjectURL(blob);
    var link = root.document.createElement("a");
    link.href = url;
    link.download = (state.name || "project") + "-معدّل.zip";
    root.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { root.URL.revokeObjectURL(url); }, 4000);
    return { ok: true, files: state.order.length, bytes: blob.size };
  }

  root.CoreProject = {
    version: "1.0.0",
    maxBytes: MAX_BYTES,
    open: open,
    files: files,
    read: readFile,
    write: writeFile,
    remove: removeFile,
    stats: stats,
    clear: clear,
    exportZip: exportZip
  };
})(typeof window !== "undefined" ? window : globalThis);
