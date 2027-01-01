// Worker واحد لكل الدوال — كل دالة على مسار.
import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { hit, peek, tooMany } from "../_shared/ratelimit.ts";
import { appUserId } from "../_shared/owner.ts";
import { setUsageRoute, usageSnapshot } from "../_shared/usage.ts";
import { flushUsageDaily, readUsageDaily } from "../_shared/usage-daily.ts";
import { flushUsageTokens, readUsageTokens } from "../_shared/usage-tokens.ts";
import { clientIp, json as sharedJson, preflight, tightenCors } from "../_shared/http.ts";
import readlink from "../readlink/index.ts";
import * as a11y from "../a11y/index.ts";
import jobs, { runQueue, syncDailyReport } from "../jobs/index.ts";
import schedules, { tickSchedules } from "../schedules/index.ts";
import board from "../board/index.ts";
import forms from "../forms/index.ts";
import smalldb from "../smalldb/index.ts";
import miniApi from "../mini-api/index.ts";
import site from "../site/index.ts";
import push, { sendPushes } from "../push/index.ts";
import cfPublish from "../cf_publish/index.ts";
import automationEngine, { runDueAutomations } from "./automation-engine.ts";
import { runDailyJobs } from "./daily-jobs.ts";
import { SERVICE_UIDS } from "./service-uids.ts";
import { runAlmostasharChecks, sendAlmostasharPushes } from "../almostashar/index.ts";
import { serveStatic } from "./static.ts";
import { permissionsRoute, oauthRoute } from "./permissions.ts";
import { suiteRoute } from "./suite-api.ts";
import { tokensRoute, resolveCaller, resolveCallerDetailed, pickToken, recordUsage, projectForUse, modelAccess, beginDeviceCall, endDeviceCall, PLATFORM_TOKEN } from "./tokens.ts";
import { callMedia, MEDIA_PROVIDERS } from "./media.ts";
import { isAccessTokenShape, isDeviceTokenShape, TOOLS, denyMessage, usesPartnerKey } from "./token-core.ts";
import { demoRoute } from "./demo.ts";
import ask from "./ask.ts";
import { visionRoute } from "./vision.ts";
import { routeRun } from "./route.ts";
import { academyRoute } from "./academy.ts";
import { browserRun, browserStep, browserGet, browserShot, browserCleanup } from "./browser.ts";
import { socialRoute, socialTick } from "./social/index.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { putDoc, nowISO } from "../_shared/db.ts";
import { resolveAccess, minRoleFor, allows, rolesRoute } from "./roles.ts";
import { vaultRoute } from "./vault-api.ts";
import { sourcesRoute } from "./sources-api.ts";
import { orbitRoute } from "./orbit-api.ts";

export interface Env {
  FIREBASE_PROJECT_ID: string;
  OWNER_EMAIL?: string;
  OWNER_APP_UID?: string;
  WORKER_UID?: string;
  FIREBASE_API_KEY?: string;
  WORKER_EMAIL?: string;
  WORKER_PASSWORD?: string;
  PUSH_TRIGGER_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
}

/* المسارات المعلنة — كل واحد منها منفّذ فعلاً. */
const ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "cf_publish", "automation", "api", "oauth", "academy", "social", "browser"];

/* حدود الإرسال — كلها في مكان واحد عشان تبقى مفهومة ومظبوطة */
const LIMITS = {
  a11yPerDevice: { windowSec: 60, max: 60 },   // /a11y/poll و /a11y/report لنفس الجهاز
  a11yFailPerIp: { windowSec: 600, max: 10 },  // سر غلط: ١٠ محاولات في ١٠ دقايق لنفس IP
  authedPerUid: { windowSec: 60, max: 60 },    // المسارات اللي بجلسة صاحبها
  publicPerIp: { windowSec: 60, max: 120 },    // الصفحات والردود العامة
};

const LIMITED_A11Y = ["poll", "report"];

/* الحارس: أي كتابة من توكن إيميله مش متحقَّق بترجع 403.
   نفس حماية email_verified اللي كنا عايزينها في قواعد Firestore، بس في الكود
   عشان مفيش خطر إن القواعد تقفل الدخول. استثناء واحد: صاحب المنصة بالـuid
   (الـuid مش ممكن حد يزوّره)، فأي حساب تاني بإيميل شبه إيميله بيتصاد قبل الكتابة. */
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

/* قايمة بيضاء للكتابة: المسارات اللي أي POST/PUT/PATCH/DELETE عليها = كتابة حقيقية.
   أي مسار مش هنا مايتقفلش بالحارس ده، فالقراءة اللي بتيجي كـPOST (زي /automation
   بأكشنز list/runs/ping/types) تفضل شغالة. */
const WRITE_PATHS = [
  "/api/settings/keys",
  "/api/social",
  "/api/permissions/agent",
  "/api/permissions/disconnect",
  "/api/permissions/google/start",
  "/api/permissions/google/setup",
  "/api/permissions/keys/save",
  "/api/permissions/keys/delete",
  "/api/permissions/connect",
  "/api/ask/switch",
  "/api/ask",
  "/api/search",
  "/api/vision",
  "/api/proxy",
  "/api/route",
  "/api/model/generate",
  "/api/tokens/member-add",
  "/api/tokens/member-remove",
  "/api/tokens/register",
  "/api/tokens/revoke",
  "/api/tokens/request",
  "/api/tokens/approve",
  "/api/tokens/deny",
  "/api/tokens/grant-revoke",
  "/api/tokens/rotate",
  "/api/tokens/projects",
  "/jobs",
  "/schedules",
  "/board",
  "/forms",
  "/smalldb",
  "/push",
  "/site",
  "/cf_publish",
];

/* /automation بيشيل قراءة وكتابة في نفس الـPOST — دي الأكشنز القرائية */
const AUTOMATION_READ_ACTIONS = ["list", "runs", "ping", "types", "get", "run_get", "template"];

/* حسابات خدمة داخلية (مش مستخدمين): مابنحطهاش تحت شرط الإيميل */

async function isWriteRequest(req: Request, pathname: string): Promise<boolean> {
  if (WRITE_METHODS.indexOf(req.method) === -1) return false;
  if (WRITE_PATHS.indexOf(pathname) !== -1) return true;
  if (pathname === "/automation") {
    try {
      const body = await req.clone().json();
      const action = String((body && body.action) || "ping").toLowerCase();
      return AUTOMATION_READ_ACTIONS.indexOf(action) === -1;
    } catch {
      return true; /* جسم مش مقروء = نتعامل معاها ككتابة */
    }
  }
  return false;
}

/* المسارات اللي بتتقري/بتتكتب من غير جلسة (لينك الفورم، الموقع المنشور، API عامة) */
const PUBLIC_ROUTES = ["forms", "site", "mini-api", "push", "oauth", "academy"];

