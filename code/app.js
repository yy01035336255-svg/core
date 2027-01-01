(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";

  function page(title, body, color) {
    return "<!doctype html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>" + title + "</title>\n<style>body{font-family:system-ui;margin:0;background:#f7f7f5;color:var(--ink, #1c1c1c)}header{background:" + (color || "#111111") + ";color:#fff;padding:16px}main{max-width:720px;margin:auto;padding:16px}</style>\n</head>\n<body>\n<header><h1>" + title + "</h1></header>\n<main>\n" + body + "\n</main>\n</body>\n</html>";
  }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  var TOOLS = [
    { id: "qr", name: "مولّد QR", icon: "🔳", desc: "أي نص أو لينك يتحول لصورة QR تنزّلها.", limit: "مجاني · بدون مفتاح", daily: 0, api: true,
      fields: [{ id: "d", label: "النص أو اللينك", placeholder: "https://yy01035336255-svg.github.io/core/" }],
      run: function (v) {
        var data = String(v.d || "").trim();
        if (!data) return "اكتب النص أو اللينك الأول.";
        var url = "https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=" + encodeURIComponent(data);
        return "صورة الـQR:\n" + url + "\n\nانسخ اللينك ده في تاب جديد وهتلاقي الصورة جاهزة للتنزيل.";
      } },

    { id: "fx", name: "سعر عملة", icon: "💱", desc: "سعر أي عملة مقابل الجنيه المصري من مصدر مجاني.", limit: "مجاني · بدون مفتاح · تحديث يومي", daily: 0, api: true,
      fields: [{ id: "c", label: "العملة", placeholder: "USD أو EUR أو SAR" }],
      run: function (v) {
        var cur = String(v.c || "USD").trim().toUpperCase();
        return fetch("https://open.er-api.com/v6/latest/EGP", { cache: "no-store" })
          .then(function (r) { if (!r.ok) throw new Error("المصدر رد بـ " + r.status); return r.json(); })
          .then(function (j) {
            var rate = j && j.rates ? j.rates[cur] : null;
            if (!rate) return "مفيش عملة بالرمز " + cur + ".";
            return "١ " + cur + " = " + rate.toFixed(2) + " جنيه\n١ جنيه = " + (1 / rate).toFixed(4) + " " + cur + "\n\nآخر تحديث: " + (j.time_last_update_utc || "—");
          })
          .catch(function (e) { return "مش قادر أجيب السعر دلوقتي: " + e.message; });
      } },

    { id: "tr", name: "ترجمة نص", icon: "🌐", desc: "عربي ↔ إنجليزي بترجمة حقيقية من MyMemory.", limit: "مجاني · بدون مفتاح · ٥٠٠٠ حرف/يوم", daily: 0, api: true,
      fields: [{ id: "t", label: "النص", type: "textarea" }, { id: "to", label: "إلى (ar أو en)", placeholder: "en" }],
      run: function (v) {
        var text = String(v.t || "").trim();
        var to = String(v.to || "en").trim().toLowerCase() === "ar" ? "ar" : "en";
        if (!text) return "اكتب النص الأول.";
        var from = to === "ar" ? "en" : "ar";
        return fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text.slice(0, 500)) + "&langpair=" + from + "|" + to, { cache: "no-store" })
          .then(function (r) { if (!r.ok) throw new Error("المصدر رد بـ " + r.status); return r.json(); })
          .then(function (j) {
            var out = j && j.responseData ? j.responseData.translatedText : "";
            if (!out) return "مفيش ترجمة في الرد.";
            return "الترجمة:\n" + out + "\n\n— المصدر: MyMemory (مجاني بدون مفتاح).";
          })
          .catch(function (e) { return "الترجمة مش متاحة دلوقتي: " + e.message; });
      } },

    { id: "page", name: "بناء صفحة", icon: "🧱", desc: "وصف بالعربي → صفحة HTML كاملة.", limit: LIMIT,
      fields: [{ id: "t", label: "العنوان" }, { id: "b", label: "المحتوى (كل سطر عنصر)", type: "textarea" }],
      run: function (v) {
        var rows = String(v.b || "").split(/\n+/).filter(Boolean).map(function (l) { return "<p>" + esc(l) + "</p>"; }).join("");
        return page(v.t || "صفحة", rows || "<p>ضيف سطور المحتوى.</p>");
      } },

    { id: "html", name: "مولّد HTML", icon: "🏷", desc: "عنصر HTML جاهز بأي وسم.", limit: LIMIT,
      fields: [{ id: "tag", label: "الوسم" }, { id: "txt", label: "النص" }, { id: "cls", label: "الكلاس" }],
      run: function (v) { var t = v.tag || "div"; return "<" + t + (v.cls ? ' class="' + v.cls + '"' : "") + ">" + esc(v.txt || "") + "</" + t + ">"; } },

    { id: "form", name: "مولّد فورم", icon: "📝", desc: "فورم HTML بحقول جاهزة.", limit: LIMIT,
      fields: [{ id: "n", label: "عدد الحقول" }],
      run: function (v) {
        var n = Math.max(1, Math.min(8, Number(v.n) || 3));
        var fields = [];
        for (var i = 1; i <= n; i += 1) fields.push('<label>حقل ' + i + '<input type="text" name="f' + i + '"></label>');
        return '<form>\n' + fields.join("\n") + '\n<button type="submit">إرسال</button>\n</form>';
      } },

    { id: "card", name: "مولّد كارت", icon: "🃏", desc: "كارت بعنوان ونص.", limit: LIMIT,
      fields: [{ id: "h", label: "العنوان" }, { id: "p", label: "النص" }],
      run: function (v) { return '<div class="card">\n  <h3>' + esc(v.h || "العنوان") + '</h3>\n  <p>' + esc(v.p || "") + '</p>\n</div>'; } },

    { id: "btn", name: "مولّد زر", icon: "🔘", desc: "زر HTML بلون ونص.", limit: LIMIT,
      fields: [{ id: "t", label: "النص" }, { id: "c", label: "اللون" }],
      run: function (v) { return '<button style="background:' + (v.c || "#111111") + ';color:#fff;border:0;border-radius:10px;padding:10px 16px;font:inherit">' + esc(v.t || "اضغط") + "</button>"; } },

    { id: "check", name: "فحص وسوم", icon: "🔍", desc: "وسوم مفتوحة وصور بدون alt.", limit: LIMIT,
      fields: [{ id: "h", label: "كود HTML", type: "textarea" }],
      run: function (v) {
        var html = String(v.h || ""), out = [];
        ["div", "p", "section", "form", "table", "button", "a"].forEach(function (tag) {
          var o = (html.match(new RegExp("<" + tag + "(\\s|>)", "g")) || []).length;
          var c = (html.match(new RegExp("</" + tag + ">", "g")) || []).length;
          if (o > c) out.push("وسم <" + tag + "> مفتوح " + (o - c) + " مرة من غير قفل");
        });
        (html.match(/<img[^>]*>/g) || []).forEach(function (img) { if (!/alt=/.test(img)) out.push("صورة من غير alt"); });
        return out.length ? out.join("\n") : "تمام — مفيش مشاكل واضحة.";
      } },

    { id: "links", name: "فحص روابط", icon: "🔗", desc: "روابط خارجية وخطورتها.", limit: LIMIT,
      fields: [{ id: "h", label: "كود HTML", type: "textarea" }],
      run: function (v) {
        var links = String(v.h || "").match(/href="([^"]+)"/g) || [];
        var ext = links.filter(function (l) { return /https?:\/\//.test(l); });
        return "إجمالي الروابط: " + links.length + "\nخارجية: " + ext.length + (ext.length ? "\n" + ext.slice(0, 8).join("\n") : "") + (ext.length ? "\n\nتأكد إن الخارجي معاه rel=\"noopener\"." : "");
      } },

    { id: "json", name: "تنسيق JSON", icon: "🧾", desc: "يرتّب JSON ويقول لو فيه غلط.", limit: LIMIT,
      fields: [{ id: "j", label: "JSON", type: "textarea" }],
      run: function (v) { try { return JSON.stringify(JSON.parse(v.j || "{}"), null, 2); } catch (e) { return "JSON فيه غلط: " + e.message; } } },

    { id: "jsonmin", name: "تصغير JSON", icon: "🗜", desc: "JSON في سطر واحد.", limit: LIMIT,
      fields: [{ id: "j", label: "JSON", type: "textarea" }],
      run: function (v) { try { var t = JSON.stringify(JSON.parse(v.j || "{}")); return t + "\n\nالحجم: " + t.length + " حرف"; } catch (e) { return "JSON فيه غلط: " + e.message; } } },

    { id: "json2csv", name: "JSON ← CSV", icon: "📤", desc: "مصفوفة كائنات → CSV.", limit: LIMIT,
      fields: [{ id: "j", label: "JSON (مصفوفة)", type: "textarea" }],
      run: function (v) {
        try {
          var rows = JSON.parse(v.j || "[]");
          if (!Array.isArray(rows) || !rows.length) return "لازم مصفوفة فيها عناصر.";
          var head = Object.keys(rows[0]);
          return [head.join(",")].concat(rows.map(function (r) { return head.map(function (k) { return String(r[k] == null ? "" : r[k]).replace(/,/g, "،"); }).join(","); })).join("\n");
        } catch (e) { return "JSON فيه غلط: " + e.message; }
      } },

    { id: "csv2json", name: "CSV ← JSON", icon: "📥", desc: "CSV → مصفوفة كائنات.", limit: LIMIT,
      fields: [{ id: "c", label: "CSV", type: "textarea" }],
      run: function (v) {
        var rows = String(v.c || "").split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) { return l.split(","); });
        if (rows.length < 2) return "لازم صف عناوين + صف بيانات على الأقل.";
        var head = rows[0];
        var out = rows.slice(1).map(function (r) { var o = {}; head.forEach(function (h, i) { o[h.trim()] = (r[i] || "").trim(); }); return o; });
        return JSON.stringify(out, null, 2);
      } },

    { id: "b64", name: "Base64 تشفير", icon: "🔐", desc: "نص → Base64 (يدعم العربي).", limit: LIMIT,
      fields: [{ id: "t", label: "النص", type: "textarea" }],
      run: function (v) { try { return btoa(unescape(encodeURIComponent(v.t || ""))); } catch (e) { return "مقدرتش أحوّل النص."; } } },

    { id: "b64d", name: "Base64 فك", icon: "🔓", desc: "Base64 → نص.", limit: LIMIT,
      fields: [{ id: "t", label: "Base64", type: "textarea" }],
      run: function (v) { try { return decodeURIComponent(escape(atob(String(v.t || "").trim()))); } catch (e) { return "ده مش Base64 سليم."; } } },

    { id: "urlenc", name: "تشفير URL", icon: "🌐", desc: "يناسب اللينكات والباراميترز.", limit: LIMIT,
      fields: [{ id: "t", label: "النص" }],
      run: function (v) { return encodeURIComponent(v.t || ""); } },

    { id: "urldec", name: "فك URL", icon: "🧩", desc: "يفك التشفير من اللينك.", limit: LIMIT,
      fields: [{ id: "t", label: "النص" }],
      run: function (v) { try { return decodeURIComponent(v.t || ""); } catch (e) { return "مش قادر أفك ده."; } } },

    { id: "uuid", name: "UUID", icon: "🆔", desc: "٥ معرفات فريدة.", limit: LIMIT,
      fields: [],
      run: function () {
        var out = [];
        for (var i = 0; i < 5; i += 1) {
          out.push("xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
            return v.toString(16);
          }));
        }
        return out.join("\n");
      } },

    { id: "pass", name: "مولّد كلمة سر", icon: "🔑", desc: "كلمة قوية بطول تختاره.", limit: LIMIT,
      fields: [{ id: "n", label: "الطول" }],
      run: function (v) {
        var len = Math.max(8, Math.min(64, Number(v.n) || 16));
        var chars = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%";
        var out = "";
        for (var i = 0; i < len; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
        return out;
      } },

    { id: "count", name: "عدّاد كود", icon: "🔢", desc: "أسطر وحروف وتعليقات.", limit: LIMIT,
      fields: [{ id: "c", label: "الكود", type: "textarea" }],
      run: function (v) {
        var code = String(v.c || "");
        var lines = code ? code.split(/\n/) : [];
        var comments = lines.filter(function (l) { return /^\s*(\/\/|#|\/\*|\*)/.test(l); }).length;
        return "الأسطر: " + lines.length + "\nمنهم تعليقات: " + comments + "\nأسطر كود: " + (lines.length - comments) + "\nالحروف: " + code.length;
      } },

    { id: "tabs", name: "مسافات ↔ تاب", icon: "⇥", desc: "يوحّد المسافات البادئة.", limit: LIMIT,
      fields: [{ id: "c", label: "الكود", type: "textarea" }, { id: "d", label: "الاتجاه", type: "select", options: ["تاب → مسافات", "مسافات → تاب"] }],
      run: function (v) {
        var code = String(v.c || "");
        return v.d === "مسافات → تاب" ? code.replace(/^ +/gm, function (m) { return "\t".repeat(Math.floor(m.length / 2)); }) : code.replace(/^\t+/gm, function (m) { return "  ".repeat(m.length); });
      } },

    { id: "comments", name: "حذف تعليقات", icon: "🧽", desc: "يشيل تعليقات JS/CSS.", limit: LIMIT,
      fields: [{ id: "c", label: "الكود", type: "textarea" }],
      run: function (v) { return String(v.c || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\n{3,}/g, "\n\n").trim(); } },

    { id: "regex", name: "تجربة Regex", icon: "🎯", desc: "نمط ونص → المطابقات.", limit: LIMIT,
      fields: [{ id: "p", label: "النمط" }, { id: "t", label: "النص", type: "textarea" }],
      run: function (v) {
        try {
          var re = new RegExp(v.p || "", "g");
          var found = String(v.t || "").match(re) || [];
          return found.length ? "عدد المطابقات: " + found.length + "\n" + found.slice(0, 20).join("\n") : "مفيش مطابقات.";
        } catch (e) { return "النمط فيه غلط: " + e.message; }
      } },

    { id: "replace", name: "بحث واستبدال", icon: "🔁", desc: "يستبدل في نص أو كود.", limit: LIMIT,
      fields: [{ id: "t", label: "النص", type: "textarea" }, { id: "a", label: "ابحث عن" }, { id: "b", label: "استبدل بـ" }],
      run: function (v) {
        var t = String(v.t || ""), a = String(v.a || "");
        if (!a) return "اكتب اللي عايز تستبدله.";
        var parts = t.split(a);
        return "اتبدل " + (parts.length - 1) + " مرة:\n\n" + parts.join(v.b || "");
      } },

    { id: "diff", name: "مقارنة نصين", icon: "🆚", desc: "يقول الأسطر المختلفة.", limit: LIMIT,
      fields: [{ id: "a", label: "الأول", type: "textarea" }, { id: "b", label: "التاني", type: "textarea" }],
      run: function (v) {
        var A = String(v.a || "").split(/\n/), B = String(v.b || "").split(/\n/);
        var out = [];
        for (var i = 0; i < Math.max(A.length, B.length); i += 1) {
          if ((A[i] || "") !== (B[i] || "")) out.push("سطر " + (i + 1) + ":\n- " + (A[i] || "(فاضي)") + "\n+ " + (B[i] || "(فاضي)"));
        }
        return out.length ? out.slice(0, 20).join("\n\n") : "النصين متطابقين سطر بسطر.";
      } },

    { id: "meta", name: "وسوم Meta", icon: "🏷", desc: "وسوم SEO وصفية لصفحة.", limit: LIMIT,
      fields: [{ id: "t", label: "العنوان" }, { id: "d", label: "الوصف" }, { id: "u", label: "الرابط" }],
      run: function (v) {
        var t = v.t || "العنوان", d = v.d || "وصف الصفحة", u = v.u || "https://example.com";
        return '<meta name="description" content="' + esc(d) + '">\n<meta property="og:title" content="' + esc(t) + '">\n<meta property="og:description" content="' + esc(d) + '">\n<meta property="og:url" content="' + esc(u) + '">\n<meta name="twitter:card" content="summary_large_image">';
      } },

    { id: "manifest", name: "مانيفست PWA", icon: "📱", desc: "manifest.webmanifest جاهز.", limit: LIMIT,
      fields: [{ id: "n", label: "اسم التطبيق" }, { id: "c", label: "اللون" }],
      run: function (v) {
        return JSON.stringify({ name: v.n || "تطبيقي", short_name: v.n || "تطبيق", start_url: "/", display: "standalone", background_color: "#f7f7f5", theme_color: v.c || "#111111", icons: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" }] }, null, 2);
      } },

    { id: "robots", name: "robots.txt", icon: "🤖", desc: "ملف روبوتات للموقع.", limit: LIMIT,
      fields: [{ id: "s", label: "لينك الـ sitemap" }],
      run: function (v) { return "User-agent: *\nAllow: /\n" + (v.s ? "\nSitemap: " + v.s : "# ضيف لينك الـ sitemap هنا"); } },

    { id: "sitemap", name: "sitemap.xml", icon: "🗺", desc: "خريطة موقع من اللينكات.", limit: LIMIT,
      fields: [{ id: "u", label: "لينكات (كل سطر)", type: "textarea" }],
      run: function (v) {
        var urls = String(v.u || "").split(/\n+/).filter(Boolean);
        if (!urls.length) return "حط لينك في كل سطر.";
        return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(function (u) { return "  <url><loc>" + esc(u.trim()) + "</loc></url>"; }).join("\n") + "\n</urlset>";
      } },

    { id: "table", name: "CSV ← جدول HTML", icon: "📋", desc: "CSV → جدول HTML جاهز.", limit: LIMIT,
      fields: [{ id: "c", label: "CSV", type: "textarea" }],
      run: function (v) {
        var rows = String(v.c || "").split(/\r?\n/).filter(Boolean).map(function (l) { return l.split(","); });
        if (!rows.length) return "حط CSV.";
        return "<table>\n<thead><tr>" + rows[0].map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead>\n<tbody>\n" +
          rows.slice(1).map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("\n") + "\n</tbody>\n</table>";
      } },

    { id: "strip", name: "HTML ← نص", icon: "📄", desc: "يشيل الوسوم ويسيب النص.", limit: LIMIT,
      fields: [{ id: "h", label: "HTML", type: "textarea" }],
      run: function (v) {
        var t = String(v.h || "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        return t || "مفيش نص جوه الوسوم دي.";
      } },

    { id: "env", name: "قالب .env", icon: "🔧", desc: "ملف إعدادات من غير أسرار.", limit: LIMIT,
      fields: [{ id: "p", label: "اسم المشروع" }],
      run: function (v) {
        var p = (v.p || "app").toUpperCase();
        return "# " + (v.p || "مشروعي") + "\n" + p + "_MODE=development\n" + p + "_API_URL=\n" + p + "_API_KEY=\n# سيب المفاتيح فاضية هنا ومتحطش أسرار في الكود";
      } },

    { id: "curl", name: "curl من طلب", icon: "🐚", desc: "يبني أمر curl من لينك ونوع.", limit: LIMIT,
      fields: [{ id: "u", label: "اللينك" }, { id: "m", label: "الطريقة", type: "select", options: ["GET", "POST", "PUT", "DELETE"] }, { id: "b", label: "JSON body", type: "textarea" }],
      run: function (v) {
        var cmd = "curl -X " + (v.m || "GET") + ' "' + (v.u || "https://api.example.com") + '"';
        return cmd;
      } },

    { id: "npminfo", name: "معلومات حزمة npm", icon: "📦", desc: "نسخة أي حزمة وترخيصها ووصفها من npm مباشرة.", limit: "مجاني · بدون مفتاح · مفيش حد معلن", daily: 0, api: true,
      fields: [{ id: "n", label: "اسم الحزمة", placeholder: "react" }],
      run: function (v) {
        var name = String(v.n || "").trim();
        if (!name) return "اكتب اسم الحزمة الأول.";
        return fetch("https://registry.npmjs.org/" + encodeURIComponent(name) + "/latest", { cache: "no-store" })
          .then(function (r) { if (r.status === 404) throw new Error("مفيش حزمة بالاسم ده على npm."); if (!r.ok) throw new Error("npm رد بـ " + r.status); return r.json(); })
          .then(function (j) {
            return "الحزمة: " + j.name + "\nآخر نسخة: " + j.version + "\nالترخيص: " + (j.license || "غير مذكور") +
              "\nالوصف: " + (j.description || "—") +
              (j.homepage ? "\nالموقع: " + j.homepage : "") +
              "\n\n— المصدر: npm registry (مجاني بدون مفتاح).";
          });
      } },

    { id: "npmsearch", name: "بحث في npm", icon: "🔍", desc: "دوّر على حزمة بالوصف واعرف أنسب ٥ نتايج.", limit: "مجاني · بدون مفتاح · مفيش حد معلن", daily: 0, api: true,
      fields: [{ id: "q", label: "بتدوّر على إيه؟", placeholder: "arabic date" }],
      run: function (v) {
        var q = String(v.q || "").trim();
        if (!q) return "اكتب كلمة البحث.";
        return fetch("https://registry.npmjs.org/-/v1/search?size=5&text=" + encodeURIComponent(q), { cache: "no-store" })
          .then(function (r) { if (!r.ok) throw new Error("npm رد بـ " + r.status); return r.json(); })
          .then(function (j) {
            var list = (j.objects || []).map(function (o) {
              var pk = o.package || {};
              return "• " + pk.name + " — " + (pk.version || "") + "\n  " + (pk.description || "").slice(0, 90);
            });
            return list.length ? "أقرب نتايج:\n" + list.join("\n") + "\n\n— المصدر: npm search (مجاني بدون مفتاح)." : "مفيش نتايج للكلمة دي.";
          });
      } }
  ];

  CoreToolkit.mountPage({
    site: "code",
    title: "البرمجة Mr Youssef",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });

  if (window.CoreShell) CoreShell.mount({ name: "البرمجة", logo: "../shared/logo.svg", hub: "../hub/" });
})();
