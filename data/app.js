(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";
  var page = null;

  function store() { try { return window.localStorage; } catch (e) { return null; } }
  function appKeys() {
    var ls = store();
    if (!ls) return [];
    var out = [];
    for (var i = 0; i < ls.length; i += 1) {
      var k = ls.key(i) || "";
      if (/^t:/.test(k) || /^(agent\.|auto\.|files\.|code\.|stock\.|books\.|ops\.|content\.)/.test(k)) out.push(k);
    }
    return out.sort();
  }
  function dump() {
    var ls = store();
    var data = {};
    if (!ls) return data;
    appKeys().forEach(function (k) { data[k] = ls.getItem(k); });
    return data;
  }
  function sizeOf(text) { return String(text || "").length; }
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }


  /* ---------- الاسترجاع لازم يوصل للسيرفر ----------
     قبل كده كان بيسترجع على الجهاز بس، وأول سحب بعد الريفريش
     بيرجّع بيانات السيرفر، فكأنك ما عملت حاجة. دلوقتي بنرفع نفس
     المفاتيح اللي اترجعت، وبنرفع كمان النسخة الأمان ووقت آخر استرجاع. */
  function baseKey(k) {
    var m = String(k).match(/^t:[^:]+:(.+)$/);
    return m ? m[1] : String(k);
  }
  function pushRestore(safety, stamp, keys) {
    var out = document.getElementById("dt-r-msg");
    var api = window.YC && window.YC.data;
    if (!api) {
      if (out) out.textContent = "اتسترجع على الجهاز. طبقة المزامنة مش متحمّلة، فمفيش رفع للسيرفر.";
      return;
    }
    var work = [];
    try { work.push(api.kvSet("dt.lastRestore", stamp, "g")); } catch (e) {}
    if (safety && safety.length < 200000) { try { work.push(api.kvSet("dt.safety", safety, "g")); } catch (e) {} }
    var seen = {};
    keys.forEach(function (k) {
      var base = baseKey(k);
      if (seen[base]) return;
      seen[base] = 1;
      var raw = null;
      try { raw = JSON.parse(window.localStorage.getItem(k) || "null"); } catch (e) { raw = null; }
      try {
        if (api.map && api.map[base]) work.push(api.push(api.map[base], raw || []));
        else work.push(api.kvSet(base, raw, "g"));
      } catch (e) {}
    });
    Promise.all(work).then(function (res) {
      var bad = res.filter(function (r) { return r && r.ok === false; }).length;
      if (out) out.textContent = bad
        ? "اتسترجع على الجهاز، بس " + money(bad) + " عملية رفع للسيرفر فشلت — جرّب تاني بعد الدخول."
        : "اتسترجع على السيرفر وعلى الجهاز — هيفضل زي ما هو بعد الريفريش وعلى أي جهاز.";
    }, function () {
      if (out) out.textContent = "اتسترجع على الجهاز، والرفع للسيرفر فشل — جرّب تاني بعد الدخول.";
    });
  }

  function panelBackup() {
    var data = dump();
    var keys = Object.keys(data);
    var total = keys.reduce(function (sum, k) { return sum + sizeOf(data[k]); }, 0);
    var preview = JSON.stringify(data, null, 2).slice(0, 3000);
    return '<section class="dt-card"><div class="dt-head"><h2>نسخة احتياطية</h2><span class="dt-chip">' + money(keys.length) + ' مفتاح · ' + money(total) + ' حرف</span></div><div class="dt-body">' +
      '<p class="dt-hint">بنجمع كل بيانات برامجك (مخزون، حسابات، تشغيل، محتوى، أتمتة، ملفات) في ملف واحد تقدر تحتفظ بيه.</p>' +
      '<div class="dt-row"><button class="dt-btn" type="button" id="dt-b-dl">نزّل نسخة (JSON)</button><button class="dt-btn dt-btn--g" type="button" id="dt-b-copy">انسخ</button></div>' +
      '<div class="dt-out" id="dt-b-prev">' + esc(preview || "مفيش بيانات لسه.") + '</div></div></section>';
  }

  function panelRestore() {
    var last = "";
    try { last = window.localStorage.getItem("dt.lastRestore") || ""; } catch (e) {}
    return '<section class="dt-card"><div class="dt-head"><h2>استرجاع</h2><span class="dt-chip">من نسخة</span></div><div class="dt-body">' +
      '<p class="dt-hint">الصق محتوى نسخة احتياطية (JSON) — بيرجّع البيانات زي ما كانت. النسخة الحالية بتتحفظ قبل الاسترجاع.</p>' +
      '<div class="dt-row"><textarea class="dt-area" id="dt-r-json" placeholder=\'{"t:device-xxx:stock.items":"[...]"}\'></textarea></div>' +
      '<div class="dt-row"><button class="dt-btn" type="button" id="dt-r-go">استرجع</button></div>' +
      '<p class="dt-hint" id="dt-r-msg">' + (last ? "آخر استرجاع: " + esc(last) : "لسه مفيش استرجاع.") + '</p></div></section>';
  }

  function panelStats() {
    var data = dump();
    var keys = Object.keys(data);
    var groups = {};
    keys.forEach(function (k) {
      var label = "غير معروف";
      var m = k.match(/^t:[^:]+:([a-z]+)\./);
      if (m) label = m[1];
      else if (/^agent\./.test(k)) label = "الإيجنت";
      else if (/^auto\./.test(k)) label = "الأتمتة";
      else if (/^files\./.test(k)) label = "الملفات";
      else if (/^code\./.test(k)) label = "البرمجة";
      groups[label] = (groups[label] || 0) + sizeOf(data[k]);
    });
    var rows = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a]; }).map(function (g) {
      return "<tr><td>" + esc(g) + "</td><td class='dt-num'>" + money(groups[g]) + "</td></tr>";
    }).join("");
    var totals = "";
    if (window.CoreData) {
      var c = CoreData.counts();
      totals = '<div class="dt-scroll"><table class="dt-table"><thead><tr><th>الحاجة</th><th>الرقم</th></tr></thead><tbody>' +
        '<tr><td>أصناف</td><td>' + money(c.stock) + '</td></tr>' +
        '<tr><td>عملاء</td><td>' + money(c.customers) + '</td></tr>' +
        '<tr><td>فواتير</td><td>' + money(c.books) + ' (غير مدفوع ' + money(c.booksDue) + ')</td></tr>' +
        '<tr><td>إجمالي الفواتير</td><td>' + money(c.booksTotal) + '</td></tr>' +
        '<tr><td>مصاريف</td><td>' + money(c.expenses) + '</td></tr>' +
        '<tr><td>مهام مفتوحة</td><td>' + money(c.operations) + '</td></tr>' +
        '</tbody></table></div><p class="dt-hint">الأرقام دي من البيانات المشتركة نفسها اللي البرامج بتكتب فيها.</p>';
    }
    return '<section class="dt-card"><div class="dt-head"><h2>إحصاءات</h2><span class="dt-chip">' + money(keys.length) + ' مفتاح</span></div><div class="dt-body">' + totals +
      (rows ? '<table class="dt-table"><thead><tr><th>المصدر</th><th>الحجم (حرف)</th></tr></thead><tbody>' + rows + "</tbody></table>" : '<p class="dt-empty">مفيش بيانات محفوظة لسه.</p>') +
      '<p class="dt-hint">الحجم تقديري بالحروف، وبيوريك أي برنامج بياخد أكبر مساحة.</p></div></section>';
  }

  function panelClean() {
    var keys = appKeys();
    return '<section class="dt-card"><div class="dt-head"><h2>تنظيف</h2><span class="dt-chip">' + money(keys.length) + ' مفتاح</span></div><div class="dt-body">' +
      '<p class="dt-hint">قبل التنظيف، نزّل نسخة احتياطية — مفيش رجوع بعد المسح.</p>' +
      '<div class="dt-row"><button class="dt-btn dt-btn--danger" type="button" id="dt-c-go">امسح بيانات البرامج</button></div>' +
      '<p class="dt-hint" id="dt-c-msg">ده بيمسح بيانات البرامج بس، ومش بيمسح رمز الدخول.</p></div></section>';
  }

  function panelReport() {
    var data = dump();
    var keys = Object.keys(data);
    var total = keys.reduce(function (sum, k) { return sum + sizeOf(data[k]); }, 0);
    var lines = [
      "تقرير بياناتك — " + today(),
      "• عدد المفاتيح المحفوظة: " + money(keys.length),
      "• إجمالي الحجم: " + money(total) + " حرف",
      "• البرامج اللي عندها بيانات: " + money(new Set(keys.map(function (k) { var m = k.match(/^t:[^:]+:([a-z]+)\./); return m ? m[1] : k.split(".")[0]; })).size),
      "",
      "البيانات بتتزامن مع السيرفر تحت حسابك، ونسخة المتصفح هي الكاش السريع. النسخة الاحتياطية دي زيادة أمان لو حصل حاجة."
    ];
    return '<section class="dt-card"><div class="dt-head"><h2>تقرير</h2><span class="dt-chip">ملخص سريع</span></div><div class="dt-body">' +
      '<div class="dt-out" id="dt-rep">' + esc(lines.join("\n")) + '</div>' +
      '<p class="dt-hint"><button class="dt-btn dt-btn--g dt-btn--sm" type="button" id="dt-rep-copy">انسخ التقرير</button></p></div></section>';
  }

  function render() { if (page && page.reopen) page.reopen(); }

  function wire() {
    var dl = document.getElementById("dt-b-dl");
    if (dl) dl.addEventListener("click", function () {
      var text = JSON.stringify(dump(), null, 2);
      var blob = new Blob([text], { type: "application/json;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "نسخة-بيانات-" + today() + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    });
    var copy = document.getElementById("dt-b-copy");
    if (copy) copy.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(JSON.stringify(dump(), null, 2));
    });
    var go = document.getElementById("dt-r-go");
    if (go) go.addEventListener("click", function () {
      var msg = document.getElementById("dt-r-msg");
      var raw = document.getElementById("dt-r-json").value.trim();
      if (!raw) { msg.textContent = "الصق النسخة الأول."; return; }
      var parsed;
      try { parsed = JSON.parse(raw); } catch (e) { msg.textContent = "النسخة مش JSON سليم."; return; }
      var ls = store();
      if (!ls) { msg.textContent = "المتصفح مش سامح بالحفظ."; return; }
      var safety = JSON.stringify(dump());
      try { ls.setItem("dt.safety", safety); } catch (e) {}
      var count = 0;
      var restored = [];
      Object.keys(parsed || {}).forEach(function (k) {
        if (!/^t:|^(agent\.|auto\.|files\.|code\.|stock\.|books\.|ops\.|content\.)/.test(k)) return;
        try { ls.setItem(k, String(parsed[k])); count += 1; restored.push(k); } catch (e) {}
      });
      var stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
      try { ls.setItem("dt.lastRestore", stamp); } catch (e) {}
      msg.textContent = "اتسترجع " + money(count) + " مفتاح — النسخة القديمة في dt.safety. برفع على السيرفر…";
      pushRestore(safety, stamp, restored);
      render();
    });
    var clean = document.getElementById("dt-c-go");
    if (clean) clean.addEventListener("click", function () {
      var ls = store();
      var msg = document.getElementById("dt-c-msg");
      if (!ls) { msg.textContent = "المتصفح مش سامح بالمسح."; return; }
      var keys = appKeys().filter(function (k) { return k !== "core.auth.session" && k !== "core.auth.pass"; });
      keys.forEach(function (k) { try { ls.removeItem(k); } catch (e) {} });
      msg.textContent = "اتمسح " + money(keys.length) + " مفتاح. رمز الدخول زي ما هو.";
    });
    var repCopy = document.getElementById("dt-rep-copy");
    if (repCopy) repCopy.addEventListener("click", function () {
      var text = (document.getElementById("dt-rep") || {}).textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
    });
  }

  /* ---------- الأدوار والصلاحيات ---------- */
  function rolesHtml() {
    var T = window.CoreTenant;
    var me = T ? T.role() : "owner";
    var list = T ? T.members() : [];
    var rows = list.map(function (m) {
      var isMe = m.id === (T ? T.current() : "");
      return '<tr><td>' + esc(m.name || ('عضو ' + String(m.id).slice(0, 8))) + (isMe ? ' <span class="dt-chip">الجهاز ده</span>' : "") + '</td>' +
        '<td><select class="dt-in" data-role-for="' + esc(m.id) + '"' + (isMe ? " disabled" : "") + '>' +
        ["owner", "franchise", "viewer", "none"].map(function (r) {
          return '<option value="' + r + '"' + (m.role === r ? " selected" : "") + ">" + (T.roleName(r)) + "</option>";
        }).join("") + "</select></td>" +
        "<td>" + esc(String(m.at || "").slice(0, 10)) + "</td></tr>";
    }).join("");
    var sSess = (window.CoreAuth && window.CoreAuth.session) ? window.CoreAuth.session() : null;
    var serverReady = !!(sSess && sSess.token && window.CoreAuth.config && window.CoreAuth.config().url);
    return '<p class="dt-hint">دورك الحالي: <b>' + (T ? T.roleName(me) : "مالك") + '</b> — ' +
      'المالك بس يقدر يغيّر الأدوار ويحذف أدوات. الفرنشايز يستخدم ويصدّر بياناته. المشاهد يشوف من غير تغيير.</p>' +
      '<div class="dt-form"><input class="dt-in" id="dt-role-name" placeholder="اسم العضو أو الإيميل">' +
      '<select class="dt-in" id="dt-role-pick"><option value="franchise">فرنشايز</option><option value="viewer">مشاهد</option><option value="owner">مالك</option></select>' +
      '<button class="dt-btn" type="button" id="dt-role-add">أضف عضو</button></div>' +
      (list.length ? '<div class="dt-scroll"><table class="dt-table"><thead><tr><th>العضو</th><th>الدور</th><th>من تاريخ</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : "") +
      (serverReady ? '' :
        '<div class="dt-form"><input class="dt-in" id="dt-su-url" placeholder="رابط المشروع https://xxxx.supabase.co">' +
        '<input class="dt-in" id="dt-su-key" placeholder="المفتاح العام anon"><button class="dt-btn" type="button" id="dt-su-save">اربط السيرفر</button></div>' +
        '<p class="dt-hint">المفتاح العام (anon) مش سر — الحماية في الـRLS. بيتحفظ على الجهاز ده بس ومش بيتحط في المستودع.</p>') +
      '<p class="dt-hint">' + (serverReady
        ? "السيرفر متوصّل: الأدوار بتتقرا من tenant_members، والعزل في قاعدة البيانات بالـRLS."
        : "السيرفر لسه مش متوصّل — الأدوار بتتحفظ على الجهاز ده، وأول ما مفاتيح Supabase توصل نفس الشاشة هتشتغل على السيرفر بالـRLS اللي في schema.sql، من غير أي تغيير في الكود.") + '</p>';
  }

  function rolesWire(rootEl, api) {
    var T = window.CoreTenant;
    if (!T) return;
    /* لو فيه جلسة سيرفر، هات الدور من tenant_members مرة واحدة في كل تحميل */
    if (!window.__rolesPulled && T.refreshRole) {
      window.__rolesPulled = true;
      T.refreshRole().then(function () { try { api.rerender(); } catch (e) {} }).catch(function () {});
    }
    if (!T.can("manage-roles")) {
      var add = rootEl.querySelector("#dt-role-add");
      if (add) { add.disabled = true; add.textContent = "المالك بس"; }
    }
    rootEl.querySelectorAll("[data-role-for]").forEach(function (sel) {
      sel.addEventListener("change", function () {
        if (!T.can("manage-roles")) return;
        T.setRole(sel.getAttribute("data-role-for"), sel.value);
        api.rerender();
      });
    });
    var suBtn = rootEl.querySelector("#dt-su-save");
    if (suBtn) suBtn.addEventListener("click", function () {
      var url = String((rootEl.querySelector("#dt-su-url") || {}).value || "").trim();
      var key = String((rootEl.querySelector("#dt-su-key") || {}).value || "").trim();
      if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(url) || key.length < 40) { alert("رابط أو مفتاح مش صحيح"); return; }
      window.CoreAuth.setConfig(url, key);
      location.reload();
    });
    var btn = rootEl.querySelector("#dt-role-add");
    if (btn) btn.addEventListener("click", function () {
      if (!T.can("manage-roles")) return;
      var name = String((rootEl.querySelector("#dt-role-name") || {}).value || "").trim();
      if (!name) return;
      T.setRole(name.toLowerCase().replace(/\s+/g, "-"), (rootEl.querySelector("#dt-role-pick") || {}).value, { name: name });
      api.rerender();
    });
  }

  var TOOLS = [
    { id: "backup", icon: "💾", name: "نسخة احتياطية", desc: "نزّل كل بياناتك في ملف واحد.", limit: LIMIT, html: panelBackup, wire: wire },
    { id: "restore", icon: "♻️", name: "استرجاع", desc: "رجّع بياناتك من ملف نسخة احتياطية.", limit: LIMIT, html: panelRestore, wire: wire },
    { id: "stats", icon: "📊", name: "إحصاءات", desc: "كام عنصر في كل حاجة عندك.", limit: LIMIT, html: panelStats, wire: wire },
    { id: "clean", icon: "🧹", name: "تنظيف", desc: "امسح الفاضي والقديم من غير ما تضيّع المهم.", limit: LIMIT, html: panelClean, wire: wire },
    { id: "report", icon: "🧾", name: "تقرير", desc: "تقرير مختصر عن بياناتك.", limit: LIMIT, html: panelReport, wire: wire },
    { id: "net", name: "معلومات الشبكة", icon: "🛰", desc: "الشبكة اللي انت متصل منها دلوقتي.", limit: "مجاني · بدون مفتاح · ١٠٠٠ طلب/يوم", daily: 0, api: true,
      fields: [],
      run: function () {
        return fetch("https://ipapi.co/json/", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("الخدمة ردّت بـ " + r.status); return r.json(); }).then(function (j) {
          return "المدينة: " + (j.city || "—") + "\nالبلد: " + (j.country_name || "—") + "\nالشبكة: " + (j.org || "—") + "\n\n— المصدر: ipapi.co (مجاني بدون مفتاح، ١٠٠٠ طلب/يوم).";
        });
      } },
    { id: "roles", icon: "👥", name: "الأدوار والصلاحيات", desc: "مين مالك ومين فرنشايز ومين يشوف بس.", limit: "محلي · جاهز للسيرفر", html: rolesHtml, wire: rolesWire }
  ];

  page = CoreToolkit.mountPage({
    site: "data",
    title: "البيانات",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });
  if (window.CoreShell) CoreShell.mount({ name: "البيانات", logo: "../shared/logo.svg", hub: "../hub/" });
})();
