/**
 * core gateway - one URL every project can call.
 *
 *   POST /  {"task": "small|ui|analysis|default", "prompt": "...", "messages": [{"role","content"}]}
 *        -> {"ok": true, "task": "ui", "model": "anthropic/claude-sonnet-4.5", "answer": "..."}
 *
 * Keys live in the Worker's own environment, never in this file:
 *   OPENROUTER_API_KEY   required (one key, every model)
 *   DEEPSEEK_API_KEY     optional, used only when OpenRouter is not set
 *   GATEWAY_TOKEN        optional; when set, every request must send x-gateway-token
 *   ALLOWED_ORIGINS      optional; comma separated list of sites allowed to call it
 *
 * A Worker URL is public. Without GATEWAY_TOKEN anyone who finds it can spend
 * the credit on the key, so set the token if the URL will ever be shared.
 */

const MODELS = {
  small: "deepseek/deepseek-chat", // cheap and quick: summaries, short answers, one-liners
  ui: "anthropic/claude-sonnet-4.5", // interfaces and front-end code
  analysis: "moonshotai/kimi-k3.1-pro", // long reading, reviews, comparisons, plans
  default: "anthropic/claude-sonnet-4.5",
};

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";
const MAX_TOKENS = 8192; // سقف كبير عشان الردود الطويلة متتقطعش في النص
const SYSTEM =
  "رد بالمصري الواضح وبشكل مباشر: من غير مقدمات طويلة ولا حشو، ولو الكود مطلوب ابعته كامل وجاهز للتشغيل. استخدم الفصحى بس لما الطلب نفسه يحتاجها (عقد، إيميل رسمي).";

const ALIASES = {
  code: "ui",
  frontend: "ui",
  "front-end": "ui",
  interface: "ui",
  design: "ui",
  cheap: "small",
  fast: "small",
  quick: "small",
  analyze: "analysis",
  analyse: "analysis",
  research: "analysis",
  review: "analysis",
};

/* الأصل المسموح: أصل المنصة بس. مفيش "*" افتراضي — أي حد يلاقي رابط الـWorker
   كان يقدر ينادي عليه ويصرف من رصيد المفتاح. */
const DEFAULT_ORIGINS = [
  "https://yy01035336255-svg.github.io",
  "https://core.yy01035336255.workers.dev",
];

/* castomAPI — مفتاح واحد لـ1600+ عملية (https://castomapi.com).
   المفتاح في secret اسمه CASTOMAPI_KEY، ومش بيتحط في الصفحة ولا في الريبو.
   الشكل: POST /api/castom/v1/verify/iban  {"iban":"..."}
   الرد:  {"ok":true,"status":200,"data":{...}}  ولو فشل: {"ok":false,...} */
const CASTOM_API = "https://app.castomapi.com";
const CASTOM_PATHS = [
  /^v1\/verify\/[a-z0-9-]+$/,
  /^v1\/convert\/[a-z0-9-]+$/,
  /^v1\/generate\/[a-z0-9-]+(\/[a-z0-9-]+)?$/,
  /^v1\/minify\/[a-z0-9-]+$/,
  /^v1\/utilities\/[a-z0-9-]+$/,
  /^v1\/parse\/[a-z0-9-]+$/,
  /^v1\/images\/[a-z0-9-]+$/,
  /^v1\/scrape$/,
  /^v1\/crawl$/,
  /^v1\/serp\/[a-z0-9-]+$/,
];

