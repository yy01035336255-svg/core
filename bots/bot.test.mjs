/* اختبار أدوات البوت — تشغيل: node bots/bot.test.mjs
   فيه تجربة حقيقية: بنولّد كود البوت من الصفحة، وبنشغّله فعليًا على سيرفر
   تيليجرام مزيّف محلي، ونتأكد إنه رد على رسالة بالجواب الصح. */
import "./bot-core.js";
import http from "node:http";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const B = globalThis.BOTCORE;
let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✅ " + name + (extra ? " — " + extra : "")); }
  else { fails.push(name); console.log("  ❌ " + name + (extra ? " — " + extra : "")); }
}
function eq(name, got, want) { ok(name, got === want, "طلع " + JSON.stringify(got) + (got === want ? "" : " والمتوقع " + JSON.stringify(want))); }

const FAQ = [
  { q: "إزاي أعمل أوردر؟", a: "من صفحة المنتجات، اختار وضيف للسلة.", keys: ["اوردر", "طلب", "اشتري"] },
  { q: "السعر كام؟", a: "الأسعار من ٥٠ جنيه، والتوصيل ٢٠.", keys: ["سعر", "بكام", "كام"] },
  { q: "التوصيل بياخد قد إيه؟", a: "من ساعة لتلاتة حسب المنطقة.", keys: ["توصيل", "شحن"] },
  { q: "فين الفرع؟", a: "شارع الجيش، جنب الصيدلية.", keys: ["فرع", "عنوان", "مكان"] }
];

console.log("\n== 1) تطبيع العربي ==");
{
  eq("همزة + تاء مربوطة", B.normalizeAr("إزاي أعمل أوردر؟"), "ازاي اعمل اوردر");
  eq("تشكيل بيتشال", B.normalizeAr("مَرْحَبًا"), "مرحبا");
  eq("ألف مقصورة", B.normalizeAr("على"), "علي");
  eq("مسافات زيادة", B.normalizeAr("  سعر   كام  "), "سعر كام");
}

console.log("\n== 2) مطابقة الأسئلة ==");
{
  const a = B.matchFaq(FAQ, "ازاي اعمل اوردر");
  ok("سؤال بلا همزات لقي الجواب", a.matched && a.answer.indexOf("صفحة المنتجات") > -1, "ثقة " + a.score);
  const b = B.matchFaq(FAQ, "بكام التوصيل؟");
  ok("سؤال فيه كلمة مفتاحية", b.matched, "ثقة " + b.score + " → " + b.answer.slice(0, 30));
  const c = B.matchFaq(FAQ, "فين المكان بتاعكم");
  ok("كلمات مختلفة لنفس المعنى", c.matched, "ثقة " + c.score + " → " + c.answer.slice(0, 30));
  const d = B.matchFaq(FAQ, "عندكم وظايف فاضية؟");
  ok("سؤال مش موجود", d.matched === false, "أعلى ثقة " + d.score);
  const e = B.matchFaq(FAQ, "");
  ok("سؤال فاضي", e.ok === false);
}

console.log("\n== 3) إعدادات البوت (تشفير وفك) ==");
{
  const cfg = { name: "بوت حلواني النخلة", greeting: "أهلاً بيك", fallback: "مش عارف", entries: FAQ };
  const code = B.encodeConfig(cfg);
  ok("الكود مش فيه حروف تكسر الرابط", /^[A-Za-z0-9_-]+$/.test(code), code.slice(0, 24) + "…");
  const back = B.decodeConfig(code);
  ok("رجع زي ما هو", back.ok && back.config.name === cfg.name && back.config.entries.length === 4);
  eq("جواب عربي رجع سليم", back.config.entries[1].a, FAQ[1].a);
  ok("كود بايظ", B.decodeConfig("123").ok === false);
  const snippet = B.widgetSnippet("https://yy01035336255-svg.github.io/core", cfg);
  ok("السنيبت فيه وسم سكربت", snippet.indexOf("<script src=") === 0);
  ok("السنيبت فيه اللينك الصح", snippet.indexOf("/bots/widget.js") > -1);
  const inner = snippet.match(/data-bot="([^"]+)"/)[1];
  eq("السنيبت بيفكّ لنفس الاسم", B.decodeConfig(inner).config.name, cfg.name);
}

console.log("\n== 4) قراءة تحديث تيليجرام ==");
{
  const u = { update_id: 7, message: { message_id: 3, chat: { id: 99 }, from: { first_name: "يوسف" }, text: "بكام؟" } };
  const m = B.telegramMessage(u);
  ok("رسالة عادية", m && m.chatId === 99 && m.text === "بكام؟", JSON.stringify(m));
  ok("تحديث مش رسالة", B.telegramMessage({ update_id: 8 }) === null);
  ok("رسالة من غير نص", B.telegramMessage({ update_id: 9, message: { chat: { id: 1 } } }) === null);
}

