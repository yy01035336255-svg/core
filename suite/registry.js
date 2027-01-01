/* سجل البرامج العشرة — مصدر واحد للأسماء والألوان والخطط ومسارات الـAPI.
   كل صفحة في المنصة بتقرا من هنا، فمفيش اسم أو لون مكتوب مرتين. */
window.SUITE = [
  { slug: "businessos", name: "BusinessOS", ar: "نظام تشغيل الأعمال",
    tagline: "مبيعات ومشتريات ومخزون وعملاء ومصروفات وتقارير أرباح في مكان واحد.",
    accent: "#0E7490",
    plan: { name: "خطة الأعمال", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["مستخدم واحد", "فواتير ومخزون بلا حد", "تقارير أرباح", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/businessos", actions: ["invoice", "stock", "report"] } },

  { slug: "buildflow", name: "BuildFlow", ar: "مشاريع المقاولات",
    tagline: "مراحل وخامات وعمالة ومستخلصات وميزانية وهامش لكل مشروع.",
    accent: "#B45309",
    plan: { name: "خطة المقاول", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["مشاريع بلا حد", "مراحل ومستخلصات", "هامش لكل مشروع", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/buildflow", actions: ["project", "claim", "margin"] } },

  { slug: "clientsphere", name: "ClientSphere", ar: "العملاء والفواتير",
    tagline: "عملاء ومشاريع وفواتير ومستحقات، مع أعمار الديون والتحصيل.",
    accent: "#1D4ED8",
    plan: { name: "خطة المستقل", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["عملاء ومشاريع بلا حد", "فواتير ومستحقات", "أعمار ديون", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/clientsphere", actions: ["client", "invoice", "aging"] } },

  { slug: "stockpilot", name: "StockPilot", ar: "المخازن",
    tagline: "مخازن متعددة وحركة أصناف وتنبيهات إعادة طلب وتقييم مخزون.",
    accent: "#4D7C0F",
    plan: { name: "خطة المخزن", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["مخازن متعددة", "تنبيهات إعادة طلب", "تقييم المخزون", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/stockpilot", actions: ["move", "reorder", "valuation"] } },

  { slug: "propertyflow", name: "PropertyFlow", ar: "العقارات والإيجارات",
    tagline: "وحدات وعقود إيجار وتحصيل شهري ومتأخرات وصيانة.",
    accent: "#9A3412",
    plan: { name: "خطة العقارات", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["وحدات وعقود بلا حد", "تحصيل شهري", "متأخرات وصيانة", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/propertyflow", actions: ["unit", "payment", "arrears"] } },

  { slug: "fintrack", name: "FinTrack Pro", ar: "الفواتير والتدفق النقدي",
    tagline: "فواتير ومستحقات وأعمار ديون وتدفق نقدي متوقع 8 أسابيع قدام.",
    accent: "#1E293B",
    plan: { name: "خطة الخزنة", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["خزنة وبنك ومحفظة", "فواتير ومستحقات", "توقع 8 أسابيع", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/fintrack", actions: ["invoice", "forecast", "balance"] } },

  { slug: "peopledesk", name: "PeopleDesk", ar: "الموظفين والرواتب",
    tagline: "موظفين وحضور شهري وإجازات ورواتب محسوبة من الحضور الفعلي.",
    accent: "#6D28D9",
    plan: { name: "خطة الموارد البشرية", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["موظفين بلا حد", "حضور وإجازات", "رواتب من الحضور", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/peopledesk", actions: ["attendance", "payroll", "leave"] } },

  { slug: "commercepilot", name: "CommercePilot", ar: "المتجر الإلكتروني",
    tagline: "طلبات ومنتجات وربحية كل منتج بالجنيه والهامش.",
    accent: "#9F1239",
    plan: { name: "خطة المتجر", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["طلبات ومنتجات بلا حد", "ربحية كل منتج", "هامش ومرتجعات", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/commercepilot", actions: ["order", "product", "profit"] } },

  { slug: "secureops", name: "SecureOps", ar: "الأمن والمخاطر",
    tagline: "أصول وثغرات ومخاطر وخطة معالجة وتقرير أمني.",
    accent: "#0F766E",
    plan: { name: "خطة الأمن", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["سجل أصول وثغرات", "تقييم مخاطر", "خطة معالجة", "تقرير أمني"] },
    api: { path: "/v1/suite/secureops", actions: ["asset", "risk", "report"] } },

  { slug: "docuvault", name: "DocuVault", ar: "المستندات والعقود",
    tagline: "عقود ومستندات بتواريخ انتهاء وتنبيهات تجديد وبحث وتصنيفات.",
    accent: "#475569",
    plan: { name: "خطة المستندات", price: null, period: "", trial: "", note: "التسعير قريبًا",
      includes: ["مستندات وعقود بلا حد", "تنبيهات تجديد", "بحث وتصنيفات", "نسخة احتياطية على جهازك"] },
    api: { path: "/v1/suite/docuvault", actions: ["doc", "expiring", "search"] } }
];
