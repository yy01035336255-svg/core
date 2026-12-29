/* ============================================================
   أكاديمية مستر يوسف — تشغيل وتصحيح تمارين اللغات التانية
   ------------------------------------------------------------
   كل لغة بتستخدم المشغّل اللي موجود في المنصة أصلًا:
     python → editor/js/runner-python.js  (Pyodide جوه Web Worker)
     sql    → نفس مشغّل بايثون + sqlite3 المدمج في بايثون
     html   → editor/js/runner-page.js    (buildDoc + iframe معزول)
     json   → JSON.parse في الصفحة نفسها
     javascript → الـsandbox بتاع app.js نفسه (مش هنا)
   النتيجة زي حكم الـsandbox: { pass: bool, msg: string }
   ============================================================ */
(function () {
  "use strict";

  /* الإطار المعزول مالوش localStorage — بديل في الذاكرة عشان تمارين التخزين تشتغل. */
  var HTML_SHIM = '<script>try{localStorage.getItem("x")}catch(e){var _mry={};try{Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:function(k){return k in _mry?_mry[k]:null},setItem:function(k,v){_mry[k]=String(v)},removeItem:function(k){delete _mry[k]},clear:function(){_mry={}}}})}catch(e2){}}</scr' + 'ipt>';

  var MARK = "__MRY__";
  var PY_TIMEOUT = 40000;
  var HTML_TIMEOUT = 6000;

  function url(rel) { return new URL(rel, document.baseURI).href; }

  /* ---------------- مشغّل بايثون (نفس مشغّل المحرر) ---------------- */
  var pyRunner = null, pyReady = null;

  function pythonRunner() {
    if (pyReady) return pyReady;
    pyReady = import(url("../editor/js/runner-python.js")).then(function (mod) {
      pyRunner = mod.createPythonRunner();
      return pyRunner;
    });
    return pyReady;
  }

  /* برنامج التصحيح: كود الطالب زي ما هو، وقبله الإدخال الوهمي، وبعده الشرط.
     __out بيدّي الشرط المخرجات اللي الكود طبعها (سطر بسطر). */
  function pyProgram(check, code) {
    var stdin = JSON.stringify(JSON.stringify(check.stdin || []));
    var head = [
      "import json as _mry_json, sys as _mry_sys",
      "_mry_in = _mry_json.loads(" + stdin + ")",
      "_mry_i = [0]",
      "def _mry_input(prompt=''):",
      "    if _mry_i[0] < len(_mry_in):",
      "        v = _mry_in[_mry_i[0]]",
      "        _mry_i[0] += 1",
      "        return str(v)",
      "    raise EOFError('مفيش إدخال متاح في التمرين')",
      "import builtins as _mry_b",
      "_mry_b.input = _mry_input",
      "_mry_cap = []",
      "_mry_real = _mry_sys.stdout",
      "class _MryTee:",
      "    def write(self, s):",
      "        _mry_cap.append(s)",
      "        return _mry_real.write(s)",
      "    def flush(self):",
      "        return _mry_real.flush()",
      "class _MryOut:",
      "    def text(self):",
      "        return ''.join(_mry_cap)",
      "    def lines(self):",
      "        return self.text().splitlines()",
      "    def __contains__(self, x):",
      "        return str(x) in self.text()",
      "    def __iter__(self):",
      "        return iter(self.lines())",
      "    def __len__(self):",
      "        return len(self.lines())",
      "__out = _MryOut()",
      "_mry_sys.stdout = _MryTee()",
      ""
    ].join("\n");
    var tail = [
      "",
      "try:",
      check.assert ? "    __mry_ok = bool(" + String(check.assert) + ")" : "    __mry_ok = True",
      "    _mry_sys.stdout = _mry_real",
      "    print('" + MARK + "' + _mry_json.dumps({'ok': __mry_ok}))",
      "except Exception as _mry_e:",
      "    _mry_sys.stdout = _mry_real",
      "    print('" + MARK + "' + _mry_json.dumps({'ok': False, 'err': str(_mry_e)}))",
      ""
    ].join("\n");
    var setup = check.setup ? String(check.setup) + "\n" : "";
    return head + "\n" + setup + "\n" + code + "\n" + tail;
  }

  /* برنامج SQL: قاعدة مؤقتة على الجهاز، سكربت التهيئة، كود الطالب سطر بسطر
     (آخر SELECT بتاعه هو نتيجته)، وبعدها استعلامات التحقق. */
  function sqlProgram(check, code) {
    var j = function (v) { return JSON.stringify(v === undefined ? null : v); };
    return [
      "import sqlite3, json",
      "__db = sqlite3.connect(':memory:')",
      "__db.isolation_level = None",
      "__db.execute('PRAGMA foreign_keys = ON')",
      "__setup = " + j(String(check.setup || "")),
      "__code = " + j(String(code || "")),
      "__queries = " + j(check.expect || []),
      "__mustfail = " + j(check.mustFail || []),
      "__params = " + j(check.params || []),
      "__allowfail = " + (check.allowFail ? "True" : "False"),
      "__err = None",
      "__rows = None",
      "__extra = []",
      "__fails = []",
      "try:",
      "    if __setup.strip():",
      "        __db.executescript(__setup)",
      "    for __s in __code.split(';'):",
      "        __s = __s.strip()",
      "        if not __s:",
      "            continue",
      "        __cur = __db.execute(__s, __params if '?' in __s else ())",
      "        if __cur.description:",
      "            __rows = __cur.fetchall()",
      "except Exception as __e:",
      "    if not __allowfail:",
      "        __err = str(__e)",
      "if __err is None:",
      "    for __item in __queries:",
      "        try:",
      "            __extra.append(__db.execute(__item['q']).fetchall())",
      "        except Exception as __e:",
      "            __err = 'الاستعلام رجّع خطأ: ' + str(__e)",
      "            break",
      "if __err is None:",
      "    for __m in __mustfail:",
      "        try:",
      "            __db.execute(__m)",
      "            __fails.append(False)",
      "        except Exception:",
      "            __fails.append(True)",
      "print('" + MARK + "' + json.dumps({'ok': __err is None, 'err': __err, 'rows': __rows, 'extra': __extra, 'fails': __fails}, ensure_ascii=False))",
      ""
    ].join("\n");
  }

  function runPython(program, onEvent, status) {
    return pythonRunner().then(function (runner) {
      return new Promise(function (resolve) {
        var logs = [], errs = [], done = false, timer = null, started = false;
        function finish(v) {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          try { runner.onEvent(function () {}); } catch (e) {}
          resolve(v);
        }
        runner.onEvent(function (type, p) {
          p = p || {};
          if (type === "log") {
            var t = String(p.text == null ? "" : p.text);
            var kind = p.kind || "log";
            /* رسايل المشغّل نفسه (info) مش من مخرجات الطالب — مبتتحسبش. */
            if (kind === "error") errs.push(t);
            if (kind !== "info") logs.push(t);
            if (started && status && kind === "info") status("sb-out", t);
            onEvent && onEvent("log", t, kind);
          } else if (type === "status") {
            if (p.text && !started && status) status("sb-out", p.text);
          } else if (type === "done") {
            finish({ logs: logs, errs: errs });
          }
        });
        started = true;
        timer = setTimeout(function () { finish({ logs: logs, errs: errs, timeout: true }); }, PY_TIMEOUT);
        try {
          runner.run({ files: [{ name: "main.py", lang: "py", content: program }] });
        } catch (e) {
          finish({ logs: logs, errs: errs, crash: String((e && e.message) || e) });
        }
      });
    });
  }

  /* ---------------- أدوات مشتركة ---------------- */
  function marker(logs) {
    for (var i = logs.length - 1; i >= 0; i--) {
      var t = String(logs[i] || "");
      var at = t.indexOf(MARK);
      if (at === -1) continue;
      try { return JSON.parse(t.slice(at + MARK.length)); } catch (e) { return null; }
    }
    return null;
  }

  function outLines(logs) {
    var out = [];
    for (var i = 0; i < logs.length; i++) {
      var t = String(logs[i] == null ? "" : logs[i]);
      if (t.indexOf(MARK) !== -1) continue;
      if (t.trim() === "") continue;
      out.push(t.trim());
    }
    return out;
  }

  function missingText(check, lines) {
    var joined = lines.join("\n");
    var want = check.expect || [];
    for (var i = 0; i < want.length; i++) {
      if (joined.indexOf(String(want[i])) === -1) return String(want[i]);
    }
    return "";
  }

  /* check.lines: نمط لكل سطر مطلوب، بنفس الترتيب وبنفس العدد. */
  function shapeFail(check, lines) {
    var want = check.lines;
    if (!want || !want.length) return "";
    if (lines.length !== want.length) {
      return "محتاج تطبع " + want.length + " سطر بالظبط، وطلع " + lines.length + ": " + shortList(lines);
    }
    for (var i = 0; i < want.length; i++) {
      var re;
      try { re = new RegExp(want[i]); } catch (e) { continue; }
      if (!re.test(lines[i])) {
        return "السطر " + (i + 1) + " مش زي اللي التمرين طلبه: " + lines[i];
      }
    }
    return "";
  }

  function passMsg(lines) {
    return "تمام ✓ الكود بيطلع المطلوب." + (lines.length ? " المخرجات: " + lines.slice(0, 6).join(" · ") : "");
  }

  function shortList(lines) {
    return lines.length ? lines.slice(0, 6).join(" · ") : "مفيش حاجة";
  }

  /* ---------------- بايثون ---------------- */
  /* الحكم على تشغيل واحد: الشرط + المخرجات. */
  function judgePython(spec, r) {
    if (r.timeout) return { pass: false, msg: "بايثون واخد وقت أطول من اللازم — يمكن فيه لفة مش بتقف. جرّب تاني." };
    if (r.crash) return { pass: false, msg: "مش قادر أشغّل بايثون: " + r.crash };
    var m = marker(r.logs || []);
    if (!m) {
      var err = (r.errs && r.errs.length) ? r.errs[r.errs.length - 1] : "";
      if (/pyodide|import|fetch|network|Failed/i.test(err) && !/Traceback|Error/.test(err)) {
        return { pass: false, msg: "محرّك بايثون مش اتحمّل. محتاج نت أول مرة (بينزّل حوالي ١٠ ميجا) وبعدها بيشتغل أوفلاين." };
      }
      return { pass: false, msg: "الكود وقف بخطأ: " + (err || "غير معروف") };
    }
    if (!m.ok) {
      if (m.err) return { pass: false, msg: "الشرط مش اتحقق: " + m.err };
      return { pass: false, msg: "الكود اشتغل، بس النتيجة مش المطلوبة. راجع الشرط في التمرين." };
    }
    var lines = outLines(r.logs || []);
    if (spec.minLines && lines.length < spec.minLines) {
      return { pass: false, msg: "محتاج تطبع " + spec.minLines + " سطر على الأقل (طبع " + lines.length + ")." };
    }
    var miss = missingText(spec, lines);
    if (miss) return { pass: false, msg: "ناقص في الطباعة: " + miss + ". اللي طبعته: " + shortList(lines) };
    var shape = shapeFail(spec, lines);
    if (shape) return { pass: false, msg: shape };
    return { pass: true, msg: passMsg(lines) };
  }

  /* لو التمرين محتاج أكتر من تشغيل (حالات إدخال مختلفة) بنلف عليهم بالترتيب. */
  function pythonCheck(check, code, status) {
    var base = {};
    for (var k in check) if (Object.prototype.hasOwnProperty.call(check, k) && k !== "runs") base[k] = check[k];
    var specs = (check.runs && check.runs.length) ? check.runs : [{}];
    var i = 0;
    function next() {
      if (i >= specs.length) return Promise.resolve({ pass: true, msg: "تمام ✓ الكود بيطلع المطلوب في كل الحالات." });
      var spec = {};
      for (var k2 in base) spec[k2] = base[k2];
      for (var k3 in specs[i]) spec[k3] = specs[i][k3];
      i++;
      if (specs.length > 1) status("sb-out", "بشتغل… حالة " + i + " من " + specs.length);
      return runPython(pyProgram(spec, code), null, status).then(function (r) {
        var v = judgePython(spec, r);
        if (!v.pass) return v;
        return next();
      });
    }
    return next();
  }

  /* ---------------- SQL ---------------- */
  function judgeSql(check, r) {
    if (r.timeout) return { pass: false, msg: "الاستعلام واخد وقت أطول من اللازم. جرّب تاني." };
    if (r.crash) return { pass: false, msg: "مش قادر أشغّل قاعدة البيانات: " + r.crash };
    var m = marker(r.logs || []);
    if (!m) {
      var err = (r.errs && r.errs.length) ? r.errs[r.errs.length - 1] : "";
      return { pass: false, msg: "محرّك SQL مش اتحمّل: " + (err || "محتاج نت أول مرة") };
    }
    if (!m.ok) return { pass: false, msg: "قاعدة البيانات رجّعت خطأ: " + (m.err || "غير معروف") };
    if (check.rows !== undefined) {
      var gotRows = m.rows;
      if (JSON.stringify(gotRows) !== JSON.stringify(check.rows)) {
        return {
          pass: false,
          msg: "نتيجة استعلامك مش المطلوبة — متوقع " + JSON.stringify(check.rows) + " وطلع " + JSON.stringify(gotRows)
        };
      }
    }
    var fails = m.fails || [];
    for (var f = 0; f < (check.mustFail || []).length; f++) {
      if (fails[f] !== true) {
        return { pass: false, msg: "ده كان المفروض يترفض ومحصلش: " + check.mustFail[f] };
      }
    }
    var want = check.expect || [];
    for (var i = 0; i < want.length; i++) {
      var got = (m.extra && m.extra[i]) || [];
      var exp = want[i].v;
      if (JSON.stringify(got) !== JSON.stringify(exp)) {
        return {
          pass: false,
          msg: "النتيجة مش المطلوبة في: " + want[i].q + " — متوقع " + JSON.stringify(exp) + " وطلع " + JSON.stringify(got)
        };
      }
    }
    return { pass: true, msg: "تمام ✓ قاعدة البيانات فيها اللي التمرين طلبه." };
  }

  function sqlCheck(check, code, status) {
    return runPython(sqlProgram(check, code), null, status).then(function (r) {
      return judgeSql(check, r);
    });
  }

  /* ---------------- HTML ---------------- */
  function htmlProbe(check) {
    var spec = JSON.stringify({
      dom: check.dom || [],
      text: check.text || [],
      not: check.not || [],
      attr: check.attr || [],
      act: check.act || [],
      count: check.count || [],
      css: check.css || []
    });
    return [
      "(function(){",
      "var S=" + spec + ";",
      "function send(ok,msg){try{parent.postMessage({mryCheck:1,ok:ok,msg:msg},'*')}catch(e){}}",
      "try{",
      "var acts=S.act||[];",
      "for(var a2=0;a2<acts.length;a2++){var el2=document.querySelector(acts[a2].sel);if(!el2){send(false,'مش لاقي '+acts[a2].sel);return}if(acts[a2].click){el2.click()}else{el2.value=acts[a2].value;el2.dispatchEvent(new Event('input',{bubbles:true}));el2.dispatchEvent(new Event('change',{bubbles:true}))}}",
      "var miss=[];",
      "for(var i=0;i<S.dom.length;i++){if(!document.querySelector(S.dom[i]))miss.push(S.dom[i])}",
      "var cl=document.body?document.body.cloneNode(true):null;",
      "if(cl){var sc=cl.querySelectorAll('script');for(var si=0;si<sc.length;si++){sc[si].parentNode.removeChild(sc[si])}}",
      "var body=cl?(cl.innerText||cl.textContent||''):'';",
      "var html=body;",
      "for(var j=0;j<S.text.length;j++){if(body.indexOf(S.text[j])===-1)miss.push('نص: '+S.text[j])}",
      "for(var k=0;k<S.not.length;k++){if(html.indexOf(S.not[k])!==-1)miss.push('شيل: '+S.not[k])}",
      "for(var q2=0;q2<(S.css||[]).length;q2++){var cq=S.css[q2];var eq=document.querySelector(cq.sel);if(!eq){miss.push(cq.sel);continue}var vq=window.getComputedStyle(eq)[cq.prop];var nq=parseFloat(vq);if(!(nq>=cq.min))miss.push(cq.sel+' '+cq.prop+'='+vq)}",
      "for(var c2=0;c2<(S.count||[]).length;c2++){var cc=S.count[c2];var got2=document.querySelectorAll(cc.sel).length;if(got2!==cc.n)miss.push(cc.sel+': متوقع '+cc.n+' وطلع '+got2)}",
      "for(var a=0;a<S.attr.length;a++){var it=S.attr[a];var el=document.querySelector(it.sel);if(!el){miss.push(it.sel);continue}if(!el.getAttribute(it.name)){miss.push(it.sel+' من غير '+it.name)}}",
      "send(miss.length===0, miss.join(' · '));",
      "}catch(e){send(false,'خطأ في الصفحة: '+(e&&e.message?e.message:e))}",
      "})();"
    ].join("\n");
  }

  function htmlCheck(check, code, status) {
    return import(url("../editor/js/runner-page.js")).then(function (mod) {
      return new Promise(function (resolve) {
        var token = "c" + Math.random().toString(36).slice(2);
        var box = document.createElement("div");
        box.style.cssText = "position:absolute;left:-9999px;top:0;width:640px;height:480px;overflow:hidden";
        var frame = document.createElement("iframe");
        frame.setAttribute("sandbox", "allow-scripts");
        frame.setAttribute("title", "تصحيح التمرين");
        frame.setAttribute("referrerpolicy", "no-referrer");
        var done = false, timer = null;
        function finish(v) {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          window.removeEventListener("message", onMsg);
          try { box.parentNode && box.parentNode.removeChild(box); } catch (e) {}
          resolve(v);
        }
        function onMsg(ev) {
          var d = ev && ev.data;
          if (!d || d.mryCheck !== 1) return;
          if (d.ok) return finish({ pass: true, msg: "تمام ✓ الصفحة فيها اللي التمرين طلبه." });
          return finish({ pass: false, msg: "ناقص في الصفحة: " + (d.msg || "مش واضح") });
        }
        window.addEventListener("message", onMsg);
        box.appendChild(frame);
        document.body.appendChild(box);
        /* الإطار المعزول مالوش localStorage — بنحط بديل في الذاكرة عشان
           تمارين التخزين تشتغل من غير ما نكسر عزل الإطار. */
        var files = [
          { name: "index.html", lang: "html", content: HTML_SHIM + String(code || "") },
          { name: "__check.js", lang: "js", content: htmlProbe(check) }
        ];
        try { frame.srcdoc = mod.buildDoc(files, token, false, false); }
        catch (e) { return finish({ pass: false, msg: "مش قادر أعرض الصفحة: " + String((e && e.message) || e) }); }
        timer = setTimeout(function () { finish({ pass: false, msg: "الصفحة واخدة وقت أطول من اللازم — يمكن فيه لفة مش بتقف." }); }, HTML_TIMEOUT);
      });
    }).catch(function (e) {
      return { pass: false, msg: "مش قادر أفتح إطار التصحيح: " + String((e && e.message) || e) };
    });
  }

  /* ---------------- نص (أوامر ترمنال / خطة مكتوبة) ---------------- */
  function textCheck(check, code) {
    var txt = String(code || "");
    var low = txt.toLowerCase();
    var lines = txt.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return { pass: false, msg: "اكتب الأول." };
    if (check.minLines && lines.length < check.minLines) {
      return { pass: false, msg: "محتاج " + check.minLines + " سطر على الأقل (كتبت " + lines.length + ")." };
    }
    var miss = [];
    (check.need || []).forEach(function (n) {
      if (low.indexOf(String(n).toLowerCase()) === -1) miss.push(String(n));
    });
    if (miss.length) return { pass: false, msg: "ناقص: " + miss.join(" · ") };
    var extra = [];
    (check.not || []).forEach(function (n) {
      if (low.indexOf(String(n).toLowerCase()) !== -1) extra.push(String(n));
    });
    if (extra.length) return { pass: false, msg: "شيل: " + extra.join(" · ") };
    return { pass: true, msg: "تمام ✓ كل العناصر المطلوبة موجودة." };
  }

  /* ---------------- JSON ---------------- */
  function jsonCheck(check, code) {
    var txt = String(code || "");
    var data;
    try { data = JSON.parse(txt); }
    catch (e1) {
      /* الإجابة ممكن تكون صفحة فيها المانيفست جواها — بناخد أول { لآخر } ونجرّب. */
      var a = txt.indexOf("{"), b = txt.lastIndexOf("}");
      if (a === -1 || b <= a) return { pass: false, msg: "ده مش JSON صحيح: " + String((e1 && e1.message) || e1) };
      try { data = JSON.parse(txt.slice(a, b + 1)); }
      catch (e2) { return { pass: false, msg: "ده مش JSON صحيح: " + String((e2 && e2.message) || e2) }; }
    }
    var want = check.keys || [];
    var missing = [];
    for (var i = 0; i < want.length; i++) if (!(want[i] in (data || {}))) missing.push(want[i]);
    if (missing.length) return { pass: false, msg: "ناقص في الـJSON: " + missing.join(" · ") };
    return { pass: true, msg: "تمام ✓ الـJSON مقروء وفيه المفاتيح المطلوبة." };
  }

  /* ---------------- الواجهة ---------------- */
  window.ACADEMY_CHECKS = {
    langs: ["javascript", "python", "sql", "html", "json", "text"],
    /* أدوات الاختبار الآلي — بتستخدم نفس دوال التشغيل اللي فوق، مش نسخة تانية. */
    _t: {
      pyProgram: pyProgram,
      sqlProgram: sqlProgram,
      judgePython: judgePython,
      judgeSql: judgeSql,
      htmlProbe: htmlProbe,
      htmlShim: HTML_SHIM,
      jsonCheck: jsonCheck,
      textCheck: textCheck,
      shapeFail: shapeFail,
      outLines: outLines
    },
    run: function (check, code, status) {
      check = check || {};
      status = status || function () {};
      var lang = check.lang || "javascript";
      try {
        if (lang === "python") return pythonCheck(check, code, status);
        if (lang === "sql") return sqlCheck(check, code, status);
        if (lang === "html") return htmlCheck(check, code, status);
        if (lang === "json") return Promise.resolve(jsonCheck(check, code));
        if (lang === "text") return Promise.resolve(textCheck(check, code));
      } catch (e) {
        return Promise.resolve({ pass: false, msg: "حصلت مشكلة في التشغيل: " + String((e && e.message) || e) });
      }
      return Promise.resolve({ pass: false, msg: "لغة التمرين مش مدعومة: " + lang });
    }
  };
})();
