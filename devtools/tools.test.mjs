/* اختبار أدوات المطوّر — تشغيل: node devtools/tools.test.mjs
   كل سطر هنا تجربة حقيقية: مدخل معروف ونتيجة متوقعة. مفيش «تم» من غير السطور دي. */
import "./tools.js";
const D = globalThis.DEVTOOLS;

let pass = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✅ " + name + (extra ? " — " + extra : "")); }
  else { fails.push(name + (extra ? " — " + extra : "")); console.log("  ❌ " + name + (extra ? " — " + extra : "")); }
}
function eq(name, got, want) { ok(name, got === want, "طلع " + JSON.stringify(got) + (got === want ? "" : " والمتوقع " + JSON.stringify(want))); }

console.log("\n== 1) JSON ==");
{
  const good = D.formatJson('{"b":1,"a":[1,2,{"c":true}]}', "pretty");
  ok("تنسيق JSON صالح", good.ok === true);
  eq("عدد الأسطر", good.out.split("\n").length, 10);
  const sorted = D.formatJson('{"b":1,"a":2}', "sort");
  eq("ترتيب المفاتيح", sorted.out.split("\n")[1].trim(), '"a": 2,');
  const min = D.formatJson('{ "a" : [1, 2] }', "min");
  eq("تصغير", min.out, '{"a":[1,2]}');
  const bad = D.formatJson('{\n  "a": 1,\n  "b": ,\n}', "pretty");
  ok("غلط متلقط", bad.ok === false, bad.error);
  ok("موقع الغلط (سطر)", bad.line >= 2, "سطر " + bad.line + " عمود " + bad.col);
  const empty = D.formatJson("   ", "pretty");
  ok("نص فاضي", empty.ok === false);
}

console.log("\n== 2) Regex ==");
{
  const r = D.testRegex("\\d{3}", "g", "abc 123 def 456");
  eq("عدد المطابقات", r.count, 2);
  eq("أول مطابقة", r.matches[0].value, "123");
  eq("موضع أول مطابقة", r.matches[0].index, 4);
  const g = D.testRegex("(\\w+)@(\\w+)\\.com", "", "mail: ali@site.com");
  eq("مجموعة 1", g.matches[0].groups[0], "ali");
  eq("مجموعة 2", g.matches[0].groups[1], "site");
  const broken = D.testRegex("([a-z", "", "x");
  ok("باترن غلط", broken.ok === false, broken.error);
  const t = D.testRegex("cat", "g", "cat and cat");
  eq("تظليل: عدد القطع", t.highlighted.length, 5);
  eq("تظليل: القطعة الوسطى", t.highlighted[1].t, "cat");
}

