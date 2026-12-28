/* ============================================================
   اختبار /api/search و /api/ask — تشغيل حقيقي للباندل، مش قراءة كود
   ------------------------------------------------------------
   الشبكة كلها مستبدلة: DuckDuckGo وويكيبيديا وفايرستور بترد من هنا.
   الموديل نفسه كمان مستبدل (callModel متزرّق)، فمفيش أي مفتاح ولا صرف.

   التشغيل: node workers/core/ask.test.mjs
   ============================================================ */
import * as esbuild from "esbuild";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, ".ask.bundle.mjs");

await esbuild.build({
  entryPoints: [join(here, "ask.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: out,
  logLevel: "error",
});

/* ---------------- شبكة مستبدلة ---------------- */

const DDG_HTML = `
<html><body>
<div class="result">
  <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fgold">سعر الذهب النهاردة</a>
  <a class="result__snippet" href="x">الذهب عيار ٢١ وصل ٤٢٠٠ جنيه للجرام في السوق المصري.</a>
</div>
<div class="result">
  <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fnews">تحليل أسعار الذهب</a>
  <a class="result__snippet" href="x">تقرير أسبوعي عن حركة الذهب عالميًا ومحليًا.</a>
</div>
<div class="result">
  <a class="result__a" href="https://example.com/direct">صفحة مباشرة</a>
  <a class="result__snippet" href="x">مصدر مباشر بدون لف.</a>
</div>
</body></html>`;

const WIKI_JSON = {
  query: { search: [{ title: "ذهب", snippet: "الذهب عنصر كيميائي رمزه Au." }] },
};

const state = { ddgFails: false, firestoreDown: false, commits: new Map(), calls: [] };

globalThis.fetch = async (input, init) => {
  const url = String(input && input.url ? input.url : input);
  state.calls.push(url);

  if (url.indexOf("identitytoolkit") !== -1) {
    return new Response(JSON.stringify({ idToken: "fake", expiresIn: "3600" }), { status: 200 });
  }
  if (url.indexOf("duckduckgo") !== -1) {
    if (state.ddgFails) return new Response("blocked", { status: 500 });
    return new Response(DDG_HTML, { status: 200 });
  }
  if (url.indexOf("wikipedia") !== -1) {
    return new Response(JSON.stringify(WIKI_JSON), { status: 200 });
  }
  if (url.indexOf(":commit") !== -1) {
    if (state.firestoreDown) return new Response("boom", { status: 500 });
    const body = JSON.parse(String(init && init.body));
    const name = body.writes[0].update.name;
    const next = (state.commits.get(name) || 0) + 1;
    state.commits.set(name, next);
    return new Response(
      JSON.stringify({ writeResults: [{}, { transformResults: [{ integerValue: String(next) }] }] }),
      { status: 200 },
    );
  }
  return new Response("not found", { status: 404 });
};

const mod = await import(pathToFileURL(out).href + "?v=" + Date.now());
const ask = mod.default;
const { ASK_LIMITS } = mod;

/* ---------------- أدوات الاختبار ---------------- */

let pass = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) { pass += 1; console.log("OK   " + name); }
  else { fails.push(name + " · " + detail); console.log("BAD  " + name + " · " + detail); }
}

function makeEnv(project = "t1", extra = {}) {
  return {
    FIREBASE_PROJECT_ID: project,
    FIREBASE_API_KEY: "k",
    WORKER_EMAIL: "w@example.com",
    WORKER_PASSWORD: "p",
    OWNER_EMAIL: "owner@example.com",
    WORKER_UID: "uid-owner",
    ...extra,
  };
}

function makeDeps(over = {}) {
  const seen = { provider: "", key: "", prompt: "", system: "", usage: 0 };
  const deps = {
    callModel: async (provider, key, opts) => {
      seen.provider = provider; seen.key = key;
      seen.prompt = opts.prompt; seen.system = opts.system;
      return { ok: true, status: 200, text: "الذهب عيار ٢١ بـ٤٢٠٠ جنيه [1].", model: "fake-1" };
    },
    pickToken: async (env, caller, provider) =>
      provider === "gemini" ? { kind: "platform", tokenId: "platform:gemini", provider, ownerUid: "uid-owner", ownerEmail: "owner@example.com", secret: "secret-gemini" } : null,
    recordUsage: async () => { seen.usage += 1; },
    ...over,
  };
  return { deps, seen };
}

