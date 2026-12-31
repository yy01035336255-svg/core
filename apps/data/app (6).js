/* ============================================================
   محلل البيانات — CSV: فتح، فلترة، تجميع، رسم، تصدير
   كل حاجة على الجهاز. مفيش مكتبات خارجية.
   ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var state = { header: [], rows: [], numeric: [], result: [], mode: "rows" };

  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2400);
  }
  function num(v) {
    if (typeof v === "number") return v;
    var s = String(v == null ? "" : v).replace(/[٬,\s]/g, "").replace(/[٠-٩]/g, function (d) {
      return "٠١٢٣٤٥٦٧٨٩".indexOf(d);
    });
    if (s === "" || s === "-") return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function fmt(n) {
    if (!isFinite(n)) return "";
    var r = Math.round(n * 100) / 100;
    return r.toLocaleString("en-US");
  }

  /* ---------- CSV ---------- */
  function detectDelim(text) {
    var line = text.split(/\r?\n/)[0] || "";
    var counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
    var inQ = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && counts[c] != null) counts[c]++;
    }
    var best = ",", max = -1;
    Object.keys(counts).forEach(function (k) { if (counts[k] > max) { max = counts[k]; best = k; } });
    return best;
  }

  function parseCSV(text) {
    text = String(text || "").replace(/^\uFEFF/, "");
    var d = detectDelim(text);
    var rows = [], row = [], cur = "", inQ = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === d) { row.push(cur); cur = ""; }
        else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
        else if (c === "\r") { /* تجاهل */ }
        else cur += c;
      }
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) {
      return r.some(function (v) { return String(v).trim() !== ""; });
    });
  }

  function load(text) {
    var rows = parseCSV(text);
    if (rows.length < 2) { toast("محتاج صف عناوين وصف بيانات على الأقل"); return; }
    state.header = rows[0].map(function (h, i) { return String(h).trim() || ("عمود " + (i + 1)); });
    state.rows = rows.slice(1).map(function (r) {
      var o = {};
      state.header.forEach(function (h, i) { o[h] = r[i] == null ? "" : String(r[i]).trim(); });
      return o;
    });
    /* الأعمدة الرقمية */
    state.numeric = state.header.filter(function (h) {
      var vals = state.rows.map(function (r) { return r[h]; }).filter(function (v) { return v !== ""; });
      if (!vals.length) return false;
      var ok = vals.filter(function (v) { return isFinite(num(v)); }).length;
      return ok / vals.length >= 0.7;
    });

    $("loadCard").hidden = true;
    $("work").hidden = false;
    $("kRows").textContent = state.rows.length;
    $("kCols").textContent = state.header.length;
    $("kNum").textContent = state.numeric.length;

    fillSelect($("groupBy"), state.header, true);
    fillSelect($("measure"), state.numeric.length ? state.numeric : state.header, false);
    fillSelect($("filterCol"), state.header, true);
    run();
  }

  function fillSelect(sel, list, withNone) {
    sel.innerHTML = "";
    if (withNone) sel.appendChild(new Option("— من غير —", ""));
    list.forEach(function (h) { sel.appendChild(new Option(h, h)); });
  }

  /* ---------- تنفيذ ---------- */
  function filtered() {
    var col = $("filterCol").value, op = $("filterOp").value, val = $("filterVal").value.trim();
    if (!col || !op) return state.rows;
    if (op === "notempty") return state.rows.filter(function (r) { return String(r[col]).trim() !== ""; });
    if (!val) return state.rows;
    return state.rows.filter(function (r) {
      var cell = String(r[col]);
      if (op === "contains") return cell.toLowerCase().indexOf(val.toLowerCase()) > -1;
      if (op === "eq") return cell === val || num(cell) === num(val);
      var a = num(cell), b = num(val);
      if (!isFinite(a) || !isFinite(b)) return false;
      if (op === "gt") return a > b;
      if (op === "lt") return a < b;
      return true;
    });
  }

  function run() {
    var rows = filtered();
    var gb = $("groupBy").value, me = $("measure").value, ag = $("agg").value;

    if (!gb) {
      state.mode = "rows";
      state.result = rows;
      $("resTag").textContent = rows.length + " صف";
      $("hint").textContent = "بيانات من غير تجميع — كل الصفوف اللي عدّت الفلتر.";
      renderTable(state.header, rows.map(function (r) { return state.header.map(function (h) { return r[h]; }); }));
      drawChart(null);
      return;
    }

    var map = {};
    rows.forEach(function (r) {
      var k = String(r[gb] || "(فاضي)");
      if (!map[k]) map[k] = { key: k, sum: 0, count: 0, max: -Infinity, min: Infinity };
      var v = num(r[me]);
      map[k].count++;
      if (isFinite(v)) {
        map[k].sum += v;
        if (v > map[k].max) map[k].max = v;
        if (v < map[k].min) map[k].min = v;
      }
    });

    var out = Object.keys(map).map(function (k) {
      var o = map[k];
      var val = ag === "sum" ? o.sum
        : ag === "count" ? o.count
        : ag === "avg" ? (o.count ? o.sum / o.count : 0)
        : ag === "max" ? (isFinite(o.max) ? o.max : 0)
        : (isFinite(o.min) ? o.min : 0);
      return { key: k, val: val, count: o.count };
    }).sort(function (a, b) { return b.val - a.val; });

    state.mode = "group";
    state.result = out;
    var label = { sum: "مجموع", count: "عدد", avg: "متوسط", max: "أكبر", min: "أصغر" }[ag];
    $("resTag").textContent = out.length + " مجموعة";
    $("hint").textContent = label + " «" + (me || "—") + "» حسب «" + gb + "» من " + rows.length + " صف.";
    renderTable([gb, label + " " + (me || ""), "عدد الصفوف"], out.map(function (o) {
      return [o.key, fmt(o.val), o.count];
    }));
    drawChart(out);
  }

  function renderTable(header, rows) {
    var th = $("table").querySelector("thead");
    var tb = $("table").querySelector("tbody");
    th.innerHTML = ""; tb.innerHTML = "";
    var tr = document.createElement("tr");
    header.forEach(function (h) { tr.appendChild(el("th", null, h)); });
    th.appendChild(tr);
    rows.slice(0, 300).forEach(function (r) {
      var t = document.createElement("tr");
      r.forEach(function (v) {
        var td = el("td", isFinite(num(v)) && String(v).trim() !== "" ? "n" : "", String(v == null ? "" : v));
        t.appendChild(td);
      });
      tb.appendChild(t);
    });
  }

  /* ---------- الرسم ---------- */
  function drawChart(data) {
    var cv = $("chart");
    var ctx = cv.getContext("2d");
    var W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

    if (!data || !data.length) {
      $("chartTag").textContent = "اختار «اجمع حسب» عشان يترسم";
      ctx.fillStyle = "#9a9a9a";
      ctx.font = "16px 'Noto Kufi Arabic',Tahoma";
      ctx.textAlign = "center";
      ctx.fillText("الرسم بيظهر لما تجمّع البيانات", W / 2, H / 2);
      return;
    }

    var top = data.slice(0, 12);
    var max = Math.max.apply(null, top.map(function (d) { return d.val; }));
    var min = Math.min.apply(null, top.map(function (d) { return d.val; }));
    var span = max - (min < 0 ? min : 0) || 1;
    var padL = 90, padR = 16, padT = 16, padB = 46;
    var bw = (W - padL - padR) / top.length;

    ctx.strokeStyle = "#eee";
    for (var g = 0; g <= 4; g++) {
      var y = padT + (H - padT - padB) * g / 4;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = "#999"; ctx.font = "11px 'Noto Kufi Arabic',Tahoma";
      ctx.textAlign = "left";
      ctx.fillText(fmt(Math.round(max - span * g / 4)), 4, y + 4);
    }

    top.forEach(function (d, i) {
      var h = (d.val - (min < 0 ? min : 0)) / span * (H - padT - padB);
      var x = padL + i * bw + bw * 0.15;
      var y = H - padB - h;
      ctx.fillStyle = i === 0 ? "#facc15" : "#111";
      ctx.fillRect(x, y, bw * 0.7, Math.max(1, h));
      ctx.fillStyle = "#111";
      ctx.font = "700 11px 'Noto Kufi Arabic',Tahoma";
      ctx.textAlign = "center";
      var label = d.key.length > 12 ? d.key.slice(0, 11) + "…" : d.key;
      ctx.fillText(label, x + bw * 0.35, H - padB + 16);
      ctx.fillStyle = "#444";
      ctx.font = "11px 'Noto Kufi Arabic',Tahoma";
      ctx.fillText(fmt(d.val), x + bw * 0.35, H - padB + 32);
    });
    $("chartTag").textContent = "أعلى " + top.length;
  }

  /* ---------- تصدير ---------- */
  function exportCSV() {
    var lines = [];
    if (state.mode === "group") {
      lines.push([$("groupBy").value, "القيمة", "العدد"]);
      state.result.forEach(function (o) { lines.push([o.key, o.val, o.count]); });
    } else {
      lines.push(state.header);
      state.result.forEach(function (r) { lines.push(state.header.map(function (h) { return r[h]; })); });
    }
    var csv = lines.map(function (r) {
      return r.map(function (v) {
        var s = String(v == null ? "" : v);
        return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\n");
    var blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "result-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("نزل ملف CSV — بيفتح في إكسل بالعربي");
  }

  /* ---------- بيانات تجربة ---------- */
  var SAMPLE = "التاريخ,العميل,الخدمة,المبلغ,الحالة\n" +
    "2026-12-01,أحمد فتحي,شاشة أيفون,2450,مدفوع\n" +
    "2026-12-02,مصطفى كامل,بطارية,900,مدفوع\n" +
    "2026-12-03,ورشة النور,مصنعيات,1800,غير مدفوع\n" +
    "2026-12-05,أحمد فتحي,جراب,150,مدفوع\n" +
    "2026-12-07,سارة علي,شاشة سامسونج,1200,غير مدفوع\n" +
    "2026-12-09,مصطفى كامل,شاحن,250,مدفوع\n" +
    "2026-12-11,ورشة النور,مصنعيات,2400,مدفوع\n" +
    "2026-12-14,سارة علي,بطارية,700,مدفوع\n" +
    "2026-12-18,أحمد فتحي,شاشة أيفون,2450,غير مدفوع\n" +
    "2026-12-21,محمد سمير,صيانة سوفت,300,مدفوع";

  function bind() {
    $("btnFile").addEventListener("click", function () { $("file").click(); });
    $("file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { load(r.result); toast("اتفتح: " + f.name); };
      r.readAsText(f, "utf-8");
      e.target.value = "";
    });
    $("btnParse").addEventListener("click", function () {
      var t = $("paste").value.trim();
      if (!t) { toast("الصق بيانات أو اختار ملف"); return; }
      load(t);
    });
    $("btnSample").addEventListener("click", function () {
      $("paste").value = SAMPLE;
      load(SAMPLE);
      toast("بيانات تجربة — جرّب تجمع حسب العميل");
    });
    var drop = $("drop");
    ["dragenter", "dragover"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.style.borderColor = "#111"; });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.style.borderColor = ""; });
    });
    drop.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { load(r.result); toast("اتفتح: " + f.name); };
      r.readAsText(f, "utf-8");
    });
    $("btnRun").addEventListener("click", run);
    ["groupBy", "measure", "agg", "filterOp"].forEach(function (id) {
      $(id).addEventListener("change", run);
    });
    $("filterVal").addEventListener("input", run);
    $("btnReset").addEventListener("click", function () {
      $("filterVal").value = ""; $("filterCol").value = ""; $("filterOp").value = "contains";
      $("groupBy").value = ""; run();
    });
    $("btnExport").addEventListener("click", exportCSV);
  }

  document.addEventListener("DOMContentLoaded", bind);
})();
