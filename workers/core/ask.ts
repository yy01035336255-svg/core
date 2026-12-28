/* ============================================================
   /api/search + /api/ask — البحث والجواب للسطح العام (تطبيق Egypt One Pro)
   ------------------------------------------------------------
   صفر مفاتيح عند العميل:
     - البحث مجاني وبدون أي مفتاح: DuckDuckGo، ولو رفض → ويكيبيديا.
     - الموديل بيتنادى بمفتاح المنصة من خزنة الـworker (مش من المتصفح ولا
       من التطبيق)، والنداء بيتسجل على صاحبه.

   كل حدود الاستهلاك في ASK_LIMITS تحت — مكان واحد بس:
     • لكل IP: ٢٠ سؤال في الساعة.
     • سقف يومي للمنصة كلها: ٣٠٠ سؤال (يتغير من متغيّر ASK_DAILY_TOTAL).
     • لو العدّاد مش متاح (فايرستور وقع) بنرفض (fail-closed) مش بنصرف.

   السقف اليومي بيتحسب على يوم UTC، والمفتاح بيتغير مع اليوم، فالعدّاد
   بيبدأ من الصفر تلقائيًا من غير أي كود تصفير.
   ============================================================ */

import { json, preflight, readJson, clientIp } from "../_shared/http.ts";
import { hit } from "../_shared/ratelimit.ts";
import { fsJson, docToRow } from "../_shared/firebase.ts";
import { putDoc, nowISO } from "../_shared/db.ts";
import type { TokenPick } from "./tokens.ts";

export const ASK_LIMITS = {
  perIpPerHour: 20, // سؤال/ساعة لكل IP
  dailyTotal: 300, // سقف المنصة كلها في اليوم
  searchPerIpPerMinute: 30, // بحث خام (بدون موديل) لكل IP
  maxQuestion: 500,
  maxSourcesFast: 5,
  maxSourcesDeep: 8,
  maxSnippet: 400,
  maxContext: 8000,
  maxPages: 3, // كام صفحة نجيب نصها بعد البحث
  pageChars: 4000, // أقصى نص من صفحة واحدة
  pageMaxBytes: 200000, // بنقطع الـHTML قبل التحويل
  pageTimeoutMs: 3000, // مهلة الصفحة الواحدة — صفحة بطيئة مش بتعطّل الطلب
  cacheSeconds: 600,
  providers: ["gemini", "groq", "openrouter"],
  maxTokens: 2048,
};

/* ---------------- مفتاح التشغيل ----------------
   مفتاح واحد في مكان واحد: صف إعدادات المنصة (settings/owner)، الحقل ask_enabled.
   الافتراضي مقفول: لو الصف مش موجود أو الحقل مش true، الخدمة موقوفة.
   لو مقدرناش نقرا الصف (فايرستور واقع) بنعتبرها موقوفة كمان — مفيش صرف أعمى. */
const SETTINGS_COLL = "settings";
const SETTINGS_ID = "owner";
const SWITCH_KEY = "ask_enabled";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36";
const WIKI_UA = "egypt-one-pro-search/1.0 (+https://core.yy01035336255.workers.dev/)";

const SYSTEM =
  "أجب من المصادر المرفقة بس (فيها مقتطف ونص الصفحة)، وبالعربي المصري الواضح من غير مقدمات. " +
  "كل معلومة جنبها رقم مصدرها بالشكل [1] أو [2]. " +
  "لو المصادر مش كفاية، قول كده في سطر واحد بدل ما تخمّن. " +
  "خليك مختصر ومرتّب في نقاط لو السؤال محتاج كده.";

export type SearchResult = { title: string; url: string; snippet: string };
type Engine = { ok: boolean; engine: string; results: SearchResult[] };

export interface AskDeps {
  callModel: (
    provider: string,
    key: string,
    opts: { prompt: string; system: string; model: string; maxTokens: number },
  ) => Promise<{ ok: boolean; status: number; message?: string; text: string; model?: string }>;
  pickToken: (env: any, caller: any, provider: string) => Promise<TokenPick | null>;
  recordUsage: (env: any, pick: TokenPick, caller: any, info: any) => Promise<void>;
}

export interface AskCtx {
  user: any;
  uid: string;
  ip: string;
}

/* ---------------- تنظيف نتايج البحث ---------------- */