const ctx = (ip = "1.1.1.1") => ({ user: null, uid: "", ip });

async function call(path, opts = {}, env = makeEnv(), deps = makeDeps().deps, ip = "1.1.1.1") {
  const req = new Request("https://core.yy01035336255.workers.dev" + path, opts);
  const res = await ask(req, env, ctx(ip), deps);
  let body = null;
  const text = await res.text();
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: res.status, body, headers: res.headers };
}

/* ---------------- الحالات ---------------- */

/* ١) مسار سليم */
{
  const { deps, seen } = makeDeps();
  const r = await call("/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "سعر الذهب النهاردة", mode: "سريع", source: "الويب كله" }),
  }, makeEnv("ok1"), deps);
  check("ask: 200", r.status === 200, "status " + r.status + " " + JSON.stringify(r.body).slice(0, 120));
  check("ask: بيرجع جواب", typeof r.body.answer === "string" && r.body.answer.length > 5);
  check("ask: ٣ مصادر", Array.isArray(r.body.sources) && r.body.sources.length === 3, JSON.stringify(r.body.sources || []).slice(0, 80));
  check("ask: المحرك duckduckgo", r.body.engine === "duckduckgo", String(r.body.engine));
  check("ask: الرابط اتفك من لفّة DDG", (r.body.sources[0] || {}).url === "https://example.com/gold", String((r.body.sources[0] || {}).url));
  check("ask: المفتاح جه من الخزنة", seen.key === "secret-gemini" && seen.provider === "gemini", seen.provider + "/" + seen.key);
  check("ask: الـprompt فيه المصادر مرقّمة", seen.prompt.indexOf("[1]") !== -1 && seen.prompt.indexOf("https://example.com/gold") !== -1);
  check("ask: الاستهلاك اتسجل", seen.usage === 1, "usage " + seen.usage);
  check("ask: بيرجع الوقت", typeof r.body.took_ms === "number");
}

/* ٢) مدخلات غلط */
{
  const r1 = await call("/api/ask", { method: "GET" }, makeEnv("bad1"));
  check("ask: GET → 405", r1.status === 405, String(r1.status));
  const r2 = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "" }) }, makeEnv("bad1"));
  check("ask: سؤال فاضي → 400", r2.status === 400, String(r2.status));
  const r3 = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "ا".repeat(ASK_LIMITS.maxQuestion + 1) }) }, makeEnv("bad1"));
  check("ask: سؤال طويل → 400", r3.status === 400, String(r3.status));
  const r4 = await call("/api/ask", { method: "OPTIONS" }, makeEnv("bad1"));
  check("ask: OPTIONS → 204", r4.status === 204, String(r4.status));
}

/* ٣) حد الـIP: ٢٠ في الساعة */
{
  const env = makeEnv("ip1");
  const deps = makeDeps().deps;
  let last = null;
  for (let i = 0; i < ASK_LIMITS.perIpPerHour + 1; i += 1) {
    last = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال رقم " + i }) }, env, deps, "9.9.9.9");
  }
  check("ask: الحد لكل IP بيرفض الـ٢١", last.status === 429 && last.body.error === "ip_limit", last.status + " " + JSON.stringify(last.body).slice(0, 80));
  check("ask: رسالة الحد مفهومة", String(last.body.message || "").indexOf("سؤال في الساعة") !== -1, String(last.body.message));
  const other = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "من IP تاني" }) }, env, deps, "8.8.8.8");
  check("ask: IP تاني مش متأثر", other.status === 200, String(other.status));
}

