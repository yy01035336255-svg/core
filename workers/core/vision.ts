/* ============================================================
   /api/vision — صورة إلى كود
   ------------------------------------------------------------
   المستخدم بيرفع صورة (تصميم أو سكرين شوت)، والموديل بيرجّع ملف
   HTML واحد شغال (CSS وJS جواه) بيعمل نفس الشكل.

   قواعد ثابتة:
   ١) المفتاح على السيرفر بس — المتصفح مايشوفش أي مفتاح.
   ٢) حد يومي واضح لكل مستخدم، وعدّاد بيتقرا من غير ما يتزوّد (GET)،
      ولما يخلص الرد بيقول الحقيقة: «خلص حدك النهاردة» وامتى يرجع.
   ٣) سقف يومي للمنصة كلها عشان مفتاح المنصة المجاني مايتاكلش.
   ٤) الصورة مابتتخزّنش: بتتبعت للموديل وخلاص، مفيش نسخة على السيرفر.
   ٥) أي فشل بيرجع رسالة عربية مفهومة + هل ينفع يعيد المحاولة ولا لأ.
   ============================================================ */

import { json, preflight, readJson, clientIp } from "../_shared/http.ts";
import { hit, peek } from "../_shared/ratelimit.ts";
import { pickToken, recordUsage, resolveCallerDetailed } from "./tokens.ts";
import type { Caller } from "./tokens.ts";

export const VISION_LIMITS = {
  /* الحد اليومي لكل مستخدم — الرقم ده هو اللي بيظهر على الأداة */
  perUserPerDay: 20,
  /* سقف المنصة كلها في اليوم (مفتاح المنصة مجاني) */
  platformPerDay: 300,
  /* منع الطرق السريع: ٤ تحويلات في الدقيقة */
  perUserPerMinute: 4,
  /* أقصى حجم للصورة بعد التصغير على الجهاز */
  maxImageBytes: 4 * 1024 * 1024,
  maxHint: 400,
  maxTokens: 16384,
  timeoutMs: 75000,
};

/* بالترتيب: الأخف والأرخص مجانًا الأول، ولو مش متاح بننزل للي بعده */
export const VISION_MODELS = ["gemini-flash-lite-latest", "gemini-2.5-flash", "gemini-2.0-flash"];

export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];

export const VISION_SYSTEM = [
  "انت بتحوّل صورة تصميم أو سكرين شوت إلى كود HTML شغال.",
  "رجّع ملف HTML واحد بس: يبدأ بـ<!doctype html> وينتهي بـ</html>.",
  "CSS جوه <style> وJavaScript جوه <script> — مفيش ملفات خارجية ومفيش مكتبات من CDN ومفيش صور من النت.",
  "استخدم إيموجي أو SVG جوه الملف بدل أي صورة خارجية.",
  "قلّد التصميم زي ما هو: نفس الترتيب، نفس الألوان، نفس النصوص، نفس المسافات، ونفس المحاذاة.",
  "لو التصميم عربي اكتبه RTL وبالعربي زي ما هو مكتوب بالحرف.",
  "الأرقام كلها لاتينية (0-9) مش عربية-هندية.",
  "خلّيه موبايل أولاً ويشتغل على شاشة 360 بكسل.",
  "أي زرار أو لينك في التصميم لازم يشتغل فعلًا أو يتشال — مفيش عنصر بلا وظيفة.",
  "من غير أي شرح حوالين الكود ومن غير ```.",
].join(" ");

export function buildPrompt(hint?: string): string {
  const extra = String(hint || "").trim().slice(0, VISION_LIMITS.maxHint);
  const lines = [
    "حوّل الصورة دي لصفحة HTML واحدة كاملة بنفس الشكل.",
    "لازم تكون صفحة كاملة تشتغل لما تفتح لوحدها في المتصفح.",
  ];
  if (extra) lines.push("ملاحظة من صاحب التصميم لازم تلتزم بيها: " + extra);
  return lines.join("\n");
}

