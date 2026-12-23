/* ============================================================
   مستر يوسف — الجداول الإلكترونية (v3.55.0)
   ------------------------------------------------------------
   شبكة خلايا زي الشيتات: تكتب فيها أرقام أو معادلات
   (=A1+B2، =SUM(A1:A10)، =AVERAGE(...))، وتصدّر CSV
   أو تجيب CSV من جهازك. كله محلي، مفيش سيرفر ولا مفتاح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "sheets.v1";
  var DEFAULT_ROWS = 24;
  var DEFAULT_COLS = 10;
  var MAX_ROWS = 200;
  var MAX_COLS = 26;
  var FUNCS = ["SUM", "AVERAGE", "MIN", "MAX", "COUNT", "ABS", "ROUND", "PRODUCT"];

  /* ---------- أسماء الأعمدة ---------- */
  function colName(index) {
    var name = "";
    var n = index;
    do {
      name = String.fromCharCode(65 + (n % 26)) + name;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return name;
  }

  function colIndex(name) {
    var out = 0;
    var s = String(name || "").toUpperCase();
    for (var i = 0; i < s.length; i += 1) out = out * 26 + (s.charCodeAt(i) - 64);
    return out - 1;
  }

  function cellId(row, col) {
    return colName(col) + (row + 1);
  }

  function parseRef(ref) {
    var m = String(ref || "").toUpperCase().match(/^([A-Z]+)([0-9]+)$/);
    if (!m) return null;
    var col = colIndex(m[1]);
    var row = Number(m[2]) - 1;
    if (row < 0 || col < 0) return null;
    return { row: row, col: col, id: cellId(row, col) };
  }

  function isNumeric(text) {
    var s = String(text == null ? "" : text).trim();
    if (!s) return false;
    return /^-?[0-9]*\.?[0-9]+([eE][-+]?[0-9]+)?$/.test(s) || /^-?[0-9]+\.?$/.test(s);
  }

  function toNumber(text) {
    var s = String(text == null ? "" : text).trim().replace(/,/g, "");
    if (!s) return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function formatNumber(n) {
    if (!isFinite(n)) return "#NUM!";
    var rounded = Math.round(n * 1e10) / 1e10;
    if (Math.abs(rounded) < 1e-12) return "0";
    return String(rounded);
  }

  /* ---------- محرّك المعادلات ---------- */
  function tokenize(src) {
    var tokens = [];
    var s = String(src || "");
    var i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (/\s/.test(ch)) { i += 1; continue; }
      if (/[0-9.]/.test(ch)) {
        var num = "";
        while (i < s.length && /[0-9.]/.test(s[i])) { num += s[i]; i += 1; }
        tokens.push({ type: "num", value: Number(num) });
        continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        var word = "";
        while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) { word += s[i]; i += 1; }
        if (s[i] === ":") {
          i += 1;
          var second = "";
          while (i < s.length && /[A-Za-z0-9]/.test(s[i])) { second += s[i]; i += 1; }
          tokens.push({ type: "range", from: word.toUpperCase(), to: second.toUpperCase() });
        } else if (s[i] === "(") {
          tokens.push({ type: "func", name: word.toUpperCase() });
        } else {
          tokens.push({ type: "ref", value: word.toUpperCase() });
        }
        continue;
      }
      if ("+-*/^(),%".indexOf(ch) > -1) {
        tokens.push({ type: ch });
        i += 1;
        continue;
      }
      return null;
    }
    return tokens;
  }

  function makeError(code) {
    return { error: code };
  }

  function evalTokens(tokens, ctx) {
    var pos = 0;

    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }

    function expr() {
      var left = term();
      while (peek() && (peek().type === "+" || peek().type === "-")) {
        var op = next().type;
        var right = term();
        if (left.error) return left;
        if (right.error) return right;
        left = { value: op === "+" ? left.value + right.value : left.value - right.value };
      }
      return left;
    }

    function term() {
      var left = power();
      while (peek() && (peek().type === "*" || peek().type === "/")) {
        var op = next().type;
        var right = power();
        if (left.error) return left;
        if (right.error) return right;
        if (op === "/") {
          if (right.value === 0) return makeError("#DIV/0!");
          left = { value: left.value / right.value };
        } else {
          left = { value: left.value * right.value };
        }
      }
      return left;
    }

    function power() {
      var left = unary();
      while (peek() && peek().type === "^") {
        next();
        var right = unary();
        if (left.error) return left;
        if (right.error) return right;
        left = { value: Math.pow(left.value, right.value) };
      }
      return left;
    }

    function unary() {
      if (peek() && peek().type === "-") { next(); var v = unary(); return v.error ? v : { value: -v.value }; }
      if (peek() && peek().type === "+") { next(); return unary(); }
      return primary();
    }

    function primary() {
      var token = next();
      if (!token) return makeError("#SYNTAX!");
      if (token.type === "num") return { value: token.value };
      if (token.type === "ref") {
        var ref = parseRef(token.value);
        if (!ref) return makeError("#REF!");
        return ctx.readCell(ref.id);
      }
      if (token.type === "range") return { range: { from: token.from, to: token.to } };
      if (token.type === "func") {
        var args = [];
        if (peek() && peek().type === "(") next();
        if (peek() && peek().type !== ")") {
          args.push(expr());
          while (peek() && peek().type === ",") { next(); args.push(expr()); }
        }
        if (!peek() || peek().type !== ")") return makeError("#SYNTAX!");
        next();
        return applyFunc(token.name, args, ctx);
      }
      if (token.type === "(") {
        var inner = expr();
        if (!peek() || peek().type !== ")") return makeError("#SYNTAX!");
        next();
        return inner;
      }
      return makeError("#SYNTAX!");
    }

    return expr();
  }

  function rangeValues(from, to, ctx) {
    var a = parseRef(from);
    var b = parseRef(to);
    if (!a || !b) return null;
    var r1 = Math.min(a.row, b.row), r2 = Math.max(a.row, b.row);
    var c1 = Math.min(a.col, b.col), c2 = Math.max(a.col, b.col);
    var values = [];
    for (var r = r1; r <= r2; r += 1) {
      for (var c = c1; c <= c2; c += 1) {
        var v = ctx.readCell(cellId(r, c));
        if (v && v.error) return v;
        values.push(v);
      }
    }
    return values;
  }

  function applyFunc(name, args, ctx) {
    var nums = [];
    for (var i = 0; i < args.length; i += 1) {
      var arg = args[i];
      if (!arg) continue;
      if (arg.error) return arg;
      if (arg.range) {
        var expanded = ctx.range(arg.range.from, arg.range.to);
        if (expanded && expanded.error) return expanded;
        for (var k = 0; k < expanded.length; k += 1) {
          if (expanded[k] && !expanded[k].error && !expanded[k].text && !expanded[k].empty) nums.push(expanded[k].value);
        }
        continue;
      }
      if (arg.value !== undefined) nums.push(arg.value);
    }
    var list = nums;
    if (name === "SUM") {
      var total = 0;
      list.forEach(function (n) { total += n; });
      return { value: total };
    }
    if (name === "PRODUCT") {
      if (!list.length) return { value: 0 };
      var prod = 1;
      list.forEach(function (n) { prod *= n; });
      return { value: prod };
    }
    if (name === "AVERAGE") {
      if (!list.length) return makeError("#DIV/0!");
      var sum = 0;
      list.forEach(function (n) { sum += n; });
      return { value: sum / list.length };
    }
    if (name === "MIN") return { value: list.length ? Math.min.apply(null, list) : 0 };
    if (name === "MAX") return { value: list.length ? Math.max.apply(null, list) : 0 };
    if (name === "COUNT") return { value: list.length };
    if (name === "ABS") return { value: Math.abs(list[0] || 0) };
    if (name === "ROUND") {
      var digits = list.length > 1 ? Math.round(list[1]) : 0;
      var factor = Math.pow(10, digits);
      return { value: Math.round((list[0] || 0) * factor) / factor };
    }
    return makeError("#NAME?");
  }

  /* ---------- تقييم خلية واحدة ---------- */
  function createEngine(cells) {
    var memo = {};
    var visiting = {};

    function rawOf(id) {
      return cells[id] == null ? "" : String(cells[id]);
    }

    function valueOf(id) {
      if (Object.prototype.hasOwnProperty.call(memo, id)) return memo[id];
      if (visiting[id]) return makeError("#CYCLE!");
      var raw = rawOf(id);
      if (!raw.trim()) { memo[id] = { value: 0, empty: true, raw: raw }; return memo[id]; }
      if (raw[0] !== "=") {
        var result = isNumeric(raw) ? { value: toNumber(raw), raw: raw } : { value: raw, text: true, raw: raw };
        memo[id] = result;
        return result;
      }
      visiting[id] = true;
      var tokens = tokenize(raw.slice(1));
      if (!tokens) { visiting[id] = false; memo[id] = makeError("#SYNTAX!"); return memo[id]; }
      var ctx = {
        range: function (from, to) {
          var a = parseRef(from);
          var b = parseRef(to);
          if (!a || !b) return makeError("#REF!");
          var r1 = Math.min(a.row, b.row), r2 = Math.max(a.row, b.row);
          var c1 = Math.min(a.col, b.col), c2 = Math.max(a.col, b.col);
          var values = [];
          for (var rr = r1; rr <= r2; rr += 1) {
            for (var cc = c1; cc <= c2; cc += 1) values.push(valueOf(cellId(rr, cc)));
          }
          return values;
        },
        readCell: function (refId) {
          var v = valueOf(refId);
          if (v && v.error) return v;
          if (v && v.text) return makeError("#VALUE!");
          return { value: v ? v.value : 0 };
        }
      };
      var out;
      try { out = evalTokens(tokens, ctx); } catch (error) { out = makeError("#ERROR!"); }
      visiting[id] = false;
      if (!out || out.error) { memo[id] = out || makeError("#ERROR!"); return memo[id]; }
      memo[id] = { value: out.value, raw: raw, formula: true };
      return memo[id];
    }

    function displayOf(id) {
      var v = valueOf(id);
      if (v.error) return v.error;
      if (v.text) return String(v.value);
      if (v.empty) return "";
      return formatNumber(v.value);
    }

    return { valueOf: valueOf, displayOf: displayOf, rawOf: rawOf };
  }

  /* ---------- CSV ---------- */
  function parseCsv(text) {
    var rows = [];
    var row = [];
    var cell = "";
    var quoted = false;
    var s = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    for (var i = 0; i < s.length; i += 1) {
      var ch = s[i];
      if (quoted) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 1; }
          else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === ",") { row.push(cell); cell = ""; continue; }
      if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; continue; }
      cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (v) { return String(v).trim() !== ""; }); });
  }

  function toCsv(state, engine) {
    var lines = [];
    var maxRow = 0;
    var maxCol = 0;
    Object.keys(state.cells).forEach(function (id) {
      var ref = parseRef(id);
      if (!ref) return;
      if (ref.row > maxRow) maxRow = ref.row;
      if (ref.col > maxCol) maxCol = ref.col;
    });
    for (var r = 0; r <= maxRow; r += 1) {
      var parts = [];
      for (var c = 0; c <= maxCol; c += 1) {
        var id = cellId(r, c);
        var raw = state.cells[id] == null ? "" : String(state.cells[id]);
        var out = raw[0] === "=" ? engine.displayOf(id) : raw;
        if (out.indexOf(",") > -1 || out.indexOf('"') > -1 || out.indexOf("\n") > -1) {
          out = '"' + out.replace(/"/g, '""') + '"';
        }
        parts.push(out);
      }
      lines.push(parts.join(","));
    }
    return lines.join("\n");
  }

  /* ---------- الواجهة ---------- */
  function initSheetsPanel() {
    var gridEl = $("sh-grid"), statusEl = $("sh-status"), labelEl = $("sh-cell-label");
    var formulaEl = $("sh-formula"), statsEl = $("sh-stats");
    if (!gridEl) return;

    var state = { rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {} };
    var engine = createEngine(state.cells);
    var active = "A1";
    var inputs = {};

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try {
        var payload = { rows: state.rows, cols: state.cols, cells: state.cells, at: Date.now() };
        return store.set(KEY, JSON.stringify(payload));
      } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        var data = JSON.parse(raw);
        if (!data || !data.cells) return false;
        state.rows = Math.min(Math.max(Number(data.rows) || DEFAULT_ROWS, 4), MAX_ROWS);
        state.cols = Math.min(Math.max(Number(data.cols) || DEFAULT_COLS, 2), MAX_COLS);
        state.cells = data.cells || {};
        return true;
      } catch (error) { return false; }
    }

    function renderGrid() {
      inputs = {};
      var table = document.createElement("table");
      table.className = "sh-table";
      var thead = document.createElement("thead");
      var headRow = document.createElement("tr");
      var corner = document.createElement("th");
      corner.className = "sh-corner";
      corner.textContent = "";
      headRow.appendChild(corner);
      for (var c = 0; c < state.cols; c += 1) {
        var th = document.createElement("th");
        th.className = "sh-col";
        th.textContent = colName(c);
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = document.createElement("tbody");
      for (var r = 0; r < state.rows; r += 1) {
        var tr = document.createElement("tr");
        var rowHead = document.createElement("th");
        rowHead.className = "sh-row";
        rowHead.textContent = String(r + 1);
        tr.appendChild(rowHead);
        for (var col = 0; col < state.cols; col += 1) {
          var id = cellId(r, col);
          var td = document.createElement("td");
          var input = document.createElement("input");
          input.type = "text";
          input.className = "sh-cell";
          input.id = "sh-c-" + id;
          input.setAttribute("data-cell", id);
          input.setAttribute("aria-label", "خلية " + id);
          input.spellcheck = false;
          input.value = engine.displayOf(id);
          td.appendChild(input);
          tr.appendChild(td);
          inputs[id] = input;
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      gridEl.innerHTML = "";
      gridEl.appendChild(table);
    }

    function refreshValues() {
      engine = createEngine(state.cells);
      Object.keys(inputs).forEach(function (id) {
        var input = inputs[id];
        if (!input) return;
        if (document.activeElement === input && input.getAttribute("data-editing") === "1") return;
        input.value = engine.displayOf(id);
        input.classList.toggle("sh-formula-cell", String(state.cells[id] || "").charAt(0) === "=");
        input.classList.toggle("sh-error-cell", input.value.charAt(0) === "#");
      });
      updateStats();
    }

    function updateStats() {
      if (!statsEl) return;
      var count = 0;
      var sum = 0;
      Object.keys(state.cells).forEach(function (id) {
        var v = engine.valueOf(id);
        if (v && !v.error && !v.text && !v.empty) { count += 1; sum += v.value; }
      });
      statsEl.textContent = "خلايا فيها أرقام: " + arNum(count) + " · المجموع: " + arNum(formatNumber(sum));
    }

    function arNum(value) {
      return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
    }

    function setActive(id) {
      active = id;
      if (labelEl) labelEl.textContent = id;
      if (formulaEl) {
        var raw = state.cells[id] == null ? "" : String(state.cells[id]);
        formulaEl.value = raw;
      }
      Object.keys(inputs).forEach(function (key) {
        inputs[key].classList.toggle("sh-active", key === id);
      });
    }

    function commitCell(id, raw) {
      var text = String(raw == null ? "" : raw);
      if (text === "") delete state.cells[id];
      else state.cells[id] = text;
      refreshValues();
      save();
      setStatus("اتحفظ ✓", "ok");
    }

    gridEl.addEventListener("focusin", function (event) {
      var input = event.target;
      if (!input || !input.getAttribute) return;
      var id = input.getAttribute("data-cell");
      if (!id) return;
      input.setAttribute("data-editing", "1");
      input.value = state.cells[id] == null ? "" : String(state.cells[id]);
      setActive(id);
    });

    gridEl.addEventListener("focusout", function (event) {
      var input = event.target;
      if (!input || !input.getAttribute) return;
      var id = input.getAttribute("data-cell");
      if (!id) return;
      input.removeAttribute("data-editing");
      commitCell(id, input.value);
      input.value = engine.displayOf(id);
    });

    gridEl.addEventListener("input", function (event) {
      var input = event.target;
      if (!input || !input.getAttribute) return;
      var id = input.getAttribute("data-cell");
      if (!id) return;
      if (formulaEl && id === active) formulaEl.value = input.value;
    });

    gridEl.addEventListener("keydown", function (event) {
      var input = event.target;
      if (!input || !input.getAttribute) return;
      var id = input.getAttribute("data-cell");
      if (!id) return;
      var ref = parseRef(id);
      if (!ref) return;
      var moved = null;
      if (event.key === "Enter") { moved = { row: Math.min(ref.row + 1, state.rows - 1), col: ref.col }; }
      else if (event.key === "ArrowDown") { moved = { row: Math.min(ref.row + 1, state.rows - 1), col: ref.col }; }
      else if (event.key === "ArrowUp") { moved = { row: Math.max(ref.row - 1, 0), col: ref.col }; }
      else if (event.key === "Tab") {
        moved = ref.col + 1 < state.cols ? { row: ref.row, col: ref.col + 1 } : { row: Math.min(ref.row + 1, state.rows - 1), col: 0 };
      }
      if (moved) {
        event.preventDefault();
        input.blur();
        var nextId = cellId(moved.row, moved.col);
        var nextInput = inputs[nextId];
        if (nextInput) nextInput.focus();
      }
    });

    if (formulaEl) {
      formulaEl.addEventListener("change", function () {
        commitCell(active, formulaEl.value);
        var input = inputs[active];
        if (input) input.value = engine.displayOf(active);
      });
      formulaEl.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          commitCell(active, formulaEl.value);
          var input = inputs[active];
          if (input) input.value = engine.displayOf(active);
        }
      });
    }

    function addRow() {
      if (state.rows >= MAX_ROWS) { setStatus("خلاص، " + arNum(MAX_ROWS) + " صف أقصى حاجة.", "bad"); return; }
      state.rows += 1;
      renderGrid();
      refreshValues();
      save();
      setStatus("زوّدنا صف ✓", "ok");
    }

    function addCol() {
      if (state.cols >= MAX_COLS) { setStatus("خلاص، " + arNum(MAX_COLS) + " عمود أقصى حاجة.", "bad"); return; }
      state.cols += 1;
      renderGrid();
      refreshValues();
      save();
      setStatus("زوّدنا عمود ✓", "ok");
    }

    var addRowBtn = $("sh-add-row"), addColBtn = $("sh-add-col");
    if (addRowBtn) addRowBtn.addEventListener("click", addRow);
    if (addColBtn) addColBtn.addEventListener("click", addCol);

    var clearBtn = $("sh-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!window.confirm("هتمسح كل الخلايا. متأكد؟")) return;
        state.cells = {};
        renderGrid();
        refreshValues();
        save();
        setStatus("الشيت اتفضّى ✓", "ok");
      });
    }

    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (error) { return false; }
    }

    var csvOut = $("sh-csv-out");
    if (csvOut) {
      csvOut.addEventListener("click", function () {
        var csv = toCsv(state, engine);
        if (!csv.trim()) { setStatus("مفيش بيانات تتصدّر.", "bad"); return; }
        var ok = download(csv, "sheet.csv", "text/csv;charset=utf-8");
        setStatus(ok ? "نزل ملف CSV ✓" : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    var fileEl = $("sh-file"), pickBtn = $("sh-pick");
    if (pickBtn && fileEl) {
      pickBtn.addEventListener("click", function () { fileEl.click(); });
      fileEl.addEventListener("change", function () {
        var file = fileEl.files && fileEl.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var rows = parseCsv(reader.result);
          if (!rows.length) { setStatus("الملف فاضي.", "bad"); return; }
          state.cells = {};
          state.rows = Math.min(Math.max(rows.length, 4), MAX_ROWS);
          state.cols = Math.min(Math.max(rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0), 2), MAX_COLS);
          rows.forEach(function (row, r) {
            row.forEach(function (value, c) {
              if (String(value).trim() === "") return;
              state.cells[cellId(r, c)] = String(value);
            });
          });
          renderGrid();
          refreshValues();
          save();
          setStatus("اتحمّل " + arNum(rows.length) + " صف ✓", "ok");
        };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(file);
      });
    }

    var sampleBtn = $("sh-sample");
    if (sampleBtn) {
      sampleBtn.addEventListener("click", function () {
        state.cells = {
          A1: "البند", B1: "الكمية", C1: "السعر", D1: "الإجمالي",
          A2: "ورق", B2: "4", C2: "35", D2: "=B2*C2",
          A3: "حبر", B3: "2", C3: "180", D3: "=B3*C3",
          A4: "ملفات", B4: "10", C4: "12", D4: "=B4*C4",
          A5: "المجموع", D5: "=SUM(D2:D4)",
          A6: "المتوسط", D6: "=AVERAGE(D2:D4)"
        };
        state.rows = Math.max(state.rows, 12);
        state.cols = Math.max(state.cols, 6);
        renderGrid();
        refreshValues();
        save();
        setStatus("مثال جاهز ✓ — جرّب تعدّل الأرقام.", "ok");
      });
    }

    load();
    renderGrid();
    refreshValues();
    setActive("A1");
    if (!Object.keys(state.cells).length) setStatus("اكتب في أي خلية، أو ابدأ بمثال جاهز.", "");
  }

  window.CoreSheets = {
    init: initSheetsPanel,
    colName: colName,
    cellId: cellId,
    parseRef: parseRef,
    createEngine: createEngine,
    parseCsv: parseCsv,
    toCsv: toCsv,
    formatNumber: formatNumber,
    isNumeric: isNumeric
  };

  try { initSheetsPanel(); } catch (error) { console.error("sheets panel failed", error); }
})();