/* ٤) السقف اليومي للمنصة */
{
  const env = makeEnv("day1", { ASK_DAILY_TOTAL: 2 });
  const deps = makeDeps().deps;
  const a = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "أول سؤال" }) }, env, deps, "2.2.2.1");
  const b = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "تاني سؤال" }) }, env, deps, "2.2.2.2");
  const c = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "تالت سؤال" }) }, env, deps, "2.2.2.3");
  check("ask: أول اتنين عدّوا", a.status === 200 && b.status === 200, a.status + "/" + b.status);
  check("ask: التالت اترفض بالسقف اليومي", c.status === 429 && c.body.error === "daily_cap", c.status + " " + JSON.stringify(c.body).slice(0, 90));
  check("ask: رسالة «خلص حد النهاردة»", String(c.body.message || "").indexOf("خلص حد النهاردة") !== -1, String(c.body.message));
}

/* ٥) فايرستور وقع → مبنصرفش */
{
  state.firestoreDown = true;
  const r = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال والعدّاد واقع" }) }, makeEnv("down1"), makeDeps().deps, "3.3.3.3");
  state.firestoreDown = false;
  check("ask: العدّاد واقع → 503 مش صرف", r.status === 503 && r.body.error === "limit_unavailable", r.status + " " + JSON.stringify(r.body).slice(0, 80));
}

/* ٦) مفيش مفتاح موديل */
{
  const deps = makeDeps({ pickToken: async () => null }).deps;
  const r = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال بدون مفتاح" }) }, makeEnv("nokey1"), deps, "4.4.4.4");
  check("ask: مفيش مفتاح → 503 برسالة واضحة", r.status === 503 && r.body.error === "no_model_key", r.status + " " + JSON.stringify(r.body).slice(0, 80));
}

/* ٧) الموديل بيفشل */
{
  const deps = makeDeps({ callModel: async () => ({ ok: false, status: 500, message: "upstream", text: "" }) }).deps;
  const r = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال والموديل واقع" }) }, makeEnv("model1"), deps, "5.5.5.5");
  check("ask: فشل الموديل → 502", r.status === 502 && r.body.error === "model_error", r.status + " " + JSON.stringify(r.body).slice(0, 80));
}

/* ٨) بحث فاضي */
{
  state.ddgFails = true;
  const r = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال مالوش نتايج" }) }, makeEnv("empty1"), makeDeps().deps, "6.6.6.6");
  state.ddgFails = false;
  check("ask: DDG فشل → ويكيبيديا بديل", r.status === 200 && r.body.engine === "wikipedia-ar", r.status + " " + String(r.body.engine));
}

/* ٩) /api/search */
{
  const env = makeEnv("s1");
  const r = await call("/api/search?q=" + encodeURIComponent("سعر الذهب"), { method: "GET" }, env, makeDeps().deps, "7.7.7.1");
  check("search: 200 ونتايج", r.status === 200 && r.body.count === 3 && r.body.engine === "duckduckgo", r.status + " " + JSON.stringify(r.body).slice(0, 90));
  const bad = await call("/api/search", { method: "GET" }, env, makeDeps().deps, "7.7.7.2");
  check("search: بدون q → 400", bad.status === 400, String(bad.status));
  const post = await call("/api/search", { method: "POST", body: JSON.stringify({ q: "ذهب" }) }, env, makeDeps().deps, "7.7.7.3");
  check("search: POST بيشتغل كمان", post.status === 200, String(post.status));
  let last = null;
  for (let i = 0; i < ASK_LIMITS.searchPerIpPerMinute + 1; i += 1) {
    last = await call("/api/search?q=x" + i, { method: "GET" }, env, makeDeps().deps, "7.7.7.4");
  }
  check("search: حد ٣٠/دقيقة", last.status === 429, String(last.status));
}

/* ١٠) مسار مش بتاعنا */
{
  const r = await call("/api/nope", { method: "GET" }, makeEnv("x1"));
  check("غير مسارنا → 404", r.status === 404, String(r.status));
}

console.log("");
console.log(fails.length ? "فشل " + fails.length + " — نجح " + pass : "كله نجح: " + pass);
if (fails.length) process.exit(1);