function clean(text: unknown): string {
  return String(text || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/* DuckDuckGo بيلف الروابط: //duckduckgo.com/l/?uddg=https%3A%2F%2F... */
function decodeUrl(href: string): string {
  try {
    const url = new URL(href, "https://duckduckgo.com");
    const target = url.searchParams.get("uddg");
    if (target) return decodeURIComponent(target);
    return url.toString();
  } catch {
    return href;
  }
}

function parseDdg(html: string, max: number): SearchResult[] {
  const results: SearchResult[] = [];
  const snippets: string[] = [];
  const snippetRe = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = snippetRe.exec(html)) && snippets.length < max * 2) {
    snippets.push(clean(match[1]));
  }
  const blockRe = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let index = 0;
  while ((match = blockRe.exec(html)) && results.length < max) {
    const url = decodeUrl(match[1]);
    const title = clean(match[2]);
    if (!title || !/^https?:/i.test(url)) continue;
    results.push({ title, url, snippet: snippets[index] || "" });
    index += 1;
  }
  return results;
}

async function ddg(query: string, max: number, news: boolean): Promise<SearchResult[]> {
  const target =
    "https://html.duckduckgo.com/html/?q=" +
    encodeURIComponent(query) +
    "&kl=eg-ar" +
    (news ? "&df=w" : "");
  const response = await fetch(target, {
    headers: {
      "User-Agent": UA,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "ar,en;q=0.8",
    },
    cf: { cacheTtl: ASK_LIMITS.cacheSeconds, cacheEverything: true },
  } as any);
  const html = await response.text();
  if (!response.ok || html.indexOf("result__a") === -1) return [];
  return parseDdg(html, max);
}

async function wiki(query: string, max: number, lang: string): Promise<SearchResult[]> {
  const url =
    "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srsearch=" +
    encodeURIComponent(query) + "&srlimit=" + max + "&format=json&origin=*";
  const response = await fetch(url, { headers: { "User-Agent": WIKI_UA } });
  const data: any = await response.json();
  const list = (data && data.query && data.query.search) || [];
  return list.map((item: any) => ({
    title: item.title,
    url:
      "https://" + lang + ".wikipedia.org/wiki/" +
      encodeURIComponent(String(item.title).replace(/ /g, "_")),
    snippet: clean(item.snippet || ""),
  }));
}

/* ---------------- قراءة الصفحات ----------------
   المقتطف لوحده مش كفاية: بيرد «المصادر مش كفاية» لو الإجابة في وسط الصفحة.
   فبنجيب نص أول كام صفحة. أي صفحة تفشل أو تتأخر عن ٣ ثواني بتتخطى،
   والطلب بيكمّل بالباقي. لو مفيش ولا صفحة اتقريت، بنرجع للمقتطفات بس. */

function htmlToText(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ")
    .replace(/<form[\s\S]*?<\/form>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/* بنرفض العناوين الداخلية: نتايج البحث بتيجي من برّه، فمينفعش توجّه الـworker
   على شبكة داخلية أو localhost. */
function allowedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(String(raw || ""));
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const p = host.split(".").map(Number);
    const priv =
      p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168);
    if (priv) return null;
  }
  return url.toString();
}

export function wikiSummaryUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  const match = host.match(/^([a-z-]+)\.(m\.)?wikipedia\.org$/);
  if (!match || url.pathname.indexOf("/wiki/") !== 0) return null;
  return "https://" + match[1] + ".wikipedia.org/api/rest_v1/page/summary/" + url.pathname.slice(6);
}

