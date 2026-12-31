/* ============================================================
   /v1 — واجهة برمجة واحدة للمنصة كلها
   ------------------------------------------------------------
   اللي بيعمله الملف ده:
   ١) مسارات واحدة تحت /v1 لكل قدرة شغالة فعلاً في المنصة:
      نص · كود · صورة · بحث · نشر موقع — ومعاهم /v1/me و/v1/openapi.json.
   ٢) الدخول بمفتاح: Authorization: Bearer <مفتاح>.
      - توكن جهاز dt_… (اللي بيتولّد من صفحة التوكنات): صلاحياته محدودة
        بالأدوات اللي اتدّت له، والبوابة (beginDeviceCall) تكون فحصته
        وسجّلت النداء قبل ما نوصل هنا.
      - توكن وصول pk_…: مفتاح عضو، بياخد كل الأدوات.
   ٣) حد إرسال لكل مفتاح على حدة (عشرات في الساعة، تحت في LIMITS).
   ٤) المفاتيح عمرها ما بترجع في أي رد، والمفتاح بيتقرا من الخزنة على
      السيرفر — مفيش أي مفتاح بيوصل للمتصفح.

   قواعد ثابتة:
   • مسار مش شغال فعلاً مش بيتسجّل هنا — بيتكتب في NOT_READY بالسبب.
   • أي رد غلط شكله واحد: {ok:false, error, message} ورسالة عربي مفهومة.
   • النداء على موديل بيتسجل على صاحب المفتاح (recordUsage) زي أي نداء تاني.
   ============================================================ */

import { json, preflight, readJson } from "../_shared/http.ts";
import { hit, tooMany } from "../_shared/ratelimit.ts";
import { webSearch } from "./ask.ts";
import site from "../site/index.ts";
import { TOOLS } from "./token-core.ts";
import {
  buildPrompt as visionPrompt,
  bytesOfBase64,
  extractCode,
  isUsableCode,
  parseDataUrl,
  VISION_LIMITS,
  VISION_MODELS,
  VISION_SYSTEM,
} from "./vision.ts";
import jobsQueue from "../jobs/index.ts";
import automationEngine from "./automation-engine.ts";
import { safeFetch, stripHtml } from "../_shared/net.ts";
import { resolveCallerDetailed, pickToken, recordUsage, callerKeyScopes } from "./tokens.ts";

export const API_VERSION = "1.1.0";

const DEFAULT_PROVIDER = "gemini";
const DEFAULT_MODEL: Record<string, string> = {
  gemini: "gemini-flash-lite-latest",
  anthropic: "claude-3-5-haiku-latest",
  openai: "gpt-4o-mini",
  openrouter: "openai/gpt-4o-mini",
  groq: "llama-3.3-70b-versatile",
};

const IMAGE_MODEL = "gemini-2.5-flash-image";
const MAX_PROMPT = 8000;
const MAX_HTML = 900_000;

/* حدود الإرسال لكل مفتاح — مكان واحد بس */
const LIMITS: Record<string, { windowSec: number; max: number; label: string }> = {
  text: { windowSec: 3600, max: 60, label: "٦٠ طلب في الساعة" },
  code: { windowSec: 3600, max: 60, label: "٦٠ طلب في الساعة" },
  image: { windowSec: 3600, max: 20, label: "٢٠ صورة في الساعة" },
  search: { windowSec: 3600, max: 60, label: "٦٠ بحث في الساعة" },
  site: { windowSec: 3600, max: 10, label: "١٠ مواقع في الساعة" },
  vision: { windowSec: 3600, max: 10, label: "١٠ تحويلات في الساعة" },
  jobs: { windowSec: 3600, max: 30, label: "٣٠ مهمة في الساعة" },
  automation: { windowSec: 3600, max: 60, label: "٦٠ طلب في الساعة" },
  agent: { windowSec: 3600, max: 20, label: "٢٠ مهمة في الساعة" },
};

/* كل قدرة شغالة: المسار، المدخلات، مثال، وشكل الرد */
export interface Endpoint {
  id: string;
  method: string;
  path: string;
  name: string;
  what: string;
  scope: string;
  limit: string;
  body: Array<{ key: string; type: string; required?: boolean; note: string }>;
  example: Record<string, unknown>;
  reply: Record<string, unknown>;
}

