/* مشاريع العملاء — بناء ونشر من جوه اللوحة */
(function (root) {
  "use strict";
  var B = root.CoreBridge;
  if (!B) return;
  var $ = B.$, store = B.store;
  var TOKEN_KEY = "core.cf.token", ACCOUNT_KEY = "core.cf.account", LAST_KEY = "core.clients.v1";

  var WORKER_HOST = "https://core.yy01035336255.workers.dev";

  /* توكن الجلسة (فايربيز) — الـworker بيعرف صاحب الطلب بيه */
  function workerAuth() {
    try {
      var s = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!s) s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? { "Authorization": "Bearer " + s.token } : {};
    } catch (e) { return {}; }
  }


  var TPL_HTML = "<!doctype html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{{NAME}} — {{TAGLINE}}</title>\n<meta name=\"description\" content=\"{{ABOUT}}\">\n<meta name=\"theme-color\" content=\"{{COLOR}}\">\n<link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n<header class=\"top\"><div class=\"wrap top-in\"><span class=\"brand\">{{NAME}}</span><a class=\"call\" href=\"tel:{{PHONE}}\">اتصل: {{PHONE_TEXT}}</a></div></header>\n<main>\n  <section class=\"hero wrap\">\n    <h1>{{NAME}}</h1>\n    <p class=\"tag\">{{TAGLINE}}</p>\n    <p class=\"about\">{{ABOUT}}</p>\n    <div class=\"cta\"><a class=\"btn wa\" href=\"{{WA_LINK}}\" rel=\"noopener\">اطلب على واتساب</a><a class=\"btn ghost\" href=\"#services\">شوف الخدمات</a></div>\n    <ul class=\"facts\"><li><b>المكان</b><span>{{ADDRESS}}</span></li><li><b>المواعيد</b><span>{{HOURS}}</span></li></ul>\n  </section>\n  <section id=\"services\" class=\"wrap\"><h2>الخدمات والأسعار</h2><div class=\"grid\">{{SERVICES}}</div></section>\n  <section class=\"wrap order\">\n    <h2>اطلب في دقيقة</h2>\n    <p class=\"hint\">اختار الخدمة، اكتب اسمك ورقمك، وابعت — الطلب بيوصل على واتساب على طول.</p>\n    <form id=\"order\" novalidate>\n      <label>الاسم<input name=\"name\" autocomplete=\"name\" required></label>\n      <label>الموبايل<input name=\"phone\" type=\"tel\" inputmode=\"tel\" autocomplete=\"tel\" required></label>\n      <label>الخدمة<select name=\"service\">{{OPTIONS}}</select></label>\n      <label>ملاحظات<textarea name=\"note\" rows=\"3\"></textarea></label>\n      <button class=\"btn wa\" type=\"submit\">ابعت الطلب على واتساب</button>\n      <p id=\"status\" class=\"status\" role=\"status\"></p>\n    </form>\n  </section>\n</main>\n<footer class=\"foot wrap\"><p>{{NAME}} · {{ADDRESS}} · <a href=\"tel:{{PHONE}}\">{{PHONE_TEXT}}</a></p></footer>\n<script src=\"app.js\"></script>\n</body>\n</html>";
  var TPL_CSS = ":root{--brand:{{COLOR}};--ink:#101820;--muted:#5b6770;--line:#e3e8ee;--bg:#ffffff;--soft:#f6f8fa}\n*{box-sizing:border-box}\nhtml,body{margin:0;padding:0}\nbody{font-family:system-ui,-apple-system,\"Segoe UI\",Tahoma,Arial,sans-serif;color:var(--ink);background:var(--bg);line-height:1.7}\na{color:inherit}\n.wrap{max-width:1000px;margin:0 auto;padding:0 18px}\n.top{background:var(--brand);color:#fff}\n.top-in{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px}\n.brand{font-weight:800;font-size:1.1rem}\n.call{color:#fff;text-decoration:none;font-weight:700;border:1px solid rgba(255,255,255,.5);padding:6px 10px;border-radius:999px;white-space:nowrap}\n.hero{padding:28px 18px 8px}\n.hero h1{font-size:2rem;margin:0 0 6px}\n.tag{font-size:1.15rem;color:var(--brand);font-weight:800;margin:0 0 10px}\n.about{margin:0 0 18px;color:var(--muted)}\n.cta{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px}\n.btn{display:inline-block;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:800;text-decoration:none;cursor:pointer}\n.btn.wa{background:#facc15;color:#06301a}\n.btn.ghost{background:var(--soft);color:var(--ink);border:1px solid var(--line)}\n.facts{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:10px}\n.facts li{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column}\n.facts b{font-size:.85rem;color:var(--muted)}\nh2{font-size:1.35rem;margin:28px 0 12px}\n.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}\n.card{border:1px solid var(--line);border-radius:14px;padding:14px;background:#fff}\n.card h3{margin:0 0 6px;font-size:1.05rem}\n.card p{margin:0;color:var(--muted);font-size:.95rem}\n.card .price{display:inline-block;margin-top:8px;font-weight:800;color:var(--brand)}\n.order{padding-bottom:28px}\n.hint{color:var(--muted);margin:0 0 14px}\nform{display:grid;gap:12px;max-width:520px}\nlabel{display:grid;gap:6px;font-weight:700;font-size:.95rem}\ninput,select,textarea{font:inherit;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink)}\n.status{min-height:1.2em;font-weight:700;margin:0}\n.status.bad{color:#b91c1c}\n.status.ok{color:#111111}\n.foot{border-top:1px solid var(--line);margin-top:20px;padding:16px 18px;color:var(--muted);font-size:.9rem}\n@media (max-width:420px){.facts{grid-template-columns:1fr}.hero h1{font-size:1.6rem}}";
  var TPL_JS = "(function(){\"use strict\";var WA=\"{{WA_NUMBER}}\",NAME=\"{{NAME}}\";function status(t,k){var e=document.getElementById(\"status\");if(!e)return;e.textContent=t||\"\";e.className=\"status\"+(k?\" \"+k:\"\")}function digits(v){return String(v||\"\").replace(/[^\\d]/g,\"\")}var f=document.getElementById(\"order\");if(f){f.addEventListener(\"submit\",function(ev){ev.preventDefault();var name=String(f.name.value||\"\").trim(),phone=String(f.phone.value||\"\").trim(),service=String(f.service.value||\"\").trim(),note=String(f.note.value||\"\").trim();if(name.length<2){status(\"اكتب اسمك الأول.\",\"bad\");f.name.focus();return}if(digits(phone).length<8){status(\"رقم الموبايل مش مظبوط.\",\"bad\");f.phone.focus();return}var lines=[\"طلب جديد — \"+NAME,\"الاسم: \"+name,\"الموبايل: \"+phone];if(service)lines.push(\"الخدمة: \"+service);if(note)lines.push(\"ملاحظات: \"+note);var url=\"https://wa.me/\"+WA+\"?text=\"+encodeURIComponent(lines.join(\"\\n\"));status(\"بنفتح واتساب…\",\"ok\");try{window.open(url,\"_blank\",\"noopener\");status(\"لو واتساب مافتحش، اضغط: \"+url,\"ok\")}catch(e){status(\"المتصفح منع الفتح — ابعت على \"+WA,\"bad\")}})}})();";

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function digits(v) { return String(v || "").replace(/[^\d]/g, ""); }
  function slugify(text) {
    var map = { "أ": "a", "إ": "e", "آ": "a", "ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "g", "ح": "h", "خ": "kh", "د": "d", "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "k", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "a", "ة": "a", "ء": "" };
    return String(text || "").toLowerCase().split("").map(function (ch) { return map[ch] != null ? map[ch] : ch; }).join("")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
  }

  function build(data) {
    var wa = digits(data.whatsapp);
    var services = (data.services || []).map(function (item) {
      return "<article class=\"card\"><h3>" + esc(item.title) + "</h3><p>" + esc(item.desc || "") + "</p>" + (item.price ? "<span class=\"price\">" + esc(item.price) + "</span>" : "") + "</article>";
    }).join("");
    var options = (data.services || []).map(function (item) { return "<option>" + esc(item.title) + "</option>"; }).join("");
    var map = {
      NAME: esc(data.name), TAGLINE: esc(data.tagline), ABOUT: esc(data.about),
      PHONE: esc(digits(data.phone)), PHONE_TEXT: esc(data.phone), WA_NUMBER: wa,
      WA_LINK: "https://wa.me/" + wa + "?text=" + encodeURIComponent("مرحبًا، عايز أعرف تفاصيل " + data.name),
      ADDRESS: esc(data.address), HOURS: esc(data.hours), COLOR: esc(data.color || "#0f766e"),
      SERVICES: services, OPTIONS: options
    };
    function fill(text) {
      Object.keys(map).forEach(function (key) { text = text.split("{{" + key + "}}").join(map[key]); });
      return text;
    }
    return { "index.html": fill(TPL_HTML), "style.css": fill(TPL_CSS), "app.js": fill(TPL_JS), "README.md": guide(data) };
  }

  function guide(data) {
    return ["# " + data.name, "", "موقع تعريفي بسيط: صفحة واحدة، من غير أي حساب ولا قاعدة بيانات ولا مفاتيح.", "",
      "## إيه اللي جواه", "- صفحة واحدة: التعريف · الخدمات والأسعار · المواعيد.", "- زرار واتساب فوق وفي آخر الفورم.",
      "- فورم الطلب بيبعت رسالة واتساب جاهزة على " + data.phone + ".", "",
      "## إزاي تنشره", "1. فك ضغط الملف على أي استضافة ملفات ثابتة (Cloudflare Pages · Netlify · استضافة عادية).",
      "2. ارفع الملفات الثلاثة في جذر الموقع: index.html · style.css · app.js.", "3. افتح الرابط على الموبايل وجرب الفورم.", "",
      "## إزاي تعدل", "- الاسم والأسعار والمواعيد في index.html.", "- الألوان في أول style.css (المتغير --brand).",
      "- رقم الواتساب في app.js (المتغير WA) وفي روابط wa.me في index.html.", "",
      "## ملاحظات", "- مفيش سيرفر ولا تتبع ولا مكتبات خارجية.", "- الطلب بيوصلك في محادثة الواتساب مباشرة."].join("\n");
  }

  function check(files, data) {
    var errors = [];
    ["index.html", "style.css", "app.js", "README.md"].forEach(function (name) { if (!files[name]) errors.push("ناقص: " + name); });
    var banned = ["supabase", "sb_publishable", "yy01035336255", "github.io", "workers.dev", "CoreSale"];
    Object.keys(files).forEach(function (name) {
      var body = String(files[name]).toLowerCase();
      banned.forEach(function (word) { if (body.indexOf(word.toLowerCase()) > -1) errors.push("نص ممنوع في " + name + ": " + word); });
      if (/\{\{[A-Z_]+\}\}/.test(files[name])) errors.push("بلاسهولدر فاضل في " + name);
    });
    var html = files["index.html"] || "";
    if (!/lang="ar"/.test(html)) errors.push("مفيش lang=ar");
    if (!/dir="rtl"/.test(html)) errors.push("مفيش dir=rtl");
    if (!/name="viewport"/.test(html)) errors.push("مفيش viewport");
    if (/<script[^>]+src="https?:/.test(html)) errors.push("سكربت خارجي في الصفحة");
    if (digits(data.whatsapp).length < 10) errors.push("رقم الواتساب قصير");
    if (!/wa\.me\//.test(files["app.js"] || "")) errors.push("مفيش رابط واتساب في app.js");
    return errors;
  }

  var CRC = (function () {
    var table = [];
    for (var n = 0; n < 256; n += 1) { var c = n; for (var k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
    return table;
  })();
  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i += 1) crc = (crc >>> 8) ^ CRC[(crc ^ bytes[i]) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8(text) { return new TextEncoder().encode(text); }
  function zip(files) {
    var parts = [], central = [], offset = 0;
    Object.keys(files).forEach(function (name) {
      var data = utf8(files[name]);
      var nameBytes = utf8(name);
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var view = new DataView(local.buffer);
      view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x0800, true);
      view.setUint16(8, 0, true); view.setUint32(14, crc, true);
      view.setUint32(18, data.length, true); view.setUint32(22, data.length, true);
      view.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      parts.push(local, data);
      var entry = new Uint8Array(46 + nameBytes.length);
      var ev = new DataView(entry.buffer);
      ev.setUint32(0, 0x02014b50, true); ev.setUint16(4, 20, true); ev.setUint16(6, 20, true);
      ev.setUint16(8, 0x0800, true); ev.setUint32(16, crc, true);
      ev.setUint32(20, data.length, true); ev.setUint32(24, data.length, true);
      ev.setUint16(28, nameBytes.length, true); ev.setUint32(42, offset, true);
      entry.set(nameBytes, 46);
      central.push(entry);
      offset += local.length + data.length;
    });
    var centralSize = central.reduce(function (sum, part) { return sum + part.length; }, 0);
    var end = new Uint8Array(22);
    var endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, central.length, true); endView.setUint16(10, central.length, true);
    endView.setUint32(12, centralSize, true); endView.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
  }

  function token() { return String(store.get(TOKEN_KEY, "") || "").trim(); }
  function account() { return String(store.get(ACCOUNT_KEY, "") || "").trim(); }

  async function cf(pathname, options) {
    var response = await fetch("https://api.cloudflare.com/client/v4" + pathname, Object.assign({
      headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" }
    }, options || {}));
    var data = await response.json().catch(function () { return null; });
    if (!response.ok || (data && data.success === false)) {
      var message = data && data.errors && data.errors[0] ? data.errors[0].message : "HTTP " + response.status;
      throw new Error(message);
    }
    return data ? data.result : null;
  }

  function hash64(bytes) {
    var B = BigInt;
    var PRIME1 = B("11400714785074694791"), PRIME2 = B("14029467366897019727"), PRIME3 = B("1609587929392839161"), PRIME4 = B("9650029242287828579"), PRIME5 = B("2870177450012600261");
    var MASK = (B(1) << B(64)) - B(1);
    function rotl(x, r) { r = B(r); return ((x << r) | (x >> (B(64) - r))) & MASK; }
    function round(acc, input) { acc = (acc + input * PRIME2) & MASK; acc = rotl(acc, 31); return (acc * PRIME1) & MASK; }
    function merge(acc, val) { val = round(B(0), val); acc = (acc ^ val) & MASK; return (acc * PRIME1 + PRIME4) & MASK; }
    var len = bytes.length, i = 0, h;
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (len >= 32) {
      var v1 = (PRIME1 + PRIME2) & MASK, v2 = PRIME2, v3 = B(0), v4 = (B(0) - PRIME1) & MASK;
      var limit = len - 32;
      while (i <= limit) {
        v1 = round(v1, view.getBigUint64(i, true)); i += 8;
        v2 = round(v2, view.getBigUint64(i, true)); i += 8;
        v3 = round(v3, view.getBigUint64(i, true)); i += 8;
        v4 = round(v4, view.getBigUint64(i, true)); i += 8;
      }
      h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & MASK;
      h = merge(h, v1); h = merge(h, v2); h = merge(h, v3); h = merge(h, v4);
    } else { h = PRIME5; }
    h = (h + B(len)) & MASK;
    while (i + 8 <= len) {
      var k1 = round(B(0), view.getBigUint64(i, true));
      h = (h ^ k1) & MASK; h = (rotl(h, 27) * PRIME1 + PRIME4) & MASK; i += 8;
    }
    if (i + 4 <= len) {
      h = (h ^ (B(view.getUint32(i, true)) * PRIME1)) & MASK;
      h = (rotl(h, 23) * PRIME2 + PRIME3) & MASK; i += 4;
    }
    while (i < len) {
      h = (h ^ (B(bytes[i]) * PRIME5)) & MASK;
      h = (rotl(h, 11) * PRIME1) & MASK; i += 1;
    }
    h = (h ^ (h >> B(33))) & MASK; h = (h * PRIME2) & MASK;
    h = (h ^ (h >> B(29))) & MASK; h = (h * PRIME3) & MASK;
    h = (h ^ (h >> B(32))) & MASK;
    return h.toString(16).padStart(16, "0");
  }

  async function publish(slug, files) {
    var acc = account();
    if (!token()) throw new Error("حط توكن Cloudflare في الإعدادات الأول.");
    if (!acc) throw new Error("حط الـAccount ID بتاع Cloudflare في الإعدادات.");
    // النشر بقى يمر على السيرفر (Edge Function) لأن Cloudflare مش بتسمح بالطلبات
    // من المتصفح على نطاق تاني (CORS). السيرفر بيرفع ويرجّع اللينك.
    var html = files && (files["index.html"] || files["/index.html"]);
    if (html) {
      var fn = await fetch(WORKER_HOST + "/cf_publish", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, workerAuth()),
        body: JSON.stringify({ token: token(), account: acc, name: slug, html: html })
      });
      var fd = await fn.json().catch(function () { return null; });
      if (fn.ok && fd && fd.ok && fd.url) return fd.url;
      var why = fd && (fd.error || (fd.errors && fd.errors[0] && fd.errors[0].message)) || ("HTTP " + fn.status);
      throw new Error("النشر فشل: " + why);
    }
    try { await cf("/accounts/" + acc + "/pages/projects", { method: "POST", body: JSON.stringify({ name: slug, production_branch: "main" }) }); }
    catch (error) { if (!/exist|already/i.test(error.message)) throw error; }
    var form = new FormData();
    var manifest = {};
    Object.keys(files).forEach(function (name) {
      if (name === "README.md") return;
      var bytes = utf8(files[name]);
      var hash = hash64(bytes);
      manifest["/" + name] = hash;
      form.append(hash, new Blob([bytes]), name);
    });
    form.append("manifest", JSON.stringify(manifest));
    var response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + acc + "/pages/projects/" + slug + "/deployments", {
      method: "POST", headers: { Authorization: "Bearer " + token() }, body: form
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok || (data && data.success === false)) {
      var message = data && data.errors && data.errors[0] ? data.errors[0].message : "HTTP " + response.status;
      throw new Error("النشر فشل: " + message);
    }
    return "https://" + slug + ".pages.dev";
  }

  function status(text, tone) {
    var el = $("cl-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function readForm() {
    function val(id) { var el = $(id); return el ? String(el.value || "").trim() : ""; }
    var services = [];
    var box = $("cl-services");
    if (box) {
      Array.prototype.forEach.call(box.querySelectorAll(".cl-row"), function (row) {
        var title = row.querySelector(".cl-title").value.trim();
        if (title) services.push({ title: title, desc: row.querySelector(".cl-desc").value.trim(), price: row.querySelector(".cl-price").value.trim() });
      });
    }
    return {
      name: val("cl-name"), tagline: val("cl-tagline"), about: val("cl-about"),
      phone: val("cl-phone"), whatsapp: val("cl-whatsapp") || val("cl-phone"),
      address: val("cl-address"), hours: val("cl-hours"), color: val("cl-color") || "#0f766e",
      services: services, slug: val("cl-slug") || slugify(val("cl-name"))
    };
  }

  function addServiceRow(values) {
    var box = $("cl-services");
    if (!box) return;
    var row = document.createElement("div");
    row.className = "cl-row";
    row.style.cssText = "display:grid;grid-template-columns:1fr 1fr 90px;gap:6px;margin-bottom:6px";
    row.innerHTML = "<input class='cl-title' placeholder='الخدمة'><input class='cl-desc' placeholder='وصف قصير'><input class='cl-price' placeholder='السعر'>";
    var data = values || {};
    row.querySelector(".cl-title").value = data.title || "";
    row.querySelector(".cl-desc").value = data.desc || "";
    row.querySelector(".cl-price").value = data.price || "";
    box.appendChild(row);
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function showResult(slug, files, url) {
    var box = $("cl-result");
    if (!box) return;
    box.hidden = false;
    box.innerHTML = "";
    var title = document.createElement("p");
    title.className = "hint";
    title.style.fontWeight = "800";
    title.textContent = url ? "اتنشر: " + url : "الموقع اتبنى واتفحص — لسه ماتنشرش.";
    box.appendChild(title);
    if (url) {
      var link = document.createElement("a");
      link.href = url; link.target = "_blank"; link.rel = "noopener";
      link.textContent = url; link.className = "mini";
      box.appendChild(link);
    }
    var zipBtn = document.createElement("button");
    zipBtn.type = "button"; zipBtn.className = "mini"; zipBtn.textContent = "⬇️ نزّل ZIP";
    zipBtn.style.marginInlineStart = "8px";
    zipBtn.addEventListener("click", function () { download(zip(files), slug + ".zip"); });
    box.appendChild(zipBtn);
    var guideBtn = document.createElement("button");
    guideBtn.type = "button"; guideBtn.className = "mini"; guideBtn.textContent = "📄 الدليل";
    guideBtn.style.marginInlineStart = "8px";
    guideBtn.addEventListener("click", function () { download(new Blob([files["README.md"]], { type: "text/markdown" }), slug + "-README.md"); });
    box.appendChild(guideBtn);
  }

  async function create() {
    var data = readForm();
    if (!data.name || data.name.length < 2) { status("اكتب اسم العميل.", "bad"); return; }
    if (!data.services.length) { status("ضيف خدمة واحدة على الأقل.", "bad"); return; }
    if (digits(data.whatsapp).length < 10) { status("رقم الواتساب مش مظبوط.", "bad"); return; }
    if (!data.slug) { status("اكتب اسم قصير بالإنجليزي للمشروع (slug).", "bad"); return; }
    status("ببني الموقع…");
    var files = build(data);
    var errors = check(files, data);
    if (errors.length) { status("الفحص فشل: " + errors.join(" · "), "bad"); return; }
    var url = "";
    try { url = await publish(data.slug, files); status("اتنشر على " + url, "ok"); }
    catch (error) { status("البناء والفحص خلصوا، والنشر محصلش: " + error.message, "bad"); }
    var list = [];
    try { list = JSON.parse(store.get(LAST_KEY, "[]")) || []; } catch (e2) { list = []; }
    list.unshift({ at: new Date().toISOString(), slug: data.slug, name: data.name, url: url });
    store.set(LAST_KEY, JSON.stringify(list.slice(0, 40)));
    showResult(data.slug, files, url);
  }

  function mount() {
    if ($("cl-block")) return true;
    var sheet = $("settings-sheet");
    var body = sheet && sheet.querySelector(".sheet-body");
    if (!body) return false;
    var section = document.createElement("section");
    section.className = "block";
    section.id = "cl-block";
    section.innerHTML =
      "<h2>مشاريع العملاء</h2>" +
      "<p class='hint'>املأ البيانات، اضغط «اعمل المشروع» — الموقع بيتبني ويتفحص وينشر على رابط مستقل.</p>" +
      "<label class='hint'>توكن Cloudflare<input id='cl-token' type='password' placeholder='API Token (Pages:Edit)'></label>" +
      "<label class='hint'>Account ID<input id='cl-account' placeholder='fbef…'></label>" +
      "<label>اسم العميل<input id='cl-name' placeholder='مخبز النور'></label>" +
      "<label>الوصف في سطر<input id='cl-tagline' placeholder='فطير ومخبوزات طازة'></label>" +
      "<label>نبذة<textarea id='cl-about' rows='2'></textarea></label>" +
      "<label>اسم المشروع (إنجليزي)<input id='cl-slug' placeholder='nour-bakery'></label>" +
      "<label>الموبايل<input id='cl-phone' inputmode='tel'></label>" +
      "<label>واتساب<input id='cl-whatsapp' inputmode='tel' placeholder='2010…'></label>" +
      "<label>المكان<input id='cl-address'></label>" +
      "<label>المواعيد<input id='cl-hours'></label>" +
      "<label>اللون<input id='cl-color' type='color' value='#0f766e'></label>" +
      "<p class='hint' style='font-weight:800'>الخدمات</p><div id='cl-services'></div>" +
      "<button type='button' class='mini' id='cl-add'>➕ خدمة</button>" +
      "<div style='margin-top:10px'><button type='button' class='mini' id='cl-create'>اعمل المشروع</button></div>" +
      "<p id='cl-status' class='status' role='status'></p><div id='cl-result' hidden></div>";
    body.appendChild(section);
    var tokenEl = $("cl-token"), accountEl = $("cl-account");
    if (tokenEl) { tokenEl.value = token(); tokenEl.addEventListener("change", function () { store.set(TOKEN_KEY, tokenEl.value.trim()); status("اتحفظ التوكن في متصفحك بس.", "ok"); }); }
    if (accountEl) { accountEl.value = account(); accountEl.addEventListener("change", function () { store.set(ACCOUNT_KEY, accountEl.value.trim()); }); }
    var addBtn = $("cl-add"), createBtn = $("cl-create");
    if (addBtn) addBtn.addEventListener("click", function () { addServiceRow(); });
    if (createBtn) createBtn.addEventListener("click", create);
    addServiceRow(); addServiceRow();
    return true;
  }

  root.CoreClients = { mount: mount, build: build, check: check, publish: publish, slugify: slugify, zip: zip, hash64: hash64 };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { mount(); });
  else setTimeout(mount, 0);
})(typeof window !== "undefined" ? window : this);
