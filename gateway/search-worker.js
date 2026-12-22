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

const ALLOWED_ORIGIN = "*"; // تقدر تحطها على نطاق صفحتك بدل *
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
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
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

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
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
