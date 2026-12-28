// Worker واحد لكل الدوال — كل دالة على مسار.
import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { hit, peek, tooMany } from "../_shared/ratelimit.ts";
import { appUserId } from "../_shared/owner.ts";
import { clientIp, json as sharedJson, preflight } from "../_shared/http.ts";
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
import { runAlmostasharChecks, sendAlmostasharPushes } from "../almostashar/index.ts";
import { serveStatic } from "./static.ts";
import { permissionsRoute, oauthRoute } from "./permissions.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { putDoc, nowISO } from "../_shared/db.ts";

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
const ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "cf_publish", "automation", "api", "oauth"];

/* حدود الإرسال — كلها في مكان واحد عشان تبقى مفهومة ومظبوطة */
const LIMITS = {
  a11yPerDevice: { windowSec: 60, max: 60 },   // /a11y/poll و /a11y/report لنفس الجهاز
  a11yFailPerIp: { windowSec: 600, max: 10 },  // سر غلط: ١٠ محاولات في ١٠ دقايق لنفس IP
  authedPerUid: { windowSec: 60, max: 60 },    // المسارات اللي بجلسة صاحبها
  publicPerIp: { windowSec: 60, max: 120 },    // الصفحات والردود العامة
};

const LIMITED_A11Y = ["poll", "report"];

/* المسارات اللي بتتقري/بتتكتب من غير جلسة (لينك الفورم، الموقع المنشور، API عامة) */
const PUBLIC_ROUTES = ["forms", "site", "mini-api", "push", "oauth"];

function routerJson(body: unknown, status = 200): Response {
  return sharedJson(body, status);
}

function clientIpOf(req: Request): string {
  return clientIp(req);
}

export default {
  async fetch(req: Request, env: Env, exec?: any): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });

    /* ---------- ملفات من أصل الـWorker: /app/ و /automation/ ----------
       صفحة اللوحة وصفحة الأتمتة، من غير جلسة ولا حدود إرسال (ملفات ثابتة).
       أصل منفصل عن GitHub Pages، فتوكن الجلسة معزول.
       POST /automation بيرجع null ويروح لمحرّك الأتمتة زي ما هو. */
    const staticRes = await serveStatic(req, exec);
    if (staticRes) return staticRes;

    const limiterEnv = env as any;
    const ip = clientIpOf(req);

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

    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);

    const user: FirebaseUser | null = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    const ctx = { user, uid: appUserId(env, user), ip };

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
      } else {
        return routerJson({ error: "sign_in_required" }, 401);
      }
    }

    if (req.method === "OPTIONS") return preflight();

    /* ---------- /api/model/generate: نداء موديل بمفتاح السيرفر ----------
       المفتاح في أسرار الـWorker، وعمره ما بيوصل للمتصفح. لازم جلسة، ومفيش أي
       تخزين للردود — النداء بيروح للموديل ويرجع النص بس. */
    if (route === "api" && sub === "model" && parts[2] === "generate") {
      if (req.method !== "POST") return routerJson({ error: "method_not_allowed" }, 405);
      if (!user) return routerJson({ error: "sign_in_required" }, 401);

      const envAny = env as any;
      const serverKey = String(
        envAny.GEMINI_API_KEY || envAny.GOOGLE_API_KEY || envAny.GEMINI_KEY || envAny.GOOGLE_GEMINI_KEY || ""
      ).trim();
      if (!serverKey) return routerJson({ error: "no_server_key", hint: "ضيف GEMINI_API_KEY في أسرار الـWorker" }, 503);

      let body: any = null;
      try { body = await req.json(); } catch { return routerJson({ error: "bad_json" }, 400); }

      const prompt = String((body && (body.prompt || body.text)) || "").trim();
      if (!prompt || prompt.length > 30000) return routerJson({ error: "prompt_required" }, 400);
      const system = String((body && body.system) || "").slice(0, 4000);
      const model = String((body && body.model) || "gemini-flash-lite-latest").replace(/[^A-Za-z0-9._-]/g, "");
      const maxTokens = Math.max(64, Math.min(8192, Number(body && body.maxTokens) || 2048));

      const payload: any = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
      };
      if (system) payload.systemInstruction = { parts: [{ text: system }] };

      const upstream = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(serverKey),
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
      );
      const raw = await upstream.text();
      let data: any = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!upstream.ok) {
        const msg = (data && data.error && data.error.message) || ("HTTP " + upstream.status);
        return routerJson({ error: "model_error", status: upstream.status, message: String(msg).slice(0, 200) }, upstream.status === 429 ? 429 : 502);
      }
      const cand = data && data.candidates && data.candidates[0];
      const text = ((cand && cand.content && cand.content.parts) || []).map((part: any) => String(part.text || "")).join("");
      return routerJson({ ok: true, text, model });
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

    /* ---------- /api/permissions: صفحة الصلاحيات (جلسة صاحبها بس) ----------
       الصفحة بتاخد الحالة، بتوصل وتفصل، وبتوقف الوكيل. التوكنز بتتخزن
       مشفّرة على السيرفر ومابترجعش في أي رد. */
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
    if (route === "automation") return await automationEngine(req, env, ctx);

    return routerJson({ error: "not_found", route }, 404);
  },

  /* ---------- الـcron: كل دقيقة ----------
     بيحوّل الجدولة المستحقة لمهام، بينفّذ الطابور، وكل ٥ دقايق يبعت إشعارات. */
  async scheduled(event: any, env: Env, ctx: any): Promise<void> {
    const run = async () => {
      try { await tickSchedules(env); } catch { /* دورة فاشلة مش بتوقف اللي بعدها */ }
      try { await runQueue(env, 5); } catch { /* نفس الحكاية */ }
      try { await runDueAutomations(env); } catch { /* الأتمتة المجدولة مش حرجة */ }
      try { await runAlmostasharChecks(env); } catch { /* فحص المستشار مش حرج */ }
      const minute = new Date(Number(event && event.scheduledTime) || Date.now()).getUTCMinutes();
      // جسر التقرير اليومي: كل ١٠ دقايق بيحاول، والكتابة نفسها مرة واحدة في اليوم.
      if (minute % 10 === 0) {
        try { await syncDailyReport(env); } catch { /* الجسر مش حرج */ }
      }
      if (minute % 5 === 0) {
        try { await sendPushes(env); } catch { /* الإشعارات مش حرجة */ }
        try { await sendAlmostasharPushes(env); } catch { /* إشعارات المستشار مش حرجة */ }
      }
    };
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(run());
    else await run();
  },
};