function routerJson(body: unknown, status = 200): Response {
  return sharedJson(body, status);
}

function clientIpOf(req: Request): string {
  return clientIp(req);
}

/* ---------- نداء المزوّد: المفتاح بيتقرا من الخزنة، والرد نص بس ---------- */
type ModelAnswer = { ok: boolean; status: number; message?: string; text: string; model?: string; timedOut?: boolean; attempts?: number };

const DEFAULT_MODELS: Record<string, string> = {
  gemini: "gemini-flash-lite-latest",
  anthropic: "claude-3-5-haiku-latest",
  openai: "gpt-4o-mini",
  openrouter: "openai/gpt-4o-mini",
  groq: "llama-3.3-70b-versatile",
};

/* موديل Groq احتياطي شغال على مفتاح الشريك: llama-3.3-70b-versatile مش متاح عليه */
const FALLBACK_GROQ_MODEL = "openai/gpt-oss-120b";

/* حساب كلاودفلير — نفس الافتراضي اللي في deploy-worker.yml، وينفع يتغير من متغير الريبو */
const CF_ACCOUNT = "fbef67374209ddafdb601eae75c3da2a";

async function callModelOnce(
  provider: string,
  key: string,
  opts: { prompt: string; system: string; model: string; maxTokens: number },
): Promise<ModelAnswer> {
  const model = opts.model || DEFAULT_MODELS[provider] || "";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);

  try {
    if (provider === "gemini") {
      const payload: any = {
        contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: opts.maxTokens },
      };
      if (opts.system) payload.systemInstruction = { parts: [{ text: opts.system }] };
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
      const text = ((cand && cand.content && cand.content.parts) || []).map((part: any) => String(part.text || "")).join("");
      return { ok: true, status: 200, text, model };
    }

    if (provider === "anthropic") {
      const payload: any = {
        model,
        max_tokens: opts.maxTokens,
        messages: [{ role: "user", content: opts.prompt }],
      };
      if (opts.system) payload.system = opts.system;
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      const raw = await res.text();
      let data: any = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!res.ok) {
        const msg = (data && data.error && data.error.message) || ("HTTP " + res.status);
        return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model };
      }
      const text = ((data && data.content) || []).map((part: any) => String(part.text || "")).join("");
      return { ok: true, status: 200, text, model };
    }

    const OPENAI_COMPATIBLE: Record<string, string> = {
      openai: "https://api.openai.com/v1/chat/completions",
      openrouter: "https://openrouter.ai/api/v1/chat/completions",
      groq: "https://api.groq.com/openai/v1/chat/completions",
      deepseek: "https://api.deepseek.com/chat/completions",
      zai: "https://api.z.ai/api/paas/v4/chat/completions",
      moonshot: "https://api.moonshot.ai/v1/chat/completions",
      alibaba: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
      minimax: "https://api.minimax.io/v1/chat/completions",
      siliconflow: "https://api.siliconflow.cn/v1/chat/completions",
      stepfun: "https://api.stepfun.com/v1/chat/completions",
      together: "https://api.together.xyz/v1/chat/completions",
      fireworks: "https://api.fireworks.ai/inference/v1/chat/completions",
      xai: "https://api.x.ai/v1/chat/completions",
      perplexity: "https://api.perplexity.ai/chat/completions",
      /* Doubao (Volcengine Ark) و Hunyuan (Tencent) بيتكلموا نفس شكل OpenAI */
      doubao: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
      hunyuan: "https://api.hunyuan.cloud.tencent.com/v1/chat/completions",
    };

    /* ---------- Cloudflare Workers AI: مسار مختلف ----------
       المفتاح توكن API بكلاودفلير، والموديل اسمه فيه شرطة مائلة (@cf/meta/...).
       الرد بيجي في result.response. */
    if (provider === "cloudflare") {
      const cfModel = /^[A-Za-z0-9@/._-]{3,120}$/.test(model || "") ? model : "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
      const res = await fetch("https://api.cloudflare.com/client/v4/accounts/" + CF_ACCOUNT + "/ai/run/" + cfModel, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
          messages: [{ role: "user", content: opts.prompt }],
          max_tokens: Math.max(16, Math.min(2048, opts.maxTokens)),
        }),
        signal: ctrl.signal,
      });
      const raw = await res.text();
      let data: any = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!res.ok || (data && data.success === false)) {
        const msg = (data && data.errors && data.errors[0] && data.errors[0].message) || (data && data.error && data.error.message) || ("HTTP " + res.status);
        return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model: cfModel };
      }
      const out = (data && data.result && (data.result.response || data.result.text)) || "";
      return { ok: true, status: 200, text: String(out), model: cfModel };
    }

    /* ---------- Baidu Qianfan: تبديل المفتاح بسر ----------
       المفتاح بيتخزن في الخزنة على شكل "AK:SK"، وبعدها بيتحوّل لتوكن
       وينده على موديل ERNIE، والرد في result. */
    if (provider === "baidu") {
      const parts = String(key).split(/[:|,]/);
      const ak = (parts[0] || "").trim();
      const sk = (parts[1] || "").trim();
      if (!ak || !sk) return { ok: false, status: 400, message: "مفتاح Baidu لازم يتخزن AK:SK (مفتاح وسر)", text: "", model };
      const tokRes = await fetch("https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=" + encodeURIComponent(ak) + "&client_secret=" + encodeURIComponent(sk), { signal: ctrl.signal });
      const tokJson: any = await tokRes.json().catch(() => null);
      const at = tokJson && tokJson.access_token;
      if (!at) return { ok: false, status: 401, message: "Baidu رفض المفتاح أو السر", text: "", model };
      const bm = model || "ernie-4.5-8k-preview";
      const res = await fetch("https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/" + encodeURIComponent(bm) + "?access_token=" + encodeURIComponent(at), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: opts.prompt }] }),
        signal: ctrl.signal,
      });
      const raw = await res.text();
      let data: any = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!res.ok || (data && data.error_code)) {
        const msg = (data && data.error_msg) || ("HTTP " + res.status);
        return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model: bm };
      }
      return { ok: true, status: 200, text: String((data && data.result) || ""), model: bm };
    }

    const endpoint = OPENAI_COMPATIBLE[provider];
    if (!endpoint) return { ok: false, status: 400, message: "المزوّد ده مش موصول بالموديل لسه", text: "", model };

    const messages: any[] = [];
    if (opts.system) messages.push({ role: "system", content: opts.system });
    messages.push({ role: "user", content: opts.prompt });
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model, messages, max_tokens: opts.maxTokens, temperature: 0.2 }),
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!res.ok) {
      const msg = (data && data.error && (data.error.message || data.error)) || ("HTTP " + res.status);
      return { ok: false, status: res.status, message: String(msg).slice(0, 200), text: "", model };
    }
    const choice = data && data.choices && data.choices[0];
    const text = String((choice && choice.message && choice.message.content) || "");
    return { ok: true, status: 200, text, model };
  } catch (error: any) {
    const aborted = !!(error && (error.name === "AbortError" || /abort/i.test(String(error.message || ""))));
    return {
      ok: false,
      status: aborted ? 504 : 0,
      timedOut: aborted,
      message: aborted ? "المزوّد مردّش في ٤٥ ثانية" : "مفيش اتصال بالمزوّد",
      text: "",
      model,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- إعادة المحاولة على الأعطال العابرة ----------
   اتشاف ٢٩/١٢: أول نداء على /api/model/generate بيرجع خطأ من المزوّد،
   ونفس النداء بالحرف بينجح في المحاولة اللي بعده. الأعطال دي (5xx و«مشغول»)
   عابرة وملهاش علاقة بالطلب ولا بالمفتاح، فإعادة المحاولة بتحلها.
   بس مش كل خطأ يستاهل محاولة تانية: مفتاح مرفوض أو طلب غلط أو تجاوز حد
   إعادة المحاولة معاهم بتضاعف الضغط وبتطوّل انتظار المستخدم على خطأ مش هيتصلح.
   والمهلة (timeout) مش بتتعاد — المحاولة كانت مستنية ٤٥ ثانية خلاص. */
const RETRY_STATUSES = [500, 502, 503, 504, 529];
const RETRY_DELAYS_MS = [400, 900];

export async function retryTransient<T extends { ok: boolean; status: number; timedOut?: boolean }>(
  attempt: () => Promise<T>,
  delays: number[] = RETRY_DELAYS_MS,
): Promise<T & { attempts: number }> {
  let last = await attempt();
  let attempts = 1;
  for (const delay of delays) {
    if (last.ok || last.timedOut || RETRY_STATUSES.indexOf(last.status) === -1) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    last = await attempt();
    attempts++;
  }
  return { ...last, attempts };
}

async function callModel(
  provider: string,
  key: string,
  opts: { prompt: string; system: string; model: string; maxTokens: number },
): Promise<ModelAnswer> {
  return retryTransient(() => callModelOnce(provider, key, opts));
}

/* رسالة الفشل النهائية: بتقول للمستخدم إيه اللي حصل بالظبط وإيه اللي يعمله،
   بدل «model_error» وخلاص. retryable بتقول للواجهة تعرض «جرّب تاني» ولا لأ. */
function describeModelFailure(answer: ModelAnswer) {
  const raw = String(answer.message || "").trim();
  const status = Number(answer.status) || 0;
  const tried = Number(answer.attempts || 1);

  if (
    status === 401 || status === 403 ||
    /api[\s_-]?key not valid|invalid[\s_-]?api[\s_-]?key|incorrect api key|unauthorized|permission|invalid authentication/i.test(raw)
  ) {
    return {
      message: "مفتاح المزوّد مرفوض — النداء مش هيعرف يعدّي بالمفتاح ده",
      hint: "راجع التوكن في صفحة التوكنات، أو اطلب من صاحبه يسمحلك باستخدامه. إعادة المحاولة مش هتصلحه.",
      retryable: false,
      httpStatus: 502,
    };
  }
  if (status === 429) {
    return {
      message: "المزوّد رفض النداء لأن الحد المسموح منه خلص",
      hint: "استنى شوية وجرّب تاني، أو بدّل المزوّد.",
      retryable: true,
      httpStatus: 429,
    };
  }
  if (answer.timedOut) {
    return {
      message: "المزوّد اتأخر ومردّش في ٤٥ ثانية",
      hint: "جرّب تاني، ولو الطلب طويل قصّره — الرد بياخد وقت أطول مع الطلبات الطويلة.",
      retryable: true,
      httpStatus: 504,
    };
  }
  if (status === 0) {
    return {
      message: "مفيش اتصال بين السيرفر والمزوّد",
      hint: "الطلب عدّى من المنصة بس المزوّد مردّش خالص — جرّب تاني.",
      retryable: true,
      httpStatus: 502,
    };
  }
  if (status >= 500) {
    return {
      message: "المزوّد رجع خطأ من عنده بعد " + tried + " محاولات",
      hint: "ده عطل عابر عند المزوّد غالبًا، مش في المنصة — جرّب تاني بعد شوية.",
      retryable: true,
      httpStatus: 502,
    };
  }
  return {
    message: raw || "الموديل مردّش",
    hint: "راجع الطلب — ممكن يكون فيه حاجة المزوّد رفضها (طول، أو صيغة، أو موديل مش متاح).",
    retryable: false,
    httpStatus: 502,
  };
}

/* أي مسار بيقع في استثناء كان بيرجّع صفحة خطأ من Cloudflare من غير CORS،
   فالمتصفح بيقول «Failed to fetch» والمستخدم مش عارف السبب. بنحوّل
   الاستثناء لرد JSON فيه CORS، فالخطأ يبان باسمه.
   (اتشاف ٢٩/١٢: /automation بيرمي استثناء في قراءة القوائم.) */
async function routeGuard<T>(name: string, run: () => Promise<T>): Promise<T | Response> {
  try {
    return await run();
  } catch (error: any) {
    return routerJson({
      error: "route_failed",
      route: name,
      message: String((error && error.message) || error || "خطأ غير معروف"),
    }, 500);
  }
}

/* مسارات الموديل اللي بتقبل توكن وصول pk_… — الاستثناء مربوط بالمسار ده
   وبشكل التوكن مع بعض. مفيش استثناء عام ولا أي مسار تاني. */
const ACCESS_MODEL_PATHS = ["/api/model/generate"];

/* توكنات الأجهزة (dt_…) بتمشي على أدوات معروفة بس (token-core: TOOLS)،
   والبوابة بتاعتها (beginDeviceCall) تكون اتحققت من الصلاحية قبل السطر ده.
   فالسقف هنا: مفيش جلسة، لكن التوكن اتفحص — بيمشي لمسار الأداة بس. */
const DEVICE_TOOL_PATHS = TOOLS.map((tool) => tool.path);

/* البوابة دي بتحدد مين يقدر يعدّي قبل أي حد. اللي شايل توكن فايربيس (جلسة)
   بيمشي زي ما هو. اللي شايل توكن وصول pk_ على مسار موديل بنعديه لـresolveCaller
   هو اللي يقرر — غير كده 401. */
function passesWithAccessToken(req: Request, pathname: string): boolean {
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (isDeviceTokenShape(bearer)) {
    const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    return DEVICE_TOOL_PATHS.indexOf(clean) !== -1;
  }
  if (ACCESS_MODEL_PATHS.indexOf(pathname) === -1) return false;
  return isAccessTokenShape(bearer);
}

/* ---------- توكنات الأجهزة: البوابة قبل البوابة ----------
   أي طلب شايل dt_… بيتفحص هنا قبل resolveAccess وأي دور أو حد معدل:
   توكن مش معروف / ملغي / منتهي = 401 واضح، ومش بيوصل لمسارات المنصة أصلًا.
   التوكن السليم بيتسجل كل نداء ليه (أداة، نجاح، وقت) وبعدها بيكمل. */
async function handleFetch(req: Request, env: Env, exec?: any): Promise<Response> {
  const gate = await beginDeviceCall(req, env, new URL(req.url));
  if (gate.response) return gate.response;
  if (!gate.call) return await routeCore(req, env, exec);

  let res: Response;
  try {
    res = await routeCore(req, env, exec);
  } catch (error) {
    await endDeviceCall(env, gate.call, 500);
    throw error;
  }
  await endDeviceCall(env, gate.call, res.status);
  return res;
}

/* حساب خدمة المنصة؟ (بالـuid أو الإيميل) — بيستخدم مفتاح المنصة والفاتورة على صاحبها. */
function isServiceCaller(env: Env, caller: { uid: string; email: string }): boolean {
  const uid = String((caller && caller.uid) || "");
  if (uid && SERVICE_UIDS.indexOf(uid) !== -1) return true;
  if (uid && String((env as any).WORKER_UID || "") && uid === String((env as any).WORKER_UID)) return true;
  return /@core-agent\.local$/i.test(String((caller && caller.email) || ""));
}

async function routeCore(req: Request, env: Env, exec?: any): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    /* عدّاد الاستهلاك: اسم المسار اللي بيتحوّل لاسم في جدول /api/usage/reads */
    setUsageRoute(route + (sub ? "/" + sub : ""));
    if (!route) {
      /* الجذر بيخدم اللوحة نفسها؛ الـJSON بيفضل لطلبات غير GET ولأي مسار مالوش ملف */
      const rootStatic = await serveStatic(req, exec, env);
      if (rootStatic) return rootStatic;
      return routerJson({ ok: true, worker: "core", routes: ROUTES });
    }

    /* ---------- المتصفح: preflight قبل أي حاجة ----------
       serveStatic بيرد 404 على OPTIONS، والمتصفح بيرفض الطلب كله لو
       الـpreflight مش 2xx. فبنرد هنا قبل الملفات الثابتة. */
    if (route === "browser" && req.method === "OPTIONS") return preflight();

    /* ---------- ملفات من أصل الـWorker: /app/ و /automation/ ----------
       صفحة اللوحة وصفحة الأتمتة، من غير جلسة ولا حدود إرسال (ملفات ثابتة).
       أصل منفصل عن GitHub Pages، فتوكن الجلسة معزول.
       POST /automation بيرجع null ويروح لمحرّك الأتمتة زي ما هو. */
    const staticRes = await serveStatic(req, exec, env);
    if (staticRes) return staticRes;

    const limiterEnv = env as any;
    const ip = clientIpOf(req);

    /* ---------- وضع التجربة ----------
       قبل أي بوابة جلسة: توكن dm_ بيدخل هنا بس، ومبيوصلش لأي مسار تاني.
       مفتاح الإيقاف env.DEMO_MODE = off بيرجّع 503 من غير نشر كود. */
    const demoRes = await demoRoute(req, env, ip, url);
    if (demoRes) return demoRes;

    /* ---------- قناة التليفون: تحقق السر + حدود ---------- */
    if (route === "a11y") {
      if (req.method === "OPTIONS") return preflight();

      const deviceId = String(req.headers.get("x-device-id") || "").trim();

      // محظور من كتر المحاولات الغلط؟ بنرفض قبل أي شغل.
      const fail = await peek(limiterEnv, { scope: "a11y_fail", id: ip, ...LIMITS.a11yFailPerIp });
      if (!fail.allowed) return tooMany(fail.retryAfter);

      // حد النداءات لنفس الجهاز
      if (deviceId && LIMITED_A11Y.indexOf(sub) !== -1) {
        const v = await hit(limiterEnv, { scope: "a11y_" + sub, id: deviceId, ...LIMITS.a11yPerDevice });
        if (!v.allowed) return tooMany(v.retryAfter);
      }

      let res: Response;
      if (sub === "poll") res = await a11y.poll(req, env);
      else if (sub === "report") res = await a11y.report(req, env);
      else if (sub === "rotate") res = await a11y.rotate(req, env);
      else if (sub === "register") res = await a11y.register(req, env);
      else return routerJson({ error: "not_found", route: "a11y", sub }, 404);

      // سر غلط = محاولة فاشلة على الـIP
      if (res.status === 401) await hit(limiterEnv, { scope: "a11y_fail", id: ip, ...LIMITS.a11yFailPerIp });
      return res;
    }

    /* ---------- المتصفح: تقرير المنفّذ ----------
       المنفّذ (GitHub Actions) مالوش جلسة فايربيس، فبيتحقق بمفتاح تشغيل
       عشوائي اتولد عند الطلب واتحفظ هاشه في مستند التشغيل. قبل بوابة
       الجلسة عن قصد، والمسار نفسه بيفحص المفتاح. */
    if (route === "browser") {
      /* طلب المتصفح بيبدأ بـOPTIONS (preflight) قبل الجلسة — لو رجع 401
         المتصفح بيمنع الطلب كله ويقول «Failed to fetch». */
      if (req.method === "OPTIONS") return preflight();
      if (sub === "step") return await browserStep(req, env);
    }

    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);

    /* ---------- الأكاديمية: حسابات وأدوار ----------
       تحت /api/ عن قصد: مجلد الصفحة الثابتة academy/ بيمسك كل /academy/*
       قبل الراوتر (static.ts:83)، فالمسار هناك كان بيرد 404/405 ومش بيوصل
       للدالة خالص. وقبل بوابة الجلسة كمان: أي حساب Firebase (طالب/مدرس)
       بيدخل هنا، والدالة نفسها بتتحقق من التوكن ومن الدور جواها. */
    /* ---------- /api/suite: واجهة البرامج العشرة ----------
       قبل بوابة الجلسة عن قصد: المسار بيتحقق من مفتاح المنصة (pk_…/dt_…)
       جواه، فشغال بتوكن عضو زي أي مسار تاني في /api. */
    if (route === "api" && sub === "suite") return await suiteRoute(req, env, url);

    if (route === "api" && sub === "academy") return await academyRoute(req, env, url);

    /* ---------- النشر اليومي: /api/social ----------
       قبل بوابة الجلسة عن قصد: كل حساب Firebase = عميل (tenant) لوحده،
       والمسار بيتحقق من التوكن جواه وبيعزل كل عميل بمستنده. */
    if (route === "api" && sub === "social") return await socialRoute(req, env, url);

    /* ---------- مين داخل وبأي دور (القرار على السيرفر) ----------
       صاحب المنصة أدمن دايمًا. أي حساب تاني لازم يكون له دور مسجّل
       في Firestore، وإلا الطلب بيقف هنا بـ403 قبل أي مسار. */
    const ownerUser: FirebaseUser | null = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    const access = await resolveAccess(req, env, ownerUser);
    if (access.response) return access.response;
    const user: FirebaseUser | null = access.user;
    const ctx = { user, uid: appUserId(env, user), ip };
    /* ---------- حارس email_verified ----------
       لازم يتنفّذ قبل أي مسار بيكتب — بما فيهم /api/tokens و/api/search
       و/api/ask و/api/route و/readlink، لأنهم كلهم بيتنفّذوا قبل بوابة الحدود.
       توكن إيميله مش متحقَّق: القراءة عادي، وأي كتابة 403.
       الاستثناءات: صاحب المنصة بالـuid (env.WORKER_UID)، وحسابات الخدمة (SERVICE_UIDS). */
    if (user && !user.emailVerified && user.uid !== env.WORKER_UID &&
        SERVICE_UIDS.indexOf(String(user.uid)) === -1 && await isWriteRequest(req, url.pathname)) {
      return routerJson({ error: "email_not_verified" }, 403);
    }

    /* ---------- أقل دور مسموح لكل مسار ----------
       ده الحارس اللي بيخلي الصلاحيات حقيقية: حتى لو حد نادى الـAPI بإيده
       أو عدّل الواجهة، الدور بيتقارن هنا والطلب بيرجع 403. */
    if (user) {
      const need = minRoleFor(route, sub);
      if (!allows(access.role, need)) {
        return routerJson({
          error: "forbidden_role",
          need,
          role: access.role || "",
          message: "دورك (" + (access.role || "بدون دور") + ") مش مسموح له بالمسار ده. أقل دور مطلوب: " + need + ".",
        }, 403);
      }
    }


    /* ---------- المتصفح: تشغيل وقراءة (صاحب المنصة بس، الدور فوق) ---------- */
    if (route === "browser") {
      if (sub === "run" && req.method === "POST") return await browserRun(req, env, ctx);
      if (sub === "run" && req.method === "GET") return await browserGet(env, url, ctx);
      if (sub === "shot" && req.method === "GET") return await browserShot(env, url, ctx);
      return routerJson({ error: "not_found", route: "browser", sub }, 404);
    }

    /* ---------- /api/roles: إدارة الأدوار (أدمن بس) ---------- */
    if (route === "api" && sub === "roles") return await rolesRoute(req, env, url, access);

    /* ---------- /api/tokens: خزنة التوكنات ----------
       قبل بوابة الجلسة، لأن العضو بيشتغل بتوكن وصول (pk_…) مش بجلسة فايربيس.
       المسار نفسه هو اللي بيتحقق من التوكن جواه. */
    if (route === "api" && sub === "tokens") return await tokensRoute(req, env, url);

    /* ---------- /api/search و /api/ask: البحث والجواب للسطح العام ----------
       قبل بوابة الجلسة عن قصد: التطبيق المنشور للناس مالوش مفاتيح، فالمسارين
       دول عامّين ومحدودين من جوّه (حد لكل IP + سقف يومي للمنصة كلها).
       مفتاح الموديل بيتجاب من خزنة المنصة هنا، وعمره ما بيوصل للعميل. */
    if (route === "api" && (sub === "search" || sub === "ask")) {
      return await ask(req, env, ctx, { callModel, pickToken, recordUsage });
    }

    /* ---------- /api/vision: صورة إلى كود ----------
       بياخد جلسة حقيقية (فايربيس) لأن الحد اليومي مربوط بالمستخدم نفسه،
       والمفتاح بيتجاب من خزنة المنصة جوه الملف — مش بيوصل للمتصفح. */
    if (route === "api" && sub === "vision") return await visionRoute(req, env, exec);

    /* ---------- /api/route: مدخل واحد للمنظومة ----------
       بيقرا نفس مفتاح الإيقاف جوه (ask_enabled). مفيش مفتاح هنا. */
    if (route === "api" && sub === "route") {
      /* النداء الداخلي لـ/api/ask و/api/search على طول، مش fetch لنفس الدومين
         (ده بيرجع Cloudflare 1042). */
      const inner = async (path: string, task: string) => {
        const u = new URL(req.url);
        u.pathname = path;
        u.search = "?q=" + encodeURIComponent(task);
        /* الهاندلر بيقرا السؤال من جسم JSON (body.q) مش من الـquery */
        return await ask(
          new Request(u.toString(), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ q: task, question: task }),
          }),
          env, ctx, { callModel, pickToken, recordUsage },
        );
      };
      return await routeRun(req, env, ctx, { inner });
    }

    /* ---------- اقرا لينك ---------- */
    if (route === "readlink") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const v = await hit(limiterEnv, { scope: "uid_readlink", id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
      return await readlink.fetch(req, env);
    }

    /* ---------- حد الإرسال: بمعرّف المستخدم لو مسجل، وبالـIP لو عام ---------- */
    if (req.method !== "OPTIONS") {
      if (user) {
        const v = await hit(limiterEnv, { scope: "uid_" + route, id: user.uid, ...LIMITS.authedPerUid });
        if (!v.allowed) return tooMany(v.retryAfter);
      } else if (PUBLIC_ROUTES.indexOf(route) !== -1) {
        const v = await hit(limiterEnv, { scope: "ip_" + route, id: ip, ...LIMITS.publicPerIp });
        if (!v.allowed) return tooMany(v.retryAfter);
      } else if (passesWithAccessToken(req, url.pathname)) {
        /* توكن وصول على مسار موديل: بنحدّه بالـIP هنا، وresolveCaller جوه هو اللي
           بيتحقق من التوكن ويقرر (لو رجّع null → 401 من المسار نفسه). */
        const v = await hit(limiterEnv, { scope: "ip_" + route, id: ip, ...LIMITS.publicPerIp });
        if (!v.allowed) return tooMany(v.retryAfter);
      } else {
        return routerJson({ error: "sign_in_required" }, 401);
      }
    }

    if (req.method === "OPTIONS") return preflight();

    /* ---------- /api/proxy: أي مزوّد بمفتاح على السيرفر ----------
       نفس حماية /api/model/generate بالحرف: جلسة أو توكن وصول، حد لكل
       مستخدم، والمفتاح بيتقرا من خزنة التوكنات جوه الـworker.
       المتصفح بيبعت اسم المزوّد والنموذج والنص — والمفتاح عمرو ما بيرجع له. */
    if (route === "api" && sub === "proxy") {
      if (req.method !== "POST") return routerJson({ error: "method_not_allowed" }, 405);
      const found = await resolveCallerDetailed(req, env, exec);
      const caller = found.caller;
      if (!caller && found.lookup === "quota") return routerJson({ error: "quota_exhausted", retryable: true }, 503);
      if (!caller && found.lookup === "failed") return routerJson({ error: "token_lookup_failed", retryable: true }, 503);
      /* توكن جهاز مرفوض: 401 واضح بالسبب — مش «سجّل دخول» */
      if (!caller && found.reason) {
        return routerJson({ error: "token_" + found.reason, message: denyMessage(found.reason) }, 401);
      }
      if (!caller) return routerJson({ error: "sign_in_required" }, 401);

      const perCaller = await hit(limiterEnv, { scope: "proxy_" + caller.uid, id: caller.uid, ...LIMITS.authedPerUid });
      if (!perCaller.allowed) return tooMany(perCaller.retryAfter);

      let body: any = null;
      try { body = await req.json(); } catch { return routerJson({ error: "bad_json" }, 400); }

      const provider = String((body && body.provider) || "").trim().toLowerCase();
      const model = String((body && body.model) || "").replace(/[^A-Za-z0-9._:\/-]/g, "").slice(0, 80);
      const prompt = String((body && (body.prompt || body.text)) || "").trim();
      if (!provider || !prompt || prompt.length > 30000) return routerJson({ error: "provider_and_prompt_required" }, 400);

      const pick = await pickToken(env, caller, provider);
      if (!pick) {
        return routerJson({
          error: "no_token",
          provider,
          hint: "مفيش توكن " + provider + " في الخزنة. ضيفه من صفحة المزوّدين أو اطلب إذن استخدام من صاحبه.",
        }, 409);
      }

      /* مزوّدو المحتوى المدفوع: صور/فيديو/صوت — مسارهم مختلف عن الشات */
      if (MEDIA_PROVIDERS.indexOf(provider) !== -1) {
        const media = await callMedia(provider, pick.secret, { prompt, model });
        await recordUsage(env, pick, caller, {
          model: media.model || model,
          charsIn: prompt.length,
          charsOut: (media.url || media.text || "").length,
          ok: media.ok,
        });
        if (!media.ok) {
          return routerJson({ error: "media_error", status: media.status, message: media.message }, media.status === 0 ? 502 : Math.min(599, Number(media.status) || 502));
        }
        return routerJson({ ok: true, provider, url: media.url || "", text: media.text || "", model: media.model || model });
      }

      const answer = await callModel(provider, pick.secret, {
        prompt,
        system: String((body && body.system) || "").slice(0, 4000),
        model,
        maxTokens: Math.max(16, Math.min(4096, Number(body && body.maxTokens) || 512)),
      });

      await recordUsage(env, pick, caller, {
        model: answer.model || model,
        charsIn: prompt.length,
        charsOut: answer.text.length,
        ok: answer.ok,
      });

      if (!answer.ok) {
        return routerJson({ error: "model_error", status: answer.status, message: answer.message }, answer.status === 0 ? 502 : Math.min(599, Number(answer.status) || 502));
      }
      return routerJson({ ok: true, text: answer.text, model: answer.model || model, provider });
    }

    /* ---------- /api/model/generate: نداء موديل بمفتاح من خزنة التوكنات ----------
       اللي بينده: جلسة فايربيس (صاحب المنصة) أو توكن وصول pk_… (عضو).
       المفتاح بيتختار بالترتيب: توكنه هو ← توكن اتسمح له بيه ← مفتاح المنصة
       على السيرفر. المفتاح عمره ما بيوصل للمتصفح، وكل نداء بيتسجل على صاحب
       التوكن اللي اشتغل — مش على المنصة. */
    if (route === "api" && sub === "model" && parts[2] === "generate") {
      if (req.method !== "POST") return routerJson({ error: "method_not_allowed" }, 405);

      /* exec بيتنقل عشان عدّاد التوكن يشتغل في الخلفية (waitUntil) بدل ما النداء يستناه */
      const found = await resolveCallerDetailed(req, env, exec);
      const caller = found.caller;
      /* فشل قراءة التوكن مش «مش مسجل دخول» — لازم يبان على حقيقته */
      if (!caller && found.lookup === "quota") {
        /* الحد اليومي لفايربيس خلص: بنقول الحقيقة بدل «مش مسجل دخول» */
        return routerJson({
          error: "quota_exhausted",
          message: "الحد اليومي لقراءة قاعدة البيانات خلص — المنصة مش قادرة تقرا دلوقتي. بيرجع حوالي ١٠ الصبح بتوقيت القاهرة.",
          hint: "دي مش مشكلة في حسابك ولا في التوكن. استنى لحد ما الحد يتجدد.",
          retryable: true,
        }, 503);
      }
      if (!caller && found.lookup === "failed") {
        return routerJson({
          error: "token_lookup_failed",
          message: "مش قادرين نقرا توكن الوصول دلوقتي — دي مش مشكلة في تسجيل دخولك",
          hint: "جرّب تاني بعد شوية. لو اتكرر، قول لمستر يوسف إن قراءة التوكنات واقعة.",
          retryable: true,
        }, 503);
      }
      /* توكن جهاز مرفوض: 401 واضح بالسبب — مش «سجّل دخول» */
      if (!caller && found.reason) {
        return routerJson({ error: "token_" + found.reason, message: denyMessage(found.reason) }, 401);
      }
      if (!caller) return routerJson({ error: "sign_in_required" }, 401);

      /* بوابة العضوية: الجلسة لازم يكون لها حق واضح (توكن وصول، صاحب المنصة،
         حساب خدمة، أو عضو صفه active). أي حساب داخل بجوجل لوحده بيترفض 403. */
      const access = await modelAccess(env, caller);
      if (!access.allow) {
        return routerJson({
          error: "not_a_member",
          message: "الحساب ده مش عضو في المنصة — صاحب المنصة يضيفك الأول، وبعدها الاستخدام يشتغل.",
          hint: "لو انت صاحب المنصة، ادخل بالإيميل بتاعه أو بتوكن الوصول.",
        }, 403);
      }

      const perCaller = await hit(limiterEnv, { scope: "model_" + caller.uid, id: caller.uid, ...LIMITS.authedPerUid });
      if (!perCaller.allowed) return tooMany(perCaller.retryAfter);

      let body: any = null;
      try { body = await req.json(); } catch { return routerJson({ error: "bad_json" }, 400); }

      const prompt = String((body && (body.prompt || body.text)) || "").trim();
      if (!prompt || prompt.length > 30000) return routerJson({ error: "prompt_required" }, 400);
      const system = String((body && body.system) || "").slice(0, 4000);
      let provider = String((body && body.provider) || "gemini").trim().toLowerCase();
      let model = String((body && body.model) || "").replace(/[^A-Za-z0-9._:\/-]/g, "").slice(0, 80);
      const maxTokens = Math.max(64, Math.min(8192, Number(body && body.maxTokens) || 2048));

      /* مشروع؟ لازم اللي بينده يشوفه، وإلا النداء بيترفض */
      const projectId = String((body && body.project_id) || "").slice(0, 60);
      let project: any = null;
      if (projectId) {
        project = await projectForUse(env, caller, projectId);
        if (!project) return routerJson({ error: "project_not_allowed" }, 403);
      }

      let pick = await pickToken(env, caller, provider);
      /* مفتاح الشريك: النداء اللي جاي بتوكن وصول (مش صاحب المنصة) ومفيش له توكن
         ولا إذن، بيروح على مفتاح الشريك (Groq) بموديل شغال عليه — استهلاكه على
         الشريك ومش بياكل من مفتاح صاحب المنصة. لو السر مش متسجّل، زي ما كان.
         القرار كله في usesPartnerKey: عضو عنده مفتاحه أو موافقة دايمة عمره ما
         بيتحوّل للشريك — وإلا كانت الموافقة بتتلغي. */
      const partnerKey = String(env.AI_KEY_PARTNER || "").trim();
      if (usesPartnerKey({
        partnerKey,
        callerKind: caller.kind,
        callerEmail: caller.email,
        ownerEmail: String(env.OWNER_EMAIL || ""),
        provider,
        pick,
      })) {
        const askedGroq = provider === "groq";
        provider = "groq";
        model = askedGroq && model ? model : FALLBACK_GROQ_MODEL;
        pick = {
          kind: "platform",
          tokenId: "platform:groq:partner",
          provider: "groq",
          ownerUid: caller.uid,
          ownerEmail: caller.email,
          secret: partnerKey,
        };
      }
      /* حساب الخدمة: لو طلب مزوّد مالوش مفتاح في الخزنة (زي groq بعد ما التحويل
         للشريك وقف)، بيروح على مفتاح المنصة — الفاتورة على صاحب المنصة، مش 409.
         القرار من صاحب المنصة: الإيجنت مايقفش، والاستهلاك على المنصة. */
      if (!pick && isServiceCaller(env, caller)) {
        const platformKey = String(env.GEMINI_API_KEY || (env as any).GOOGLE_API_KEY || "").trim();
        if (platformKey) {
          provider = "gemini";
          model = "";
          pick = {
            kind: "platform",
            tokenId: PLATFORM_TOKEN,
            provider: "gemini",
            ownerUid: "",
            ownerEmail: String(env.OWNER_EMAIL || ""),
            secret: platformKey,
          };
        }
      }

      if (!pick) {
        return routerJson({
          error: "no_token",
          provider,
          hint: "مفيش توكن " + provider + " في الخزنة. ضيفه من صفحة التوكنات أو اطلب إذن استخدام من صاحبه.",
        }, 409);
      }

      let answer = await callModel(provider, pick.secret, { prompt, system, model, maxTokens });
      /* Groq: مش كل مفتاح متاح عليه الموديل الافتراضي — 404 «موديل مش موجود»
         بيترجع بموديل شغال بدل ما النداء يفشل. */
      if (!answer.ok && provider === "groq" && Number(answer.status) === 404 && model !== FALLBACK_GROQ_MODEL) {
        model = FALLBACK_GROQ_MODEL;
        answer = await callModel(provider, pick.secret, { prompt, system, model, maxTokens });
      }
      if (!answer.ok) {
        await recordUsage(env, pick, caller, {
          model: answer.model || model,
          charsIn: prompt.length + system.length,
          charsOut: 0,
          ok: false,
          project_id: projectId,
          project_name: project ? String(project.name || "") : "",
        });
        const fail = describeModelFailure(answer);
        return routerJson({
          error: "model_error",
          status: answer.status,
          message: fail.message,
          hint: fail.hint,
          retryable: fail.retryable,
          attempts: Number(answer.attempts || 1),
        }, fail.httpStatus);
      }

      await recordUsage(env, pick, caller, {
        model: answer.model || model,
        charsIn: prompt.length + system.length,
        charsOut: answer.text.length,
        ok: true,
        project_id: projectId,
        project_name: project ? String(project.name || "") : "",
      });
      return routerJson({
        ok: true,
        text: answer.text,
        model: answer.model || model,
        billed_to: pick.ownerEmail,
        token_kind: pick.kind,
        key_source: pick.tokenId === "platform:groq:partner" ? "partner" : pick.kind,
      });
    }

    /* ---------- /api/settings/keys: مفاتيح المزوّدين المشفّرة على السيرفر ----------
       بينقل ويخزّن الـciphertext زي ما هو — مفيش فك تشفير على السيرفر خالص.
       مفتاح التشفير (رمز الخزنة) على جهاز المستخدم بس، فالـWorker مش قادر يقرا المفاتيح.
       أي كتابة مش مشفّرة بتترفض عشان ما يرجعش نص مكشوف تاني. */
    if (route === "api" && sub === "settings" && parts[2] === "keys") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);

      const readSettingsRow = async () => {
        try {
          const doc = await fsJson(env as any, "/settings/owner");
          return doc ? docToRow(doc) : {};
        } catch { return {}; }
      };

      if (req.method === "GET") {
        const row = await readSettingsRow();
        const data = (row && row.data) || {};
        return routerJson({ ok: true, keys: (data && data.keys) || null });
      }

      if (req.method === "PUT" || req.method === "POST") {
        let body: any = null;
        try { body = await req.json(); } catch { return routerJson({ error: "bad_json" }, 400); }
        const keys = body && body.keys;
        if (!keys || typeof keys !== "object" || Array.isArray(keys)) return routerJson({ error: "keys_required" }, 400);
        if (!keys.enc || String(keys.v) !== "1") return routerJson({ error: "not_encrypted" }, 400);
        const row = await readSettingsRow();
        const data = Object.assign({}, (row && row.data) || {}, { keys });
        const next: Record<string, unknown> = Object.assign({}, row || {}, { data, updated_at: nowISO() });
        delete next.id;
        await putDoc(env as any, "settings", "owner", next);
        return routerJson({ ok: true });
      }

      return routerJson({ error: "method_not_allowed" }, 405);
    }

    /* ---------- /api/evaluation و/api/finance: محرك التقييم والمالية ---------- */
    if (route === "api" && (sub === "evaluation" || sub === "finance")) {
      return orbitRoute(req, env as any, user, String(sub), parts.slice(2));
    }

    /* ---------- /api/vault: خزنة أسرار السيرفر (أدمن بس، ومفيش رد بيرجّع السر) ---------- */
    if (route === "api" && sub === "vault") {
      return vaultRoute(req, env as any, user, parts.slice(2));
    }

    /* ---------- /api/sources: مزامنة المصادر (أدمن بس، كل عملية في audit_logs) ---------- */
    if (route === "api" && sub === "sources") {
      return sourcesRoute(req, env as any, user, parts.slice(2));
    }

    /* ---------- /api/permissions: صفحة الصلاحيات (جلسة صاحبها بس) ----------
       الصفحة بتاخد الحالة، بتوصل وتفصل، وبتوقف الوكيل. التوكنز بتتخزن
       مشفّرة على السيرفر ومابترجعش في أي رد. */
    /* ---------- /api/usage/reads: استهلاك فايربيس من الذاكرة (المالك بس) ----------
       صفر قراءات: الجدول في ذاكرة الـisolate، وبيتصفّر كل ساعة. */
    if (route === "api" && sub === "usage" && parts[2] === "reads") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const ownerUid = String(env.OWNER_APP_UID || "");
      if (!ownerUid || appUserId(env, user) !== ownerUid) return routerJson({ error: "not_owner" }, 403);
      /* عدّاد اليوم الكامل من فايربيس + اللي لسه في ذاكرة الـisolate ده */
      const day = url.searchParams.get("day") || "";
      let daily: any = null;
      try { daily = await readUsageDaily(env, day); } catch { daily = null; }
      return routerJson({ ...usageSnapshot(), daily });
    }

    /* ---------- /api/usage/tokens: عدّاد التوكنز من فايربيس (المالك بس) ----------
       ٣ قراءات بس: مستند اليوم، مستند الشهر، ومستند الإجمالي. */
    if (route === "api" && sub === "usage" && parts[2] === "tokens") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const ownerUid2 = String(env.OWNER_APP_UID || "");
      if (!ownerUid2 || appUserId(env, user) !== ownerUid2) return routerJson({ error: "not_owner" }, 403);
      const day = url.searchParams.get("day") || "";
      let tokens: any = null;
      try { tokens = await readUsageTokens(env, day); } catch { tokens = null; }
      return routerJson({ ...(tokens || { source: "unreadable" }) });
    }

    if (route === "api" && sub === "permissions") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      return await permissionsRoute(req, env, ctx);
    }

    /* ---------- /oauth/google/callback: رجوع جوجل من غير جلسة ----------
       بيتحقق من الـstate اللي اتخزن على السيرفر، وبيحوّل الكود لتوكنز. */
    if (route === "oauth") return await oauthRoute(req, env, url);

    if (route === "jobs") return await jobs(req, env, ctx);
    if (route === "schedules") return await schedules(req, env, ctx);
    if (route === "board") return await board(req, env, ctx);
    if (route === "forms") return await forms(req, env, ctx);
    if (route === "smalldb") return await smalldb(req, env, ctx);
    if (route === "mini-api") return await miniApi(req, env, ctx);
    if (route === "site") return await site(req, env, ctx);
    if (route === "push") return await push(req, env, ctx);
    if (route === "cf_publish") return await cfPublish(req, env, ctx);
    if (route === "automation") return await routeGuard("automation", () => automationEngine(req, env, ctx));

    return routerJson({ error: "not_found", route }, 404);
}