/* data:image/png;base64,.... → {mime, b64} */
export function parseDataUrl(value: unknown): { mime: string; b64: string } | null {
  /* المسافات وأسطر الجديدة جوه الـbase64 بتحصل من اللصق — بنشيلها قبل الفحص */
  const raw = String(value || "").replace(/\s+/g, "");
  if (!raw) return null;
  const match = raw.match(/^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mime = String(match[1]).toLowerCase();
  if (IMAGE_MIMES.indexOf(mime) === -1) return null;
  const b64 = match[2];
  if (!b64) return null;
  return { mime, b64 };
}

/* حجم الصورة الحقيقي من طول الـbase64 (تقريب كافٍ للحد) */
export function bytesOfBase64(b64: string): number {
  const clean = String(b64 || "").replace(/=+$/, "");
  return Math.floor((clean.length * 3) / 4);
}

/* الموديل بيرجّع ساعات ```html … ``` أو كلام قبل الكود — بناخد الملف بس */
export function extractCode(text: unknown): string {
  let out = String(text || "").trim();
  if (!out) return "";
  out = out.replace(/^```(?:html|HTML)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const lower = out.toLowerCase();
  const start = lower.indexOf("<!doctype");
  const startHtml = lower.indexOf("<html");
  let from = -1;
  if (start > -1) from = start;
  else if (startHtml > -1) from = startHtml;
  else {
    const any = out.indexOf("<");
    from = any > -1 ? any : -1;
  }
  if (from > 0) out = out.slice(from);
  const endTag = out.toLowerCase().lastIndexOf("</html>");
  if (endTag > -1) out = out.slice(0, endTag + 7);
  return out.trim();
}

export function isUsableCode(code: string): boolean {
  const value = String(code || "").toLowerCase();
  return value.length > 120 && value.indexOf("<html") > -1 && value.indexOf("</html>") > -1;
}

/* شكل العدّاد اللي بيرجع للصفحة */
export function limitView(count: number, limit: number, resetIn: number) {
  const used = Math.max(0, Math.min(limit, Number(count) || 0));
  return {
    limit,
    used,
    remaining: Math.max(0, limit - used),
    reset_in_seconds: Math.max(1, Math.round(Number(resetIn) || 1)),
  };
}

export function tooManyDaily(limit: number, resetIn: number): Response {
  const minutes = Math.max(1, Math.round(resetIn / 60));
  return json({
    error: "daily_limit",
    message: "خلص حدك اليومي: " + limit + " صورة في اليوم. بيرجع تاني بعد حوالي " + minutes + " دقيقة (12 بالليل UTC).",
    hint: "الحد بيتجدد لوحده — مفيش حاجة تعملها. لو مستعجل استنى المعاد أو جرّب بكرة.",
    retryable: true,
    limit,
    remaining: 0,
    reset_in_seconds: Math.round(resetIn),
  }, 429);
}

type VisionAnswer = { ok: boolean; status: number; message?: string; text: string; model: string; timedOut?: boolean };

async function callGeminiVision(
  key: string,
  model: string,
  mime: string,
  b64: string,
  prompt: string,
): Promise<VisionAnswer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VISION_LIMITS.timeoutMs);
  try {
    const payload: any = {
      contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }],
      systemInstruction: { parts: [{ text: VISION_SYSTEM }] },
      generationConfig: { temperature: 0.15, maxOutputTokens: VISION_LIMITS.maxTokens },
    };
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal },
    );
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || ("HTTP " + res.status);
      return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model };
    }
    const cand = data && data.candidates && data.candidates[0];
    const text = ((cand && cand.content && cand.content.parts) || [])
      .map((part: any) => String(part.text || ""))
      .join("");
    if (!text) {
      const why = String((cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || "empty");
      return { ok: false, status: 502, message: "رد فاضي من الموديل (" + why + ")", text: "", model };
    }
    return { ok: true, status: 200, text, model };
  } catch (error: any) {
    const aborted = !!(error && (error.name === "AbortError" || /abort/i.test(String(error.message || ""))));
    return {
      ok: false,
      status: aborted ? 504 : 0,
      timedOut: aborted,
      message: aborted ? "الموديل مردّش في الوقت المسموح" : "مفيش اتصال بالموديل",
      text: "",
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* موديل مش موجود / اسمه اتغير → نجرب اللي بعده بدل ما الطلب يفشل */
function shouldTryNextModel(answer: VisionAnswer): boolean {
  if (answer.ok) return false;
  if (answer.status === 404) return true;
  return /not found|is not supported|unsupported|does not exist|not available/i.test(String(answer.message || ""));
}

function describeFailure(answer: VisionAnswer) {
  const status = Number(answer.status) || 0;
  const raw = String(answer.message || "");
  if (status === 429) {
    return {
      message: "المزوّد رفض الطلب لأن الحد المجاني بتاعه خلص دلوقتي",
      hint: "استنى دقيقة وجرّب تاني — الحد بيرجع بسرعة.",
      retryable: true,
      httpStatus: 429,
    };
  }
  if (status === 401 || status === 403 || /api[\s_-]?key|permission|unauthorized|invalid authentication/i.test(raw)) {
    return {
      message: "مفتاح المنصة مرفوض من المزوّد",
      hint: "دي مش مشكلة في حسابك — لازم مفتاح Gemini يتظبط في المنصة.",
      retryable: false,
      httpStatus: 502,
    };
  }
  if (status === 400) {
    return {
      message: "الصورة مش مقروءة أو الموديل رفض الطلب",
      hint: "جرّب صورة أوضح أو أصغر (PNG أو JPG).",
      retryable: true,
      httpStatus: 400,
    };
  }
  if (status === 504) {
    return {
      message: "التصميم كبير والموديل أخد وقت أطول من المسموح",
      hint: "جرّب صورة أبسط أو أقل مساحة.",
      retryable: true,
      httpStatus: 504,
    };
  }
  return {
    message: "التحويل ماحصلش — الموديل رجع خطأ",
    hint: "جرّب تاني. لو اتكرر، قول لمستر يوسف.",
    retryable: true,
    httpStatus: 502,
  };
}

function callerOf(caller: Caller) {
  return { uid: caller.uid, email: caller.email, kind: caller.kind };
}

export async function visionRoute(req: Request, env: any, exec?: any): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "GET" && req.method !== "POST") {
    return json({ error: "method_not_allowed", hint: "المسار ده بياخد GET أو POST بس" }, 405);
  }

  const found = await resolveCallerDetailed(req, env, exec);
  if (found.lookup === "quota") {
    return json({
      error: "quota_exhausted",
      message: "الحد اليومي لقراءة قاعدة البيانات خلص — مش قادرين نتحقق من حسابك دلوقتي.",
      hint: "بيرجع حوالي ١٠ الصبح بتوقيت القاهرة. دي مش مشكلة في حسابك.",
      retryable: true,
    }, 503);
  }
  if (found.lookup === "failed") {
    return json({
      error: "auth_lookup_failed",
      message: "مش قادرين نقرا حسابك دلوقتي — جرّب تاني بعد شوية.",
      retryable: true,
    }, 503);
  }
  const caller = found.caller;
  if (!caller) return json({ error: "sign_in_required", message: "سجّل دخولك الأول عشان تستخدم الأداة." }, 401);
  if (caller.emailVerified !== true) {
    return json({ error: "email_not_verified", message: "الإيميل بتاع الحساب مش متأكَّد — أكّده الأول." }, 403);
  }

  const ip = clientIp(req);
  const userDay = await peek(env, { scope: "vision_day", id: caller.uid, windowSec: 86400, max: VISION_LIMITS.perUserPerDay });

  /* GET: عدّاد بس — من غير أي استهلاك */
  if (req.method === "GET") {
    const platform = await peek(env, { scope: "vision_platform", id: "all", windowSec: 86400, max: VISION_LIMITS.platformPerDay });
    return json({
      ok: true,
      limit: VISION_LIMITS.perUserPerDay,
      used: userDay.count,
      remaining: Math.max(0, VISION_LIMITS.perUserPerDay - userDay.count),
      reset_in_seconds: userDay.retryAfter,
      platform_remaining: Math.max(0, VISION_LIMITS.platformPerDay - platform.count),
      models: VISION_MODELS,
    });
  }

  const body = await readJson(req);
  const image = parseDataUrl(body.image);
  if (!image) {
    return json({
      error: "bad_image",
      message: "الملف اللي وصل مش صورة PNG أو JPG أو WEBP.",
      hint: "ارفع صورة تانية (سكرين شوت أو تصميم) وجرّب.",
    }, 400);
  }
  const bytes = bytesOfBase64(image.b64);
  if (bytes > VISION_LIMITS.maxImageBytes) {
    return json({
      error: "image_too_large",
      message: "الصورة كبيرة أوي — أقصى حجم 4 ميجا.",
      hint: "صغّرها شوية وجرّب تاني.",
      max_bytes: VISION_LIMITS.maxImageBytes,
    }, 413);
  }

  /* الحد اليومي: بنقوله الحقيقة قبل ما نصرف أي حاجة */
  if (userDay.count >= VISION_LIMITS.perUserPerDay) return tooManyDaily(VISION_LIMITS.perUserPerDay, userDay.retryAfter);

  const platform = await peek(env, { scope: "vision_platform", id: "all", windowSec: 86400, max: VISION_LIMITS.platformPerDay });
  if (platform.count >= VISION_LIMITS.platformPerDay) {
    return json({
      error: "platform_limit",
      message: "الحد اليومي المجاني للأداة على مستوى المنصة خلص.",
      hint: "بيرجع بكرة لوحده. مفيش حاجة تدفعها.",
      retryable: true,
      reset_in_seconds: platform.retryAfter,
    }, 503);
  }

  const burst = await hit(env, { scope: "vision_min", id: caller.uid + ":" + ip, windowSec: 60, max: VISION_LIMITS.perUserPerMinute });
  if (!burst.allowed) {
    return json({
      error: "too_fast",
      message: "بتبعت أسرع من اللازم — استنى شوية بين كل صورة والتانية.",
      hint: "الأداة بتقبل ٤ تحويلات في الدقيقة.",
      retryable: true,
      retry_after: burst.retryAfter,
    }, 429);
  }

  const pick = await pickToken(env, caller, "gemini");
  if (!pick) {
    return json({
      error: "no_token",
      message: "مفيش مفتاح Gemini في المنصة دلوقتي.",
      hint: "ضيفه من صفحة المفاتيح، وبعدها الأداة تشتغل.",
    }, 409);
  }

  const prompt = buildPrompt(body.hint);
  let answer: VisionAnswer = { ok: false, status: 0, text: "", model: VISION_MODELS[0] };
  let tried = 0;
  for (const model of VISION_MODELS) {
    answer = await callGeminiVision(pick.secret, model, image.mime, image.b64, prompt);
    tried += 1;
    if (answer.ok || !shouldTryNextModel(answer)) break;
  }

  const code = answer.ok ? extractCode(answer.text) : "";
  const ok = answer.ok && isUsableCode(code);

  await recordUsage(env, pick, caller, {
    model: answer.model,
    charsIn: prompt.length + Math.round(bytes / 4),
    charsOut: code.length,
    ok,
  });

  if (!ok) {
    if (answer.ok && !isUsableCode(code)) {
      return json({
        error: "bad_output",
        message: "الموديل رجع كود مش كامل — مفيش صفحة تشتغل.",
        hint: "جرّب تاني أو صوّر التصميم أوضح.",
        retryable: true,
      }, 502);
    }
    const fail = describeFailure(answer);
    return json({
      error: "model_error",
      status: answer.status,
      message: fail.message,
      hint: fail.hint,
      retryable: fail.retryable,
      attempts: tried,
    }, fail.httpStatus);
  }

  /* بنعدّ التحويل الناجح بس — الفشل ماياكلش من حد المستخدم */
  const after = await hit(env, { scope: "vision_day", id: caller.uid, windowSec: 86400, max: VISION_LIMITS.perUserPerDay });
  await hit(env, { scope: "vision_platform", id: "all", windowSec: 86400, max: VISION_LIMITS.platformPerDay });

  return json(Object.assign({
    ok: true,
    code,
    model: answer.model,
    bytes_in: bytes,
  }, limitView(after.count, VISION_LIMITS.perUserPerDay, after.retryAfter)));
}
