// Worker واحد لكل الدوال — كل دالة على مسار.
import readlink from "../readlink/index.ts";
import { smalldb } from "../smalldb/index.ts";
import { miniApi } from "../mini-api/index.ts";
import { board } from "../board/index.ts";
import { schedules } from "../schedules/index.ts";
import { cfPublish } from "../cf_publish/index.ts";

export interface Env {
  FIREBASE_PROJECT_ID: string;
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
  FIREBASE_API_KEY?: string;
  WORKER_EMAIL?: string;
  WORKER_PASSWORD?: string;
  OWNER_APP_UID?: string;
}

const ROUTES = ["readlink", "jobs", "forms", "board", "schedules", "smalldb", "mini-api", "site", "push", "daily-digest", "cf_publish"];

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
    try {
      return await route(req, env);
    } catch (error) {
      const detail = String((error as Error)?.message || error).slice(0, 200);
      return routerJson({ error: "worker_exception", detail }, 500);
    }
  },
};

async function route(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/+/, "").split("/")[0];
    if (!route) return routerJson({ ok: true, worker: "core", routes: ROUTES });
    if (route === "readlink") return await readlink.fetch(req, env);
    if (route === "smalldb") return await smalldb(req, env);
    if (route === "mini-api") return await miniApi(req, env);
    if (route === "board") return await board(req, env);
    if (route === "schedules") return await schedules(req, env);
    if (route === "cf_publish") return await cfPublish(req, env);
    if (ROUTES.indexOf(route) === -1) return routerJson({ error: "not_found", routes: ROUTES }, 404);
    return routerJson({ error: "not_migrated_yet", route }, 501);
}
