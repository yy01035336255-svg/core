/* ============================================================
   مستر يوسف — وكيل البحث (Cloudflare Worker)
   ------------------------------------------------------------
   ليه؟ محركات البحث الكبيرة (Google / Bing / DuckDuckGo) مابتسمحش
   للصفحة تنادي عليها من المتصفح مباشرة (CORS). الـ Worker ده بيقف في
   النص: الصفحة بتناديه، وهو بينده على DuckDuckGo من السيرفر ويرجّع
   نتايج نضيفة بصيغة JSON.

   مجاني بالكامل على خطة Cloudflare Workers المجانية (١٠٠ ألف طلب يومياً)،
   من غير أي بطاقة. مفيش أي مفتاح في الكود.

   طريقة الاستخدام بعد النشر:
     GET https://<اسم-الوكيل>.<اسمك>.workers.dev/?q=أسعار الذهب في مصر
   بيرجع:
     { "ok": true, "query": "...", "count": 5,
       "results": [ { "title": "...", "url": "https://...", "snippet": "..." } ] }

   حدود مقصودة: ٨ نتايج كحد أقصى، كاش ١٠ دقايق لكل استعلام، وحماية
   بسيطة من الاستخدام الزايد لكل IP.
   ============================================================ */

/* أصل المنصة بس — كان "*" فأي صفحة تقدر تنادي الوكيل. */
const ALLOWED_ORIGINS = ["https://yy01035336255-svg.github.io", "https://core.yy01035336255.workers.dev"];
function allowOrigin(request) {
  const origin = (request && request.headers && request.headers.get("Origin")) || "";
  return ALLOWED_ORIGINS.indexOf(origin) !== -1 ? origin : ALLOWED_ORIGINS[0];
}
const MAX_RESULTS = 8;
const CACHE_SECONDS = 600;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36";
// ويكيميديا بتحب UA فيه اسم واضح، وده بيقلل إنها ترفض الطلب
const WIKI_UA = "youssef-search-proxy/1.0 (+https://yy01035336255-svg.github.io/core/)";

// حماية بسيطة: ٣٠ طلب في الدقيقة لكل IP
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const windowStart = now - 60000;
  const list = (hits.get(ip) || []).filter((t) => t > windowStart);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 30;
}

function cors(extra) {
  return Object.assign({
    "Access-Control-Allow-Origin": allowOrigin(request),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Content-Type": "application/json; charset=utf-8",
  }, extra || {});
}

function json(body, status) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: cors() });
}

function clean(text) {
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

function decodeUrl(href) {
  // DuckDuckGo بيلف الروابط: //duckduckgo.com/l/?uddg=https%3A%2F%2F...
  try {
    const url = new URL(href, "https://duckduckgo.com");
    const target = url.searchParams.get("uddg");
    if (target) return decodeURIComponent(target);
    return url.toString();
  } catch (error) {
    return href;
  }
}

function parseResults(html) {
  const results = [];
  const blockRe = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippets = [];
  let match;
  while ((match = snippetRe.exec(html)) && snippets.length < MAX_RESULTS * 2) {
    snippets.push(clean(match[1]));
  }
  let index = 0;
  while ((match = blockRe.exec(html)) && results.length < MAX_RESULTS) {
    const url = decodeUrl(match[1]);
    const title = clean(match[2]);
    if (!title || !/^https?:/i.test(url)) continue;
    results.push({ title, url, snippet: snippets[index] || "" });
    index += 1;
  }
  return results;
}

// بديل مضمون: لو DuckDuckGo رفض الطلب (بيحصل كتير من سيرفرات كلاودفلير)
// بنجيب نتايج ويكيبيديا العربي، ولو مفيش، الإنجليزي.
async function wikiSearch(query, lang) {
  const url = "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srsearch="
    + encodeURIComponent(query) + "&srlimit=" + MAX_RESULTS + "&format=json&origin=*";
  const response = await fetch(url, { headers: { "User-Agent": WIKI_UA } });
  const data = await response.json();
  const list = (data && data.query && data.query.search) || [];
  return list.map(function (item) {
    return {
      title: item.title,
      url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(String(item.title).replace(/ /g, "_")),
      snippet: clean(item.snippet || ""),
    };
  });
}

async function search(query) {
  const target = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query) + "&kl=eg-ar";
  const response = await fetch(target, {
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "ar,en;q=0.8",
    },
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
  });
  const html = await response.text();
  if (!response.ok || html.indexOf("result__a") === -1) {
    return { ok: false, error: "duckduckgo_empty", status: response.status, results: [] };
  }
  return { ok: true, results: parseResults(html) };
}

