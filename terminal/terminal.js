/* ============================================================
   الطرفية — مستر يوسف
   ------------------------------------------------------------
   ملف واحد فيه حاجتين:
     ١) محرك أوامر محلي بيشتغل جوه المتصفح على نظام ملفات وهمي
        (ls/cat/echo/pwd/mkdir/rm + حسابات + أدوات نصية + أنابيب).
     ٢) جسر تنفيذ حقيقي على GitHub Actions للأوامر اللي محتاجة سيرفر:
        الصفحة بترفع ملف الأمر على المستودع بالـAPI (بتوكن GitHub اللي في
        YC.ghToken) في ثانية، والـworkflow بينفّذ الأمر ويرجّع النتيجة،
        والصفحة بتقراها من الفرع. مفيش صفحة GitHub ولا Commit يدوي.
   الأمان: قائمة أوامر مسموحة، مهلة لكل أمر، سقف للمخرجات،
   والتوكن بيتقرا من YC.ghToken (صف المستخدم في سوبابيز محمي بـRLS)
   ومش مكتوب في الملف ده ولا بيتحفظ في التخزين المحلي.

   الطبقات (كل واحدة ليها حدود واضحة، عشان الكود يفضل زي ما هو لما
   يتنقل لسطح مكتب أو موبايل):
     ١) المحرك  — state + CMD + execLine: بيشتغل على نص، مفيش DOM جواه.
     ٢) التخزين — save/load/sessionInfo: مخزن واحد، بيتغيّر من مكان واحد.
     ٣) الجسر   — serverCheck/bridgePut/rawOut/poll: عقد API واضح
                  (ملف أمر على المستودع ← ملف نتيجة JSON).
     ٤) الواجهة — print/runLine/queue/الإدخال والأزرار.
   ============================================================ */
