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

const GOLD_HTML = `<html><head><title>الذهب</title><style>.x{color:red}</style>
<script>var junk = "ده نص مش هيظهر";</script></head><body>
<nav>قائمة الموقع</nav>
<h1>سعر الذهب</h1>
<p>${"نص الصفحة الحقيقي عن الذهب. ".repeat(20)}</p>
<p>تشيلسي كسب نهائي كأس العالم للأندية ٢٠٢٥ بنتيجة ٣-٠.</p>
<footer>حقوق</footer></body></html>`;

const BROKEN_HTML = "<html><body>hi</body></html>";

const WIKI_JSON = {
  query: { search: [{ title: "ذهب", snippet: "الذهب عنصر كيميائي رمزه Au." }] },
};

const state = { ddgFails: false, firestoreDown: false, slowPages: false, askEnabled: true, commits: new Map(), calls: [], writes: [] };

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
  if (url.indexOf("example.com/gold") !== -1) {
    return new Response(GOLD_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (url.indexOf("example.com/news") !== -1) {
    return new Response(BROKEN_HTML, { status: 200, headers: { "content-type": "text/html" } });
  }
  if (url.indexOf("example.com/direct") !== -1) {
    if (!state.slowPages) return new Response("nope", { status: 500 });
    /* صفحة بتبطّأ: بترفض غير لما المهلة تقتلها */
    return await new Promise((_, reject) => {
      const signal = init && init.signal;
      if (signal && typeof signal.addEventListener === "function") {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      }
    });
  }
  if (url.indexOf("rest_v1/page/summary") !== -1) {
    return new Response(JSON.stringify({ extract: "ملخّص ويكيبيديا: " + "نهائي كأس العالم للأندية ٢٠٢٥ انتهى بفوز تشيلسي ٣-٠ على باريس. ".repeat(6) }), { status: 200 });
  }
  if (url.indexOf("wikipedia") !== -1) {
    return new Response(JSON.stringify(WIKI_JSON), { status: 200 });
  }
  if (url.indexOf("/documents/settings/owner") !== -1) {
    if (init && init.method === "PATCH") {
      const body = JSON.parse(String(init.body));
      state.writes.push(body);
      const fields = (body.fields && body.fields.data && body.fields.data.mapValue && body.fields.data.mapValue.fields) || {};
      state.askEnabled = !!(fields.ask_enabled && fields.ask_enabled.booleanValue);
      return new Response(JSON.stringify({ name: "x" }), { status: 200 });
    }
    if (!state.askEnabled) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify({
      name: "projects/p/databases/(default)/documents/settings/owner",
      fields: { data: { mapValue: { fields: { ask_enabled: { booleanValue: true } } } } },
    }), { status: 200 });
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
const { ASK_LIMITS, pageText } = mod;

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

/* ٩) مفتاح التشغيل */
{
  state.askEnabled = false;
  const { deps, seen } = makeDeps();
  const off1 = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "سؤال والخدمة مقفولة" }) }, makeEnv("sw1"), deps, "11.0.0.1");
  const off2 = await call("/api/search?q=ذهب", { method: "GET" }, makeEnv("sw1"), deps, "11.0.0.2");
  check("switch: الافتراضي مقفول → ask 503", off1.status === 503 && off1.body.error === "service_off", off1.status + " " + JSON.stringify(off1.body).slice(0, 80));
  check("switch: رسالة الإيقاف بالعربي", String(off1.body.message || "") === "الخدمة موقوفة مؤقتًا.", String(off1.body.message));
  check("switch: البحث كمان مقفول", off2.status === 503 && off2.body.error === "service_off", String(off2.status));
  check("switch: مفيش صرف والموديل مااتنداش", seen.provider === "" && seen.usage === 0);

  const noSession = await call("/api/ask/switch", { method: "POST", body: JSON.stringify({ enabled: true }) }, makeEnv("sw1"), deps, "11.0.0.3");
  check("switch: من غير جلسة → 401", noSession.status === 401, String(noSession.status));

  const ctxOwner = { user: { uid: "u1", email: "owner@example.com" }, uid: "u1", ip: "11.0.0.4" };
  const other = await ask(new Request("https://core.yy01035336255.workers.dev/api/ask/switch", { method: "POST", body: JSON.stringify({ enabled: true }) }),
    makeEnv("sw1"), { user: { uid: "u2", email: "member@example.com" }, uid: "u2", ip: "11.0.0.5" }, deps);
  check("switch: مش صاحب المنصة → 403", other.status === 403, String(other.status));

  const on = await ask(new Request("https://core.yy01035336255.workers.dev/api/ask/switch", { method: "POST", body: JSON.stringify({ enabled: true }) }),
    makeEnv("sw1"), ctxOwner, deps);
  const onBody = await on.json();
  check("switch: صاحب المنصة فتحه", on.status === 200 && onBody.enabled === true, JSON.stringify(onBody));

  const after = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "بعد الفتح" }) }, makeEnv("sw1"), deps, "11.0.0.6");
  check("switch: بعد الفتح الشغل رجع", after.status === 200, String(after.status));

  const status = await ask(new Request("https://core.yy01035336255.workers.dev/api/ask/status"), makeEnv("sw1"), ctxOwner, deps);
  const stBody = await status.json();
  check("switch: status بيقول مفعّل", status.status === 200 && stBody.enabled === true, JSON.stringify(stBody));

  state.askEnabled = true;
}

/* ١٠) صفحة ويكيبيديا بتتقري من REST */
{
  const text = await pageText("https://ar.wikipedia.org/wiki/%D9%86%D9%87%D8%A7%D8%A6%D9%8A_2025");
  check("wiki: الملخّص رجع نص", text.indexOf("تشيلسي") !== -1 && text.length > 200, text.length + " حرف");
}

/* ١١) قراءة الصفحات */
{
  const { deps, seen } = makeDeps();
  state.slowPages = true;
  const t0 = Date.now();
  const r = await call("/api/ask", { method: "POST", body: JSON.stringify({ question: "مين كسب نهائي كأس العالم للأندية؟" }) }, makeEnv("pages1"), deps, "10.0.0.1");
  const elapsed = Date.now() - t0;
  state.slowPages = false;
  check("pages: الطلب نجح رغم صفحة بطيئة", r.status === 200, String(r.status));
  check("pages: صفحة واحدة اتقريت", r.body.pages_read === 1, "pages_read=" + r.body.pages_read);
  check("pages: نص الصفحة وصل للموديل", seen.prompt.indexOf("تشيلسي كسب نهائي") !== -1);
  check("pages: الـscript والـnav اتشالوا", seen.prompt.indexOf("ده نص مش هيظهر") === -1 && seen.prompt.indexOf("قائمة الموقع") === -1);
  check("pages: الصفحة البطيئة ماعطّلتش (٣ ثواني مهلة)", elapsed < 6000, elapsed + "ms");
  check("pages: سياق محدود بـ٨٠٠٠", r.body.context_chars <= 8000, String(r.body.context_chars));
  check("pages: المصادر لسه كاملة", r.body.sources.length === 3, String(r.body.sources.length));
}

/* ١٠) /api/search */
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

/* ١٢) مسار مش بتاعنا */
{
  const r = await call("/api/nope", { method: "GET" }, makeEnv("x1"));
  check("غير مسارنا → 404", r.status === 404, String(r.status));
}

console.log("");
console.log(fails.length ? "فشل " + fails.length + " — نجح " + pass : "كله نجح: " + pass);
if (fails.length) process.exit(1);
