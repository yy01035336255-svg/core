/* ============================================================
   الطرفية — مستر يوسف
   ------------------------------------------------------------
   ملف واحد فيه حاجتين:
     ١) محرك أوامر محلي بيشتغل جوه المتصفح على نظام ملفات وهمي
        (ls/cat/echo/pwd/mkdir/rm + حسابات + أدوات نصية + أنابيب).
     ٢) جسر تنفيذ حقيقي على GitHub Actions للأوامر اللي محتاجة سيرفر،
        من غير أي مفتاح: الصفحة بتفتح رابط جاهز، انت بتدوس
        «Commit changes»، والـworkflow بينفّذ الأمر ويرجّع النتيجة،
        والصفحة بتقراها من الفرع.
   الأمان: قائمة أوامر مسموحة، مهلة لكل أمر، سقف للمخرجات،
   ومفيش أي مفتاح أو سر في الصفحة.
   ============================================================ */
(function () {
  "use strict";

  var REPO = { owner: "yy01035336255-svg", repo: "core" };
  var LS = "my_terminal_v1";
  var LIMITS = { outChars: 20000, outLines: 400, serverChars: 8000, pollMs: 3000, pollMax: 150000 };
  /* نفس القائمة اللي في .github/workflows/terminal-run.yml — الاتنين لازم يتطابقوا */
  var SERVER_ALLOW = ["pwd", "ls", "cat", "head", "tail", "wc", "grep", "find", "du", "df",
    "date", "whoami", "uname", "node", "python3", "git", "echo", "file", "stat",
    "sha256sum", "sort", "uniq", "cut", "tr", "jq"];
  var SERVER_BLOCKED = ["rm", "mv", "cp", "curl", "wget", "ssh", "npm", "pip", "chmod", "chown", "sudo", "dd", "mkfs"];

  /* ---------- الحالة ---------- */
  var state = {
    fs: null, cwd: "/home", hist: [], histAt: -1,
    bridge: null, lastOut: "", busy: false
  };

  function now() { return Date.now(); }

  function newFS() {
    return {
      "/": { t: "d", c: {} },
      "/home": { t: "d", c: {} },
      "/home/readme.txt": { t: "f", c: "أهلاً مستر يوسف.\nدي طرفية وهمية — الأوامر المحلية بتشتغل هنا جوه المتصفح.\nاكتب help وشوف كل الأوامر.\n" },
      "/home/notes": { t: "d", c: {} },
      "/home/notes/todo.txt": { t: "f", c: "1. جرّب ls و cat\n2. جرّب srv ls -la (تنفيذ حقيقي)\n3. اقرا DECISIONS.md\n" }
    };
  }

  /* ---------- تخزين ---------- */
  function save() {
    try {
      localStorage.setItem(LS, JSON.stringify({ fs: state.fs, cwd: state.cwd, hist: state.hist.slice(-60) }));
    } catch (e) { /* التخزين مقفول — الشغل بيكمل عادي */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(LS);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d && d.fs && d.fs["/"]) { state.fs = d.fs; state.cwd = d.cwd || "/home"; state.hist = d.hist || []; }
    } catch (e) { /* تجاهل */ }
  }
  load();
  if (!state.fs) state.fs = newFS();

  /* ---------- مساعدات المسارات ---------- */
  function parts(p) { return String(p).split("/").filter(Boolean); }
  function abs(p) {
    if (!p) return state.cwd;
    if (p === "~") return "/home";
    if (p.charAt(0) === "~") p = "/home" + p.slice(1);
    var base = p.charAt(0) === "/" ? [] : parts(state.cwd);
    var segs = p.charAt(0) === "/" ? [] : base;
    parts(p).forEach(function (s) {
      if (s === ".") return;
      if (s === "..") { segs.pop(); return; }
      segs.push(s);
    });
    return "/" + segs.join("/");
  }
  function node(p) { return state.fs[abs(p)] || null; }
  function isDir(p) { var n = node(p); return !!n && n.t === "d"; }
  function baseName(p) { var s = parts(p); return s.length ? s[s.length - 1] : "/"; }
  function rel(p) {
    if (p.indexOf(state.cwd + "/") === 0) return p.slice(state.cwd.length + 1);
    if (p === state.cwd) return ".";
    return p;
  }
  function children(dirPath) {
    var d = abs(dirPath);
    return Object.keys(state.fs).filter(function (k) {
      if (k === "/") return false;
      var parent = k.slice(0, k.lastIndexOf("/")) || "/";
      return parent === d;
    }).sort();
  }

  /* ---------- تقطيع الأمر ---------- */
  function tokenize(line) {
    var out = [], cur = "", q = null, i = 0;
    while (i < line.length) {
      var ch = line.charAt(i);
      if (q) {
        if (ch === q) { q = null; } else { cur += ch; }
        i += 1; continue;
      }
      if (ch === '"' || ch === "'") { q = ch; i += 1; continue; }
      if (ch === "|" ) { out.push(cur.trim()); cur = ""; out.push("|"); i += 1; continue; }
      if (ch === ">" ) {
        out.push(cur.trim()); cur = "";
        if (line.charAt(i + 1) === ">") { out.push(">>"); i += 2; } else { out.push(">"); i += 1; }
        continue;
      }
      if (ch === " " || ch === "\t") { out.push(cur.trim()); cur = ""; i += 1; continue; }
      cur += ch; i += 1;
    }
    out.push(cur.trim());
    return out.filter(function (x) { return x !== ""; });
  }

  /* ---------- حاسبة آمنة (بدون eval) ---------- */
  function calc(expr) {
    var s = String(expr).replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
    if (!s) throw new Error("مفيش حاجة أحسبها");
    if (!/^[0-9+\-*/().%^]+$/.test(s)) throw new Error("الحساب بيقبل أرقام و + - * / ( ) % ^ بس");
    var i = 0;
    function peek() { return s.charAt(i); }
    function expr2() {
      var v = term();
      while (peek() === "+" || peek() === "-") { var op = s.charAt(i++); var r = term(); v = op === "+" ? v + r : v - r; }
      return v;
    }
    function term() {
      var v = pow();
      while (peek() === "*" || peek() === "/" || peek() === "%") {
        var op = s.charAt(i++); var r = pow();
        if ((op === "/" || op === "%") && r === 0) throw new Error("قسمة على صفر");
        v = op === "*" ? v * r : op === "/" ? v / r : v % r;
      }
      return v;
    }
    function pow() {
      var v = unary();
      if (peek() === "^") { i += 1; return Math.pow(v, pow()); }
      return v;
    }
    function unary() {
      if (peek() === "-") { i += 1; return -unary(); }
      if (peek() === "+") { i += 1; return unary(); }
      return atom();
    }
    function atom() {
      if (peek() === "(") { i += 1; var v = expr2(); if (peek() !== ")") throw new Error("قوس ناقص"); i += 1; return v; }
      var start = i;
      while (/[0-9.]/.test(peek())) i += 1;
      if (start === i) throw new Error("صيغة الحساب غلط");
      return parseFloat(s.slice(start, i));
    }
    var val = expr2();
    if (i < s.length) throw new Error("صيغة الحساب غلط عند: " + s.slice(i));
    if (!isFinite(val)) throw new Error("النتيجة مش رقم");
    return Math.round(val * 1e10) / 1e10;
  }

  /* ---------- الأوامر المحلية ---------- */
  function fmtSize(n) { return n < 1024 ? n + "B" : n < 1048576 ? (n / 1024).toFixed(1) + "K" : (n / 1048576).toFixed(1) + "M"; }

  var CMD = {};

  CMD.help = function () {
    return { out: [
      "الأوامر المحلية (بتشتغل في المتصفح على نظام ملفات وهمي):",
      "  pwd  cd  ls [-l] [-a]  tree  cat  head  tail  echo  touch  mkdir [-p]  rm [-r]  cp  mv",
      "  wc [-l -w -c]  grep  sort  uniq  cut  tr  rev  base64 [-d]  json",
      "  calc «حساب»  أو  = 2+3*4     date  whoami  uname  version  uuid  history  clear",
      "  أنابيب:  cat readme.txt | grep طرفية | wc -l      تحويل:  echo hi > f.txt",
      "",
      "أوامر السيرفر (تنفيذ حقيقي على GitHub Actions — من غير مفتاح):",
      "  srv «أمر»   مثال:  srv ls -la      srv git log --oneline -5      srv node -v",
      "  المسموح: " + SERVER_ALLOW.join(" "),
      "",
      "مفاتيح: ↑ ↓ السجل · Tab إكمال · Ctrl+L مسح · Ctrl+C إلغاء · Ctrl+Shift+C نسخ"
    ] };
  };

  CMD.pwd = function () { return { out: [state.cwd] }; };

  CMD.cd = function (a) {
    var target = a[0] || "/home";
    if (!isDir(target)) return { err: ["cd: مفيش مجلد بالاسم ده: " + target] };
    state.cwd = abs(target);
    save();
    return { out: [] };
  };

  CMD.ls = function (a, sin) {
    var long = a.indexOf("-l") >= 0 || a.indexOf("-la") >= 0 || a.indexOf("-al") >= 0;
    var all = a.indexOf("-a") >= 0 || a.indexOf("-la") >= 0 || a.indexOf("-al") >= 0;
    var path = a.filter(function (x) { return x.charAt(0) !== "-"; })[0] || ".";
    var n = node(path);
    if (!n) return { err: ["ls: مفيش حاجة بالاسم ده: " + path] };
    var list = n.t === "d" ? children(path) : [abs(path)];
    if (all && n.t === "d") list = ["/."].concat(list);
    if (!list.length) return { out: [] };
    if (!long) return { out: [list.map(function (p) { return baseName(p) + (isDir(p) ? "/" : ""); }).join("   ")] };
    return { out: list.map(function (p) {
      var f = state.fs[p];
      var size = f.t === "d" ? 4096 : (f.c || "").length;
      return (f.t === "d" ? "drwxr-xr-x" : "-rw-r--r--") + "  " + String(size).padStart(6, " ") + "  " + baseName(p);
    }) };
  };

  CMD.tree = function (a) {
    var root = abs(a[0] || ".");
    if (!isDir(root)) return { err: ["tree: مش مجلد: " + (a[0] || ".")] };
    var lines = [rel(root)];
    (function walk(p, pad) {
      var kids = children(p);
      kids.forEach(function (k, idx) {
        var last = idx === kids.length - 1;
        lines.push(pad + (last ? "└── " : "├── ") + baseName(k) + (isDir(k) ? "/" : ""));
        if (isDir(k)) walk(k, pad + (last ? "    " : "│   "));
      });
    })(root, "");
    return { out: lines };
  };

  CMD.cat = function (a) {
    if (!a.length) return { err: ["cat: اكتب اسم ملف"] };
    var out = [];
    for (var i = 0; i < a.length; i++) {
      var n = node(a[i]);
      if (!n) return { err: ["cat: مفيش ملف بالاسم ده: " + a[i]] };
      if (n.t === "d") return { err: ["cat: ده مجلد مش ملف: " + a[i]] };
      out.push(n.c.replace(/\n$/, ""));
    }
    return { out: out };
  };

  CMD.echo = function (a) { return { out: [a.join(" ")] }; };

  CMD.touch = function (a) {
    if (!a.length) return { err: ["touch: اكتب اسم ملف"] };
    a.forEach(function (f) {
      var p = abs(f);
      if (!state.fs[p]) state.fs[p] = { t: "f", c: "" };
    });
    save();
    return { out: [] };
  };

  CMD.mkdir = function (a) {
    var p = a.filter(function (x) { return x !== "-p"; })[0];
    if (!p) return { err: ["mkdir: اكتب اسم المجلد"] };
    var full = abs(p);
    if (state.fs[full]) return { err: ["mkdir: موجود بالفعل: " + p] };
    var parent = full.slice(0, full.lastIndexOf("/")) || "/";
    if (!isDir(parent)) return { err: ["mkdir: الأب مش موجود: " + parent] };
    state.fs[full] = { t: "d", c: {} };
    save();
    return { out: [] };
  };

  CMD.rm = function (a) {
    var rec = a.indexOf("-r") >= 0 || a.indexOf("-rf") >= 0 || a.indexOf("-fr") >= 0;
    var names = a.filter(function (x) { return x.charAt(0) !== "-"; });
    if (!names.length) return { err: ["rm: اكتب اسم الملف"] };
    var msgs = [];
    names.forEach(function (f) {
      var p = abs(f);
      var n = state.fs[p];
      if (!n) { msgs.push("rm: مفيش حاجة بالاسم ده: " + f); return; }
      if (n.t === "d" && !rec) { msgs.push("rm: ده مجلد — استخدم rm -r"); return; }
      Object.keys(state.fs).forEach(function (k) {
        if (k === p || k.indexOf(p + "/") === 0) delete state.fs[k];
      });
    });
    save();
    return msgs.length ? { err: msgs } : { out: [] };
  };

  CMD.cp = function (a) {
    if (a.length < 2) return { err: ["cp: محتاج مصدر وهدف"] };
    var src = node(a[0]);
    if (!src || src.t !== "f") return { err: ["cp: مش ملف: " + a[0]] };
    var dest = abs(a[1]);
    if (isDir(dest)) dest = dest + "/" + baseName(a[0]);
    state.fs[dest] = { t: "f", c: src.c };
    save();
    return { out: [] };
  };

  CMD.mv = function (a) {
    if (a.length < 2) return { err: ["mv: محتاج مصدر وهدف"] };
    var src = abs(a[0]), n = state.fs[src];
    if (!n) return { err: ["mv: مفيش حاجة بالاسم ده: " + a[0]] };
    var dest = abs(a[1]);
    if (isDir(dest)) dest = dest + "/" + baseName(a[0]);
    state.fs[dest] = n;
    Object.keys(state.fs).forEach(function (k) {
      if (k === src || k.indexOf(src + "/") === 0) delete state.fs[k];
    });
    save();
    return { out: [] };
  };

  CMD.wc = function (a, sin) {
    var text = sin != null ? sin : (node(a[0]) ? node(a[0]).c : null);
    if (text == null) return { err: ["wc: اكتب اسم ملف أو وصّل نص بأنبوب"] };
    var lines = text.split("\n").filter(function (x, i, arr) { return !(i === arr.length - 1 && x === ""); });
    var words = text.trim() ? text.trim().split(/\s+/).length : 0;
    if (a.indexOf("-l") >= 0) return { out: [String(lines.length)] };
    if (a.indexOf("-w") >= 0) return { out: [String(words)] };
    if (a.indexOf("-c") >= 0) return { out: [String(text.length)] };
    return { out: [lines.length + " سطر · " + words + " كلمة · " + text.length + " حرف"] };
  };

  CMD.head = function (a, sin) {
    var n = 10, file = null;
    a.forEach(function (x, i) { if (x === "-n") n = parseInt(a[i + 1], 10) || 10; else if (x.charAt(0) !== "-") file = x; });
    var text = sin != null ? sin : (file && node(file) ? node(file).c : null);
    if (text == null) return { err: ["head: محتاج ملف أو أنبوب"] };
    return { out: [text.split("\n").slice(0, n).join("\n")] };
  };

  CMD.tail = function (a, sin) {
    var n = 10, file = null;
    a.forEach(function (x, i) { if (x === "-n") n = parseInt(a[i + 1], 10) || 10; else if (x.charAt(0) !== "-") file = x; });
    var text = sin != null ? sin : (file && node(file) ? node(file).c : null);
    if (text == null) return { err: ["tail: محتاج ملف أو أنبوب"] };
    var arr = text.replace(/\n$/, "").split("\n");
    return { out: [arr.slice(Math.max(0, arr.length - n)).join("\n")] };
  };

  CMD.grep = function (a, sin) {
    var pat = null, file = null, inv = false, ic = false;
    a.forEach(function (x) {
      if (x === "-i") ic = true;
      else if (x === "-v") inv = true;
      else if (pat === null) pat = x;
      else file = x;
    });
    if (pat === null) return { err: ["grep: اكتب الكلمة اللي بتدوّر عليها"] };
    var text = sin != null ? sin : (file && node(file) ? node(file).c : null);
    if (text == null) return { err: ["grep: محتاج ملف أو أنبوب"] };
    var re;
    try { re = new RegExp(pat, ic ? "i" : ""); } catch (e) { return { err: ["grep: الصيغة غلط"] }; }
    var hits = text.split("\n").filter(function (l) { return inv ? !re.test(l) : re.test(l); });
    return { out: hits.length ? hits : [], note: hits.length ? null : "مفيش نتائج" };
  };

  CMD.sort = function (a, sin) {
    var text = sin != null ? sin : (node(a[0]) ? node(a[0]).c : null);
    if (text == null) return { err: ["sort: محتاج ملف أو أنبوب"] };
    var lines = text.replace(/\n$/, "").split("\n");
    if (a.indexOf("-r") >= 0) lines.sort().reverse(); else lines.sort();
    return { out: [lines.join("\n")] };
  };

  CMD.uniq = function (a, sin) {
    var text = sin != null ? sin : (node(a[0]) ? node(a[0]).c : null);
    if (text == null) return { err: ["uniq: محتاج ملف أو أنبوب"] };
    var seen = {};
    var lines = text.replace(/\n$/, "").split("\n").filter(function (l) { if (seen[l]) return false; seen[l] = 1; return true; });
    return { out: [lines.join("\n")] };
  };

  CMD.cut = function (a, sin) {
    var d = " ", f = 1;
    a.forEach(function (x, i) {
      if (x === "-d") d = a[i + 1];
      if (x === "-f") f = parseInt(a[i + 1], 10) || 1;
    });
    var text = sin != null ? sin : null;
    if (text == null) return { err: ["cut: استخدمه مع أنبوب، مثال: cat f | cut -d , -f 2"] };
    return { out: text.replace(/\n$/, "").split("\n").map(function (l) {
      var cols = l.split(d);
      return cols[f - 1] == null ? "" : cols[f - 1];
    }) };
  };

  CMD.tr = function (a, sin) {
    if (sin == null) return { err: ["tr: استخدمه مع أنبوب"] };
    if (a[0] === "upper" || a[0] === "A-Z") return { out: [sin.toUpperCase()] };
    if (a[0] === "lower" || a[0] === "a-z") return { out: [sin.toLowerCase()] };
    return { err: ["tr: استخدم tr upper أو tr lower"] };
  };

  CMD.rev = function (a, sin) {
    var text = sin != null ? sin : (node(a[0]) ? node(a[0]).c : null);
    if (text == null) return { err: ["rev: محتاج ملف أو أنبوب"] };
    return { out: text.replace(/\n$/, "").split("\n").map(function (l) { return l.split("").reverse().join(""); }) };
  };

  CMD.base64 = function (a, sin) {
    var text = sin != null ? sin : (node(a.filter(function (x) { return x.charAt(0) !== "-"; })[0]) || { c: null }).c;
    if (text == null) return { err: ["base64: محتاج نص أو ملف"] };
    if (a.indexOf("-d") >= 0) {
      try { return { out: [decodeURIComponent(escape(atob(text.trim())))] }; } catch (e) { return { err: ["base64: النص مش base64 صحيح"] }; }
    }
    return { out: [btoa(unescape(encodeURIComponent(text)))] };
  };

  CMD.json = function (a, sin) {
    var text = sin != null ? sin : (node(a[0]) ? node(a[0]).c : null);
    if (text == null) return { err: ["json: محتاج ملف أو أنبوب"] };
    try { return { out: [JSON.stringify(JSON.parse(text), null, 2)] }; } catch (e) { return { err: ["json: صيغة JSON غلط — " + e.message] }; }
  };

  CMD.calc = function (a) { try { return { out: [String(calc(a.join(" ")))] }; } catch (e) { return { err: [e.message] }; } };
  CMD["="] = CMD.calc;

  CMD.date = function () {
    var d = new Date();
    return { out: [d.toISOString().slice(0, 10) + " " + d.toTimeString().slice(0, 8)] };
  };
  CMD.whoami = function () { return { out: ["مستر يوسف"] }; };
  CMD.uname = function () { return { out: ["browser / " + (navigator.platform || "web") + " / طرفية وهمية"] }; };
  CMD.version = function () {
    var v = document.getElementById("ver");
    return { out: ["الطرفية 1.0 — إصدار المنصة " + (v ? v.textContent : "—")] };
  };
  CMD.uuid = function () {
    var u = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() :
      "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    return { out: [u] };
  };

  /* ---------- تنفيذ سطر ---------- */
  function execLine(line) {
    var toks = tokenize(line);
    if (!toks.length) return { out: [] };
    /* تحويل > أو >> */
    var redirect = null, redirIdx = -1;
    toks.forEach(function (t, i) { if (t === ">" || t === ">>") { redirect = t; redirIdx = i; } });
    var target = null;
    if (redirect) {
      target = toks[redirIdx + 1];
      toks = toks.slice(0, redirIdx);
    }
    /* أنابيب */
    var stages = [[]];
    toks.forEach(function (t) { if (t === "|") stages.push([]); else stages[stages.length - 1].push(t); });
    var stdin = null, result = { out: [] };
    for (var s = 0; s < stages.length; s++) {
      var st = stages[s];
      if (!st.length) continue;
      var name = st[0], args = st.slice(1);
      if (!CMD[name]) {
        result = { err: [name + ": أمر مش معروف. اكتب help. ولو الأمر محتاج سيرفر اكتبه كده:  srv " + name + " " + args.join(" ")] };
        break;
      }
      result = CMD[name](args, stdin);
      stdin = (result.out || []).join("\n");
      if (result.err) break;
    }
    if (redirect && target && !result.err) {
      var p = abs(target);
      var text = (result.out || []).join("\n");
      if (redirect === ">>" && state.fs[p]) state.fs[p].c += text + "\n";
      else state.fs[p] = { t: "f", c: text + "\n" };
      save();
      result = { out: [] };
    }
    /* سقف المخرجات */
    if (result.out && result.out.length > LIMITS.outLines) {
      result.out = result.out.slice(0, LIMITS.outLines).concat(["… اتقص (سقف " + LIMITS.outLines + " سطر)"]);
    }
    return result;
  }

  /* ---------- الجسر: GitHub Actions من غير مفتاح ---------- */
  function token6() {
    var abc = "abcdefghijkmnpqrstuvwxyz23456789", out = "";
    var buf = new Uint8Array(6);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(buf) : buf = buf.map(function () { return Math.random() * 256 | 0; });
    for (var i = 0; i < 6; i++) out += abc.charAt(buf[i] % abc.length);
    return out;
  }

  function serverCheck(cmd) {
    var parts2 = cmd.trim().split(/\s+/);
    var prog = parts2[0];
    if (!prog) return "اكتب أمر بعد srv";
    if (SERVER_BLOCKED.indexOf(prog) >= 0) return "الأمر ده ممنوع على السيرفر: " + prog;
    if (SERVER_ALLOW.indexOf(prog) < 0) return "الأمر مش في القائمة المسموحة: " + prog;
    if (/[;&|<>$`()\\\n]/.test(cmd)) return "ممنوع رموز الشل في أمر السيرفر: ; & | < > $ ` ( ) \\";
    if (cmd.length > 300) return "الأمر طويل — الحد 300 حرف";
    return null;
  }

  function bridgeURL(token, cmd) {
    var branch = "term-" + token;
    var path = "term/" + token + ".cmd";
    var msg = "الطرفية: أمر " + token;
    return "https://github.com/" + REPO.owner + "/" + REPO.repo + "/new/" + branch +
      "?filename=" + encodeURIComponent(path) +
      "&value=" + encodeURIComponent(cmd + "\n") +
      "&message=" + encodeURIComponent(msg);
  }

  function rawOut(token) {
    return "https://raw.githubusercontent.com/" + REPO.owner + "/" + REPO.repo +
      "/term-" + token + "/term/" + token + ".out.json?t=" + Math.floor(now() / 3000);
  }

  function setNet(kind, txt) {
    var el = document.getElementById("net");
    var t = document.getElementById("net-txt");
    el.className = "chip chip--live" + (kind === "off" ? " is-off" : kind === "wait" ? " is-wait" : "");
    if (t) t.textContent = txt;
  }

  function srvCommand(cmd) {
    var problem = serverCheck(cmd);
    if (problem) { print([{ cls: "err", t: "✗ " + problem }]); print([{ cls: "dim", t: "المسموح: " + SERVER_ALLOW.join(" ") }]); return; }
    var token = token6();
    var url = bridgeURL(token, cmd);
    state.bridge = { token: token, cmd: cmd, url: url, started: now(), timer: null };
    print([{ cls: "note", t: "→ أمر سيرفر: " + cmd }]);
    print([{ cls: "dim", t: "هيتنفذ على GitHub Actions (أوبونتو) — مش على جهازك." }]);
    var card = document.createElement("div");
    card.className = "card";
    card.innerHTML = "";
    var h = document.createElement("h3"); h.textContent = "خطوتين وخلاص";
    var ol = document.createElement("ol");
    ["اضغط الزرار اللي تحت — هيفتح GitHub برابط جاهز (الأمر متكتوب لوحده).",
     "دوس «Commit changes» الأخضر. مفيش أي كتابة منك.",
     "ارجع هنا — النتيجة بتظهر لوحدها في خلال ثواني."].forEach(function (x) {
      var li = document.createElement("li"); li.textContent = x; ol.appendChild(li);
    });
    var a = document.createElement("a");
    a.className = "go"; a.href = url; a.target = "_blank"; a.rel = "noopener";
    a.textContent = "افتح GitHub واعمل Commit ←";
    var meta = document.createElement("div");
    meta.className = "meta"; meta.id = "bmeta";
    meta.innerHTML = '<span class="spin"></span>بستنى النتيجة… (كود ' + token + ")";
    card.appendChild(h); card.appendChild(ol); card.appendChild(a); card.appendChild(meta);
    document.getElementById("screen").appendChild(card);
    scrollDown();
    setNet("wait", "سيرفر");
    poll(token, 0);
  }

  function poll(token, tries) {
    if (!state.bridge || state.bridge.token !== token) return;
    if (tries * LIMITS.pollMs > LIMITS.pollMax) {
      setNet("", "محلي");
      var m = document.getElementById("bmeta");
      if (m) { m.innerHTML = "مفيش نتيجة لسه — اضغط «افتح GitHub» واعمل Commit، أو استنى شوية."; }
      return;
    }
    fetch(rawOut(token), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("not yet");
      return r.json();
    }).then(function (data) {
      if (!state.bridge || state.bridge.token !== token) return;
      finishBridge(token, data);
    }).catch(function () {
      state.bridge.timer = setTimeout(function () { poll(token, tries + 1); }, LIMITS.pollMs);
    });
  }

  function finishBridge(token, data) {
    var m = document.getElementById("bmeta");
    if (m) { m.innerHTML = "خلص في " + (data.ms || "?") + "ms · على " + (data.runner || "GitHub Actions"); }
    setNet("", "محلي");
    var lines = [];
    lines.push({ cls: "rule", t: "────────────────────────────────────────" });
    if (data.ok) lines.push({ cls: "ok", t: "✓ " + data.cmd + "   (كود الخروج " + data.code + ")" });
    else lines.push({ cls: "err", t: "✗ " + data.cmd + "   (كود الخروج " + data.code + ")" });
    var text = String(data.out || "").slice(0, LIMITS.serverChars);
    if (text) lines.push({ cls: "out", t: text.replace(/\n$/, "") });
    if (data.err) lines.push({ cls: "err", t: String(data.err).slice(0, 2000) });
    if (!text && !data.err) lines.push({ cls: "dim", t: "(مفيش مخرجات)" });
    print(lines);
    state.lastOut = text;
  }

  /* ---------- الشاشة ---------- */
  var screen = document.getElementById("screen");

  function print(lines) {
    (lines || []).forEach(function (l) {
      var d = document.createElement("div");
      d.className = "line line--" + (l.cls || "out");
      d.textContent = l.t;
      screen.appendChild(d);
    });
    scrollDown();
  }
  function scrollDown() { screen.scrollTop = screen.scrollHeight; }

  function promptText() {
    var p = state.cwd === "/home" ? "~" : state.cwd.replace(/^\/home/, "~");
    return p + "$";
  }
  function syncPrompt() { document.getElementById("prompt").textContent = promptText(); }

  function runLine(line) {
    var trimmed = line.trim();
    print([{ cls: "cmd", t: promptText() + " " + line }]);
    if (!trimmed) return;
    state.hist.push(trimmed);
    if (state.hist.length > 200) state.hist.shift();
    state.histAt = -1;
    save();
    var words = trimmed.split(/\s+/);
    if (words[0] === "clear" || words[0] === "cls") { clearScreen(); return; }
    if (words[0] === "history") {
      print(state.hist.slice(-30).map(function (h, i) { return { cls: "dim", t: String(state.hist.length - Math.min(30, state.hist.length) + i + 1).padStart(3, " ") + "  " + h }; }));
      return;
    }
    if (words[0] === "srv" || words[0] === "server") {
      srvCommand(words.slice(1).join(" "));
      return;
    }
    if (words[0] === "reset") {
      state.fs = newFS(); state.cwd = "/home"; save(); syncPrompt();
      print([{ cls: "dim", t: "نظام الملفات رجع لحالته الأولى." }]);
      return;
    }
    var res = execLine(trimmed);
    if (res.err) print(res.err.map(function (e) { return { cls: "err", t: e }; }));
    if (res.out && res.out.length) {
      state.lastOut = res.out.join("\n");
      print(res.out.map(function (o) { return { cls: "out", t: o }; }));
    }
    if (res.note) print([{ cls: "dim", t: res.note }]);
    syncPrompt();
  }

  function clearScreen() { screen.innerHTML = ""; }

  /* ---------- الإدخال ---------- */
  var input = document.getElementById("cmd");
  var form = document.getElementById("cmdline");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = input.value;
    input.value = "";
    runLine(v);
    input.focus();
  });

  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!state.hist.length) return;
      if (state.histAt === -1) state.histAt = state.hist.length - 1;
      else state.histAt = Math.max(0, state.histAt - 1);
      input.value = state.hist[state.histAt] || "";
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (state.histAt === -1) return;
      state.histAt += 1;
      if (state.histAt >= state.hist.length) { state.histAt = -1; input.value = ""; }
      else input.value = state.hist[state.histAt] || "";
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      complete(input);
      return;
    }
    if (e.ctrlKey && (e.key === "l" || e.key === "L")) { e.preventDefault(); clearScreen(); return; }
    if (e.ctrlKey && (e.key === "c" || e.key === "C") && !e.shiftKey) {
      e.preventDefault();
      print([{ cls: "dim", t: "^C" }]);
      input.value = "";
      if (state.bridge && state.bridge.timer) { clearTimeout(state.bridge.timer); state.bridge = null; setNet("", "محلي"); }
      return;
    }
    if (e.ctrlKey && e.shiftKey && (e.key === "C" || e.key === "c")) { e.preventDefault(); copyLast(); return; }
  });

  function complete(el) {
    var v = el.value;
    var words = v.split(/\s+/);
    var last = words[words.length - 1] || "";
    var pool = words.length <= 1 ? Object.keys(CMD).concat(["srv", "help", "reset"]) : children(".");
    var hit = pool.filter(function (c) { return c.indexOf(last) === 0; });
    if (hit.length === 1) {
      words[words.length - 1] = hit[0];
      el.value = words.join(" ") + " ";
    } else if (hit.length > 1) {
      print([{ cls: "dim", t: hit.join("   ") }]);
    }
  }

  function copyLast() {
    var text = state.lastOut || "";
    if (!text) { print([{ cls: "dim", t: "مفيش نتيجة تنسخها" }]); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        print([{ cls: "ok", t: "✓ اتنسخ (" + text.length + " حرف)" }]);
      }).catch(function () { fallbackCopy(text); });
    } else { fallbackCopy(text); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); print([{ cls: "ok", t: "✓ اتنسخ" }]); }
    catch (e) { print([{ cls: "err", t: "النسخ مش مسموح في المتصفح ده" }]); }
    document.body.removeChild(ta);
  }

  /* ---------- الأزرار ---------- */
  document.getElementById("keys").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var k = b.getAttribute("data-key");
    if (k === "clear") { clearScreen(); return; }
    if (k === "copy") { copyLast(); return; }
    var ev = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
    input.dispatchEvent(ev);
    input.focus();
  });

  document.getElementById("t-help").addEventListener("click", function () { runLine("help"); });
  document.getElementById("t-hist").addEventListener("click", function () { runLine("history"); });
  document.getElementById("t-srv").addEventListener("click", function () {
    print([
      { cls: "note", t: "أوامر السيرفر — بتنفذ على GitHub Actions مش على جهازك" },
      { cls: "dim", t: "اكتب:  srv <أمر>" },
      { cls: "dim", t: "المسموح: " + SERVER_ALLOW.join(" ") },
      { cls: "dim", t: "مثال:  srv ls -la      srv git log --oneline -5      srv node -v" },
      { cls: "dim", t: "مهلة 20 ثانية · سقف 8000 حرف · ممنوع أي مفتاح أو سر" }
    ]);
  });
  document.getElementById("t-dec").addEventListener("click", function () {
    print([
      { cls: "note", t: "ليه GitHub Actions مش Cloudflare Worker؟" },
      { cls: "dim", t: "1) الـWorker مالوش شل ولا نظام ملفات — مش بينفذ أوامر أصلًا." },
      { cls: "dim", t: "2) أي توكن في صفحة عامة يبقى مقروء لأي كود تاني (حصل قبل كده 23/12)." },
      { cls: "dim", t: "3) Actions مجاني على مستودع عام، وبيتنفذ على أوبونتو معزول، ومن غير أي مفتاح بتاعك." },
      { cls: "dim", t: "التفاصيل كاملة: terminal/DECISIONS.md" }
    ]);
  });

  var notice = document.getElementById("notice");
  document.getElementById("notice-x").addEventListener("click", function () {
    notice.classList.add("is-hidden");
    try { localStorage.setItem(LS + "_notice", "1"); } catch (e) {}
  });
  try { if (localStorage.getItem(LS + "_notice") === "1") notice.classList.add("is-hidden"); } catch (e) {}

  /* ---------- أول تشغيل ---------- */
  function boot() {
    var ver = document.getElementById("ver");
    fetch("../version.json", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.version) ver.textContent = "v" + d.version; })
      .catch(function () { ver.textContent = "v—"; });

    print([
      { cls: "ok", t: "الطرفية — مستر يوسف" },
      { cls: "dim", t: "محرك أوامر في المتصفح + تنفيذ حقيقي على GitHub Actions." },
      { cls: "dim", t: "اكتب help للأوامر · srv للأوامر اللي محتاجة سيرفر." },
      { cls: "rule", t: "────────────────────────────────────────" }
    ]);
    syncPrompt();
    input.focus();
  }

  window.addEventListener("resize", scrollDown);
  boot();
})();
