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
import { resolveCallerDetailed, pickToken, recordUsage, callerKeyScopes } from "./tokens.ts";

export const API_VERSION = "1.0.0";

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
  { id: "vision.to-code", name: "صورة ← كود", why: "شغّال جوه المنصة بجلسة صاحبها (/api/vision)، ولسه مش على المفتاح — محتاج ربط المفتاح بحد يومي لكل صاحب مفتاح." },
  { id: "automation.run", name: "تشغيل أتمتة", why: "محرّك الأتمتة شغّال جوه اللوحة، ونداؤه من برّه محتاج جلسة صاحبها مش مفتاح API." },
  { id: "jobs.queue", name: "طابور المهام", why: "الطابور شغّال على cron جوه الـworker، ومفيش مسار عام لإنشاء مهمة من برّه لسه." },
  { id: "social.publish", name: "النشر على السوشيال", why: "شغّال بحساب صاحب المنصة وبجلسة، ومحتاج مراجعة قبل ما يتفتح على مفتاح." },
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
<p class="lead">واجهة واحدة لكل اللي شغّال فعلاً في المنصة: نص، كود، صورة، بحث، ونشر مواقع. تقدر تضيفها في أي منصة ذكاء اصطناعي تانية — بمفتاح واحد.</p>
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

    return fail(404, "not_found", "المسار ده مش موجود.");
  } catch (error: any) {
    console.error("[v1] " + sub + ": " + String((error && error.message) || error));
    return fail(500, "server_error", "حصل خطأ على السيرفر — جرّب تاني.", { detail: String((error && error.message) || error).slice(0, 200) });
  }
}
