(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }
  function fmtSize(b) { b = Number(b) || 0; return b < 1024 ? money(b) + " بايت" : (b < 1048576 ? money(b / 1024) + " كيلو" : money(b / 1048576) + " ميجا"); }
  function read(name, fallback) { try { var raw = CoreTenant.get(name, null); return raw == null ? fallback : raw; } catch (e) { return fallback; } }
  function write(name, value) { try { CoreTenant.set(name, value); } catch (e) {} }
  function say(el, text, bad) { if (!el) return; el.textContent = text || ""; el.className = "dv-hint" + (bad ? " dv-hint--bad" : ""); }

  /* ---------- ZIP ---------- */
  function zipEntries(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var out = [];
    for (var i = 0; i < bytes.length - 4; i += 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
        var method = view.getUint16(i + 8, true);
        var compSize = view.getUint32(i + 18, true);
        var nameLen = view.getUint16(i + 26, true);
        var extraLen = view.getUint16(i + 28, true);
        var nameStart = i + 30 + extraLen;
        var name = new TextDecoder("utf-8").decode(bytes.subarray(nameStart, nameStart + nameLen));
        var dataStart = nameStart + nameLen;
        if (name) out.push({ name: name, method: method, compSize: compSize, dataStart: dataStart });
        if (nameLen) i = dataStart - 1;
      }
    }
    return out;
  }
  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return null;
    var formats = ["deflate-raw", "deflate"];
    for (var i = 0; i < formats.length; i += 1) {
      try {
        var ds = new DecompressionStream(formats[i]);
        var stream = new Blob([bytes]).stream().pipeThrough(ds);
        return new Uint8Array(await new Response(stream).arrayBuffer());
      } catch (e) {}
    }
    return null;
  }
  async function unzipFile(file) {
    var buf = new Uint8Array(await file.arrayBuffer());
    var entries = zipEntries(buf);
    var out = [];
    for (var i = 0; i < entries.length; i += 1) {
      var e = entries[i];
      if (/\/$/.test(e.name)) continue;
      var raw = buf.subarray(e.dataStart, e.dataStart + e.compSize);
      var data = e.method === 0 ? raw : await inflate(raw);
      if (!data) continue;
      var isText = /\.(html?|css|js|mjs|cjs|jsx|ts|tsx|json|md|txt|py|php|rb|go|rs|java|cs|kt|swift|sql|yml|yaml|sh|env|toml|xml|svg|csv)$/i.test(e.name);
      out.push({ name: e.name, size: data.length, text: isText ? new TextDecoder("utf-8").decode(data) : "" });
    }
    return out;
  }

  /* ---------- ZIP writer (store only) ---------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var c = n;
      for (var k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeZip(files) {
    var enc = new TextEncoder();
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var data = enc.encode(f.text || "");
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true); dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      parts.push(local, data);
      var cen = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);
      offset += local.length + data.length;
    });
    var centralSize = central.reduce(function (n, c) { return n + c.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
  }
  function download(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------- لغات ---------- */
  var LANGS = [
    { id: "html", name: "HTML", ext: "html" },
    { id: "css", name: "CSS", ext: "css" },
    { id: "js", name: "JavaScript", ext: "js" },
    { id: "ts", name: "TypeScript", ext: "ts" },
    { id: "python", name: "Python", ext: "py" },
    { id: "php", name: "PHP", ext: "php" },
    { id: "go", name: "Go", ext: "go" },
    { id: "ruby", name: "Ruby", ext: "rb" },
    { id: "java", name: "Java", ext: "java" },
    { id: "cs", name: "C#", ext: "cs" },
    { id: "rust", name: "Rust", ext: "rs" },
    { id: "sql", name: "SQL", ext: "sql" }
  ];
  function langOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || "");
    if (!m) return null;
    var ext = m[1].toLowerCase();
    var hit = null;
    LANGS.forEach(function (l) { if (l.ext === ext) hit = l; });
    return hit;
  }

  /* ---------- أداة ١: ZIP ← مشروع ---------- */
  function zipTool() {
    return '<div class="dv-row"><input class="dv-in" type="file" id="dv-zip" accept=".zip"></div>' +
      '<p class="dv-hint">ارفع ZIP فيه كودك. هيتقرا في المتصفح، ويتحوّل لمشروع فيه: موقع جاهز للنشر + API بكل اللغات اللي تحت، + ملف تعريف بالمشروع. مفيش حاجة بتترفع لأي سيرفر.</p>' +
      '<div id="dv-zip-out"></div>';
  }
  function zipWire(rootEl) {
    var input = rootEl.querySelector("#dv-zip");
    var out = rootEl.querySelector("#dv-zip-out");
    if (!input) return;
    input.addEventListener("change", async function () {
      var file = input.files && input.files[0];
      if (!file) return;
      out.innerHTML = '<p class="dv-hint">بفك الملف…</p>';
      var entries;
      try { entries = await unzipFile(file); }
      catch (e) { out.innerHTML = '<p class="dv-hint">مش قادر أقرا الـZIP: ' + esc(e.message || "خطأ") + '</p>'; return; }
      var langs = {}, total = 0;
      entries.forEach(function (e) {
        total += e.size;
        var l = langOf(e.name);
        if (l) langs[l.id] = (langs[l.id] || 0) + 1;
      });
      var found = LANGS.filter(function (l) { return langs[l.id]; });
      var projectName = (file.name || "project").replace(/\.zip$/i, "");
      var rows = entries.slice(0, 40).map(function (e) {
        var l = langOf(e.name);
        return '<tr><td style="font-family:monospace;direction:ltr;text-align:left">' + esc(e.name) + '</td><td>' + (l ? l.name : "—") + '</td><td>' + fmtSize(e.size) + '</td></tr>';
      }).join("");

      /* ملفات المشروع */
      var files = [];
      var indexHtml = entries.filter(function (e) { return /(^|\/)index\.html?$/i.test(e.name); })[0];
      files.push({ name: "site/index.html", text: indexHtml ? indexHtml.text : '<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + projectName + '</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:24px;line-height:1.8}h1{font-size:1.4rem}</style></head><body><h1>' + projectName + '</h1><script src=\"app.js\"><\/script></body></html>' });
      entries.forEach(function (e) { if (/\.(css|js)$/i.test(e.name) && e.text) files.push({ name: "site/" + e.name.replace(/^\/+/, ""), text: e.text }); });
      /* مفيش site/style.css منفصل: الستايل جوّا الصفحة نفسها. اللينك اللي كان هنا
         (href="style.css") كان بيخلّي المتصفح يطلب /dev/style.css وهو مش موجود. */
      files.push({ name: "api/index.js", text: "// Node 18+ / Vercel / Netlify function\nexport default async function handler(req, res) {\n  res.setHeader('content-type', 'application/json; charset=utf-8');\n  res.status(200).send(JSON.stringify({ ok: true, project: '" + projectName + "', at: new Date().toISOString() }));\n}\n" });
      files.push({ name: "api/main.py", text: "# Python (FastAPI)\nfrom fastapi import FastAPI\nfrom datetime import datetime\n\napp = FastAPI(title='" + projectName + "')\n\n@app.get('/api/health')\ndef health():\n    return {'ok': True, 'project': '" + projectName + "', 'at': datetime.utcnow().isoformat()}\n" });
      files.push({ name: "api/index.php", text: "<?php\nheader('content-type: application/json; charset=utf-8');\necho json_encode(['ok' => true, 'project' => '" + projectName + "', 'at' => date('c')]);\n" });
      files.push({ name: "api/main.go", text: "package main\n\nimport (\n\t\"encoding/json\"\n\t\"net/http\"\n)\n\nfunc main() {\n\thttp.HandleFunc(\"/api/health\", func(w http.ResponseWriter, r *http.Request) {\n\t\tjson.NewEncoder(w).Encode(map[string]any{\"ok\": true, \"project\": \"" + projectName + "\"})\n\t})\n\thttp.ListenAndServe(\":8080\", nil)\n}\n" });
      files.push({ name: "api/server.rb", text: "require 'sinatra'\nrequire 'json'\n\nget '/api/health' do\n  content_type :json\n  { ok: true, project: '" + projectName + "' }.to_json\nend\n" });
      files.push({ name: "api/Server.java", text: "// Java 17+ (Spring Boot)\n@RestController\npublic class ApiController {\n  @GetMapping(\"/api/health\")\n  public Map<String,Object> health() {\n    return Map.of(\"ok\", true, \"project\", \"" + projectName + "\");\n  }\n}\n" });
      files.push({ name: "api/Api.cs", text: "// C# (ASP.NET Core minimal API)\nvar app = WebApplication.CreateBuilder(args).Build();\napp.MapGet(\"/api/health\", () => Results.Json(new { ok = true, project = \"" + projectName + "\" }));\napp.Run();\n" });
      files.push({ name: "api/main.rs", text: "// Rust (axum)\nuse axum::{routing::get, Json, Router};\nuse serde_json::json;\n\n#[tokio::main]\nasync fn main() {\n    let app = Router::new().route(\"/api/health\", get(|| async { Json(json!({\"ok\": true, \"project\": \"" + projectName + "\"})) }));\n    let listener = tokio::net::TcpListener::bind(\"0.0.0.0:3000\").await.unwrap();\n    axum::serve(listener, app).await.unwrap();\n}\n" });
      files.push({ name: "api/schema.sql", text: "-- جداول أساسية للمشروع\ncreate table if not exists items (\n  id serial primary key,\n  name text not null,\n  data jsonb not null default '{}'::jsonb,\n  created_at timestamptz not null default now()\n);\n" });
      files.push({ name: "README.md", text: "# " + projectName + "\n\nمولّد من المطوّر — مستر يوسف.\n\n## اللي جوه\n- `site/` موقع ستاتيك جاهز للنشر\n- `api/` نفس الـAPI بـ " + LANGS.length + " لغة\n\n## النشر\n- موقع ستاتيك: Vercel / Netlify / GitHub Pages (اسحب مجلد site)\n- API: Vercel (api/index.js) أو أي سيرفر Node\n" });
      files.push({ name: "manifest.json", text: JSON.stringify({ project: projectName, files: entries.length, bytes: total, languages: Object.keys(langs), generated_at: new Date().toISOString() }, null, 2) });

      var fileRows = files.map(function (f, i) {
        return '<div class="dv-file"><b>' + esc(f.name) + '</b><span>' + fmtSize(f.text.length) + '</span>' +
          '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-dl="' + i + '">نزّل</button></div>';
      }).join("");

      out.innerHTML =
        '<p class="dv-hint">تم: <b>' + esc(file.name) + '</b> — ' + entries.length + ' ملف، ' + fmtSize(total) + '. اللغات: ' + (found.length ? found.map(function (l) { return l.name; }).join(" · ") : "مفيش") + '</p>' +
        '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>الملف</th><th>اللغة</th><th>الحجم</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<h3 style="font-size:.9rem;margin:14px 0 8px">اللي اتولّد (' + files.length + ' ملف)</h3>' + fileRows +
        '<div class="dv-row"><button class="dv-btn" type="button" id="dv-zip-all">نزّل المشروع ZIP</button></div>';
      out.querySelectorAll("[data-dl]").forEach(function (b) {
        b.addEventListener("click", function () {
          var f = files[Number(b.getAttribute("data-dl"))];
          download(f.name.split("/").pop(), new Blob([f.text], { type: "text/plain;charset=utf-8" }));
        });
      });
      var all = out.querySelector("#dv-zip-all");
      if (all) all.addEventListener("click", function () { download(projectName + "-project.zip", makeZip(files)); });
    });
  }

  /* ---------- أداة ٢: سيرفر وهمي من JSON ---------- */
  var MOCK_SAMPLE = '{\n  "users": [\n    { "id": 1, "name": "يوسف", "role": "owner" },\n    { "id": 2, "name": "سارة", "role": "viewer" }\n  ],\n  "orders": [\n    { "id": 101, "total": 250, "status": "paid" }\n  ]\n}';
  function mockHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-mock-name" placeholder="اسم المشروع" value="mock-api"></div>' +
      '<textarea class="dv-area" id="dv-mock-json" spellcheck="false">' + esc(MOCK_SAMPLE) + '</textarea>' +
      '<div class="dv-row" style="margin-top:10px"><button class="dv-btn" type="button" id="dv-mock-go">اعمل الـAPI</button></div>' +
      '<p class="dv-hint">بتحوّل أي JSON لمجموعة endpoints جاهزة (GET list · GET by id · POST · PUT · DELETE) + سيرفر Node شغّال على جهازك + ملفات JSON للتجربة. مفيش مفتاح ولا حساب.</p>' +
      '<div id="dv-mock-out"></div>';
  }
  function mockWire(rootEl) {
    var btn = rootEl.querySelector("#dv-mock-go");
    var out = rootEl.querySelector("#dv-mock-out");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var raw = (rootEl.querySelector("#dv-mock-json") || {}).value || "";
      var name = ((rootEl.querySelector("#dv-mock-name") || {}).value || "mock-api").trim().replace(/\s+/g, "-");
      var data;
      try { data = JSON.parse(raw); } catch (e) { out.innerHTML = '<p class="dv-hint">JSON غلط: ' + esc(e.message) + '</p>'; return; }
      var resources = Array.isArray(data) ? { items: data } : data;
      var keys = Object.keys(resources).filter(function (k) { return Array.isArray(resources[k]); });
      if (!keys.length) { out.innerHTML = '<p class="dv-hint">لازم JSON فيه على الأقل مصفوفة واحدة (زي {"users":[...]}).</p>'; return; }

      var routes = [];
      keys.forEach(function (k) {
        routes.push("GET    /" + k);
        routes.push("GET    /" + k + "/:id");
        routes.push("POST   /" + k);
        routes.push("PUT    /" + k + "/:id");
        routes.push("DELETE /" + k + "/:id");
      });
      var server = "// mock server — Node 18+ (من غير أي مكتبات)\nimport http from 'node:http';\n\nconst db = " + JSON.stringify(resources, null, 2) + ";\n\nconst json = (res, code, body) => {\n  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });\n  res.end(JSON.stringify(body));\n};\n\nhttp.createServer(async (req, res) => {\n  if (req.method === 'OPTIONS') return json(res, 204, {});\n  const url = new URL(req.url, 'http://x');\n  const [, resource, id] = url.pathname.split('/');\n  const list = db[resource];\n  if (!list) return json(res, 404, { error: 'not found', resource });\n  let body = '';\n  for await (const chunk of req) body += chunk;\n  const payload = body ? JSON.parse(body) : null;\n  if (req.method === 'GET') return json(res, 200, id ? (list.find((x) => String(x.id) === id) || null) : list);\n  if (req.method === 'POST') { const item = { id: Date.now(), ...payload }; list.push(item); return json(res, 201, item); }\n  if (req.method === 'PUT') { const i = list.findIndex((x) => String(x.id) === id); if (i < 0) return json(res, 404, { error: 'not found' }); list[i] = { ...list[i], ...payload }; return json(res, 200, list[i]); }\n  if (req.method === 'DELETE') { const i = list.findIndex((x) => String(x.id) === id); if (i < 0) return json(res, 404, { error: 'not found' }); return json(res, 200, list.splice(i, 1)[0]); }\n  json(res, 405, { error: 'method not allowed' });\n}).listen(3000, () => console.log('mock api on http://localhost:3000'));\n";
      var files = [
        { name: "mock-server.mjs", text: server },
        { name: "data.json", text: JSON.stringify(resources, null, 2) },
        { name: "README.md", text: "# " + name + " (mock API)\n\n## التشغيل\n```\nnode mock-server.mjs\n```\n\n## الـendpoints\n" + routes.map(function (r) { return "- `" + r + "`"; }).join("\n") + "\n" }
      ];
      out.innerHTML = '<p class="dv-hint">جاهز: ' + keys.length + ' مصدر، ' + routes.length + ' endpoint.</p>' +
        '<div class="dv-out">' + esc(routes.join("\n")) + '</div>' +
        files.map(function (f, i) { return '<div class="dv-file"><b>' + esc(f.name) + '</b><span>' + fmtSize(f.text.length) + '</span><button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-mdl="' + i + '">نزّل</button></div>'; }).join("") +
        '<div class="dv-row"><button class="dv-btn" type="button" id="dv-mock-zip">نزّل الكل ZIP</button></div>';
      out.querySelectorAll("[data-mdl]").forEach(function (b) {
        b.addEventListener("click", function () {
          var f = files[Number(b.getAttribute("data-mdl"))];
          download(f.name, new Blob([f.text], { type: "text/plain;charset=utf-8" }));
        });
      });
      var z = out.querySelector("#dv-mock-zip");
      if (z) z.addEventListener("click", function () { download(name + ".zip", makeZip(files)); });
    });
  }

  /* ---------- أداة ٧: مولّد اختبارات ---------- */
  function funcsOf(code, lang) {
    var out = [];
    var c = String(code || "");
    if (lang === "python") {
      (c.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/gm) || []).forEach(function (m) {
        var hit = /^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(m);
        if (hit && hit[1].indexOf("_") !== 0) out.push({ name: hit[1], args: hit[2].split(",").map(function (a) { return a.trim().split("=")[0].trim(); }).filter(Boolean) });
      });
    } else {
      (c.match(/function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g) || []).forEach(function (m) {
        var hit = /function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/.exec(m);
        if (hit) out.push({ name: hit[1], args: hit[2].split(",").map(function (a) { return a.trim(); }).filter(Boolean) });
      });
      (c.match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/g) || []).forEach(function (m) {
        var hit = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)/.exec(m);
        if (hit) out.push({ name: hit[1], args: hit[2].split(",").map(function (a) { return a.trim(); }).filter(Boolean) });
      });
    }
    var seen = {};
    return out.filter(function (f) { if (seen[f.name]) return false; seen[f.name] = 1; return true; });
  }

  function testsFor(code, lang, modName) {
    var fns = funcsOf(code, lang);
    var mod = modName || "module";
    if (!fns.length) return "// مفيش دوال واضحة في الكود ده — ضيف كود فيه functions الأول.";
    if (lang === "python") {
      var lines = ["import pytest", "from " + mod + " import " + fns.map(function (f) { return f.name; }).join(", "), ""];
      fns.forEach(function (f) {
        var args = f.args.filter(function (a) { return a !== "self" && a !== "cls"; });
        var vals = args.map(function () { return "None"; }).join(", ");
        lines.push("def test_" + f.name + "_basic():");
        lines.push("    result = " + f.name + "(" + vals + ")");
        lines.push("    assert result is not None  # TODO: حط النتيجة المتوقعة");
        lines.push("");
        lines.push("def test_" + f.name + "_edge():");
        lines.push("    # TODO: حالة حدّية (فاضي / صفر / None)");
        lines.push("    assert True");
        lines.push("");
      });
      return lines.join("\n");
    }
    var js = ["// Jest — npm i -D jest", "const { " + fns.map(function (f) { return f.name; }).join(", ") + " } = require('./" + mod + "');", ""];
    fns.forEach(function (f) {
      var vals = f.args.map(function () { return "undefined"; }).join(", ");
      js.push("test('" + f.name + " — الحالة العادية', () => {");
      js.push("  const result = " + f.name + "(" + vals + ");");
      js.push("  expect(result).toBeDefined(); // TODO: حط النتيجة المتوقعة");
      js.push("});");
      js.push("");
      js.push("test('" + f.name + " — حالة حدّية', () => {");
      js.push("  expect(() => " + f.name + "(" + vals + ")).not.toThrow();");
      js.push("});");
      js.push("");
    });
    return js.join("\n");
  }

  function testsHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-ts-mod" placeholder="اسم الموديول: app" value="app" style="max-width:200px">' +
      '<select class="dv-sel" id="dv-ts-lang" style="max-width:160px"><option value="js">JavaScript (Jest)</option><option value="python">Python (pytest)</option></select>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-ts-file">ارفع ملف</button><input type="file" id="dv-ts-input" style="display:none"></div>' +
      '<textarea class="dv-area" id="dv-ts-code" spellcheck="false">function sum(a, b) {\n  return a + b;\n}\n\nfunction slugify(text) {\n  return String(text).trim().toLowerCase().replace(/\\s+/g, "-");\n}</textarea>' +
      '<div class="dv-row" style="margin-top:10px"><button class="dv-btn" type="button" id="dv-ts-go">اعمل الاختبارات</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-ts-dl">نزّل الملف</button></div>' +
      '<p class="dv-hint">بيقرا الدوال من الكود ويطلع اختبار لكل واحدة (حالة عادية + حالة حدّية). الاختبارات هياكل جاهزة — لازم تحط النتيجة المتوقعة بنفسك، ومفيش اختبار بيتقال عنه «ناجح» قبل ما تشغّله.</p>' +
      '<div id="dv-ts-out"></div>';
  }
  function testsWire(rootEl) {
    var code = rootEl.querySelector("#dv-ts-code");
    var out = rootEl.querySelector("#dv-ts-out");
    var lang = rootEl.querySelector("#dv-ts-lang");
    var mod = rootEl.querySelector("#dv-ts-mod");
    var file = rootEl.querySelector("#dv-ts-input");
    if (!code) return;
    var current = "";
    rootEl.querySelector("#dv-ts-file").addEventListener("click", function () { file.click(); });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      code.value = await f.text();
      lang.value = /\.py$/i.test(f.name) ? "python" : "js";
      mod.value = f.name.replace(/\.[a-z]+$/i, "");
    });
    rootEl.querySelector("#dv-ts-go").addEventListener("click", function () {
      current = testsFor(code.value, lang.value, (mod.value || "app").trim());
      var n = funcsOf(code.value, lang.value).length;
      out.innerHTML = '<p class="dv-hint">' + n + ' دالة → ' + (n * 2) + ' اختبار.</p><div class="dv-out">' + esc(current) + '</div>';
    });
    rootEl.querySelector("#dv-ts-dl").addEventListener("click", function () {
      if (!current) current = testsFor(code.value, lang.value, (mod.value || "app").trim());
      var name = lang.value === "python" ? "test_" + (mod.value || "app") + ".py" : (mod.value || "app") + ".test.js";
      download(name, new Blob([current], { type: "text/plain;charset=utf-8" }));
    });
  }

  /* ---------- أداة ٨: مراجعة كود ---------- */
  function reviewCode(code, lang) {
    var lines = String(code || "").split("\n");
    var out = [];
    var depth = 0, maxDepth = 0, longFn = 0, fnStart = 0;
    lines.forEach(function (line, i) {
      var ind = (line.match(/^\s*/) || [""])[0].length;
      if (lang === "python") {
        var d = Math.floor(ind / 4);
        if (d > maxDepth) maxDepth = d;
        if (d > 3) out.push({ line: i + 1, sev: "تحذير", msg: "تعشيش عميق (" + d + " مستويات) — فكّر تفصلها دالة" });
      } else {
        depth += (line.match(/{/g) || []).length - (line.match(/}/g) || []).length;
        if (depth > maxDepth) maxDepth = depth;
        if (depth > 4) out.push({ line: i + 1, sev: "تحذير", msg: "تعشيش عميق (" + depth + " مستويات)" });
      }
      if (/TODO|FIXME|XXX/.test(line)) out.push({ line: i + 1, sev: "ملاحظة", msg: "TODO/FIXME لسه في الكود" });
      if (/(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{8,}['"]/i.test(line)) out.push({ line: i + 1, sev: "خطأ", msg: "مفتاح/باسورد مكتوب في الكود — شيله وحطه في متغير بيئة" });
      if (/fetch\(/.test(line) && !/await|then|catch/.test(line)) out.push({ line: i + 1, sev: "تحذير", msg: "fetch من غير await/.then — الأخطاء هتضيع" });
      if (/catch\s*\([^)]*\)\s*{\s*}/.test(line) || /except\s*:\s*pass/.test(line)) out.push({ line: i + 1, sev: "خطأ", msg: "catch فاضي — بيخفي الأخطاء" });
      if (/console\.log|print\(/.test(line) && /debug|test/i.test(line)) out.push({ line: i + 1, sev: "ملاحظة", msg: "طباعة تشخيص سايبة في الكود" });
      if (/SELECT \*|select \*/i.test(line)) out.push({ line: i + 1, sev: "تحذير", msg: "SELECT * — حدّد الأعمدة" });
      if (line.length > 140) out.push({ line: i + 1, sev: "تنضيف", msg: "سطر طويل (" + line.length + " حرف) — صعّب القراءة" });
      if (/^\s*(if|for|while)\b/.test(line) && /==\s*(null|undefined)/.test(line)) out.push({ line: i + 1, sev: "ملاحظة", msg: "استخدم === null أو فحص مباشر" });
    });
    var fns = funcsOf(code, lang);
    if (lines.length > 120) out.push({ line: 0, sev: "ملاحظة", msg: "الملف " + lines.length + " سطر — فكّر تقسيمه لملفات أصغر" });
    return { issues: out, fns: fns.length, maxDepth: maxDepth, lines: lines.length };
  }

  function reviewHtml() {
    return '<div class="dv-row"><button class="dv-btn dv-btn--g" type="button" id="dv-rv-file">ارفع ملف</button><input type="file" id="dv-rv-input" style="display:none">' +
      '<select class="dv-sel" id="dv-rv-lang" style="max-width:160px"><option value="js">JavaScript</option><option value="python">Python</option></select></div>' +
      '<textarea class="dv-area" id="dv-rv-code" spellcheck="false">const API_KEY = "sk-test-1234567890";\n\nfunction load() {\n  fetch("/api/items").then(r => r.json()).then(d => {\n    if (d) {\n      if (d.items) {\n        d.items.forEach(i => {\n          if (i.ok) {\n            console.log(i);\n          }\n        });\n      }\n    }\n  });\n}\n\ntry { load(); } catch (e) {}</textarea>' +
      '<div class="dv-row" style="margin-top:10px"><button class="dv-btn" type="button" id="dv-rv-go">راجع الكود</button></div>' +
      '<p class="dv-hint">مراجعة قواعد ثابتة (مش AI): مفاتيح مسرّبة، catch فاضي، fetch من غير معالجة، تعشيش عميق، TODO، SELECT *، أسطر طويلة. كل ملاحظة معاها رقم السطر والسبب.</p>' +
      '<div id="dv-rv-out"></div>';
  }
  function reviewWire(rootEl) {
    var code = rootEl.querySelector("#dv-rv-code");
    var out = rootEl.querySelector("#dv-rv-out");
    var lang = rootEl.querySelector("#dv-rv-lang");
    var file = rootEl.querySelector("#dv-rv-input");
    if (!code) return;
    rootEl.querySelector("#dv-rv-file").addEventListener("click", function () { file.click(); });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      code.value = await f.text();
      lang.value = /\.py$/i.test(f.name) ? "python" : "js";
    });
    rootEl.querySelector("#dv-rv-go").addEventListener("click", function () {
      var r = reviewCode(code.value, lang.value);
      var errs = r.issues.filter(function (i) { return i.sev === "خطأ"; }).length;
      out.innerHTML = '<p class="dv-hint">' + r.lines + ' سطر · ' + r.fns + ' دالة · أقصى تعشيش ' + r.maxDepth + ' · <b>' + errs + '</b> خطأ من ' + r.issues.length + ' ملاحظة.</p>' +
        (r.issues.length ? '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>سطر</th><th>النوع</th><th>الملاحظة</th></tr></thead><tbody>' +
          r.issues.map(function (i) { return '<tr><td>' + (i.line || "—") + '</td><td>' + esc(i.sev) + '</td><td>' + esc(i.msg) + '</td></tr>'; }).join("") +
          '</tbody></table></div>' : '<p class="dv-hint">نضيف.</p>');
    });
  }

  /* ---------- أداة ٦: مولّد README من الكود ---------- */
  function readmeFromCode(code, lang, projectName) {
    var c = String(code || "");
    var name = projectName || "المشروع";
    var funcs = [], classes = [], routes = [], envs = [];
    if (lang === "js") {
      (c.match(/(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)/g) || []).forEach(function (m) {
        var hit = /function\s+([A-Za-z_$][\w$]*)/.exec(m) || /(?:const|let|var)\s+([A-Za-z_$][\w$]*)/.exec(m);
        if (hit) funcs.push(hit[1]);
      });
      (c.match(/class\s+([A-Za-z_$][\w$]*)/g) || []).forEach(function (m) { classes.push(m.split(/\s+/)[1]); });
      (c.match(/(?:app|router)\.(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/g) || []).forEach(function (m) {
        var hit = /(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/.exec(m);
        if (hit) routes.push(hit[1].toUpperCase() + " " + hit[2]);
      });
    } else if (lang === "python") {
      (c.match(/^def\s+([A-Za-z_]\w*)/gm) || []).forEach(function (m) { funcs.push(m.replace(/^def\s+/, "")); });
      (c.match(/^class\s+([A-Za-z_]\w*)/gm) || []).forEach(function (m) { classes.push(m.replace(/^class\s+/, "")); });
      (c.match(/@(?:app|router)\.(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/g) || []).forEach(function (m) {
        var hit = /(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/.exec(m);
        if (hit) routes.push(hit[1].toUpperCase() + " " + hit[2]);
      });
    }
    (c.match(/process\.env\.([A-Z0-9_]+)/g) || []).forEach(function (m) { envs.push(m.split(".").pop()); });
    (c.match(/os\.environ(?:\.get)?\(?\[?['"]([A-Z0-9_]+)['"]/g) || []).forEach(function (m) {
      var hit = /['"]([A-Z0-9_]+)['"]/.exec(m); if (hit) envs.push(hit[1]);
    });
    envs = envs.filter(function (v, i) { return envs.indexOf(v) === i; });
    funcs = funcs.filter(function (v, i) { return funcs.indexOf(v) === i; });
    classes = classes.filter(function (v, i) { return classes.indexOf(v) === i; });

    var lines = [];
    lines.push("# " + name);
    lines.push("");
    lines.push("> اتولّد تلقائيًا من الكود — راجعه وعدّل الوصف اللي تحت.");
    lines.push("");
    lines.push("## نظرة سريعة");
    lines.push("- اللغة: " + lang);
    lines.push("- عدد الدوال: " + funcs.length + " · عدد الكلاسات: " + classes.length + (routes.length ? " · عدد المسارات: " + routes.length : ""));
    lines.push("");
    if (routes.length) {
      lines.push("## المسارات (API)");
      routes.forEach(function (r) { lines.push("- `" + r + "`"); });
      lines.push("");
    }
    if (funcs.length) {
      lines.push("## الدوال");
      funcs.slice(0, 40).forEach(function (f) { lines.push("- `" + f + "()`"); });
      lines.push("");
    }
    if (classes.length) {
      lines.push("## الكلاسات");
      classes.slice(0, 20).forEach(function (k) { lines.push("- `" + k + "`"); });
      lines.push("");
    }
    if (envs.length) {
      lines.push("## المتغيرات البيئية");
      envs.forEach(function (v) { lines.push("- `" + v + "`"); });
      lines.push("");
    }
    lines.push("## التشغيل");
    lines.push(lang === "python" ? "```\npython main.py\n```" : "```\nnode index.js\n```");
    lines.push("");
    lines.push("## الرخصة");
    lines.push("MIT — عدّلها زي ما تحب.");
    return lines.join("\n");
  }

  function readmeHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-rd-name" placeholder="اسم المشروع" value="مشروعي" style="max-width:240px">' +
      '<select class="dv-sel" id="dv-rd-lang" style="max-width:160px"><option value="js">JavaScript</option><option value="python">Python</option></select>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-rd-file">ارفع ملف</button>' +
      '<input type="file" id="dv-rd-input" style="display:none"></div>' +
      '<textarea class="dv-area" id="dv-rd-code" spellcheck="false">const express = require("express");\nconst app = express();\n\nfunction health() { return { ok: true }; }\n\napp.get("/api/health", (req, res) => res.json(health()));\napp.post("/api/items", (req, res) => res.json({ created: true }));\n\nconst PORT = process.env.PORT || 3000;\napp.listen(PORT);</textarea>' +
      '<div class="dv-row" style="margin-top:10px"><button class="dv-btn" type="button" id="dv-rd-go">اعمل README</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-rd-dl">نزّل README.md</button></div>' +
      '<p class="dv-hint">بيقرا الكود ويطلّع README: المسارات، الدوال، الكلاسات، المتغيرات البيئية، وطريقة التشغيل. كل ده من الكود نفسه — مفيش تخمين.</p>' +
      '<div id="dv-rd-out"></div>';
  }
  function readmeWire(rootEl) {
    var code = rootEl.querySelector("#dv-rd-code");
    var out = rootEl.querySelector("#dv-rd-out");
    var lang = rootEl.querySelector("#dv-rd-lang");
    var name = rootEl.querySelector("#dv-rd-name");
    var file = rootEl.querySelector("#dv-rd-input");
    if (!code) return;
    rootEl.querySelector("#dv-rd-file").addEventListener("click", function () { file.click(); });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      code.value = await f.text();
      lang.value = /\.py$/i.test(f.name) ? "python" : "js";
      if (!name.value) name.value = f.name.replace(/\.[a-z]+$/i, "");
    });
    var current = "";
    rootEl.querySelector("#dv-rd-go").addEventListener("click", function () {
      current = readmeFromCode(code.value, lang.value, (name.value || "").trim());
      out.innerHTML = '<div class="dv-out">' + esc(current) + '</div>';
    });
    rootEl.querySelector("#dv-rd-dl").addEventListener("click", function () {
      if (!current) current = readmeFromCode(code.value, lang.value, (name.value || "").trim());
      download("README.md", new Blob([current], { type: "text/markdown;charset=utf-8" }));
    });
  }

  /* ---------- أداة ٥: مدقّق الكود + إصلاح تلقائي ---------- */
  function detectLang(code, name) {
    if (/\.py$/i.test(name || "")) return "python";
    if (/\.js$/i.test(name || "")) return "js";
    if (/\.css$/i.test(name || "")) return "css";
    if (/\.html?$/i.test(name || "")) return "html";
    var c = String(code || "");
    if (/^\s*(def |import |from \w+ import|print\()/m.test(c)) return "python";
    if (/<html|<div|<body/i.test(c)) return "html";
    if (/^\s*[.#][\w-]+\s*\{/m.test(c)) return "css";
    return "js";
  }

  function lintCode(code, lang) {
    var lines = String(code || "").split("\n");
    var issues = [];
    var fixes = { trailing: 0, tabs: 0, eof: 0, spaces: 0 };
    lines.forEach(function (line, i) {
      if (/[ \t]+$/.test(line)) issues.push({ line: i + 1, sev: "تنضيف", msg: "مسافات زيادة في آخر السطر", fix: "trailing" });
      if (/\t/.test(line)) issues.push({ line: i + 1, sev: "تنضيف", msg: "تاب بدل مسافات", fix: "tabs" });
      if (/\s+$/.test(line) && /\S/.test(line) && !/[ \t]+$/.test(line)) issues.push({ line: i + 1, sev: "تنضيف", msg: "مسافة قبل نهاية السطر" });
      if (lang === "js" && /\bconsole\.log\(/.test(line)) issues.push({ line: i + 1, sev: "ملاحظة", msg: "console.log سايبه في الكود" });
      if (lang === "js" && /[^=!<>]==[^=]/.test(line)) issues.push({ line: i + 1, sev: "تحذير", msg: "استخدم === بدل ==" });
      if (lang === "js" && /\bvar\s+/.test(line)) issues.push({ line: i + 1, sev: "ملاحظة", msg: "var — الأفضل let/const" });
      if (lang === "python" && /\bprint\s+[^(]/.test(line) && !/#/.test(line)) issues.push({ line: i + 1, sev: "خطأ", msg: "print من غير أقواس (Python 3)" });
      if (lang === "python" && /^\s*\t/.test(line)) issues.push({ line: i + 1, sev: "تحذير", msg: "تاب في بداية السطر — استخدم ٤ مسافات" });
      if (lang === "css" && /:\s*[^;{}]+$/.test(line) && !/[;{}]\s*$/.test(line) && !/^\s*\/\//.test(line)) issues.push({ line: i + 1, sev: "تحذير", msg: "خاصية CSS من غير ;" });
      if (lang === "html" && /<img\b(?![^>]*\balt=)/i.test(line)) issues.push({ line: i + 1, sev: "تحذير", msg: "img من غير alt" });
    });
    if (lang === "js") {
      try { new Function(String(code || "")); }
      catch (e) { issues.push({ line: 0, sev: "خطأ", msg: "خطأ في الصياغة: " + (e.message || e) }); }
    }
    if (lang === "css") {
      var open = (String(code).match(/{/g) || []).length, close = (String(code).match(/}/g) || []).length;
      if (open !== close) issues.push({ line: 0, sev: "خطأ", msg: "أقواس مش متطابقة: " + open + " فتح مقابل " + close + " قفل" });
    }
    if (lang === "html") {
      ["div", "section", "main", "body", "html"].forEach(function (tag) {
        var o = (String(code).match(new RegExp("<" + tag + "\\b", "gi")) || []).length;
        var c = (String(code).match(new RegExp("</" + tag + ">", "gi")) || []).length;
        if (o !== c) issues.push({ line: 0, sev: "تحذير", msg: "<" + tag + "> مفتوح " + o + " ومقفول " + c });
      });
    }
    if (code && !/\n$/.test(code)) issues.push({ line: lines.length, sev: "تنضيف", msg: "الملف مش منتهي بسطر جديد", fix: "eof" });
    return issues;
  }

  function fixCode(code, lang) {
    var out = String(code || "").replace(/[ \t]+$/gm, "").replace(/\t/g, "    ");
    if (out && !/\n$/.test(out)) out += "\n";
    return out;
  }

  function lintHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-lint-name" placeholder="اسم الملف (اختياري): app.js" style="max-width:260px">' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-lint-file">ارفع ملف</button>' +
      '<input type="file" id="dv-lint-input" style="display:none"></div>' +
      '<textarea class="dv-area" id="dv-lint-code" spellcheck="false">function sum(a, b) {\n  return a + b\n}\n\nconsole.log(sum(2, 3))</textarea>' +
      '<div class="dv-row" style="margin-top:10px"><button class="dv-btn" type="button" id="dv-lint-go">افحص</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-lint-fix">صلّح تلقائي</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-lint-copy">انسخ الكود</button></div>' +
      '<p class="dv-hint">يفحص JavaScript · Python · HTML · CSS: أخطاء صياغة، أقواس مش متطابقة، تابات، مسافات زيادة، var/==، print من غير أقواس، img من غير alt. الإصلاح التلقائي آمن: مسافات وتابات ونهاية الملف بس.</p>' +
      '<div id="dv-lint-out"></div>';
  }
  function lintWire(rootEl) {
    var code = rootEl.querySelector("#dv-lint-code");
    var name = rootEl.querySelector("#dv-lint-name");
    var out = rootEl.querySelector("#dv-lint-out");
    var file = rootEl.querySelector("#dv-lint-input");
    if (!code) return;
    rootEl.querySelector("#dv-lint-file").addEventListener("click", function () { file.click(); });
    file.addEventListener("change", async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      code.value = await f.text();
      name.value = f.name;
    });
    rootEl.querySelector("#dv-lint-go").addEventListener("click", function () {
      var lang = detectLang(code.value, name.value);
      var issues = lintCode(code.value, lang);
      var errs = issues.filter(function (i) { return i.sev === "خطأ"; }).length;
      out.innerHTML = '<p class="dv-hint">اللغة: <b>' + lang + '</b> — ' + issues.length + ' ملاحظة (' + errs + ' خطأ).</p>' +
        (issues.length ? '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>سطر</th><th>النوع</th><th>الملاحظة</th></tr></thead><tbody>' +
          issues.map(function (i) { return '<tr><td>' + (i.line || "—") + '</td><td>' + esc(i.sev) + '</td><td>' + esc(i.msg) + '</td></tr>'; }).join("") +
          '</tbody></table></div>' : '<p class="dv-hint">نضيف — مفيش ملاحظات.</p>');
    });
    rootEl.querySelector("#dv-lint-fix").addEventListener("click", function () {
      var before = code.value;
      code.value = fixCode(before, detectLang(before, name.value));
      out.innerHTML = '<p class="dv-hint">اتصلح: ' + Math.abs(before.length - code.value.length) + ' حرف اتغيّر (مسافات/تابات)، والملف بقى منتهي بسطر جديد. شغّل «افحص» تاني.</p>';
    });
    rootEl.querySelector("#dv-lint-copy").addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(code.value);
      out.innerHTML = '<p class="dv-hint">اتنسخ</p>';
    });
  }

  /* ---------- أداة ٤: تشغيل كود في المتصفح ---------- */
  var RUN_SAMPLE = {
    js: "const nums = [3, 1, 4, 1, 5];\nconsole.log('المجموع:', nums.reduce((a, b) => a + b, 0));\nconsole.log('الترتيب:', [...nums].sort((a, b) => a - b).join(', '));",
    python: "nums = [3, 1, 4, 1, 5]\nprint('المجموع:', sum(nums))\nprint('الترتيب:', sorted(nums))"
  };
  function runHtml() {
    return '<div class="dv-row"><select class="dv-sel" id="dv-run-lang" style="max-width:180px"><option value="js">JavaScript</option><option value="python">Python</option></select>' +
      '<button class="dv-btn" type="button" id="dv-run-go">شغّل</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-run-clear">نضّف</button></div>' +
      '<textarea class="dv-area" id="dv-run-code" spellcheck="false">' + esc(RUN_SAMPLE.js) + '</textarea>' +
      '<p class="dv-hint">الكود بيشتغل جوه الصفحة نفسها: JavaScript في إطار معزول، وPython بـPyodide (مجاني ومفتوح المصدر، بينزّل أول مرة ~١٠ ميجا). مفيش أي حاجة بتتبعت لسيرفر.</p>' +
      '<div class="dv-out" id="dv-run-out">النتيجة هتظهر هنا…</div>';
  }
  function runWire(rootEl) {
    var lang = rootEl.querySelector("#dv-run-lang");
    var code = rootEl.querySelector("#dv-run-code");
    var out = rootEl.querySelector("#dv-run-out");
    var go = rootEl.querySelector("#dv-run-go");
    var clr = rootEl.querySelector("#dv-run-clear");
    if (!go) return;
    lang.addEventListener("change", function () { code.value = RUN_SAMPLE[lang.value] || ""; });
    clr.addEventListener("click", function () { out.textContent = ""; });
    go.addEventListener("click", async function () {
      out.textContent = "بشغّل…";
      var src = code.value || "";
      if (lang.value === "js") {
        var logs = [];
        var frame = document.createElement("iframe");
        frame.style.display = "none";
        frame.setAttribute("sandbox", "allow-scripts");
        var done = false;
        var timer = setTimeout(function () {
          if (done) return; done = true;
          out.textContent = (logs.join("\n") + "\n⏱ وقفت التنفيذ بعد ٥ ثواني (حلقة طويلة؟)").trim();
          frame.remove();
        }, 5000);
        function onMsg(ev) {
          var d = ev.data || {};
          if (!d.__run) return;
          if (d.type === "log") logs.push(d.args.join(" "));
          else if (d.type === "err") logs.push(" " + d.args.join(" "));
          else if (d.type === "end") {
            if (done) return; done = true;
            clearTimeout(timer);
            out.textContent = logs.length ? logs.join("\n") : "(مفيش طباعة — ضيف console.log)";
            window.removeEventListener("message", onMsg);
            frame.remove();
          }
        }
        window.addEventListener("message", onMsg);
        var wrapper = '<!doctype html><html><body><scr' + 'ipt>' +
          'var fmt=function(v){try{return typeof v==="object"?JSON.stringify(v):String(v)}catch(e){return String(v)}};' +
          'var send=function(type,args){parent.postMessage({__run:1,type:type,args:args},"*")};' +
          'console={log:function(){send("log",[].slice.call(arguments).map(fmt))},error:function(){send("err",[].slice.call(arguments).map(fmt))},warn:function(){send("log",[].slice.call(arguments).map(fmt))}};' +
          'window.onerror=function(m){send("err",[String(m)])};' +
          'try{' + src + '}catch(e){send("err",[String(e&&e.message||e)])}' +
          'send("end",[]);' +
          '</scr' + 'ipt></body></html>';
        frame.srcdoc = wrapper;
        document.body.appendChild(frame);
        return;
      }
      /* Python عبر Pyodide */
      try {
        if (!window.__pyodide) {
          out.textContent = "بنزّل Pyodide أول مرة (~١٠ ميجا)…";
          if (!window.__pyodideLoading) {
            window.__pyodideLoading = new Promise(function (resolve, reject) {
              var sc = document.createElement("script");
              sc.src = "https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js";
              sc.onload = function () { resolve(); };
              sc.onerror = function () { reject(new Error("مش قادر أنزّل Pyodide")); };
              document.head.appendChild(sc);
            });
          }
          await window.__pyodideLoading;
          window.__pyodide = await window.loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.2/full/" });
        }
        var py = window.__pyodide;
        var buffer = [];
        py.setStdout({ batched: function (line) { buffer.push(line); } });
        await py.runPythonAsync(src);
        out.textContent = buffer.length ? buffer.join("\n") : "(مفيش طباعة — ضيف print)";
      } catch (e) {
        out.textContent = " " + (e.message || e);
      }
    });
  }

  /* ---------- أداة ٣: مكتبة snippets ---------- */
  var SNIPPETS = [
    { t: "fetch مع timeout", l: "js", c: "const c = new AbortController();\nsetTimeout(() => c.abort(), 8000);\nconst res = await fetch(url, { signal: c.signal });" },
    { t: "قراءة ملف كـJSON", l: "js", c: "const data = JSON.parse(await file.text());" },
    { t: "تنزيل نص كملف", l: "js", c: "const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));\na.href = url; a.download = 'file.txt'; a.click();" },
    { t: "debounce", l: "js", c: "function debounce(fn, ms = 300) {\n  let t;\n  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };\n}" },
    { t: "ترتيب مصفوفة أرقام", l: "js", c: "const sorted = [...nums].sort((a, b) => a - b);" },
    { t: "قراءة query string", l: "js", c: "const params = new URLSearchParams(location.search);\nconst q = params.get('q');" },
    { t: "Python: قراءة JSON", l: "python", c: "import json\nwith open('data.json', encoding='utf-8') as f:\n    data = json.load(f)" },
    { t: "Python: requests مع مهلة", l: "python", c: "import requests\nr = requests.get(url, timeout=10)\nr.raise_for_status()" },
    { t: "Python: FastAPI endpoint", l: "python", c: "@app.get('/api/items')\ndef items():\n    return {'items': []}" },
    { t: "SQL: أحدث ١٠ صفوف", l: "sql", c: "select * from items order by created_at desc limit 10;" },
    { t: "CSS: توسيط كامل", l: "css", c: ".center{display:grid;place-items:center;min-height:100vh}" },
    { t: "CSS: شبكة متجاوبة", l: "css", c: ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}" },
    { t: "HTML: هيكل صفحة", l: "html", c: "<!doctype html>\n<html lang=\"ar\" dir=\"rtl\">\n<head><meta charset=\"utf-8\"><title>صفحة</title></head>\n<body><h1>عنوان</h1></body>\n</html>" }
  ];
  function snipHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-snip-q" placeholder="دوّر بالكلام: تنزيل ملف، python، sql…"><button class="dv-btn dv-btn--g" type="button" id="dv-snip-search">دوّر</button></div>' +
      '<div id="dv-snip-list"></div>';
  }
  function snipWire(rootEl) {
    var q = rootEl.querySelector("#dv-snip-q");
    var list = rootEl.querySelector("#dv-snip-list");
    function render() {
      var term = ((q || {}).value || "").trim().toLowerCase();
      var hits = SNIPPETS.filter(function (s) { return !term || (s.t + " " + s.l + " " + s.c).toLowerCase().indexOf(term) > -1; });
      list.innerHTML = hits.length ? hits.map(function (s, i) {
        return '<div class="dv-file" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(s.t) + '</b><span class="dv-chip">' + esc(s.l) + '</span></div>' +
          '<pre class="dv-out" style="margin:8px 0 0">' + esc(s.c) + '</pre>' +
          '<div class="dv-row" style="margin:8px 0 0"><button class="dv-btn dv-btn--sm" type="button" data-snip="' + SNIPPETS.indexOf(s) + '">انسخ</button></div></div>';
      }).join("") : '<p class="dv-hint">مفيش نتيجة.</p>';
      list.querySelectorAll("[data-snip]").forEach(function (b) {
        b.addEventListener("click", function () {
          var s = SNIPPETS[Number(b.getAttribute("data-snip"))];
          if (navigator.clipboard) navigator.clipboard.writeText(s.c);
          b.textContent = "اتنسخ";
        });
      });
    }
    if (q) q.addEventListener("input", render);
    var sb = rootEl.querySelector("#dv-snip-search");
    if (sb) sb.addEventListener("click", render);
    render();
  }

  /* ---------- أداة ٩: Git من المتصفح ---------- */
  function gitLoad() {
    var s = read("dev.git", null);
    if (!s || typeof s !== "object" || !s.branches) s = { branch: "main", branches: { main: { commits: [], head: {} } }, work: {} };
    if (!s.work) s.work = {};
    if (!s.branches[s.branch]) s.branch = Object.keys(s.branches)[0] || "main";
    return s;
  }
  function gitStore(s) { write("dev.git", s); return s; }
  function shortHash(t) {
    var h = 5381, i;
    for (i = 0; i < t.length; i += 1) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return ("0000000" + h.toString(16)).slice(-7);
  }
  function gitDiff(oldMap, newMap) {
    var seen = {}, names = [], out = [];
    Object.keys(oldMap).concat(Object.keys(newMap)).forEach(function (n) { if (!seen[n]) { seen[n] = 1; names.push(n); } });
    names.forEach(function (n) {
      var o = oldMap[n] == null ? null : oldMap[n];
      var w = newMap[n] == null ? null : newMap[n];
      if (o === w) return;
      var ol = o == null ? [] : o.split("\n"), wl = w == null ? [] : w.split("\n");
      var co = {}, cw = {}, add = 0, del = 0;
      ol.forEach(function (l) { co[l] = (co[l] || 0) + 1; });
      wl.forEach(function (l) { cw[l] = (cw[l] || 0) + 1; });
      Object.keys(co).forEach(function (l) { if (!cw[l]) del += co[l]; });
      Object.keys(cw).forEach(function (l) { if (!co[l]) add += cw[l]; });
      out.push({ name: n, kind: o == null ? "جديد" : (w == null ? "محذوف" : "متعدّل"), add: add, del: del });
    });
    return out;
  }
  function gitPatch(head, work, changes) {
    var lines = [];
    changes.forEach(function (c) {
      lines.push("diff --git a/" + c.name + " b/" + c.name);
      lines.push("--- a/" + c.name);
      lines.push("+++ b/" + c.name);
      var old = head[c.name] == null ? [] : head[c.name].split("\n");
      var neu = work[c.name] == null ? [] : work[c.name].split("\n");
      lines.push("@@ -1," + old.length + " +1," + neu.length + " @@");
      old.forEach(function (l) { lines.push("-" + l); });
      neu.forEach(function (l) { lines.push("+" + l); });
    });
    return lines.join("\n") + "\n";
  }
  function gitHtml() {
    return '<div class="dv-row"><span class="dv-chip" id="dv-git-branch"></span>' +
      '<select class="dv-sel" id="dv-git-switch" style="max-width:170px"></select>' +
      '<input class="dv-in" id="dv-git-newbr" placeholder="اسم فرع جديد" style="max-width:170px">' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-git-mkbr">فرع جديد</button></div>' +
      '<div class="dv-row"><input class="dv-in" id="dv-git-name" placeholder="اسم الملف: src/app.js" style="max-width:250px"></div>' +
      '<textarea class="dv-area" id="dv-git-body" placeholder="محتوى الملف…"></textarea>' +
      '<div class="dv-row"><button class="dv-btn" type="button" id="dv-git-save">احفظ الملف في الشغل</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-git-clear">شغّل ملف تاني</button></div>' +
      '<div id="dv-git-status"></div>' +
      '<div class="dv-row" style="margin-top:12px"><input class="dv-in" id="dv-git-msg" placeholder="رسالة الـcommit"></div>' +
      '<div class="dv-row"><button class="dv-btn" type="button" id="dv-git-commit">اعمل commit</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-git-patch">نزّل patch</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-git-cmd">أوامر الطرفية</button></div>' +
      '<div id="dv-git-log"></div>' +
      '<pre class="dv-out" id="dv-git-cmdout" hidden></pre>' +
      '<p class="dv-hint">الـcommit هنا محلي في المتصفح — مش بيروح GitHub لوحده. عشان يروح: نزّل الـpatch وشغّل الأوامر اللي تحت عندك، أو ارفع الملفات من صفحة GitHub.</p>';
  }
  function gitWire(rootEl) {
    var branchEl = rootEl.querySelector("#dv-git-branch");
    var switchEl = rootEl.querySelector("#dv-git-switch");
    var newBr = rootEl.querySelector("#dv-git-newbr");
    var nameEl = rootEl.querySelector("#dv-git-name");
    var bodyEl = rootEl.querySelector("#dv-git-body");
    var msgEl = rootEl.querySelector("#dv-git-msg");
    var statusEl = rootEl.querySelector("#dv-git-status");
    var logEl = rootEl.querySelector("#dv-git-log");
    var cmdOut = rootEl.querySelector("#dv-git-cmdout");

    function state() { return gitLoad(); }

    function render() {
      var s = state();
      var head = (s.branches[s.branch] || {}).head || {};
      var changes = gitDiff(head, s.work);
      branchEl.textContent = "فرع: " + s.branch;
      switchEl.innerHTML = Object.keys(s.branches).map(function (b) { return '<option value="' + esc(b) + '"' + (b === s.branch ? " selected" : "") + '>' + esc(b) + '</option>'; }).join("");
      var files = Object.keys(s.work);
      statusEl.innerHTML = '<p class="dv-hint">ملفات الشغل: ' + money(files.length) + ' · تغييرات غير محفوظة في commit: ' + money(changes.length) + '</p>' +
        (changes.length ? '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>الملف</th><th>الحالة</th><th>+</th><th>−</th><th></th></tr></thead><tbody>' +
          changes.map(function (c) { return '<tr><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.kind) + '</td><td>' + money(c.add) + '</td><td>' + money(c.del) + '</td><td><button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-open="' + esc(c.name) + '">افتح</button> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-del="' + esc(c.name) + '">امسح</button></td></tr>'; }).join("") +
          '</tbody></table></div>' : '');
      var commits = (s.branches[s.branch] || {}).commits || [];
      logEl.innerHTML = '<p class="dv-hint" style="margin-top:14px">السجل (' + money(commits.length) + ' commit على ' + esc(s.branch) + ')</p>' +
        (commits.length ? commits.slice().reverse().map(function (c) {
          return '<div class="dv-file" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(c.hash) + ' · ' + esc(c.msg) + '</b><span class="dv-chip">' + esc(c.files.length) + ' ملف</span></div>' +
            '<div class="dv-hint" style="margin:6px 0 0">' + esc(c.at) + ' · ' + c.files.map(function (f) { return esc(f); }).join(", ") + '</div></div>';
        }).join("") : '<p class="dv-hint">لسه مفيش commits.</p>');
      statusEl.querySelectorAll("[data-open]").forEach(function (b) {
        b.addEventListener("click", function () {
          var n = b.getAttribute("data-open");
          var s2 = state();
          nameEl.value = n; bodyEl.value = s2.work[n] == null ? "" : s2.work[n];
          bodyEl.focus();
        });
      });
      statusEl.querySelectorAll("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          var s2 = state();
          delete s2.work[b.getAttribute("data-del")];
          gitStore(s2); render();
        });
      });
    }

    rootEl.querySelector("#dv-git-save").addEventListener("click", function () {
      var n = (nameEl.value || "").trim();
      if (!n) { bodyEl.focus(); return; }
      var s = state();
      s.work[n] = bodyEl.value;
      gitStore(s);
      render();
    });
    rootEl.querySelector("#dv-git-clear").addEventListener("click", function () {
      nameEl.value = ""; bodyEl.value = ""; nameEl.focus();
    });
    rootEl.querySelector("#dv-git-commit").addEventListener("click", function () {
      var s = state();
      var br = s.branches[s.branch];
      var changes = gitDiff(br.head || {}, s.work);
      if (!changes.length) { msgEl.placeholder = "مفيش تغييرات تعملها commit"; msgEl.value = ""; msgEl.focus(); return; }
      var msg = (msgEl.value || "").trim() || "تحديث من المتصفح";
      var at = new Date().toLocaleString("ar-EG");
      br.commits = br.commits || [];
      br.commits.push({ hash: shortHash(msg + at + JSON.stringify(changes)), msg: msg, at: at, files: changes.map(function (c) { return c.name; }) });
      br.head = JSON.parse(JSON.stringify(s.work));
      gitStore(s);
      msgEl.value = "";
      msgEl.placeholder = "رسالة الـcommit";
      render();
    });
    rootEl.querySelector("#dv-git-mkbr").addEventListener("click", function () {
      var n = (newBr.value || "").trim().replace(/\s+/g, "-");
      if (!n) { newBr.focus(); return; }
      var s = state();
      if (s.branches[n]) { newBr.value = ""; newBr.placeholder = "الفرع موجود بالفعل"; return; }
      s.branches[n] = { commits: [], head: JSON.parse(JSON.stringify((s.branches[s.branch] || {}).head || {})) };
      s.branch = n;
      gitStore(s);
      newBr.value = "";
      render();
    });
    switchEl.addEventListener("change", function () {
      var s = state();
      s.branch = switchEl.value;
      gitStore(s);
      render();
    });
    rootEl.querySelector("#dv-git-patch").addEventListener("click", function () {
      var s = state();
      var head = (s.branches[s.branch] || {}).head || {};
      var changes = gitDiff(head, s.work);
      if (!changes.length) { cmdOut.hidden = false; cmdOut.textContent = "مفيش تغييرات تنزّلها."; return; }
      download("changes-" + s.branch + ".patch", new Blob([gitPatch(head, s.work, changes)], { type: "text/plain" }));
    });
    rootEl.querySelector("#dv-git-cmd").addEventListener("click", function () {
      var s = state();
      var cmds = ["# عندك على الجهاز، جوه مجلد المشروع:", "git checkout -b " + s.branch, "git apply changes-" + s.branch + ".patch", 'git add -A', 'git commit -m "' + ((msgEl.value || "تحديث من المتصفح").replace(/"/g, "'")) + '"', "git push -u origin " + s.branch];
      cmdOut.hidden = false;
      cmdOut.textContent = cmds.join("\n");
    });

    render();
  }

  /* ---------- أداة ١٠: نشر بضغطة ---------- */
  function deployFiles(kind) {
    if (kind === "node") {
      return {
        files: [
          { name: "vercel.json", text: JSON.stringify({ version: 2, builds: [{ src: "api/*.js", use: "@vercel/node" }, { src: "public/**", use: "@vercel/static" }], routes: [{ src: "/api/(.*)", dest: "/api/$1" }, { src: "/(.*)", dest: "/public/$1" }] }, null, 2) },
          { name: "Dockerfile", text: "FROM node:20-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nENV PORT=3000\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n" },
          { name: "netlify.toml", text: "[build]\n  command = \"npm run build\"\n  publish = \"public\"\n\n[functions]\n  directory = \"netlify/functions\"\n\n[[redirects]]\n  from = \"/api/*\"\n  to = \"/.netlify/functions/:splat\"\n  status = 200\n" }
        ],
        cmds: ["npm i -g vercel", "vercel login", "vercel --prod", "", "# أو Netlify:", "npm i -g netlify-cli", "netlify login", "netlify deploy --prod"]
      };
    }
    if (kind === "next") {
      return {
        files: [
          { name: "vercel.json", text: JSON.stringify({ framework: "nextjs" }, null, 2) },
          { name: ".github/workflows/deploy.yml", text: "name: deploy\non:\n  push:\n    branches: [main]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - run: npm ci\n      - run: npm run build\n" }
        ],
        cmds: ["npm i -g vercel", "vercel --prod", "", "# أو اربط الريبو على vercel.com/new — كل push ينشر لوحده"]
      };
    }
    if (kind === "python") {
      return {
        files: [
          { name: "vercel.json", text: JSON.stringify({ version: 2, builds: [{ src: "api/*.py", use: "@vercel/python" }], routes: [{ src: "/(.*)", dest: "/api/index.py" }] }, null, 2) },
          { name: "Procfile", text: "web: uvicorn main:app --host 0.0.0.0 --port $PORT\n" },
          { name: "requirements.txt", text: "fastapi\nuvicorn\n" }
        ],
        cmds: ["pip install -r requirements.txt", "uvicorn main:app --reload", "", "# نشر:", "npm i -g vercel", "vercel --prod"]
      };
    }
    return {
      files: [
        { name: "netlify.toml", text: "[build]\n  publish = \".\"\n\n[[headers]]\n  for = \"/*\"\n  [headers.values]\n    X-Content-Type-Options = \"nosniff\"\n    Referrer-Policy = \"no-referrer\"\n" },
        { name: "vercel.json", text: JSON.stringify({ version: 2, builds: [{ src: "**/*.html", use: "@vercel/static" }], routes: [{ src: "/(.*)", dest: "/$1" }] }, null, 2) },
        { name: ".github/workflows/deploy.yml", text: "name: pages\non:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    permissions:\n      pages: write\n      id-token: write\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/upload-pages-artifact@v3\n        with:\n          path: .\n      - uses: actions/deploy-pages@v4\n" }
      ],
      cmds: ["# أسرع طريقة من غير أي مفتاح: اسحب مجلد الموقع على", "# https://app.netlify.com/drop", "", "# أو من الطرفية:", "npm i -g netlify-cli", "netlify deploy --prod --dir ."]
    };
  }
  function deployHtml() {
    return '<div class="dv-row"><select class="dv-sel" id="dv-dep-kind" style="max-width:240px">' +
      '<option value="static">موقع ستاتيك (HTML)</option><option value="node">Node / Express</option><option value="next">Next.js</option><option value="python">Python (FastAPI)</option></select>' +
      '<button class="dv-btn" type="button" id="dv-dep-gen">جهّز ملفات النشر</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-dep-zip">نزّل ZIP</button></div>' +
      '<div id="dv-dep-files"></div>' +
      '<pre class="dv-out" id="dv-dep-cmd" style="margin-top:10px"></pre>' +
      '<p class="dv-hint">الملفات دي جاهزة تتحط في المشروع. النشر الفعلي بضغطة من هنا محتاج توكن Netlify أو Vercel — حطيته في «اللي محتاج منك». من غير توكن: نزّل الـZIP واسحبه على netlify.com/drop وينشر في ثواني.</p>';
  }
  function deployWire(rootEl) {
    var kindEl = rootEl.querySelector("#dv-dep-kind");
    var filesEl = rootEl.querySelector("#dv-dep-files");
    var cmdEl = rootEl.querySelector("#dv-dep-cmd");
    var last = null;
    function gen() {
      last = deployFiles(kindEl.value);
      filesEl.innerHTML = last.files.map(function (f, i) {
        return '<div class="dv-file" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(f.name) + '</b><span class="dv-chip">' + money(f.text.length) + ' حرف</span></div>' +
          '<pre class="dv-out" style="margin:8px 0 0;max-height:150px">' + esc(f.text) + '</pre>' +
          '<div class="dv-row" style="margin:8px 0 0"><button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-copy="' + i + '">انسخ</button></div></div>';
      }).join("");
      cmdEl.textContent = last.cmds.join("\n");
      filesEl.querySelectorAll("[data-copy]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (navigator.clipboard) navigator.clipboard.writeText(last.files[Number(b.getAttribute("data-copy"))].text);
          b.textContent = "اتنسخ";
        });
      });
    }
    rootEl.querySelector("#dv-dep-gen").addEventListener("click", gen);
    rootEl.querySelector("#dv-dep-zip").addEventListener("click", function () {
      if (!last) gen();
      download("deploy-" + kindEl.value + ".zip", makeZip(last.files));
    });
    gen();
  }

  /* ---------- أداة ١٦: إصلاح أخطاء من سكرين شوت ---------- */
  var BUG_RULES = [
    { id: "undef", re: /cannot read propert(y|ies) of (undefined|null)/i, why: "بتقرا خاصية من حاجة لسه مش موجودة — غالبًا الداتا ما وصلتش أو العنصر مش في الصفحة.",
      fix: ["اطبع الحاجة قبل السطر ده: console.log(obj) وشوف undefined جاي منين.", "لو جاية من fetch، استنى الرد: const data = await res.json() قبل ما تقرا منها.", "لو عنصر من الصفحة، تأكد إن السكربت بيتنفّذ بعد ما العنصر موجود (DOMContentLoaded أو defer)."] },
    { id: "notfn", re: /is not a function/i, why: "بتستدعي حاجة مش دالة — الاسم غلط، أو المكتبة مش متحمّلة، أو الدالة اتغيّرت في نسخة جديدة.",
      fix: ["console.log(typeof الاسم) — لازم يطلع function.", "تأكد إن ملف المكتبة متحمّل قبل السكربت بتاعك.", "راجع اسم الدالة في نسخة المكتبة اللي بتستخدمها."] },
    { id: "fetch", re: /failed to fetch|networkerror|load failed/i, why: "الطلب مش وصل: نت مقطوع، أو السيرفر واقع، أو المتصفح رفض بسبب CORS.",
      fix: ["افتح اللينك نفسه في تاب جديد — لو مش بيفتح فالمشكلة في السيرفر أو اللينك.", "لو بيفتح في تاب ومش في الكود، دي CORS: لازم السيرفر يبعت Access-Control-Allow-Origin.", "جرّب timeout وحاول تاني قبل ما تعرض رسالة خطأ للمستخدم."] },
    { id: "cors", re: /blocked by cors policy|access-control-allow-origin/i, why: "المتصفح منع القراءة من دومين تاني — السيرفر مش مسامح على الدومين بتاعك.",
      fix: ["زوّد الهيدر Access-Control-Allow-Origin على السيرفر (دومينك بالتحديد، مش *).", "لو الطلب فيه headers مخصوصة، السيرفر لازم يرد على OPTIONS (preflight).", "أو مرّر الطلب عن طريق API بتاعك بدل ما تناديه من المتصفح مباشرة."] },
    { id: "404", re: /404|not found/i, why: "المسار غلط — حرف كبير/صغير، أو الملف مش مرفوع، أو المسار نسبي من مكان غلط.",
      fix: ["قارن المسار بالملف الحقيقي في المستودع (حرف بحرف).", "لو المسار نسبي، افتحه من الصفحة اللي فيها واتأكد من ../.", "لو الملف جديد: اتأكد إنه اترفع فعلاً (raw.githubusercontent) مش موجود عندك بس."] },
    { id: "htmltoken", re: /unexpected token '<'/i, why: "المتصفح استلم صفحة HTML بدل JSON أو JS — غالبًا الطلب رجّع صفحة 404 أو صفحة تسجيل دخول.",
      fix: ["اطبع res.status و res.headers.get('content-type') قبل res.json().", "لو content-type نص/html، المسار غلط أو محتاج تسجيل دخول.", "اتأكد إن الـAPI endpoint صحيح من غير شرطة زيادة."] },
    { id: "module", re: /cannot find module|module not found/i, why: "مكتبة مش متسطّبة أو اسم الملف غلط.",
      fix: ["شغّل npm i اسم-المكتبة (أو npm i من غير اسم لو package.json ناقص حاجة).", "راجع الاسم والمسار (case sensitive).", "لو TypeScript، اتأكد من tsconfig paths."] },
    { id: "quota", re: /quotaexceeded|quota exceeded/i, why: "مساحة التخزين في المتصفح امتلأت (localStorage).",
      fix: ["امسح بيانات مش مستخدمة: localStorage.removeItem('مفتاح')", "لو بتخزّن صور، حوّلها لـBlob أو استخدم IndexedDB.", "حدّد سقف لحجم اللي بتخزنه وقصّه."] },
    { id: "stack", re: /maximum call stack|stack overflow/i, why: "دالة بتنادي نفسها من غير شرط توقف (recursion لا نهائي).",
      fix: ["حط شرط خروج في أول الدالة (if (n <= 0) return).", "اتأكد إنك بتنادي الدالة اللي تحتها مش نفسك.", "جرّب تحوّلها لحلقة while/for."] },
    { id: "auth", re: /401|403|unauthorized|forbidden|invalid api key/i, why: "المفتاح غلط أو مش موجود، أو الصلاحيات مش كافية.",
      fix: ["اتأكد إن المفتاح متحمّل من مكانه (env) ومش فاضي.", "لو المفتاح صح، شوف صلاحياته (RLS أو scopes).", "خزّن المفتاح في خزنة المشاريع جوه المطوّر بدل ما تكتبه في الكود."] },
    { id: "mixed", re: /mixed content/i, why: "الصفحة https بتحمّل حاجة http — المتصفح بيمنعها.",
      fix: ["خلّي كل اللينكات https.", "لو الخدمة مش بتدعم https، مرّرها عن طريق سيرفرك.", "شوف console فيه تحذير بيمنع أي ملف بالظبط."] },
    { id: "net", re: /net::err_|err_connection/i, why: "المتصفح مش قادر يوصل للسيرفر (DNS، شهادة، أو السيرفر مقفول).",
      fix: ["اتأكد من اللينك (اسم الدومين).", "لو شهادة SSL، جددها أو استخدم دومين تاني.", "لو محلي، اتأكد إن السيرفر شغال على البورت الصح."] }
  ];
  function bugMatch(text) {
    var hits = [];
    BUG_RULES.forEach(function (r) {
      if (r.re.test(text || "")) hits.push(r);
    });
    return hits;
  }
  function bugList() { return read("dev.bugs", []); }
  function bugSave(list) { write("dev.bugs", list); }
  function bugHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-bug-file" type="file" accept="image/*" style="max-width:230px">' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-bug-paste">الصق من الحافظة</button></div>' +
      '<div id="dv-bug-prev"></div>' +
      '<div class="dv-row"><textarea class="dv-area" id="dv-bug-in" style="min-height:80px" placeholder="الصق رسالة الخطأ زي ما هي من الـConsole (مثال: Uncaught TypeError: Cannot read properties of undefined)"></textarea></div>' +
      '<div class="dv-row"><button class="dv-btn" type="button" id="dv-bug-go">شخّص</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-bug-save">احفظ البلاغ</button></div>' +
      '<div id="dv-bug-out"></div><div id="dv-bug-list"></div>' +
      '<p class="dv-hint">بيطابق رسالة الخطأ بقاعدة معرفة بأشهر أخطاء المتصفح ويقوللك السبب والتصليح خطوة خطوة، والصورة بتتحفظ مع البلاغ كمرجع. مش بيقرا الصورة نفسها لوحده — ده محتاج موديل بيشوف (في «اللي محتاج منك»).</p>';
  }
  function bugWire(rootEl) {
    var fileEl = rootEl.querySelector("#dv-bug-file");
    var prevEl = rootEl.querySelector("#dv-bug-prev");
    var inEl = rootEl.querySelector("#dv-bug-in");
    var outEl = rootEl.querySelector("#dv-bug-out");
    var listEl = rootEl.querySelector("#dv-bug-list");
    var shot = "";

    function showPrev(src) {
      shot = src || "";
      prevEl.innerHTML = shot ? '<div style="border:1px solid var(--my-line);border-radius:12px;overflow:hidden;margin-bottom:8px"><img src="' + shot + '" alt="لقطة الشاشة" style="width:100%;display:block"></div>' : "";
    }
    function diagnose() {
      var text = inEl.value || "";
      if (!text.trim()) { outEl.innerHTML = '<p class="dv-hint">الصق رسالة الخطأ الأول.</p>'; return; }
      var hits = bugMatch(text);
      if (!hits.length) {
        outEl.innerHTML = '<div style="border:1px solid var(--my-line);border-radius:10px;padding:10px;font-size:.84rem;line-height:1.9">مش لاقي الخطأ ده في القاعدة. جرّب تلزق أول سطر من الرسالة بس، أو شوف: اسم الملف والسطر اللي في اللقطة، والخطوة اللي عملتها قبل الخطأ.</div>';
        return;
      }
      outEl.innerHTML = hits.map(function (h) {
        return '<div style="border:1px solid var(--my-line);border-radius:12px;padding:12px;margin-bottom:8px">' +
          '<b style="font-size:.88rem">السبب: ' + esc(h.why) + '</b>' +
          '<ol style="margin:8px 0 0;padding-inline-start:18px;font-size:.82rem;line-height:1.95">' + h.fix.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join("") + '</ol></div>';
      }).join("");
    }
    function paintList() {
      var list = bugList();
      listEl.innerHTML = '<p class="dv-hint" style="margin-top:12px">البلاغات (' + money(list.length) + ')</p>' +
        (list.length ? list.map(function (b, i) {
          return '<div class="dv-file" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:.78rem">' + esc(b.text.slice(0, 70)) + '</b>' +
            '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-bdel="' + i + '">امسح</button></div>' +
            (b.shot ? '<img src="' + b.shot + '" alt="" style="width:100%;max-width:220px;border-radius:8px;margin-top:6px">' : '') +
            '<p class="dv-hint" style="margin:6px 0 0">' + esc(b.at) + '</p></div>';
        }).join("") : '<p class="dv-hint">مفيش بلاغات محفوظة.</p>');
      listEl.querySelectorAll("[data-bdel]").forEach(function (b) {
        b.addEventListener("click", function () {
          var l = bugList();
          l.splice(Number(b.getAttribute("data-bdel")), 1);
          bugSave(l); paintList();
        });
      });
    }
    fileEl.addEventListener("change", function () {
      var f = (fileEl.files || [])[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { showPrev(fr.result); };
      fr.readAsDataURL(f);
    });
    rootEl.querySelector("#dv-bug-paste").addEventListener("click", function () {
      if (!navigator.clipboard || !navigator.clipboard.read) { outEl.innerHTML = '<p class="dv-hint">المتصفح مش سامح باللزق من الحافظة — استخدم خانة الملف.</p>'; return; }
      navigator.clipboard.read().then(function (items) {
        var imgs = items.filter(function (it) { return it.types.some(function (t) { return t.indexOf("image") === 0; }); });
        if (!imgs.length) { outEl.innerHTML = '<p class="dv-hint">مفيش صورة في الحافظة.</p>'; return; }
        return imgs[0].getType("image/png").then(function (blob) {
          var fr = new FileReader();
          fr.onload = function () { showPrev(fr.result); };
          fr.readAsDataURL(blob);
        });
      }).catch(function () { outEl.innerHTML = '<p class="dv-hint">مش قادر أقرا الحافظة — استخدم خانة الملف.</p>'; });
    });
    rootEl.querySelector("#dv-bug-go").addEventListener("click", diagnose);
    rootEl.querySelector("#dv-bug-save").addEventListener("click", function () {
      var text = (inEl.value || "").trim();
      if (!text) { outEl.innerHTML = '<p class="dv-hint">مفيش رسالة خطأ تحفظها.</p>'; return; }
      var list = bugList();
      list.unshift({ text: text, shot: shot, at: new Date().toLocaleString("ar-EG") });
      bugSave(list.slice(0, 30));
      paintList();
    });
    paintList();
  }

  /* ---------- أداة ٢٠: سوق الإضافات ---------- */
  function mkTool(id, name, icon, desc, htmlFn, wireFn) {
    return { id: id, name: name, icon: icon, desc: desc, limit: "إضافة مثبّتة · مجاني", html: htmlFn, wire: wireFn };
  }
  var CATALOG = [
    { id: "uuid", name: "مولّد UUID", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M4 9h16M4 15h16M10 3L8 21M16 3l-2 18'/></svg>", desc: "يعمل مفاتيح فريدة بضغطة.", make: function () {
      return mkTool("uuid", "مولّد UUID", "", "مفاتيح فريدة جاهزة للنسخ.", function () {
        return '<div class="dv-row"><button class="dv-btn" type="button" id="dv-uuid-go">اعمل 5 مفاتيح</button></div><pre class="dv-out" id="dv-uuid-out">—</pre>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-uuid-go").addEventListener("click", function () {
          var out = [];
          for (var i = 0; i < 5; i += 1) out.push(crypto.randomUUID ? crypto.randomUUID() : "uuid-" + Date.now() + "-" + i);
          rootEl.querySelector("#dv-uuid-out").textContent = out.join("\n");
        });
      });
    } },
    { id: "b64", name: "Base64", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M4 9h16M4 15h16M10 3L8 21M16 3l-2 18'/></svg>", desc: "تشفير وفك Base64 للنص العربي.", make: function () {
      return mkTool("b64", "Base64", "", "تشفير وفك Base64.", function () {
        return '<div class="dv-row"><textarea class="dv-area" id="dv-b64-in" style="min-height:90px" placeholder="اكتب نص…"></textarea></div>' +
          '<div class="dv-row"><button class="dv-btn" type="button" id="dv-b64-enc">شفّر</button><button class="dv-btn dv-btn--g" type="button" id="dv-b64-dec">فك</button></div>' +
          '<pre class="dv-out" id="dv-b64-out">—</pre>';
      }, function (rootEl) {
        var inp = rootEl.querySelector("#dv-b64-in"), out = rootEl.querySelector("#dv-b64-out");
        function enc() { out.textContent = btoa(unescape(encodeURIComponent(inp.value))); }
        function dec() { try { out.textContent = decodeURIComponent(escape(atob(inp.value.trim()))); } catch (e) { out.textContent = "مش Base64 صحيح"; } }
        rootEl.querySelector("#dv-b64-enc").addEventListener("click", enc);
        rootEl.querySelector("#dv-b64-dec").addEventListener("click", dec);
      });
    } },
    { id: "hash", name: "SHA-256", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M5 11h14v10H5z'/><path d='M8 11V7a4 4 0 0 1 8 0v4'/></svg>", desc: "بصمة أي نص.", make: function () {
      return mkTool("hash", "SHA-256", "", "بصمة النص بالـSHA-256.", function () {
        return '<div class="dv-row"><input class="dv-in" id="dv-hash-in" placeholder="نص…"><button class="dv-btn" type="button" id="dv-hash-go">احسب</button></div><pre class="dv-out" id="dv-hash-out">—</pre>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-hash-go").addEventListener("click", function () {
          var txt = rootEl.querySelector("#dv-hash-in").value;
          crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt)).then(function (buf) {
            rootEl.querySelector("#dv-hash-out").textContent = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
          });
        });
      });
    } },
    { id: "jsonfmt", name: "منظّم JSON", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", desc: "ترتيب JSON والتحقق منه.", make: function () {
      return mkTool("jsonfmt", "منظّم JSON", "", "يرتّب JSON ويقول لو فيه غلط.", function () {
        return '<div class="dv-row"><textarea class="dv-area" id="dv-js-in" style="min-height:110px" placeholder="{&quot;a&quot;:1}"></textarea></div>' +
          '<div class="dv-row"><button class="dv-btn" type="button" id="dv-js-go">رتّب</button></div><pre class="dv-out" id="dv-js-out">—</pre>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-js-go").addEventListener("click", function () {
          var out = rootEl.querySelector("#dv-js-out");
          try { out.textContent = JSON.stringify(JSON.parse(rootEl.querySelector("#dv-js-in").value), null, 2); }
          catch (e) { out.textContent = " JSON فيه غلط: " + e.message; }
        });
      });
    } },
    { id: "pwgen", name: "مولّد باسورد", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M5 11h14v10H5z'/><path d='M8 11V7a4 4 0 0 1 7-2'/></svg>", desc: "باسورد قوي عشوائي حقيقي.", make: function () {
      return mkTool("pwgen", "مولّد باسورد", "", "باسورد قوي من crypto.", function () {
        return '<div class="dv-row"><input class="dv-in" id="dv-pw-len" type="number" value="20" style="max-width:100px"><button class="dv-btn" type="button" id="dv-pw-go">اعمل باسورد</button></div><pre class="dv-out" id="dv-pw-out">—</pre>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-pw-go").addEventListener("click", function () {
          var len = Math.max(8, Math.min(64, Number(rootEl.querySelector("#dv-pw-len").value) || 20));
          var chars = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_";
          var arr = crypto.getRandomValues(new Uint32Array(len));
          var out = "";
          for (var i = 0; i < len; i += 1) out += chars[arr[i] % chars.length];
          rootEl.querySelector("#dv-pw-out").textContent = out;
        });
      });
    } },
    { id: "dates", name: "فرق التواريخ", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><circle cx='12' cy='12' r='9'/><path d='M12 7v5l4 2'/></svg>", desc: "كام يوم بين تاريخين.", make: function () {
      return mkTool("dates", "فرق التواريخ", "", "عدد الأيام بين تاريخين.", function () {
        return '<div class="dv-row"><input class="dv-in" id="dv-dt-a" type="date"><input class="dv-in" id="dv-dt-b" type="date"><button class="dv-btn" type="button" id="dv-dt-go">احسب</button></div><p class="dv-hint" id="dv-dt-out">—</p>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-dt-go").addEventListener("click", function () {
          var a = rootEl.querySelector("#dv-dt-a").value, b = rootEl.querySelector("#dv-dt-b").value;
          if (!a || !b) { rootEl.querySelector("#dv-dt-out").textContent = "اختار التاريخين."; return; }
          var days = Math.round((new Date(b) - new Date(a)) / 86400000);
          rootEl.querySelector("#dv-dt-out").textContent = "الفرق " + money(Math.abs(days)) + " يوم" + (days < 0 ? " (التاريخ التاني قبل الأول)" : "") + " · يعني " + money(Math.abs(Math.round(days / 7))) + " أسبوع تقريبًا.";
        });
      });
    } },
    { id: "wordcount", name: "عدّاد كلمات", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M4 9h16M4 15h16M10 3L8 21M16 3l-2 18'/></svg>", desc: "كلمات وحروف وأسطر.", make: function () {
      return mkTool("wordcount", "عدّاد كلمات", "", "كلمات وحروف وأسطر.", function () {
        return '<div class="dv-row"><textarea class="dv-area" id="dv-wc-in" style="min-height:100px" placeholder="الصق النص…"></textarea></div><p class="dv-hint" id="dv-wc-out">—</p>';
      }, function (rootEl) {
        var inp = rootEl.querySelector("#dv-wc-in"), out = rootEl.querySelector("#dv-wc-out");
        inp.addEventListener("input", function () {
          var t = inp.value;
          var words = t.trim() ? t.trim().split(/\s+/).length : 0;
          out.textContent = money(words) + " كلمة · " + money(t.length) + " حرف · " + money(t.split("\n").length) + " سطر";
        });
      });
    } },
    { id: "palette", name: "مولّد ألوان", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M3 5h18v14H3z'/><path d='M3 15l5-5 4 4 3-3 6 6'/></svg>", desc: "6 ألوان متناسقة من لون واحد.", make: function () {
      return mkTool("palette", "مولّد ألوان", "", "تدرّج ألوان من لون أساسي.", function () {
        return '<div class="dv-row"><input class="dv-in" id="dv-pal-in" value="#111111" style="max-width:130px"><button class="dv-btn" type="button" id="dv-pal-go">اعمل تدرّج</button></div><div id="dv-pal-out" class="dv-row"></div>';
      }, function (rootEl) {
        rootEl.querySelector("#dv-pal-go").addEventListener("click", function () {
          var hex = rootEl.querySelector("#dv-pal-in").value.replace("#", "");
          if (!/^[0-9a-f]{6}$/i.test(hex)) return;
          var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
          var out = "";
          for (var i = 0; i < 6; i += 1) {
            var f = 1 - i * 0.14;
            var c = "rgb(" + Math.round(r * f + 255 * (1 - f)) + "," + Math.round(g * f + 255 * (1 - f)) + "," + Math.round(b * f + 255 * (1 - f)) + ")";
            out += '<div style="flex:1;min-width:56px;height:56px;border-radius:10px;background:' + c + ';display:grid;place-items:end center;font-size:.6rem;color:#fff;padding:4px">' + c.replace(/rgb\(|\)/g, "") + '</div>';
          }
          rootEl.querySelector("#dv-pal-out").innerHTML = out;
        });
      });
    } }
  ];
  function marketInstalled() { return read("dev.market", []); }
  function marketSave(list) { write("dev.market", list); }
  function marketTools() {
    var ids = marketInstalled();
    return CATALOG.filter(function (c) { return ids.indexOf(c.id) > -1; }).map(function (c) { return c.make(); });
  }
  function marketHtml() {
    return '<div id="dv-mkt-list"></div><p class="dv-hint">كل إضافة بتتثبّت في المطوّر كأداة كاملة بشاشتها. الثابت محفوظ على جهازك، وتقدر تشيلها في أي وقت.</p>';
  }
  function marketWire(rootEl) {
    var listEl = rootEl.querySelector("#dv-mkt-list");
    function paint() {
      var ids = marketInstalled();
      listEl.innerHTML = CATALOG.map(function (c) {
        var on = ids.indexOf(c.id) > -1;
        return '<div class="dv-file" style="display:block"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
          '<b>' + c.icon + " " + esc(c.name) + '</b>' +
          '<button class="dv-btn ' + (on ? "dv-btn--g" : "") + ' dv-btn--sm" type="button" data-mk="' + esc(c.id) + '">' + (on ? "إزالة" : "تثبيت") + '</button></div>' +
          '<p class="dv-hint" style="margin:6px 0 0">' + esc(c.desc) + '</p></div>';
      }).join("");
      listEl.querySelectorAll("[data-mk]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-mk");
          var cur = marketInstalled();
          if (cur.indexOf(id) > -1) cur = cur.filter(function (x) { return x !== id; });
          else cur.push(id);
          marketSave(cur);
          paint();
          var note = document.createElement("p");
          note.className = "dv-hint";
          note.textContent = "اتغيّرت الإضافات — بعمل تحديث للصفحة عشان تظهر في اللستة…";
          listEl.appendChild(note);
          setTimeout(function () { location.reload(); }, 900);
        });
      });
    }
    paint();
  }

  /* ---------- أداة ١٨: خزنة مفاتيح لكل مشروع ---------- */
  function vltLoad() {
    var v = read("dev.vault", null);
    if (!v || typeof v !== "object") v = { ver: 1, salt: "", projects: [], active: "" };
    if (!v.projects) v.projects = [];
    return v;
  }
  function vltSave(v) { write("dev.vault", v); return v; }
  function b64(buf) {
    var bytes = new Uint8Array(buf), out = "";
    for (var i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return btoa(out);
  }
  function unb64(str) {
    var raw = atob(str), bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  function vltKeyCache() { return window.__devVaultKey || null; }
  async function vltDerive(pass, saltB64, create) {
    var enc = new TextEncoder();
    var salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    var base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    var key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: 150000, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
    window.__devVaultKey = key;
    return { key: key, salt: b64(salt) };
  }
  async function vltEncrypt(text) {
    var key = vltKeyCache();
    if (!key) throw new Error("الخزنة مقفولة");
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(String(text)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function vltDecrypt(entry) {
    var key = vltKeyCache();
    if (!key) throw new Error("الخزنة مقفولة");
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(entry.iv) }, key, unb64(entry.ct));
    return new TextDecoder().decode(pt);
  }
  function vltHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-vlt-pass" type="password" placeholder="كلمة سر الخزنة (على جهازك بس)" style="max-width:260px">' +
      '<button class="dv-btn" type="button" id="dv-vlt-unlock">افتح الخزنة</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-vlt-lock">اقفل</button></div>' +
      '<div id="dv-vlt-state"></div><div id="dv-vlt-body"></div>' +
      '<p class="dv-hint">المفاتيح بتتخزّن مشفّرة (AES-GCM بمفتاح متولّد من كلمة السر بـPBKDF2) في المتصفح على جهازك — مش بتتبعت لأي سيرفر، ومحدش يقدر يقراها من غير كلمة السر. لو نسيت كلمة السر مفيش استرجاع، فاحفظها.</p>';
  }
  function vltWire(rootEl) {
    var passEl = rootEl.querySelector("#dv-vlt-pass");
    var stateEl = rootEl.querySelector("#dv-vlt-state");
    var bodyEl = rootEl.querySelector("#dv-vlt-body");

    function paint() {
      var v = vltLoad();
      var unlocked = !!vltKeyCache();
      stateEl.innerHTML = '<p class="dv-hint">' + (unlocked ? " الخزنة مفتوحة — " + money(v.projects.length) + " مشروع" : " الخزنة مقفولة") + '</p>';
      if (!unlocked) { bodyEl.innerHTML = ""; return; }
      var active = v.projects.filter(function (p) { return p.id === v.active; })[0] || v.projects[0];
      if (active) v.active = active.id;
      bodyEl.innerHTML = '<div class="dv-row"><select class="dv-sel" id="dv-vlt-proj" style="max-width:200px">' +
        v.projects.map(function (p) { return '<option value="' + esc(p.id) + '"' + (active && p.id === active.id ? " selected" : "") + '>' + esc(p.name) + '</option>'; }).join("") +
        '</select><input class="dv-in" id="dv-vlt-newproj" placeholder="مشروع جديد" style="max-width:180px">' +
        '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-vlt-addproj">ضيف مشروع</button></div>' +
        (active ? '<div class="dv-row"><input class="dv-in" id="dv-vlt-label" placeholder="اسم المفتاح (مثال: SUPABASE_ANON)" style="max-width:230px">' +
          '<input class="dv-in" id="dv-vlt-val" placeholder="قيمة المفتاح" style="max-width:230px" type="password">' +
          '<button class="dv-btn" type="button" id="dv-vlt-add">ضيف المفتاح</button></div>' +
          '<div id="dv-vlt-entries"></div>' : '<p class="dv-hint">ضيف مشروع الأول.</p>');

      var projSel = rootEl.querySelector("#dv-vlt-proj");
      if (projSel) projSel.addEventListener("change", function () { var vv = vltLoad(); vv.active = projSel.value; vltSave(vv); paint(); });
      var addProj = rootEl.querySelector("#dv-vlt-addproj");
      if (addProj) addProj.addEventListener("click", function () {
        var name = (rootEl.querySelector("#dv-vlt-newproj").value || "").trim();
        if (!name) return;
        var vv = vltLoad();
        var id = "p" + Date.now();
        vv.projects.push({ id: id, name: name, entries: [] });
        vv.active = id;
        vltSave(vv); paint();
      });
      var addBtn = rootEl.querySelector("#dv-vlt-add");
      if (addBtn) addBtn.addEventListener("click", function () {
        var label = (rootEl.querySelector("#dv-vlt-label").value || "").trim();
        var val = rootEl.querySelector("#dv-vlt-val").value;
        if (!label || !val) return;
        vltEncrypt(val).then(function (enc) {
          var vv = vltLoad();
          var pj = vv.projects.filter(function (x) { return x.id === vv.active; })[0];
          if (!pj) return;
          pj.entries = pj.entries || [];
          pj.entries.push({ id: "e" + Date.now(), label: label, iv: enc.iv, ct: enc.ct });
          vltSave(vv);
          rootEl.querySelector("#dv-vlt-label").value = "";
          rootEl.querySelector("#dv-vlt-val").value = "";
          paint();
        }).catch(function (e) { stateEl.innerHTML = '<p class="dv-hint dv-hint--bad">' + esc(e.message) + '</p>'; });
      });

      var entriesEl = rootEl.querySelector("#dv-vlt-entries");
      if (!entriesEl || !active) return;
      var list = active.entries || [];
      entriesEl.innerHTML = list.length ? '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>المفتاح</th><th>القيمة</th><th></th></tr></thead><tbody>' +
        list.map(function (e) {
          return '<tr><td><b dir="ltr" style="font-size:.76rem">' + esc(e.label) + '</b></td><td><span dir="ltr" id="dv-vlt-v-' + esc(e.id) + '" style="font-size:.76rem">••••••••</span></td>' +
            '<td><button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-rev="' + esc(e.id) + '">اظهر</button> ' +
            '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-cp="' + esc(e.id) + '">انسخ</button> ' +
            '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-rm="' + esc(e.id) + '">امسح</button></td></tr>';
        }).join("") + '</tbody></table></div>' : '<p class="dv-hint">مفيش مفاتيح في المشروع ده لسه.</p>';

      entriesEl.querySelectorAll("[data-rev]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-rev");
          var cell = rootEl.querySelector("#dv-vlt-v-" + id);
          if (cell.getAttribute("data-open") === "1") { cell.textContent = "••••••••"; cell.setAttribute("data-open", "0"); b.textContent = "اظهر"; return; }
          var vv = vltLoad();
          var pj = vv.projects.filter(function (x) { return x.id === vv.active; })[0];
          var entry = (pj.entries || []).filter(function (e) { return e.id === id; })[0];
          vltDecrypt(entry).then(function (val) { cell.textContent = val; cell.setAttribute("data-open", "1"); b.textContent = "اخفي"; });
        });
      });
      entriesEl.querySelectorAll("[data-cp]").forEach(function (b) {
        b.addEventListener("click", function () {
          var vv = vltLoad();
          var pj = vv.projects.filter(function (x) { return x.id === vv.active; })[0];
          var entry = (pj.entries || []).filter(function (e) { return e.id === b.getAttribute("data-cp"); })[0];
          vltDecrypt(entry).then(function (val) { if (navigator.clipboard) navigator.clipboard.writeText(val); b.textContent = "اتنسخ"; });
        });
      });
      entriesEl.querySelectorAll("[data-rm]").forEach(function (b) {
        b.addEventListener("click", function () {
          var vv = vltLoad();
          var pj = vv.projects.filter(function (x) { return x.id === vv.active; })[0];
          pj.entries = (pj.entries || []).filter(function (e) { return e.id !== b.getAttribute("data-rm"); });
          vltSave(vv); paint();
        });
      });
    }

    rootEl.querySelector("#dv-vlt-unlock").addEventListener("click", function () {
      var pass = passEl.value || "";
      if (pass.length < 6) { stateEl.innerHTML = '<p class="dv-hint dv-hint--bad">كلمة السر ٦ حروف على الأقل.</p>'; return; }
      var v = vltLoad();
      stateEl.innerHTML = '<p class="dv-hint">بفتح…</p>';
      vltDerive(pass, v.salt, !v.salt).then(function (res) {
        var vv = vltLoad();
        if (!vv.salt) { vv.salt = res.salt; vltSave(vv); }
        var withData = vv.projects.some(function (p) { return (p.entries || []).length; });
        if (withData) {
          var first = null;
          vv.projects.forEach(function (p) { (p.entries || []).forEach(function (e) { if (!first) first = e; }); });
          return vltDecrypt(first).then(function () { paint(); }).catch(function () {
            window.__devVaultKey = null;
            stateEl.innerHTML = '<p class="dv-hint dv-hint--bad">كلمة السر غلط — الخزنة فيها بيانات مش بتتفتح بالكلمة دي.</p>';
          });
        }
        paint();
      }).catch(function (e) { stateEl.innerHTML = '<p class="dv-hint dv-hint--bad">' + esc(e.message || e) + '</p>'; });
    });
    rootEl.querySelector("#dv-vlt-lock").addEventListener("click", function () {
      window.__devVaultKey = null;
      passEl.value = "";
      paint();
    });
    paint();
  }

  /* ---------- أداة ١٩: قياس أداء الموقع ---------- */
  function perfBytes(b) {
    b = Number(b) || 0;
    if (b < 1024) return money(b) + " بايت";
    if (b < 1048576) return money(Math.round(b / 1024)) + " كيلو";
    return (b / 1048576).toFixed(2) + " ميجا";
  }
  function perfAdvice(files, html) {
    var tips = [];
    var total = files.reduce(function (n, f) { return n + f.size; }, 0);
    var imgs = files.filter(function (f) { return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(f.name); });
    var bigImgs = imgs.filter(function (f) { return f.size > 200 * 1024; });
    if (bigImgs.length) tips.push("فيه " + money(bigImgs.length) + " صورة أكبر من ٢٠٠ كيلو — اضغطها لـWebP أو قلّل أبعادها. أكبرهم: " + bigImgs.sort(function (a, b) { return b.size - a.size; })[0].name + " (" + perfBytes(bigImgs[0].size) + ").");
    if (total > 3 * 1048576) tips.push("الحجم الكلي " + perfBytes(total) + " — كبير على الموبايل. شيل الملفات اللي مش مستخدمة وقلّل الصور.");
    if (html) {
      var imgTags = (html.match(/<img\b[^>]*>/gi) || []);
      var noLazy = imgTags.filter(function (t) { return !/loading\s*=\s*["']?lazy/i.test(t); });
      if (noLazy.length) tips.push(money(noLazy.length) + " صورة من غير loading=\"lazy\" — الصور اللي تحت الشاشة بتتحمّل بدري وبتقلل السرعة.");
      var noDim = imgTags.filter(function (t) { return !/width\s*=/i.test(t) || !/height\s*=/i.test(t); });
      if (noDim.length) tips.push(money(noDim.length) + " صورة من غير width/height — الصفحة بتترعش وهي بتحمّل.");
      var scripts = (html.match(/<script\b[^>]*src=[^>]*>/gi) || []);
      var blocking = scripts.filter(function (t) { return !/defer|async|type\s*=\s*["']?module/i.test(t); });
      if (blocking.length) tips.push(money(blocking.length) + " سكربت خارجي من غير defer/async — بيوقف رسم الصفحة.");
      if (/cdn\.tailwindcss\.com/.test(html)) tips.push("بتستخدم Tailwind من الـCDN — في الإنتاج ابني CSS مصغّر بداله (بيوفّر مئات الكيلو).");
      var inline = (html.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) || []).join("").length;
      if (inline > 40 * 1024) tips.push("فيه " + perfBytes(inline) + " CSS مكتوب جوه الصفحة — نقله لملف واحد يخلّي المتصفح يكاشه.");
    }
    if (!tips.length) tips.push("مفيش مشاكل واضحة في القياس ده. جرّب تقيس صفحة فيها صور كتير عشان تشوف الفرق.");
    return tips;
  }
  function perfHtml() {
    return '<div class="dv-row"><input class="dv-in" id="dv-perf-file" type="file" multiple style="max-width:280px">' +
      '<button class="dv-btn" type="button" id="dv-perf-go">قيس الملفات</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-perf-here">قيس الصفحة اللي إنت عليها</button></div>' +
      '<div id="dv-perf-out"></div>' +
      '<p class="dv-hint">القياس من ملفاتك على جهازك: الحجم الكلي، أكبر ٥ ملفات، وفحص HTML (صور من غير lazy، صور من غير مقاس، سكربتات blocking، CSS جوّه الصفحة). وزرار «قيس الصفحة اللي إنت عليها» بياخد أرقام حقيقية من المتصفح (زمن التحميل وعدد الملفات وحجمها).</p>';
  }
  function perfWire(rootEl) {
    var fileEl = rootEl.querySelector("#dv-perf-file");
    var outEl = rootEl.querySelector("#dv-perf-out");

    function render(files, html) {
      if (!files.length) { outEl.innerHTML = '<p class="dv-hint">مفيش ملفات. اختار ملفات المشروع الأول.</p>'; return; }
      var total = files.reduce(function (n, f) { return n + f.size; }, 0);
      var top = files.slice().sort(function (a, b) { return b.size - a.size; }).slice(0, 5);
      var tips = perfAdvice(files, html);
      outEl.innerHTML = '<p class="dv-hint">' + money(files.length) + ' ملف · ' + perfBytes(total) + '</p>' +
        '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>أكبر ٥ ملفات</th><th>الحجم</th></tr></thead><tbody>' +
        top.map(function (f) { return '<tr><td><b dir="ltr" style="font-size:.74rem">' + esc(f.name) + '</b></td><td>' + perfBytes(f.size) + '</td></tr>'; }).join("") +
        '</tbody></table></div>' +
        '<div class="dv-row" style="margin-top:10px;display:block"><b style="font-size:.84rem">إيه اللي يتظبط</b>' +
        '<ul style="margin:8px 0 0;padding-inline-start:18px;font-size:.82rem;line-height:1.9">' +
        tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join("") + '</ul></div>';
    }

    function readFiles(list) {
      var arr = Array.prototype.slice.call(list || []);
      if (!arr.length) return;
      Promise.all(arr.map(function (f) {
        var isText = /\.(html?|css|js|json|svg|txt|md)$/i.test(f.name);
        return (isText ? f.text() : Promise.resolve("")).then(function (txt) {
          return { name: f.name, size: f.size, text: txt };
        });
      })).then(function (rows) {
        var html = rows.filter(function (r) { return /\.html?$/i.test(r.name); }).map(function (r) { return r.text; }).join("\n");
        render(rows, html);
      });
    }

    fileEl.addEventListener("change", function () { readFiles(fileEl.files); });
    rootEl.querySelector("#dv-perf-go").addEventListener("click", function () { readFiles(fileEl.files); });
    rootEl.querySelector("#dv-perf-here").addEventListener("click", function () {
      var nav = (performance.getEntriesByType("navigation") || [])[0] || {};
      var res = performance.getEntriesByType("resource") || [];
      var resBytes = res.reduce(function (n, r) { return n + (r.transferSize || r.encodedBodySize || 0); }, 0);
      var slow = res.slice().sort(function (a, b) { return (b.duration || 0) - (a.duration || 0); }).slice(0, 5);
      outEl.innerHTML = '<p class="dv-hint">الصفحة دي: ' + esc(location.pathname) + '</p>' +
        '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>المقياس</th><th>الرقم</th></tr></thead><tbody>' +
        '<tr><td>زمن التحميل الكامل</td><td>' + (nav.loadEventEnd ? Math.round(nav.loadEventEnd) + " مللي" : "—") + '</td></tr>' +
        '<tr><td>أول رسم للمحتوى</td><td>' + (nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) + " مللي" : "—") + '</td></tr>' +
        '<tr><td>عدد الملفات المحمّلة</td><td>' + money(res.length) + '</td></tr>' +
        '<tr><td>حجم اللي اتحمّل فعلاً</td><td>' + (resBytes ? perfBytes(resBytes) : "مش متاح (ملفات مكاشة أو من دومين تاني)") + '</td></tr>' +
        '</tbody></table></div>' +
        '<p class="dv-hint">أبطأ ٥ ملفات: ' + (slow.length ? slow.map(function (r) { return esc(r.name.split("/").pop()) + " (" + Math.round(r.duration) + " مللي)"; }).join(" · ") : "—") + '</p>';
    });
    outEl.innerHTML = '<p class="dv-hint">اختار ملفات المشروع (أو زرار «قيس الصفحة اللي إنت عليها») وابدأ.</p>';
  }

  /* ---------- أداة ١٧: فحص أمان قبل النشر ---------- */
  var SECRET_RULES = [
    { id: "aws", name: "مفتاح AWS", re: /AKIA[0-9A-Z]{16}/g, sev: "خطر" },
    { id: "pk", name: "مفتاح خاص (Private Key)", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, sev: "خطر" },
    { id: "openai", name: "مفتاح OpenAI", re: /sk-[A-Za-z0-9_-]{20,}/g, sev: "خطر" },
    { id: "github", name: "توكن GitHub", re: /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, sev: "خطر" },
    { id: "google", name: "مفتاح Google API", re: /AIza[0-9A-Za-z\-_]{30,}/g, sev: "خطر" },
    { id: "slack", name: "توكن Slack", re: /xox[baprs]-[A-Za-z0-9-]{10,}/g, sev: "خطر" },
    { id: "jwt_service", name: "JWT بصلاحية الخدمة (service role)", re: /"role"\s*:\s*"service[_]role"/g, sev: "خطر" },
    { id: "sb_key", name: "مفتاح Supabase (sb_secret / sb_publishable)", re: /sb_(secret|publishable)_[A-Za-z0-9_\-]{10,}/g, sev: "متوسط" },
    { id: "assign", name: "متغير اسمه سر/باسورد/توكن وعليه قيمة", re: /(api[_-]?key|secret|password|passwd|token|access[_-]?key)\s*[:=]\s*["'][^"'\s]{8,}["']/gi, sev: "متوسط" },
    { id: "conn", name: "لينك قاعدة بيانات فيه باسورد", re: /(postgres|mysql|mongodb(?:\+srv)?):\/\/[^\s:@]+:[^\s@]+@/gi, sev: "خطر" },
    { id: "bearer", name: "توكن Bearer مكتوب في الكود", re: /Bearer\s+[A-Za-z0-9\-._~+\/]{20,}/g, sev: "متوسط" }
  ];
  function secMask(v) {
    var t = String(v);
    if (t.length <= 10) return t.slice(0, 2) + "••••";
    return t.slice(0, 6) + "••••••" + t.slice(-4);
  }
  function secScan(text) {
    var hits = [];
    var lines = String(text || "").split("\n");
    SECRET_RULES.forEach(function (rule) {
      lines.forEach(function (line, i) {
        var re = new RegExp(rule.re.source, rule.re.flags);
        var m;
        while ((m = re.exec(line))) {
          hits.push({ rule: rule.name, sev: rule.sev, line: i + 1, value: m[0], masked: secMask(m[0]) });
          if (!re.global) break;
        }
      });
    });
    return hits;
  }
  function secClean(text) {
    var out = String(text || "");
    SECRET_RULES.forEach(function (rule) {
      var re = new RegExp(rule.re.source, rule.re.flags.indexOf("g") > -1 ? rule.re.flags : rule.re.flags + "g");
      out = out.replace(re, function (m) { return secMask(m); });
    });
    return out;
  }
  function secHtml() {
    return '<div class="dv-row"><textarea class="dv-area" id="dv-sec-in" style="min-height:130px" placeholder="الصق الكود أو ملف .env هنا قبل ما تنشر…"></textarea></div>' +
      '<div class="dv-row"><input class="dv-in" id="dv-sec-file" type="file" multiple style="max-width:260px">' +
      '<button class="dv-btn" type="button" id="dv-sec-go">افحص</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-sec-clean">امسح الأسرار من النص</button></div>' +
      '<div id="dv-sec-out"></div>' +
      '<p class="dv-hint">الفحص بالأنماط المعروفة (AWS، OpenAI، GitHub، Google، Slack، مفاتيح خاصة، لينكات قواعد بيانات، متغيرات اسمها سر أو باسورد). بيلقط اللي مكتوب صريح — مش بديل عن مراجعة بشرية، ومش بيبعت أي حاجة لأي مكان.</p>';
  }
  function secWire(rootEl) {
    var inEl = rootEl.querySelector("#dv-sec-in");
    var fileEl = rootEl.querySelector("#dv-sec-file");
    var outEl = rootEl.querySelector("#dv-sec-out");

    function render(hits, label) {
      if (!hits.length) {
        outEl.innerHTML = '<div style="border:1px solid #111111;background:color-mix(in srgb,#111111 10%,transparent);border-radius:10px;padding:10px;font-size:.84rem"> مفيش أسرار واضحة' + (label ? " في " + esc(label) : "") + '. لو المفتاح جوه صورة أو مشفّر مش هيبان هنا.</div>';
        return;
      }
      var danger = hits.filter(function (h) { return h.sev === "خطر"; }).length;
      outEl.innerHTML = '<div style="border:1px solid #b91c1c;background:color-mix(in srgb,#b91c1c 10%,transparent);border-radius:10px;padding:10px;font-size:.84rem;margin-bottom:8px"> ' + money(hits.length) + ' حاجة مكشوفة (' + money(danger) + ' خطر). متعملش نشر قبل ما تشيلها.</div>' +
        '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>النوع</th><th>الخطورة</th><th>سطر</th><th>القيمة</th></tr></thead><tbody>' +
        hits.map(function (h) {
          return '<tr><td>' + esc(h.rule) + '</td><td><span class="dv-chip" style="background:color-mix(in srgb,' + (h.sev === "خطر" ? "#b91c1c" : "#b45309") + ' 16%,transparent);color:' + (h.sev === "خطر" ? "#b91c1c" : "#b45309") + '">' + esc(h.sev) + '</span></td><td>' + money(h.line) + '</td><td><b dir="ltr" style="font-size:.72rem">' + esc(h.masked) + '</b></td></tr>';
        }).join("") + '</tbody></table></div>';
    }

    function scanText() {
      render(secScan(inEl.value), "");
    }
    rootEl.querySelector("#dv-sec-go").addEventListener("click", scanText);
    rootEl.querySelector("#dv-sec-clean").addEventListener("click", function () {
      inEl.value = secClean(inEl.value);
      scanText();
    });
    fileEl.addEventListener("change", function () {
      var files = Array.prototype.slice.call(fileEl.files || []);
      if (!files.length) return;
      Promise.all(files.map(function (f) {
        return f.text().then(function (t) { return { name: f.name, text: t }; });
      })).then(function (list) {
        var all = [];
        list.forEach(function (f) {
          secScan(f.text).forEach(function (h) { h.rule = f.name + " · " + h.rule; all.push(h); });
        });
        render(all, list.map(function (f) { return f.name; }).join(", "));
        inEl.value = list.map(function (f) { return f.text; }).join("\n\n");
      });
    });
    scanText();
  }

  /* ---------- أداة ١٥: تصميم واجهة ← HTML/Tailwind ---------- */
  function uiLayouts() {
    return {
      landing: function (o) {
        return '<header class="flex items-center justify-between px-6 py-4 border-b border-slate-200/60">' +
          '<b class="text-lg font-extrabold">' + esc(o.name) + '</b>' +
          '<a class="rounded-xl px-4 py-2 text-white text-sm font-bold" style="background:' + o.color + '" href="#">ابدأ</a></header>' +
          '<section class="px-6 py-14 text-center"><h1 class="text-3xl font-extrabold leading-snug">' + esc(o.hero) + '</h1>' +
          '<p class="mt-3 text-slate-500 text-sm">' + esc(o.sub) + '</p>' +
          '<div class="mt-6 flex gap-3 justify-center"><a class="rounded-xl px-5 py-3 text-white font-bold text-sm" style="background:' + o.color + '" href="#">جرّب مجانًا</a>' +
          '<a class="rounded-xl px-5 py-3 font-bold text-sm border border-slate-300" href="#">اعرف أكتر</a></div></section>' +
          '<section class="px-6 pb-14 grid gap-4 sm:grid-cols-3">' + [1, 2, 3].map(function (i) {
            return '<div class="rounded-2xl border border-slate-200 p-4"><div class="h-9 w-9 rounded-lg mb-3" style="background:' + o.color + '22"></div>' +
              '<b class="block text-sm">ميزة ' + i + '</b><p class="mt-1 text-xs text-slate-500 leading-6">شرح قصير للميزة دي في سطرين.</p></div>';
          }).join("") + '</section>';
      },
      cards: function (o) {
        return '<div class="p-6"><h2 class="text-xl font-extrabold mb-1">' + esc(o.name) + '</h2><p class="text-sm text-slate-500 mb-5">' + esc(o.sub) + '</p>' +
          '<div class="grid gap-4 sm:grid-cols-2">' + [1, 2, 3, 4].map(function (i) {
            return '<article class="rounded-2xl border border-slate-200 p-4"><div class="flex items-center justify-between"><b class="text-sm">عنصر ' + i + '</b>' +
              '<span class="text-xs font-bold rounded-full px-2 py-1" style="background:' + o.color + '1a;color:' + o.color + '">جديد</span></div>' +
              '<p class="mt-2 text-xs text-slate-500 leading-6">تفاصيل قصيرة عن العنصر.</p></article>';
          }).join("") + '</div></div>';
      },
      form: function (o) {
        return '<div class="p-6 max-w-md mx-auto"><h2 class="text-xl font-extrabold mb-1">' + esc(o.name) + '</h2><p class="text-sm text-slate-500 mb-5">' + esc(o.sub) + '</p>' +
          '<form class="grid gap-3">' + ["الاسم", "الإيميل", "الرسالة"].map(function (l, i) {
            return '<label class="grid gap-1 text-xs font-bold">' + l + (i === 2 ? '<textarea rows="4" class="rounded-xl border border-slate-300 p-3 text-sm"></textarea>' : '<input class="rounded-xl border border-slate-300 p-3 text-sm">') + '</label>';
          }).join("") + '<button type="button" class="mt-2 rounded-xl px-5 py-3 text-white font-bold text-sm" style="background:' + o.color + '">إرسال</button></form></div>';
      },
      table: function (o) {
        var rows = [["كفتة", "4", "كيلو", "320"], ["فراخ", "12", "كيلو", "1,140"], ["لحمة", "2", "كيلو", "600"]];
        return '<div class="p-6"><h2 class="text-xl font-extrabold mb-1">' + esc(o.name) + '</h2><p class="text-sm text-slate-500 mb-4">' + esc(o.sub) + '</p>' +
          '<div class="overflow-x-auto rounded-2xl border border-slate-200"><table class="w-full text-sm"><thead><tr class="text-right" style="background:' + o.color + '14">' +
          ["الصنف", "الكمية", "الوحدة", "الإجمالي"].map(function (h) { return '<th class="p-3 font-extrabold">' + h + '</th>'; }).join("") + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr class="border-t border-slate-100">' + r.map(function (c) { return '<td class="p-3">' + c + '</td>'; }).join("") + '</tr>'; }).join("") +
          '</tbody></table></div></div>';
      },
      dashboard: function (o) {
        return '<div class="p-6"><h2 class="text-xl font-extrabold mb-4">' + esc(o.name) + '</h2>' +
          '<div class="grid gap-3 sm:grid-cols-3 mb-5">' + [["الطلبات", "24"], ["الإيراد", "8,400"], ["المتأخر", "3"]].map(function (k) {
            return '<div class="rounded-2xl border border-slate-200 p-4"><span class="text-xs text-slate-500">' + k[0] + '</span><b class="block text-2xl mt-1" style="color:' + o.color + '">' + k[1] + '</b></div>';
          }).join("") + '</div>' +
          '<div class="rounded-2xl border border-slate-200 p-4"><div class="flex items-end gap-2 h-32">' +
          [40, 65, 50, 80, 60, 90, 70].map(function (h) { return '<div class="flex-1 rounded-t-lg" style="height:' + h + '%;background:' + o.color + '"></div>'; }).join("") +
          '</div></div></div>';
      }
    };
  }
  function uiHtml() {
    return '<div class="dv-row"><select class="dv-sel" id="dv-ui-kind" style="max-width:200px">' +
      '<option value="landing">لاندنج</option><option value="cards">بطاقات</option><option value="form">فورم</option><option value="table">جدول</option><option value="dashboard">لوحة</option></select>' +
      '<input class="dv-in" id="dv-ui-color" value="#111111" style="max-width:120px" aria-label="اللون">' +
      '<select class="dv-sel" id="dv-ui-dir" style="max-width:120px"><option value="rtl">عربي RTL</option><option value="ltr">English LTR</option></select></div>' +
      '<div class="dv-row"><input class="dv-in" id="dv-ui-name" placeholder="اسم المشروع" value="مشروعي"><input class="dv-in" id="dv-ui-hero" placeholder="عنوان الهيرو" value="شغل مرتب من غير تعب"></div>' +
      '<div class="dv-row"><input class="dv-in" id="dv-ui-sub" placeholder="سطر توضيحي" value="كل حاجة في مكان واحد، وسريعة على الموبايل.">' +
      '<button class="dv-btn" type="button" id="dv-ui-go">اعمل التصميم</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-ui-dl">نزّل index.html</button></div>' +
      '<div id="dv-ui-preview"></div><pre class="dv-out" id="dv-ui-code" style="margin-top:10px"></pre>' +
      '<p class="dv-hint">بيطلّع صفحة HTML واحدة بـTailwind (CDN) — تفتح على طول في أي متصفح، وتقدر تنزّلها وتعدّل فيها. المعاينة فوق بتشتغل فعلاً بنفس الكود اللي تحت.</p>';
  }
  function uiWire(rootEl) {
    var kindEl = rootEl.querySelector("#dv-ui-kind");
    var colorEl = rootEl.querySelector("#dv-ui-color");
    var dirEl = rootEl.querySelector("#dv-ui-dir");
    var nameEl = rootEl.querySelector("#dv-ui-name");
    var heroEl = rootEl.querySelector("#dv-ui-hero");
    var subEl = rootEl.querySelector("#dv-ui-sub");
    var prevEl = rootEl.querySelector("#dv-ui-preview");
    var codeEl = rootEl.querySelector("#dv-ui-code");
    var last = "";

    function build() {
      var o = {
        name: (nameEl.value || "مشروعي").trim(),
        hero: (heroEl.value || "").trim(),
        sub: (subEl.value || "").trim(),
        color: /^#[0-9a-f]{3,8}$/i.test((colorEl.value || "").trim()) ? colorEl.value.trim() : "#111111",
        dir: dirEl.value === "ltr" ? "ltr" : "rtl"
      };
      var body = (uiLayouts()[kindEl.value] || uiLayouts().landing)(o);
      last = '<!doctype html>\n<html lang="' + (o.dir === "rtl" ? "ar" : "en") + '" dir="' + o.dir + '">\n<head>\n<meta charset="utf-8">\n' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' + esc(o.name) + '</title>\n' +
        '<script src="https://cdn.tailwindcss.com"><\/script>\n</head>\n<body class="bg-white text-slate-900" style="font-family:system-ui,\'Segoe UI\',Tahoma,sans-serif">\n' +
        body + '\n</body>\n</html>\n';
      codeEl.textContent = last;
      prevEl.innerHTML = '<div style="border:1px solid var(--my-line);border-radius:12px;overflow:hidden;background:#fff"><iframe id="dv-ui-frame" sandbox="allow-scripts allow-same-origin" style="width:100%;height:360px;border:0" title="معاينة التصميم"></iframe></div>';
      var f = rootEl.querySelector("#dv-ui-frame");
      if (f) f.srcdoc = last;
    }

    rootEl.querySelector("#dv-ui-go").addEventListener("click", build);
    rootEl.querySelector("#dv-ui-dl").addEventListener("click", function () {
      if (!last) build();
      download("index.html", new Blob([last], { type: "text/html;charset=utf-8" }));
    });
    build();
  }

  /* ---------- أداة ١٣: ERD + migrations ---------- */
  function erdParse(sql) {
    var text = String(sql || "");
    var tables = [];
    var re = /create\s+table\s+(?:if\s+not\s+exists\s+)?["'`]?([a-zA-Z_][\w]*)["'`]?\s*\(([\s\S]*?)\)\s*;/gi;
    var m;
    while ((m = re.exec(text))) {
      var name = m[1];
      var body = m[2];
      var cols = [];
      var fks = [];
      var parts = body.split(/,(?![^()]*\))/);
      parts.forEach(function (raw) {
        var line = raw.trim().replace(/\s+/g, " ");
        if (!line) return;
        if (/^(primary|unique|foreign|constraint|check)\b/i.test(line)) {
          var fk = /foreign\s+key\s*\(([^)]+)\)\s*references\s+["'`]?([\w]+)["'`]?\s*(?:\(([^)]+)\))?/i.exec(line);
          if (fk) fks.push({ from: fk[1].trim(), to: fk[2], toCol: (fk[3] || "id").trim() });
          return;
        }
        var cm = /^["'`]?([a-zA-Z_][\w]*)["'`]?\s+([a-zA-Z]+(?:\([^)]*\))?)([\s\S]*)$/.exec(line);
        if (!cm) return;
        var rest = cm[3] || "";
        var col = {
          name: cm[1],
          type: cm[2].toUpperCase(),
          pk: /primary\s+key/i.test(rest),
          notNull: /not\s+null/i.test(rest),
          unique: /unique/i.test(rest)
        };
        var ref = /references\s+["'`]?([\w]+)["'`]?\s*(?:\(([^)]+)\))?/i.exec(rest);
        if (ref) fks.push({ from: col.name, to: ref[1], toCol: (ref[2] || "id").trim() });
        cols.push(col);
      });
      tables.push({ name: name, cols: cols, fks: fks });
    }
    return tables;
  }
  function erdSvg(tables) {
    if (!tables.length) return "";
    var W = 720, BW = 200, BH = 26, GAP = 26;
    var perRow = 3;
    var boxes = tables.map(function (t, i) {
      var col = i % perRow, row = Math.floor(i / perRow);
      var x = 12 + col * (BW + GAP);
      var y = 14 + row * (BH * 2.6 + 40);
      return { t: t, x: x, y: y, h: BH + t.cols.length * 18 + 10 };
    });
    var H = boxes.reduce(function (mx, b) { return Math.max(mx, b.y + b.h + 16); }, 60);
    var pos = {};
    boxes.forEach(function (b) { pos[b.t.name] = b; });
    var lines = "";
    boxes.forEach(function (b) {
      b.t.fks.forEach(function (fk) {
        var target = pos[fk.to];
        if (!target) return;
        var x1 = b.x + BW / 2, y1 = b.y + b.h / 2;
        var x2 = target.x + BW / 2, y2 = target.y + target.h / 2;
        lines += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#0369a1" stroke-width="1.4" stroke-dasharray="5 4" opacity=".65"/>';
      });
    });
    var nodes = boxes.map(function (b) {
      var rows = b.t.cols.map(function (c, i) {
        return '<text x="' + (b.x + 10) + '" y="' + (b.y + BH + 14 + i * 18) + '" font-size="11" fill="#334155" direction="ltr">' +
          (c.pk ? " " : "") + c.name + '  <tspan fill="#94a3b8">' + c.type + '</tspan></text>';
      }).join("");
      return '<g><rect x="' + b.x + '" y="' + b.y + '" width="' + BW + '" height="' + b.h + '" rx="10" fill="#fff" stroke="#cbd5e1"/>' +
        '<rect x="' + b.x + '" y="' + b.y + '" width="' + BW + '" height="' + BH + '" rx="10" fill="#0369a1"/>' +
        '<text x="' + (b.x + 10) + '" y="' + (b.y + 18) + '" font-size="12" font-weight="700" fill="#fff" direction="ltr">' + esc(b.t.name) + '</text>' +
        rows + '</g>';
    }).join("");
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="background:#f8fafc;border-radius:12px">' + lines + nodes + '</svg>';
  }
  function erdMigrate(tables) {
    var up = [], down = [];
    tables.forEach(function (t) {
      var cols = t.cols.map(function (c) {
        return "  " + c.name + " " + c.type + (c.pk ? " PRIMARY KEY" : "") + (c.notNull && !c.pk ? " NOT NULL" : "") + (c.unique && !c.pk ? " UNIQUE" : "");
      });
      var fks = t.fks.map(function (fk) {
        return "  FOREIGN KEY (" + fk.from + ") REFERENCES " + fk.to + "(" + fk.toCol + ")";
      });
      up.push("CREATE TABLE " + t.name + " (\n" + cols.concat(fks).join(",\n") + "\n);");
    });
    tables.slice().reverse().forEach(function (t) {
      down.push("DROP TABLE IF EXISTS " + t.name + ";");
    });
    return { up: up.join("\n\n"), down: down.join("\n") };
  }
  function erdHtml() {
    return '<div class="dv-row"><textarea class="dv-area" id="dv-erd-in" style="min-height:120px" placeholder="CREATE TABLE users (id SERIAL PRIMARY KEY, name TEXT NOT NULL);&#10;CREATE TABLE orders (id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id), total NUMERIC);"></textarea></div>' +
      '<div class="dv-row"><button class="dv-btn" type="button" id="dv-erd-go">اعمل المخطّط</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-erd-dl">نزّل migration.sql</button></div>' +
      '<div id="dv-erd-summary"></div><div id="dv-erd-svg"></div><div id="dv-erd-sql"></div>' +
      '<p class="dv-hint">بيقرا CREATE TABLE (مع REFERENCES) ويطلّع: مخطّط علاقات مرسوم، وملف migration فيه up وdown بالترتيب الصح. مش بيعمل اتصال بأي قاعدة بيانات — كله على الكود اللي بتلزقه.</p>';
  }
  function erdWire(rootEl) {
    var input = rootEl.querySelector("#dv-erd-in");
    var sumEl = rootEl.querySelector("#dv-erd-summary");
    var svgEl = rootEl.querySelector("#dv-erd-svg");
    var sqlEl = rootEl.querySelector("#dv-erd-sql");
    var last = { up: "", down: "" };
    function run() {
      var tables = erdParse(input.value);
      if (!tables.length) {
        sumEl.innerHTML = '<p class="dv-hint">مفيش CREATE TABLE في النص ده. جرّب: CREATE TABLE users (id SERIAL PRIMARY KEY, name TEXT NOT NULL);</p>';
        svgEl.innerHTML = ""; sqlEl.innerHTML = "";
        return;
      }
      var cols = tables.reduce(function (n, t) { return n + t.cols.length; }, 0);
      var fks = tables.reduce(function (n, t) { return n + t.fks.length; }, 0);
      last = erdMigrate(tables);
      sumEl.innerHTML = '<p class="dv-hint">' + money(tables.length) + ' جدول · ' + money(cols) + ' عمود · ' + money(fks) + ' علاقة</p>';
      svgEl.innerHTML = erdSvg(tables);
      sqlEl.innerHTML = '<pre class="dv-out">' + esc("-- up\n" + last.up + "\n\n-- down\n" + last.down) + '</pre>';
    }
    rootEl.querySelector("#dv-erd-go").addEventListener("click", run);
    rootEl.querySelector("#dv-erd-dl").addEventListener("click", function () {
      if (!last.up) run();
      if (!last.up) return;
      download("migration.sql", new Blob(["-- up\n" + last.up + "\n\n-- down\n" + last.down + "\n"], { type: "text/plain" }));
    });
    run();
  }

  /* ---------- أداة ١١: مراقبة المواقع ---------- */
  function monLoad() {
    var m = read("dev.mon", null);
    if (!m || typeof m !== "object" || !m.sites) m = { sites: [], every: 0 };
    return m;
  }
  function monStore(m) { write("dev.mon", m); return m; }
  function monHtml() {
    return '<div class="dv-row"><textarea class="dv-area" id="dv-mon-urls" style="min-height:90px" placeholder="حط لينك في كل سطر:\nhttps://example.com\nhttps://yy01035336255-svg.github.io/core/"></textarea></div>' +
      '<div class="dv-row"><button class="dv-btn" type="button" id="dv-mon-save">احفظ اللستة</button>' +
      '<button class="dv-btn dv-btn--g" type="button" id="dv-mon-check">افحص دلوقتي</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="dv-mon-auto">مراقبة تلقائية: مقفولة</button></div>' +
      '<div id="dv-mon-alert"></div>' +
      '<div id="dv-mon-list"></div>' +
      '<p class="dv-hint">الفحص من المتصفح: بيعرف إذا الموقع رد ولا لأ والوقت اللي خده. مش بيقدر يقرا كود الحالة (200/500) لو الموقع مش مسامح على القراءة من دومين تاني — وده قيد المتصفح مش خلل. التنبيه بيظهر هنا، ولو سمحت للإشعارات بيوصل على الجهاز كمان. المراقبة بتشتغل والشاشة مفتوحة بس.</p>';
  }
  function monWire(rootEl) {
    var urlsEl = rootEl.querySelector("#dv-mon-urls");
    var alertEl = rootEl.querySelector("#dv-mon-alert");
    var listEl = rootEl.querySelector("#dv-mon-list");
    var autoBtn = rootEl.querySelector("#dv-mon-auto");
    var timer = null;

    function fmtTime(t) { return t ? new Date(t).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }) : "—"; }

    function paint(m) {
      urlsEl.value = (m.sites || []).join("\n");
      if (!(m.sites || []).length) { listEl.innerHTML = '<p class="dv-hint">ضيف لينكات الأول واحفظها.</p>'; return; }
      listEl.innerHTML = '<div class="dv-scroll"><table class="dv-table"><thead><tr><th>الموقع</th><th>الحالة</th><th>الوقت</th><th>آخر فحص</th><th>نجح/جرّب</th></tr></thead><tbody>' +
        m.sites.map(function (u) {
          var h = m.hist && m.hist[u] ? m.hist[u] : { ok: 0, all: 0, last: null, ms: 0, state: "" };
          var chip = h.state === "up" ? "وصل" : (h.state === "down" ? "مش راد" : "لسه");
          return '<tr><td><b dir="ltr" style="font-size:.72rem">' + esc(u.replace(/^https?:\/\//, "")) + '</b></td>' +
            '<td><span class="dv-chip" style="background:' + (h.state === "up" ? "color-mix(in srgb,#111111 16%,transparent);color:var(--ink, #1c1c1c)" : (h.state === "down" ? "color-mix(in srgb,#b91c1c 16%,transparent);color:#b91c1c" : "")) + '">' + chip + '</span></td>' +
            '<td>' + (h.ms ? money(h.ms) + " مللي" : "—") + '</td><td>' + fmtTime(h.last) + '</td><td>' + money(h.ok) + "/" + money(h.all) + '</td></tr>';
        }).join("") + '</tbody></table></div>';
    }

    function check() {
      var m = monLoad();
      if (!(m.sites || []).length) { alertEl.innerHTML = '<p class="dv-hint">مفيش لينكات. اكتب لينك واحفظ اللستة.</p>'; return; }
      alertEl.innerHTML = '<p class="dv-hint">بفحص ' + money(m.sites.length) + ' موقع…</p>';
      m.hist = m.hist || {};
      var down = [];
      var jobs = m.sites.map(function (u) {
        var t0 = Date.now();
        var done = function (ok) {
          var ms = Date.now() - t0;
          var h = m.hist[u] || { ok: 0, all: 0, last: null, ms: 0, state: "" };
          h.all += 1; h.ok += ok ? 1 : 0; h.last = Date.now(); h.ms = ms; h.state = ok ? "up" : "down";
          m.hist[u] = h;
          if (!ok) down.push(u);
        };
        var ctl = window.AbortController ? new AbortController() : null;
        var to = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
        return fetch(u, { mode: "no-cors", cache: "no-store", signal: ctl ? ctl.signal : undefined })
          .then(function () { clearTimeout(to); done(true); })
          .catch(function () { clearTimeout(to); done(false); });
      });
      Promise.all(jobs).then(function () {
        monStore(m);
        paint(m);
        if (down.length) {
          alertEl.innerHTML = '<div style="border:1px solid #b91c1c;background:color-mix(in srgb,#b91c1c 10%,transparent);border-radius:10px;padding:10px;font-size:.82rem;line-height:1.8"> واقع دلوقتي: ' + down.map(function (u) { return esc(u); }).join(" · ") + '</div>';
          if (window.Notification && Notification.permission === "granted") {
            try { new Notification("موقع واقع", { body: down.join("\n") }); } catch (e) {}
          }
        } else {
          alertEl.innerHTML = '<div style="border:1px solid #111111;background:color-mix(in srgb,#111111 10%,transparent);border-radius:10px;padding:10px;font-size:.82rem"> كل المواقع ردّت.</div>';
        }
      });
    }

    rootEl.querySelector("#dv-mon-save").addEventListener("click", function () {
      var m = monLoad();
      m.sites = (urlsEl.value || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      monStore(m); paint(m);
    });
    rootEl.querySelector("#dv-mon-check").addEventListener("click", function () {
      if (window.Notification && Notification.permission === "default") { try { Notification.requestPermission(); } catch (e) {} }
      check();
    });
    autoBtn.addEventListener("click", function () {
      if (timer) { clearInterval(timer); timer = null; autoBtn.textContent = "مراقبة تلقائية: مقفولة"; return; }
      autoBtn.textContent = "مراقبة تلقائية: شغالة (كل 5 دقايق)";
      timer = setInterval(check, 300000);
      check();
    });
    paint(monLoad());
  }

  var TOOLS = [
    { id: "zip", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", name: "ZIP ← مشروع", desc: "ارفع ZIP يتحوّل لموقع + API بـ" + LANGS.length + " لغة.", limit: LIMIT, html: zipTool, wire: zipWire },
    { id: "mock", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", name: "سيرفر وهمي من JSON", desc: "حوّل JSON لـAPI كامل تشغّله على جهازك.", limit: LIMIT, html: mockHtml, wire: mockWire },
    { id: "tests", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", name: "مولّد اختبارات", desc: "اختبار لكل دالة (Jest / pytest).", limit: LIMIT, html: testsHtml, wire: testsWire },
    { id: "review", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", name: "مراجعة كود", desc: "مفاتيح مسرّبة، catch فاضي، تعشيش، TODO.", limit: LIMIT, html: reviewHtml, wire: reviewWire },
    { id: "readme", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M6 3h8l4 4v14H6z'/><path d='M14 3v4h4'/><path d='M9 13h6M9 17h6'/></svg>", name: "مولّد README", desc: "يقرا الكود ويطلع README كامل.", limit: LIMIT, html: readmeHtml, wire: readmeWire },
    { id: "lint", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><circle cx='11' cy='11' r='7'/><path d='M21 21l-4.3-4.3'/></svg>", name: "مدقّق الكود", desc: "يفحص JS/Python/HTML/CSS ويصلّح تلقائي.", limit: LIMIT, html: lintHtml, wire: lintWire },
    { id: "run", icon: "▶", name: "تشغيل كود", desc: "شغّل JavaScript أو Python في المتصفح.", limit: "مجاني · Python بينزّل ~١٠ ميجا أول مرة", html: runHtml, wire: runWire },
    { id: "snips", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><ellipse cx='12' cy='6' rx='8' ry='3'/><path d='M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6'/></svg>", name: "مكتبة snippets", desc: "أكواد جاهزة للبحث والنسخ.", limit: LIMIT, html: snipHtml, wire: snipWire },
    { id: "git", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1'/><path d='M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1'/></svg>", name: "Git من المتصفح", desc: "commit وفروع و patch — من غير GitHub.", limit: LIMIT, html: gitHtml, wire: gitWire },
    { id: "deploy", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M13 2L4 14h7l-1 8 9-12h-7z'/></svg>", name: "نشر بضغطة", desc: "ملفات وأوامر Netlify / Vercel جاهزة.", limit: LIMIT, html: deployHtml, wire: deployWire },
    { id: "monitor", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z'/></svg>", name: "مراقبة المواقع", desc: "افحص لينكاتك ونبّهك لو واحد وقع.", limit: LIMIT, html: monHtml, wire: monWire },
    { id: "erd", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M6 3h8l4 4v14H6z'/><path d='M14 3v4h4'/><path d='M9 13h6M9 17h6'/></svg>", name: "مخطّط قاعدة البيانات", desc: "ERD مرسوم + migration up/down من SQL.", limit: LIMIT, html: erdHtml, wire: erdWire },
    { id: "ui", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M3 5h18v14H3z'/><path d='M3 15l5-5 4 4 3-3 6 6'/></svg>", name: "تصميم واجهة", desc: "لاندنج/بطاقات/فورم/جدول/لوحة ← HTML + Tailwind.", limit: LIMIT, html: uiHtml, wire: uiWire },
    { id: "secrets", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M5 11h14v10H5z'/><path d='M8 11V7a4 4 0 0 1 8 0v4'/></svg>", name: "فحص أمان قبل النشر", desc: "مفاتيح وأسرار مسرّبة — وامسحها بضغطة.", limit: LIMIT, html: secHtml, wire: secWire },
    { id: "perf", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M13 2L4 14h7l-1 8 9-12h-7z'/></svg>", name: "قياس أداء الموقع", desc: "الحجم وأكبر الملفات واقتراحات سرعة حقيقية.", limit: LIMIT, html: perfHtml, wire: perfWire },
    { id: "vault", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M5 11h14v10H5z'/><path d='M8 11V7a4 4 0 0 1 8 0v4'/></svg>", name: "خزنة مفاتيح المشاريع", desc: "مفاتيح مشفّرة على جهازك لكل مشروع.", limit: "مجاني · تشفير AES-GCM محلي", html: vltHtml, wire: vltWire },
    { id: "bugs", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M14.5 5.5a4 4 0 1 0 5 5L21 21H4l9-9'/></svg>", name: "إصلاح أخطاء من سكرين شوت", desc: "لقطة + رسالة الخطأ → السبب والتصليح.", limit: LIMIT, html: bugHtml, wire: bugWire },
    { id: "market", icon: "<svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' class='ui-ic'><path d='M21 8l-9-5-9 5v8l9 5 9-5z'/><path d='M3 8l9 5 9-5'/><path d='M12 13v8'/></svg>", name: "سوق الإضافات", desc: "ثبّت أدوات جديدة من قائمة جاهزة.", limit: "مجاني · " + CATALOG.length + " إضافة", html: marketHtml, wire: marketWire }
  ];
  TOOLS = TOOLS.concat(marketTools());

  function boot() {
    if (window.CoreShell) CoreShell.mount({ name: "المطوّر", logo: "../shared/logo.svg", hub: "../hub/" });
    if (!window.CoreToolkit) return;
    window.CoreToolkit.mountPage({
      site: "dev",
      title: "المطوّر",
      note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
      tools: TOOLS
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
