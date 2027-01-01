/* ============================================================
   سجل الأدوات — مصدر واحد لكل أداة في المنصة
   ------------------------------------------------------------
   كل بند: { id, name, desc, group, view?, path? }
     view = قسم جوّه index.html (بيتفتح بـ data-open)
     path = صفحة مستقلة على نفس الموقع
   الاسم والوصف بيظهروا على الكارت في اللوحة.
   ============================================================ */
(function (root) {
  "use strict";
  root.CORE_TOOLS = [
    /* ---------- أساسية ---------- */
    { id: "ai", name: "المحادثة", desc: "كلّم الموديل، ومعاه أدوات بتنفّذ فعلًا.", group: "أساسية", view: "ai" },
    { id: "path", name: "ابدأ مشروع", desc: "من الفكرة للينك شغال في أربع خطوات.", group: "أساسية", view: "path" },
    { id: "agent", name: "ايجنت", desc: "اكتب أمرك بالعربي وهو ينفّذه جوّه اللوحة.", group: "أساسية", view: "agent" },
    { id: "agentcontrol", name: "تحكم الإيجنت", desc: "أوامر بتروح لجهازك، وسجل اللي اتنفّذ.", group: "أساسية", view: "agentcontrol" },
    { id: "providers", name: "المزوّدين", desc: "20 مزوّد ذكاء اصطناعي والحد المجاني لكل واحد.", group: "أساسية", view: "providers" },

    /* ---------- شغل ---------- */
    { id: "stock", name: "المخزون", desc: "كل صنف وكميته والحد اللي تحته تنبيه.", group: "شغل", view: "stock" },
    { id: "invoices", name: "الفواتير", desc: "بنود وكمية وسعر، والإجمالي بيتحسب لوحده.", group: "شغل", view: "invoices" },
    { id: "customers", name: "سجل العملاء", desc: "كل عميل باسمه ورقمه وملاحظة عنه.", group: "شغل", view: "customers" },
    { id: "debts", name: "دفتر الديون", desc: "مين عليه فلوس ومين ليه، والمجموع والصافي.", group: "شغل", view: "debts" },
    { id: "expenses", name: "المصاريف", desc: "كل مصروف بملاحظته وتاريخه، ومجموع الشهر.", group: "شغل", view: "expenses" },
    { id: "suppliers", name: "أسعار الموردين", desc: "نفس الصنف من أكتر من مورد، والأرخص بيتعلّم.", group: "شغل", view: "suppliers" },
    { id: "wages", name: "حاسبة الأجور", desc: "أجر الساعة والساعات والإضافي والصافي.", group: "شغل", view: "wages" },
    { id: "delivery", name: "التوصيل", desc: "مناطق التوصيل بسعر كل واحدة والإجمالي.", group: "شغل", view: "delivery" },
    { id: "shopping", name: "قايمة التسوق", desc: "حاجة كل مرة، وعلّم عليها لما تشتريها.", group: "شغل", view: "shopping" },
    { id: "reminders", name: "المواعيد", desc: "مواعيدك في قايمة مرتبة بالتاريخ.", group: "شغل", view: "reminders" },
    { id: "discount", name: "الخصومات", desc: "السعر بعد الخصم والتوفير ونص عرض جاهز.", group: "شغل", view: "discount" },
    { id: "pricing", name: "حاسبة التكاليف", desc: "التكلفة ونسبة المكسب وسعر البيع.", group: "شغل", view: "pricing" },
    { id: "budget", name: "ميزانية الشهر", desc: "دخل الشهر وبنوده، والمخطط مقابل المصروف.", group: "شغل", view: "budget" },
    { id: "installments", name: "حاسبة الأقساط", desc: "المقدم والشهور والفايدة والقسط الشهري.", group: "شغل", view: "installments" },
    { id: "catalog", name: "كتالوج الأسعار", desc: "منتجاتك بأسعارها ونص جاهز للعميل.", group: "شغل", view: "catalog" },
    { id: "digest", name: "تقرير سريع", desc: "ملخص من المخزون والعملاء والديون والميزانية.", group: "شغل", view: "digest" },
    { id: "workspace", name: "مساحة المشروع", desc: "مهام وملاحظات ولينكات لكل مشروع.", group: "شغل", view: "workspace" },
    { id: "site", name: "مولّد مواقع", desc: "اوصف الموقع وهو يطلّعلك صفحة كاملة.", group: "شغل", view: "site" },
    { id: "templates", name: "مكتبة القوالب", desc: "هياكل جاهزة تبدأ منها بدل الصفحة البيضاء.", group: "شغل", view: "templates" },
    { id: "forms", name: "فورمات", desc: "اعمل فورم واستقبل الردود ونزّلها.", group: "شغل", view: "forms" },
    { id: "schedules", name: "الجدولة", desc: "خلّي أداة تشتغل على ميعاد من غير ما تفتح التطبيق.", group: "شغل", view: "schedules" },
    { id: "mydb", name: "قاعدة بياناتي", desc: "اعمل جدول بنفسك واملا صفوف ودوّر فيه.", group: "شغل", view: "mydb" },
    { id: "board", name: "لوحة المشاريع", desc: "كام مرة اشتغل كل مشروع وآخر نشاط.", group: "شغل", view: "board" },

    /* ---------- برمجة ---------- */
    { id: "build", name: "البناء", desc: "اكتب اللي عايزه بالعربي والوكيل يكتب ويختبر.", group: "برمجة", view: "build" },
    { id: "api", name: "مولّد API", desc: "اسم ولينك جاهز يرجّع بياناتك JSON.", group: "برمجة", view: "api" },
    { id: "runner", name: "المشغّل", desc: "اكتب JavaScript وشغّله في صندوق معزول.", group: "برمجة", view: "runner" },
    { id: "review", name: "مراجع الكود", desc: "الصق كود وهو يقولك الغلط ويصلّحه.", group: "برمجة", view: "review" },
    { id: "planner", name: "المخطّط", desc: "اكتب فكرتك وهو يطلعلك خطة مرقّمة.", group: "برمجة", view: "planner" },
    { id: "designer", name: "المصمّم", desc: "اوصف الشاشة وهو يطلّعلك واجهة كاملة.", group: "برمجة", view: "designer" },
    { id: "page-imgcode", name: "صورة إلى كود", desc: "ارفع تصميم أو سكرين شوت وخد HTML وCSS شغال.", group: "برمجة", path: "apps/imgcode/" },
    { id: "page-castom", name: "أدوات castomAPI", desc: "22 أداة مجانية: تحقق وتحويل وتوليد وتنظيف، من غير مفتاح.", group: "برمجة", path: "castom/" },
    { id: "unified", name: "ذاكرة المشاريع", desc: "كل اللي عملته المشاريع في مكان واحد.", group: "برمجة", view: "unified" },
    { id: "tools", name: "الأدوات", desc: "أدوات المساعد: ضيف رابط ومفتاح وتستخدمها.", group: "برمجة", view: "tools" },
    { id: "zip", name: "المشاريع", desc: "ارفع ZIP وهو بيتفك وتفتح أي ملف جواه.", group: "برمجة", view: "zip" },
    { id: "github", name: "جيت هاب", desc: "مستودعاتك وآخر التغييرات والمهام المفتوحة.", group: "برمجة", view: "github" },
    { id: "converter", name: "المحوّل", desc: "CSV وJSON وHTML وصور — كله على جهازك.", group: "برمجة", view: "converter" },
    { id: "diff", name: "المقارنة", desc: "النص القديم والجديد، وإيه اللي اتغير سطر بسطر.", group: "برمجة", view: "diff" },
    { id: "files", name: "قارئ الملفات", desc: "PDF أو شيت أو صورة، ويطلعلك النص والبيانات.", group: "برمجة", view: "files" },

    /* ---------- محتوى ---------- */
    { id: "content", name: "محتوى", desc: "بوست أو كابشن أو تحسين بوست عندك.", group: "محتوى", view: "content" },
    { id: "kb", name: "المكتبة", desc: "الصق نص يتحفظ، ودوّر فيه واسأله.", group: "محتوى", view: "kb" },
    { id: "editor", name: "محرر المستندات", desc: "صفحة A4 وطباعة PDF نضيفة.", group: "محتوى", view: "editor" },
    { id: "sheets", name: "جداول إلكترونية", desc: "شيت شغال بمعادلات زي =A1+B2.", group: "محتوى", view: "sheets" },
    { id: "slides", name: "عروض تقديمية", desc: "شرائح بالعنوان والنقط، وعرض وطباعة.", group: "محتوى", view: "slides" },
    { id: "imagegen", name: "مولّد الصور", desc: "تصميم محلي جاهز، أو صورة بالـAI بمفتاح.", group: "محتوى", view: "imagegen" },
    { id: "linksum", name: "ملخّص اللينكات", desc: "لينك مقال وهو يجيبه ويلخّصه في سطور.", group: "محتوى", view: "linksum" },
    { id: "translate", name: "الترجمة", desc: "عربي وإنجليزي مع الحفاظ على الشكل.", group: "محتوى", view: "translate" },
    { id: "ocr", name: "قارئ الصور", desc: "صوّر ورقة أو سكرين شوت ويطلّع النص.", group: "محتوى", view: "ocr" },
    { id: "wordmark", name: "مولّد شعار", desc: "اسم وسطر ولونين وشعار SVG ينزّل ملف.", group: "محتوى", view: "wordmark" },
    { id: "vcard", name: "بطاقة عمل", desc: "بياناتك وتنزّل بطاقة .vcf للموبايل.", group: "محتوى", view: "vcard" },
    { id: "shareimage", name: "صورة عرض", desc: "كلامك على صورة 1080 مربعة.", group: "محتوى", view: "shareimage" },
    { id: "timetrack", name: "تتبّع الوقت", desc: "ابدأ ووقّف، ومجاميع اليوم والأسبوع.", group: "محتوى", view: "timetrack" },
    { id: "filemanager", name: "مدير الملفات", desc: "ملفاتك على جهازك: ارفع وشوف ونزّل.", group: "محتوى", view: "filemanager" },

    /* ---------- أتمتة ---------- */
    { id: "automation", name: "الأتمتة", desc: "عُقد بتتوصل ببعضها وبتتنفّذ بترتيب.", group: "أتمتة", view: "automation" },
    { id: "memory", name: "الذاكرة", desc: "اللي المساعد فاكره عنك: مشاريع وقرارات.", group: "أتمتة", view: "memory" },
    { id: "messages", name: "رسايل وإيميلات", desc: "إيميل أو رسالة بصياغة محترمة، وتتحفظ.", group: "أتمتة", view: "messages" },
    { id: "serverjobs", name: "مهام السيرفر", desc: "مهام بتكمّل والتطبيق مقفول، والنتيجة هنا.", group: "أتمتة", view: "serverjobs" },
    { id: "backuprestore", name: "نسخة احتياطية", desc: "ملف واحد فيه كل شغلك، تنزّله وترجّعه.", group: "أتمتة", view: "backuprestore" },
    { id: "voiceassistant", name: "المساعد الصوتي", desc: "زرار ثابت تحت في كل شاشة، بيفتح فوقها.", group: "أتمتة", view: "voiceassistant" },

    /* ---------- صفحات مستقلة ---------- */
    { id: "page-apps", name: "التطبيقات", desc: "13 تطبيق أندرويد تنزّلهم وتثبّتهم.", group: "صفحات", path: "apps/" },
    { id: "page-academy", name: "الأكاديمية", desc: "10 مسارات في البرمجة والذكاء الاصطناعي.", group: "صفحات", path: "academy/" },
    { id: "page-hub", name: "المركز", desc: "صندوق أوامر بالعربي بينفّذ على البرامج.", group: "صفحات", path: "hub/" },
    { id: "page-pharmacy", name: "الصيدلية", desc: "أصناف الصيدلية والكميات والأسعار والمبيعات.", group: "صفحات", path: "pharmacy/" },
    { id: "page-tokens", name: "التوكنات والمفاتيح", desc: "مفاتيح المزوّدين واستهلاكها.", group: "صفحات", path: "tokens/" },
    { id: "page-mustashar", name: "المستشار", desc: "المستشار — صفحة مستقلة.", group: "صفحات", path: "almostashar/" },
    { id: "page-academy-admin", name: "إدارة الأكاديمية", desc: "تعديل محتوى مسارات الأكاديمية.", group: "صفحات", path: "academy-admin/" },
    { id: "page-automation", name: "الأتمتة (كانفاس)", desc: "كانفاس الأتمتة على صفحة لوحده.", group: "صفحات", path: "automation/" },
    { id: "page-agent", name: "ايجنت مستر يوسف", desc: "صفحة الإيجنت المستقلة.", group: "صفحات", path: "agent/" },
    { id: "page-api", name: "APIs", desc: "كل الـAPIs اللي عملتها في مكان واحد.", group: "صفحات", path: "api/" },
    { id: "page-books", name: "الحسابات", desc: "دفاتر الحسابات والقيود.", group: "صفحات", path: "books/" },
    { id: "page-code", name: "البرمجة", desc: "بناء أكواد ومشاريع من صفحة واحدة.", group: "صفحات", path: "code/" },
  { id: "page-commands", name: "الأوامر", desc: "أوامر المنصة وتنفيذها", group: "صفحات", path: "commands/" },
    { id: "page-content", name: "المحتوى", desc: "استوديو المحتوى: كتابة وتوليد.", group: "صفحات", path: "content/" },
    { id: "page-data", name: "البيانات", desc: "البيانات والنسخ الاحتياطي.", group: "صفحات", path: "data/" },
    { id: "page-dev", name: "المطوّر", desc: "استوديو المطوّر: مشاريع وأكواد.", group: "صفحات", path: "dev/" },
    { id: "page-editor", name: "محرر الأكواد", desc: "محرر Monaco بمعاينة وتشغيل بايثون.", group: "صفحات", path: "editor/" },
    { id: "page-export", name: "التصدير", desc: "تصدير الأصناف والفواتير PDF.", group: "صفحات", path: "export/" },
    { id: "page-files", name: "الملفات", desc: "الملفات والمستندات في مكان واحد.", group: "صفحات", path: "files/" },
    { id: "page-front", name: "الباب الواحد", desc: "مركز أوامر لكل البرامج.", group: "صفحات", path: "front/" },
    { id: "page-operations", name: "التشغيل", desc: "تشغيل وإدارة المنصة.", group: "صفحات", path: "operations/" },
    { id: "page-progress", name: "المتابعة", desc: "حالة العشرين حاجة وسجل التغيير.", group: "صفحات", path: "progress/" },
    { id: "page-project", name: "مشروع ZIP", desc: "ارفع زيب واختار نوعه واشتغل.", group: "صفحات", path: "project/" },
    { id: "page-rules", name: "قواعد التعلم", desc: "كل فشل بيتحوّل قاعدة مكتوبة.", group: "صفحات", path: "rules/" },
    { id: "page-stock", name: "المخزون والبيع", desc: "المخزون والبيع على صفحة لوحده.", group: "صفحات", path: "stock/" },
    { id: "page-storehouse", name: "المخزن", desc: "المشاريع المركونة ترجع للشغل بضغطة.", group: "صفحات", path: "storehouse/" },
    { id: "page-studio", name: "استوديو البناء", desc: "اوصف برنامجك وهو يتبني قدامك.", group: "صفحات", path: "studio/" },
    { id: "page-syscheck", name: "افحص نظامي", desc: "تقرير أمان لموقعك بدرجة من 100.", group: "صفحات", path: "syscheck/" },
    { id: "page-terminal", name: "الطرفية", desc: "محرك أوامر آمن في المتصفح.", group: "صفحات", path: "terminal/" },
    { id: "page-ui", name: "مكتبة المكوّنات", desc: "مكوّنات جاهزة لأي صفحة.", group: "صفحات", path: "ui/" },
    { id: "page-usage", name: "عدّاد التوكنز", desc: "كل نداء مزوّد وعدد التوكنز.", group: "صفحات", path: "usage/" },
    { id: "devtools", name: "أدوات المطوّر", desc: "٩ أدوات برمجية على جهازك: JSON وRegex وهاش وBase64 وJWT وUUID ووقت وSQL وCron.", group: "برمجة", path: "devtools/" },
    { id: "bots", name: "أدوات البوت", desc: "بوت ويب لموقعك، بوت تيليجرام وديسكورد، ومولّد كود بوت جاهز.", group: "أتمتة", path: "bots/" },
    { id: "page-versions", name: "النسخ", desc: "كل نسخة من المنصة.", group: "صفحات", path: "versions/" }
  ];
})(typeof window !== "undefined" ? window : this);