export const ENDPOINTS: Endpoint[] = [
  {
    id: "text.generate",
    method: "POST",
    path: "/v1/text",
    name: "توليد نص",
    what: "سؤال أو طلب ← نص. بيستخدم موديل من مفاتيح المنصة، والمفتاح مش بيظهر في الرد.",
    scope: "text.generate",
    limit: LIMITS.text.label,
    body: [
      { key: "prompt", type: "string", required: true, note: "السؤال أو الطلب (أقصى ٨٠٠٠ حرف)" },
      { key: "system", type: "string", note: "تعليمات للنموذج (اختياري)" },
      { key: "provider", type: "string", note: "gemini (افتراضي) · groq · openrouter · openai · anthropic" },
      { key: "model", type: "string", note: "اسم الموديل لو عايز موديل معيّن" },
      { key: "max_tokens", type: "number", note: "أقصى طول للرد (افتراضي ١٠٢٤، وأقصى ٤٠٩٦)" },
    ],
    example: { prompt: "اكتب ٣ عناوين قصيرة لمقال عن القهوة المصرية" },
    reply: { ok: true, provider: "gemini", model: "gemini-flash-lite-latest", text: "١. …", chars: 42 },
  },
  {
    id: "code.generate",
    method: "POST",
    path: "/v1/code",
    name: "توليد كود",
    what: "وصف برنامج ← كود جاهز. بيرجع الكود لوحده في code، ومعاه النص الكامل.",
    scope: "code.generate",
    limit: LIMITS.code.label,
    body: [
      { key: "prompt", type: "string", required: true, note: "البرنامج المطلوب: إيه اللي بيعمله وبأي لغة" },
      { key: "language", type: "string", note: "html · js · python · php … (اختياري)" },
      { key: "system", type: "string", note: "تعليمات إضافية (اختياري)" },
      { key: "max_tokens", type: "number", note: "أقصى طول للرد (افتراضي ٢٠٤٨)" },
    ],
    example: { prompt: "صفحة HTML فيها آلة حاسبة بسيطة", language: "html" },
    reply: { ok: true, language: "html", code: "<!doctype html>…", text: "…", chars: 900 },
  },
  {
    id: "image.generate",
    method: "POST",
    path: "/v1/image",
    name: "توليد صورة",
    what: "وصف ← صورة. الصورة بترجع base64 جوه الرد، ومعاها data_url جاهز للعرض. الوصف العربي بيترجم لإنجليزي الأول (الموديل مابيفهمش عربي).",
    scope: "image.generate",
    limit: LIMITS.image.label,
    body: [
      { key: "prompt", type: "string", required: true, note: "وصف الصورة (أقصى ٢٠٠٠ حرف)" },
      { key: "model", type: "string", note: "سيبه فاضي — المولّد الافتراضي @cf/black-forest-labs/flux-1-schnell" },
    ],
    example: { prompt: "لوجو بسيط لمقهى مصري، لون بني وأبيض، خلفية بيضاء" },
    reply: { ok: true, model: "@cf/black-forest-labs/flux-1-schnell", mime_type: "image/jpeg", bytes: 147295, prompt_used: "minimal logo for an Egyptian coffee shop…", image_base64: "…", data_url: "data:image/jpeg;base64,…" },
  },
  {
    id: "search.web",
    method: "POST",
    path: "/v1/search",
    name: "بحث في الويب",
    what: "كلمة بحث ← نتائج حقيقية (عنوان + لينك + مقتطف). مجاني ومن غير أي مفتاح مزوّد.",
    scope: "search.web",
    limit: LIMITS.search.label,
    body: [
      { key: "query", type: "string", required: true, note: "كلمة البحث" },
      { key: "limit", type: "number", note: "عدد النتائج (١ إلى ٨، افتراضي ٥)" },
    ],
    example: { query: "أسعار الذهب في مصر النهاردة", limit: 3 },
    reply: { ok: true, count: 3, results: [{ title: "…", url: "https://…", snippet: "…" }] },
  },
  {
    id: "site.publish",
    method: "POST",
    path: "/v1/site",
    name: "نشر موقع",
    what: "HTML ← لينك موقع شغّال على المنصة، ومحدش غير صاحبه يقدر يكتب فوقه.",
    scope: "site.publish",
    limit: LIMITS.site.label,
    body: [
      { key: "html", type: "string", required: true, note: "صفحة HTML كاملة (٢٠ حرف إلى ٩٠٠ كيلو)" },
      { key: "slug", type: "string", note: "اسم قصير للينك (حروف إنجليزي وأرقام و-) — اختياري" },
    ],
    example: { html: "<!doctype html><html lang=ar><body><h1>مرحبا</h1></body></html>", slug: "test-site" },
    reply: { ok: true, url: "https://core.yy01035336255.workers.dev/site/?name=…/test-site", name: "…/test-site", bytes: 72 },
  },
  {
    id: "agent.run",
    method: "POST",
    path: "/v1/agent",
    name: "الإيجنت — مهمة ← نتيجة",
    what: "بتبعت مهمة، والإيجنت بيشتغل بنفسه: يختار أداة من أدوات المنصة (بحث · جلب صفحة · نص · كود · وقت)، يشغّلها، يشوف نتيجتها، ويكمّل لحد ما يرجّع نتيجة نهائية. الرد فيه النتيجة ومعاها خطوات الشغل واحدة واحدة.",
    scope: "agent.run",
    limit: LIMITS.agent.label,
    body: [
      { key: "task", type: "string", required: true, note: "المهمة بالعربي أو الإنجليزي (أقصى ٤٠٠٠ حرف)" },
      { key: "context", type: "string", note: "سياق أو ذاكرة تبعتها مع المهمة (اختياري، أقصى ٤٠٠٠ حرف)" },
      { key: "max_steps", type: "number", note: "أقصى عدد خطوات (١ إلى ٤، افتراضي ٣)" },
    ],
    example: { task: "ابحث عن سعر صرف الدولار مقابل الجنيه المصري النهاردة وقولي الرقم في سطر واحد" },
    reply: { ok: true, result: "الدولار ≈ ٤٨.٥ جنيه…", steps: [{ step: 1, tool: "search.web", ok: true, chars: 640 }], steps_used: 1, model: "gemini-flash-lite-latest" },
  },
  {
    id: "vision.to-code",
    method: "POST",
    path: "/v1/vision",
    name: "صورة ← كود",
    what: "سكرين شوت أو تصميم ← صفحة HTML واحدة شغّالة (CSS وJS جواها) بنفس الشكل. الصورة مابتتخزّنش على السيرفر: بتروح للموديل وخلاص.",
    scope: "vision.to-code",
    limit: LIMITS.vision.label,
    body: [
      { key: "image", type: "string", required: true, note: "الصورة كـdata URL: data:image/png;base64,… (PNG أو JPG أو WEBP، أقصى ٤ ميجا)" },
      { key: "hint", type: "string", note: "ملاحظة على التصميم (اختياري، أقصى ٤٠٠ حرف)" },
    ],
    example: { image: "data:image/png;base64,iVBORw0KGgo…", hint: "الزرار الأساسي أخضر" },
    reply: { ok: true, model: "gemini-flash-lite-latest", bytes_in: 182340, chars: 2874, code: "<!doctype html>…" },
  },
  {
    id: "jobs.enqueue",
    method: "POST",
    path: "/v1/jobs",
    name: "إنشاء مهمة في الطابور",
    what: "بتسجّل مهمة على طابور المنصة، والـcron بينفّذها في أقل من دقيقة. النتيجة بتتقرا من GET /v1/jobs.",
    scope: "jobs.enqueue",
    limit: LIMITS.jobs.label,
    body: [
      { key: "kind", type: "string", required: true, note: "fetch_page · probe_url · csv_stats · api_ping" },
      { key: "url", type: "string", required: true, note: "رابط المهمة (http أو https)" },
    ],
    example: { kind: "probe_url", url: "https://example.com" },
    reply: { ok: true, job: { id: "job-abc123", kind: "probe_url", status: "queued", url: "https://example.com", created_at: "…" }, runs_in: "الطابور بيشتغل كل دقيقة" },
  },
  {
    id: "jobs.read",
    method: "GET",
    path: "/v1/jobs",
    name: "حالة المهام ونتايجها",
    what: "قايمة مهام المفتاح وآخر نتيجة لكل مهمة. لو بعت id بترجّع المهمة دي بس.",
    scope: "jobs.read",
    limit: LIMITS.jobs.label,
    body: [
      { key: "id", type: "string", note: "رقم المهمة (اختياري) — query string" },
    ],
    example: {},
    reply: { ok: true, count: 2, jobs: [{ id: "job-abc123", kind: "probe_url", status: "done", url: "https://example.com", result: "الحالة: 200 OK…" }] },
  },
  {
    id: "automation.read",
    method: "GET",
    path: "/v1/automation",
    name: "الأتمتة — قراءة",
    what: "الووركفلوهات اللي على المنصة وآخر تشغيلاتها. قراءة بس: التشغيل من برّه بيلمس حسابات صاحب المنصة، فمحتاج موافقته قبل ما يتفتح على مفتاح.",
    scope: "automation.read",
    limit: LIMITS.automation.label,
    body: [
      { key: "run", type: "string", note: "رقم تشغيل معيّن ترجّع تفاصيله (اختياري) — query string" },
    ],
    example: {},
    reply: { ok: true, workflows: [{ id: "wf-1", name: "تقرير يومي", nodes: 6, enabled: true }], runs: [{ id: "run-1", workflow_name: "تقرير يومي", status: "success" }] },
  },
  {
    id: "api.me",
    method: "GET",
    path: "/v1/me",
    name: "حالة المفتاح",
    what: "المفتاح بيرد على نفسه: هو مين، وصلاحياته إيه، واستهلاكه.",
    scope: "api.me",
    limit: "من غير حد",
    body: [],
    example: {},
    reply: { ok: true, key: { kind: "device", label: "مفتاح المنصات", scopes: ["text.generate"], expires_at: "" }, tools: ["text.generate", "…"] },
  },
];