console.log("\n== 3) Hash ==");
{
  const a = await D.hashHex("sha256", "abc");
  eq("SHA-256(abc)", a.hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const b = await D.hashHex("sha1", "abc");
  eq("SHA-1(abc)", b.hex, "a9993e364706816aba3e25717850c26c9cd0d89d");
  const c = await D.hashHex("sha512", "abc");
  ok("SHA-512(abc) طول 128", c.hex.length === 128 && c.hex.startsWith("ddaf35a193617aba"), c.hex.slice(0, 16) + "…");
  const ar = await D.hashHex("sha256", "مرحبا");
  ok("عربي بيتّهاش", ar.ok && ar.hex.length === 64 && ar.bytes === 10, "بايتات " + ar.bytes);
}

console.log("\n== 4) Base64 / URL ==");
{
  eq("base64(hello)", D.b64Encode("hello").out, "aGVsbG8=");
  eq("فك base64", D.b64Decode("aGVsbG8=").out, "hello");
  const ar = D.b64Encode("مرحبا يا يوسف");
  eq("عربي: رايح جاي", D.b64Decode(ar.out).out, "مرحبا يا يوسف");
  ok("base64 غلط", D.b64Decode("@@@").ok === false || D.b64Decode("@@@").out === "");
  eq("URL encode", D.urlEncode("اسم ورقم&x=1").out, "%D8%A7%D8%B3%D9%85%20%D9%88%D8%B1%D9%82%D9%85%26x%3D1");
  eq("URL decode", D.urlDecode("%D9%85%D8%B1%D8%AD%D8%A8%D8%A7").out, "مرحبا");
}

console.log("\n== 5) JWT ==");
{
  const payload = { sub: "u1", name: "يوسف", exp: 2000000000, iat: 1900000000 };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const token = b64({ alg: "HS256", typ: "JWT" }) + "." + b64(payload) + ".sig";
  const d = D.decodeJwt(token, 1950000000);
  ok("JWT اتفك", d.ok === true);
  eq("الخوارزمية", d.alg, "HS256");
  eq("الاسم", d.payload.name, "يوسف");
  eq("الحالة (صالح)", d.state, "صالح");
  const old = D.decodeJwt(token, 2000000001);
  eq("الحالة (منتهي)", old.state, "منتهي");
  eq("باقي كام ثانية", d.expiresIn, 50000000);
  ok("توكن مش JWT", D.decodeJwt("abc").ok === false);
}

console.log("\n== 6) UUID / كلمة سر ==");
{
  const u1 = D.uuid4(), u2 = D.uuid4();
  ok("شكل UUID v4", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u1), u1);
  ok("مش متكرر", u1 !== u2);
  const p = D.password(20, { symbols: true });
  eq("طول الباسورد", p.out.length, 20);
  ok("فيه حروف وأرقام ورموز", /[a-z]/.test(p.out) && /[A-Z]/.test(p.out) && /[0-9]/.test(p.out) && /[!@#$%^&*\-_=+?]/.test(p.out), p.out);
  const p2 = D.password(12, { symbols: false });
  ok("من غير رموز", !/[!@#$%^&*\-_=+?]/.test(p2.out), p2.out);
}

console.log("\n== 7) الوقت ==");
{
  const t = D.fromUnix(1767225600);
  eq("Unix → ISO", t.iso, "2026-01-01T00:00:00.000Z");
  eq("Unix → القاهرة", t.cairo, "2026-01-01 02:00:00");
  const d = D.fromDate("2027-01-01 18:30");
  ok("تاريخ → Unix", d.ok && d.unix > 1767200000, String(d.unix));
  const ms = D.fromUnix(1767225600000);
  eq("مللي ثانية بتتفك", ms.unix, 1767225600);
  ok("نص مش رقم", D.fromUnix("صباح").ok === false);
}

console.log("\n== 8) SQL ==");
{
  const q = D.formatSql("select id,name from users where age > 18 and city='Cairo' order by name");
  const out = q.out;
  ok("SELECT في سطر لوحده", /^SELECT/.test(out), out.split("\n")[0]);
  ok("FROM في سطر جديد", /\n\s*FROM users/.test(out));
  ok("WHERE في سطر جديد", /\n\s*WHERE/.test(out));
  ok("AND في سطر جديد", /\n\s*AND/.test(out));
  ok("ORDER BY في سطر جديد", /\n\s*ORDER BY/.test(out));
  ok("النص المحاط بين علامات زي ما هو", out.includes("'Cairo'"));
  const joined = D.formatSql("select a.id from a left join b on a.id=b.id");
  ok("LEFT JOIN في سطر", /\n\s*LEFT JOIN/.test(joined.out), joined.out.replace(/\n/g, " ⏎ "));
}

console.log("\n== 9) Cron ==");
{
  const c1 = D.explainCron("0 9 * * *");
  ok("٠ ٩ يوميًا", c1.ok && c1.text.indexOf("09:00") > -1, c1.text);
  const c2 = D.explainCron("*/15 * * * *");
  ok("كل ربع ساعة", c2.ok && c2.minutes === 4, c2.text);
  const c3 = D.explainCron("30 8 * * 1");
  ok("الاتنين ٨:٣٠", c3.ok && c3.text.indexOf("الاتنين") > -1, c3.text);
  const c4 = D.explainCron("0 0 1 1 *");
  ok("أول يناير", c4.ok && c4.text.indexOf("يناير") > -1, c4.text);
  ok("حقول ناقصة", D.explainCron("0 9 *").ok === false);
}

console.log("\n" + "=".repeat(48));
console.log("نجح: " + pass + " · فشل: " + fails.length);
if (fails.length) {
  console.log("اللي فشل:");
  fails.forEach((f) => console.log(" - " + f));
  process.exit(1);
}
console.log("كل الاختبارات عدّت.");
