/* ============================================================
   بناء التطبيقات من شريط الإيجنت — assets/appbuild.js
   ------------------------------------------------------------
   الفعل «ابنِ تطبيق» بيربط الإيجنت بمولّد المواقع الحقيقي اللي في
   قسم برمجة (assets/app.js → CoreTools.defs.make_site)، وبينشر الناتج
   على حساب المستخدم ويرجّع اللينك في نفس الرد.

   قبل كده مكنش فيه فعل بناء في جدول الأفعال، فأمر زي «اعمل أداة وانشرها»
   كان بيتوجّه لفعل تاني (فاتورة) ويرد بـ«محتاج: client · items».
   ============================================================ */
(function (root) {
  "use strict";
  if (!root) return;
  var A = root.PH && root.PH.actions;
  if (!A) return;

  function storeGet(key) {
    try {
      var s = root.CoreBridge && root.CoreBridge.store;
      if (s) return s.get(key, "");
      return root.localStorage ? root.localStorage.getItem(key) : "";
    } catch (error) { return ""; }
  }

  function siteTool() {
    var T = root.CoreTools;
    if (!T || !T.defs || !T.defs.make_site || typeof T.defs.make_site.run !== "function") return null;
    return T.defs.make_site;
  }

  A.register({
    id: "app.build",
    section: "tools",
    sectionName: "بناء التطبيقات",
    title: "بناء تطبيق أو أداة ونشرها",
    desc: "بيبني تطبيق أو أداة كاملة من وصف في سطر، بينشرها على حسابك، وبيرجّع اللينك.",
    example: "اعمل أداة لإدارة المهام وانشرها",
    params: [{ name: "brief", type: "string" }],
    /* الوصف بيتاخد من الأمر نفسه: بنشيل أفعال البداية وطلب النشر من الآخر،
       فـ«اعمل أداة لإدارة مهام وانشرها» تبقى وصفها «أداة لإدارة مهام». */
    parse: function (raw) {
      var text = String(raw || "").trim();
      text = text.replace(/^(اعمل|ابني|ابنِ|أنشئ|انشئ|سوّي|جهّز|صمّم|صمم|هات)\s+/, "")
        .replace(/^(لي|لى)\s+/, "")
        .replace(/\s*(و?انشره?ا?|و?انشر|و?طلع\s*لينك|هات\s*اللينك)\s*$/i, "")
        .trim();
      return { brief: text };
    },
    handler: function (p) {
      var brief = String((p && (p.brief || p.description || p.topic || p.text)) || "").trim();
      if (brief.length < 8) {
        return {
          ok: false,
          text: "قوللي التطبيق بيعمل إيه في سطر واحد (ولمين) وأنا أبني وأنشر — مثال: «أداة لإدارة مهام بمواعيد وتذكير»."
        };
      }
      var site = siteTool();
      if (!site) return { ok: false, text: "مولّد المواقع مش متحمّل في الصفحة دي — افتح اللوحة وجرب تاني." };
      return Promise.resolve()
        .then(function () { return site.run({ brief: brief, publish: true }); })
        .then(function (note) {
          var url = String(storeGet("core.site.published") || "").trim();
          if (url) {
            return {
              ok: true,
              text: "بنيت التطبيق ونشرته.\nاللينك: " + url + "\n(الكود اتحفظ في مكتبتك — تقدر تعدّل وتنشر تاني.)",
              data: { url: url, brief: brief }
            };
          }
          return {
            ok: true,
            text: String(note || "بنيت التطبيق.") + "\nالنشر محتاج تسجيل دخول من ⚙️ — بعدها «انشر» هيطلّع اللينك.",
            data: { brief: brief }
          };
        })
        .catch(function (error) {
          return { ok: false, text: "البناء وقف: " + String((error && error.message) || "خطأ") };
        });
    }
  });

  /* سؤال واحد مفهوم بدل «محتاج: client · items»:
     بنود الفاتورة بقت اختيارية في التعريف، والـhandler نفسه بيقول
     «محتاج بنود الفاتورة — مثال: سكر 2 × 30» بالعربي. */
  try {
    var invoice = A.get("invoices.create");
    if (invoice && invoice.params) {
      invoice.params.forEach(function (param) {
        if (param && param.name === "items") param.required = false;
      });
    }
  } catch (error) {}
})(typeof window !== "undefined" ? window : null);