(function () {
  "use strict";

  var REPO = { owner: "yy01035336255-svg", repo: "core" };
  var LS = "my_terminal_v1";
  var VERSION = "1.1";
  var LIMITS = { outChars: 20000, outLines: 400, serverChars: 8000, pollMs: 3000, pollMax: 150000 };
  /* نفس القائمة اللي في .github/workflows/terminal-run.yml — الاتنين لازم يتطابقوا */
  var SERVER_ALLOW = ["pwd", "ls", "cat", "head", "tail", "wc", "grep", "find", "du", "df",
    "date", "whoami", "uname", "node", "python3", "git", "echo", "file", "stat",
    "sha256sum", "sort", "uniq", "cut", "tr", "jq"];
  var SERVER_BLOCKED = ["rm", "mv", "cp", "curl", "wget", "ssh", "npm", "pip", "chmod", "chown", "sudo", "dd", "mkfs"];

  /* ---------- الحالة ---------- */
  var state = {
    fs: null, cwd: "/home", hist: [], histAt: -1,
    bridge: null, lastOut: "", busy: false,
    log: [], savedAt: 0
  };
  /* طابور التنفيذ: بيشتغل على أوامر متعددة (لصق أو ; أو &&) واحد ورا التاني */
  var queue = { items: [], running: false, label: "" };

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

  /* ---------- تخزين (طبقة واحدة، مخزن واحد) ---------- */
  var LOG_MAX = 600;          /* أقصى عدد سطور محفوظة من الشاشة */
  var saveTimer = null;

  function snapshot() {
    return {
      v: 2, at: now(),
      fs: state.fs, cwd: state.cwd, hist: state.hist.slice(-80),
      log: state.log.slice(-LOG_MAX), lastOut: (state.lastOut || "").slice(-4000)
    };
  }
  function save() {
    try {
      state.savedAt = now();
      localStorage.setItem(LS, JSON.stringify(snapshot()));
    } catch (e) {
      /* المساحة اتملّت: بنقصّ السجل للنص ونحاول تاني، وبعدها الشغل بيكمل عادي */
      try {
        state.log = state.log.slice(-200);
        localStorage.setItem(LS, JSON.stringify(snapshot()));
      } catch (e2) { /* التخزين مقفول — الشغل بيكمل عادي */ }
    }
    pushSoon();
  }
  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = null; save(); }, 400);
  }

  /* ---------- نسخة على السيرفر ----------
     الجلسة كانت على الجهاز بس: تفتح من جهاز تاني تلقى شاشة فاضية.
     بنرفع نفس اللقطة على الـAPI تحت حسابك، بعد حجب أي سرّ لو اتلزق
     في الشاشة بالغلط. المحلي هو الأساس، فلو الشبكة واقفة الشغل بيكمل. */
  var pushTimer = null;
  var SECRET_RE = /(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|AIza[0-9A-Za-z_-]{10,}|pk_[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_.-]{16,}|sb_publishable_[A-Za-z0-9_-]+)/g;
  function scrub(text) { return String(text == null ? "" : text).replace(SECRET_RE, "‹محجوب›"); }
  function pushSoon() {
    if (!window.YC || !YC.data || typeof YC.data.kvSet !== "function") return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, 5000);
  }
  function pushNow() {
    try {
      var body = scrub(JSON.stringify(snapshot()));
      if (body.length > 180000) return; /* سقف المستند — المحلي بيفضل هو الأساس */
      YC.data.kvSet(LS, JSON.parse(body), "g");
    } catch (e) { /* الشبكة أو التخزين وقعوا: الشغل بيكمل محلي */ }
  }
  function load() {
    try {
      var raw = localStorage.getItem(LS);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d && d.fs && d.fs["/"]) {
        state.fs = d.fs;
        state.cwd = d.cwd || "/home";
        state.hist = d.hist || [];
        state.log = d.log || [];
        state.lastOut = d.lastOut || "";
        state.savedAt = d.at || 0;
      }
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
      "أوامر متعددة: الصق كذا سطر مرة واحدة، أو افصل بينهم بـ ; أو &&",
      "الجلسة: session معلومات المحفوظ · reset يمسح الشاشة والسجل ونظام الملفات",
      "",
      "مفاتيح: ↑ ↓ السجل · Tab إكمال · Ctrl+L مسح · Ctrl+C إيقاف · Ctrl+Shift+C نسخ"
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

  function fmtLong(p) {
    var f = state.fs[p];
    if (!f) return "??????????  ??????  " + baseName(p);
    var size = f.t === "d" ? 4096 : (f.c || "").length;
    return (f.t === "d" ? "drwxr-xr-x" : "-rw-r--r--") + "  " + String(size).padStart(6, " ") + "  " + baseName(p);
  }

  CMD.ls = function (a) {
    var long = false, all = false, path = null;
    a.forEach(function (x) {
      if (x.charAt(0) === "-") {
        if (x.indexOf("l") >= 0) long = true;
        if (x.indexOf("a") >= 0) all = true;
      } else if (path === null) { path = x; }
    });
    path = path || ".";
    var p = abs(path);
    var n = state.fs[p];
    if (!n) return { err: ["ls: مفيش حاجة بالاسم ده: " + path] };
    if (n.t !== "d") return { out: [long ? fmtLong(p) : baseName(p)] };
    var list = children(p);
    if (!long) {
      if (!list.length) return { out: [] };
      return { out: [list.map(function (k) { return baseName(k) + (isDir(k) ? "/" : ""); }).join("   ")] };
    }
    var lines = [];
    if (all) {
      lines.push("drwxr-xr-x    4096  .");
      if (p !== "/") lines.push("drwxr-xr-x    4096  ..");
    }
    list.forEach(function (k) { lines.push(fmtLong(k)); });
    return { out: lines };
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
      if (p === "/" || p === "/home") { msgs.push("rm: ممنوع تمسح " + p); return; }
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
    var d = " ", f = 1, file = null;
    a.forEach(function (x, i) {
      if (x === "-d") { d = a[i + 1]; return; }
      if (x === "-f") { f = parseInt(a[i + 1], 10) || 1; return; }
      if (a[i - 1] === "-d" || a[i - 1] === "-f") return;
      if (x.charAt(0) !== "-") file = x;
    });
    var text = sin != null ? sin : (file && node(file) ? node(file).c : null);
    if (text == null) return { err: ["cut: محتاج ملف أو أنبوب، مثال: cat f | cut -d , -f 2"] };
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
    var p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    return { out: [d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) +
      " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds())] };
  };
  CMD.whoami = function () { return { out: ["مستر يوسف"] }; };
  CMD.uname = function () { return { out: ["browser / " + (navigator.platform || "web") + " / طرفية وهمية"] }; };
  CMD.version = function () {
    var v = document.getElementById("ver");
    return { out: ["الطرفية " + VERSION + " — إصدار المنصة " + (v ? v.textContent : "—")] };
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
      try {
        result = CMD[name](args, stdin);
      } catch (e) {
        result = { err: [name + ": خطأ غير متوقع — " + (e && e.message ? e.message : String(e))] };
      }
      result = result || { out: [] };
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

  /* نفس قواعد الفحص اللي في .github/scripts/terminal-run.mjs — الاتنين لازم يتطابقوا */
  var SERVER_FLAGS = {
    find: ["-exec", "-execdir", "-ok", "-okdir", "-delete", "-fprint", "-fprintf", "-fls"],
    node: ["-e", "--eval", "-p", "--print", "-r", "--require", "--import", "--loader", "--experimental-loader"],
    python3: ["-c", "-m", "-"],
    git: ["-c", "--exec-path", "--upload-pack", "--receive-pack"],
    sort: ["-o", "--output"],
    date: ["-s", "--set"]
  };

  function serverCheck(cmd) {
    var parts2 = cmd.trim().split(/\s+/);
    var prog = parts2[0];
    if (!prog) return "اكتب أمر بعد srv";
    if (SERVER_BLOCKED.indexOf(prog) >= 0) return "الأمر ده ممنوع على السيرفر: " + prog;
    if (SERVER_ALLOW.indexOf(prog) < 0) return "الأمر مش في القائمة المسموحة: " + prog;
    if (/[;&|<>$`()\\\n]/.test(cmd)) return "ممنوع رموز الشل في أمر السيرفر: ; & | < > $ ` ( ) \\";
    if (cmd.length > 300) return "الأمر طويل — الحد 300 حرف";
    if (cmd.indexOf("..") >= 0) return "ممنوع .. في مسارات السيرفر";
    var guards = SERVER_FLAGS[prog] || [];
    for (var i = 1; i < parts2.length; i++) {
      var w = parts2[i];
      if (w.charAt(0) === "/") return "ممنوع المسار المطلق في أمر السيرفر: " + w;
      if (guards.indexOf(w) >= 0 || guards.indexOf(w.split("=")[0]) >= 0) return "الفلاج ده ممنوع مع " + prog + ": " + w;
    }
    return null;
  }

  /* ---------- رفع ملف الأمر بالـAPI ----------
     قبل كده كانت الصفحة بتفتح رابط GitHub وتستنى منك «Commit changes» لكل
     أمر — دقيقتين/تلاتة للأمر الواحد. دلوقتي الملف بيترفع بالـAPI بتوكن
     GitHub (Contents = Read and write) في ثانية، والـworkflow بيشتغل لوحده
     لأنه بيتابع term/*.cmd زي أي Commit تاني. */
  var ghCache = "";

  /* الجلستين شكلهم مختلف: core.auth.session فيها uid، وcore.sb.session فيها
     user.id — لازم ناخد واحدة فيها اتنين (توكن + معرّف)، وإلا الطلب بيطلع من غير فلتر. */
  function sbSession() {
    try {
      var a = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (a && a.token) {
        var aid = a.uid || (a.user && a.user.id) || "";
        if (aid) return { token: a.token, id: String(aid) };
      }
    } catch (e) { /* تجاهل */ }
    try {
      var b = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (b && b.access_token) {
        var bid = (b.user && b.user.id) || b.uid || "";
        if (bid) return { token: b.access_token, id: String(bid) };
      }
    } catch (e) { /* تجاهل */ }
    return null;
  }

  /* الصفحة دي مستقلة (مش بتحمّل path.js)، فبتقرا نفس المصدر اللي path.js
     بيكتب فيه: صف المستخدم في سوبابيز ← settings.data.keys.github.
     ولو اللوحة متحمّلة في نفس الصفحة، YC.ghToken هو الأول. */
  function loadGhToken() {
    var fromApp = "";
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        fromApp = String(YC.ghToken.get() || "").trim();
      }
    } catch (e) { fromApp = ""; }
    if (fromApp) { ghCache = fromApp; return Promise.resolve(ghCache); }
    var cfg = (window.YC_CONFIG && YC_CONFIG.supabase) || {};
    var sess = sbSession();
    if (!sess || !sess.id) return Promise.resolve("");
    var path = "/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(sess.id);
    /* بنستخدم عميل الصفحة (YC.rest) لأنه بيحط الهيدرز الصح — fetch خام
       بالمفتاح العام بس بيرجع 401 مع الجلسة دي. */
    var call;
    if (window.YC && typeof YC.rest === "function") {
      try { call = Promise.resolve(YC.rest(path)); } catch (e) { call = null; }
    }
    if (!call && cfg.url) {
      call = fetch(cfg.url + path, {
        headers: { apikey: cfg.key || "", Authorization: "Bearer " + sess.token },
        cache: "no-store"
      }).then(function (r) { return r.ok ? r.json() : []; });
    }
    if (!call) return Promise.resolve("");
    return call.then(function (res) {
      var rows = res && res.body ? res.body : res;
      for (var i = 0; i < (rows || []).length; i += 1) {
        var keys = rows[i] && rows[i].data && rows[i].data.keys;
        if (keys && typeof keys.github === "string" && keys.github) { ghCache = keys.github.trim(); break; }
      }
      return ghCache;
    }).catch(function () { return ghCache; });
  }

  function ghTokenNow() {
    if (ghCache) return String(ghCache);
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        var fromApp = String(YC.ghToken.get() || "").trim();
        if (fromApp) { ghCache = fromApp; return ghCache; }
      }
    } catch (e) { /* الصفحة مفتوحة لوحدها */ }
    try {
      return String(localStorage.getItem("path.gh.token") || localStorage.getItem("core.gh.videoToken") || "").trim();
    } catch (e) { return ""; }
  }

  /* base64 آمن للعربي: btoa لوحده بيقع على أي حرف فوق ٢٥٥ */
  function b64utf8(text) {
    var bytes = new TextEncoder().encode(String(text));
    var bin = "", step = 0x8000, i;
    for (i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function bridgePut(token, cmd) {
    var gh = ghTokenNow();
    if (!gh) return Promise.reject(new Error("NO_TOKEN"));
    var api = "https://api.github.com/repos/" + REPO.owner + "/" + REPO.repo + "/contents/term/" + token + ".cmd";
    var headers = {
      Authorization: "Bearer " + gh,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
    function send(sha) {
      var body = { message: "الطرفية: أمر " + token, content: b64utf8(cmd + "\n"), branch: "main" };
      if (sha) body.sha = sha;
      return fetch(api, { method: "PUT", headers: headers, body: JSON.stringify(body) });
    }
    return send("").then(function (response) {
      if (response.status === 401 || response.status === 403) throw new Error("TOKEN_DENIED");
      if (response.status === 422) {
        /* الملف موجود من محاولة قديمة بنفس الكود — بنجيب الـsha ونكتب فوقه */
        return fetch(api + "?ref=main", { headers: headers, cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + response.status);
          return r.json();
        }).then(function (file) {
          if (!file || !file.sha) throw new Error("HTTP 422");
          return send(file.sha);
        }).then(function (again) {
          if (again.status === 401 || again.status === 403) throw new Error("TOKEN_DENIED");
          if (!again.ok) throw new Error("HTTP " + again.status);
          return true;
        });
      }
      if (!response.ok) throw new Error("HTTP " + response.status);
      return true;
    });
  }

  function rawOut(token) {
    return "https://raw.githubusercontent.com/" + REPO.owner + "/" + REPO.repo +
      "/main/term/out/" + token + ".json?t=" + Math.floor(now() / 3000);
  }

  function setNet(kind, txt) {
    var el = document.getElementById("net");
    var t = document.getElementById("net-txt");
    el.className = "chip chip--live" + (kind === "off" ? " is-off" : kind === "wait" ? " is-wait" : "");
    if (t) t.textContent = txt;
  }

  function srvCommand(cmd, done) {
    var finish = done || function () {};
    var problem = serverCheck(cmd);
    if (problem) {
      print([{ cls: "err", t: "✗ " + problem }]);
      print([{ cls: "dim", t: "المسموح: " + SERVER_ALLOW.join(" ") }]);
      return finish();
    }
    function start() {
      var token = token6();
      state.bridge = { token: token, cmd: cmd, started: now(), timer: null, done: finish, card: null };
      print([{ cls: "note", t: "→ أمر سيرفر: " + cmd }]);
      print([{ cls: "dim", t: "بيتبعت للمستودع بالـAPI وهيتنفذ على GitHub Actions (أوبونتو) — مش على جهازك." }]);
      var card = document.createElement("div");
      card.className = "card";
      card.innerHTML = "";
      var h = document.createElement("h3"); h.textContent = "بيتنفذ على السيرفر";
      var meta = document.createElement("div");
      meta.className = "meta"; meta.id = "bmeta";
      meta.innerHTML = '<span class="spin"></span>برفع الأمر… (كود ' + token + ")";
      var x = document.createElement("button");
      x.type = "button"; x.className = "card__x"; x.textContent = "إلغاء الأمر";
      x.addEventListener("click", function () {
        print([{ cls: "dim", t: "اتلغى — مفيش أمر اتنفذ." }]);
        endBridge("اتلغى.");
      });
      card.appendChild(h); card.appendChild(meta); card.appendChild(x);
      document.getElementById("screen").appendChild(card);
      if (state.bridge) state.bridge.card = card;
      scrollDown();
      setNet("wait", "سيرفر");
      bridgePut(token, cmd).then(function () {
        if (!state.bridge || state.bridge.token !== token) return;
        if (meta) meta.innerHTML = '<span class="spin"></span>اترفع — بستنى النتيجة… (كود ' + token + ")";
        poll(token, 0);
      }, function (error) {
        if (!state.bridge || state.bridge.token !== token) return;
        var m = (error && error.message) ? error.message : String(error);
        if (m === "NO_TOKEN") print([{ cls: "err", t: "✗ مفيش توكن GitHub — الأوامر على السيرفر متوقفة." }]);
        else if (m === "TOKEN_DENIED") print([{ cls: "err", t: "✗ التوكن مش مسموح له يكتب في المستودع — لازم صلاحية Contents = Read and write." }]);
        else print([{ cls: "err", t: "✗ مقدرتش أرفع الأمر: " + m }]);
        endBridge("فشل الرفع.");
      });
    }
    if (ghTokenNow()) return start();
    loadGhToken().then(function () {
      if (ghTokenNow()) return start();
      print([{ cls: "err", t: "✗ محتاج توكن GitHub مرة واحدة عشان الأوامر تتشغل على السيرفر." }]);
      print([{ cls: "dim", t: "من اللوحة ← قسم «الاتصالات» ← «توكن GitHub» (صلاحية Contents = Read and write)." }]);
      finish();
    });
  }

  /* نهاية أمر السيرفر: أي طريق (نتيجة / إلغاء / مهلة) بيقفل البطاقة ويرجّع الطابور */
  function endBridge(msg) {
    if (!state.bridge) return;
    var b = state.bridge;
    if (b.timer) clearTimeout(b.timer);
    state.bridge = null;
    setNet("", "محلي");
    if (b.card) b.card.classList.add("is-done");
    var m = document.getElementById("bmeta");
    if (m && msg) m.textContent = msg;
    if (b.done) b.done();
  }

  function poll(token, tries) {
    if (!state.bridge || state.bridge.token !== token) return;
    if (tries * LIMITS.pollMs > LIMITS.pollMax) {
      print([{ cls: "dim", t: "مفيش نتيجة من السيرفر — جرّب تاني بعد شوية." }]);
      endBridge("مفيش نتيجة.");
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
    endBridge("خلص في " + (data.ms || "?") + "ms · على " + (data.runner || "GitHub Actions"));
  }

  /* ---------- الشاشة ---------- */
  var screen = document.getElementById("screen");

  function print(lines, keep) {
    (lines || []).forEach(function (l) {
      var d = document.createElement("div");
      d.className = "line line--" + (l.cls || "out");
      d.textContent = l.t;
      screen.appendChild(d);
      if (keep !== false) {
        state.log.push({ c: l.cls || "out", t: l.t });
        if (state.log.length > LOG_MAX) state.log = state.log.slice(-LOG_MAX);
      }
    });
    scrollDown();
    if (keep !== false) saveSoon();
  }
  function scrollDown() { screen.scrollTop = screen.scrollHeight; }

  function promptText() {
    var p = state.cwd === "/home" ? "~" : state.cwd.replace(/^\/home/, "~");
    return p + "$";
  }
  function syncPrompt() { document.getElementById("prompt").textContent = promptText(); }

  /* ---------- أوامر متعددة: تقطيع + طابور ---------- */
  /* الفاصل: سطر جديد أو ; (كمّل عادي) أو && (كمّل بس لو اللي قبله نجح) */
  function splitStatements(text) {
    var out = [], cur = "", q = null, i = 0;
    while (i < text.length) {
      var ch = text.charAt(i);
      if (q) { cur += ch; if (ch === q) q = null; i += 1; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; i += 1; continue; }
      if (ch === "&" && text.charAt(i + 1) === "&") {
        out.push({ text: cur.trim(), gate: true }); cur = ""; i += 2; continue;
      }
      if (ch === ";" || ch === "\n" || ch === "\r") {
        out.push({ text: cur.trim(), gate: false }); cur = ""; i += 1; continue;
      }
      cur += ch; i += 1;
    }
    out.push({ text: cur.trim(), gate: false });
    return out.filter(function (st) { return st.text !== ""; });
  }

  function submit(text) {
    var sts = splitStatements(text);
    if (!sts.length) return;
    var trimmed = String(text).trim();
    if (sts.length === 1) {
      if (state.hist[state.hist.length - 1] !== trimmed) state.hist.push(trimmed);
    } else {
      sts.forEach(function (st) {
        if (state.hist[state.hist.length - 1] !== st.text) state.hist.push(st.text);
      });
    }
    while (state.hist.length > 200) state.hist.shift();
    state.histAt = -1;
    save();
    sts.forEach(function (st) { queue.items.push(st); });
    if (!queue.running) runQueue();
  }

  function runQueue() {
    if (!queue.items.length) {
      queue.running = false;
      setBusy(false);
      return;
    }
    queue.running = true;
    setBusy(true);
    var st = queue.items.shift();
    print([{ cls: "cmd", t: promptText() + " " + st.text }]);
    var words = st.text.split(/\s+/);
    var head = words[0];
    if (head === "clear" || head === "cls") { clearScreen(); return nextSoon(); }
    if (head === "history") { printHistory(); return nextSoon(); }
    if (head === "session") { printSession(); return nextSoon(); }
    if (head === "reset") { doReset(); return nextSoon(); }
    if (head === "srv" || head === "server") {
      srvCommand(words.slice(1).join(" "), function () { nextSoon(); });
      return;
    }
    var res = execLine(st.text);
    var failed = !!(res.err && res.err.length);
    printResult(res);
    if (failed && st.gate) {
      queue.items = [];
      queue.running = false;
      setBusy(false);
      print([{ cls: "dim", t: "وقفت: الأمر اللي قبله فشل (&&)" }]);
      return;
    }
    nextSoon();
  }

  function nextSoon() { setTimeout(runQueue, 0); }

  function stopQueue(msg) {
    var had = queue.running || queue.items.length;
    queue.items = [];
    queue.running = false;
    setBusy(false);
    if (state.bridge) endBridge("اتلغى.");
    if (had) print([{ cls: "dim", t: msg || "اتوقف التنفيذ." }]);
  }

  /* شريط حالة الطابور — بيتعمل هنا عشان الصفحة تفضل زي ما هي */
  var busyBar = null;
  function setBusy(on) {
    if (!busyBar) {
      busyBar = document.createElement("div");
      busyBar.className = "queuebar";
      busyBar.id = "queuebar";
      var t = document.createElement("span");
      t.className = "queuebar__txt";
      t.id = "qtxt";
      var b = document.createElement("button");
      b.type = "button"; b.id = "qstop"; b.textContent = "إيقاف";
      b.addEventListener("click", function () { stopQueue(); });
      busyBar.appendChild(t); busyBar.appendChild(b);
      var term = document.querySelector(".term");
      if (term) term.insertBefore(busyBar, term.querySelector(".keys"));
    }
    busyBar.classList.toggle("is-on", !!on);
    busyBar.style.display = on ? "flex" : "none";
    var txt = busyBar.querySelector("#qtxt");
    if (txt && on) txt.textContent = "بيتنفذ — فاضل " + queue.items.length + " أمر";
  }

  function printResult(res) {
    if (res.err) print(res.err.map(function (e) { return { cls: "err", t: e }; }));
    if (res.out && res.out.length) {
      state.lastOut = res.out.join("\n");
      print(res.out.map(function (o) { return { cls: "out", t: o }; }));
    }
    if (res.note) print([{ cls: "dim", t: res.note }]);
    syncPrompt();
  }

  function printHistory() {
    if (!state.hist.length) { print([{ cls: "dim", t: "السجل فاضي." }]); return; }
    var last = state.hist.slice(-30);
    var from = state.hist.length - last.length + 1;
    print(last.map(function (h, i) {
      return { cls: "dim", t: String(from + i).padStart(3, " ") + "  " + h };
    }));
  }

  function fmtTime(ts) {
    var d = new Date(ts);
    var p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes());
  }

  function printSession() {
    var bytes = 0;
    try { bytes = (localStorage.getItem(LS) || "").length; } catch (e) { bytes = 0; }
    print([
      { cls: "note", t: "الجلسة" },
      { cls: "dim", t: "سطور الشاشة المحفوظة: " + state.log.length + " · أوامر في السجل: " + state.hist.length },
      { cls: "dim", t: "حجم التخزين: " + Math.round(bytes / 1024) + " كيلوبايت · آخر حفظ: " + (state.savedAt ? fmtTime(state.savedAt) : "لسه") },
      { cls: "dim", t: "المجلد: " + state.cwd + " · عناصر في نظام الملفات: " + Object.keys(state.fs).length },
      { cls: "dim", t: "الشاشة والسجل بيرجعوا لوحدهم لما تفتح الصفحة تاني · reset بيمسح كل حاجة" }
    ]);
  }

  function doReset() {
    state.fs = newFS();
    state.cwd = "/home";
    state.hist = [];
    state.log = [];
    state.lastOut = "";
    state.savedAt = 0;
    try { localStorage.removeItem(LS); } catch (e) { /* تجاهل */ }
    clearScreen();
    syncPrompt();
    save();
    print([{ cls: "dim", t: "اتمسحت الجلسة: نظام الملفات، السجل، والشاشة." }]);
  }

  function runLine(line) { submit(line); }

  function clearScreen() { screen.innerHTML = ""; state.log = []; saveSoon(); }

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
      stopQueue();
      return;
    }
    if (e.ctrlKey && e.shiftKey && (e.key === "C" || e.key === "c")) { e.preventDefault(); copyLast(); return; }
  });

  /* لصق: لو النص فيه أكتر من أمر، بناخده كله وندخّله الطابور بدل ما يتلزق سطر واحد */
  function handlePaste(e) {
    if (e.defaultPrevented) return;   /* الحدث بيعدّي على input ثم form ثم screen — مرة واحدة بس */
    var cd = e.clipboardData || window.clipboardData;
    var text = cd ? cd.getData("text") : "";
    if (!text) return;
    var many = text.indexOf("\n") >= 0 || text.indexOf(";") >= 0 || text.indexOf("&&") >= 0;
    if (!many) return;
    var sts = splitStatements(text);
    if (!sts.length) return;
    e.preventDefault();
    input.value = "";
    print([{ cls: "dim", t: "لصق: " + sts.length + " أمر — بيتنفذوا واحد ورا التاني" }]);
    submit(text);
  }
  input.addEventListener("paste", handlePaste);
  form.addEventListener("paste", handlePaste);
  screen.addEventListener("paste", handlePaste);

  /* زرار لصق: بيكمل لوحة المفاتيح مابعتتش حدث لصق (بيحصل على الموبايل) */
  function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      print([{ cls: "dim", t: "المتصفح مش بيسمح بالقراءة — الصق في الخانة (Ctrl+V)." }]);
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      if (!text || !text.trim()) { print([{ cls: "dim", t: "الحافظة فاضية." }]); return; }
      var sts = splitStatements(text);
      print([{ cls: "dim", t: "لصق: " + sts.length + " أمر — بيتنفذوا واحد ورا التاني" }]);
      submit(text);
    }).catch(function () {
      print([{ cls: "dim", t: "القراءة من الحافظة مرفوضة — الصق في الخانة (Ctrl+V)." }]);
    });
  }

  function complete(el) {
    var v = el.value;
    var words = v.split(/\s+/);
    var last = words[words.length - 1] || "";
    var pool = words.length <= 1
      ? Object.keys(CMD).concat(["srv", "help", "reset", "session"])
      : children(state.cwd).map(baseName);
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
    if (k === "paste") { pasteFromClipboard(); return; }
    var ev = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
    input.dispatchEvent(ev);
    input.focus();
  });

  /* زرار اللصق جوه صف المفاتيح — مضاف من الكود عشان الصفحة تفضل زي ما هي */
  (function () {
    var keys = document.getElementById("keys");
    if (!keys || keys.querySelector('[data-key="paste"]')) return;
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-key", "paste");
    b.title = "الصق أوامر كتير مرة واحدة";
    b.textContent = "لصق";
    keys.insertBefore(b, keys.firstChild);
  })();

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
      { cls: "dim", t: "2) الرفع بقى بالـAPI بتوكن محدود على مستودع core (Contents فقط) ومش متحفظ في المتصفح." },
      { cls: "dim", t: "3) Actions مجاني على مستودع عام، وبيتنفذ على أوبونتو معزول — الأمر بيوصله في ثانية." },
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

    if (state.log && state.log.length) {
      print(state.log.map(function (l) { return { cls: l.c, t: l.t }; }), false);
      print([
        { cls: "rule", t: "──────── جلسة محفوظة · " + state.log.length + " سطر ────────" },
        { cls: "dim", t: "الشاشة رجعت زي ما سيبتها. اكتب help للأوامر · session لحالة الحفظ." }
      ], false);
    } else {
      print([
        { cls: "ok", t: "الطرفية — مستر يوسف" },
        { cls: "dim", t: "محرك أوامر في المتصفح + تنفيذ حقيقي على GitHub Actions." },
        { cls: "dim", t: "اكتب help للأوامر · srv للأوامر اللي محتاجة سيرفر · الصق كذا أمر مرة واحدة." },
        { cls: "rule", t: "────────────────────────────────────────" }
      ]);
    }
    syncPrompt();
    input.focus();
  }

  window.addEventListener("resize", scrollDown);
  boot();
})();
