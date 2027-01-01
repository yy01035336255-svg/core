/* ============================================================
   المزوّدين — كتالوج جاهز للتشغيل
   ------------------------------------------------------------
   تلات أقسام مفصولة:
     • أمريكي   — 10 مزوّدين
     • صيني     — 10 مزوّدين
     • محتوى مدفوع — صور وفيديو وصوت
   كل مزوّد: نماذجه بأسعارها، الحد المجاني، مكان المفتاح،
   وخانة مفتاح + زرار «تشغيل» بينفّذ نداء حقيقي ويرجّع الرد.

   الأرقام والحدود اتقرت من صفحة كل مزوّد نفسه يوم 31/12/2026،
   ولينك الصفحة جنب كل كارت. الأرقام بتتغير — راجع اللينك قبل الشراء.
   المفاتيح بتتحفظ على جهاز المستخدم بس، ومش بتتبعت لأي مكان غير
   المزوّد نفسه.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY_PREFIX = "core.prov.key.";
  var CACHE = {};      /* id -> المفتاح في الذاكرة (بعد فك التشفير لو كان مشفّر) */
  var RUN_TIMEOUT = 25000;
  var RUN_TIMEOUT_UNTESTED = 12000;

  /* ---------- الأقسام ---------- */

  var SECTIONS = [
    {
      key: "us",
      title: "أمريكي",
      sub: "10 مزوّدين — السعر لكل مليون توكن: دخل → خرج"
    },
    {
      key: "cn",
      title: "صيني",
      sub: "10 مزوّدين — بالعملة اللي بيعلنها المزوّد (دولار أو يوان): دخل → خرج"
    },
    {
      key: "paid",
      title: "محتوى مدفوع",
      sub: "صور وفيديو وصوت — بالثانية أو بالصورة، مفيش طبقة مجانية دائمة"
    }
  ];

  /* ---------- الكتالوج ---------- */

  var LIST = [

    /* ===================== أمريكي ===================== */
    {
      id: "openai", name: "OpenAI", ar: "أوبن إيه آي", sec: "us",
      kind: "openai", base: "https://api.openai.com/v1", run: "gpt-6.2-sol",
      keys: "https://platform.openai.com/api-keys",
      docs: "https://platform.openai.com/docs/pricing",
      free: "مفيش طبقة مجانية للـAPI — دفع بالاستخدام من أول توكن",
      models: [
        { id: "gpt-6.3-astra", note: "الأقوى", inp: "$8", out: "$40" },
        { id: "gpt-6.2-sol", inp: "$2", out: "$10" },
        { id: "gpt-6.1-terra", inp: "$1", out: "$5" },
        { id: "gpt-6-luna", note: "الأرخص", inp: "$0.10", out: "$0.50" },
        { id: "gpt-image-2.6-flare", note: "صور", inp: "$8", out: "$30" }
      ]
    },
    {
      id: "anthropic", name: "Anthropic", ar: "أنثروبيك (كلود)", sec: "us",
      kind: "anthropic", base: "https://api.anthropic.com/v1", run: "claude-sonnet-5-6",
      keys: "https://console.anthropic.com/settings/keys",
      docs: "https://www.anthropic.com/pricing",
      free: "مفيش طبقة مجانية للـAPI — كريدتس بتيجي مع خطط Pro وMax بس",
      models: [
        { id: "claude-fable-5-2", note: "الأقوى", inp: "$8", out: "$40" },
        { id: "claude-opus-5-6", inp: "$4", out: "$20" },
        { id: "claude-sonnet-5-6", inp: "$2", out: "$10" },
        { id: "claude-haiku-5-5", note: "الأسرع", inp: "$0.10", out: "$0.50" }
      ]
    },
    {
      id: "google", name: "Google Gemini", ar: "جوجل جيميناي", sec: "us",
      kind: "gemini", base: "https://generativelanguage.googleapis.com/v1beta", run: "gemini-flash-lite-latest", runTested: true,
      keys: "https://aistudio.google.com/apikey",
      docs: "https://ai.google.dev/gemini-api/docs/pricing",
      free: "فيه طبقة مجانية بحدود معدل لكل موديل — الأرقام على صفحة الحدود",
      models: [
        { id: "gemini-flash-lite-latest", note: "مجرّب على البروكسي", inp: "حسب الاستخدام", out: "—", tested: true },
        { id: "gemini-3.8-flash", note: "الأحدث — بيعلّق على مفتاحنا", inp: "$0.75*", out: "$3.75*" },
        { id: "gemini-3.1-pro-preview", note: "≤200K توكن", inp: "$2", out: "$12" },
        { id: "gemini-3.1-pro-preview", note: ">200K توكن", inp: "$4", out: "$18" },
        { id: "gemini-3-flash-preview", inp: "$0.50", out: "$3" },
        { id: "gemini-nano-banana-3", note: "صور", inp: "$1.50", out: "—" }
      ],
      note: "* سعر 3.8 Flash لحد 31/12/2026، وبعدها $1.50 / $7.50"
    },
    {
      id: "xai", name: "xAI (Grok)", ar: "إكس إيه آي (جروك)", sec: "us",
      kind: "openai", base: "https://api.x.ai/v1", run: "grok-4.7",
      keys: "https://console.x.ai",
      docs: "https://docs.x.ai/docs/models",
      free: "مفيش طبقة مجانية معلنة",
      models: [
        { id: "grok-4.7", note: "500K سياق", inp: "$2", out: "$6" },
        { id: "grok-image-2.0", note: "صورة", inp: "من $0.02/صورة", out: "—" },
        { id: "grok-video-1.5", note: "فيديو", inp: "من $0.02/ثانية", out: "—" },
        { id: "grok-voice", note: "صوت", inp: "$0.08/دقيقة", out: "—" }
      ]
    },
    {
      id: "groq", name: "Groq", ar: "جروك (سرعة)", sec: "us",
      kind: "openai", base: "https://api.groq.com/openai/v1", run: "openai/gpt-oss-120b",
      keys: "https://console.groq.com/keys",
      docs: "https://console.groq.com/docs/models",
      free: "فيه طبقة مجانية بحدود معدل لكل موديل",
      models: [
        { id: "openai/gpt-oss-120b", note: "131K سياق", inp: "$0.33", out: "$0.71" }
      ]
    },
    {
      id: "together", name: "Together AI", ar: "تو جيذر", sec: "us",
      kind: "openai", base: "https://api.together.xyz/v1", run: "", proxy: "deepseek-ai/DeepSeek-V4.1-Flash",
      keys: "https://api.together.ai/settings/api-keys",
      docs: "https://www.together.ai/pricing",
      keyHow: "أرخص طريقة: حساب مجاني بإيميل أو جوجل، والمفتاح من صفحة API Keys. فيه موديلات مجانية مدرجة.",
      free: "موديلات مجانية مدرجة على المنصة — مفيش حصة يومية معلنة",
      models: [
        { id: "Kimi K3.1 Pro", inp: "$2", out: "$10" },
        { id: "GLM-5.3", inp: "$1.26", out: "$3.96" },
        { id: "DeepSeek V4.1 Flash", inp: "$0.24", out: "$0.96" },
        { id: "MiniMax M3.1 Flash", inp: "$0.15", out: "$0.60" }
      ]
    },
    {
      id: "fireworks", name: "Fireworks", ar: "فايرووركس", sec: "us",
      kind: "openai", base: "https://api.fireworks.ai/inference/v1", run: "", proxy: "accounts/fireworks/models/deepseek-v4p1-flash",
      keys: "https://fireworks.ai/settings/api-keys",
      docs: "https://fireworks.ai/pricing",
      keyHow: "حساب مجاني، والمفتاح من Settings → API Keys. الاستخدام من $0.05 لكل مليون توكن دخل.",
      free: "رخيص من $0.05 لكل مليون توكن دخل — مفيش حصة مجانية دائمة",
      models: [
        { id: "Kimi K3", inp: "$3", out: "$15" },
        { id: "Qwen3.8 Max", inp: "$2", out: "$6" },
        { id: "GLM 5.3", inp: "$1.40", out: "$4.40" },
        { id: "DeepSeek V4.1 Flash", inp: "$0.15", out: "$0.60" }
      ]
    },
    {
      id: "cohere", name: "Cohere", ar: "كوهير", sec: "us",
      kind: "cohere", base: "https://api.cohere.com/v2", run: "command-r-plus-04-2024",
      keys: "https://dashboard.cohere.com/api-keys",
      docs: "https://cohere.com/pricing",
      free: "مفتاح Trial مجاني بحدود شهرية",
      models: [
        { id: "command-r-plus-04-2024", inp: "$3", out: "$15" },
        { id: "command", inp: "$1", out: "$2" },
        { id: "command-light", inp: "$0.30", out: "$0.60" }
      ]
    },
    {
      id: "perplexity", name: "Perplexity", ar: "بيربليكسيتي (بحث)", sec: "us",
      kind: "openai", base: "https://api.perplexity.ai", run: "sonar",
      keys: "https://www.perplexity.ai/settings/api",
      docs: "https://docs.perplexity.ai/getting-started/pricing",
      free: "مفيش حصة مجانية معلنة",
      models: [
        { id: "sonar", note: "بحث + إجابة", inp: "لكل طلب", out: "$5 / 1000 طلب" },
        { id: "search-api", note: "بحث بس", inp: "$5 / 1000", out: "$1 fast" }
      ]
    },
    {
      id: "cloudflare", name: "Cloudflare Workers AI", ar: "كلاودفلير", sec: "us",
      kind: "cf", base: "https://api.cloudflare.com/client/v4", run: "", proxy: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      keys: "https://dash.cloudflare.com/profile/api-tokens",
      docs: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
      keyHow: "حساب كلاودفلير مجاني، وبعدها API Token من بروفايلك بصلاحية Workers AI. أول 10,000 Neuron في اليوم مجانًا.",
      free: "10,000 Neuron في اليوم مجانًا",
      models: [
        { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", note: "بعد الحد", inp: "$0.011 / 1000 Neuron", out: "—" }
      ]
    },

    /* ===================== صيني ===================== */
    {
      id: "deepseek", name: "DeepSeek", ar: "ديب سيك", sec: "cn",
      kind: "openai", base: "https://api.deepseek.com", run: "deepseek-flash",
      keys: "https://platform.deepseek.com/api_keys",
      docs: "https://api-docs.deepseek.com/quick_start/pricing",
      free: "مفيش طبقة مجانية — سعرين: وقت الذروة وضعف السعر بره الذروة",
      models: [
        { id: "deepseek-flash", note: "1M سياق · هدوء", inp: "$0.15", out: "$0.60" },
        { id: "deepseek-flash", note: "1M سياق · ذروة", inp: "$0.30", out: "$1.20" },
        { id: "deepseek-v4-pro", note: "1M سياق · هدوء", inp: "$0.66", out: "$1.98" },
        { id: "deepseek-v4-pro", note: "1M سياق · ذروة", inp: "$1.32", out: "$3.96" }
      ],
      note: "الذروة 01:00–04:00 و06:00–10:00 UTC أيام الأسبوع"
    },
    {
      id: "zai", name: "Z.ai (GLM)", ar: "زد إيه آي (GLM)", sec: "cn",
      kind: "openai", base: "https://api.z.ai/api/paas/v4", run: "glm-4.7-flash",
      keys: "https://z.ai/manage-apikey/apikey-list",
      docs: "https://docs.z.ai/guides/overview/pricing",
      free: "GLM-4.7-Flash وGLM-4.5-Flash مجانيين بالكامل",
      models: [
        { id: "glm-5.4", note: "الأحدث", inp: "$1.40", out: "$4.40" },
        { id: "glm-5.3-flash", inp: "$0.15", out: "$0.50" },
        { id: "glm-4.7-flash", note: "مجاني", inp: "$0", out: "$0" },
        { id: "glm-4.6v", note: "صور", inp: "$0.30", out: "$0.90" },
        { id: "glm-image", note: "صورة", inp: "$0.015/صورة", out: "—" },
        { id: "cogvideox-3", note: "فيديو", inp: "$0.20/فيديو", out: "—" }
      ]
    },
    {
      id: "moonshot", name: "Moonshot Kimi", ar: "مونشوت كيمي", sec: "cn",
      kind: "openai", base: "https://api.moonshot.ai/v1", run: "kimi-k3",
      keys: "https://platform.moonshot.ai/console/api-keys",
      docs: "https://platform.kimi.ai/docs/pricing/chat",
      free: "مفيش — K3 بيتفتح بعد شحن $1",
      models: [
        { id: "kimi-k3", note: "1,048,576 سياق", inp: "$3", out: "$15" },
        { id: "kimi-k3.1-pro", note: "1M سياق", inp: "$2", out: "$10" },
        { id: "kimi-k3.2-flash", note: "الأسرع", inp: "من صفحة المزوّد", out: "من صفحة المزوّد" }
      ]
    },
    {
      id: "alibaba", name: "Alibaba Model Studio", ar: "علي بابا (قوين)", sec: "cn",
      kind: "openai", base: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", run: "qwen4-max",
      keys: "https://bailian.console.aliyun.com",
      docs: "https://www.alibabacloud.com/help/en/model-studio/model-pricing",
      free: "مفيش حصة مجانية — مكتوب No free quota على الصفحة",
      models: [
        { id: "qwen4-max", note: "الأقوى", inp: "$1.50", out: "$4.50" },
        { id: "qwen3.7-plus", inp: "$0.40", out: "$1.60" },
        { id: "qwen3.8-flash", note: "الأرخص", inp: "من صفحة المزوّد", out: "من صفحة المزوّد" }
      ]
    },
    {
      id: "doubao", name: "ByteDance Doubao", ar: "بايت دانس (دوباو)", sec: "cn",
      kind: "openai", base: "https://ark.cn-beijing.volces.com/api/v3", run: "", proxy: "doubao-seed-evolving",
      keys: "https://console.volcengine.com/ark",
      docs: "https://www.volcengine.com/pricing",
      keyHow: "حساب Volcengine (Ark) — التسجيل محتاج تحقق هوية صيني غالبًا. أول 500 ألف توكن مجانية لكل موديل.",
      free: "500 ألف توكن مجانية لكل موديل عند التسجيل",
      models: [
        { id: "Doubao-Seed-Evolving", note: "الأقوى", inp: "¥6", out: "¥30" },
        { id: "Doubao-Seed-2.2-turbo", note: "أسرع", inp: "¥0.8", out: "¥2" },
        { id: "Doubao-Seedream-5", note: "صور", inp: "من صفحة المزوّد", out: "—" },
        { id: "Doubao-Seedance-2.5", note: "فيديو", inp: "من صفحة المزوّد", out: "—" }
      ]
    },
    {
      id: "hunyuan", name: "Tencent Hunyuan", ar: "تينسنت هونيوان", sec: "cn",
      kind: "openai", base: "https://api.hunyuan.cloud.tencent.com/v1", run: "", proxy: "hunyuan-turbos-latest",
      keys: "https://console.cloud.tencent.com/hunyuan",
      docs: "https://cloud.tencent.com/document/product/1823/130055",
      keyHow: "حساب Tencent Cloud، وبعدها SecretId و SecretKey من CAM. الدفع باليوان وبيحتاج حساب صيني غالبًا.",
      free: "مفيش حصة مجانية — خصم 50% على Hy4 لحد 31/12/2026",
      models: [
        { id: "Hy4", note: "1.05M سياق", inp: "¥6 (~$0.83)", out: "¥18 (~$2.50)" },
        { id: "Hy4.1 flash", note: "الأرخص", inp: "¥0.5 (~$0.07)", out: "¥2 (~$0.28)" }
      ],
      note: "محتاج مفتاح SecretId/SecretKey — التشغيل بيتم من السيرفر"
    },
    {
      id: "baidu", name: "Baidu Qianfan (ERNIE)", ar: "بايدو (إرني)", sec: "cn",
      kind: "baidu", base: "", run: "", proxy: "ernie-4.5-8k-preview",
      keys: "https://console.bce.baidu.com/qianfan",
      docs: "https://cloud.baidu.com/doc/qianfan/s/wmh4sv6ya",
      keyHow: "حساب Baidu Cloud، وبعدها API Key و Secret Key من كونسول Qianfan — الاتنين بيتحوّلوا لتوكن قبل أي نداء.",
      free: "مفيش حصة مجانية معلنة",
      models: [
        { id: "ERNIE-5.5-Flash", note: "8:00–22:00", inp: "¥1 (~$0.14)", out: "¥4 (~$0.56)" },
        { id: "ERNIE-5.5-Flash", note: "كاش", inp: "¥0.1", out: "—" }
      ],
      note: "المفتاح بيتبدّل بتوكن (API Key + Secret) — التشغيل محتاج سيرفر"
    },
    {
      id: "minimax", name: "MiniMax", ar: "ميني ماكس", sec: "cn",
      kind: "openai", base: "https://api.minimax.io/v1", run: "MiniMax-M4",
      keys: "https://platform.minimaxi.com/user-center/basic-information/interface-key",
      docs: "https://platform.minimax.io/docs/pricing/overview",
      free: "مفيش حصة مجانية معلنة",
      models: [
        { id: "MiniMax-M4", note: "1M سياق", inp: "$0.80", out: "$3.10" },
        { id: "MiniMax-M3.1-Flash", inp: "$0.15", out: "$0.60" },
        { id: "MiniMax-H3", note: "فيديو 768P–2K", inp: "من صفحة المزوّد", out: "—" },
        { id: "Speech-2.8-HD", note: "صوت 40 لغة", inp: "من صفحة المزوّد", out: "—" }
      ]
    },
    {
      id: "siliconflow", name: "SiliconFlow", ar: "سيليكون فلو", sec: "cn",
      kind: "openai", base: "https://api.siliconflow.cn/v1", run: "deepseek-ai/DeepSeek-V4.1-Flash",
      keys: "https://cloud.siliconflow.cn/account/ak",
      docs: "https://www.siliconflow.cn/pricing",
      free: "موديلات مجانية مدرجة في صفحة الأسعار",
      models: [
        { id: "deepseek-ai/DeepSeek-V4.1-Flash", note: "¥2/¥8 · هدوء ¥1/¥4", inp: "¥2", out: "¥8" },
        { id: "deepseek-ai/DeepSeek-V4-Pro", inp: "¥12", out: "¥24" },
        { id: "Qwen3.8", inp: "من صفحة المزوّد", out: "من صفحة المزوّد" },
        { id: "GLM-5.3", inp: "من صفحة المزوّد", out: "من صفحة المزوّد" }
      ]
    },
    {
      id: "stepfun", name: "StepFun", ar: "ستيب فان", sec: "cn",
      kind: "openai", base: "https://api.stepfun.com/v1", run: "step-5",
      keys: "https://platform.stepfun.com/interface-key",
      docs: "https://platform.stepfun.com/docs/zh/guides/pricing/details",
      free: "مفيش حصة مجانية معلنة",
      models: [
        { id: "step-5", note: "الأقوى", inp: "¥7 (~$0.98)", out: "¥20 (~$2.80)" },
        { id: "step-3.7-flash", note: "الأرخص", inp: "¥1.35 (~$0.19)", out: "من صفحة المزوّد" }
      ]
    },

    /* ===================== محتوى مدفوع ===================== */
    {
      id: "bfl", name: "Black Forest Labs (FLUX)", ar: "فلكس", sec: "paid",
      kind: "media", base: "", run: "", proxy: "flux-pro-1.1",
      keys: "https://dashboard.bfl.ai",
      docs: "https://bfl.ai/pricing",
      keyHow: "حساب على dashboard.bfl.ai ورصيد مسبق الدفع. مفيش طبقة مجانية، وفيه خصم 25% لحد 6/1/2027.",
      free: "مفيش — بالثانية، وفيه خصم 25% لحد 6/1/2027",
      models: [
        { id: "flux-3.1-video", note: "HD", inp: "$0.09/ثانية", out: "—" },
        { id: "flux-3.1-video", note: "FHD", inp: "$0.165/ثانية", out: "—" },
        { id: "flux-3.1-video", note: "QHD", inp: "$0.21/ثانية", out: "—" },
        { id: "flux-3.1-video", note: "UHD", inp: "$0.3075/ثانية", out: "—" }
      ]
    },
    {
      id: "runway", name: "Runway", ar: "رانوي", sec: "paid",
      kind: "media", base: "", run: "", proxy: "gen4_image",
      keys: "https://dev.runwayml.com",
      docs: "https://docs.dev.runwayml.com/guides/pricing/",
      keyHow: "حساب مطوّر على dev.runwayml.com وكريدتس بـ$0.01 للكريدت. مفيش طبقة مجانية للـAPI.",
      free: "مفيش — 1 كريدت = $0.01",
      models: [
        { id: "images", note: "720p / 1K", inp: "$0.007/صورة", out: "—" },
        { id: "images", note: "4K", inp: "$0.012/صورة", out: "—" },
        { id: "video-5s-720p", note: "فيديو", inp: "من $0.36", out: "—" },
        { id: "video-5s-4k", note: "Seedance 2.5", inp: "$5.50", out: "—" }
      ]
    },
    {
      id: "luma", name: "Luma AI", ar: "لوما", sec: "paid",
      kind: "media", base: "", run: "", proxy: "photon-1",
      keys: "https://lumalabs.ai/dashboard/api-keys",
      docs: "https://lumalabs.ai/api/pricing",
      keyHow: "حساب على Luma وطلب مفتاح من الداشبورد. مفيش طبقة مجانية، من $0.04 للتوليد.",
      free: "مفيش — من $0.04 للتوليد",
      models: [
        { id: "ray-video", note: "توليد", inp: "$0.04–$0.33", out: "—" }
      ]
    },
    {
      id: "stability", name: "Stability AI", ar: "ستابيليتي", sec: "paid",
      kind: "media", base: "", run: "", proxy: "core",
      keys: "https://platform.stability.ai/account/keys",
      docs: "https://platform.stability.ai/pricing",
      keyHow: "حساب على platform.stability.ai — 25 كريدت مجانًا عند التسجيل، وبعدها 1 كريدت = $0.01.",
      free: "25 كريدت مجانًا عند التسجيل (1 كريدت = $0.01)",
      models: [
        { id: "stable-audio-3.0", note: "صوت لحد 6 دقايق", inp: "8 كريدت ($0.08)", out: "—" },
        { id: "stable-audio-2.5", note: "صوت لحد 3 دقايق", inp: "8 كريدت ($0.08)", out: "—" }
      ]
    },
    {
      id: "ideogram", name: "Ideogram", ar: "أيديوجرام", sec: "paid",
      kind: "media", base: "", run: "", proxy: "V_2",
      keys: "https://ideogram.ai/manage-api",
      docs: "https://www.ideogram.ai/api-pricing",
      keyHow: "حساب Ideogram وكريدتس من $10 (الكريدت بـ1 سنت). أرخص صورة $0.008.",
      free: "مفيش — كريدت بـ1 سنت، وأرخص صورة من $0.008",
      models: [
        { id: "ideogram-4.6", note: "Very Low 1K", inp: "$0.008/صورة", out: "—" }
      ]
    },
    {
      id: "elevenlabs", name: "ElevenLabs", ar: "إيليفن لابز (صوت)", sec: "paid",
      kind: "media", base: "", run: "", proxy: "21m00Tcm4TlvDq8ikWAM",
      keys: "https://elevenlabs.io/app/settings/api-keys",
      docs: "https://elevenlabs.io/pricing",
      keyHow: "خطة مجانية بـ10,000 كريدت في الشهر، والمفتاح من الإعدادات. المدفوع من $5 لـ30 ألف كريدت.",
      free: "10,000 كريدت شهريًا على الخطة المجانية",
      models: [
        { id: "starter", note: "اشتراك", inp: "$5/شهر · 30k كريدت", out: "—" },
        { id: "creator", note: "اشتراك", inp: "$22/شهر · 121k كريدت", out: "—" },
        { id: "pro", note: "اشتراك", inp: "$99/شهر · 600k كريدت", out: "—" }
      ]
    }
  ];

  /* ---------- ستايل ---------- */

  var CSS = [
    "#prov-grid{display:block !important;max-width:100%}",
    ".pv-sec{margin:18px 0 8px}",
    ".pv-sec h3{margin:0;font-size:17px;display:flex;align-items:center;gap:8px}",
    ".pv-sec p{margin:2px 0 0;color:var(--muted,#7b7669);font-size:12px}",
    ".pv-flag{display:inline-block;font-size:11px;border:1px solid var(--line,#e6e2d8);border-radius:999px;padding:1px 8px}",
    ".pv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px;margin-top:10px}",
    ".pv-card{background:#fff;border:1px solid var(--line,#e6e2d8);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}",
    ".pv-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".pv-head strong{font-size:15px}",
    ".pv-ar{font-size:11px;color:var(--muted,#7b7669)}",
    ".pv-state{margin-inline-start:auto;font-size:11px;border-radius:999px;padding:2px 8px;border:1px solid var(--line,#e6e2d8)}",
    ".pv-state.off{background:#f4f2ec;color:#6b6659}",
    ".pv-state.saved{background:#fff7e0;color:#8a6d00}",
    ".pv-state.ok{background:#e8f7ee;color:#0a7a3d}",
    ".pv-state.bad{background:#fdecec;color:#b02a2a}",
    ".pv-free{font-size:12px;color:#4b463c;background:#faf8f2;border-radius:8px;padding:6px 8px}",
    ".pv-models{display:flex;flex-direction:column;gap:4px}",
    ".pv-mrow{display:grid;grid-template-columns:1fr auto;gap:6px;font-size:12px;align-items:center}",
    ".pv-mrow code{font-size:11.5px;background:#f6f4ee;border-radius:6px;padding:2px 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".pv-note-i{font-size:10.5px;color:var(--muted,#7b7669);display:block}",
    ".pv-price{font-variant-numeric:tabular-nums;font-size:11.5px;color:var(--ink, #1c1c1c);white-space:nowrap;direction:ltr;unicode-bidi:isolate}",
    ".pv-row{display:flex;gap:6px}",
    ".pv-row input{flex:1;min-width:0}",
    ".pv-links{display:flex;gap:10px;font-size:11.5px}",
    ".pv-links a{color:#1d4ed8;text-decoration:none}",
    ".pv-msg{font-size:11.5px;line-height:1.5;word-break:break-word}",
    ".pv-msg.ok{color:#0a7a3d}",
    ".pv-msg.bad{color:#b02a2a}",
    ".pv-btn{cursor:pointer}",
    ".pv-btn[disabled]{opacity:.55;cursor:default}",
    ".pv-badge{font-size:10px;border-radius:6px;padding:0 5px;margin-inline-start:5px;white-space:nowrap}",
    ".pv-badge.ok{background:#e8f7ee;color:#0a7a3d}",
    ".pv-badge.no{background:#f4f2ec;color:#8a8578}"
  ].join("");

  function injectCss() {
    if (document.getElementById("pv-css")) return;
    var st = document.createElement("style");
    st.id = "pv-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ---------- المفاتيح ---------- */

  function rawOf(id) {
    try { return String(store.get(KEY_PREFIX + id, "") || ""); } catch (e) { return ""; }
  }

  function keyOf(id) {
    if (CACHE[id]) return CACHE[id];
    var raw = rawOf(id);
    if (!raw) return "";
    if (raw.charAt(0) === "{") {
      try {
        var pack = JSON.parse(raw);
        if (pack && typeof pack.plain === "string") return pack.plain;
        return "";
      } catch (e) { return ""; }
    }
    return raw; /* الصيغة القديمة: مفتاح نص صريح */
  }

  async function saveKey(id, value) {
    var val = String(value || "").trim();
    if (!val) {
      try { store.remove(KEY_PREFIX + id); } catch (e) {}
      delete CACHE[id];
      return "empty";
    }
    var V = window.CoreVault;
    if (!V || !V.encryptJSON) return "novault";
    if (!V.isUnlocked || !V.isUnlocked()) return "locked";
    try {
      var pack = await V.encryptJSON({ k: val });
      if (pack && pack.enc) {
        store.set(KEY_PREFIX + id, JSON.stringify({ v: 1, enc: pack.enc }));
        CACHE[id] = val;
        return "enc";
      }
    } catch (e) {}
    /* مفيش نص صريح خالص: لو التشفير فشل، المفتاح مبيتحفظش */
    return "failed";
  }

  /* لو فيه مفاتيح مشفّرة والخزنة مفتوحة، نفكّها للذاكرة */
  async function hydrate() {
    var V = window.CoreVault;
    if (!V || !V.isUnlocked || !V.isUnlocked() || !V.decryptJSON) return;
    for (var i = 0; i < LIST.length; i += 1) {
      var p = LIST[i];
      if (CACHE[p.id]) continue;
      var raw = rawOf(p.id);
      if (raw.charAt(0) !== "{") continue;
      try {
        var pack = JSON.parse(raw);
        if (!pack || !pack.enc) continue;
        var obj = await V.decryptJSON({ enc: pack.enc });
        if (obj && obj.k) CACHE[p.id] = String(obj.k);
      } catch (e) {}
    }
  }

  /* ---------- النداء الحقيقي ---------- */

  function short(text, n) {
    var s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  }

  function errText(status, body) {
    var msg = "";
    try {
      var j = typeof body === "string" ? JSON.parse(body) : body;
      msg = (j && (j.error && (j.error.message || j.error.code) || j.message)) || "";
    } catch (e) {}
    return short(msg || ("HTTP " + status), 140);
  }

  async function callProvider(p, modelId, key) {
    var ctl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, RUN_TIMEOUT) : 0;
    var sig = ctl ? ctl.signal : undefined;
    var prompt = "اكتب كلمة: تمام";
    try {
      if (p.kind === "gemini") {
        var gu = p.base + "/models/" + encodeURIComponent(modelId) + ":generateContent?key=" + encodeURIComponent(key);
        var gr = await fetch(gu, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 32 } }),
          signal: sig
        });
        var gt = await gr.text();
        if (!gr.ok) return { ok: false, msg: errText(gr.status, gt) };
        var gj = JSON.parse(gt);
        var parts = gj && gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts;
        var out = parts ? parts.map(function (x) { return x.text || ""; }).join(" ") : "";
        return { ok: true, msg: short(out || "رد فاضي", 120) };
      }
      if (p.kind === "anthropic") {
        var ar = await fetch(p.base + "/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({ model: modelId, max_tokens: 32, messages: [{ role: "user", content: prompt }] }),
          signal: sig
        });
        var at = await ar.text();
        if (!ar.ok) return { ok: false, msg: errText(ar.status, at) };
        var aj = JSON.parse(at);
        var aout = aj && aj.content ? aj.content.map(function (c) { return c.text || ""; }).join(" ") : "";
        return { ok: true, msg: short(aout || "رد فاضي", 120) };
      }
      if (p.kind === "cohere") {
        var cr = await fetch(p.base + "/chat", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer " + key },
          body: JSON.stringify({ model: modelId, messages: [{ role: "user", content: prompt }] }),
          signal: sig
        });
        var ct = await cr.text();
        if (!cr.ok) return { ok: false, msg: errText(cr.status, ct) };
        var cj = JSON.parse(ct);
        var cout = cj && cj.message && cj.message.content ? cj.message.content.map(function (c) { return c.text || ""; }).join(" ") : "";
        return { ok: true, msg: short(cout || "رد فاضي", 120) };
      }
      if (p.kind === "openai") {
        var or = await fetch(p.base + "/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer " + key },
          body: JSON.stringify({ model: modelId, max_tokens: 32, messages: [{ role: "user", content: prompt }] }),
          signal: sig
        });
        var ot = await or.text();
        if (!or.ok) return { ok: false, msg: errText(or.status, ot) };
        var oj = JSON.parse(ot);
        var oout = oj && oj.choices && oj.choices[0] && oj.choices[0].message ? oj.choices[0].message.content : "";
        return { ok: true, msg: short(oout || "رد فاضي", 120) };
      }
      return { ok: false, msg: "المزوّد ده محتاج سيرفر (توكن بمفتاح وسر، أو وسيط) — مش نداء مباشر من المتصفح." };
    } catch (e) {
      if (e && e.name === "AbortError") return { ok: false, msg: "خد أكتر من 25 ثانية ووقفناه — المزوّد مش بيرد." };
      var m = (e && e.message) || "شبكة";
      if (/Failed to fetch|NetworkError|load failed/i.test(m)) {
        return { ok: false, msg: "المتصفح منع النداء (CORS) — المزوّد مش بيسمح بالنداء من صفحة ويب. المفتاح بيتحفظ، والتشغيل بيتم من السيرفر." };
      }
      return { ok: false, msg: short("مش قادر يوصل: " + m, 140) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ---------- النداء من السيرفر (/api/proxy) ----------
     المفتاح في خزنة السيرفر، والمتصفح بيبعت اسم المزوّد والنموذج بس. */
  function sessionToken() {
    try {
      var s = JSON.parse(window.localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? String(s.token) : "";
    } catch (e) { return ""; }
  }

  async function callProxy(p, modelId) {
    var tok = sessionToken();
    if (!tok) return { ok: false, msg: "محتاج تكون مسجل دخول في اللوحة عشان النداء يروح للسيرفر." };
    var ctl = (typeof AbortController === "function") ? new AbortController() : null;
    var limit = p.runTested ? RUN_TIMEOUT : RUN_TIMEOUT_UNTESTED;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, limit) : 0;
    try {
      var r = await fetch("https://core.yy01035336255.workers.dev/api/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
        body: JSON.stringify({ provider: p.id, model: modelId, prompt: "اكتب كلمة: تمام", maxTokens: 32 }),
        signal: ctl ? ctl.signal : undefined
      });
      var txt = await r.text();
      var j = null;
      try { j = JSON.parse(txt); } catch (e) { j = null; }
      if (r.status === 409 && j && j.error === "no_token") {
        return { ok: false, wait: true, msg: "جاهز من السيرفر — مستني مفتاح " + p.name + " في خزنة التوكنات." };
      }
      if (!r.ok) return { ok: false, msg: (j && (j.message || j.error || j.hint)) || ("HTTP " + r.status) };
      if (j && j.url) return { ok: true, url: String(j.url), msg: "الناتج جاهز — افتحه من اللينك." };
      var t2 = String((j && j.text) || "");
      if (t2.indexOf("data:") === 0) return { ok: true, data: t2, msg: "الناتج جاهز (محتوى مضمّن)." };
      return { ok: true, msg: "رد السيرفر: " + t2.slice(0, 140) };
    } catch (e) {
      return { ok: false, msg: "مش قادر يوصل للسيرفر: " + ((e && e.message) || "شبكة") };
    } finally { if (timer) clearTimeout(timer); }
  }

  /* ---------- الرسم ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function statusOf(p) {
    var k = keyOf(p.id);
    if (!k) return { text: "مستني مفتاح", cls: "off" };
    var flag = "";
    try { flag = String(store.get(KEY_PREFIX + p.id + ".ok", "") || ""); } catch (e) {}
    if (flag === "1") return { text: "شغال", cls: "ok" };
    if (flag === "0") return { text: "المفتاح مرفوض", cls: "bad" };
    return { text: "مفتاح محفوظ", cls: "saved" };
  }

  function card(p, rerender) {
    var c = el("div", "pv-card");
    c.setAttribute("data-provider", p.id);

    var head = el("div", "pv-head");
    head.appendChild(el("strong", "", p.name));
    head.appendChild(el("span", "pv-ar", p.ar));
    var st = statusOf(p);
    var pill = el("span", "pv-state " + st.cls, st.text);
    head.appendChild(pill);
    c.appendChild(head);

    c.appendChild(el("div", "pv-free", "مجاني: " + p.free));
    if (p.keyHow) {
      var kh = el("div", "pv-free", "أرخص طريقة للمفتاح: " + p.keyHow);
      kh.style.background = "#f4f7ff";
      c.appendChild(kh);
    }

    var models = el("div", "pv-models");
    p.models.forEach(function (m) {
      var row = el("div", "pv-mrow");
      var left = el("div");
      var code = el("code", "", m.id);
      left.appendChild(code);
      left.appendChild(el("span", "pv-badge " + (m.tested ? "ok" : "no"), m.tested ? "مجرّب" : "مش مجرّب"));
      if (m.note) left.appendChild(el("span", "pv-note-i", m.note));
      row.appendChild(left);
      var price = m.out && m.out !== "—" ? (m.inp + " → " + m.out) : m.inp;
      var priceEl = el("span", "pv-price", price);
      priceEl.setAttribute("dir", "ltr");
      row.appendChild(priceEl);
      models.appendChild(row);
    });
    c.appendChild(models);

    if (p.note) c.appendChild(el("div", "pv-msg", p.note));

    var row = el("div", "pv-row");
    var input = document.createElement("input");
    input.type = "password";
    input.autocomplete = "off";
    input.placeholder = "حط المفتاح هنا";
    input.value = keyOf(p.id);
    var save = el("button", "mini pv-btn", "احفظ");
    save.type = "button";
    var runBtn = el("button", "mini pv-btn", "▶ تشغيل");
    runBtn.type = "button";
    row.appendChild(input);
    row.appendChild(save);
    row.appendChild(runBtn);
    c.appendChild(row);

    var links = el("div", "pv-links");
    var a1 = document.createElement("a");
    a1.href = p.keys; a1.target = "_blank"; a1.rel = "noopener"; a1.textContent = "مكان المفتاح ↗";
    var a2 = document.createElement("a");
    a2.href = p.docs; a2.target = "_blank"; a2.rel = "noopener"; a2.textContent = "الأسعار والحدود ↗";
    links.appendChild(a1);
    links.appendChild(a2);
    c.appendChild(links);

    var msg = el("div", "pv-msg");
    c.appendChild(msg);

    save.addEventListener("click", async function () {
      save.disabled = true;
      var how = await saveKey(p.id, input.value);
      save.disabled = false;
      if (how === "empty") { msg.className = "pv-msg"; msg.textContent = "المفتاح اتمسح."; }
      else if (how === "enc") { msg.className = "pv-msg ok"; msg.textContent = "اتحفظ مشفّر في خزنة اللوحة على جهازك."; }
      else if (how === "locked") { msg.className = "pv-msg bad"; msg.textContent = "الخزنة مقفولة — افتحها الأول من صفحة المفاتيح، وبعدها احفظ. مش بنحفظ مفتاح نص صريح."; }
      else if (how === "novault") { msg.className = "pv-msg bad"; msg.textContent = "الخزنة مش متاحة في الصفحة دي — مفيش حفظ بدون تشفير."; }
      else { msg.className = "pv-msg bad"; msg.textContent = "التشفير فشل — المفتاح ماتحفظش. جرّب تاني بعد ما تفتح الخزنة."; }
      rerender();
    });

    runBtn.addEventListener("click", async function () {
      if (!p.run && p.proxy) {
        runBtn.disabled = true;
        msg.className = "pv-msg";
        msg.textContent = "بشغّل من السيرفر على " + p.proxy + (p.runTested ? "…" : "… (الموديل مش مجرّب — لو معلّق بنقفله بعد 12 ثانية)");
        var pr = await callProxy(p, p.proxy);
        try { store.set(KEY_PREFIX + p.id + ".ok", pr.ok ? "1" : (pr.wait ? "" : "0")); } catch (e) {}
        msg.className = "pv-msg " + (pr.ok ? "ok" : (pr.wait ? "" : "bad"));
        msg.textContent = pr.msg;
        if (pr.url) {
          var link = document.createElement("a");
          link.href = pr.url; link.target = "_blank"; link.rel = "noopener";
          link.textContent = " ↗ افتح الناتج";
          msg.appendChild(link);
        }
        if (pr.data) {
          var dl = document.createElement("a");
          dl.href = pr.data; dl.target = "_blank"; dl.rel = "noopener";
          dl.textContent = " ↗ افتح الناتج";
          msg.appendChild(dl);
        }
        runBtn.disabled = false;
        var st2 = statusOf(p);
        pill.className = "pv-state " + st2.cls;
        pill.textContent = st2.text;
        return;
      }
      var k = input.value.trim() || keyOf(p.id);
      if (!k) { msg.className = "pv-msg bad"; msg.textContent = "محتاج المفتاح الأول — الصقه واحفظه."; return; }
      if (!p.run) {
        msg.className = "pv-msg bad";
        msg.textContent = p.kind === "media"
          ? "ده مزوّد صور/فيديو — التشغيل بيتم من السيرفر بعد شحن التوكن، مش من المتصفح."
          : "المزوّد ده محتاج مفتاح وسر أو وسيط سيرفر — المفتاح بيتحفظ والتشغيل بيتم من السيرفر.";
        return;
      }
      runBtn.disabled = true;
      msg.className = "pv-msg";
      msg.textContent = "بشغّل نداء حقيقي على " + p.run + "…";
      var res = await callProvider(p, p.run, k);
      try { store.set(KEY_PREFIX + p.id + ".ok", res.ok ? "1" : (/CORS|سيرفر/.test(res.msg) ? "" : "0")); } catch (e) {}
      msg.className = "pv-msg " + (res.ok ? "ok" : "bad");
      msg.textContent = res.ok ? ("رد المزوّد: " + res.msg) : res.msg;
      runBtn.disabled = false;
      var st3 = statusOf(p);
      pill.className = "pv-state " + st3.cls;
      pill.textContent = st3.text;
    });

    return c;
  }

  function init() {
    var wrap = $("prov-grid");
    if (!wrap) return;
    injectCss();

    /* نصوص الصفحة القديمة كانت بتقول ٢٠ مزوّد — بنحدّثها من غير ما نلمس index.html */
    try {
      var sec = document.getElementById("sec-providers");
      if (sec) {
        var hint = sec.querySelector(".hint");
        if (hint && hint.id !== "prov-count" && /مزوّد/.test(hint.textContent || "")) {
          hint.textContent = "26 مزوّد في 3 أقسام، وكل مزوّد بنماذجه وأسعاره وزرار تشغيل واحد.";
        }
        var det = sec.querySelector("details.more p");
        if (det) {
          det.textContent = "كل كارت: النماذج وأسعارها، الحد المجاني، مكان المفتاح، وخانة تحفظ فيها مفتاحك على جهازك، وزرار «تشغيل» بينفّذ نداء حقيقي ويرجّع رد المزوّد. المفاتيح مش بتطلع من جهازك.";
        }
      }
    } catch (e) {}

    function render() {
      wrap.innerHTML = "";
      var totalModels = 0;
      var ready = 0;

      SECTIONS.forEach(function (s) {
        var items = LIST.filter(function (p) { return p.sec === s.key; });
        var sec = el("div", "pv-sec");
        var h = el("h3");
        h.appendChild(document.createTextNode(s.title));
        h.appendChild(el("span", "pv-flag", items.length + " مزوّد"));
        sec.appendChild(h);
        sec.appendChild(el("p", "", s.sub));
        wrap.appendChild(sec);

        var grid = el("div", "pv-grid");
        items.forEach(function (p) {
          totalModels += p.models.length;
          if (keyOf(p.id)) ready += 1;
          grid.appendChild(card(p, render));
        });
        wrap.appendChild(grid);
      });

      var count = $("prov-count");
      if (count) {
        count.textContent = LIST.length + " مزوّد · " + totalModels + " موديل · " + ready + " عندهم مفتاح محفوظ";
      }
    }

    render();
    hydrate().then(function () { render(); });
  }

  window.CoreProviders = { init: init, list: LIST, sections: SECTIONS };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { try { init(); } catch (e) { console.error("providers init failed", e); } });
  } else {
    try { init(); } catch (e) { console.error("providers init failed", e); }
  }
})();