/* ---------- الـcron: كل دقيقة ----------
   بيحوّل الجدولة المستحقة لمهام، بينفّذ الطابور، وكل ٥ دقايق يبعت إشعارات. */
async function handleScheduled(event: any, env: Env, ctx: any): Promise<void> {
    /* كل خطوة لوحدها: فشل واحدة مش بيوقف التانية، والسبب بيتسجل باسم
       العملية عشان اللوج يقول إيه اللي وقع بالظبط (خصوصًا quota_exhausted). */
    const step = async (name: string, fn: () => Promise<unknown>) => {
      setUsageRoute("cron:" + name);
      try {
        return await fn();
      } catch (error: any) {
        const msg = String((error && error.message) || error || "unknown");
        const quota = String((error && error.code) || "") === "quota_exhausted" || /quota_exhausted|firestore_429/i.test(msg);
        console.error("[cron] " + name + (quota ? " QUOTA_EXHAUSTED " : " failed ") + msg.slice(0, 200));
        return null;
      }
    };
    const run = async () => {
      await step("tickSchedules", () => tickSchedules(env));
      await step("runQueue", () => runQueue(env, 5));
      await step("runDueAutomations", () => runDueAutomations(env));
      await step("socialTick", () => socialTick(env));
      await step("runAlmostasharChecks", () => runAlmostasharChecks(env));
      /* مهام اليوم على الساعة بتوقيت القاهرة (تقرير، فيديو، فحص أمني، نسخة احتياطية).
         الـcron بييجي كل دقيقة، والدالة دي بتقرر الميعاد وبتمنع التكرار. */
      await step("runDailyJobs", () => runDailyJobs(env, event));
      const minute = new Date(Number(event && event.scheduledTime) || Date.now()).getUTCMinutes();
      // جسر التقرير اليومي: كل ١٠ دقايق بيحاول، والكتابة نفسها مرة واحدة في اليوم.
      if (minute % 10 === 0) {
        try {
          const bridge = await syncDailyReport(env);
          /* الجسر بيرجع سبب الفشل في note بدل ما يرمي — لازم يبان في اللوج،
             إلا حالة «التقرير موجود بالفعل» لأنها الحالة الطبيعية. */
          if (bridge && bridge.written === false && bridge.note && bridge.note.indexOf("موجود بالفعل") === -1) {
            console.error("[jobs] daily report bridge:", String(bridge.note).slice(0, 240));
          }
        } catch (error) {
          console.error("[jobs] daily report bridge threw:", String((error && (error as any).message) || error).slice(0, 240));
        }
      }
      if (minute % 10 === 0) {
        await step("browserCleanup", () => browserCleanup(env));
      }
      if (minute % 5 === 0) {
        try { await sendPushes(env); } catch { /* الإشعارات مش حرجة */ }
        try { await sendAlmostasharPushes(env); } catch { /* إشعارات المستشار مش حرجة */ }
      }
      /* عدّاد القراءات اليومي: كتابة واحدة كل دورة بفرق القراءات المتراكم */
      await step("flushUsage", () => flushUsageDaily(env));
      await step("flushTokens", () => flushUsageTokens(env));
    };
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(run());
    else await run();
}

export default {
  /* كل رد بيمر من هنا: المسارات الحساسة بتفقد نجمة CORS (tightenCors). */
  fetch: (req: Request, env: Env, exec?: any) =>
    handleFetch(req, env, exec).then((res) => tightenCors(req, res)),
  scheduled: handleScheduled,
};