export async function pageText(rawUrl: string): Promise<string> {
  const url = allowedUrl(rawUrl);
  if (!url) return "";

  /* صفحات ويكيبيديا: بنجيب الملخّص الجاهز بدل ما نقرا HTML الصفحة كلها
     (أسرع وأخف، وويكيبيديا بتحظر قراءة الصفحات الكتير من IP واحد). */
  const summary = wikiSummaryUrl(new URL(url));
  if (summary) {
    const controller0 = new AbortController();
    const timer0 = setTimeout(() => controller0.abort(), ASK_LIMITS.pageTimeoutMs);
    try {
      const res = await fetch(summary, {
        signal: controller0.signal,
        headers: { "User-Agent": WIKI_UA, Accept: "application/json" },
      } as any);
      if (res.ok) {
        const data: any = await res.json();
        const extract = String((data && data.extract) || "").trim();
        if (extract.length >= 200) return extract.slice(0, ASK_LIMITS.pageChars);
      }
    } catch {
      /* نكمّل على قراءة الصفحة العادية */
    } finally {
      clearTimeout(timer0);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASK_LIMITS.pageTimeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,text/plain;q=0.8" },
    } as any);
    if (!res.ok) return "";
    const type = String(res.headers.get("content-type") || "");
    if (type && type.indexOf("html") === -1 && type.indexOf("text/plain") === -1) return "";
    const html = (await res.text()).slice(0, ASK_LIMITS.pageMaxBytes);
    const text = htmlToText(html);
    return text.length < 200 ? "" : text.slice(0, ASK_LIMITS.pageChars);
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/* كاش ١٠ دقايق على نتايج البحث — بيقلل النداءات على المحرك */
async function cacheRead(key: string): Promise<Engine | null> {
  try {
    const store = (globalThis as any).caches;
    if (!store || !store.default) return null;
    const res = await store.default.match(new Request("https://cache.local/" + key));
    if (!res) return null;
    return await res.json() as Engine;
  } catch {
    return null;
  }
}

async function cacheWrite(key: string, value: Engine): Promise<void> {
  try {
    const store = (globalThis as any).caches;
    if (!store || !store.default) return;
    await store.default.put(
      new Request("https://cache.local/" + key),
      new Response(JSON.stringify(value), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "max-age=" + ASK_LIMITS.cacheSeconds,
        },
      }),
    );
  } catch {
    /* الكاش مش حاجة حرجة */
  }
}

async function readSwitch(env: any): Promise<boolean> {
  try {
    const doc = await fsJson(env, "/" + SETTINGS_COLL + "/" + SETTINGS_ID);
    const row: any = docToRow(doc) || {};
    const data = (row && row.data) || {};
    return data[SWITCH_KEY] === true;
  } catch {
    return false;
  }
}

async function writeSwitch(env: any, enabled: boolean): Promise<void> {
  let row: any = {};
  try {
    const doc = await fsJson(env, "/" + SETTINGS_COLL + "/" + SETTINGS_ID);
    row = docToRow(doc) || {};
  } catch {
    row = {};
  }
  const data = Object.assign({}, (row && row.data) || {}, { [SWITCH_KEY]: enabled });
  const next: Record<string, unknown> = Object.assign({}, row, { data, updated_at: nowISO() });
  delete next.id;
  await putDoc(env, SETTINGS_COLL, SETTINGS_ID, next);
}

/* /api/ask/status و /api/ask/switch — بجلسة صاحب المنصة بس.
   (ده اللي بيخلّي المفتاح يتفتح ويتقفل من المنصة بدوسة، والمسارات العامة
   نفسها مالهاش أي صلاحية تفتح أو تقفل.) */
async function switchRoute(req: Request, env: any, ctx: AskCtx, sub: string): Promise<Response> {
  const user = ctx && ctx.user;
  if (!user) return json({ error: "sign_in_required" }, 401);
  const owner = String(env.OWNER_EMAIL || "").trim().toLowerCase();
  const email = String((user && user.email) || "").trim().toLowerCase();
  if (!owner || email !== owner) return json({ error: "owner_only" }, 403);

  if (sub === "status") return json({ ok: true, enabled: await readSwitch(env) });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const body = await readJson(req);
  const enabled = body.enabled === true;
  await writeSwitch(env, enabled);
  return json({ ok: true, enabled });
}

/** بحث ويب: DuckDuckGo ← ويكيبيديا (عربي) ← ويكيبيديا (إنجليزي). مفيش أي مفتاح. */
export async function webSearch(query: string, max: number, news = false): Promise<Engine> {
  const key = "search:" + (news ? "n:" : "w:") + max + ":" + query;
  const cached = await cacheRead(key);
  if (cached) return cached;

  let results: SearchResult[] = [];
  let engine = "";
  try {
    results = await ddg(query, max, news);
    if (results.length) engine = "duckduckgo";
  } catch {
    results = [];
  }
  if (!results.length) {
    try {
      results = await wiki(query, max, "ar");
      if (results.length) engine = "wikipedia-ar";
    } catch {
      results = [];
    }
  }
  if (!results.length) {
    try {
      results = await wiki(query, max, "en");
      if (results.length) engine = "wikipedia-en";
    } catch {
      results = [];
    }
  }

  const out: Engine = { ok: results.length > 0, engine: engine || "none", results };
  if (out.ok) await cacheWrite(key, out);
  return out;
}

/* ---------------- الحدود ---------------- */

function limited(retryAfter: number, body: Record<string, any>, status = 429): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Content-Type": "application/json; charset=utf-8",
      "Retry-After": String(retryAfter),
      "Cache-Control": "no-store",
    },
  });
}

