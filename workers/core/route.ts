/* ============================================================
 /api/route — مدخل واحد للمنظومة.
 ------------------------------------------------------------
 بياخد مهمة بالعربي، يختار الأداة من السجل (tool-registry.ts)،
 وينفّذها. المهام اللي محتاجة ملفات أو برامج (MarkItDown، apksigner،
 PWABuilder، MCP) مش بتتنفذ جوه الـworker — بترجع 501 بـneeds_actions.

 مفتاح التشغيل: نفس مفتاح /api/ask — settings/owner.ask_enabled.
 مقفول = مفيش أي نداء، ولا حتى مجاني. ولو فايرستور واقع = مقفول.

 كل أداة بتتسجّل في الرد: اسمها، وقتها، وحالتها (ok/fail) — للمراجعة.
 مفيش أي مفتاح في الملف ده.
 ============================================================ */

import { json, preflight, readJson, clientIp } from "../_shared/http.ts";
import { hit } from "../_shared/ratelimit.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { TOOLS, type Tool } from "./tool-registry.ts";

const SETTINGS_COLL = "settings";
const SETTINGS_ID = "owner";
const SWITCH_KEY = "ask_enabled";

const LIMITS = { perIpPerMinute: 30, maxTask: 400 };

const WIKI_UA = "egypt-one-pro-router/1.0 (+https://core.yy01035336255.workers.dev/)";

const INTENT: [string, string[]][] = [
  ["search", ["ابحث", "ابحثلي", "لينك", "لينكات", "مصادر", "روابط", "بحث"]],
  ["docs", ["حوّل", "حول", "استخرج النص", "markdown", "ملف word", "pdf"]],
  ["apk", ["وقّع", "وقع", "apk", "توقيع"]],
  ["pwa", ["pwa", "تطبيق ويب"]],
  ["files", ["اقرا", "اقرأ", "افتح الملف", "محتوى الملف"]],
  ["text", ["مين", "ايه", "إيه", "ليه", "كيف", "اشرح", "سؤال", "؟"]],
];

export function classify(task: string): string {
  for (const [cap, words] of INTENT) if (words.some((w) => task.includes(w))) return cap;
  return "text";
}

function score(t: Tool): number {
  return t.quality * 20 - (t.latency_ms / 1000) * 2 - (t.cost === "free" ? 0 : 30);
}

export function candidates(cap: string): Tool[] {
  return TOOLS.filter((t) => t.capabilities.includes(cap) && t.runtime === "worker").sort(
    (a, b) => score(b) - score(a),
  );
}

export async function switchOn(env: any): Promise<boolean> {
  try {
    const doc: any = await fsJson(env, "/" + SETTINGS_COLL + "/" + SETTINGS_ID);
    /* fsJson بيرجّع مستند Firestore الخام (fields/mapValue)، مش الصف.
       من غير docToRow المفتاح كان بيقرا دايمًا false → 503 حتى وهو مفتوح. */
    const row: any = docToRow(doc) || {};
    const data = (row && row.data) || {};
    return data[SWITCH_KEY] === true;
  } catch {
    return false;
  }
}

async function wikiSearch(q: string, limit = 3): Promise<{ title: string; snippet: string }[]> {
  const u =
    "https://ar.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=" +
    limit +
    "&srsearch=" +
    encodeURIComponent(q);
  const r = await fetch(u, { headers: { "user-agent": WIKI_UA } });
  if (!r.ok) throw new Error("wiki_status_" + r.status);
  const d: any = await r.json();
  return (d && d.query && d.query.search) || [];
}

/* نداء داخلي للمسارين الموجودين — نفس المنطق المختبر، من غير تكرار */
async function internal(req: Request, path: string, init: RequestInit = {}): Promise<Response> {
  const origin = new URL(req.url).origin;
  return await fetch(origin + path, {
    ...init,
    headers: { "user-agent": "router-internal", "content-type": "application/json", ...(init.headers || {}) },
  });
}

export async function routeRun(req: Request, env: any, ctx: any, deps?: { inner?: (path: string, task: string) => Promise<Response> }) {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  /* النداء الداخلي: من غير شبكة — fetch لنفس الـworker على نفس الدومين بيرجع
     Cloudflare error 1042 (subrequest loop). index.ts بيمرر دالة بتنادي
     الهاندلر على طول. */
  const inner = (deps && deps.inner) || (async (path: string, task: string) =>
    internal(req, path + (path.indexOf("?") > -1 ? "&" : "?") + "q=" + encodeURIComponent(task)));

  const ip = clientIp(req);
  const v = await hit(env, { scope: "route_ip", id: ip, windowSec: 60, max: LIMITS.perIpPerMinute });
  if (!v.allowed) return json({ error: "too_many", retry_after: v.retryAfter }, 429);

  if (!(await switchOn(env))) {
    return json({ error: "service_off", message: "الخدمة موقوفة مؤقتًا." }, 503);
  }

  const body = await readJson(req);
  const task = String(body.task || body.q || "").trim().slice(0, LIMITS.maxTask);
  if (!task) return json({ error: "task_required", message: "ابعت المهمة في الحقل task." }, 400);

  const cap = classify(task);
  const list = candidates(cap);
  const trace: any[] = [];
  const t0 = Date.now();

  for (const tool of list) {
    const stepStart = Date.now();
    try {
      if (cap === "text") {
        const r = await inner("/api/ask", task);
        const d: any = await r.json();
        trace.push({ tool: tool.name, ok: r.ok, ms: Date.now() - stepStart });
        if (!r.ok) throw new Error(d && d.error ? String(d.error) : "ask_" + r.status);
        return json({ ok: true, capability: cap, tool: tool.name, ms: Date.now() - t0, result: d, trace });
      }
      if (cap === "search") {
        const r = await inner("/api/search", task);
        const d: any = await r.json();
        trace.push({ tool: tool.name, ok: r.ok, ms: Date.now() - stepStart });
        if (!r.ok) throw new Error(d && d.error ? String(d.error) : "search_" + r.status);
        return json({ ok: true, capability: cap, tool: tool.name, ms: Date.now() - t0, result: d, trace });
      }
      const hits = await wikiSearch(task);
      trace.push({ tool: tool.name, ok: true, ms: Date.now() - stepStart });
      return json({
        ok: true,
        capability: cap,
        tool: tool.name,
        ms: Date.now() - t0,
        result: {
          count: hits.length,
          results: hits.map((h) => ({ title: h.title, snippet: String(h.snippet).replace(/<[^>]+>/g, "") })),
        },
        trace,
      });
    } catch (e: any) {
      trace.push({ tool: tool.name, ok: false, ms: Date.now() - stepStart, why: String((e && e.message) || e).slice(0, 120) });
    }
  }

  /* مفيش أداة جوه الـworker تقدر تعمل المهمة دي */
  if (["docs", "apk", "pwa", "files"].includes(cap)) {
    return json(
      {
        ok: false,
        capability: cap,
        error: "needs_actions",
        message: "المهمة دي محتاجة ملفات أو برامج، ومسارها لسه مش موصول.",
        trace,
      },
      501,
    );
  }

  return json({ ok: false, capability: cap, error: "no_tool", message: "مفيش أداة متاحة للمهمة دي.", trace }, 503);
}
