/* ============================================================
   خزنة التوكنات — كل عضو بتوكنه، والإذن دايم، والاستهلاك على صاحبه
   ------------------------------------------------------------
   اللي بيعمله الملف ده:
   ١) خزنة على السيرفر: كل توكن متخزن مشفّر (AES-GCM بمفتاح الـWorker)
      ومربوط بصاحبه. الصفحة بتشوف آخر ٤ حروف بس — ولا أي مفتاح كامل.
   ٢) إذن متبادل: صاحب التوكن يشوف مين طالب إيه، ويوافق مرة واحدة دايمة.
   ٣) بعد الموافقة بيتولّد توكن وصول (pk_…) تلقائي، والقديم بيتلغي.
      التوكن بيتعرض مرة واحدة وقت التوليد، والسيرفر بيحفظ هاش بس.
   ٤) كل نداء موديل بيتسجل على صاحب التوكن (bill_to) مش على المنصة.
   ٥) عضو مش صاحب المنصة بيشتغل بتوكن الوصول ده من غير جلسة فايربيس.

   قواعد ثابتة:
   • أي سرّ بيتخزن مشفّر ومابيرجعش في أي رد ولا أي صفحة.
   • توكن الوصول بيتحفظ هاش بس (SHA-256) — مفيش نسخة صالحة على السيرفر.
   • الموافقة على إذن مش بتتاخد من العضو نفسه: صاحب التوكن بس هو اللي يوافق.
   • الإلغاء فوري: أي توكن أو إذن ملغي بيترفض في النداء اللي بعده.
   ============================================================ */

import { addTokenUsage } from "../_shared/usage-tokens.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { putDoc, queryEq, nowISO, docIdOf, patchFields } from "../_shared/db.ts";
import { json, preflight, readJson } from "../_shared/http.ts";
import { verifyFirebaseIdToken } from "../_shared/auth.ts";
import { SERVICE_UIDS } from "./service-uids.ts";
import { seal, unseal } from "./permissions.ts";
import {
  PROVIDERS,
  providerOf,
  newAccessToken,
  tokenHint,
  isAccessTokenShape,
  summarize,
  nameFromEmail,
  isDeviceTokenShape,
  modelAccessDecision,
  newDeviceToken,
  toolForPath,
  parseScopes,
  ALL_SCOPES,
  scopeAllows,
  scopeLabel,
  deviceView,
  deviceState,
  expiryFromDays,
  isDurationDays,
  denyMessage,
  TOOLS,
  DURATIONS,
} from "./token-core.ts";

const MEMBERS = "tv_members";
const TOKENS = "tv_tokens";
const GRANTS = "tv_grants";
const ACCESS = "tv_access";
const USAGE = "tv_usage";
const PROJECTS = "tv_projects";
/* توكنات الأجهزة: كل جهاز/حساب بتوكنه، وسجل كل نداء على حدة */
const DEVICES = "tv_devices";
const CALLS = "tv_calls";

/* التوكن اللي على السيرفر نفسه (مش في الخزنة) بيتسجل باسم صاحب المنصة */
export const PLATFORM_TOKEN = "platform:gemini";

export interface Caller {
  uid: string;
  email: string;
  name: string;
  /* member = جلسة فايربيس، access = توكن وصول pk_…، device = توكن جهاز dt_… */
  kind: "member" | "access" | "device";
  /* email_verified من التوكن نفسه (مش من الـbody). توكنات الوصول pk_… بتتولد
     بموافقة المالك ومش مربوطة بإيميل، فبتتحسب متحقّقة. */
  emailVerified: boolean;
  accessId?: string;
}

function ownerEmail(env: any): string {
  return String((env && env.OWNER_EMAIL) || "").toLowerCase();
}

/* ------------------------------------------------------------------ */
/* أدوات صغيرة                                                        */
/* ------------------------------------------------------------------ */

function randomId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return prefix + out;
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

async function readDoc(env: any, coll: string, id: string): Promise<any | null> {
  try {
    const doc = await fsJson(env, "/" + coll + "/" + docIdOf(id));
    return doc ? docToRow(doc) : null;
  } catch {
    return null;
  }
}

/* نسخة من readDoc بتبلّغ عن الفشل بدل ما تبلعه: «مفيش مستند» غير «مش قادر
   أقرا». الـ404 بس هي اللي بتتحول لـnull، وأي عطل تاني بيطلع لفوق. */
async function readDocStrict(env: any, coll: string, id: string): Promise<any | null> {
  try {
    const doc = await fsJson(env, "/" + coll + "/" + docIdOf(id));
    return doc ? docToRow(doc) : null;
  } catch (error) {
    /* الحالة الرقمية مش نص الرسالة: «firestore_404» مش فيها 404 ككلمة مستقلة،
       فمطابقة النص كانت بتحوّل كل مستند مش موجود لفشل قراءة. */
    if (Number((error && (error as any).status) || 0) === 404) return null;
    throw error;
  }
}

async function listAll(env: any, coll: string): Promise<any[]> {
  try {
    const body = await fsJson(env, "/" + coll + "?pageSize=300");
    const docs = (body && body.documents) || [];
    return docs.map((doc: any) => docToRow(doc));
  } catch {
    return [];
  }
}

async function writeDoc(env: any, coll: string, id: string, row: Record<string, unknown>): Promise<void> {
  const next: Record<string, unknown> = Object.assign({}, row);
  delete next.id;
  await putDoc(env, coll, docIdOf(id), next);
}

/* زوّد استخدام التوكن مرة واحدة: uses + last_used_at (تحديث جزئي، مش استبدال) */
async function bumpAccessUse(env: any, row: any): Promise<void> {
  try {
    const id = String(row.token_id || row.id || "");
    if (!id) return;
    await patchFields(env, ACCESS, docIdOf(id), {
      uses: Number(row.uses || 0) + 1,
      last_used_at: nowISO(),
    });
  } catch (error) {
    console.error("[tokens] usage bump failed", String((error && (error as any).message) || error).slice(0, 200));
  }
}