async function overIp(env: any, ip: string): Promise<Response | null> {
  const v = await hit(env, {
    scope: "ask_ip",
    id: ip,
    windowSec: 3600,
    max: ASK_LIMITS.perIpPerHour,
  });
  if (v.degraded) {
    /* العدّاد مش متاح = مفيش ضمان للسقف = مبنصرفش */
    return limited(60, {
      error: "limit_unavailable",
      message: "الخدمة مش متاحة دلوقتي — جرّب بعد دقيقة.",
    }, 503);
  }
  if (!v.allowed) {
    return limited(v.retryAfter, {
      error: "ip_limit",
      message: "وصلت حد " + ASK_LIMITS.perIpPerHour + " سؤال في الساعة. جرّب بعد " +
        Math.ceil(v.retryAfter / 60) + " دقيقة.",
      retry_after: v.retryAfter,
    });
  }
  return null;
}

async function overDaily(env: any): Promise<Response | null> {
  const cap = Number(env.ASK_DAILY_TOTAL || ASK_LIMITS.dailyTotal);
  const v = await hit(env, {
    scope: "ask_day",
    id: "platform",
    windowSec: 86400,
    max: cap,
  });
  if (v.degraded) {
    return limited(60, {
      error: "limit_unavailable",
      message: "الخدمة مش متاحة دلوقتي — جرّب بعد دقيقة.",
    }, 503);
  }
  if (!v.allowed) {
    return limited(v.retryAfter, {
      error: "daily_cap",
      message: "خلص حد النهاردة (" + cap + " سؤال). التطبيق هيرجع يشتغل بكرة.",
      retry_after: v.retryAfter,
    });
  }
  return null;
}

/* ---------------- /api/search ---------------- */

async function searchRoute(req: Request, env: any, ctx: AskCtx, url: URL): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  let query = String(url.searchParams.get("q") || "").trim();
  let max = Number(url.searchParams.get("max") || 0);
  if (!query && req.method === "POST") {
    const body = await readJson(req);
    query = String(body.q || body.query || "").trim();
    if (!max) max = Number(body.max || 0);
  }
  if (!query) return json({ error: "query_required" }, 400);
  if (query.length > ASK_LIMITS.maxQuestion) {
    return json({ error: "query_too_long", max: ASK_LIMITS.maxQuestion }, 400);
  }

  const v = await hit(env, {
    scope: "search_ip",
    id: ctx.ip || clientIp(req),
    windowSec: 60,
    max: ASK_LIMITS.searchPerIpPerMinute,
  });
  if (!v.degraded && !v.allowed) {
    return limited(v.retryAfter, {
      error: "rate_limited",
      message: "بحث كتير في وقت قصير — جرّب بعد شوية.",
      retry_after: v.retryAfter,
    });
  }

  const limit = Math.max(1, Math.min(ASK_LIMITS.maxSourcesDeep, max || ASK_LIMITS.maxSourcesFast));
  const found = await webSearch(query, limit);
  return json({
    ok: found.ok,
    query,
    engine: found.engine,
    count: found.results.length,
    results: found.results,
  });
}

/* ---------------- /api/ask ---------------- */

