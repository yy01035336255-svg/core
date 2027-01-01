/* ============================================================
   أدوات البوت — المنطق الخالص (بدون DOM وبدون شبكة).
   ------------------------------------------------------------
   بيشتغل في المتصفح (window.BOTCORE) وفي Node (للاختبار).
   اللي هنا: تطبيع العربي · مطابقة الأسئلة · إعدادات البوت (تشفير/فك)
   · قراءة تحديث تيليجرام · توليد كود بوت جاهز (تيليجرام/ديسكورد).
   ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BOTCORE = factory();
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  function str(v) { return String(v == null ? "" : v); }

  /* ---------------- تطبيع العربي ----------------
     الهمزات والتشكيل والتطويل والعلامات بتتشال، عشان «ازاي» تلاقي «إزاي». */
  function normalizeAr(text) {
    var t = str(text).toLowerCase();
    t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, ""); /* تشكيل + تطويل */
    t = t.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه");
    t = t.replace(/[^\p{L}\p{N}\s]/gu, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  }
  function tokens(text) {
    return normalizeAr(text).split(" ").filter(function (w) { return w.length > 1; });
  }
  function stopWords() {
    return ["من", "في", "على", "عن", "الى", "إلى", "هو", "هي", "انا", "انت", "ازاي", "إزاي", "ايه", "إيه", "هل", "لو", "مع", "عايز", "عاوز", "ممكن", "يا", "ده", "دي"];
  }

  /* ---------------- مطابقة سؤال بجواب ----------------
     entries: [{ q: "إزاي أعمل أوردر؟", a: "…", keys: ["اوردر","طلب"] }]
     بترجّع أعلى تطابق ونسبة الثقة. */
  function scoreKey(qn, qTokens, key) {
    var k = normalizeAr(key);
    if (!k) return 0;
    if (qn === k) return 3;
    if (k.length >= 3 && qn.indexOf(k) > -1) return 2 + k.length / 50; /* الكلمة الأطول تتفوّق عند التعادل */
    if (qn.length >= 4 && k.indexOf(qn) > -1) return 1.6;
    var kt = tokens(k).filter(function (w) { return stopWords().indexOf(w) === -1; });
    if (!kt.length) return 0;
    var hit = kt.filter(function (w) { return qTokens.indexOf(w) > -1; }).length;
    return (hit / kt.length) * 1.5;
  }
  function matchFaq(entries, question) {
    var list = Array.isArray(entries) ? entries : [];
    var qn = normalizeAr(question);
    if (!qn) return { ok: false, matched: false, answer: "", score: 0 };
    var qTokens = tokens(question).filter(function (w) { return stopWords().indexOf(w) === -1; });
    var best = { matched: false, answer: "", score: 0, entry: null };
    list.forEach(function (e) {
      if (!e || !str(e.a)) return;
      var keys = (e.keys && e.keys.length ? e.keys : [e.q]);
      var score = 0;
      keys.forEach(function (k) { score = Math.max(score, scoreKey(qn, qTokens, k)); });
      if (score > best.score) best = { matched: score >= 1.2, answer: str(e.a), score: score, entry: e };
    });
    return { ok: true, matched: best.matched, answer: best.matched ? best.answer : "", score: Number(best.score.toFixed(2)), entry: best.entry };
  }

  /* ---------------- إعدادات البوت: تشفير وفك ---------------- */
  function toB64Url(text) {
    var bytes = new TextEncoder().encode(str(text));
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = (typeof btoa === "function") ? btoa(bin) : Buffer.from(bytes).toString("base64");
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function fromB64Url(text) {
    var s = str(text).replace(/-/g, "+").replace(/_/g, "/");
    var pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    var bin = (typeof atob === "function") ? atob(s + pad) : Buffer.from(s + pad, "base64").toString("binary");
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function cleanConfig(cfg) {
    var c = cfg || {};
    return {
      v: 1,
      name: str(c.name || "بوت المساعدة").slice(0, 60),
      greeting: str(c.greeting || "أهلاً بيك! اسأل وأنا أجاوب.").slice(0, 200),
      fallback: str(c.fallback || "مش عندي إجابة للسؤال ده. جرّب تسأل بطريقة تانية.").slice(0, 200),
      entries: (Array.isArray(c.entries) ? c.entries : []).slice(0, 40).map(function (e) {
        return {
          q: str(e && e.q).slice(0, 160),
          a: str(e && e.a).slice(0, 500),
          keys: (Array.isArray(e && e.keys) ? e.keys : []).slice(0, 8).map(function (k) { return str(k).slice(0, 40); })
        };
      }).filter(function (e) { return e.q && e.a; })
    };
  }
  function encodeConfig(cfg) { return toB64Url(JSON.stringify(cleanConfig(cfg))); }
  function decodeConfig(code) {
    try {
      var obj = JSON.parse(fromB64Url(code));
      if (!obj || !obj.entries) return { ok: false, error: "الإعدادات مش مفهومة." };
      return { ok: true, config: cleanConfig(obj) };
    } catch (e) {
      return { ok: false, error: "الكود مش صالح — اتنسخ ناقص؟" };
    }
  }
  function widgetSnippet(origin, cfg) {
    var base = str(origin || "https://yy01035336255-svg.github.io/core").replace(/\/+$/, "");
    return '<script src="' + base + '/bots/widget.js?v=1" data-bot="' + encodeConfig(cfg) + '"><\/script>';
  }

  /* ---------------- تحديث تيليجرام ---------------- */
  function telegramMessage(update) {
    var u = update || {};
    var msg = u.message || u.edited_message || u.channel_post || null;
    if (!msg || !msg.chat || !msg.chat.id) return null;
    var text = str(msg.text || msg.caption || "").trim();
    if (!text) return null;
    return {
      updateId: u.update_id,
      chatId: msg.chat.id,
      text: text,
      fromName: str((msg.from && (msg.from.first_name || msg.from.username)) || ""),
      messageId: msg.message_id
    };
  }

  /* ---------------- توليد كود بوت تيليجرام ----------------
     كود Node 18+ من غير أي مكتبة. التوكن من متغيّر بيئة مش من الكود. */
  function generateTelegramBot(cfg) {
    var c = cleanConfig(cfg);
    var rules = c.entries.map(function (e) {
      return "  { keys: " + JSON.stringify((e.keys && e.keys.length ? e.keys : [e.q])) + ", answer: " + JSON.stringify(e.a) + " }";
    }).join(",\n");
    return [
      "/* بوت تيليجرام — " + c.name + " */",
      "/* شغّله:  TG_TOKEN=التوكن node bot.js   (Node 18 أو أحدث، من غير أي مكتبة) */",
      "const API = process.env.TG_API || \"https://api.telegram.org\";",
      "const TOKEN = process.env.TG_TOKEN || \"\";",
      "const POLL_TIMEOUT = Number(process.env.TG_TIMEOUT || 25);",
      "const MAX_POLLS = Number(process.env.TG_MAX_POLLS || 0);",
      "const GREETING = " + JSON.stringify(c.greeting) + ";",
      "const FALLBACK = " + JSON.stringify(c.fallback) + ";",
      "const RULES = [",
      rules,
      "];",
      "",
      "if (!TOKEN) { console.error(\"حط توكن البوت في TG_TOKEN\"); process.exit(1); }",
      "",
      "function norm(s) {",
      "  return String(s || \"\").toLowerCase()",
      "    .replace(/[\\u064B-\\u0652\\u0670\\u0640]/g, \"\")",
      "    .replace(/[أإآٱ]/g, \"ا\").replace(/ى/g, \"ي\").replace(/ة/g, \"ه\")",
      "    .replace(/[^\\p{L}\\p{N}\\s]/gu, \" \").replace(/\\s+/g, \" \").trim();",
      "}",
      "function scoreOf(text, rule) {",
      "  const n = norm(text);",
      "  let best = 0;",
      "  for (const k of rule.keys) {",
      "    const kk = norm(k);",
      "    if (!kk) continue;",
      "    if (n === kk) best = Math.max(best, 3);",
      "    else if (kk.length >= 3 && n.includes(kk)) best = Math.max(best, 2 + kk.length / 50);",
      "    else if (n.length >= 4 && kk.includes(n)) best = Math.max(best, 1.6);",
      "  }",
      "  return best;",
      "}",
      "function reply(text) {",
      "  let best = null;",
      "  let bestScore = 0;",
      "  for (const r of RULES) {",
      "    const s = scoreOf(text, r);",
      "    if (s > bestScore) { bestScore = s; best = r; }",
      "  }",
      "  return bestScore >= 1.2 && best ? best.answer : FALLBACK;",
      "}",
      "async function call(method, body) {",
      "  const res = await fetch(API + \"/bot\" + TOKEN + \"/\" + method, {",
      "    method: \"POST\",",
      "    headers: { \"Content-Type\": \"application/json\" },",
      "    body: JSON.stringify(body || {})",
      "  });",
      "  return await res.json();",
      "}",
      "const sleep = (ms) => new Promise((r) => setTimeout(r, ms));",
      "",
      "async function main() {",
      "  const me = await call(\"getMe\");",
      "  if (!me.ok) { console.error(\"التوكن مرفوض:\", me.description || me); process.exit(1); }",
      "  console.log(\"شغّال باسم @\" + (me.result && me.result.username));",
      "  let offset = 0;",
      "  let polls = 0;",
      "  const seen = new Set();",
      "  while (true) {",
      "    polls += 1;",
      "    let data = null;",
      "    try { data = await call(\"getUpdates\", { offset: offset, timeout: POLL_TIMEOUT }); }",
      "    catch (e) { await sleep(3000); continue; }",
      "    if (data && data.ok) {",
      "      for (const u of data.result || []) {",
      "        offset = Math.max(offset, (u.update_id || 0) + 1);",
      "        const msg = u.message || u.edited_message;",
      "        if (!msg || !msg.chat || !msg.chat.id) continue;",
      "        const text = String(msg.text || msg.caption || \"\").trim();",
      "        if (!text) continue;",
      "        const key = msg.chat.id + \":\" + msg.message_id;",
      "        if (seen.has(key)) continue;",
      "        seen.add(key);",
      "        const out = /^(\\/start|سلام|السلام عليكم|هلا)$/i.test(text) ? GREETING : reply(text);",
      "        await call(\"sendMessage\", { chat_id: msg.chat.id, text: out });",
      "        console.log(\"رد على \" + msg.chat.id + \": \" + out.slice(0, 60));",
      "      }",
      "    }",
      "    if (MAX_POLLS && polls >= MAX_POLLS) return;",
      "  }",
      "}",
      "main().catch((e) => { console.error(\"وقع:\", e && e.message); process.exit(1); });",
      ""
    ].join("\n");
  }

  /* ---------------- توليد كود بوت ديسكورد ----------------
     كود Node 18+ من غير مكتبة: بيقرا رسايل قناة ويرد. */
  function generateDiscordBot(cfg) {
    var c = cleanConfig(cfg);
    var rules = c.entries.map(function (e) {
      return "  { keys: " + JSON.stringify((e.keys && e.keys.length ? e.keys : [e.q])) + ", answer: " + JSON.stringify(e.a) + " }";
    }).join(",\n");
    return [
      "/* بوت ديسكورد — " + c.name + " */",
      "/* شغّله:  DC_TOKEN=توكن_البوت DC_CHANNEL=ايدي_القناة node bot.js   (Node 18+) */",
      "const API = process.env.DC_API || \"https://discord.com/api/v10\";",
      "const TOKEN = process.env.DC_TOKEN || \"\";",
      "const CHANNEL = process.env.DC_CHANNEL || \"\";",
      "const EVERY = Number(process.env.DC_EVERY || 4000);",
      "const MAX_POLLS = Number(process.env.DC_MAX_POLLS || 0);",
      "const FALLBACK = " + JSON.stringify(c.fallback) + ";",
      "const RULES = [",
      rules,
      "];",
      "",
      "if (!TOKEN || !CHANNEL) { console.error(\"حط DC_TOKEN و DC_CHANNEL\"); process.exit(1); }",
      "",
      "function norm(s) {",
      "  return String(s || \"\").toLowerCase()",
      "    .replace(/[\\u064B-\\u0652\\u0670\\u0640]/g, \"\")",
      "    .replace(/[أإآٱ]/g, \"ا\").replace(/ى/g, \"ي\").replace(/ة/g, \"ه\")",
      "    .replace(/[^\\p{L}\\p{N}\\s]/gu, \" \").replace(/\\s+/g, \" \").trim();",
      "}",
      "function scoreOf(text, rule) {",
      "  const n = norm(text);",
      "  let best = 0;",
      "  for (const k of rule.keys) {",
      "    const kk = norm(k);",
      "    if (!kk) continue;",
      "    if (n === kk) best = Math.max(best, 3);",
      "    else if (kk.length >= 3 && n.includes(kk)) best = Math.max(best, 2 + kk.length / 50);",
      "    else if (n.length >= 4 && kk.includes(n)) best = Math.max(best, 1.6);",
      "  }",
      "  return best;",
      "}",
      "function reply(text) {",
      "  let best = null;",
      "  let bestScore = 0;",
      "  for (const r of RULES) { const s = scoreOf(text, r); if (s > bestScore) { bestScore = s; best = r; } }",
      "  return bestScore >= 1.2 && best ? best.answer : FALLBACK;",
      "}",
      "const H = { \"Authorization\": \"Bot \" + TOKEN, \"Content-Type\": \"application/json\" };",
      "const sleep = (ms) => new Promise((r) => setTimeout(r, ms));",
      "",
      "async function main() {",
      "  const me = await fetch(API + \"/users/@me\", { headers: H }).then((r) => r.json());",
      "  if (!me || !me.username) { console.error(\"التوكن مرفوض\"); process.exit(1); }",
      "  console.log(\"شغّال باسم \" + me.username);",
      "  let last = \"\";",
      "  let polls = 0;",
      "  const seen = new Set();",
      "  while (true) {",
      "    polls += 1;",
      "    const url = API + \"/channels/\" + CHANNEL + \"/messages?limit=10\" + (last ? \"&after=\" + last : \"\");",
      "    let msgs = [];",
      "    try {",
      "      const r = await fetch(url, { headers: H });",
      "      if (r.status === 429) { const j = await r.json().catch(() => ({})); await sleep((j.retry_after || 5) * 1000); continue; }",
      "      msgs = await r.json();",
      "      if (!Array.isArray(msgs)) { console.error(\"رد غريب من ديسكورد:\", msgs); await sleep(EVERY); continue; }",
      "    } catch (e) { await sleep(EVERY); continue; }",
      "    msgs.sort((a, b) => (a.id > b.id ? 1 : -1));",
      "    for (const m of msgs) {",
      "      last = m.id;",
      "      if (!m.content || seen.has(m.id)) continue;",
      "      seen.add(m.id);",
      "      if (m.author && m.author.bot) continue;",
      "      const out = reply(m.content);",
      "      await fetch(API + \"/channels/\" + CHANNEL + \"/messages\", {",
      "        method: \"POST\", headers: H, body: JSON.stringify({ content: out, message_reference: { message_id: m.id } })",
      "      });",
      "      console.log(\"رد على \" + m.id + \": \" + out.slice(0, 60));",
      "    }",
      "    if (MAX_POLLS && polls >= MAX_POLLS) return;",
      "    await sleep(EVERY);",
      "  }",
      "}",
      "main().catch((e) => { console.error(\"وقع:\", e && e.message); process.exit(1); });",
      ""
    ].join("\n");
  }

  return {
    normalizeAr: normalizeAr,
    matchFaq: matchFaq,
    cleanConfig: cleanConfig,
    encodeConfig: encodeConfig,
    decodeConfig: decodeConfig,
    widgetSnippet: widgetSnippet,
    telegramMessage: telegramMessage,
    generateTelegramBot: generateTelegramBot,
    generateDiscordBot: generateDiscordBot
  };
});
