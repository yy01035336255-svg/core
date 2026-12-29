/* ============================================================
   أداة التصدير — مستر يوسف
   ------------------------------------------------------------
   ملف واحد مستقل: بيصدّر قايمة الأصناف PDF عربي حقيقي و Excel.
   • PDF: بيرسم الصفحة على canvas (المتصفح بيعمل تشكيل العربي بنفسه،
     فالنص بيطلع صح مش مربعات)، وبعدين يحطها في PDF بـ pdf-lib.
   • Excel: ملف xlsx حقيقي بـ SheetJS، والأعمدة من اليمين للشمال.
   كله شغال أوفلاين: المكتبات متحمّلة جوه المجلد، مفيش CDN ولا مفتاح.
   ============================================================ */
(function (root) {
  "use strict";
  var STORE_KEY = "core.export.items.v1";
  var COLS = [
    { key: "name", label: "الصنف", w: 0.34 },
    { key: "qty", label: "الكمية", w: 0.12, num: true },
    { key: "unit", label: "الوحدة", w: 0.14 },
    { key: "price", label: "سعر الوحدة", w: 0.18, num: true },
    { key: "total", label: "الإجمالي", w: 0.22, num: true }
  ];

  /* كاش قديم بس — مفيش أصناف تجريبية خالص. المصدر الحقيقي هو الصيدلية. */
  function load() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  /* ---------- أصناف الصيدلية (Firestore) ---------- */
  var PHARMACY_TABLE = "pharmacy_items";
  var LEGACY_DEMO = ["كفتة", "فراخ", "لحمة"];

  function mapPharmacyRow(row) {
    return {
      name: String((row && row.name) || "").trim(),
      qty: Number(row && row.qty) || 0,
      unit: String((row && row.unit) || ""),
      price: Number(row && row.sellPrice) || 0
    };
  }

  async function loadFromPharmacy() {
    if (!root.YC || typeof root.YC.rest !== "function") {
      return { ok: false, error: "طبقة البيانات مش متحمّلة على الصفحة." };
    }
    try {
      var data = await root.YC.rest("/rest/v1/" + PHARMACY_TABLE + "?select=name,qty,unit,sellPrice&order=name.asc");
      var rows = (data || []).map(mapPharmacyRow).filter(function (row) { return row.name; });
      return { ok: true, rows: rows };
    } catch (error) {
      return { ok: false, error: (error && error.message) ? error.message : String(error) };
    }
  }

  /* اللي فضل من لستة الأداة القديمة — من غير ال٣ التجريبيين */
  function legacyItems() {
    return load().filter(function (row) {
      return row && String(row.name || "").trim() && LEGACY_DEMO.indexOf(String(row.name).trim()) === -1;
    });
  }

  function dropLegacy() {
    try { root.localStorage && root.localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  async function moveLegacyToPharmacy() {
    var leftover = legacyItems();
    if (!leftover.length) { dropLegacy(); return { ok: true, moved: 0 }; }
    if (!root.YC || typeof root.YC.rest !== "function") return { ok: false, error: "طبقة البيانات مش متحمّلة." };
    try {
      var payload = leftover.map(function (row) {
        return {
          name: String(row.name).trim(),
          barcode: String(row.barcode || ""),
          unit: String(row.unit || "علبة"),
          buyPrice: Number(row.buyPrice) || 0,
          sellPrice: Number(row.price) || 0,
          qty: Number(row.qty) || 0,
          minQty: 5,
          expiry: "",
          supplierId: ""
        };
      });
      await root.YC.rest("/rest/v1/" + PHARMACY_TABLE, { method: "POST", body: payload });
      dropLegacy();
      return { ok: true, moved: payload.length };
    } catch (error) {
      return { ok: false, error: (error && error.message) ? error.message : String(error) };
    }
  }

  function save(rows) {
    try { root.localStorage.setItem(STORE_KEY, JSON.stringify(rows)); } catch (e) {}
  }

  function money(value) {
    var n = Number(value) || 0;
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }

  function withTotals(rows) {
    return (rows || []).map(function (row) {
      return {
        name: row.name || "",
        qty: Number(row.qty) || 0,
        unit: row.unit || "",
        price: Number(row.price) || 0,
        total: (Number(row.qty) || 0) * (Number(row.price) || 0)
      };
    });
  }

  function grandTotal(rows) {
    return withTotals(rows).reduce(function (sum, row) { return sum + row.total; }, 0);
  }

  function download(blob, filename) {
    var url = root.URL.createObjectURL(blob);
    var link = root.document.createElement("a");
    link.href = url;
    link.download = filename;
    root.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { root.URL.revokeObjectURL(url); }, 4000);
  }

  /* ------------------------------ PDF ------------------------------ */
  var PAGE = { w: 1240, h: 1754 };   // A4 بمقاس 150 نقطة/بوصة
  var PDF_PAGE = [595.28, 841.89];   // A4 بالنقاط في PDF
  var MARGIN = 90;
  var ROWS_PER_PAGE = 20;

  function renderPage(rows, pageIndex, pageCount, meta) {
    var doc = root.document;
    var canvas = doc.createElement("canvas");
    canvas.width = PAGE.w;
    canvas.height = PAGE.h;
    var ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("الرسم على canvas مش متاح في المتصفح ده");

    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(0, 0, PAGE.w, PAGE.h);
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    var right = PAGE.w - MARGIN;
    var left = MARGIN;

    // راس الصفحة
    ctx.fillStyle = "#111111";
    ctx.fillRect(left, 60, PAGE.w - MARGIN * 2, 8);

    ctx.fillStyle = "#2b2617";
    ctx.font = "bold 52px Tahoma, 'Segoe UI', sans-serif";
    ctx.fillText(meta.title || "قايمة الأصناف", right, 140);

    ctx.fillStyle = "#6b7280";
    ctx.font = "30px Tahoma, 'Segoe UI', sans-serif";
    ctx.fillText(meta.subtitle || "", right, 196);
    ctx.textAlign = "left";
    ctx.fillText(meta.date || "", left, 196);
    ctx.textAlign = "right";

    // راس الجدول
    var y = 260;
    var tableW = PAGE.w - MARGIN * 2;
    ctx.fillStyle = "#fffaeb";
    ctx.fillRect(left, y - 34, tableW, 64);

    var x = right;
    ctx.fillStyle = "#2b2617";
    ctx.font = "bold 30px Tahoma, 'Segoe UI', sans-serif";
    COLS.forEach(function (col) {
      ctx.textAlign = col.num ? "center" : "right";
      ctx.fillText(col.label, col.num ? x - tableW * col.w / 2 : x - 14, y);
      x -= tableW * col.w;
    });

    // الصفوف
    y += 74;
    ctx.font = "30px Tahoma, 'Segoe UI', sans-serif";
    rows.forEach(function (row, index) {
      if (index % 2 === 1) {
        ctx.fillStyle = "#fffaeb";
        ctx.fillRect(left, y - 30, tableW, 62);
      }
      ctx.fillStyle = "#2b2617";
      var cx = right;
      COLS.forEach(function (col) {
        var value = col.key === "price" || col.key === "total" ? money(row[col.key]) : String(row[col.key] == null ? "" : row[col.key]);
        ctx.textAlign = col.num ? "center" : "right";
        ctx.fillText(value, col.num ? cx - tableW * col.w / 2 : cx - 14, y);
        cx -= tableW * col.w;
      });
      y += 62;
    });

    // خط تحت الجدول
    ctx.strokeStyle = "#eee0b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y - 20);
    ctx.lineTo(right, y - 20);
    ctx.stroke();

    // الإجمالي
    y += 40;
    ctx.fillStyle = "#111111";
    ctx.font = "bold 36px Tahoma, 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("الإجمالي: " + money(meta.total), right, y);

    // تذييل
    ctx.fillStyle = "#6b7280";
    ctx.font = "26px Tahoma, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("صفحة " + (pageIndex + 1) + " من " + pageCount, PAGE.w / 2, PAGE.h - 70);
    ctx.textAlign = "left";
    ctx.fillText(meta.footer || "مستر يوسف", left, PAGE.h - 70);

    return canvas;
  }

  async function exportPDF(rows, meta) {
    meta = meta || {};
    if (!root.PDFLib || !root.PDFLib.PDFDocument) throw new Error("مكتبة PDF مش متحمّلة");
    var items = withTotals(rows);
    var pages = [];
    for (var i = 0; i < items.length; i += ROWS_PER_PAGE) pages.push(items.slice(i, i + ROWS_PER_PAGE));
    if (!pages.length) pages.push([]);

    var full = {
      title: meta.title || "قايمة الأصناف",
      subtitle: meta.subtitle || "",
      date: meta.date || new Date().toLocaleDateString("ar-EG"),
      total: grandTotal(rows),
      footer: meta.footer || "مستر يوسف"
    };

    var pdf = await root.PDFLib.PDFDocument.create();
    pdf.setTitle(full.title);
    pdf.setProducer("مستر يوسف — أداة التصدير");

    for (var p = 0; p < pages.length; p += 1) {
      var canvas = renderPage(pages[p], p, pages.length, full);
      var png = await pdf.embedPng(canvas.toDataURL("image/png"));
      var page = pdf.addPage(PDF_PAGE);
      page.drawImage(png, { x: 0, y: 0, width: PDF_PAGE[0], height: PDF_PAGE[1] });
    }

    var bytes = await pdf.save();
    download(new Blob([bytes], { type: "application/pdf" }), "قايمة-الأصناف.pdf");
    return { pages: pages.length, rows: items.length };
  }

  /* ----------------------------- Excel ----------------------------- */
  function exportExcel(rows, meta) {
    meta = meta || {};
    if (!root.XLSX) throw new Error("مكتبة Excel مش متحمّلة");
    var items = withTotals(rows);
    var aoa = [COLS.map(function (col) { return col.label; })];
    items.forEach(function (row) {
      aoa.push([row.name, row.qty, row.unit, row.price, row.total]);
    });
    aoa.push([]);
    aoa.push(["", "", "", "الإجمالي", grandTotal(rows)]);

    var ws = root.XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 26 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 16 }];
    var wb = root.XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    root.XLSX.utils.book_append_sheet(wb, ws, "الأصناف");
    var out = root.XLSX.write(wb, { bookType: "xlsx", type: "array" });
    download(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "قايمة-الأصناف.xlsx");
    return { rows: items.length };
  }

  root.CoreExport = {
    version: "1.1.0",
    load: load,
    loadFromPharmacy: loadFromPharmacy,
    legacyItems: legacyItems,
    dropLegacy: dropLegacy,
    moveLegacyToPharmacy: moveLegacyToPharmacy,
    save: save,
    withTotals: withTotals,
    grandTotal: grandTotal,
    exportPDF: exportPDF,
    exportExcel: exportExcel,
    renderPage: renderPage,
    money: money
  };
})(typeof window !== "undefined" ? window : globalThis);