async function askRoute(req: Request, env: any, ctx: AskCtx, deps: AskDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJson(req);
  const question = String(body.question || body.q || "").trim();
  if (question.length < 2) return json({ error: "question_required" }, 400);
  if (question.length > ASK_LIMITS.maxQuestion) {
    return json({ error: "question_too_long", max: ASK_LIMITS.maxQuestion }, 400);
  }
  const mode = String(body.mode || "");
  const source = String(body.source || "");
  const deep = mode.indexOf("معمّق") !== -1;
  const news = source.indexOf("أخبار") !== -1;

  /* الحدود قبل أي صرف */
  const ipBlocked = await overIp(env, ctx.ip || clientIp(req));
  if (ipBlocked) return ipBlocked;
  const dayBlocked = await overDaily(env);
  if (dayBlocked) return dayBlocked;

  const started = Date.now();
  const max = deep ? ASK_LIMITS.maxSourcesDeep : ASK_LIMITS.maxSourcesFast;
  const found = await webSearch(question, max, news);

  if (!found.ok) {
    return json({
      ok: true,
      answer: "مفيش نتايج للبحث ده. جرّب تصيغ السؤال بشكل تاني.",
      sources: [],
      engine: found.engine,
      took_ms: Date.now() - started,
    });
  }

  /* المفتاح من خزنة المنصة: مفتاح صاحب المنصة، والنداء بيتسجل عليه.
     بنجرّب معرّف صاحب المنصة الأول (توكناته في الخزنة)، وبعده معرّف حساب
     الـworker، وأخيرًا مفتاح المنصة اللي على السيرفر نفسه. */
  const candidates: any[] = [];
  for (const uid of [String(env.OWNER_APP_UID || "").trim(), String(env.WORKER_UID || "").trim()]) {
    if (uid) {
      candidates.push({ uid, email: String(env.OWNER_EMAIL || ""), name: "Egypt One Pro", kind: "member" });
    }
  }
  candidates.push({ uid: "public-ask", email: "", name: "Egypt One Pro", kind: "member" });

  let pick: TokenPick | null = null;
  let provider = "";
  let caller = candidates[candidates.length - 1];
  for (const who of candidates) {
    for (const name of ASK_LIMITS.providers) {
      const candidate = await deps.pickToken(env, who, name);
      if (candidate) {
        pick = candidate;
        provider = name;
        caller = who;
        break;
      }
    }
    if (pick) break;
  }
  if (!pick) {
    return json({
      error: "no_model_key",
      message: "مفيش مفتاح موديل على المنصة دلوقتي — كلّم صاحب المنصة.",
    }, 503);
  }

  /* نص أول ٣ صفحات — بالتوازي، وكل صفحة مستقلة بمهلتها */
  const pages = await Promise.all(
    found.results.slice(0, ASK_LIMITS.maxPages).map((item) => pageText(item.url)),
  );
  let pagesRead = 0;

  let context = "";
  const sources: SearchResult[] = [];
  found.results.forEach((item, i) => {
    const page = pages[i] || "";
    if (page) pagesRead += 1;
    const body = page || item.snippet.slice(0, ASK_LIMITS.maxSnippet);
    const head = "[" + (i + 1) + "] " + item.title + "\n" + item.url + "\n";
    const room = ASK_LIMITS.maxContext - context.length - head.length - 2;
    if (room < 200) return;
    context += head + body.slice(0, room) + "\n\n";
    sources.push(item);
  });

  const prompt =
    "المصادر:\n" + context + "\nالسؤال: " + question +
    (deep ? "\n\nالمطلوب: إجابة مفصّلة في نقاط، واذكر رقم المصدر جنب كل نقطة." : "");

  const answer = await deps.callModel(provider, pick.secret, {
    prompt,
    system: SYSTEM,
    model: "",
    maxTokens: ASK_LIMITS.maxTokens,
  });

  if (!answer.ok) {
    try {
      await deps.recordUsage(env, pick, caller, {
        model: answer.model || "",
        charsIn: prompt.length + SYSTEM.length,
        charsOut: 0,
        ok: false,
      });
    } catch {
      /* تسجيل الاستهلاك مش حرج */
    }
    return json({
      error: "model_error",
      status: answer.status,
      message: answer.message || "الموديل مردّش — جرّب تاني.",
    }, answer.status === 429 ? 429 : 502);
  }

  try {
    await deps.recordUsage(env, pick, caller, {
      model: answer.model || "",
      charsIn: prompt.length + SYSTEM.length,
      charsOut: answer.text.length,
      ok: true,
    });
  } catch {
    /* تسجيل الاستهلاك مش حرج */
  }

  return json({
    ok: true,
    answer: answer.text,
    sources: sources.map((s) => ({ title: s.title, url: s.url })),
    engine: found.engine,
    model: answer.model || "",
    pages_read: pagesRead,
    context_chars: context.length,
    took_ms: Date.now() - started,
  });
}

/* ---------------- المدخل ---------------- */

export default async function ask(
  req: Request,
  env: any,
  ctx: AskCtx,
  deps: AskDeps,
): Promise<Response> {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+/, "").split("/");
  const which = parts[1] || "";
  const sub = parts[2] || "";
  if (req.method === "OPTIONS") return preflight();

  /* التحكم قبل أي حاجة: بجلسة صاحب المنصة بس */
  if (which === "ask" && (sub === "status" || sub === "switch")) {
    return await switchRoute(req, env, ctx, sub);
  }

  /* مفتاح التشغيل قبل أي شغل: مقفول = رد واضح من غير أي صرف */
  if (!(await readSwitch(env))) {
    return json({
      error: "service_off",
      message: "الخدمة موقوفة مؤقتًا.",
    }, 503);
  }

  if (which === "search") return await searchRoute(req, env, ctx, url);
  if (which === "ask") return await askRoute(req, env, ctx, deps);
  return json({ error: "not_found" }, 404);
}
