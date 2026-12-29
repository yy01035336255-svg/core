/* سجل الأدوات — مصدر واحد للحقيقة. مفيش مفاتيح هنا.
   runtime: worker = بتتنفذ جوه الـworker · actions = محتاجة GitHub Actions · none = محتاجة مفتاح أو مدفوعة.
   generated: 2026-12-29 من ٩١ أداة بعد شيل المكرر. */

export type Tool = {
  id: number; name: string; category: string; capabilities: string[];
  inputs: string; outputs: string; integration: string; auth: string;
  cost: 'free' | 'paid' | 'n/a'; quality: number; latency_ms: number;
  runtime: 'worker' | 'actions' | 'none';
};

export const TOOLS: Tool[] = [
  { id: 0, name: "بحث اللوحة", category: "نصوص وبحث", capabilities: ["search"], inputs: "كلمة بحث", outputs: "روابط + مقتطفات", integration: "/api/search", auth: "none", cost: "free", quality: 4, latency_ms: 1200, runtime: "worker" },
  { id: 0, name: "ويكيبيديا", category: "نصوص وبحث", capabilities: ["search"], inputs: "كلمة بحث", outputs: "عناوين + مقتطفات", integration: "Wikipedia API", auth: "none", cost: "free", quality: 3, latency_ms: 800, runtime: "worker" },
  { id: 0, name: "إجابة مقتطفة", category: "نصوص وبحث", capabilities: ["text"], inputs: "سؤال", outputs: "مقتطف من ويكيبيديا", integration: "Wikipedia API", auth: "none", cost: "free", quality: 2, latency_ms: 900, runtime: "worker" },
  { id: 99, name: "قراءة مباشرة", category: "أتمتة وتخزين", capabilities: ["files"], inputs: "مسار", outputs: "نص الملف", integration: "قراءة محلية", auth: "none", cost: "free", quality: 3, latency_ms: 100, runtime: "none" },
  { id: 1, name: "Gemini / Nano Banana", category: "نصوص وبحث", capabilities: ["text", "image", "audio"], inputs: "سؤال أو وصف", outputs: "إجابة + مصادر / صورة", integration: "Gemini API", auth: "api_key", cost: "free", quality: 4, latency_ms: 3500, runtime: "worker" },
  { id: 74, name: "Hugging Face", category: "نصوص وبحث", capabilities: ["text", "image", "audio"], inputs: "prompt", outputs: "نتيجة الموديل", integration: "Inference Providers", auth: "api_key", cost: "free", quality: 4, latency_ms: 4000, runtime: "none" },
  { id: 26, name: "Perplexity", category: "نصوص وبحث", capabilities: ["search", "answer"], inputs: "سؤال", outputs: "إجابة بمصادر", integration: "Perplexity API", auth: "api_key", cost: "paid", quality: 5, latency_ms: 3000, runtime: "none" },
  { id: 27, name: "NotebookLM", category: "نصوص وبحث", capabilities: ["research"], inputs: "روابط ومستندات", outputs: "ملاحظات", integration: "Gemini Notebook API", auth: "oauth", cost: "free", quality: 4, latency_ms: 8000, runtime: "none" },
  { id: 3, name: "FLUX", category: "صور", capabilities: ["image"], inputs: "prompt", outputs: "صورة", integration: "BFL API", auth: "api_key", cost: "paid", quality: 5, latency_ms: 6000, runtime: "none" },
  { id: 6, name: "Ideogram", category: "صور", capabilities: ["image", "text-in-image"], inputs: "prompt", outputs: "صورة فيها نص", integration: "API v2", auth: "api_key", cost: "paid", quality: 4, latency_ms: 6000, runtime: "none" },
  { id: 88, name: "Magnific", category: "صور", capabilities: ["upscale"], inputs: "صورة", outputs: "صورة مكبرة", integration: "REST API", auth: "api_key", cost: "paid", quality: 5, latency_ms: 8000, runtime: "none" },
  { id: 48, name: "Midjourney", category: "صور", capabilities: ["image"], inputs: "prompt", outputs: "صورة", integration: "مفيش API", auth: "none", cost: "n/a", quality: 5, latency_ms: 0, runtime: "none" },
  { id: 15, name: "Kling", category: "فيديو", capabilities: ["video"], inputs: "prompt", outputs: "فيديو", integration: "REST API", auth: "api_key", cost: "paid", quality: 5, latency_ms: 20000, runtime: "none" },
  { id: 13, name: "HeyGen", category: "فيديو", capabilities: ["video", "avatar"], inputs: "نص + صورة", outputs: "فيديو أفاتار", integration: "REST API", auth: "api_key", cost: "paid", quality: 4, latency_ms: 30000, runtime: "none" },
  { id: 18, name: "sync.so", category: "فيديو", capabilities: ["lipsync"], inputs: "فيديو + صوت", outputs: "فيديو متزامن", integration: "REST API", auth: "api_key", cost: "paid", quality: 4, latency_ms: 20000, runtime: "none" },
  { id: 85, name: "OpusClip", category: "فيديو", capabilities: ["clips"], inputs: "فيديو طويل", outputs: "كليبس", integration: "REST API", auth: "api_key", cost: "paid", quality: 4, latency_ms: 60000, runtime: "none" },
  { id: 12, name: "Google Flow", category: "فيديو", capabilities: ["video"], inputs: "prompt", outputs: "فيديو", integration: "مفيش API", auth: "none", cost: "n/a", quality: 4, latency_ms: 0, runtime: "none" },
  { id: 20, name: "ElevenLabs", category: "صوت ومزيكا", capabilities: ["audio", "tts"], inputs: "نص", outputs: "صوت", integration: "REST API", auth: "api_key", cost: "free", quality: 5, latency_ms: 4000, runtime: "none" },
  { id: 57, name: "Suno", category: "صوت ومزيكا", capabilities: ["music"], inputs: "وصف", outputs: "أغنية", integration: "REST API", auth: "api_key", cost: "paid", quality: 4, latency_ms: 30000, runtime: "none" },
  { id: 9, name: "Canva", category: "تصميم", capabilities: ["design", "template"], inputs: "عناصر", outputs: "تصميم", integration: "Connect API", auth: "oauth", cost: "free", quality: 4, latency_ms: 5000, runtime: "none" },
  { id: 10, name: "Figma", category: "تصميم", capabilities: ["design", "ui"], inputs: "ملف تصميم", outputs: "بيانات التصميم", integration: "REST API + MCP", auth: "api_key", cost: "free", quality: 4, latency_ms: 2000, runtime: "none" },
  { id: 41, name: "GitHub", category: "برمجة وتطبيقات", capabilities: ["code", "repo"], inputs: "عملية", outputs: "نتيجة", integration: "API + connector", auth: "oauth", cost: "free", quality: 5, latency_ms: 1000, runtime: "none" },
  { id: 81, name: "GitHub Actions", category: "برمجة وتطبيقات", capabilities: ["ci"], inputs: "workflow", outputs: "build", integration: "API", auth: "oauth", cost: "free", quality: 5, latency_ms: 60000, runtime: "none" },
  { id: 55, name: "Firebase", category: "برمجة وتطبيقات", capabilities: ["data", "storage", "auth"], inputs: "قراءة/كتابة", outputs: "بيانات", integration: "SDK", auth: "service_account", cost: "free", quality: 5, latency_ms: 800, runtime: "none" },
  { id: 32, name: "Sentry", category: "برمجة وتطبيقات", capabilities: ["monitor"], inputs: "خطأ", outputs: "تقرير", integration: "REST API", auth: "api_key", cost: "free", quality: 4, latency_ms: 1500, runtime: "none" },
  { id: 34, name: "Diawi", category: "برمجة وتطبيقات", capabilities: ["distribute"], inputs: "APK", outputs: "لينك تثبيت", integration: "upload API", auth: "api_key", cost: "free", quality: 3, latency_ms: 3000, runtime: "none" },
  { id: 30, name: "PWABuilder", category: "برمجة وتطبيقات", capabilities: ["pwa"], inputs: "اسم مشروع", outputs: "PWA مبنية", integration: "CLI", auth: "none", cost: "free", quality: 4, latency_ms: 20000, runtime: "actions" },
  { id: 37, name: "apksigner", category: "برمجة وتطبيقات", capabilities: ["apk"], inputs: "APK", outputs: "APK موقّع", integration: "أداة محلية", auth: "none", cost: "free", quality: 5, latency_ms: 2000, runtime: "actions" },
  { id: 45, name: "MarkItDown", category: "أتمتة وتخزين", capabilities: ["docs"], inputs: "مسار ملف", outputs: "Markdown", integration: "مكتبة محلية", auth: "none", cost: "free", quality: 5, latency_ms: 1500, runtime: "actions" },
  { id: 46, name: "MCP", category: "أتمتة وتخزين", capabilities: ["protocol", "files"], inputs: "طلب أداة", outputs: "نتيجة", integration: "بروتوكول", auth: "none", cost: "free", quality: 4, latency_ms: 800, runtime: "actions" },
  { id: 51, name: "Notion", category: "أتمتة وتخزين", capabilities: ["docs", "data"], inputs: "عملية", outputs: "صفحة/سجل", integration: "API + MCP", auth: "oauth", cost: "free", quality: 4, latency_ms: 1200, runtime: "none" },
  { id: 68, name: "Google Sheets", category: "أتمتة وتخزين", capabilities: ["data"], inputs: "صفوف", outputs: "بيانات", integration: "API", auth: "oauth", cost: "free", quality: 4, latency_ms: 1000, runtime: "none" },
  { id: 28, name: "n8n", category: "أتمتة وتخزين", capabilities: ["automation"], inputs: "workflow", outputs: "تنفيذ", integration: "self-host", auth: "api_key", cost: "free", quality: 4, latency_ms: 3000, runtime: "none" },
  { id: 29, name: "Clay", category: "أتمتة وتخزين", capabilities: ["enrich"], inputs: "قايمة", outputs: "بيانات إضافية", integration: "Routines API", auth: "api_key", cost: "paid", quality: 4, latency_ms: 5000, runtime: "none" },
  { id: 83, name: "VirusTotal", category: "أتمتة وتخزين", capabilities: ["security", "scan"], inputs: "ملف/رابط", outputs: "تقرير فحص", integration: "REST API", auth: "api_key", cost: "free", quality: 5, latency_ms: 3000, runtime: "none" },
  { id: 38, name: "Instinct", category: "أتمتة وتخزين", capabilities: ["agent", "platform"], inputs: "طلب", outputs: "تنفيذ", integration: "المنصة", auth: "none", cost: "free", quality: 5, latency_ms: 1000, runtime: "none" },
  { id: 42, name: "Apktool M", category: "موبايل وغير واضح", capabilities: ["android", "apk"], inputs: "APK", outputs: "APK مفكوك", integration: "تطبيق أندرويد", auth: "none", cost: "n/a", quality: 3, latency_ms: 0, runtime: "none" },
  { id: 44, name: "Shizuku", category: "موبايل وغير واضح", capabilities: ["android", "system"], inputs: "أمر", outputs: "تنفيذ", integration: "تطبيق أندرويد", auth: "none", cost: "n/a", quality: 3, latency_ms: 0, runtime: "none" },
  { id: 78, name: "Seal", category: "موبايل وغير واضح", capabilities: ["download"], inputs: "رابط", outputs: "ملف", integration: "تطبيق أندرويد", auth: "none", cost: "n/a", quality: 3, latency_ms: 0, runtime: "none" },
];