/* اللي لسه مش جاهز — بالسبب الحقيقي، مش كلام */
export const NOT_READY = [
  { id: "video.generate", name: "توليد فيديو", why: "محتاج مفتاح مزوّد فيديو مدفوع (Runway أو Luma أو BFL). مفيش مفتاح شغّال دلوقتي، والمنصة مش بتفتح أي حاجة مدفوعة من غير موافقة صاحبها." },
  { id: "automation.run", name: "تشغيل أتمتة", why: "القراءة اتفتحت على /v1/automation. التشغيل نفسه لسه بجلسة صاحبها، لأن الووركفلو بيكتب وينشر على حساباته — بيتفتح على مفتاح بعد موافقته." },
  { id: "social.publish", name: "النشر على السوشيال", why: "شغّال بحساب صاحب المنصة وبجلسة، ومحتاج موافقته قبل ما يتفتح على مفتاح." },
  { id: "apk.build", name: "بناء تطبيق أندرويد", why: "بيتبني على GitHub Actions بمفتاح توقيع في الخزنة، مش على الـworker." },
];

function esc(text: unknown): string {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bearerOf(req: Request): string {
  return String(req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

function fail(status: number, error: string, message: string, extra?: Record<string, unknown>): Response {
  return json(Object.assign({ ok: false, error, message }, extra || {}), status);
}

async function gate(env: any, sub: string, id: string): Promise<Response | null> {
  const rule = LIMITS[sub];
  if (!rule) return null;
  const v = await hit(env, { scope: "v1_" + sub, id, windowSec: rule.windowSec, max: rule.max });
  if (v.allowed) return null;
  return fail(429, "rate_limited", "المفتاح ده عدّى حده: " + rule.label + ". جرّب بعد " + Math.ceil(Number(v.retryAfter || 60) / 60) + " دقيقة.", { retry_after: v.retryAfter });
}

/* ---------------- نص ----------------
   نفس محرّك /api/model/generate: المفتاح من الخزنة، والفاتورة على صاحبه. */
async function textRoute(
  env: any,
  caller: any,
  deps: PublicApiDeps,
  opts: { prompt: string; system: string; provider: string; model: string; maxTokens: number },
) {
  const provider = String(opts.provider || DEFAULT_PROVIDER).toLowerCase();
  const pick = await pickToken(env, caller, provider);
  if (!pick || !pick.secret) {
    return fail(409, "no_key", "مفيش مفتاح " + provider + " على المنصة. صاحب المنصة يضيفه من صفحة التوكنات.");
  }
  const model = String(opts.model || DEFAULT_MODEL[provider] || "");
  const answer = await deps.callModel(provider, pick.secret, {
    prompt: opts.prompt,
    system: opts.system,
    model,
    maxTokens: opts.maxTokens,
  });
  try {
    await recordUsage(env, pick, caller, {
      model: answer.model || model,
      charsIn: opts.prompt.length,
      charsOut: String(answer.text || "").length,
      ok: Boolean(answer.ok),
    });
  } catch (error) {
    console.error("[v1] usage: " + String((error && (error as any).message) || error));
  }
  if (!answer.ok) {
    return fail(Number(answer.status) >= 400 ? 502 : 502, "model_error", String(answer.message || "الموديل مردّش"), {
      provider,
      model: answer.model || model,
    });
  }
  return { ok: true, provider, model: answer.model || model, text: answer.text, chars: String(answer.text || "").length };
}

/* ---------------- صورة ----------------
   مسارين: Gemini الأول (لو المفتاح بيدعم الصور)، وبعده Workers AI (FLUX)
   عن طريق الـbinding — من غير أي مفتاح مدفوع ومن غير أي سر جديد. */
async function cfImage(env: any, prompt: string) {
  const ai = (env as any).AI;
  if (!ai || typeof ai.run !== "function") return null;
  try {
    const out = await ai.run("@cf/black-forest-labs/flux-1-schnell", { prompt, steps: 4 });
    const b64 = String((out && (out.image || (out.result && out.result.image))) || "");
    if (!b64) return null;
    return { model: "@cf/black-forest-labs/flux-1-schnell", mime: "image/jpeg", b64 };
  } catch (error) {
    console.error("[v1] cf image: " + String((error && (error as any).message) || error).slice(0, 200));
    return null;
  }
}

function imageAnswer(found: { model: string; mime: string; b64: string }) {
  return {
    ok: true,
    model: found.model,
    mime_type: found.mime,
    bytes: Math.round((found.b64.length * 3) / 4),
    image_base64: found.b64,
    data_url: "data:" + found.mime + ";base64," + found.b64,
    text: "",
  };
}

/* الوصف العربي: FLUX مابيفهمش عربي، فبنترجمه الأول بموديل النص (مجاني)
   وبعدها نولّد. الرد بيقول الوصف اللي اتولّد منه عشان صاحب المفتاح يشوفه. */
async function toEnglishPrompt(env: any, caller: any, deps: PublicApiDeps, prompt: string): Promise<string> {
  if (!/[\u0600-\u06FF]/.test(prompt)) return prompt;
  try {
    const pick = await pickToken(env, caller, "gemini");
    if (!pick || !pick.secret) return prompt;
    const out = await deps.callModel("gemini", pick.secret, {
      prompt,
      system: "Translate this image description into one short English prompt for an image model. Reply with the English prompt only — no quotes, no explanation.",
      model: DEFAULT_MODEL.gemini,
      maxTokens: 300,
    });
    const text = String(out.text || "").trim().replace(/^["'\s]+|["'\s]+$/g, "");
    return out.ok && text ? text : prompt;
  } catch (error) {
    return prompt;
  }
}

async function imageRoute(env: any, caller: any, deps: PublicApiDeps, opts: { prompt: string; model: string }) {
  const pick = await pickToken(env, caller, "gemini");
  if (!pick || !pick.secret) {
    return fail(409, "no_key", "مفيش مفتاح Gemini على المنصة — توليد الصور محتاجه.");
  }
  const model = String(opts.model || IMAGE_MODEL);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(pick.secret),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
          generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
        }),
        signal: ctrl.signal,
      },
    );
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || ("HTTP " + res.status);
      const english = await toEnglishPrompt(env, caller, deps, opts.prompt);
      const fallback = await cfImage(env, english);
      if (fallback) return Object.assign(imageAnswer(fallback), { prompt_used: english });
      return fail(502, "image_failed", String(msg).slice(0, 240), { model });
    }
    const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    let b64 = "";
    let mime = "";
    let said = "";
    for (const part of parts) {
      const inline = part && (part.inlineData || part.inline_data);
      if (inline && inline.data) {
        b64 = String(inline.data);
        mime = String(inline.mimeType || inline.mime_type || "image/png");
      } else if (part && part.text) {
        said += String(part.text);
      }
    }
    if (!b64) {
      const english = await toEnglishPrompt(env, caller, deps, opts.prompt);
      const fallback = await cfImage(env, english);
      if (fallback) return Object.assign(imageAnswer(fallback), { prompt_used: english });
      return fail(502, "no_image", "الموديل مردّش صورة. " + (said ? String(said).slice(0, 200) : "جرّب وصف أوضح."), { model });
    }
    try {
      await recordUsage(env, pick, caller, { model, charsIn: opts.prompt.length, charsOut: b64.length, ok: true });
    } catch (error) { /* السجل مش حرج */ }
    return {
      ok: true,
      model,
      mime_type: mime,
      bytes: Math.round((b64.length * 3) / 4),
      image_base64: b64,
      data_url: "data:" + mime + ";base64," + b64,
      text: said || "",
    };
  } catch (error: any) {
    return fail(504, "image_timeout", "توليد الصورة خد وقت أطول من المسموح — جرّب تاني.");
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- نشر موقع ---------------- */
async function siteRoute(env: any, caller: any, ip: string, origin: string, opts: { html: string; slug: string }) {
  const html = String(opts.html || "");
  if (html.length < 20) return fail(400, "bad_html", "الصفحة قصيرة جدًا — ابعت HTML كامل.");
  if (html.length > MAX_HTML) return fail(400, "bad_html", "الصفحة أكبر من ٩٠٠ كيلو.");
  if (html.indexOf("<") === -1) return fail(400, "bad_html", "ده مش HTML.");
  const slug = String(opts.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40)
    || "site-" + Date.now().toString(36);
  const name = caller.uid + "/" + slug;
  const call = (body: Record<string, unknown>) =>
    site(
      new Request(origin + "/site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      env,
      { uid: caller.uid, ip, user: { uid: caller.uid } },
    );
  const saved = await call({ name, html });
  if (!saved.ok) {
    const data: any = await saved.json().catch(() => null);
    return fail(saved.status || 400, (data && data.error) || "site_failed", "النشر مردّش — " + String((data && data.error) || saved.status));
  }
  const published = await call({ name, is_public: true });
  if (!published.ok) {
    return fail(502, "site_private", "اتحفظ بس مش قادر أخليه عام — جرّب تاني.");
  }
  return { ok: true, name, url: origin + "/site/?name=" + encodeURIComponent(name), bytes: html.length, is_public: true };
}

/* ---------------- المفتاح: مين هو وصلاحياته ---------------- */
async function meRoute(env: any, req: Request, caller: any) {
  const info = await callerKeyScopes(env, req);
  const allowed = TOOLS.filter((tool) => {
    const scopes = info.scopes || [];
    return scopes.indexOf("*") !== -1 || scopes.indexOf(tool.id) !== -1;
  });
  return {
    ok: true,
    key: {
      kind: info.kind,
      label: info.label,
      scopes: info.scopes,
      expires_at: info.expires_at,
    },
    caller: { uid: caller.uid, email: caller.email, name: caller.name },
    endpoints: allowed.filter((tool) => tool.path.indexOf("/v1/") === 0).map((tool) => ({ id: tool.id, path: tool.path, method: tool.method })),
  };
}

/* ---------------- OpenAPI ---------------- */
export function openapiDoc(origin: string) {
  const paths: Record<string, any> = {};
  for (const item of ENDPOINTS) {
    const schemaProps: Record<string, any> = {};
    const required: string[] = [];
    for (const field of item.body) {
      schemaProps[field.key] = { type: field.type, description: field.note };
      if (field.required) required.push(field.key);
    }
    const op: any = {
      operationId: item.id.replace(/\./g, "_"),
      summary: item.name,
      description: item.what,
      tags: [item.scope.split(".")[0]],
      security: [{ apiKey: [] }],
      responses: {
        "200": {
          description: "نجح",
          content: { "application/json": { example: item.reply } },
        },
        "401": { description: "مفتاح غلط أو ملغي" },
        "403": { description: "المفتاح مش مسموح له بالأداة دي" },
        "429": { description: "عدّى حد الإرسال" },
      },
    };
    if (item.method === "POST") {
      op.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: { type: "object", properties: schemaProps, required },
            example: item.example,
          },
        },
      };
    }
    paths[item.path] = { [item.method.toLowerCase()]: op };
  }
  paths["/v1/me"] = {
    get: {
      operationId: "api_me",
      summary: "حالة المفتاح",
      description: "بيرجع نوع المفتاح وصلاحياته والمسارات اللي يقدر يستخدمها.",
      tags: ["meta"],
      security: [{ apiKey: [] }],
      responses: { "200": { description: "نجح" }, "401": { description: "مفتاح غلط" } },
    },
  };
  return {
    openapi: "3.1.0",
    info: {
      title: "Mr Youssef Platform API",
      version: API_VERSION,
      description:
        "واجهة برمجة واحدة للمنصة: نص، كود، صورة، بحث، ونشر مواقع. " +
        "الدخول بمفتاح من صفحة التوكنات في المنصة، وكل مفتاح له صلاحيات وحد إرسال.",
      contact: { name: "Mr Youssef", url: origin },
    },
    servers: [{ url: origin }],
    tags: [
      { name: "text", description: "توليد النصوص" },
      { name: "code", description: "توليد الكود" },
      { name: "image", description: "توليد الصور" },
      { name: "search", description: "البحث" },
      { name: "site", description: "نشر المواقع" },
      { name: "agent", description: "الإيجنت — مهمة ← نتيجة" },
      { name: "vision", description: "صورة ← كود" },
      { name: "jobs", description: "طابور المهام" },
      { name: "automation", description: "الأتمتة (قراءة)" },
      { name: "meta", description: "المفتاح والحالة" },
    ],
    components: {
      securitySchemes: {
        apiKey: { type: "http", scheme: "bearer", description: "Authorization: Bearer <المفتاح>" },
      },
    },
    paths,
    "x-not-ready": NOT_READY,
  };
}