/* ============================================================
   مكتبة المعرفة: متجهات + إجابة
   ------------------------------------------------------------
   الجزء ده بيشتغل بس لما تضيف Workers AI على الوكيل ده. مفيش أي
   مفتاح هنا — الربط نفسه هو اللي بيدّي الصلاحية.

   التفعيل (٥ ضغطات في لوحة كلاودفلير):
     1) Workers & Pages → muddy-lab-5564
     2) Settings → Functions → Workers AI bindings → Add binding
     3) Variable name: AI        (بالظبط كده، حروف كبيرة)
     4) Workers AI model: اختر أي واحد (التغيير بعد كده من الكود)
     5) Save and deploy

   لو الربط مش موجود، النداءات دي بترجع 501 ورسالة واضحة، وباقي
   الوكيل (البحث) بيفضل شغال عادي.
   ============================================================ */

const EMBED_MODEL = "@cf/google/embeddinggemma-300m"; // 768 بُعد — لازم يطابق vector(768) في سوبابيز
const CHAT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// التحقق من الحساب: الوكيل بيسأل سوبابيز «الجلسة دي بتاعة مين؟» قبل أي شغل.
// المفتاح ده مفتاح النشر العام (نفس اللي في الصفحة) — مش سر، وبيتحكم بيه RLS.
const SUPABASE_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
const SUPABASE_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";

// حدود الاستعمال لكل مستخدم (نافذة ساعة + يوم)
const LIMITS = {
  embed: { hour: 60, day: 600 },
  ask: { hour: 30, day: 200 },
};
const MAX_TEXTS = 12;
const MAX_TEXT_CHARS = 1500;
const MAX_TOTAL_CHARS = 9000;
const MAX_QUESTION_CHARS = 400;
const MAX_CONTEXT_CHARS = 6000;

const userHits = new Map();     // userId -> { hour: [], day: [] }
const tokenCache = new Map();   // tokenHash -> { userId, exp }

