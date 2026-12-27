// Worker واحد لكل الدوال — كل دالة على مسار.
import { whoami } from "../_shared/auth.ts";
import { hit, peek, tooMany } from "../_shared/ratelimit.ts";
import readlink from "../readlink/index.ts";
import * as a11y from "../a11y/index.ts";

export interface Env {
  FIREBASE_PROJECT_ID: string;
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
  FIREBASE_API_KEY?: string;
  WORKER_EMAIL?: string;
  WORKER_PASSWORD?: string;
}

const ROUTES = ["a11y", "readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "daily-digest", "cf_publish"];

/* حدود الإرسال — كلها في مكان واحد عشان تبقى مفهومة ومظبوطة */
const LIMITS = {
  a11yPerDevice: { windowSec: 60, max: 60 },   // /a11y/poll و /a11y/report لنفس الجهاز
  a11yFailPerIp: { windowSec: 600, max: 10 },  // سر غلط: ١٠ محاولات في ١٠ دقايق لنفس IP
  authedPerUid: { windowSec: 60, max: 30 },    // /readlink و /jobs و /board لنفس الحساب
};

const LIMITED_A11Y = ["poll", "report"];
const LIMITED_AUTHED = ["readlink", "jobs", "board"];

function routerJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type, x-device-id, x-device-secret",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function clientIp(req: Request): string {
  const raw = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "";
  return String(raw).split(",")[0].trim() || "unknown";
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });

    const limiterEnv = env as any;

    /* ---------- قناة التليفون: تحقق السر + حدود ---------- */
    if (route === "a11y") {
      if (req.method === "OPTIONS") return routerJson({}, 204);

      const ip = clientIp(req);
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

    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });

    /* ---------- اقرا لينك ---------- */
    if (route === "readlink") {
      if (!user) return routerJson({ error: "sign_in_required" }, 401);
      const v = await hit(limiterEnv, { scope: "uid_readlink", id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
      return await readlink.fetch(req, env);
    }

    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);
    if (!user) return routerJson({ error: "sign_in_required" }, 401);

    if (LIMITED_AUTHED.indexOf(route) !== -1) {
      const v = await hit(limiterEnv, { scope: "uid_" + route, id: user.uid, ...LIMITS.authedPerUid });
      if (!v.allowed) return tooMany(v.retryAfter);
    }

    return routerJson({ error: "not_migrated_yet", route }, 501);
  },
};