/* ---------------- صفحة الاستخدام (عربي) ---------------- */
export function docsHtml(origin: string): string {
  const rows = ENDPOINTS.map((item) => {
    const inputs = item.body.length
      ? item.body.map((field) => '<li><b>' + esc(field.key) + "</b> · " + esc(field.type) + (field.required ? " · مطلوب" : "") + " — " + esc(field.note) + "</li>").join("")
      : "<li>مفيش مدخلات — بترد على طول.</li>";
    const example = item.method === "POST"
      ? "curl -s " + esc(origin + item.path) + " \\\n  -H 'Authorization: Bearer pk_…' \\\n  -H 'Content-Type: application/json' \\\n  -d '" + esc(JSON.stringify(item.example)) + "'"
      : "curl -s " + esc(origin + item.path) + " \\\n  -H 'Authorization: Bearer pk_…'";
    return (
      '<section class="ep" id="' + esc(item.id) + '">' +
      "<h3>" + esc(item.name) + ' <code>' + esc(item.method) + " " + esc(item.path) + "</code></h3>" +
      "<p>" + esc(item.what) + "</p>" +
      '<p class="meta">الصلاحية: <code>' + esc(item.scope) + "</code> · الحد: " + esc(item.limit) + "</p>" +
      "<h4>المدخلات</h4><ul>" + inputs + "</ul>" +
      "<h4>مثال</h4><pre>" + example + "</pre>" +
      "<h4>شكل الرد</h4><pre>" + esc(JSON.stringify(item.reply, null, 2)) + "</pre>" +
      "</section>"
    );
  }).join("\n");

  const notReady = NOT_READY.map(
    (item) => "<li><b>" + esc(item.name) + "</b> <code>" + esc(item.id) + "</code> — " + esc(item.why) + "</li>",
  ).join("");

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>API المنصة — مستر يوسف</title>
<style>
:root{--ink:#111;--muted:#5b6472;--line:#e3e6ec;--bg:#f7f7f9;--brand:#1d4ed8}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 18px 64px}
h1{font-size:26px;margin:0 0 6px}
h2{font-size:20px;margin:34px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)}
h3{font-size:17px;margin:0 0 8px}
h4{font-size:14px;margin:14px 0 6px;color:var(--muted)}
p{margin:6px 0}
code{background:#eef1f6;padding:1px 6px;border-radius:6px;font-size:13px;direction:ltr;display:inline-block}
pre{background:#0f172a;color:#e6edf7;padding:12px;border-radius:10px;overflow:auto;direction:ltr;text-align:left;font-size:13px;line-height:1.6}
.lead{color:var(--muted)}
.ep{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px;margin:14px 0}
.meta{color:var(--muted);font-size:14px}
ul{margin:6px 0;padding-inline-start:20px}
li{margin:3px 0}
.tag{display:inline-block;background:#e8efff;color:var(--brand);border-radius:999px;padding:2px 10px;font-size:13px;margin-inline-end:6px}
.warn{background:#fff7e6;border:1px solid #f3d9a4;border-radius:12px;padding:12px 14px}
.ok{background:#eaf7ee;border:1px solid #bfe3c8;border-radius:12px;padding:12px 14px}
table{width:100%;border-collapse:collapse;font-size:14px}
td,th{border-bottom:1px solid var(--line);padding:6px 4px;text-align:start}
</style>
</head>
<body>
<main>
<h1>API المنصة</h1>
<p class="lead">واجهة واحدة لكل اللي شغّال فعلاً في المنصة: إيجنت (مهمة ← نتيجة)، نص، كود، صورة، صورة←كود، بحث، نشر مواقع، طابور مهام، وأتمتة (قراءة). تقدر تضيفها في أي منصة ذكاء اصطناعي تانية — بمفتاح واحد.</p>
<p><span class="tag">الإصدار ${esc(API_VERSION)}</span><span class="tag">الدخول: مفتاح</span><span class="tag">حد لكل مفتاح</span></p>

<div class="ok">
<b>العنوان الأساسي:</b> <code>${esc(origin)}</code><br>
<b>الدخول:</b> <code>Authorization: Bearer pk_…</code><br>
<b>المفتاح من:</b> صفحة التوكنات في المنصة (توكنات الأجهزة) — تختار الأدوات والمدة، وتلغيه وقت ما تحب.
</div>

<h2>المسارات</h2>
${rows}

<h2>أخطاء موحّدة</h2>
<table>
<tr><th>الكود</th><th>المعنى</th></tr>
<tr><td>401</td><td>المفتاح غلط أو ملغي أو خلصت مدته</td></tr>
<tr><td>403</td><td>المفتاح مش مسموح له بالأداة دي</td></tr>
<tr><td>429</td><td>عدّى حد الإرسال — الرد فيه retry_after بالثواني</td></tr>
<tr><td>409</td><td>مفيش مفتاح مزوّد على المنصة للقدرة دي</td></tr>
<tr><td>502</td><td>المزوّد رد بخطأ — الرد فيه رسالته</td></tr>
</table>

<h2>مش جاهز لسه</h2>
<div class="warn">
<p>الحاجات دي موجودة في المنصة بس لسه مش مفتوحة على الـAPI. مكتوبة بالسبب الحقيقي بدل ما نبيع وهم:</p>
<ul>${notReady}</ul>
</div>

<h2>الملف الآلي</h2>
<p>OpenAPI جاهز لأي منصة تقراه: <code>${esc(origin)}/v1/openapi.json</code></p>
</main>
</body>
</html>`;
}

/* ---------------- صورة ← كود ----------------
   نفس محرّك /api/vision اللي شغّال جوه المنصة، بس الدخول بمفتاح:
   الصورة بتروح للموديل ومابتتخزّنش، والمفتاح مايظهرش في أي رد. */
async function askVisionModel(key: string, model: string, mime: string, b64: string, prompt: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }],
          systemInstruction: { parts: [{ text: VISION_SYSTEM }] },
          generationConfig: { temperature: 0.15, maxOutputTokens: VISION_LIMITS.maxTokens },
        }),
        signal: ctrl.signal,
      },
    );
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || ("HTTP " + res.status);
      return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model };
    }
    const cand = data && data.candidates && data.candidates[0];
    const text = ((cand && cand.content && cand.content.parts) || []).map((part: any) => String(part.text || "")).join("");
    if (!text) {
      const why = String((cand && cand.finishReason) || "empty");
      return { ok: false, status: 502, message: "رد فاضي من الموديل (" + why + ")", text: "", model };
    }
    return { ok: true, status: 200, message: "", text, model };
  } catch (error: any) {
    const aborted = !!(error && (error.name === "AbortError" || /abort/i.test(String(error.message || ""))));
    return {
      ok: false,
      status: aborted ? 504 : 502,
      message: aborted ? "الموديل أخد وقت أطول من المسموح" : "مفيش اتصال بالموديل",
      text: "",
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function visionRoute(env: any, caller: any, opts: { image: string; hint: string }) {
  const image = parseDataUrl(opts.image);
  if (!image) {
    return fail(400, "bad_image", "ابعت image على شكل data URL لصورة PNG أو JPG أو WEBP — مثال: data:image/png;base64,…");
  }
  const bytes = bytesOfBase64(image.b64);
  if (bytes > VISION_LIMITS.maxImageBytes) {
    return fail(413, "image_too_large", "الصورة أكبر من ٤ ميجا — صغّرها وجرّب.", { max_bytes: VISION_LIMITS.maxImageBytes });
  }
  const pick = await pickToken(env, caller, "gemini");
  if (!pick || !pick.secret) {
    return fail(409, "no_key", "مفيش مفتاح Gemini على المنصة — التحويل محتاجه. صاحب المنصة يضيفه من صفحة التوكنات.");
  }
  const prompt = visionPrompt(opts.hint);
  let answer: any = { ok: false, status: 0, message: "", text: "", model: VISION_MODELS[0] };
  let tried = 0;
  for (const model of VISION_MODELS) {
    answer = await askVisionModel(pick.secret, model, image.mime, image.b64, prompt);
    tried += 1;
    if (answer.ok) break;
    const next = answer.status === 404 || /not found|is not supported|unsupported|does not exist|not available/i.test(String(answer.message || ""));
    if (!next) break;
  }
  const code = answer.ok ? extractCode(answer.text) : "";
  const ok = Boolean(answer.ok) && isUsableCode(code);
  try {
    await recordUsage(env, pick, caller, { model: answer.model, charsIn: prompt.length + Math.round(bytes / 4), charsOut: code.length, ok });
  } catch (error) { /* السجل مش حرج */ }
  if (!ok) {
    if (answer.ok) return fail(502, "bad_output", "الموديل رجّع كود مش كامل — مفيش صفحة تشتغل. جرّب صورة أوضح.");
    return fail(answer.status === 429 ? 429 : 502, "model_error", String(answer.message || "التحويل ماحصلش"), { model: answer.model, attempts: tried });
  }
  return { ok: true, model: answer.model, bytes_in: bytes, chars: code.length, code };
}

/* ---------------- الإيجنت: مهمة ← نتيجة ----------------
   المسار ده مش أداة واحدة: عقل صغير بيلف على أدوات المنصة بنفسه.
   كل لفة: موديل يقرر أداة، إحنا ننفّذها، نرجّعله النتيجة، لحد ما يدّي
   نتيجة نهائية. مفيش أي مفتاح بيظهر، والاستهلاك بيتسجل على صاحب المفتاح. */
const AGENT_MAX_STEPS = 4;
const AGENT_TOOLS = ["search.web", "fetch_url", "text.generate", "code.generate", "now"];

const AGENT_SYSTEM = [
  "انت عقل منصة مستر يوسف. بتستلم مهمة وبترجع نتيجة نهائية.",
  "الأدوات المتاحة: search.web(query,limit) · fetch_url(url) · text.generate(prompt) · code.generate(prompt,language) · now().",
  'لو محتاج أداة ارد بـJSON بس بالشكل {"tool":"search.web","input":{"query":"...","limit":5}} من غير أي كلام حواليه.',
  'لو المهمة خلصت أو مش محتاجة أداة ارد بـ{"final":"النتيجة النهائية"} — بالعربي، قصيرة ومفيدة، من غير حشو.',
  "ممنوع تخترع معلومة: اللي جاي من أداة هو الحقيقة، ولو الأداة رجّعت فاضي قول كده.",
  "أقصى ٤ خطوات، ومتستخدمش أداة من غير لزوم.",
].join(" ");

function parseAgentStep(text: string): { tool?: string; input?: Record<string, any>; final?: string } | null {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  if (!raw) return null;
  const tryParse = (value: string) => {
    try { return JSON.parse(value); } catch { return null; }
  };
  let data = tryParse(raw);
  if (!data) {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start > -1 && end > start) data = tryParse(raw.slice(start, end + 1));
  }
  if (!data || typeof data !== "object") return null;
  if (typeof (data as any).final === "string") return { final: String((data as any).final) };
  const tool = String((data as any).tool || "");
  if (!tool) return null;
  const input = (data as any).input && typeof (data as any).input === "object" ? (data as any).input : {};
  return { tool, input };
}

async function runAgentTool(
  env: any,
  caller: any,
  deps: PublicApiDeps,
  tool: string,
  input: Record<string, any>,
): Promise<{ ok: boolean; text: string }> {
  const arg = (key: string, max = 4000) => String(input[key] == null ? "" : input[key]).slice(0, max).trim();
  try {
    if (tool === "now") {
      const now = new Date();
      return { ok: true, text: now.toISOString() + " · القاهرة: " + new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "full", timeStyle: "short" }).format(now) };
    }
    if (tool === "search.web") {
      const query = arg("query", 300) || arg("q", 300);
      if (!query) return { ok: false, text: "محتاج query." };
      const limit = Math.max(1, Math.min(8, Number(input.limit || 5)));
      const engine: any = await webSearch(query, limit);
      const rows = (engine && engine.results ? engine.results : []).slice(0, limit);
      if (!rows.length) return { ok: true, text: "مفيش نتائج للبحث: " + query };
      return { ok: true, text: rows.map((row: any, i: number) => (i + 1) + ") " + String(row.title || "") + "\n" + String(row.url || "") + "\n" + String(row.snippet || "")).join("\n\n") };
    }
    if (tool === "fetch_url") {
      const url = arg("url", 2000);
      if (!url) return { ok: false, text: "محتاج url." };
      const { response, text, ms } = await safeFetch(url);
      const title = stripHtml((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
      return { ok: response.ok, text: "الحالة: " + response.status + " · " + ms + " مللي\nالعنوان: " + (title || "بدون عنوان") + "\n\n" + stripHtml(text).slice(0, 3000) };
    }
    if (tool === "text.generate" || tool === "code.generate") {
      const prompt = arg("prompt", MAX_PROMPT);
      if (!prompt) return { ok: false, text: "محتاج prompt." };
      const pick = await pickToken(env, caller, "gemini");
      if (!pick || !pick.secret) return { ok: false, text: "مفيش مفتاح موديل على المنصة." };
      const system = tool === "code.generate"
        ? "اكتب الكود كامل وجاهز للتشغيل، من غير شرح طويل." + (arg("language", 20) ? " اللغة: " + arg("language", 20) + "." : "")
        : "";
      const out = await deps.callModel("gemini", pick.secret, { prompt, system, model: DEFAULT_MODEL.gemini, maxTokens: 1500 });
      return { ok: out.ok, text: String(out.text || out.message || "").slice(0, 4000) };
    }
    return { ok: false, text: "أداة مش معروفة: " + tool + ". المتاح: " + AGENT_TOOLS.join(" · ") };
  } catch (error: any) {
    return { ok: false, text: "الأداة وقعت: " + String((error && error.message) || error).slice(0, 200) };
  }
}

async function agentRoute(
  env: any,
  caller: any,
  deps: PublicApiDeps,
  opts: { task: string; context: string; maxSteps: number },
) {
  const pick = await pickToken(env, caller, "gemini");
  if (!pick || !pick.secret) {
    return fail(409, "no_key", "مفيش مفتاح Gemini على المنصة — الإيجنت محتاجه.");
  }
  const steps: Array<Record<string, unknown>> = [];
  let scratch = "المهمة: " + opts.task;
  if (opts.context) scratch += "\n\nسياق جاي مع المهمة:\n" + opts.context;
  let charsIn = scratch.length;
  let charsOut = 0;

  const ask = async (prompt: string) => {
    const out = await deps.callModel("gemini", pick.secret, {
      prompt,
      system: AGENT_SYSTEM,
      model: DEFAULT_MODEL.gemini,
      maxTokens: 1500,
    });
    charsIn += prompt.length;
    charsOut += String(out.text || "").length;
    return out;
  };

  for (let i = 0; i < opts.maxSteps; i++) {
    const answer = await ask(scratch);
    if (!answer.ok) {
      try { await recordUsage(env, pick, caller, { model: answer.model, charsIn, charsOut, ok: false }); } catch (error) { /* السجل مش حرج */ }
      return fail(502, "model_error", String(answer.message || "الموديل مردّش"), { step: i + 1 });
    }
    const step = parseAgentStep(answer.text);
    if (step && step.final) {
      try { await recordUsage(env, pick, caller, { model: answer.model, charsIn, charsOut, ok: true }); } catch (error) { /* السجل مش حرج */ }
      return { ok: true, result: step.final, steps, steps_used: steps.length, model: answer.model || DEFAULT_MODEL.gemini, chars: step.final.length };
    }
    if (!step || !step.tool) {
      /* الموديل رد بكلام عادي بدل JSON — نعتبره النتيجة بدل ما نلفّه في دايرة */
      const plain = String(answer.text || "").trim();
      try { await recordUsage(env, pick, caller, { model: answer.model, charsIn, charsOut, ok: Boolean(plain) }); } catch (error) { /* السجل مش حرج */ }
      if (!plain) return fail(502, "empty_answer", "الإيجنت مردّش بحاجة — جرّب مهمة أوضح.");
      return { ok: true, result: plain, steps, steps_used: steps.length, model: answer.model || DEFAULT_MODEL.gemini, chars: plain.length };
    }
    if (AGENT_TOOLS.indexOf(step.tool) === -1) {
      steps.push({ step: i + 1, tool: step.tool, ok: false, error: "أداة مش معروفة" });
      scratch += "\n\nالأداة «" + step.tool + "» مش موجودة. المتاح: " + AGENT_TOOLS.join(" · ") + " — اختار من المتاح.";
      continue;
    }
    const observation = await runAgentTool(env, caller, deps, step.tool, step.input || {});
    steps.push({ step: i + 1, tool: step.tool, input: step.input || {}, ok: observation.ok, chars: observation.text.length, preview: observation.text.slice(0, 300) });
    scratch += "\n\nنداء الأداة " + step.tool + " بالمدخلات " + JSON.stringify(step.input || {}) + " رجّع:\n" + observation.text.slice(0, 4000) +
      "\n\nكمّل: لو عندك النتيجة النهائية ارد بـ{\"final\":\"...\"}، ولو محتاج أداة تانية ارد بـ{\"tool\":...}.";
  }

  /* خلصت الخطوات — نطلب النتيجة النهائية من غير أدوات */
  const last = await ask(scratch + "\n\nادّي النتيجة النهائية دلوقتي في {\"final\":\"...\"} بس، من غير أي أداة.");
  const finalStep = last.ok ? parseAgentStep(last.text) : null;
  const result = String((finalStep && finalStep.final) || (last.ok ? last.text : "") || "").trim();
  try { await recordUsage(env, pick, caller, { model: last.model, charsIn, charsOut, ok: Boolean(result) }); } catch (error) { /* السجل مش حرج */ }
  if (!result) return fail(502, "no_result", "الإيجنت خلّص الخطوات من غير نتيجة — جرّب مهمة أصغر.", { steps });
  return { ok: true, result, steps, steps_used: steps.length, model: last.model || DEFAULT_MODEL.gemini, chars: result.length };
}

/* ---------------- طابور المهام ----------------
   نفس طابور المنصة (job_queue): المهمة بتتسجل وبتتنفّذ على الـcron كل
   دقيقة، وصاحب المفتاح بيقرا نتيجتها من GET /v1/jobs. */
const JOB_KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];

function callJobs(env: any, origin: string, ip: string, caller: any, body: Record<string, unknown>) {
  return jobsQueue(
    new Request(origin + "/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    env,
    { uid: caller.uid, ip },
  );
}

async function jobsEnqueue(env: any, caller: any, ip: string, origin: string, opts: { kind: string; url: string }) {
  const res = await callJobs(env, origin, ip, caller, { action: "enqueue", kind: opts.kind, params: { url: opts.url } });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) {
    const code = String((data && data.error) || "job_failed");
    const message = code === "bad_url"
      ? "الرابط مش صح — لازم يبدأ بـhttp أو https."
      : code === "unknown_kind"
        ? "نوع المهمة مش معروف. الأنواع: " + JOB_KINDS.join(" · ")
        : "المهمة ماتسجلتش (" + code + ").";
    return fail(res.status || 400, code, message, { kinds: JOB_KINDS });
  }
  const job = data.job || {};
  return {
    ok: true,
    job: {
      id: String(job.id || ""),
      kind: String(job.kind || opts.kind),
      status: String(job.status || "queued"),
      url: String((job.params && job.params.url) || opts.url),
      created_at: String(job.created_at || ""),
    },
    runs_in: "الطابور بيشتغل كل دقيقة — استعلم بـGET /v1/jobs?id=… بعد شوية",
  };
}

async function jobsList(env: any, caller: any, ip: string, origin: string, id: string) {
  const res = await callJobs(env, origin, ip, caller, { action: "list" });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) return fail(res.status || 502, "jobs_failed", "مش قادرين نقرا الطابور دلوقتي — جرّب تاني.");
  const rows: any[] = Array.isArray(data.jobs) ? data.jobs : [];
  const compact = rows.map((row) => ({
    id: String(row.id || ""),
    kind: String(row.kind || ""),
    status: String(row.status || ""),
    url: String((row.params && row.params.url) || ""),
    created_at: String(row.created_at || ""),
    finished_at: String(row.finished_at || ""),
    result: row.result ? String(row.result).slice(0, 4000) : "",
    error: row.error ? String(row.error).slice(0, 300) : "",
  }));
  if (id) {
    const one = compact.find((row) => row.id === id);
    if (!one) return fail(404, "not_found", "مفيش مهمة بالرقم ده على المفتاح ده.");
    return { ok: true, job: one };
  }
  return { ok: true, count: compact.length, jobs: compact.slice(0, 20), kinds: JOB_KINDS };
}

/* ---------------- الأتمتة (قراءة) ----------------
   الووركفلوهات وآخر التشغيلات. التشغيل من برّه لسه مقفول: الووركفلو
   بيكتب وينشر على حسابات صاحب المنصة، فمحتاج موافقته قبل ما يتفتح على مفتاح. */
function callAutomation(env: any, origin: string, ip: string, caller: any, body: Record<string, unknown>) {
  return automationEngine(
    new Request(origin + "/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    env,
    { uid: caller.uid, ip },
  );
}

async function automationRead(env: any, caller: any, ip: string, origin: string, runId: string) {
  if (runId) {
    const res = await callAutomation(env, origin, ip, caller, { action: "run_get", run_id: runId });
    const data: any = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) return fail(res.status || 404, "not_found", "مفيش تشغيل بالرقم ده على المفتاح ده.");
    const run = data.run || {};
    return {
      ok: true,
      run: {
        id: String(run.id || runId),
        workflow_id: String(run.workflow_id || ""),
        workflow_name: String(run.workflow_name || ""),
        status: String(run.status || ""),
        started_at: String(run.started_at || ""),
        finished_at: String(run.finished_at || ""),
        duration_ms: Number(run.duration_ms || 0),
        error: run.error ? String(run.error).slice(0, 300) : "",
        notes: Array.isArray(run.notes) ? run.notes.slice(0, 10) : [],
      },
    };
  }
  const [listRes, runsRes] = await Promise.all([
    callAutomation(env, origin, ip, caller, { action: "list" }),
    callAutomation(env, origin, ip, caller, { action: "runs", limit: 10 }),
  ]);
  const list: any = await listRes.json().catch(() => null);
  const runs: any = await runsRes.json().catch(() => null);
  if (!list || !list.ok) return fail(listRes.status || 502, "automation_failed", "مش قادرين نقرا الأتمتة دلوقتي — جرّب تاني.");
  const workflows = (Array.isArray(list.workflows) ? list.workflows : []).map((row: any) => ({
    id: String(row.id || ""),
    name: String(row.name || row.title || ""),
    nodes: Array.isArray(row.nodes) ? row.nodes.length : 0,
    enabled: Boolean(row.schedule && row.schedule.enabled),
    next_due_at: String((row.schedule && row.schedule.next_due_at) || ""),
    updated_at: String(row.updated_at || row.created_at || ""),
  }));
  const recent = ((runs && Array.isArray(runs.runs)) ? runs.runs : []).map((row: any) => ({
    id: String(row.id || ""),
    workflow_id: String(row.workflow_id || ""),
    workflow_name: String(row.workflow_name || ""),
    status: String(row.status || ""),
    started_at: String(row.started_at || ""),
    finished_at: String(row.finished_at || ""),
    duration_ms: Number(row.duration_ms || 0),
  }));
  return {
    ok: true,
    workflows,
    runs: recent,
    run_from_api: false,
    note: "التشغيل من برّه لسه مقفول — بيتفتح على المفتاح بعد موافقة صاحب المنصة، لأن الووركفلو بيكتب وينشر على حساباته.",
  };
}

export interface PublicApiDeps {
  callModel: (provider: string, key: string, opts: { prompt: string; system: string; model: string; maxTokens: number }) => Promise<{
    ok: boolean;
    status: number;
    message?: string;
    text: string;
    model: string;
  }>;
  ip: string;
}

export async function publicApiRoute(req: Request, env: any, exec: any, deps: PublicApiDeps): Promise<Response> {
  const url = new URL(req.url);
  const origin = url.origin;
  const parts = url.pathname.replace(/^\/+/, "").split("/");
  const sub = String(parts[1] || "").toLowerCase();

  if (req.method === "OPTIONS") return preflight();

  /* ---------- الحاجات اللي مالهاش مفتاح ---------- */
  if (!sub) {
    return json({
      ok: true,
      name: "Mr Youssef Platform API",
      version: API_VERSION,
      docs: origin + "/v1/docs",
      openapi: origin + "/v1/openapi.json",
      endpoints: ENDPOINTS.map((item) => ({ id: item.id, method: item.method, path: item.path, name: item.name })),
      not_ready: NOT_READY,
    });
  }
  if (sub === "docs") {
    return new Response(docsHtml(origin), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (sub === "openapi.json") return json(openapiDoc(origin));
  if (sub === "health") return json({ ok: true, worker: "core", api: API_VERSION, at: new Date().toISOString() });

  /* ---------- من هنا لازم مفتاح ---------- */
  const known = ENDPOINTS.find((item) => item.path === "/v1/" + sub);
  if (!known) return fail(404, "not_found", "المسار ده مش موجود. القايمة كلها على " + origin + "/v1");

  const found = await resolveCallerDetailed(req, env, exec);
  if (!found.caller) {
    if (found.lookup === "quota" || found.lookup === "failed") {
      return fail(503, "lookup_failed", "مش قادرين نقرا المفتاح دلوقتي — جرّب بعد شوية.", { retryable: true });
    }
    return fail(401, "bad_key", "المفتاح غلط أو مش موجود. هاته من صفحة التوكنات في المنصة.");
  }
  const caller = found.caller;

  const limited = await gate(env, sub, caller.uid);
  if (limited) return limited;

  let body: any = {};
  if (req.method === "POST") {
    try { body = (await readJson(req)) || {}; } catch { return fail(400, "bad_json", "الجسم مش JSON صالح."); }
  }
  const str = (value: unknown, max: number) => String(value == null ? "" : value).slice(0, max).trim();

  try {
    if (sub === "me") {
      return json(await meRoute(env, req, caller));
    }

    if (sub === "text" || sub === "code") {
      const prompt = str(body.prompt || body.q || body.question, MAX_PROMPT);
      if (!prompt) return fail(400, "prompt_required", "ابعت prompt فيه الطلب.");
      const maxTokens = Math.max(64, Math.min(4096, Number(body.max_tokens || (sub === "code" ? 2048 : 1024))));
      const system = sub === "code"
        ? str(body.system, 2000) + " اكتب الكود كامل وجاهز للتشغيل جوه بلوك واحد، من غير شرح طويل."
        : str(body.system, 2000);
      const out = await textRoute(env, caller, deps, {
        prompt,
        system,
        provider: str(body.provider, 30),
        model: str(body.model, 80),
        maxTokens,
      });
      if (out instanceof Response) return out;
      if (sub === "code") {
        const text = String(out.text || "");
        const fence = text.match(/```[a-zA-Z0-9+#-]*\n([\s\S]*?)```/);
        return json(Object.assign({}, out, {
          language: str(body.language, 20) || "",
          code: fence ? fence[1].trim() : text.trim(),
        }));
      }
      return json(out);
    }

    if (sub === "image") {
      const prompt = str(body.prompt, 2000);
      if (!prompt) return fail(400, "prompt_required", "ابعت prompt فيه وصف الصورة.");
      const out = await imageRoute(env, caller, deps, { prompt, model: str(body.model, 80) });
      if (out instanceof Response) return out;
      return json(out);
    }

    if (sub === "search") {
      const query = str(body.query || body.q, 300);
      if (!query) return fail(400, "query_required", "ابعت query فيه كلمة البحث.");
      const limit = Math.max(1, Math.min(8, Number(body.limit || 5)));
      const engine: any = await webSearch(query, limit);
      const results = (engine && engine.results ? engine.results : []).slice(0, limit).map((row: any) => ({
        title: String(row.title || ""),
        url: String(row.url || ""),
        snippet: String(row.snippet || ""),
      }));
      return json({ ok: true, query, count: results.length, results });
    }

    if (sub === "site") {
      const out = await siteRoute(env, caller, deps.ip, origin, { html: String(body.html || ""), slug: str(body.slug, 40) });
      if (out instanceof Response) return out;
      return json(out);
    }

    if (sub === "vision") {
      /* بيقبل data URL كامل، أو base64 خام في image_base64 */
      const raw = String(body.image || "").trim();
      const bare = String(body.image_base64 || "").replace(/\s+/g, "");
      const image = raw || (bare ? "data:image/png;base64," + bare : "");
      const out = await visionRoute(env, caller, { image, hint: str(body.hint || body.note, 400) });
      if (out instanceof Response) return out;
      return json(out);
    }

    if (sub === "agent") {
      const task = str(body.task || body.prompt || body.q, 4000);
      if (!task) return fail(400, "task_required", "ابعت task فيه المهمة اللي عايزها.");
      const maxSteps = Math.max(1, Math.min(AGENT_MAX_STEPS, Number(body.max_steps || 3)));
      const out = await agentRoute(env, caller, deps, { task, context: str(body.context || body.memory, 4000), maxSteps });
      if (out instanceof Response) return out;
      return json(out);
    }

    if (sub === "jobs") {
      if (req.method === "POST") {
        const kind = str(body.kind, 30);
        if (!kind) return fail(400, "kind_required", "ابعت kind: " + JOB_KINDS.join(" · "));
        const url = str(body.url || body.link, 2000);
        if (!url) return fail(400, "url_required", "ابعت url للصفحة أو الملف اللي المهمة تشتغل عليه.");
        const out = await jobsEnqueue(env, caller, deps.ip, origin, { kind, url });
        if (out instanceof Response) return out;
        return json(out);
      }
      const out = await jobsList(env, caller, deps.ip, origin, str(url.searchParams.get("id"), 200));
      if (out instanceof Response) return out;
      return json(out);
    }

    if (sub === "automation") {
      const out = await automationRead(env, caller, deps.ip, origin, str(url.searchParams.get("run"), 200));
      if (out instanceof Response) return out;
      return json(out);
    }

    return fail(404, "not_found", "المسار ده مش موجود.");
  } catch (error: any) {
    console.error("[v1] " + sub + ": " + String((error && error.message) || error));
    return fail(500, "server_error", "حصل خطأ على السيرفر — جرّب تاني.", { detail: String((error && error.message) || error).slice(0, 200) });
  }
}
