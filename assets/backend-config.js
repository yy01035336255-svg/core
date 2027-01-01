/* ============================================================
   إعداد الواجهة الخلفية — ملف واحد بس
   ------------------------------------------------------------
   كل حاجة بتتكلم مع السيرفر بتقرأ من هنا. مفيش أي عنوان أو مفتاح
   مكتوب جوّه أي ملف تاني، عشان تغيير المشروع يبقى من مكان واحد.

   backend : "firebase" = Firebase هو الأساس
   fallback: null = مفيش رجوع لأي قاعدة تانية — Firebase بس
   ============================================================ */
(function () {
  var cfg = {
    backend: "firebase",
    /* OAuth Web client بتاع مشروع youssef-core — مستخدم في الدخول بجوجل (GIS) */
    googleClientId: "425439719957-g57hnv9alq8j1brtpcfputm2imdauih1",
    /* مفيش رجوع لسوبابيز: قاعدة واحدة بس — Firebase */
    fallback: null,
    firebase: {
      apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
      authDomain: "youssef-core.firebaseapp.com",
      projectId: "youssef-core",
      storageBucket: "youssef-core.firebasestorage.app",
      messagingSenderId: "534401738647",
      appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
    },
    supabase: {
      url: "https://jbmhwoxrvcokvsaerlla.supabase.co",
      key: "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa"
    },
    /* مستند الإعدادات في Firebase — التطبيق ده لمالك واحد، فالمستند ثابت */
    settingsDoc: "owner",
    /* المستند اللي اتولد وقت النقل من Supabase (بذرة أول قراءة) */
    legacySettingsPrefix: "user_id_"
  };
  window.YC_CONFIG = cfg;
  window.YC = window.YC || {};
  window.YC.config = cfg;
})();