console.log("\n== 5) توليد كود البوت ==");
{
  const tg = B.generateTelegramBot({ name: "بوت تجريبي", entries: FAQ, greeting: "أهلاً", fallback: "مش عارف" });
  ok("كود تيليجرام مش فيه توكن مكتوب", tg.indexOf("TG_TOKEN") > -1 && !/bot\d+:/.test(tg));
  ok("كود تيليجرام فيه القواعد", tg.indexOf("اوردر") > -1 && tg.indexOf("توصيل") > -1);
  const dc = B.generateDiscordBot({ name: "بوت ديسكورد", entries: FAQ, fallback: "مش عارف" });
  ok("كود ديسكورد بياخد القناة", dc.indexOf("DC_CHANNEL") > -1);
}

/* ---------- 6) تجربة حقيقية: تشغيل كود البوت على سيرفر مزيّف ---------- */
function mockTelegram() {
  const sent = [];
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const url = req.url || "";
      const method = url.split("/").pop().split("?")[0];
      calls.push(method);
      const send = (obj) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (method === "getMe") return send({ ok: true, result: { id: 1, username: "demo_bot" } });
      if (method === "getUpdates") {
        if (calls.filter((c) => c === "getUpdates").length === 1) {
          return send({ ok: true, result: [{ update_id: 41, message: { message_id: 11, chat: { id: 555 }, from: { first_name: "يوسف" }, text: "بكام التوصيل" } }] });
        }
        return send({ ok: true, result: [] });
      }
      if (method === "sendMessage") { sent.push(JSON.parse(body || "{}")); return send({ ok: true, result: { message_id: 12 } }); }
      send({ ok: false, description: "unknown" });
    });
  });
  return { server, sent, calls };
}

function mockDiscord() {
  const sent = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const url = req.url || "";
      const send = (obj) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (url.startsWith("/users/@me")) return send({ username: "demo" });
      if (url.indexOf("/messages?") > -1) {
        if (!mockDiscord._served) { mockDiscord._served = true; return send([{ id: "1001", content: "ازاي اعمل اوردر", author: { bot: false } }]); }
        return send([]);
      }
      if (url.endsWith("/messages") && req.method === "POST") { sent.push(JSON.parse(body || "{}")); return send({ id: "1002" }); }
      send({});
    });
  });
  return { server, sent };
}

function runNode(file, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file], { env: { ...process.env, ...env }, cwd: tmpdir() });
    let out = "";
    child.stdout.on("data", (d) => { out += d.toString(); });
    child.stderr.on("data", (d) => { out += d.toString(); });
    const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} }, 15000);
    child.on("exit", (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

console.log("\n== 6) تجربة حقيقية: كود البوت شغّال على سيرفر مزيّف ==");
{
  const mock = mockTelegram();
  await new Promise((r) => mock.server.listen(0, "127.0.0.1", r));
  const port = mock.server.address().port;
  const code = B.generateTelegramBot({ name: "بوت تجريبي", entries: FAQ, greeting: "أهلاً بيك", fallback: "مش عندي إجابة" });
  const file = join(tmpdir(), "bot-test-telegram.mjs");
  writeFileSync(file, code, "utf8");
  const run = await runNode(file, {
    TG_API: "http://127.0.0.1:" + port,
    TG_TOKEN: "TEST:TOKEN",
    TG_TIMEOUT: "0",
    TG_MAX_POLLS: "2"
  });
  mock.server.close();
  ok("البوت اشتغل وخلص", run.code === 0, run.out.trim().split("\n").slice(-2).join(" | "));
  ok("البوت سأل تيليجرام عن نفسه (getMe)", mock.calls[0] === "getMe", mock.calls.join(","));
  eq("البوت بعت رسالة واحدة", mock.sent.length, 1);
  eq("الرسالة رايحة للشات الصح", mock.sent[0] && mock.sent[0].chat_id, 555);
  eq("الجواب صح", mock.sent[0] && mock.sent[0].text, "من ساعة لتلاتة حسب المنطقة.");
}

console.log("\n== 7) تجربة حقيقية: كود بوت ديسكورد ==");
{
  const mock = mockDiscord();
  await new Promise((r) => mock.server.listen(0, "127.0.0.1", r));
  const port = mock.server.address().port;
  const code = B.generateDiscordBot({ name: "بوت ديسكورد", entries: FAQ, fallback: "مش عندي إجابة" });
  const file = join(tmpdir(), "bot-test-discord.mjs");
  writeFileSync(file, code, "utf8");
  const run = await runNode(file, {
    DC_API: "http://127.0.0.1:" + port,
    DC_TOKEN: "TEST",
    DC_CHANNEL: "999",
    DC_EVERY: "60",
    DC_MAX_POLLS: "2"
  });
  mock.server.close();
  ok("بوت ديسكورد اشتغل وخلص", run.code === 0, run.out.trim().split("\n").slice(-2).join(" | "));
  eq("بعت رد واحد", mock.sent.length, 1);
  eq("الرد صح", mock.sent[0] && mock.sent[0].content, "من صفحة المنتجات، اختار وضيف للسلة.");
}

console.log("\n" + "=".repeat(48));
console.log("نجح: " + pass + " · فشل: " + fails.length);
if (fails.length) { fails.forEach((f) => console.log(" - " + f)); process.exit(1); }
console.log("كل الاختبارات عدّت.");
