/* ============================================================
   دالة البيع الواحدة — CoreSale
   ------------------------------------------------------------
   الواجهة (زرار «احفظ الفاتورة») والمحادثة («بيع ملح ٣ كيلو»)
   بينادوا نفس الدالة دي، فالنتيجة واحدة مهما كان طريق الإدخال.

   القواعد:
   ١) الفحص الأول: كل بند لازم اسم + كمية أكبر من صفر + سعر مش سالب،
      والكمية متوفرة في المخزون. أي خطأ = مفيش أي كتابة خالص.
   ٢) الحفظ كل-أو-لا-شيء: بنكتب المخزون والعميل والديون والفاتورة،
      ولو أي كتابة فشلت (التخزين ممتلئ) بترجع كل المفاتيح زي ما كانت.
   ٣) الإلغاء بيعكس كل الأثر: مخزون + دين + إجمالي العميل.
   ٤) الاسترجاع من السلة بيطبّق الأثر تاني مرة واحدة بس.
   ٥) رقم الفاتورة ثابت ومش بيتكرر: عدّاد بيزيد ومش بينزل،
      والقيود (دين/عميل) مربوطة بالرقم نفسه مش بترتيب الصف.
   ============================================================ */
(function (root) {
  "use strict";

  var SEQ = "core.invoice.seq.v1";
  var MAX_INVOICES = 200;

  function data() { return root.CoreData; }

  function round2(value) {
    var n = Number(value) || 0;
    return Math.round(n * 100) / 100;
  }

  function clone(value) {
    try { return JSON.parse(JSON.stringify(value == null ? null : value)); }
    catch (error) { return null; }
  }

  function asNumber(value) {
    if (value === "" || value == null) return NaN;
    var n = Number(value);
    return isFinite(n) ? n : NaN;
  }

  function clean(text) { return String(text == null ? "" : text).replace(/\s+/g, " ").trim(); }

  function findItem(items, name) {
    var want = clean(name);
    return items.filter(function (row) { return clean(row && row.name) === want; })[0] || null;
  }

  /* بند فاضي (كل خاناته فاضية) بيتشال؛ الباقي لازم يكون سليم */
  function normalize(rows) {
    var out = [];
    var errors = [];
    (rows || []).forEach(function (row, index) {
      var name = clean(row && row.name);
      var qty = asNumber(row && row.qty);
      var price = (row && (row.price === "" || row.price == null)) ? 0 : asNumber(row && row.price);
      var emptyQty = row && (row.qty === "" || row.qty == null);
      if (!name && emptyQty && !price) return;
      if (!name) { errors.push("البند رقم " + (index + 1) + " من غير اسم — اكتب اسم الصنف."); return; }
      if (!isFinite(qty)) { errors.push("كمية «" + name + "» مش رقم."); return; }
      if (qty <= 0) { errors.push("كمية «" + name + "» لازم تكون أكبر من صفر (مكتوب " + (row.qty === "" ? "فاضي" : row.qty) + ")."); return; }
      if (!isFinite(price) || price < 0) { errors.push("سعر «" + name + "» لازم يكون صفر أو أكبر."); return; }
      out.push({ name: name, qty: qty, price: price });
    });
    return { rows: out, errors: errors };
  }

  /* نفس الصنف في بندين = كمية واحدة */
  function merge(rows) {
    var out = [];
    rows.forEach(function (row) {
      var hit = out.filter(function (item) { return item.name === row.name; })[0];
      if (hit) {
        hit.qty = round2(hit.qty + row.qty);
        if (row.price > 0) hit.price = row.price;
        return;
      }
      out.push({ name: row.name, qty: row.qty, price: row.price });
    });
    return out;
  }

  function clampPercent(value) {
    var n = asNumber(value);
    if (!isFinite(n)) return 0;
    return Math.min(Math.max(n, 0), 100);
  }

  function totals(rows, discountPercent, taxPercent) {
    var subtotal = rows.reduce(function (sum, row) { return sum + row.qty * row.price; }, 0);
    var discount = subtotal * (clampPercent(discountPercent) / 100);
    var afterDiscount = subtotal - discount;
    var tax = afterDiscount * (clampPercent(taxPercent) / 100);
    return {
      subtotal: round2(subtotal),
      discount: round2(discount),
      tax: round2(tax),
      total: round2(afterDiscount + tax)
    };
  }

  function nextNumber() {
    var D = data();
    if (!D) return 1;
    var high = Number(D.read(SEQ, 0)) || 0;
    D.invoices().forEach(function (item) {
      var n = parseInt(String((item && item.number) || "").replace(/\D/g, ""), 10);
      if (isFinite(n) && n > high) high = n;
    });
    return high + 1;
  }

  function bumpSequence(number) {
    var D = data();
    if (!D) return;
    var n = parseInt(String(number == null ? "" : number).replace(/\D/g, ""), 10);
    if (!isFinite(n)) return;
    var high = Number(D.read(SEQ, 0)) || 0;
    if (n > high) D.write(SEQ, n);
  }

  function usedNumber(list, number) {
    var want = String(number == null ? "" : number).trim();
    return list.some(function (item) { return String((item && item.number) || "").trim() === want; });
  }

  /* ---------- ١) الفحص ---------- */
  function validate(input) {
    var D = data();
    var source = input || {};
    if (!D) return { ok: false, errors: ["البيانات لسه ما اتحمّلتش — استنى لحظة وحاول تاني."], rows: [] };

    var normalized = normalize(source.rows);
    var rows = merge(normalized.rows);
    var errors = normalized.errors.slice();

    if (!rows.length && !errors.length) errors.push("ضيف بند واحد على الأقل الأول.");

    var items = D.items();
    rows.forEach(function (row) {
      var hit = findItem(items, row.name);
      if (!hit) { errors.push("«" + row.name + "» مش في المخزون — ضيفه من أداة المخزون الأول."); return; }
      var have = Number(hit.qty) || 0;
      if (have < row.qty) {
        errors.push("مش كفاية من «" + row.name + "»: المتاح " + round2(have) + " والطلب " + round2(row.qty) + ".");
      }
    });

    var totalsOut = totals(rows, source.discount, source.taxPercent);
    return {
      ok: errors.length === 0,
      errors: errors,
      error: errors[0] || "",
      rows: rows,
      client: clean(source.client),
      discount: clampPercent(source.discount),
      taxPercent: clampPercent(source.taxPercent),
      subtotal: totalsOut.subtotal,
      discountValue: totalsOut.discount,
      taxValue: totalsOut.tax,
      total: totalsOut.total
    };
  }

  /* ---------- كل-أو-لا-شيء ---------- */
  function snapshot(D) {
    return {
      items: clone(D.items()) || [],
      customers: clone(D.customers()) || [],
      debts: clone(D.debts()) || [],
      invoices: clone(D.invoices()) || []
    };
  }

  function rollback(D, snap) {
    var ok = true;
    if (D.write(D.keys.items, snap.items) === false) ok = false;
    if (D.write(D.keys.customers, snap.customers) === false) ok = false;
    if (D.write(D.keys.debts, snap.debts) === false) ok = false;
    if (D.write(D.keys.invoices, snap.invoices) === false) ok = false;
    return ok;
  }

  function failRollback(message) {
    return {
      ok: false,
      rolledBack: true,
      errors: [message],
      error: message
    };
  }

  var STORAGE_FAIL = "مقدرتش أحفظ — التخزين في المتصفح رفض الحفظ. رجّعت كل حاجة زي ما كانت، ومفيش فاتورة اتسجلت.";

  /* ---------- ٢) البيع ---------- */
  function commit(input) {
    var D = data();
    var source = input || {};
    var check = validate(source);
    if (!check.ok) return { ok: false, errors: check.errors, error: check.error };

    var list = D.invoices();
    var number = clean(source.number) || String(nextNumber());
    if (usedNumber(list, number)) {
      var clash = "رقم الفاتورة " + number + " مستخدم قبل كده — سيب الخانة فاضية وأنا أختار رقم جديد.";
      return { ok: false, errors: [clash], error: clash };
    }

    var snap = snapshot(D);
    var invoice = {
      number: number,
      client: check.client,
      date: clean(source.date) || D.today(),
      rows: check.rows,
      discount: check.discount,
      taxPercent: check.taxPercent,
      total: check.total,
      paid: source.paid !== false,
      applied: true
    };
    var report = { stock: [], customer: null, debt: null, invoice: invoice };

    try {
      /* المخزون */
      var items = clone(snap.items) || [];
      check.rows.forEach(function (row) {
        var hit = findItem(items, row.name);
        hit.qty = round2((Number(hit.qty) || 0) - row.qty);
        report.stock.push({ name: row.name, qty: hit.qty });
      });
      if (D.write(D.keys.items, items) === false) throw new Error("items");

      /* العميل */
      var customers = clone(snap.customers) || [];
      if (check.client) {
        var row = customers.filter(function (c) { return clean(c && c.name) === check.client; })[0];
        if (!row) { row = { name: check.client, total: 0, invoices: 0 }; customers.push(row); }
        row.total = round2((Number(row.total) || 0) + check.total);
        row.invoices = (Number(row.invoices) || 0) + 1;
        row.last = invoice.date;
        if (D.write(D.keys.customers, customers) === false) throw new Error("customers");
        report.customer = row;
      }

      /* الدين: مربوط برقم الفاتورة نفسه */
      var debts = clone(snap.debts) || [];
      if (check.client && invoice.paid === false) {
        debts.push({
          name: check.client,
          amount: check.total,
          dir: "for",
          note: "فاتورة " + number,
          invoice: number,
          date: invoice.date
        });
        if (D.write(D.keys.debts, debts) === false) throw new Error("debts");
        report.debt = { name: check.client, amount: check.total };
      }

      /* الفاتورة */
      var invoices = [invoice].concat(clone(snap.invoices) || []).slice(0, MAX_INVOICES);
      if (D.write(D.keys.invoices, invoices) === false) throw new Error("invoices");

      bumpSequence(number);
      return { ok: true, invoice: invoice, report: report, total: check.total };
    } catch (error) {
      var back = rollback(D, snap);
      return failRollback(back ? STORAGE_FAIL : STORAGE_FAIL + " (وبعض البيانات ممكن تكون محتاجة نسخة احتياطية)");
    }
  }

  /* ---------- ٣) الإلغاء: بيعكس كل الأثر ---------- */
  function cancel(number) {
    var D = data();
    if (!D) return { ok: false, error: "البيانات مش جاهزة." };
    var want = String(number == null ? "" : number).trim();
    var list = D.invoices();
    var invoice = list.filter(function (item) { return String((item && item.number) || "").trim() === want; })[0];
    if (!invoice) return { ok: false, error: "مفيش فاتورة بالرقم " + want + "." };

    var snap = snapshot(D);
    try {
      var items = clone(snap.items) || [];
      (invoice.rows || []).forEach(function (row) {
        var hit = findItem(items, row.name);
        if (!hit) return; /* الصنف اتمسح خلاص — مفيش حاجة نرجّعها */
        hit.qty = round2((Number(hit.qty) || 0) + (Number(row.qty) || 0));
      });
      if (D.write(D.keys.items, items) === false) throw new Error("items");

      var client = clean(invoice.client);
      if (client) {
        var customers = clone(snap.customers) || [];
        var row = customers.filter(function (c) { return clean(c && c.name) === client; })[0];
        if (row) {
          row.total = round2((Number(row.total) || 0) - (Number(invoice.total) || 0));
          row.invoices = Math.max(0, (Number(row.invoices) || 0) - 1);
          if (D.write(D.keys.customers, customers) === false) throw new Error("customers");
        }
      }

      var debts = (clone(snap.debts) || []).filter(function (item) {
        var linked = clean(item && item.invoice);
        if (linked) return linked !== want;
        return clean(item && item.note) !== ("فاتورة " + want);
      });
      if (D.write(D.keys.debts, debts) === false) throw new Error("debts");

      var rest = (clone(snap.invoices) || []).filter(function (item) {
        return String((item && item.number) || "").trim() !== want;
      });
      if (D.write(D.keys.invoices, rest) === false) throw new Error("invoices");

      var trashed = clone(invoice);
      trashed.applied = false; /* عشان الاسترجاع يطبّق الأثر تاني */
      var entry = D.trashPush ? D.trashPush("invoices", trashed) : null;
      return { ok: true, invoice: invoice, trash: entry };
    } catch (error) {
      var back = rollback(D, snap);
      return { ok: false, rolledBack: true, error: back ? "مقدرتش ألغي الفاتورة — التخزين رفض. كل حاجة زي ما كانت." : "مقدرتش ألغي الفاتورة، وبعض البيانات ممكن تكون اتغيّرت — خد نسخة احتياطية." };
    }
  }

  /* ---------- ٤) الاسترجاع: يطبّق الأثر تاني مرة واحدة ---------- */
  function reapply(invoice) {
    var D = data();
    if (!D || !invoice) return { ok: false, error: "مفيش فاتورة نرجّعها." };
    if (invoice.applied !== false) return { ok: true, skipped: true, invoice: invoice };

    var snap = snapshot(D);
    try {
      var items = clone(snap.items) || [];
      (invoice.rows || []).forEach(function (row) {
        var hit = findItem(items, row.name);
        if (!hit) return;
        hit.qty = round2((Number(hit.qty) || 0) - (Number(row.qty) || 0));
      });
      if (D.write(D.keys.items, items) === false) throw new Error("items");

      var client = clean(invoice.client);
      if (client) {
        var customers = clone(snap.customers) || [];
        var row = customers.filter(function (c) { return clean(c && c.name) === client; })[0];
        if (!row) { row = { name: client, total: 0, invoices: 0 }; customers.push(row); }
        row.total = round2((Number(row.total) || 0) + (Number(invoice.total) || 0));
        row.invoices = (Number(row.invoices) || 0) + 1;
        if (D.write(D.keys.customers, customers) === false) throw new Error("customers");
      }

      var debts = clone(snap.debts) || [];
      if (client && invoice.paid === false) {
        debts.push({
          name: client,
          amount: Number(invoice.total) || 0,
          dir: "for",
          note: "فاتورة " + invoice.number,
          invoice: String(invoice.number),
          date: invoice.date || ""
        });
        if (D.write(D.keys.debts, debts) === false) throw new Error("debts");
      }

      var invoices = (clone(snap.invoices) || []).map(function (item) {
        if (String((item && item.number) || "").trim() !== String(invoice.number).trim()) return item;
        item.applied = true;
        return item;
      });
      if (D.write(D.keys.invoices, invoices) === false) throw new Error("invoices");

      invoice.applied = true;
      return { ok: true, invoice: invoice };
    } catch (error) {
      var back = rollback(D, snap);
      return { ok: false, rolledBack: true, error: back ? "مقدرتش أرجّع أثر الفاتورة — التخزين رفض. كل حاجة زي ما كانت." : "مقدرتش أرجّع أثر الفاتورة — خد نسخة احتياطية." };
    }
  }

  root.CoreSale = {
    validate: validate,
    commit: commit,
    cancel: cancel,
    reapply: reapply,
    nextNumber: nextNumber,
    totals: totals,
    normalize: normalize
  };
})(typeof window !== "undefined" ? window : this);
