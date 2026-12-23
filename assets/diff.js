/* ============================================================
   مستر يوسف — المقارنة (v3.48.0)
   ------------------------------------------------------------
   قارن نصين سطر بسطر (LCS حقيقي)، والمحذوف بالأحمر والمضاف
   بالأخضر، وكلمة بكلمة جوه السطر لو الاتنين متشابهين.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;

  function normalizeLine(line, options) {
    var value = String(line == null ? "" : line);
    if (options.ignoreSpace) value = value.replace(/\s+/g, " ").trim();
    if (options.ignoreCase) value = value.toLowerCase();
    return value;
  }

  // LCS على السطور — بيرجّع قائمة عمليات: same / add / del
  function diffLines(oldLines, newLines, options) {
    var a = oldLines.map(function (line) { return normalizeLine(line, options); });
    var b = newLines.map(function (line) { return normalizeLine(line, options); });

    var n = a.length;
    var m = b.length;
    var ops = [];

    if (n * m > 400000) {
      // ملفات كبيرة: مقارنة بالبداية والنهاية وبعدها نحط الباقي كتغيير واحد
      var start = 0;
      while (start < n && start < m && a[start] === b[start]) start++;
      var endA = n - 1;
      var endB = m - 1;
      while (endA >= start && endB >= start && a[endA] === b[endB]) { endA--; endB--; }
      for (var s = 0; s < start; s++) ops.push({ type: "same", text: oldLines[s] });
      for (var d = start; d <= endA; d++) ops.push({ type: "del", text: oldLines[d] });
      for (var ad = start; ad <= endB; ad++) ops.push({ type: "add", text: newLines[ad] });
      for (var e = endA + 1; e < n; e++) ops.push({ type: "same", text: oldLines[e] });
      return ops;
    }

    var table = [];
    for (var i = 0; i <= n; i++) {
      table.push(new Array(m + 1).fill(0));
    }
    for (var r = n - 1; r >= 0; r--) {
      for (var c = m - 1; c >= 0; c--) {
        table[r][c] = a[r] === b[c] ? table[r + 1][c + 1] + 1 : Math.max(table[r + 1][c], table[r][c + 1]);
      }
    }

    var x = 0;
    var y = 0;
    while (x < n && y < m) {
      if (a[x] === b[y]) { ops.push({ type: "same", text: oldLines[x] }); x++; y++; }
      else if (table[x + 1][y] >= table[x][y + 1]) { ops.push({ type: "del", text: oldLines[x] }); x++; }
      else { ops.push({ type: "add", text: newLines[y] }); y++; }
    }
    while (x < n) { ops.push({ type: "del", text: oldLines[x] }); x++; }
    while (y < m) { ops.push({ type: "add", text: newLines[y] }); y++; }
    return ops;
  }

  // فرق كلمة بكلمة بين سطرين
  function diffWords(oldText, newText) {
    var a = String(oldText || "").split(/(\s+)/).filter(function (part) { return part !== ""; });
    var b = String(newText || "").split(/(\s+)/).filter(function (part) { return part !== ""; });
    var n = a.length;
    var m = b.length;
    var table = [];
    for (var i = 0; i <= n; i++) table.push(new Array(m + 1).fill(0));
    for (var r = n - 1; r >= 0; r--) {
      for (var c = m - 1; c >= 0; c--) {
        table[r][c] = a[r] === b[c] ? table[r + 1][c + 1] + 1 : Math.max(table[r + 1][c], table[r][c + 1]);
      }
    }
    var left = [];
    var right = [];
    var x = 0;
    var y = 0;
    while (x < n && y < m) {
      if (a[x] === b[y]) { left.push({ text: a[x], kind: "same" }); right.push({ text: b[y], kind: "same" }); x++; y++; }
      else if (table[x + 1][y] >= table[x][y + 1]) { left.push({ text: a[x], kind: "del" }); x++; }
      else { right.push({ text: b[y], kind: "add" }); y++; }
    }
    while (x < n) { left.push({ text: a[x], kind: "del" }); x++; }
    while (y < m) { right.push({ text: b[y], kind: "add" }); y++; }
    return { left: left, right: right };
  }

  function buildPairs(ops) {
    // نجمع كل بلوك تغيير مع بعضه عشان نعرض القديم قصاد الجديد
    var rows = [];
    var i = 0;
    while (i < ops.length) {
      if (ops[i].type === "same") { rows.push({ type: "same", text: ops[i].text }); i++; continue; }
      var dels = [];
      var adds = [];
      while (i < ops.length && ops[i].type !== "same") {
        if (ops[i].type === "del") dels.push(ops[i].text);
        else adds.push(ops[i].text);
        i++;
      }
      var pairs = Math.max(dels.length, adds.length);
      for (var k = 0; k < pairs; k++) {
        rows.push({ type: "change", before: dels[k], after: adds[k] });
      }
    }
    return rows;
  }

  function render(rows, options) {
    var out = $("diff-out");
    if (!out) return;
    out.innerHTML = "";
    out.hidden = false;
    rows.forEach(function (row) {
      if (row.type === "same") {
        var same = el("div", "diff-row diff-same");
        same.appendChild(el("span", "diff-sign", " "));
        same.appendChild(el("span", "diff-text", row.text));
        out.appendChild(same);
        return;
      }
      if (row.before !== undefined) {
        var del = el("div", "diff-row diff-del");
        del.appendChild(el("span", "diff-sign", "−"));
        var delText = el("span", "diff-text");
        if (options.words && row.after !== undefined) {
          var wordDiff = diffWords(row.before, row.after);
          wordDiff.left.forEach(function (part) {
            var span = el("span", part.kind === "del" ? "diff-word-del" : "", part.text);
            delText.appendChild(span);
          });
        } else {
          delText.textContent = row.before;
        }
        del.appendChild(delText);
        out.appendChild(del);
      }
      if (row.after !== undefined) {
        var add = el("div", "diff-row diff-add");
        add.appendChild(el("span", "diff-sign", "+"));
        var addText = el("span", "diff-text");
        if (options.words && row.before !== undefined) {
          var wordDiff2 = diffWords(row.before, row.after);
          wordDiff2.right.forEach(function (part) {
            var span = el("span", part.kind === "add" ? "diff-word-add" : "", part.text);
            addText.appendChild(span);
          });
        } else {
          addText.textContent = row.after;
        }
        add.appendChild(addText);
        out.appendChild(add);
      }
    });
  }

  function initDiffPanel() {
    var aEl = $("diff-a"), bEl = $("diff-b"), runBtn = $("diff-run"), swapBtn = $("diff-swap");
    var statusEl = $("diff-status"), statsEl = $("diff-stats"), outEl = $("diff-out"), actions = $("diff-actions");
    var spaceEl = $("diff-ignore-space"), caseEl = $("diff-ignore-case"), wordsEl = $("diff-words");
    if (!aEl || !runBtn) return;
    var last = { text: "", added: 0, removed: 0 };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function options() {
      return {
        ignoreSpace: !!(spaceEl && spaceEl.checked),
        ignoreCase: !!(caseEl && caseEl.checked),
        words: !!(wordsEl && wordsEl.checked)
      };
    }

    function compare() {
      var oldText = aEl.value;
      var newText = bEl.value;
      if (!oldText.trim() && !newText.trim()) { setStatus("حط النصين الأول.", "bad"); return; }
      var opts = options();
      var ops = diffLines(oldText.split(/\r?\n/), newText.split(/\r?\n/), opts);
      var rows = buildPairs(ops);
      var added = ops.filter(function (op) { return op.type === "add"; }).length;
      var removed = ops.filter(function (op) { return op.type === "del"; }).length;

      render(rows, opts);
      if (statsEl) {
        statsEl.hidden = false;
        statsEl.textContent = added === 0 && removed === 0
          ? "مفيش أي فرق — النصين زي بعض."
          : "+" + added + " سطر مضاف · −" + removed + " سطر محذوف · " + rows.filter(function (row) { return row.type === "same"; }).length + " سطر زي ما هو";
      }
      last = {
        text: rows.map(function (row) {
          if (row.type === "same") return "  " + row.text;
          if (row.type === "change") {
            var lines = [];
            if (row.before !== undefined) lines.push("- " + row.before);
            if (row.after !== undefined) lines.push("+ " + row.after);
            return lines.join("\n");
          }
          return row.text;
        }).join("\n"),
        added: added,
        removed: removed
      };
      buildActions();
      setStatus(added === 0 && removed === 0 ? "زي بعض ✓" : "تم ✓", "ok");
    }

    function buildActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      var copy = el("button", "mini", "📋 انسخ الفرق");
      copy.type = "button";
      copy.addEventListener("click", function () {
        try { navigator.clipboard.writeText(last.text); setStatus("اتنسخ ✓", "ok"); }
        catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
      });
      actions.appendChild(copy);

      var download = el("button", "mini primary", "⬇️ نزّل تقرير");
      download.type = "button";
      download.addEventListener("click", function () {
        var head = "المقارنة — +" + last.added + " / −" + last.removed + "\n\n";
        var blob = new Blob([head + last.text], { type: "text/plain;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = "diff.txt";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      });
      actions.appendChild(download);
    }

    runBtn.addEventListener("click", compare);
    if (swapBtn) {
      swapBtn.addEventListener("click", function () {
        var tmp = aEl.value;
        aEl.value = bEl.value;
        bEl.value = tmp;
        setStatus("اتبدلوا — اضغط قارن.");
      });
    }

    [["diff-pick-a", "diff-file-a", aEl], ["diff-pick-b", "diff-file-b", bEl]].forEach(function (pair) {
      var pick = $(pair[0]);
      var file = $(pair[1]);
      var target = pair[2];
      if (!pick || !file) return;
      pick.addEventListener("click", function () { file.click(); });
      file.addEventListener("change", function () {
        var chosen = file.files && file.files[0];
        if (!chosen) return;
        var reader = new FileReader();
        reader.onload = function () { target.value = String(reader.result || ""); setStatus("الملف اتحمّل ✓ — اضغط قارن.", "ok"); };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(chosen);
      });
    });
  }

  window.CoreDiff = { init: initDiffPanel, lines: diffLines, words: diffWords };

  try { initDiffPanel(); } catch (error) { console.error("diff panel failed", error); }
})();