async function castomCall(request, env, headers, pathname) {
  if (request.method !== "POST") {
    return reply({ ok: false, error: "POST only" }, 405, headers);
  }
  /* المفتاح اختياري عن قصد: 69 مسار مجاني بيرد من غير مفتاح خالص،
     فلما المفتاح يتحط في الـsecret المسارات المدفوعة تشتغل لوحدها. */
  const key = String(env.CASTOMAPI_KEY || "").trim();
  const path = pathname.replace(/^\/api\/castom\/?/, "").replace(/\/+$/, "");
  if (!CASTOM_PATHS.some((rx) => rx.test(path))) {
    return reply({ ok: false, error: "this castomAPI path is not on the allowed list" }, 403, headers);
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return reply({ ok: false, error: "the body must be JSON" }, 400, headers);
  }
  try {
    const upstream = await fetch(`${CASTOM_API}/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { "x-api-key": key } : {}),
      },
      body: JSON.stringify(body),
    });
    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 2000) };
    }
    return reply({ ok: upstream.ok, status: upstream.status, data }, upstream.ok ? 200 : upstream.status, headers);
  } catch (error) {
    return reply({ ok: false, error: String((error && error.message) || error) }, 502, headers);
  }
}

function corsHeaders(env, request) {
  const configured = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const allowed = configured.length ? configured : DEFAULT_ORIGINS;
  const origin = request.headers.get("Origin") || "";
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-gateway-token",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function reply(body, status, headers) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function pickTask(value) {
  const name = String(value || "").trim().toLowerCase();
  const task = ALIASES[name] || name;
  return MODELS[task] ? task : "default";
}

function buildMessages(prompt, history) {
  const messages = [{ role: "system", content: SYSTEM }];
  if (Array.isArray(history)) {
    for (const item of history) {
      const role = item && item.role;
      const content = item && item.content;
      if ((role === "user" || role === "assistant") && typeof content === "string" && content.trim()) {
        messages.push({ role, content });
      }
    }
  }
  if (typeof prompt === "string" && prompt.trim()) {
    messages.push({ role: "user", content: prompt });
  }
  return messages;
}

async function postJson(url, payload, headers) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${response.status} from ${new URL(url).host}: ${text.slice(0, 400)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`unexpected answer from ${new URL(url).host}: ${text.slice(0, 400)}`);
  }
  const choice = data && data.choices && data.choices[0];
  const answer = choice && choice.message ? String(choice.message.content || "").trim() : "";
  if (!answer) throw new Error(`no answer text from ${new URL(url).host}`);
  const reason = String((choice && choice.finish_reason) || "");
  return { answer, truncated: reason === "length" || reason === "max_tokens" };
}

async function callOpenRouter(key, model, messages) {
  const result = await postJson(
    OPENROUTER_URL,
    { model, messages, max_tokens: MAX_TOKENS, temperature: 0.2 },
    {
      Authorization: `Bearer ${key}`,
      "HTTP-Referer": "https://github.com/yy01035336255-svg/core",
      "X-Title": "core-gateway",
    },
  );
  return { answer: result.answer, truncated: result.truncated, model };
}

async function callDeepSeek(key, messages) {
  const result = await postJson(
    DEEPSEEK_URL,
    { model: DEEPSEEK_MODEL, messages, max_tokens: MAX_TOKENS, temperature: 0.2 },
    { Authorization: `Bearer ${key}` },
  );
  return { answer: result.answer, truncated: result.truncated, model: DEEPSEEK_MODEL };
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(env, request);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    /* castomAPI: نفس بوابة التوكن، وبعدها المفتاح بيتقرا من الـsecret. */
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/castom/")) {
      const token = (env.GATEWAY_TOKEN || "").trim();
      if (!token) {
        return reply(
          { ok: false, error: "gateway locked: set GATEWAY_TOKEN as a secret before using it" },
          503,
          headers,
        );
      }
      if (request.headers.get("x-gateway-token") !== token) {
        return reply({ ok: false, error: "missing or wrong x-gateway-token" }, 401, headers);
      }
      return castomCall(request, env, headers, url.pathname);
    }

    if (request.method === "GET") {
      return reply(
        {
          ok: true,
          service: "core gateway",
          models: MODELS,
          ready: Boolean((env.OPENROUTER_API_KEY || "").trim() || (env.DEEPSEEK_API_KEY || "").trim()),
        },
        200,
        headers,
      );
    }

    if (request.method !== "POST") {
      return reply({ ok: false, error: "POST only" }, 405, headers);
    }

    /* التوكن إجباري: من غيره الـWorker مقفول. قبل كده كان اختياري،
       ومعناه إن أي حد يلاقي اللينك يصرف من رصيد OpenRouter. */
    const token = (env.GATEWAY_TOKEN || "").trim();
    if (!token) {
      return reply(
        { ok: false, error: "gateway locked: set GATEWAY_TOKEN as a secret before using it" },
        503,
        headers,
      );
    }
    if (request.headers.get("x-gateway-token") !== token) {
      return reply({ ok: false, error: "missing or wrong x-gateway-token" }, 401, headers);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return reply(
        { ok: false, error: 'the body must be JSON: {"task": "small", "prompt": "..."}' },
        400,
        headers,
      );
    }

    const task = pickTask(body.task);
    const model = MODELS[task];
    const messages = buildMessages(body.prompt, body.messages);
    if (messages.length < 2) {
      return reply({ ok: false, error: "send a prompt, or a messages array" }, 400, headers);
    }

    const openrouterKey = (env.OPENROUTER_API_KEY || "").trim();
    const deepseekKey = (env.DEEPSEEK_API_KEY || "").trim();
    if (!openrouterKey && !deepseekKey) {
      return reply(
        {
          ok: false,
          error:
            "no key yet: in the Worker go to Settings -> Variables and Secrets -> add OPENROUTER_API_KEY as a secret",
        },
        503,
        headers,
      );
    }

    try {
      const result = openrouterKey
        ? await callOpenRouter(openrouterKey, model, messages)
        : await callDeepSeek(deepseekKey, messages);
      return reply(
        { ok: true, task, model: result.model, answer: result.answer, truncated: result.truncated === true },
        200,
        headers,
      );
    } catch (error) {
      return reply({ ok: false, error: String((error && error.message) || error) }, 502, headers);
    }
  },
};