function bearerOf(req: Request): string {
  return (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

/* ---------- صلاحيات المفتاح اللي بينده دلوقتي ----------
   بتُستخدم في /v1/me: التوكن يقرا نوعه وصلاحياته من غير ما يرجّع أي سرّ.
   توكن الجهاز = صلاحياته المسجّلة وقت التوليد، وتوكن الوصول = كل الأدوات. */
export async function callerKeyScopes(
  env: any,
  req: Request,
): Promise<{ label: string; scopes: string[]; expires_at: string; kind: string }> {
  const bearer = bearerOf(req);
  if (!bearer) return { label: "", scopes: [], expires_at: "", kind: "none" };
  if (isDeviceTokenShape(bearer)) {
    const found = await resolveDeviceRow(env, bearer);
    const row: any = found.row || null;
    if (!row) return { label: "", scopes: [], expires_at: "", kind: "device" };
    return {
      label: String(row.label || ""),
      scopes: Array.isArray(row.scopes) ? row.scopes.map((value: unknown) => String(value || "")) : [],
      expires_at: String(row.expires_at || ""),
      kind: "device",
    };
  }
  if (isAccessTokenShape(bearer)) {
    return { label: "توكن وصول", scopes: [ALL_SCOPES], expires_at: "", kind: "access" };
  }
  return { label: "", scopes: [], expires_at: "", kind: "none" };
}

/* معرّف فهرس التوكن: h_ + أول ٦٠ حرف من الـhash */
function accessIndexId(hash: string): string {
  return "h_" + String(hash || "").slice(0, 60);
}

/* ------------------------------------------------------------------ */
/* كاش قصير لتوكنات الوصول                                            */
/* ------------------------------------------------------------------ */
/* كل نداء كان بيقرا التوكن من فايربيس. فايربيس بقى يحدّ مننا (429)،
   فالقراءة المتكررة لنفس التوكن في نفس الـisolate مش مستاهلة.
   الأمان: الإلغاء بيمسح المدخل فورًا (forgetAccessToken)، فأقصى عمر ٥ دقايق
   مش بيخلي توكن ملغي يشتغل — الإلغاء بيوصل قبل الـTTL. والحجم محدود (٥٠٠)
   عشان الذاكرة ما تتضخمش. */
const ACCESS_CACHE_TTL_MS = 5 * 60 * 1000;
const ACCESS_CACHE_MAX = 500;
const accessCache = new Map<string, { caller: Caller; expires: number }>();

function accessCacheGet(hash: string): Caller | null {
  const hit = accessCache.get(hash);
  if (!hit) return null;
  if (hit.expires <= Date.now()) {
    accessCache.delete(hash);
    return null;
  }
  /* نحرّكه لآخر الطابور عشان الأكثر استخدامًا يفضل */
  accessCache.delete(hash);
  accessCache.set(hash, hit);
  return hit.caller;
}

function accessCacheSet(hash: string, caller: Caller): void {
  if (accessCache.size >= ACCESS_CACHE_MAX) {
    const oldest = accessCache.keys().next();
    if (!oldest.done) accessCache.delete(oldest.value);
  }
  accessCache.set(hash, { caller, expires: Date.now() + ACCESS_CACHE_TTL_MS });
}

/* إلغاء فوري من الذاكرة — بينده عليه مسار الإلغاء عشان التوكن الملغي
   ما يستناش الـTTL */
export function forgetAccessToken(hash: string): void {
  accessCache.delete(hash);
}

/* ------------------------------------------------------------------ */
/* توكنات الأجهزة — dt_…                                              */
/* ------------------------------------------------------------------ */
/* كل جهاز/حساب بتوكنه، وإذنه محدّد (أدوات + مدة) وبيتشال في أي وقت.
   قواعد ثابتة:
   • السيرفر بيحفظ هاش SHA-256 بس. مفيش نسخة صالحة على السيرفر، ومفيش
     رد بيرجّع التوكن كامل غير رد التوليد الأول (مرة واحدة).
   • التوكن المنتهي أو الملغي بيرجع 401 قبل أي بوابة — مش بيوصل لمسارات
     المنصة أصلًا (beginDeviceCall بتشتغل في أول handleFetch).
   • كل نداء بيتسجل في tv_calls: مين، إمتى، أنهي أداة، نجح ولا لأ. */

/* معرّف فهرس الجهاز: d_ + أول ٦٠ حرف من الهاش — قراءة واحدة بالـid */
function deviceIndexId(hash: string): string {
  return "d_" + String(hash || "").slice(0, 60);
}

/* التوكن اللي في الهيدر ← صف الجهاز، أو سبب الرفض. مفيش كاش عن قصد:
   الإلغاء والانتهاء لازم يبانوا في النداء اللي بعده على طول. */
export async function resolveDeviceRow(
  env: any,
  bearer: string,
): Promise<{ row: any | null; error: "invalid" | "revoked" | "expired" | "failed" | null }> {
  const hash = await sha256(String(bearer || "").trim());
  let row: any = null;
  try {
    row = await readDocStrict(env, DEVICES, deviceIndexId(hash));
    if (!row) {
      const rows = await queryEq(env, DEVICES, "hash", hash, { limit: 5 });
      row = rows.find((item) => item && item.hash === hash) || null;
    }
  } catch (error) {
    console.error("[tokens] device lookup failed", String((error && (error as any).message) || error).slice(0, 240));
    return { row: null, error: "failed" };
  }
  if (!row) return { row: null, error: "invalid" };
  const state = deviceState(row);
  if (state === "revoked") return { row, error: "revoked" };
  if (state === "expired") return { row, error: "expired" };
  return { row, error: null };
}

export interface DeviceCall {
  deviceId: string;
  uid: string;
  email: string;
  name: string;
  label: string;
  hint: string;
  tool: string;
  method: string;
  path: string;
  startedAt: number;
}

/* تسجيل نداء — نجح أو فشل. مش حرج للرد نفسه، بس بنستناه عشان السجل
   يبقى حقيقي مش وعد. */
async function recordCall(env: any, call: Record<string, any>): Promise<void> {
  const at = String(call.at || nowISO());
  const id = "cl_" + at.replace(/[^0-9]/g, "").slice(0, 14) + "_" + randomId("");
  try {
    await writeDoc(env, CALLS, id, Object.assign({}, call, { at }));
  } catch (error) {
    console.error("[tokens] call log failed", String((error && (error as any).message) || error).slice(0, 200));
  }
}

/* تسجيل المحاولات المجهولة: توكن غلط بيتكرر كتير = كتابة كتير على فايربيس.
   بنسجل محاولة واحدة كل دقيقة لكل IP — السجل يفضل موجود من غير ما حد
   يقدر يحرق الحد اليومي بتوكنات وهمية. */
const invalidLog = new Map<string, number>();
function shouldLogInvalid(req: Request): boolean {
  const ip = String(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "?").split(",")[0].trim();
  const now = Date.now();
  const last = invalidLog.get(ip) || 0;
  if (now - last < 60 * 1000) return false;
  if (invalidLog.size > 500) invalidLog.clear();
  invalidLog.set(ip, now);
  return true;
}

/* بوابة توكنات الأجهزة — بتشتغل قبل أي حاجة تانية في الراوتر.
   مفيش توكن جهاز = مفيش شغل هنا (الطلب بيكمل زي ما هو). */
export async function beginDeviceCall(
  req: Request,
  env: any,
  url: URL,
): Promise<{ response?: Response; call?: DeviceCall }> {
  if (req.method === "OPTIONS") return {};
  const bearer = bearerOf(req);
  if (!isDeviceTokenShape(bearer)) return {};

  const method = String(req.method || "GET").toUpperCase();
  const path = url.pathname;
  const presented = tokenHint(bearer);

  const found = await resolveDeviceRow(env, bearer);
  if (!found.row) {
    const code = found.error === "failed" ? "lookup_failed" : "invalid";
    if (found.error === "failed" || shouldLogInvalid(req)) {
      await recordCall(env, {
        uid: "", email: "", device_id: "", device_label: "", hint: presented,
        tool: "", method, path, status: 401, ok: false, reason: code,
      });
    }
    return {
      response: json({
        error: code === "lookup_failed" ? "token_lookup_failed" : "token_invalid",
        message: code === "lookup_failed" ? "مش قادرين نقرا التوكن دلوقتي — جرّب تاني بعد شوية." : denyMessage("invalid"),
        retryable: code === "lookup_failed",
      }, code === "lookup_failed" ? 503 : 401),
    };
  }

  const row = found.row;
  if (found.error === "revoked" || found.error === "expired") {
    await recordCall(env, {
      uid: String(row.uid || ""), email: String(row.email || ""),
      device_id: String(row.device_id || row.id || ""), device_label: String(row.label || ""),
      hint: String(row.hint || presented), tool: "", method, path, status: 401, ok: false, reason: found.error,
    });
    return {
      response: json({ error: "token_" + found.error, message: denyMessage(found.error), device: String(row.label || "") }, 401),
    };
  }

  /* الأداة من المسار: مسار مش في السجل = مفيش أداة = مفيش تنفيذ */
  const tool = toolForPath(method, path);
  if (!tool) {
    await recordCall(env, {
      uid: String(row.uid || ""), email: String(row.email || ""),
      device_id: String(row.device_id || row.id || ""), device_label: String(row.label || ""),
      hint: String(row.hint || ""), tool: "", method, path, status: 404, ok: false, reason: "tool_not_found",
    });
    return {
      response: json({
        error: "tool_not_found",
        message: "المسار ده مش أداة متاحة لتوكنات الأجهزة.",
        tools: TOOLS.map((item) => item.id),
      }, 404),
    };
  }

  if (!scopeAllows(row.scopes, tool.id)) {
    await recordCall(env, {
      uid: String(row.uid || ""), email: String(row.email || ""),
      device_id: String(row.device_id || row.id || ""), device_label: String(row.label || ""),
      hint: String(row.hint || ""), tool: tool.id, method, path, status: 403, ok: false, reason: "scope_denied",
    });
    return {
      response: json({
        error: "scope_denied",
        message: "التوكن ده مش مسموح له بالأداة «" + tool.name + "». صلاحياته: " + scopeLabel(row.scopes) + ".",
        need: tool.id,
        scopes: Array.isArray(row.scopes) ? row.scopes : [],
      }, 403),
    };
  }

  return {
    call: {
      deviceId: String(row.device_id || row.id || ""),
      uid: String(row.uid || ""),
      email: String(row.email || ""),
      name: String(row.name || nameFromEmail(row.email)),
      label: String(row.label || ""),
      hint: String(row.hint || ""),
      tool: tool.id,
      method,
      path,
      startedAt: Date.now(),
    },
  };
}

/* آخر البوابة: تسجيل النداء بعد ما ينفّذ، وعدّاد التوكن */
export async function endDeviceCall(env: any, call: DeviceCall, status: number): Promise<void> {
  const at = nowISO();
  await recordCall(env, {
    uid: call.uid,
    email: call.email,
    name: call.name,
    device_id: call.deviceId,
    device_label: call.label,
    hint: call.hint,
    tool: call.tool,
    method: call.method,
    path: call.path,
    status,
    ok: status < 400,
    ms: Math.max(0, Date.now() - call.startedAt),
    at,
  });
  if (!call.deviceId) return;
  try {
    const row = await readDoc(env, DEVICES, call.deviceId);
    if (!row) return;
    const patch = { uses: Number(row.uses || 0) + 1, last_used_at: at };
    await patchFields(env, DEVICES, call.deviceId, patch);
    const hash = String(row.hash || "");
    if (hash) await patchFields(env, DEVICES, deviceIndexId(hash), patch);
  } catch (error) {
    console.error("[tokens] device counter failed", String((error && (error as any).message) || error).slice(0, 200));
  }
}

/* توليد توكن جهاز: بيرجع التوكن الكامل مرة واحدة بس — اللي بيتخزن هاش */
export async function issueDeviceToken(
  env: any,
  person: { uid: string; email: string; name?: string },
  input: { label: string; scopes: string[]; days: number },
): Promise<{ token: string; device: Record<string, any> }> {
  const token = newDeviceToken();
  const hash = await sha256(token);
  const id = randomId("dv");
  const at = nowISO();
  const row: Record<string, unknown> = {
    device_id: id,
    uid: person.uid,
    email: person.email || "",
    name: person.name || nameFromEmail(person.email),
    label: input.label,
    scopes: input.scopes,
    hash,
    prefix: token.slice(0, 9),
    hint: tokenHint(token),
    status: "active",
    expires_at: expiryFromDays(input.days),
    created_at: at,
    created_by: person.uid,
    uses: 0,
    last_used_at: "",
  };
  await writeDoc(env, DEVICES, id, row);
  /* فهرس بالهاش: التحقق قراءة واحدة بالـid، مش استعلام */
  await writeDoc(env, DEVICES, deviceIndexId(hash), Object.assign({}, row, { id: deviceIndexId(hash) }));

  /* بلاش نسلم توكن ميت */
  const check = await readDocStrict(env, DEVICES, deviceIndexId(hash)).catch(() => null);
  if (!check || String(check.status || "") !== "active") throw new Error("تعذّر تثبيت توكن الجهاز على السيرفر");
  return { token, device: deviceView(row) };
}

/* إلغاء فوري: الصف والفهرس — ومفيش كاش، فالنداء اللي بعده بيرجع 401 */
export async function revokeDeviceToken(env: any, row: any, reason: string): Promise<void> {
  const id = String(row.device_id || row.id || "");
  const patch = { status: "revoked", revoked_at: nowISO(), revoked_reason: reason };
  if (id) await patchFields(env, DEVICES, id, patch);
  const hash = String(row.hash || "");
  if (hash) await patchFields(env, DEVICES, deviceIndexId(hash), patch);
}

/* ------------------------------------------------------------------ */
/* مين اللي بينده؟                                                    */
/* ------------------------------------------------------------------ */

/* نتيجة قراءة التوكن: توكن شغال، أو مفيش توكن خالص، أو **مش قادرين نقرا**
   (فشل قراءة من قاعدة البيانات). التالت مش «مش مسجل دخول» — كان بيتقال
   كده وده بيضلّل: المستخدم يشوف «سجّل الدخول» وهو مسجل، والتوكن سليم.
   (اتشاف ٢٩/١٢: نفس التوكن رجّع ok مرة وبعدها 401 sign_in_required.) */
/* quota = الحد اليومي لفايربيس خلص — حالة مختلفة عن «قراءة فشلت» لأنها
   مش عطل لحظي ومش ذنب المستخدم. لازم تبان على حقيقتها في الرد. */
export type CallerLookup = { caller: Caller | null; lookup: "ok" | "none" | "failed" | "quota"; reason?: "invalid" | "revoked" | "expired" };

function isQuotaError(error: any): boolean {
  if (!error) return false;
  if (Number(error.status || 0) === 429) return true;
  if (String(error.code || "") === "quota_exhausted") return true;
  return /quota_exhausted/i.test(String(error.message || ""));
}

export async function resolveCallerDetailed(req: Request, env: any, ctx?: any): Promise<CallerLookup> {
  const bearer = bearerOf(req);
  if (!bearer) return { caller: null, lookup: "none" };

  /* ---------- توكن جهاز dt_… ----------
     البوابة (beginDeviceCall) بتكون تحققت من الشكل والصلاحية قبل كده؛
     النداء هنا بيدي هوية للنداء اللي بيستخدم الخزنة (اختيار المفتاح). */
  if (isDeviceTokenShape(bearer)) {
    const found = await resolveDeviceRow(env, bearer);
    if (!found.row || found.error) {
      return {
        caller: null,
        lookup: found.error === "failed" ? "failed" : "none",
        reason: (found.error || "invalid") as "invalid" | "revoked" | "expired",
      };
    }
    const row = found.row;
    const deviceCaller: Caller = {
      uid: String(row.uid || ""),
      email: String(row.email || ""),
      name: String(row.name || nameFromEmail(row.email)),
      kind: "device",
      emailVerified: true,
      accessId: String(row.device_id || row.id || ""),
    };
    return { lookup: "ok", caller: deviceCaller };
  }

  if (isAccessTokenShape(bearer)) {
    const hash = await sha256(bearer.trim());
    /* لو التوكن مقروء قبل كده في نفس الـisolate ومعدّاش ٥ دقايق، مش محتاجين فايربيس */
    const cached = accessCacheGet(hash);
    if (cached) return { caller: cached, lookup: "ok" };
    let rows: any[] = [];
    let readReason: "" | "failed" | "quota" = "";
    try {
      rows = await queryEq(env, ACCESS, "hash", hash, { limit: 5 });
    } catch (error) {
      readReason = isQuotaError(error) ? "quota" : "failed";
      /* ما نبلعش السبب: بيتسجل عشان يتشخص من لوج الـworker */
      console.error("[tokens] access lookup failed", String((error && (error as any).message) || error).slice(0, 240));
    }
    let row = rows.find((item) => item && item.status === "active");
    /* الاستعلام ممكن يفشل أو يرجع فاضي — بنقرا فهرس المستند مباشرة بالـid */
    if (!row) {
      try {
        const direct = await readDocStrict(env, ACCESS, accessIndexId(hash));
        if (direct && direct.status === "active" && direct.uid) row = direct;
        readReason = "";
      } catch (error) {
        readReason = isQuotaError(error) ? "quota" : "failed";
        console.error("[tokens] access index read failed", String((error && (error as any).message) || error).slice(0, 240));
      }
    }
    if (!row || !row.uid) return { caller: null, lookup: readReason || "none" };
    /* عدّاد التوكن: كتابة واحدة خفيفة، من غير ما النداء يستناها.
       بقت مرة كل ٦٠ ثانية (مع القراءة) بدل كل نداء. */
    const bump = bumpAccessUse(env, row);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(bump);
    else await bump;
    const found: Caller = {
      uid: String(row.uid),
      email: String(row.email || ""),
      name: String(row.name || nameFromEmail(row.email)),
      kind: "access",
      /* توكن وصول صادر بموافقة المالك: مش مربوط بإيميل، فمفيش إيميل يتفحص */
      emailVerified: true,
      accessId: String(row.id || ""),
    };
    accessCacheSet(hash, found);
    return { lookup: "ok", caller: found };
  }

  try {
    const user = await verifyFirebaseIdToken(bearer, env.FIREBASE_PROJECT_ID);
    return {
      lookup: "ok",
      caller: {
        uid: user.uid,
        email: user.email,
        name: nameFromEmail(user.email),
        kind: "member",
        emailVerified: user.emailVerified === true,
      },
    };
  } catch {
    return { caller: null, lookup: "none" };
  }
}

/* بوابة العضوية: مين يحق له يستخدم /api/model/generate.
   الحالات الواضحة (توكن وصول، صاحب المنصة، حساب خدمة) بتتحسم من غير قراءة.
   أي جلسة تانية بتقرا صف العضو — ولو مفيش صف active بتترفض. */
export async function modelAccess(env: any, caller: Caller): Promise<{ allow: boolean; reason: string }> {
  const base = {
    callerKind: caller.kind,
    callerEmail: caller.email,
    callerUid: caller.uid,
    ownerEmail: ownerEmail(env),
    ownerUid: String((env && env.OWNER_UID) || ""),
    /* حسابات الخدمة بالـuid — إيميلها مش لازم يكون @core-agent.local */
    serviceUids: SERVICE_UIDS,
    workerUid: String((env && env.WORKER_UID) || ""),
  };
  const quick = modelAccessDecision(Object.assign({}, base, { member: null }));
  if (quick.allow) return quick;

  let row: any = null;
  try {
    row = await readDoc(env, MEMBERS, caller.uid);
  } catch {
    row = null;
  }
  return modelAccessDecision(Object.assign({}, base, { member: row }));
}

/* الواجهة القديمة زي ما هي — بترجّع اللي بينده أو null */
export async function resolveCaller(req: Request, env: any, ctx?: any): Promise<Caller | null> {
  const found = await resolveCallerDetailed(req, env, ctx);
  return found.caller;
}

async function ensureMember(env: any, caller: Caller): Promise<any> {
  const id = docIdOf(caller.uid);
  const row = await readDoc(env, MEMBERS, caller.uid);
  const now = nowISO();
  const isOwner = Boolean(caller.email) && caller.email === ownerEmail(env);

  if (!row) {
    const fresh: Record<string, unknown> = {
      uid: caller.uid,
      email: caller.email,
      name: caller.name || nameFromEmail(caller.email),
      role: isOwner ? "owner" : "member",
      created_at: now,
      last_seen_at: now,
    };
    await writeDoc(env, MEMBERS, id, fresh);
    return Object.assign({ id }, fresh);
  }

  const patch: Record<string, unknown> = {};
  if (!row.email && caller.email) patch.email = caller.email;
  if (!row.name && caller.name) patch.name = caller.name;
  if (isOwner && row.role !== "owner") patch.role = "owner";
  /* آخر ظهور مرة كل ١٠ دقايق بس — مش كتابة على كل نداء */
  const last = Date.parse(String(row.last_seen_at || "")) || 0;
  if (Date.now() - last > 10 * 60 * 1000) patch.last_seen_at = now;
  if (Object.keys(patch).length) {
    await writeDoc(env, MEMBERS, id, Object.assign({}, row, patch));
    return Object.assign({}, row, patch);
  }
  return row;
}

async function isOwnerCaller(env: any, caller: Caller): Promise<boolean> {
  if (caller.email && caller.email === ownerEmail(env)) return true;
  const row = await readDoc(env, MEMBERS, caller.uid);
  return Boolean(row && row.role === "owner");
}

/* ------------------------------------------------------------------ */
/* توكن الوصول                                                        */
/* ------------------------------------------------------------------ */

async function issueAccess(env: any, person: { uid: string; email: string; name?: string }, reason: string): Promise<string> {
  /* القديم بيتلغي الأول — عضو واحد، توكن شغال واحد */
  const previous = await queryEq(env, ACCESS, "uid", person.uid, { limit: 20 });
  for (const row of previous) {
    if (!row || row.status !== "active") continue;
    await writeDoc(env, ACCESS, String(row.id), Object.assign({}, row, { status: "revoked", revoked_at: nowISO(), revoked_reason: reason }));
    /* الفهرس المباشر بيتلغي معاه — وإلا التوكن القديم يفضل شغال */
    if (row.hash) {
      await writeDoc(env, ACCESS, accessIndexId(String(row.hash)), Object.assign({}, row, { status: "revoked", revoked_at: nowISO(), revoked_reason: reason }));
      /* والكاش في الذاكرة كمان — وإلا التوكن الملغي يفضل شغال لحد ما الـTTL يخلص */
      forgetAccessToken(String(row.hash));
    }
  }

  const token = newAccessToken();
  const hash = await sha256(token);
  const id = randomId("ak");
  await writeDoc(env, ACCESS, id, {
    uid: person.uid,
    email: person.email || "",
    name: person.name || nameFromEmail(person.email),
    hash,
    prefix: token.slice(0, 9),
    status: "active",
    reason,
    created_at: nowISO(),
    uses: 0,
    last_used_at: "",
  });

  /* فهرس بالـhash: التحقق مايعتمدش على استعلام Firestore */
  await writeDoc(env, ACCESS, accessIndexId(hash), {
    token_id: id,
    uid: person.uid,
    email: person.email || "",
    name: person.name || nameFromEmail(person.email),
    hash,
    status: "active",
    reason,
    created_at: nowISO(),
  });

  /* اتأكد إن المستند اتكتب فعلًا — بلاش نسلم توكن ميت */
  const check = await readDoc(env, ACCESS, accessIndexId(hash)).catch(() => null);
  if (!check || check.status !== "active") throw new Error("تعذّر تثبيت توكن الوصول على السيرفر");
  return token;
}

/* ------------------------------------------------------------------ */
/* اختبار المفتاح قبل ما يتخزن — نداء حقيقي                        */
/* ------------------------------------------------------------------ */

async function testKey(provider: string, secret: string): Promise<{ ok: boolean; account?: string; error?: string }> {
  const meta = providerOf(provider);
  if (!meta) return { ok: false, error: "مزوّد مش معروف" };
  if (!secret || secret.length < 8) return { ok: false, error: "المفتاح قصير أو فاضي" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    let res: Response;
    if (provider === "gemini") {
      res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(secret), { signal: ctrl.signal });
    } else if (provider === "anthropic") {
      res = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": secret, "anthropic-version": "2023-06-01" }, signal: ctrl.signal });
    } else if (provider === "openai") {
      res = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer " + secret }, signal: ctrl.signal });
    } else if (provider === "openrouter") {
      res = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: "Bearer " + secret }, signal: ctrl.signal });
    } else if (provider === "groq") {
      res = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: "Bearer " + secret }, signal: ctrl.signal });
    } else if (provider === "github") {
      res = await fetch("https://api.github.com/user", { headers: { Authorization: "Bearer " + secret, "User-Agent": "core-tokens", Accept: "application/vnd.github+json" }, signal: ctrl.signal });
    } else {
      res = await fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", { headers: { Authorization: "Bearer " + secret }, signal: ctrl.signal });
    }

    if (res.status === 401 || res.status === 403) return { ok: false, error: "المفتاح مرفوض (" + res.status + ")" };
    if (!res.ok) return { ok: false, error: "الخدمة ردّت " + res.status };
    let account = "";
    try {
      const body: any = await res.json();
      account = String((body && (body.login || (body.data && body.data.label) || (body.result && body.result.status))) || "");
    } catch {
      account = "";
    }
    return { ok: true, account };
  } catch {
    return { ok: false, error: "مفيش اتصال بالخدمة — جرّب تاني" };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* اختيار التوكن لنداء موديل                                          */
/* ------------------------------------------------------------------ */

export interface TokenPick {
  kind: "own" | "grant" | "platform";
  tokenId: string;
  provider: string;
  ownerUid: string;
  ownerEmail: string;
  secret: string;
}

async function activeTokensOf(env: any, uid: string, provider: string): Promise<any[]> {
  let rows: any[] = [];
  try {
    rows = await queryEq(env, TOKENS, "owner_uid", uid, { limit: 200 });
  } catch {
    return [];
  }
  return rows
    .filter((row) => row && row.status === "active" && String(row.provider || "") === provider && row.secret)
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

/* ترتيب الاختيار: توكني أنا ← توكن اتسمح لي بيه ← مفتاح المنصة على السيرفر */
export async function pickToken(env: any, caller: Caller, provider: string): Promise<TokenPick | null> {
  const mine = await activeTokensOf(env, caller.uid, provider);
  for (const row of mine) {
    const opened = await unseal(env, row.secret);
    if (opened && opened.value) {
      return { kind: "own", tokenId: String(row.id || ""), provider, ownerUid: caller.uid, ownerEmail: caller.email, secret: String(opened.value) };
    }
  }

  let grants: any[] = [];
  try {
    grants = await queryEq(env, GRANTS, "grantee_uid", caller.uid, { limit: 200 });
  } catch {
    grants = [];
  }
  for (const grant of grants) {
    if (!grant || grant.status !== "approved") continue;
    const tokenId = String(grant.token_id || "");
    if (tokenId === PLATFORM_TOKEN) {
      if (provider !== "gemini") continue;
      const secret = String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim();
      if (!secret) continue;
      return { kind: "platform", tokenId: PLATFORM_TOKEN, provider, ownerUid: String(grant.owner_uid || ""), ownerEmail: String(grant.owner_email || ""), secret };
    }
    const row = await readDoc(env, TOKENS, tokenId);
    if (!row || row.status !== "active" || String(row.provider || "") !== provider) continue;
    const opened = await unseal(env, row.secret);
    if (opened && opened.value) {
      return {
        kind: "grant",
        tokenId,
        provider,
        ownerUid: String(row.owner_uid || ""),
        ownerEmail: String(row.owner_email || ""),
        secret: String(opened.value),
      };
    }
  }

  if (provider === "gemini") {
    const secret = String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim();
    if (secret) {
      return { kind: "platform", tokenId: PLATFORM_TOKEN, provider, ownerUid: "", ownerEmail: ownerEmail(env), secret };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* تسجيل الاستهلاك — على صاحب التوكن                                  */
/* ------------------------------------------------------------------ */

export async function recordUsage(
  env: any,
  pick: TokenPick,
  caller: Caller,
  info: { model: string; charsIn: number; charsOut: number; ok: boolean; project_id?: string; project_name?: string },
): Promise<void> {
  const at = nowISO();
  const id = "us_" + at.replace(/[^0-9]/g, "").slice(0, 14) + "_" + randomId("");
  try {
    await writeDoc(env, USAGE, id, {
      bill_to_uid: pick.ownerUid || "",
      bill_to_email: pick.ownerEmail || "",
      caller_uid: caller.uid,
      caller_email: caller.email,
      caller_kind: caller.kind,
      token_id: pick.tokenId,
      token_kind: pick.kind,
      provider: pick.provider,
      model: info.model,
      project_id: String(info.project_id || ""),
      project_name: String(info.project_name || ""),
      chars_in: Math.max(0, Math.round(info.charsIn)),
      chars_out: Math.max(0, Math.round(info.charsOut)),
      ok: info.ok,
      at,
    });
  } catch {
    /* تسجيل الاستهلاك مش حرج للنداء نفسه */
  }
  /* عدّاد التوكنز اليومي: بيتجمّع في الذاكرة والـcron بيكتبه في فايربيس */
  addTokenUsage(pick.provider, info.charsIn, info.charsOut, info.ok);

  if (pick.kind === "platform") return;
  try {
    const row = await readDoc(env, TOKENS, pick.tokenId);
    if (row) {
      await writeDoc(env, TOKENS, pick.tokenId, Object.assign({}, row, {
        uses: Number(row.uses || 0) + 1,
        last_used_at: at,
      }));
    }
  } catch {
    /* العدّاد مش حرج */
  }
}

/* ------------------------------------------------------------------ */
/* المشاريع ومستويات الظهور                                          */
/* ------------------------------------------------------------------ */
/* تلات مستويات، والمالك بس هو اللي بيغيّرها — مفيش ترقية تلقائية:
   private  = أعضاء بالاسم بس، والباقي مايشوفهوش ولا يعرف إنه موجود
   internal = أي حد جوّه المنصة يشوفه، واللي برّه لأ
   public   = لينك مفتوح، أي حد يشوفه                                        */

const LEVELS = ["private", "internal", "public"] as const;
type Level = typeof LEVELS[number];

const LEVEL_LABEL: Record<string, string> = {
  private: "خاص",
  internal: "داخلي",
  public: "عام",
};

function levelOf(value: unknown): Level {
  const text = String(value || "").toLowerCase();
  return (LEVELS as readonly string[]).indexOf(text) === -1 ? "private" : (text as Level);
}

function canSeeProject(row: any, caller: Caller | null, member: any): boolean {
  const level = levelOf(row && row.level);
  if (level === "public") return true;
  if (!caller) return false;
  if (member && member.role === "owner") return true;
  if (String((row && row.owner_uid) || "") === caller.uid) return true;
  if (level === "internal") return Boolean(member && member.status !== "removed");
  const members = Array.isArray(row && row.members) ? row.members : [];
  return members.map(String).indexOf(caller.uid) !== -1;
}

function projectView(row: any, caller: Caller | null, member: any): any {
  const members = Array.isArray(row.members) ? row.members.map(String) : [];
  return {
    id: String(row.id || ""),
    name: String(row.name || ""),
    level: levelOf(row.level),
    level_label: LEVEL_LABEL[levelOf(row.level)] || "",
    owner_uid: String(row.owner_uid || ""),
    members_count: members.length,
    mine: Boolean(caller) && (members.indexOf(caller.uid) !== -1 || String(row.owner_uid || "") === caller.uid),
    can_manage: Boolean(member && member.role === "owner"),
    created_at: String(row.created_at || ""),
    updated_at: String(row.updated_at || ""),
  };
}

/* مشروع للاستخدام في نداء موديل — لازم اللي بينده يشوفه */
export async function projectForUse(env: any, caller: Caller, id: string): Promise<any | null> {
  const row = await readDoc(env, PROJECTS, id);
  if (!row) return null;
  const member = await readDoc(env, MEMBERS, caller.uid);
  return canSeeProject(row, caller, member) ? row : null;
}

/* ------------------------------------------------------------------ */
/* الحالة اللي الصفحة بتقراها                                         */
/* ------------------------------------------------------------------ */

async function tokenView(env: any, row: any, grantsForToken: any[]): Promise<any> {
  const id = String(row.id || "");
  const granted = grantsForToken
    .filter((grant) => String(grant.token_id || "") === id && grant.status === "approved")
    .map((grant) => String(grant.grantee_email || grant.grantee_uid || ""));
  return {
    id,
    provider: String(row.provider || ""),
    provider_name: (providerOf(row.provider) || { name: String(row.provider || "") }).name,
    label: String(row.label || ""),
    hint: String(row.hint || ""),
    status: String(row.status || "active"),
    uses: Number(row.uses || 0),
    last_used_at: String(row.last_used_at || ""),
    created_at: String(row.created_at || ""),
    granted_to: granted,
  };
}

async function publicState(env: any, caller: Caller, member: any): Promise<any> {
  const owner = member && member.role === "owner";
  const myTokens = await queryEq(env, TOKENS, "owner_uid", caller.uid, { limit: 200 }).catch(() => []);
  const incomingAll = await queryEq(env, GRANTS, "owner_uid", caller.uid, { limit: 200 }).catch(() => []);
  const outgoingAll = await queryEq(env, GRANTS, "grantee_uid", caller.uid, { limit: 200 }).catch(() => []);
  const myAccess = await queryEq(env, ACCESS, "uid", caller.uid, { limit: 20 }).catch(() => []);
  const active = myAccess.find((row) => row && row.status === "active") || null;

  /* توكنات الأجهزة: صف الجهاز نفسه بس (الفهرس بيشاور عليه بـdevice_id) */
  const deviceRows = await queryEq(env, DEVICES, "uid", caller.uid, { limit: 200 }).catch(() => []);
  const myDevices = deviceRows
    .filter((row) => row && row.device_id && String(row.id || "") === String(row.device_id || ""))
    .map((row) => deviceView(row))
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

  /* سجل النداءات: صاحب المنصة بيشوف الكل، والعضو بيشوف بتاعه */
  const callRows = owner
    ? await listAll(env, CALLS)
    : await queryEq(env, CALLS, "uid", caller.uid, { limit: 200 }).catch(() => []);
  const calls = callRows
    .filter((row) => row && (owner || String(row.uid || "") === caller.uid))
    .map((row) => ({
      id: String(row.id || ""),
      at: String(row.at || ""),
      who: String(row.email || row.uid || "—"),
      device_label: String(row.device_label || ""),
      hint: String(row.hint || ""),
      tool: String(row.tool || ""),
      method: String(row.method || ""),
      path: String(row.path || ""),
      status: Number(row.status || 0),
      ok: row.ok === true,
      reason: String(row.reason || ""),
      ms: Number(row.ms || 0),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40);

  const tokenById = new Map<string, any>();
  for (const row of myTokens) tokenById.set(String(row.id || ""), row);

  const incoming = incomingAll
    .filter((grant) => grant && grant.status === "pending")
    .map((grant) => {
      const token = tokenById.get(String(grant.token_id || ""));
      return {
        id: String(grant.id || ""),
        token_id: String(grant.token_id || ""),
        token_label: token ? String(token.label || "") : (String(grant.token_id || "") === PLATFORM_TOKEN ? "مفتاح المنصة" : ""),
        provider: token ? String(token.provider || "") : (String(grant.token_id || "") === PLATFORM_TOKEN ? "gemini" : ""),
        grantee_email: String(grant.grantee_email || ""),
        grantee_name: String(grant.grantee_name || ""),
        note: String(grant.note || ""),
        requested_at: String(grant.requested_at || ""),
      };
    })
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at));

  const outgoing = outgoingAll
    .map((grant) => ({
      id: String(grant.id || ""),
      owner_email: String(grant.owner_email || ""),
      token_id: String(grant.token_id || ""),
      provider: String(grant.provider || ""),
      status: String(grant.status || "pending"),
      permanent: Boolean(grant.permanent),
      requested_at: String(grant.requested_at || ""),
      approved_at: String(grant.approved_at || ""),
    }))
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at));

  let members: any[] = [];
  let team: any[] = [];
  let vault: any[] = [];

  const projectRows = await listAll(env, PROJECTS);
  const projects = projectRows
    .filter((row) => canSeeProject(row, caller, member))
    .map((row) => projectView(row, caller, member))
    .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
  if (owner) {
    const rows = await listAll(env, MEMBERS);
    members = rows
      .filter((row) => String(row.status || "active") !== "removed")
      .map((row) => ({
        uid: String(row.uid || ""),
        email: String(row.email || ""),
        phone: String(row.phone || ""),
        name: String(row.name || nameFromEmail(row.email)),
        role: String(row.role || "member"),
        has_access: Boolean(row.has_access),
        last_seen_at: String(row.last_seen_at || ""),
      }))
      .sort((a, b) => String(b.last_seen_at).localeCompare(String(a.last_seen_at)));

    /* استهلاك الفريق: آخر ٣٠٠ نداء — كفاية للنظرة السريعة */
    const usageRows = (await listAll(env, USAGE)).slice(0, 300);
    const byOwner = new Map<string, { email: string; calls: number; chars: number }>();
    for (const row of usageRows) {
      const key = String(row.bill_to_uid || row.bill_to_email || "?");
      const current = byOwner.get(key) || { email: String(row.bill_to_email || ""), calls: 0, chars: 0 };
      current.calls += 1;
      current.chars += Number(row.chars_in || 0) + Number(row.chars_out || 0);
      byOwner.set(key, current);
    }
    team = Array.from(byOwner.entries()).map(([uid, value]) => ({ uid, email: value.email, calls: value.calls, chars: value.chars }));

    /* خزنة واحدة عند صاحب المنصة: كل توكنات الفريق — من غير أي سرّ */
    const allTokens = await listAll(env, TOKENS);
    const allGrants = await listAll(env, GRANTS);
    vault = allTokens
      .map((row) => ({
        id: String(row.id || ""),
        owner_uid: String(row.owner_uid || ""),
        owner_email: String(row.owner_email || ""),
        provider: String(row.provider || ""),
        provider_name: (providerOf(row.provider) || { name: String(row.provider || "") }).name,
        label: String(row.label || ""),
        hint: String(row.hint || ""),
        status: String(row.status || "active"),
        uses: Number(row.uses || 0),
        created_at: String(row.created_at || ""),
        granted_to: allGrants
          .filter((grant) => String(grant.token_id || "") === String(row.id || "") && grant.status === "approved")
          .map((grant) => String(grant.grantee_email || "")),
      }))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }

  const myUsageRows = await queryEq(env, USAGE, "bill_to_uid", caller.uid, { limit: 300 }).catch((error) => {
    console.error("[tokens] usage bill_to_uid query failed", String((error && (error as any).message) || error).slice(0, 200));
    return [] as Record<string, any>[];
  });
  /* نداءات اتحسبت على حد تاني (مفتاح المنصة أو توكن مستعار) — قراءة واحدة زيادة بس،
     ونفس الصفوف المتكررة بتتشال قبل الجمع. */
  const myCallerRows = await queryEq(env, USAGE, "caller_uid", caller.uid, { limit: 300 }).catch((error) => {
    console.error("[tokens] usage caller_uid query failed", String((error && (error as any).message) || error).slice(0, 200));
    return [] as Record<string, any>[];
  });
  const seenUsage = new Set(myUsageRows.map((row) => String((row && row.id) || "")));
  for (const row of myCallerRows) {
    if (!row) continue;
    const id = String(row.id || "");
    if (id && seenUsage.has(id)) continue;
    if (id) seenUsage.add(id);
    myUsageRows.push(row);
  }

  return {
    ok: true,
    me: {
      uid: caller.uid,
      email: caller.email,
      name: String((member && member.name) || caller.name || ""),
      role: owner ? "owner" : "member",
      via: caller.kind,
    },
    access: active
      ? {
          active: true,
          prefix: String(active.prefix || ""),
          created_at: String(active.created_at || ""),
          last_used_at: String(active.last_used_at || ""),
          uses: Number(active.uses || 0),
        }
      : { active: false, prefix: "", created_at: "", last_used_at: "", uses: 0 },
    platform: {
      gemini: Boolean(String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim()),
      vault_ready: Boolean(String(env.PERMISSIONS_KEY || env.PUSH_TRIGGER_KEY || "").length >= 16),
    },
    providers: PROVIDERS.map((p) => ({ id: p.id, name: p.name, hint: p.hint, model: p.model })),
    devices: myDevices,
    calls,
    tools: TOOLS.map((tool) => ({ id: tool.id, name: tool.name, method: tool.method, path: tool.path, note: tool.note })),
    durations: DURATIONS.map((item) => ({ days: item.days, label: item.label })),
    my_tokens: await Promise.all(myTokens.map((row) => tokenView(env, row, incomingAll.concat(outgoingAll)))),
    incoming,
    outgoing,
    members,
    vault,
    projects,
    levels: LEVELS.map((id) => ({ id, label: LEVEL_LABEL[id] })),
    usage: {
      mine: summarize(myUsageRows),
      team,
      window: "آخر ٣٠٠ نداء",
    },
  };
}

/* ------------------------------------------------------------------ */
/* المسار                                                            */
/* ------------------------------------------------------------------ */

export async function tokensRoute(req: Request, env: any, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

  const parts = url.pathname.replace(/^\/+/, "").split("/");
  /* /api/tokens/<action> */
  const action = (parts[2] || "").toLowerCase();

  /* فحص حياة عام — مفيش فيه أي بيانات: بيتأكد إن المسار اتنشر */
  if (action === "health" && req.method === "GET") {
    return json({
      ok: true,
      service: "tokens",
      version: "tokens-1",
      vault_ready: Boolean(String(env.PERMISSIONS_KEY || env.PUSH_TRIGGER_KEY || "").length >= 16),
      platform_gemini: Boolean(String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim()),
    });
  }

  /* قايمة المشاريع العامة بس — من غير تسجيل دخول (المستوى «عام» لينك مفتوح) */
  if (action === "projects" && req.method === "GET" && !bearerOf(req)) {
    const rows = await listAll(env, PROJECTS);
    const publicOnes = rows.filter((row) => levelOf(row.level) === "public").map((row) => projectView(row, null, null));
    return json({ ok: true, projects: publicOnes, levels: LEVELS.map((id) => ({ id, label: LEVEL_LABEL[id] })) });
  }

  const caller = await resolveCaller(req, env);
  if (!caller) return json({ error: "sign_in_required" }, 401);

  /* ---------- حارس email_verified ----------
     جلسة فايربيس إيميلها مش متحقَّق: القراءة (GET) عادي، وأي كتابة 403.
     لازم هنا بعد resolveCaller وقبل ensureMember، لأن ensureMember بيكتب
     مستند عضو — لو الحارس اتأخر كان حساب مش متحقَّق يكتب قبل ما يتوقف.
     الاستثناءات: صاحب المنصة (إيميله OWNER_EMAIL)، وحسابات الخدمة (SERVICE_UIDS)،
     والـuid بتاع env.WORKER_UID، وتوكنات الوصول pk_… (emailVerified=true أصلًا). */
  const callerEmail = String(caller.email || "").toLowerCase();
  const isOwnerEmail = callerEmail !== "" && callerEmail === ownerEmail(env);
  const isService = SERVICE_UIDS.indexOf(String(caller.uid)) !== -1 ||
    String(caller.uid) === String((env && env.WORKER_UID) || "");
  if (req.method !== "GET" && caller.kind === "member" && !caller.emailVerified &&
      !isOwnerEmail && !isService) {
    return json({
      error: "email_not_verified",
      message: "فعّل إيميلك الأول، وبعدها الكتابة تشتغل. القراءة شغالة عادي.",
    }, 403);
  }

  const member = await ensureMember(env, caller);

  if (req.method === "GET" && (!action || action === "state")) {
    return json(await publicState(env, caller, member));
  }

  /* ---------- المشاريع: قراية ---------- */
  if (action === "projects" && req.method === "GET") {
    const rows = await listAll(env, PROJECTS);
    const visible = rows
      .filter((row) => canSeeProject(row, caller, member))
      .map((row) => projectView(row, caller, member))
      .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
    return json({ ok: true, projects: visible, levels: LEVELS.map((id) => ({ id, label: LEVEL_LABEL[id] })) });
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJson(req);

  /* ---------- المشاريع: تعديل (المالك بس) ---------- */
  if (action === "projects") {
    const owner = await isOwnerCaller(env, caller);
    const op = String(body.op || "").toLowerCase();

    if (!owner) return json({ ok: false, error: "owner_only", message: "تغيير المشاريع والمستويات لصاحب المنصة بس" }, 403);

    if (op === "create") {
      const name = String(body.name || "").trim().slice(0, 60);
      if (name.length < 2) return json({ ok: false, error: "name_required", message: "اكتب اسم المشروع" }, 400);
      const id = randomId("pj");
      const row = {
        name,
        level: levelOf(body.level),
        owner_uid: caller.uid,
        members: Array.isArray(body.members) ? body.members.map(String).slice(0, 50) : [],
        created_at: nowISO(),
        updated_at: nowISO(),
        updated_by: caller.uid,
      };
      await writeDoc(env, PROJECTS, id, row);
      return json({ ok: true, project: projectView(Object.assign({ id }, row), caller, member) });
    }

    const id = String(body.project_id || body.id || "");
    const row = id ? await readDoc(env, PROJECTS, id) : null;
    if (!row) return json({ ok: false, error: "not_found" }, 404);

    if (op === "level") {
      const level = levelOf(body.level);
      if ((LEVELS as readonly string[]).indexOf(String(body.level || "").toLowerCase()) === -1) {
        return json({ ok: false, error: "bad_level", levels: LEVELS }, 400);
      }
      const next = Object.assign({}, row, { level, updated_at: nowISO(), updated_by: caller.uid });
      await writeDoc(env, PROJECTS, id, next);
      return json({ ok: true, project: projectView(Object.assign({ id }, next), caller, member), auto_upgraded: false });
    }

    if (op === "members") {
      const members = Array.isArray(body.members) ? body.members.map(String).slice(0, 50) : [];
      const next = Object.assign({}, row, { members, updated_at: nowISO(), updated_by: caller.uid });
      await writeDoc(env, PROJECTS, id, next);
      return json({ ok: true, project: projectView(Object.assign({ id }, next), caller, member) });
    }

    return json({ ok: false, error: "unknown_op" }, 400);
  }

  /* ---------- إضافة عضو (المالك بس): اسم ورقم، والتوكن بيتولّد معاه ---------- */
  if (action === "member-add") {
    const owner = await isOwnerCaller(env, caller);
    if (!owner) return json({ ok: false, error: "owner_only" }, 403);
    const name = String(body.name || "").trim().slice(0, 40);
    const phone = String(body.phone || "").trim().slice(0, 20);
    if (name.length < 2) return json({ ok: false, error: "name_required", message: "اكتب اسم العضو" }, 400);

    const uid = "m_" + randomId("");
    await writeDoc(env, MEMBERS, uid, {
      uid,
      email: "",
      phone,
      name,
      role: "member",
      status: "active",
      has_access: true,
      created_at: nowISO(),
      added_by: caller.uid,
      last_seen_at: "",
    });
    const token = await issueAccess(env, { uid, email: "", name }, "invite");
    return json({
      ok: true,
      member: { uid, name, phone },
      access_token: token,
      access_once: "ده توكن العضو — بيظهر مرة واحدة. ابعتهوله، وهو بيدخل بيه صفحة التوكنات.",
    });
  }

  /* ---------- شيل عضو ---------- */
  if (action === "member-remove") {
    const owner = await isOwnerCaller(env, caller);
    if (!owner) return json({ ok: false, error: "owner_only" }, 403);
    const uid = String(body.uid || "");
    const row = uid ? await readDoc(env, MEMBERS, uid) : null;
    if (!row) return json({ ok: false, error: "not_found" }, 404);
    if (String(row.role || "") === "owner") return json({ ok: false, error: "cannot_remove_owner" }, 409);
    await writeDoc(env, MEMBERS, uid, Object.assign({}, row, { status: "removed", removed_at: nowISO(), removed_by: caller.uid }));

    const tokens = await queryEq(env, ACCESS, "uid", uid, { limit: 20 }).catch(() => []);
    for (const item of tokens) {
      if (!item || item.status !== "active") continue;
      await writeDoc(env, ACCESS, String(item.id), Object.assign({}, item, { status: "revoked", revoked_at: nowISO(), revoked_reason: "member_removed" }));
      if (item.hash) {
        await writeDoc(env, ACCESS, accessIndexId(String(item.hash)), Object.assign({}, item, { status: "revoked", revoked_at: nowISO(), revoked_reason: "member_removed" }));
        forgetAccessToken(String(item.hash));
      }
    }
    return json({ ok: true, uid, status: "removed" });
  }

  /* ---------- توكن جهاز جديد: أدوات محدّدة + مدة محدّدة ----------
     بيرجع التوكن كامل مرة واحدة بس. أي رد تاني بعد كده بيشوف آخر ٤ حروف. */
  if (action === "device-new") {
    const label = String(body.label || "").trim().slice(0, 40);
    if (label.length < 2) return json({ ok: false, error: "label_required", message: "اكتب اسم للجهاز أو الحساب" }, 400);

    const parsed = parseScopes(body.scopes);
    if (!parsed.ok) {
      return json({
        ok: false,
        error: "bad_scopes",
        message: parsed.bad.length ? "أدوات مش معروفة: " + parsed.bad.join("، ") : "اختار أداة واحدة على الأقل",
        tools: TOOLS.map((tool) => tool.id),
      }, 400);
    }

    const days = Number(body.days == null ? 30 : body.days);
    if (!isDurationDays(days)) {
      return json({ ok: false, error: "bad_duration", message: "اختار مدة من القايمة", durations: DURATIONS }, 400);
    }

    const issued = await issueDeviceToken(
      env,
      { uid: caller.uid, email: caller.email, name: String((member && member.name) || caller.name || "") },
      { label, scopes: parsed.scopes, days },
    );
    return json({
      ok: true,
      device: issued.device,
      access_token: issued.token,
      access_once: "التوكن ده بيظهر مرة واحدة. السيرفر بيحفظ هاش بس — مفيش نسخة ترجع تاني.",
    });
  }

  /* ---------- إلغاء توكن جهاز ----------
     فوري: مفيش كاش، فالنداء اللي بعده بيرجع 401. صاحب المنصة بيشيل أي جهاز. */
  if (action === "device-revoke") {
    const id = String(body.device_id || "");
    const row = id ? await readDoc(env, DEVICES, id) : null;
    if (!row) return json({ ok: false, error: "not_found" }, 404);
    const owner = await isOwnerCaller(env, caller);
    if (!owner && String(row.uid || "") !== caller.uid) return json({ ok: false, error: "not_yours" }, 403);
    await revokeDeviceToken(env, row, "revoked_by:" + caller.uid);
    return json({ ok: true, device_id: id, status: "revoked", message: "التوكن اتلغى — أي نداء بيه بيرجع 401 من دلوقتي." });
  }

  /* ---------- تسجيل توكن جديد في الخزنة ---------- */
  if (action === "register") {
    const meta = providerOf(body.provider);
    if (!meta) return json({ ok: false, error: "unknown_provider" }, 400);
    const value = String(body.value || body.token || "").trim();
    if (value.length < 8) return json({ ok: false, error: "token_required", message: "المفتاح قصير أو فاضي" }, 400);

    const tested = await testKey(meta.id, value);
    if (!tested.ok && !body.force) {
      return json({ ok: false, error: "test_failed", message: tested.error || "المفتاح مش شغال" }, 400);
    }

    const box = await seal(env, { value });
    if (!box) return json({ ok: false, error: "storage_not_ready", message: "مفتاح تشفير الـWorker مش متظبط" }, 503);

    const id = randomId("tk");
    await writeDoc(env, TOKENS, id, {
      owner_uid: caller.uid,
      owner_email: caller.email,
      owner_name: String((member && member.name) || caller.name || ""),
      provider: meta.id,
      label: String(body.label || meta.name).slice(0, 60),
      hint: tokenHint(value),
      secret: box,
      status: "active",
      uses: 0,
      created_at: nowISO(),
      created_by: caller.uid,
    });
    return json({ ok: true, token: { id, provider: meta.id, label: String(body.label || meta.name), hint: tokenHint(value) }, tested: tested.ok });
  }

  /* ---------- إلغاء توكن من الخزنة ---------- */
  if (action === "revoke") {
    const id = String(body.token_id || "");
    const row = await readDoc(env, TOKENS, id);
    if (!row) return json({ ok: false, error: "not_found" }, 404);
    if (String(row.owner_uid || "") !== caller.uid) return json({ ok: false, error: "not_yours" }, 403);
    await writeDoc(env, TOKENS, id, Object.assign({}, row, { status: "revoked", revoked_at: nowISO() }));

    /* أي إذن على التوكن ده بيقف معاه */
    const grants = await queryEq(env, GRANTS, "token_id", id, { limit: 200 }).catch(() => []);
    for (const grant of grants) {
      if (!grant || grant.status !== "approved") continue;
      await writeDoc(env, GRANTS, String(grant.id), Object.assign({}, grant, { status: "revoked", revoked_at: nowISO() }));
    }
    return json({ ok: true, token_id: id, status: "revoked" });
  }

  /* ---------- طلب إذن ---------- */
  if (action === "request") {
    const tokenId = String(body.token_id || "");
    let ownerUid = "";
    let ownerMail = "";
    let provider = String(body.provider || "");
    let label = "";

    if (tokenId === PLATFORM_TOKEN) {
      if (!String(env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "").trim()) {
        return json({ ok: false, error: "no_platform_key", message: "مفتاح المنصة مش متظبط على السيرفر لسه" }, 409);
      }
      ownerMail = ownerEmail(env);
      provider = "gemini";
      label = "مفتاح المنصة";
      const owners = await listAll(env, MEMBERS);
      const ownerRow = owners.find((row) => row && String(row.email || "").toLowerCase() === ownerMail);
      ownerUid = ownerRow ? String(ownerRow.uid || "") : "";
      if (!ownerUid) return json({ ok: false, error: "owner_missing", message: "صاحب المنصة لسه مفتحش صفحة التوكنات" }, 409);
    } else {
      const row = await readDoc(env, TOKENS, tokenId);
      if (!row) return json({ ok: false, error: "not_found" }, 404);
      if (String(row.status || "") !== "active") return json({ ok: false, error: "token_revoked" }, 409);
      ownerUid = String(row.owner_uid || "");
      ownerMail = String(row.owner_email || "");
      provider = String(row.provider || provider);
      label = String(row.label || "");
    }

    if (ownerUid === caller.uid) return json({ ok: false, error: "own_token", message: "التوكن ده بتاعك — مش محتاج إذن" }, 409);

    const existing = await queryEq(env, GRANTS, "grantee_uid", caller.uid, { limit: 200 }).catch(() => []);
    const already = existing.find((grant) => grant && String(grant.token_id || "") === tokenId && grant.status === "approved");
    if (already) return json({ ok: true, grant_id: String(already.id || ""), status: "approved", already: true });

    const id = randomId("gr");
    await writeDoc(env, GRANTS, id, {
      token_id: tokenId,
      owner_uid: ownerUid,
      owner_email: ownerMail,
      grantee_uid: caller.uid,
      grantee_email: caller.email,
      grantee_name: String((member && member.name) || caller.name || ""),
      provider,
      note: String(body.note || "").slice(0, 200),
      status: "pending",
      permanent: false,
      requested_at: nowISO(),
    });
    return json({ ok: true, grant_id: id, status: "pending", label });
  }

  /* ---------- موافقة دايمة: بتولّد توكن الوصول تلقائي ---------- */
  if (action === "approve" || action === "deny") {
    const id = String(body.grant_id || "");
    const grant = await readDoc(env, GRANTS, id);
    if (!grant) return json({ ok: false, error: "not_found" }, 404);
    if (String(grant.owner_uid || "") !== caller.uid) return json({ ok: false, error: "not_your_token" }, 403);
    if (grant.status !== "pending") return json({ ok: false, error: "not_pending", status: grant.status }, 409);

    if (action === "deny") {
      await writeDoc(env, GRANTS, id, Object.assign({}, grant, { status: "denied", denied_at: nowISO() }));
      return json({ ok: true, grant_id: id, status: "denied" });
    }

    await writeDoc(env, GRANTS, id, Object.assign({}, grant, {
      status: "approved",
      permanent: true,
      approved_at: nowISO(),
      approved_by: caller.uid,
    }));

    /* التوكن بيتولّد لوحده بعد الموافقة — والقديم بيتلغي جوه issueAccess */
    const token = await issueAccess(env, {
      uid: String(grant.grantee_uid || ""),
      email: String(grant.grantee_email || ""),
      name: String(grant.grantee_name || ""),
    }, "grant:" + id);

    return json({
      ok: true,
      grant_id: id,
      status: "approved",
      permanent: true,
      access_token: token,
      access_once: "التوكن ده بيظهر مرة واحدة. اللي هيستخدمه يحفظه في مكان آمن.",
      grantee_email: String(grant.grantee_email || ""),
    });
  }

  /* ---------- إلغاء إذن ---------- */
  if (action === "grant-revoke") {
    const id = String(body.grant_id || "");
    const grant = await readDoc(env, GRANTS, id);
    if (!grant) return json({ ok: false, error: "not_found" }, 404);
    const mine = String(grant.owner_uid || "") === caller.uid;
    const asGrantee = String(grant.grantee_uid || "") === caller.uid;
    if (!mine && !asGrantee) return json({ ok: false, error: "not_yours" }, 403);
    await writeDoc(env, GRANTS, id, Object.assign({}, grant, { status: "revoked", revoked_at: nowISO(), revoked_by: caller.uid }));
    return json({ ok: true, grant_id: id, status: "revoked" });
  }

  /* ---------- توكن الوصول بتاعي: تدوير ----------
     التدوير = استبدال توكن وصول شغال، مش إصدار أول توكن.
     قبل كده أي حساب داخل بجلسة (أي حساب جوجل) كان بيطلّع توكن pk_ من غير إذن
     المالك، وبعدها /api/model/generate بيشغّل مفتاح المنصة أو مفتاح الشريك
     على حسابه. القاعدة دلوقتي: المالك، أو صاحب توكن وصول شغال، أو عضو عنده
     إذن موافَق عليه. غير كده 403 — الإصدار الأول بيمشي على مسار request/approve. */
  if (action === "rotate") {
    const owner = await isOwnerCaller(env, caller);
    let allowed = owner || caller.kind === "access";
    if (!allowed) {
      const mine = await queryEq(env, GRANTS, "grantee_uid", caller.uid, { limit: 100 }).catch(() => []);
      allowed = mine.some((grant) => grant && grant.status === "approved" && String(grant.owner_uid || "") !== caller.uid);
    }
    if (!allowed) {
      return json({
        ok: false,
        error: "needs_grant",
        message: "توكن الوصول بيصدر بعد موافقة صاحب التوكن على طلبك — اطلب الإذن الأول.",
      }, 403);
    }
    const token = await issueAccess(env, { uid: caller.uid, email: caller.email, name: String((member && member.name) || "") }, "rotate");
    return json({ ok: true, access_token: token, access_once: "التوكن الجديد بيظهر مرة واحدة، والقديم اتلغى." });
  }

  /* ---------- استهلاكي أنا ---------- */
  if (action === "usage") {
    const rows = await queryEq(env, USAGE, "bill_to_uid", caller.uid, { limit: 300 }).catch(() => []);
    /* نداءات العضو اللي اتحسبت على حد تاني (مفتاح المنصة أو توكن مستعار) */
    const mine = await queryEq(env, USAGE, "caller_uid", caller.uid, { limit: 300 }).catch(() => []);
    const seen = new Set(rows.map((r) => String(r && r.id)));
    for (const row of mine) {
      if (!row) continue;
      const id = String(row.id);
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
    }
    rows.sort((a, b) => String((b && b.at) || "").localeCompare(String((a && a.at) || "")));
    const totals = summarize(rows);
    const byToken = new Map<string, { token_id: string; provider: string; calls: number; chars: number }>();
    for (const row of rows) {
      const key = String(row.token_id || "?");
      const current = byToken.get(key) || { token_id: key, provider: String(row.provider || ""), calls: 0, chars: 0 };
      current.calls += 1;
      current.chars += Number(row.chars_in || 0) + Number(row.chars_out || 0);
      byToken.set(key, current);
    }
    return json({ ok: true, totals, by_token: Array.from(byToken.values()), recent: rows.slice(0, 30) });
  }

  return json({ error: "not_found", action }, 404);
}

/* للفحص المحلي */
export const __test = { ensureMember, issueAccess, pickToken, testKey };
