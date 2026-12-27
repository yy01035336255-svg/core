/* ============================================================
   مستر يوسف — متابعة المخزون (v3.79.0)
   ------------------------------------------------------------
   كميات الأصناف، حد أدنى للتنبيه، وزيادة/خصم بضغطة.
   ولما حاجة تقرب تخلص، بتظهر في قايمة «قرب يخلص» وتقدر تنسخها.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "stock.items.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 200))); }

  function setStatus(text, tone) {
    var el = $("st-status");
    if (!el) {
      // القسم مالوش خانة حالة في الصفحة — بنعملها أول مرة بعد القايمة
      var anchor = $("st-list");
      if (!anchor || !anchor.parentElement) return;
      el = document.createElement("span");
      el.id = "st-status";
      el.className = "status";
      anchor.parentElement.insertBefore(el, anchor.nextSibling);
    }
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function isLow(item) { return Number(item.qty) <= Number(item.min || 0); }

  function lowList(list) { return list.filter(isLow); }

  function restockText(list) {
    var low = lowList(list);
    if (!low.length) return "";
    return "*محتاج أطلب:*\n" + low.map(function (item) {
      return "• " + item.name + " — باقي " + fmt(item.qty) + (item.unit ? " " + item.unit : "");
    }).join("\n");
  }

  /* زرار تراجع بعد أي حذف — بيرجّع الصنف من سلة المهملات */
  function showUndo(entry) {
    var status = $("st-status");
    var listBox = $("st-list");
    var anchor = status || listBox;
    if (!anchor || !anchor.parentElement) return;
    var old = document.getElementById("st-undo");
    if (old) old.remove();
    var btn = document.createElement("button");
    btn.id = "st-undo";
    btn.type = "button";
    btn.className = "mini";
    btn.textContent = "تراجع";
    btn.style.marginInlineStart = "8px";
    btn.addEventListener("click", function () {
      var back = window.CoreData && window.CoreData.restoreTrash ? window.CoreData.restoreTrash(entry.id) : null;
      if (back) { render(); setStatus("رجعت «" + back.name + "».", "ok"); }
      else setStatus("مقدرتش أرجّعها — يمكن اتمسحت من السلة.", "bad");
      btn.remove();
    });
    anchor.parentElement.insertBefore(btn, anchor.nextSibling);
  }

  /* استيراد أصناف من CSV: name,qty,unit,price,min — أول سطر ممكن يكون عناوين */
  function parseCsv(text) {
    var lines = String(text || "").replace(/\r/g, "").split("\n").filter(function (line) { return line.trim(); });
    if (!lines.length) return [];
    var head = lines[0].toLowerCase();
    if (/name|اسم|صنف/.test(head)) lines = lines.slice(1);
    return lines.map(function (line) {
      var parts = line.split(",").map(function (cell) { return cell.trim(); });
      return {
        name: parts[0] || "",
        qty: Number(parts[1]) || 0,
        unit: parts[2] || "قطعة",
        price: parts[3] === undefined || parts[3] === "" ? "" : Number(parts[3]),
        min: Number(parts[4]) || 0
      };
    }).filter(function (row) { return row.name; });
  }

  function importRows(rows) {
    var list = load();
    var added = 0, updated = 0;
    rows.forEach(function (row) {
      var hit = list.filter(function (x) { return String(x.name || "").trim() === row.name; })[0];
      if (hit) { hit.qty = row.qty; if (row.unit) hit.unit = row.unit; if (row.price !== "") hit.price = row.price; hit.min = row.min; updated += 1; }
      else { list.push(row); added += 1; }
    });
    save(list);
    render();
    return { added: added, updated: updated, total: list.length };
  }

  function importUi() {
    var anchor = $("st-list");
    if (!anchor || !anchor.parentElement) return;
    if (document.getElementById("st-import")) return;
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.id = "st-import-file";
    input.style.display = "none";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini";
    btn.id = "st-import";
    btn.textContent = "📥 استورد CSV";
    btn.style.marginInlineStart = "8px";
    btn.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var res = importRows(parseCsv(String(reader.result || "")));
          setStatus("استوردت: " + res.added + " جديد و" + res.updated + " اتحدّث. الإجمالي " + res.total + " صنف.", "ok");
        } catch (error) { setStatus("الملف مش مقروء — لازم CSV بسيط.", "bad"); }
      };
      reader.readAsText(file);
    });
    anchor.parentElement.insertBefore(btn, anchor.nextSibling);
    anchor.parentElement.appendChild(input);
  }

  /* QR للصنف: باركود بيتقرا بكاميرا الموبايل */
  function qrSvg(text) {
    if (typeof qrcode !== "function") return "";
    var qr = qrcode(0, "M");
    qr.addData(String(text || ""));
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  }

  function showQr(item) {
    var host = document.getElementById("st-qr");
    if (!host) {
      host = document.createElement("div");
      host.id = "st-qr";
      host.style.cssText = "margin:10px 0;padding:10px;border:1px solid var(--my-line,#e5e7eb);border-radius:12px;background:#fff;text-align:center";
      var anchor = $("st-list");
      if (anchor && anchor.parentElement) anchor.parentElement.insertBefore(host, anchor.nextSibling);
      else return;
    }
    var label = item.name + (item.price ? " · " + item.price + " ج.م" : "") + (item.unit ? " · " + item.unit : "");
    host.innerHTML = "";
    var title = document.createElement("div");
    title.style.cssText = "font-weight:800;margin-bottom:6px";
    title.textContent = "باركود: " + label;
    host.appendChild(title);
    var svgWrap = document.createElement("div");
    svgWrap.style.cssText = "max-width:180px;margin:0 auto";
    svgWrap.innerHTML = qrSvg(item.name + "|" + (item.qty || 0) + "|" + (item.price || ""));
    var svgEl = svgWrap.querySelector("svg");
    if (svgEl) { svgEl.style.width = "100%"; svgEl.style.height = "auto"; }
    host.appendChild(svgWrap);
  }

  function render() {
    var list = load();
    var box = $("st-list");
    var lowBox = $("st-low");
    if (!box) return;

    if (lowBox) {
      var low = lowList(list);
      lowBox.innerHTML = "";
      if (low.length) {
        var title = document.createElement("p");
        title.className = "st-low-title";
        title.textContent = "⚠️ قرب يخلص (" + fmt(low.length) + ")";
        lowBox.appendChild(title);
        low.forEach(function (item) {
          var row = document.createElement("div");
          row.className = "st-low-row";
          row.textContent = item.name + " — باقي " + fmt(item.qty) + (item.unit ? " " + item.unit : "") + " (الحد " + fmt(item.min) + ")";
          lowBox.appendChild(row);
        });
        var copy = document.createElement("button");
        copy.type = "button";
        copy.className = "mini";
        copy.textContent = "📋 انسخ قايمة الطلب";
        copy.addEventListener("click", function () {
          var text = restockText(load());
          var done = function () { setStatus("قايمة الطلب اتنسخت ✓", "ok"); };
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(done, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
              return;
            }
            var temp = document.createElement("textarea");
            temp.value = text;
            document.body.appendChild(temp);
            temp.select();
            document.execCommand("copy");
            document.body.removeChild(temp);
            done();
          } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
        });
        lowBox.appendChild(copy);
      } else if (list.length) {
        var ok = document.createElement("p");
        ok.className = "hint";
        ok.textContent = "كل حاجة فوق الحد الأدنى ✓";
        lowBox.appendChild(ok);
      }
      lowBox.hidden = !list.length;
    }

    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش أصناف. اكتب اسم وكمية وحد أدنى، ودوس «ضيف الصنف».";
      box.appendChild(empty);
      return;
    }

    list.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "price-row" + (isLow(item) ? " st-row-low" : "");

      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = "حد أدنى " + fmt(item.min) + (item.unit ? " " + item.unit : "");
      main.appendChild(name);
      main.appendChild(meta);

      var minus = document.createElement("button");
      minus.type = "button";
      minus.className = "mini";
      minus.textContent = "−";
      minus.addEventListener("click", function () { change(index, -1); });

      var qty = document.createElement("span");
      qty.className = "st-qty" + (isLow(item) ? " st-qty-low" : "");
      qty.textContent = fmt(item.qty) + (item.unit ? " " + item.unit : "");

      var plus = document.createElement("button");
      plus.type = "button";
      plus.className = "mini";
      plus.textContent = "+";
      plus.addEventListener("click", function () { change(index, 1); });

      var qrBtn = document.createElement("button");
      qrBtn.type = "button";
      qrBtn.className = "mini";
      qrBtn.textContent = "QR";
      qrBtn.addEventListener("click", function () { showQr(item); });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load();
        var removed = next.splice(index, 1)[0];
        save(next);
        var entry = window.CoreData && window.CoreData.trashPush ? window.CoreData.trashPush("stock", removed) : null;
        render();
        setStatus("اتمسح «" + item.name + "».", "ok");
        if (entry) showUndo(entry);
      });

      row.appendChild(main);
      row.appendChild(minus);
      row.appendChild(qty);
      row.appendChild(plus);
      row.appendChild(qrBtn);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function change(index, delta) {
    var list = load();
    if (!list[index]) return;
    list[index].qty = Math.max(0, Number(list[index].qty || 0) + delta);
    save(list);
    render();
  }

  function init() {
    var add = $("st-add");
    if (!add) return;
    importUi();
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = (($("st-name") || {}).value || "").trim();
        var qty = parseFloat(($("st-qty") || {}).value);
        var min = parseFloat(($("st-min") || {}).value);
        var unit = (($("st-unit") || {}).value || "").trim();
        if (!name) { setStatus("اكتب اسم الصنف الأول.", "bad"); return; }
        if (!isFinite(qty)) { setStatus("اكتب الكمية الحالية.", "bad"); return; }
        var list = load();
        list.unshift({ name: name, qty: qty, min: isFinite(min) ? min : 0, unit: unit });
        save(list);
        ["st-name", "st-qty", "st-min", "st-unit"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف «" + name + "».", "ok");
      });
    }
    render();
  }

  // أي كتابة في التخزين (من المحادثة أو من أي أداة) بتحدّث القايمة على طول
  document.addEventListener("core:data", function (event) {
    var key = event && event.detail && event.detail.key;
    if (key && String(key).indexOf("stock") !== 0) return;
    try { render(); } catch (error) {}
  });

  window.CoreStock = { init: init, load: load, isLow: isLow, restockText: restockText, render: render, parseCsv: parseCsv, importRows: importRows, qrSvg: qrSvg };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