async function sha1(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// بترجع { userId } أو { error } — مفيش أي مسار بيشتغل من غير جلسة موثّقة
async function verifySession(request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return { error: "missing_token", status: 401 };
  const token = match[1].trim();
  if (token.length < 20 || token.length > 4000) return { error: "bad_token", status: 401 };

  const hash = await sha1(token);
  const cached = tokenCache.get(hash);
  if (cached && cached.exp > Date.now()) return { userId: cached.userId };
  if (tokenCache.size > 2000) tokenCache.clear();

  let response;
  try {
    response = await fetch(SUPABASE_URL + "/auth/v1/user", {
      method: "GET",
      headers: { "apikey": SUPABASE_KEY, "Authorization": "Bearer " + token },
    });
  } catch (error) {
    return { error: "auth_unreachable", status: 503 };
  }
  if (!response.ok) return { error: "invalid_session", status: 401 };
  let user = null;
  try { user = await response.json(); } catch (error) { user = null; }
  if (!user || !user.id) return { error: "invalid_session", status: 401 };

  tokenCache.set(hash, { userId: user.id, exp: Date.now() + 60 * 1000 });
  return { userId: user.id };
}

// حد استعمال صريح لكل مستخدم
function overLimit(userId, bucket) {
  const now = Date.now();
  const entry = userHits.get(userId) || { hour: [], day: [] };
  entry.hour = entry.hour.filter((t) => t > now - 3600 * 1000);
  entry.day = entry.day.filter((t) => t > now - 24 * 3600 * 1000);
  const limit = LIMITS[bucket] || LIMITS.embed;
  if (entry.hour.length >= limit.hour) { userHits.set(userId, entry); return "hour"; }
  if (entry.day.length >= limit.day) { userHits.set(userId, entry); return "day"; }
  entry.hour.push(now);
  entry.day.push(now);
  if (userHits.size > 5000) userHits.clear();
  userHits.set(userId, entry);
  return null;
}

// ---------------------------------------------------------------- مكتبة المعرفة
async function kb(request, env, pathname) {
  if (request.method !== "POST") return json({ ok: false, error: "method" }, 405);

  // ١) لازم جلسة موثّقة من سوبابيز — من غيرها مفيش أي استهلاك للموديل
  const session = await verifySession(request);
  if (session.error) {
    return json({ ok: false, error: session.error, hint: "سجّل دخولك من ⚙️ في التطبيق." }, session.status || 401);
  }

  // ← السطر الوحيد اللي بيتغير: أول ما الـ binding يتضاف، ده بيبقى متاح
  const AI = env.AI;
  if (!AI) {
    return json({
      ok: false,
      error: "ai_binding_missing",
      hint: "ضيف Workers AI binding اسمه AI من Settings → Functions في لوحة كلاودفلير.",
    }, 501);
  }

  // ٢) حد استعمال لكل مستخدم (مش لكل IP)
  const bucket = pathname === "/kb/ask" ? "ask" : "embed";
  const exceeded = overLimit(session.userId, bucket);
  if (exceeded) {
    return json({ ok: false, error: "limit_reached", window: exceeded, hint: "جرّب تاني بعد شوية." }, 429);
  }

  let payload = {};
  try { payload = await request.json(); } catch (error) { return json({ ok: false, error: "bad_json" }, 400); }

  if (pathname === "/kb/embed") {
    let texts = Array.isArray(payload.texts)
      ? payload.texts.map((t) => String(t || "").slice(0, MAX_TEXT_CHARS)).filter((t) => t.trim()).slice(0, MAX_TEXTS)
      : [];
    const totalChars = texts.reduce((sum, t) => sum + t.length, 0);
    if (totalChars > MAX_TOTAL_CHARS) return json({ ok: false, error: "too_much_text", limit: MAX_TOTAL_CHARS }, 413);
    if (!texts.length) return json({ ok: false, error: "missing_texts" }, 400);
    try {
      const out = await AI.run(EMBED_MODEL, { text: texts });
      const vectors = Array.isArray(out && out.data) ? out.data : (Array.isArray(out) ? out : null);
      if (!vectors) return json({ ok: false, error: "bad_embedding_response" }, 502);
      return json({ ok: true, model: EMBED_MODEL, dims: vectors[0] ? vectors[0].length : 0, vectors });
    } catch (error) {
      return json({ ok: false, error: "embedding_failed", model: EMBED_MODEL, detail: String(error && error.message || error) }, 502);
    }
  }

  const question = String(payload.question || "").trim().slice(0, MAX_QUESTION_CHARS);
  const context = String(payload.context || "").trim().slice(0, MAX_CONTEXT_CHARS);
  if (!question) return json({ ok: false, error: "missing_question" }, 400);
  if (!context) return json({ ok: true, answer: "" });

  const messages = [
    { role: "system", content: "انت مساعد مستر يوسف. بتجاوب بالعربي المصري البسيط، وبس من المقاطع اللي جاية في السياق. لو المعلومة مش موجودة في المقاطع، قول «مفيش عندي حاجة عن ده في مكتبتك» ومتخترعش. اختصر: ٣ جمل كحد أقصى." },
    { role: "user", content: "المقاطع من مكتبتي:\n" + context + "\n\nالسؤال: " + question },
  ];
  try {
    const out = await AI.run(CHAT_MODEL, { messages, max_tokens: 400 });
    const answer = String((out && (out.response || out.result || out.text)) || "").trim();
    return json({ ok: true, model: CHAT_MODEL, answer });
  } catch (error) {
    return json({ ok: false, error: "chat_failed", model: CHAT_MODEL, detail: String(error && error.message || error) }, 502);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }

    const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
    if (pathname === "/kb/embed" || pathname === "/kb/ask") {
      return kb(request, env, pathname);
    }

    if (request.method !== "GET") return json({ ok: false, error: "method" }, 405);

    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim();
    if (!query) return json({ ok: false, error: "missing_query", hint: "ابعت ?q=كلمة البحث" }, 400);
    if (query.length > 200) return json({ ok: false, error: "query_too_long" }, 400);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip)) return json({ ok: false, error: "too_many_requests" }, 429);

    // كاش على حافة الشبكة: نفس الاستعلام في خلال ١٠ دقايق بيترجع فوراً
    const cache = caches.default;
    const cacheKey = new Request("https://search-cache.internal/?q=" + encodeURIComponent(query.toLowerCase()), { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    let results = [];
    let source = "duckduckgo";
    try {
      const outcome = await search(query);
      results = outcome.results || [];
    } catch (error) {
      results = [];
    }
    if (!results.length) {
      source = "wikipedia";
      try { results = await wikiSearch(query, "ar"); } catch (error) { results = []; }
      if (!results.length) {
        try { results = await wikiSearch(query, "en"); } catch (error) { results = []; }
      }
    }

    const body = {
      ok: results.length > 0,
      query,
      count: results.length,
      results,
      source,
    };
    const response = json(body, 200);
    if (results.length) {
      const copy = new Response(response.body, response);
      copy.headers.set("Cache-Control", "public, max-age=" + CACHE_SECONDS);
      await cache.put(cacheKey, copy.clone());
      return copy;
    }
    return response;
  },
};
