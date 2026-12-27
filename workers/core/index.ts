// Worker واحد لكل الدوال — كل دالة على مسار.
import { whoami } from "../_shared/auth.ts";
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

function routerJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/+/, "").split("/");
    const route = parts[0];
    const sub = parts[1] || "";
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });
    const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
    if (route === "a11y") {
      if (req.method === "OPTIONS") return routerJson({}, 204);
      if (sub === "poll") return await a11y.poll(req, env);
      if (sub === "report") return await a11y.report(req, env);
      if (sub === "rotate") return await a11y.rotate(req, env);
      if (sub === "register") return await a11y.register(req, env);
      return routerJson({ error: "not_found", route: "a11y", sub }, 404);
    }
    if (route === "readlink") return await readlink.fetch(req, env);
    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);
    if (!user) return routerJson({ error: "sign_in_required" }, 401);
    return routerJson({ error: "not_migrated_yet", route }, 501);
  },
};
