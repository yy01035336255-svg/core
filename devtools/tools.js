/* ============================================================
   أدوات المطوّر — المنطق الخالص (بدون أي DOM).
   ------------------------------------------------------------
   الملف ده بيشتغل في المتصفح وفي Node في نفس الوقت (للاختبار):
     المتصفح:  window.DEVTOOLS = { ... }
     Node:     require("./tools.js") / import في test
   كل دالة بترجّع { ok, ... } ومش بترمي استثناء للمستخدم.
   ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DEVTOOLS = factory();
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  var CRYPTO = (typeof crypto !== "undefined" && crypto) ? crypto : (typeof globalThis !== "undefined" ? globalThis.crypto : null);

  function str(v) { return String(v == null ? "" : v); }

  /* ---------------- JSON ---------------- */
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") {
      var out = {};
      Object.keys(v).sort().forEach(function (k) { out[k] = sortKeys(v[k]); });
      return out;
    }
    return v;
  }
  function countNodes(v) {
    if (Array.isArray(v)) return v.reduce(function (n, x) { return n + countNodes(x); }, 1);
    if (v && typeof v === "object") {
      return Object.keys(v).reduce(function (n, k) { return n + countNodes(v[k]); }, 1);
    }
    return 1;
  }
  function posToLineCol(text, pos) {
    var idx = Math.max(0, Math.min(Number(pos) || 0, text.length));
    var before = text.slice(0, idx);
    return { line: before.split("\n").length, col: idx - before.lastIndexOf("\n"), index: idx };
  }
  /* محلّل JSON صغير بدل JSON.parse — عشان الغلط يتقال بمكانه بالعربي */
  function parseJson(text) {
    var i = 0, n = text.length;
    function fail(msg) { var e = new Error(msg); e.pos = Math.min(i, n); throw e; }
    function skipWs() {
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13) i++; else break;
      }
    }
    function parseString() {
      i++;
      var out = "";
      while (true) {
        if (i >= n) fail("النص اللي بين علامات التنصيص مش مقفول");
        var ch = text[i];
        if (ch === '"') { i++; return out; }
        if (ch === "\\") {
          i++;
          if (i >= n) fail("شرطة الهروب في آخر النص من غير حرف بعدها");
          var esc = text[i];
          var map = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
          if (esc === "u") {
            var hex = text.slice(i + 1, i + 5);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("رقم يونيكود غلط بعد \\u");
            out += String.fromCharCode(parseInt(hex, 16));
            i += 5;
            continue;
          }
          if (!Object.prototype.hasOwnProperty.call(map, esc)) fail("حرف هروب مش معروف بعد الشرطة: " + esc);
          out += map[esc];
          i++;
          continue;
        }
        if (ch.charCodeAt(0) < 32) fail("فيه حرف تحكم جوه النص — لازم يتكتب \\u00XX");
        out += ch;
        i++;
      }
    }
    function parseNumber() {
      var start = i;
      if (text[i] === "-") i++;
      if (text[i] === "0") i++;
      else if (/[1-9]/.test(text[i] || "")) { while (/[0-9]/.test(text[i] || "")) i++; }
      else fail("رقم مش مظبوط");
      if (text[i] === ".") {
        i++;
        if (!/[0-9]/.test(text[i] || "")) fail("بعد العلامة العشرية مفيش أرقام");
        while (/[0-9]/.test(text[i] || "")) i++;
      }
      if (/[eE]/.test(text[i] || "")) {
        i++;
        if (/[+-]/.test(text[i] || "")) i++;
        if (!/[0-9]/.test(text[i] || "")) fail("الأس (e) مش مظبوط");
        while (/[0-9]/.test(text[i] || "")) i++;
      }
      return Number(text.slice(start, i));
    }
    function parseValue() {
      skipWs();
      if (i >= n) fail("النص خلص وفيه قيمة ناقصة");
      var c = text[i];
      if (c === "{") return parseObject();
      if (c === "[") return parseArray();
      if (c === '"') return parseString();
      if (c === "-" || (c >= "0" && c <= "9")) return parseNumber();
      if (text.startsWith("true", i)) { i += 4; return true; }
      if (text.startsWith("false", i)) { i += 5; return false; }
      if (text.startsWith("null", i)) { i += 4; return null; }
      fail("رمز مش متوقع: " + c);
    }
    function parseObject() {
      i++;
      var obj = {};
      skipWs();
      if (text[i] === "}") { i++; return obj; }
      while (true) {
        skipWs();
        if (text[i] !== '"') fail("مفتاح الكائن لازم يكون بين علامات تنصيص");
        var key = parseString();
        skipWs();
        if (text[i] !== ":") fail("ناقص نقطتين (:) بعد المفتاح");
        i++;
        obj[key] = parseValue();
        skipWs();
        if (text[i] === ",") {
          i++;
          skipWs();
          if (text[i] === "}") fail("فاصلة زيادة قبل قفل الكائن");
          continue;
        }
        if (text[i] === "}") { i++; return obj; }
        fail("ناقص فاصلة أو قفل } ");
      }
    }
    function parseArray() {
      i++;
      var arr = [];
      skipWs();
      if (text[i] === "]") { i++; return arr; }
      while (true) {
        arr.push(parseValue());
        skipWs();
        if (text[i] === ",") { i++; skipWs(); if (text[i] === "]") fail("فاصلة زيادة قبل قفل المصفوفة"); continue; }
        if (text[i] === "]") { i++; return arr; }
        fail("ناقص فاصلة أو قفل ]");
      }
    }
    var value = parseValue();
    skipWs();
    if (i < n) fail("فيه كلام زيادة بعد نهاية الـJSON");
    return value;
  }
  function formatJson(text, mode) {
    var raw = str(text);
    if (!raw.trim()) return { ok: false, error: "النص فاضي — الصق JSON الأول." };
    var parsed;
    try {
      parsed = parseJson(raw);
    } catch (e) {
      var pos = posToLineCol(raw, e && e.pos);
      return {
        ok: false,
        error: "JSON فيه غلط عند سطر " + pos.line + " وعمود " + pos.col + " — " + str(e && e.message),
        line: pos.line,
        col: pos.col
      };
    }
    var out;
    if (mode === "min") out = JSON.stringify(parsed);
    else if (mode === "sort") out = JSON.stringify(sortKeys(parsed), null, 2);
    else out = JSON.stringify(parsed, null, 2);
    return {
      ok: true,
      out: out,
      type: Array.isArray(parsed) ? "مصفوفة" : (parsed && typeof parsed === "object" ? "كائن" : typeof parsed),
      nodes: countNodes(parsed),
      bytes: new TextEncoder().encode(out).length
    };
  }

  /* ---------------- Regex ---------------- */
  function testRegex(pattern, flags, text) {
    if (!str(pattern)) return { ok: false, error: "اكتب الباترن الأول." };
    var f = str(flags).replace(/[^gimsuy]/g, "");
    if (f.indexOf("g") === -1) f += "g";
    var re;
    try {
      re = new RegExp(str(pattern), f);
    } catch (e) {
      return { ok: false, error: "الباترن غلط — " + str(e && e.message) };
    }
    var body = str(text);
    var matches = [];
    var m, guard = 0;
    while ((m = re.exec(body)) !== null) {
      matches.push({ index: m.index, value: m[0], groups: m.slice(1) });
      if (m[0] === "") re.lastIndex += 1;
      if (++guard > 2000) break;
    }
    return {
      ok: true,
      count: matches.length,
      matches: matches.slice(0, 200),
      truncated: matches.length > 200,
      highlighted: highlight(body, matches)
    };
  }
  function highlight(text, matches) {
    var out = [];
    var at = 0;
    matches.forEach(function (m) {
      if (m.index < at) return;
      out.push({ t: text.slice(at, m.index), hit: false });
      out.push({ t: m.value, hit: true });
      at = m.index + m.value.length;
    });
    out.push({ t: text.slice(at), hit: false });
    return out;
  }

  /* ---------------- Hash ---------------- */
  var HASH_NAMES = { sha256: "SHA-256", sha1: "SHA-1", sha512: "SHA-512", sha384: "SHA-384" };
  function bytesToHex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
    return s;
  }
  async function hashHex(algo, text) {
    var key = str(algo || "sha256").toLowerCase().replace(/-/g, "");
    var name = HASH_NAMES[key] || "SHA-256";
    if (!CRYPTO || !CRYPTO.subtle) return { ok: false, error: "المتصفح مش بيدعم التشفير (لازم https)." };
    var data = new TextEncoder().encode(str(text));
    var buf = await CRYPTO.subtle.digest(name, data);
    return { ok: true, algo: name, hex: bytesToHex(new Uint8Array(buf)), bytes: data.length };
  }

  /* ---------------- Base64 / URL ---------------- */
  function bytesToB64(bytes) {
    if (typeof btoa === "function") {
      var s = "";
      for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return btoa(s);
    }
    return Buffer.from(bytes).toString("base64");
  }
  function b64ToBytes(text) {
    if (typeof atob === "function") {
      var bin = atob(text);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(text, "base64"));
  }
  function b64Encode(text) {
    try {
      return { ok: true, out: bytesToB64(new TextEncoder().encode(str(text))) };
    } catch (e) {
      return { ok: false, error: str(e && e.message) };
    }
  }
  function b64Decode(text) {
    var clean = str(text).trim().replace(/\s+/g, "");
    if (!clean) return { ok: false, error: "الصق نص Base64 الأول." };
    try {
      var bytes = b64ToBytes(clean);
      return { ok: true, out: new TextDecoder().decode(bytes), bytes: bytes.length };
    } catch (e) {
      return { ok: false, error: "مش Base64 صالح — راجع النص." };
    }
  }
  function urlEncode(text) {
    return { ok: true, out: encodeURIComponent(str(text)) };
  }
  function urlDecode(text) {
    try {
      return { ok: true, out: decodeURIComponent(str(text).replace(/\+/g, " ")) };
    } catch (e) {
      return { ok: false, error: "فيه % غلط في النص — مش قادر أفكّه." };
    }
  }

  /* ---------------- JWT ---------------- */
  function b64urlToText(part) {
    var s = str(part).replace(/-/g, "+").replace(/_/g, "/");
    var pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    return new TextDecoder().decode(b64ToBytes(s + pad));
  }
  function decodeJwt(token, nowSeconds) {
    var t = str(token).trim().replace(/^Bearer\s+/i, "");
    if (!t) return { ok: false, error: "الصق التوكن الأول." };
    var parts = t.split(".");
    if (parts.length < 2) return { ok: false, error: "التوكن مش JWT — لازم يكون ٣ أجزاء بينهم نقط." };
    var header, payload;
    try {
      header = JSON.parse(b64urlToText(parts[0]));
    } catch (e) {
      return { ok: false, error: "الجزء الأول (header) مش JSON صالح." };
    }
    try {
      payload = JSON.parse(b64urlToText(parts[1]));
    } catch (e) {
      return { ok: false, error: "الجزء الثاني (payload) مش JSON صالح." };
    }
    var now = Number(nowSeconds || Math.floor(Date.now() / 1000));
    var exp = Number(payload.exp || 0);
    var iat = Number(payload.iat || 0);
    var state = "من غير صلاحية (exp)";
    if (exp) state = exp > now ? "صالح" : "منتهي";
    return {
      ok: true,
      header: header,
      payload: payload,
      alg: str(header.alg || "—"),
      signed: parts.length === 3,
      exp: exp || 0,
      iat: iat || 0,
      expiresIn: exp ? exp - now : 0,
      state: state
    };
  }

  /* ---------------- UUID / كلمة سر ---------------- */
  function randomBytes(n) {
    var out = new Uint8Array(n);
    if (!CRYPTO || !CRYPTO.getRandomValues) throw new Error("مفيش مولّد عشوائي آمن");
    CRYPTO.getRandomValues(out);
    return out;
  }
  function uuid4() {
    var b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = bytesToHex(b);
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  var PW_SETS = {
    lower: "abcdefghijkmnopqrstuvwxyz",
    upper: "ABCDEFGHJKLMNPQRSTUVWXYZ",
    digits: "23456789",
    symbols: "!@#$%^&*-_=+?"
  };
  function password(len, opts) {
    var n = Math.max(8, Math.min(128, Number(len) || 16));
    var o = opts || {};
    var pool = PW_SETS.lower + PW_SETS.upper + PW_SETS.digits + (o.symbols === false ? "" : PW_SETS.symbols);
    var bytes = randomBytes(n * 2);
    var out = "";
    for (var i = 0; i < n; i++) out += pool[bytes[i] % pool.length];
    return { ok: true, out: out, length: n, pool: pool.length };
  }

  /* ---------------- الوقت ---------------- */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function cairoParts(ms) {
    var d = new Date(ms);
    var f = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    });
    var p = {};
    f.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day + " " + pad2(p.hour === "24" ? "00" : p.hour) + ":" + p.minute + ":" + p.second;
  }
  function fromUnix(value) {
    var raw = str(value).trim();
    if (!raw) return { ok: false, error: "اكتب رقم أو تاريخ الأول." };
    var n = Number(raw);
    if (!isFinite(n)) return { ok: false, error: "ده مش رقم." };
    var secs = n;
    if (Math.abs(n) > 1e11) secs = Math.floor(n / 1000); /* مللي ثانية */
    var ms = secs * 1000;
    var d = new Date(ms);
    if (isNaN(d.getTime())) return { ok: false, error: "الرقم مش تاريخ صالح." };
    return {
      ok: true,
      unix: secs,
      ms: ms,
      iso: d.toISOString(),
      cairo: cairoParts(ms),
      utc: d.toISOString().slice(0, 19).replace("T", " ") + " UTC",
      dayName: new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", weekday: "long" }).format(d)
    };
  }
  function fromDate(text) {
    var raw = str(text).trim();
    if (!raw) return { ok: false, error: "اكتب تاريخ الأول زي 2027-01-01 18:30." };
    var iso = raw.replace(" ", "T");
    var d = new Date(iso);
    if (isNaN(d.getTime())) return { ok: false, error: "مش قادر أقرا التاريخ ده. جرّب 2027-01-01 18:30." };
    return fromUnix(Math.floor(d.getTime() / 1000));
  }

  /* ---------------- SQL ---------------- */
  var SQL_MULTI = ["LEFT OUTER JOIN", "RIGHT OUTER JOIN", "FULL OUTER JOIN", "LEFT JOIN", "RIGHT JOIN", "INNER JOIN", "CROSS JOIN", "GROUP BY", "ORDER BY", "UNION ALL", "INSERT INTO", "DELETE FROM", "CREATE TABLE", "ALTER TABLE", "DROP TABLE", "CREATE INDEX"];
  var SQL_SINGLE = ["SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "OFFSET", "VALUES", "UPDATE", "SET", "JOIN", "ON", "UNION", "AND", "OR", "AS", "IN", "IS NULL", "IS NOT NULL", "LIKE", "CASE", "WHEN", "THEN", "ELSE", "END", "DISTINCT", "COUNT", "SUM", "AVG", "MIN", "MAX"];
  function formatSql(sql) {
    var raw = str(sql).trim();
    if (!raw) return { ok: false, error: "اكتب استعلام SQL الأول." };
    var strings = [];
    var text = raw.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`/g, function (m) {
      strings.push(m);
      return "\u0001" + (strings.length - 1) + "\u0001";
    });
    text = text.replace(/\s+/g, " ");
    var kws = SQL_MULTI.concat(SQL_SINGLE).sort(function (a, b) { return b.length - a.length; });
    var hits = [];
    kws.forEach(function (kw) {
      var re = new RegExp("\\b" + kw.replace(/ /g, "\\s+") + "\\b", "gi");
      text = text.replace(re, function () {
        hits.push(kw);
        return "\u0002" + (hits.length - 1) + "\u0002";
      });
    });
    text = text.replace(/\u0002(\d+)\u0002/g, function (_, i) { return "\n" + hits[Number(i)]; });
    text = text.replace(/\s*,\s*/g, ",\n  ");
    var lines = text.split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return l.length; });
    var all = SQL_MULTI.concat(SQL_SINGLE);
    var out = lines.map(function (line, i) {
      var upper = line.toUpperCase();
      var isStart = all.some(function (kw) { return upper === kw || upper.indexOf(kw + " ") === 0 || upper.indexOf(kw + "(") === 0; });
      return (isStart && i > 0 ? "  " : "") + line;
    }).join("\n");
    out = out.replace(/\u0001(\d+)\u0001/g, function (_, i) { return strings[Number(i)]; });
    return { ok: true, out: out, lines: out.split("\n").length };
  }

  /* ---------------- Cron ---------------- */
  var DOW = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
  var MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  function fieldRange(field, min, max) {
    if (field === "*") return { all: true, list: [] };
    var list = [];
    str(field).split(",").forEach(function (part) {
      var step = 1;
      var body = part;
      var slash = part.split("/");
      if (slash.length === 2) { body = slash[0]; step = Number(slash[1]) || 1; }
      if (body === "*") {
        for (var v = min; v <= max; v += step) list.push(v);
        return;
      }
      var dash = body.split("-");
      if (dash.length === 2) {
        for (var x = Number(dash[0]); x <= Number(dash[1]); x += step) list.push(x);
        return;
      }
      var single = Number(body);
      if (isFinite(single)) {
        if (step > 1) for (var y = single; y <= max; y += step) list.push(y);
        else list.push(single);
      }
    });
    list = list.filter(function (v) { return isFinite(v) && v >= min && v <= max; });
    return { all: false, list: Array.from(new Set(list)).sort(function (a, b) { return a - b; }) };
  }
  function explainCron(expr) {
    var parts = str(expr).trim().split(/\s+/);
    if (parts.length !== 5) return { ok: false, error: "Cron لازم يكون ٥ حقول: دقيقة ساعة يوم-الشهر شهر يوم-الأسبوع. عندك " + parts.length + "." };
    var min = fieldRange(parts[0], 0, 59);
    var hour = fieldRange(parts[1], 0, 23);
    var dom = fieldRange(parts[2], 1, 31);
    var mon = fieldRange(parts[3], 1, 12);
    var dow = fieldRange(parts[4], 0, 6);
    if (!min.list.length && !min.all) return { ok: false, error: "حقل الدقيقة مش مفهوم." };
    if (!hour.list.length && !hour.all) return { ok: false, error: "حقل الساعة مش مفهوم." };
    var bits = [];
    if (min.all && hour.all && dom.all && mon.all && dow.all) bits.push("كل دقيقة");
    else {
      var when = "";
      if (hour.all && min.all) when = "كل دقيقة";
      else if (hour.all) when = "كل ساعة عند الدقيقة " + min.list.join(" و");
      else if (min.list.length === 1 && hour.list.length === 1) when = "مرة واحدة في اليوم الساعة " + pad2(hour.list[0]) + ":" + pad2(min.list[0]);
      else if (min.list.length === 1) when = "كل يوم الساعة " + hour.list.map(function (h) { return pad2(h) + ":" + pad2(min.list[0]); }).join(" و");
      else if (hour.list.length === 1) when = "كل ساعة " + pad2(hour.list[0]) + " عند الدقايق " + min.list.join(", ");
      else when = "الدقايق " + min.list.join(", ") + " من الساعات " + hour.list.join(", ");
      bits.push(when);
      if (!dom.all) bits.push("يوم " + dom.list.join(" و") + " من الشهر");
      if (!mon.all) bits.push("شهر " + mon.list.map(function (m) { return MONTHS[m - 1] || m; }).join(" و"));
      if (!dow.all) bits.push("يوم " + dow.list.map(function (d) { return DOW[d] || d; }).join(" و"));
      if (dom.all && dow.all && !mon.all) bits.push("كل يوم في الشهر ده");
      if (dom.all && dow.all && mon.all && (hour.all || min.all || hour.list.length > 1)) bits.push("كل يوم");
    }
    var tz = "بتوقيت السيرفر (UTC)";
    return { ok: true, text: bits.join(" · ") + " — " + tz, fields: parts, minutes: min.list.length, hours: hour.list.length };
  }

  return {
    formatJson: formatJson,
    testRegex: testRegex,
    hashHex: hashHex,
    b64Encode: b64Encode,
    b64Decode: b64Decode,
    urlEncode: urlEncode,
    urlDecode: urlDecode,
    decodeJwt: decodeJwt,
    uuid4: uuid4,
    password: password,
    fromUnix: fromUnix,
    fromDate: fromDate,
    formatSql: formatSql,
    explainCron: explainCron
  };
});
