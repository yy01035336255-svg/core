/* فحص سلسلة المزوّدين: من غير مفاتيح · 429 بيروح للي بعده · نجاح · تسجيل استهلاك */
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../assets/providers.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (extra ? " — " + extra : "")); }
}

function makeEnv(keys, fetcher) {
  const mem = new Map(Object.entries(keys));
  const store = { get: (k, d) => (mem.has(k) ? mem.get(k) : d), set: (k, v) => mem.set(k, v) };
  const noop = () => null;
  const bridge = { $: noop, store };
  const sandbox = {
    window: { CoreBridge: bridge },
    document: { readyState: "complete", addEventListener: noop, getElementById: noop, querySelector: noop, createElement: () => ({ innerHTML: "", className: "", id: "" }) },
    setTimeout: () => 0,
    fetch: fetcher,
    console,
    Date,
    JSON,
    Number,
    String,
    Object,
    Array,
    Promise,
    Error
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return { api: sandbox.window.CoreProviders, mem };
}

const reply = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (h) => headers[h] || null },
  json: async () => body
});

// ١) من غير أي مفتاح
{
  let called = 0;
  const { api } = makeEnv({}, async () => { called++; return reply(200, {}); });
  const out = await api.ask([{ role: "user", content: "hi" }]);
  check("من غير مفتاح بيرجع no_keys", out.ok === false && out.code === "no_keys", JSON.stringify(out));
  check("من غير مفتاح مفيش أي نداء شبكة", called === 0, "calls=" + called);
}

// ٢) Groq 429 → بينزل على Gemini وينجح
{
  const seen = [];
  const fetcher = async (url) => {
    seen.push(url);
    if (url.includes("groq")) return reply(429, { error: { message: "rate limited" } });
    return reply(200, { candidates: [{ content: { parts: [{ text: "تمام" }] } }], usageMetadata: { totalTokenCount: 12 } });
  };
  const { api } = makeEnv({ "core.groq.key": "g1", "core.gemini.key": "m1" }, fetcher);
  const out = await api.ask([{ role: "user", content: "اكتب تمام" }]);
  check("429 على Groq بينزل على Gemini", out.ok === true && out.provider === "gemini", JSON.stringify(out));
  check("النداءين اتعملوا بالترتيب", seen.length === 2 && seen[0].includes("groq") && seen[1].includes("generativelanguage"), seen.join(","));
  const day = api.usage();
  check("الاستهلاك متسجل: ٢ طلب + ١٢ توكن", day.calls === 2 && day.tokens === 12, JSON.stringify(day));
  check("الفشل متسجل على Groq", day.byProvider.groq && day.byProvider.groq.failed === 1, JSON.stringify(day.byProvider));
}

// ٣) مفتاح غلط (401) → مش بيعيد على مزود تاني
{
  const seen = [];
  const fetcher = async (url) => { seen.push(url); return reply(401, { error: { message: "invalid api key" } }); };
  const { api } = makeEnv({ "core.groq.key": "bad", "core.gemini.key": "m1" }, fetcher);
  const out = await api.ask([{ role: "user", content: "hi" }]);
  check("401 مش بيتبدل بمزود تاني", out.ok === false && out.code === "provider_error" && seen.length === 1, JSON.stringify(out));
}

// ٤) حدود المزوّد بتتسجل من الهيدرز
{
  const fetcher = async () => reply(200, { choices: [{ message: { content: "أهلاً" } }], usage: { total_tokens: 7 } }, { "x-ratelimit-remaining-requests": "27", "x-ratelimit-remaining-tokens": "5900" });
  const { api } = makeEnv({ "core.groq.key": "g1" }, fetcher);
  const out = await api.ask([{ role: "user", content: "hi" }]);
  check("نجاح من Groq", out.ok === true && out.provider === "groq" && out.text === "أهلاً", JSON.stringify(out));
  const day = api.usage();
  check("الحدود اتقريت من الهيدرز", day.limits.groq && day.limits.groq.remaining_requests === "27", JSON.stringify(day.limits));
}

console.log(pass + "/" + (pass + fail) + " فحص مزوّدين ناجح");
if (fail) process.exit(1);
