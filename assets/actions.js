/* ============================================================
   مستر يوسف — جدول الأفعال (v1.0.0)
   ------------------------------------------------------------
   فكرة واحدة: كل أداة في المنصة ليها صف واحد هنا — اسم، قسم،
   وصف، وباراميترات. الوكيل بيقرأ الجدول ده ويستدعي منه، فمش
   محتاج كود جديد لكل أداة.

   قواعد ثابتة:
   - أي أداة جديدة تتضاف هنا تبقى متاحة للوكيل أوتوماتيك (مفيش
     تسجيل يدوي في agent.js).
   - الأداة اللي مش جاهزة بتتسجّل enabled:false مع سبب واضح —
     مش بتتشال ومش بتفشل في صمت.
   - كل حاجة على الجهاز: نفس مفاتيح التخزين اللي الشاشات بتستخدمه،
     فالتعديل من الوكيل بيظهر في الشاشة على طول والعكس.
   - مفيش شبكة ولا مفاتيح ولا نشر من هنا.
   ============================================================ */
(function () {
  "use strict";

  var root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);
  var VERSION = "1.0.0";

  var SECTIONS = {
    stock: "المخزون",
    invoices: "الفواتير",
    customers: "العملاء",
    catalog: "الأصناف والأسعار",
    suppliers: "الموردين",
    expenses: "المصاريف",
    debts: "الديون",
    budget: "الميزانية",
    reminders: "التذكيرات",
    reports: "التقارير",
    automation: "الأتمتة",
    projects: "المشاريع",
    files: "الملفات",
    ui: "الواجهات",
    tools: "أدوات الأتمتة"
  };

  /* ---------- التخزين: نفس مفاتيح الشاشات ---------- */

  function bridge() { return root.CoreBridge || null; }
  function store() { var b = bridge(); return b && b.store ? b.store : null; }

  function raw(key) {
    try {
      var s = store();
      if (s) return s.get(key, "");
      return root.localStorage ? root.localStorage.getItem(key) : "";
    } catch (error) { return ""; }
  }

  function put(key, value) {
    var text = typeof value === "string" ? value : JSON.stringify(value);
    var s = store();
    if (s) { s.set(key, text); return true; }
    try { if (root.localStorage) { root.localStorage.setItem(key, text); return true; } } catch (error) {}
    return false;
  }

  function readList(key) {
    try {
      var parsed = JSON.parse(raw(key) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function writeList(key, list, max) {
    return put(key, JSON.stringify(list.slice(0, max || 500)));
  }

  function num(value) {
    var text = String(value == null ? "" : value)
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/[,\u066C]/g, "")
      .trim();
    var n = parseFloat(text);
    return isFinite(n) ? n : 0;
  }

  function money(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100;
    try { return v.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(v); }
  }

  function todayISO() {
    var d = new Date();
    var m = ("0" + (d.getMonth() + 1)).slice(-2);
    var day = ("0" + d.getDate()).slice(-2);
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function clean(value, max) { return String(value == null ? "" : value).trim().slice(0, max || 120); }

  function ok(text, data) { return { ok: true, text: text, data: data || null }; }
  function no(text, data) { return { ok: false, text: text, data: data || null }; }

  /* ---------- السجل ---------- */

  var REG = {};

  function register(def) {
    /* المخزن اللي الفعل ده بيكتب فيه — اللوحة (KV محلي) ولا Firestore */
    if (def && !def.store) def.store = "local";
    if (!def || !def.id || !def.title) return false;
    var id = String(def.id);
    REG[id] = {
      id: id,
      section: def.section || String(id).split(".")[0],
      sectionName: def.sectionName || "",
      title: def.title,
      desc: def.desc || "",
      params: Array.isArray(def.params) ? def.params : [],
      example: def.example || "",
      impact: def.impact || "",
      store: def.store || "local",
      level: typeof def.level === "number" ? def.level : 2,
      enabled: def.enabled !== false,
      reason: def.reason || "",
      handler: typeof def.handler === "function" ? def.handler : null,
      parse: typeof def.parse === "function" ? def.parse : null,
      ready: typeof def.ready === "function" ? def.ready : null
    };
    if (!REG[id].handler && REG[id].enabled) {
      REG[id].enabled = false;
      REG[id].reason = "مفيش تنفيذ مربوط بالأداة دي";
    }
    return true;
  }

  /* الفعل جاهز؟ لو فيه شرط جاهزية بيتقاس دلوقتي — مش وقت التحميل،
     عشان الأدوات اللي بتتحمّل بعد الملف ده تبقى متاحة من غير ما نعيد تسجيل. */
  function isReady(a) {
    if (!a.enabled) return false;
    if (!a.ready) return true;
    try { return !!a.ready(); } catch (error) { return false; }
  }

  function list() {
    return Object.keys(REG).map(function (id) {
      var a = REG[id];
      var ready = isReady(a);
      return {
        id: a.id, section: a.section, sectionName: a.sectionName || SECTIONS[a.section] || a.section,
        title: a.title, desc: a.desc, params: a.params, example: a.example,
        impact: a.impact, store: a.store, level: a.level, enabled: ready,
        reason: ready ? "" : (a.reason || "مش جاهز في الصفحة دي")
      };
    });
  }

  function available() {
    return list().filter(function (a) { return a.enabled; });
  }

  function disabled() {
    return list().filter(function (a) { return !a.enabled; });
  }

  function get(id) { return REG[String(id)] || null; }

  function run(id, params) {
    var a = get(id);
    if (!a) return Promise.resolve(no("مفيش فعل اسمه «" + id + "» في الجدول."));
    if (!isReady(a)) return Promise.resolve(no("الفعل «" + a.title + "» معطّل: " + (a.reason || "مش جاهز")));
    var input = params || {};
    return Promise.resolve()
      .then(function () { return a.handler(input); })
      .then(function (res) {
        if (res && typeof res === "object" && "ok" in res) return res;
        return ok(String(res == null ? "اتنفّذ." : res));
      })
      .catch(function (error) {
        return no("الفعل «" + a.title + "» وقع: " + ((error && error.message) || "خطأ"));
      });
  }

  /* نص عربي مختصر للجدول كله — الوكيل بيقراه ويعرف يطلب إيه */
  function describe(sectionId) {
    var rows = list().filter(function (a) { return !sectionId || a.section === sectionId; });
    var lines = [];
    var last = "";
    rows.forEach(function (a) {
      if (a.section !== last) {
        last = a.section;
        lines.push("[" + a.sectionName + "]");
      }
      var ps = a.params.map(function (p) { return p.name + (p.required ? "*" : ""); }).join(", ");
      lines.push("  " + a.id + " — " + a.title + (ps ? " (" + ps + ")" : "") + (a.enabled ? "" : " [معطّل: " + a.reason + "]"));
    });
    return lines.join("\n");
  }

  function counts() {
    var all = list();
    var on = all.filter(function (a) { return a.enabled; }).length;
    var bySection = {};
    all.forEach(function (a) {
      if (!bySection[a.section]) bySection[a.section] = { total: 0, on: 0 };
      bySection[a.section].total += 1;
      if (a.enabled) bySection[a.section].on += 1;
    });
    return { total: all.length, enabled: on, disabled: all.length - on, sections: bySection };
  }

  root.PH = root.PH || {};
  root.PH.actions = {
    version: VERSION,
    sections: SECTIONS,
    register: register,
    list: list,
    available: available,
    disabled: disabled,
    get: get,
    run: run,
    describe: describe,
    counts: counts
  };

  /* ============================================================
     المخزون — stock.items.v1 : {name, qty, min, unit}
     ============================================================ */

  var STOCK = "stock.items.v1";

  register({
    id: "stock.list", section: "stock", title: "اعرض المخزون",
    desc: "قايمة الأصناف اللي في المخزن بكمياتها وحد الأدنى.",
    example: "اعرض المخزون",
    handler: function () {
      var items = readList(STOCK);
      if (!items.length) return no("المخزن فاضي — مفيش أصناف متسجلة.");
      var lines = items.slice(0, 60).map(function (it) {
        var low = num(it.qty) <= num(it.min);
        return "• " + clean(it.name, 60) + ": " + money(it.qty) + (it.unit ? " " + clean(it.unit, 12) : "") + (low ? " (تحت الحد)" : "");
      });
      return ok("المخزون: " + items.length + " صنف\n" + lines.join("\n"), items);
    }
  });

  register({
    id: "stock.add", section: "stock", title: "ضيف صنف للمخزن",
    desc: "بيضيف صنف جديد بالكمية والوحدة وحد التنبيه.",
    params: [{ name: "name", type: "string", required: true }, { name: "qty", type: "number" }, { name: "unit", type: "string" }, { name: "min", type: "number" }],
    example: "ضيف 20 كيس سكر للمخزن",
    impact: "بيغيّر المخزون",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم الصنف.");
      var items = readList(STOCK);
      var found = items.filter(function (it) { return clean(it.name, 80) === name; })[0];
      if (found) {
        found.qty = num(found.qty) + num(p.qty || 0);
        writeList(STOCK, items);
        return ok("«" + name + "» كان موجود — الكمية بقت " + money(found.qty) + ".", found);
      }
      var item = { name: name, qty: num(p.qty || 0), min: num(p.min || 0), unit: clean(p.unit, 12) };
      items.unshift(item);
      writeList(STOCK, items);
      return ok("اتضاف «" + name + "» بكمية " + money(item.qty) + ".", item);
    }
  });

  register({
    id: "stock.low", section: "stock", title: "الأصناف اللي تحت الحد",
    desc: "بس الأصناف اللي كميتها وصلت أو قلت عن حد التنبيه.",
    example: "إيه اللي خلص في المخزن؟",
    handler: function () {
      var items = readList(STOCK).filter(function (it) { return num(it.qty) <= num(it.min); });
      if (!items.length) return ok("مفيش صنف تحت الحد — المخزون تمام.");
      return ok("تحت الحد: " + items.length + " صنف\n" + items.map(function (it) {
        return "• " + clean(it.name, 60) + ": " + money(it.qty);
      }).join("\n"), items);
    }
  });

  register({
    id: "stock.setQty", section: "stock", title: "عدّل كمية صنف",
    desc: "بيحط الكمية الجديدة لصنف موجود بالاسم.",
    params: [{ name: "name", type: "string", required: true }, { name: "qty", type: "number", required: true }],
    example: "خلي كمية السكر 50",
    impact: "بيغيّر المخزون",
    handler: function (p) {
      var name = clean(p.name, 80);
      var items = readList(STOCK);
      var found = items.filter(function (it) { return clean(it.name, 80) === name; })[0];
      if (!found) return no("مفيش صنف اسمه «" + name + "» في المخزن.");
      found.qty = num(p.qty);
      writeList(STOCK, items);
      return ok("كمية «" + name + "» بقت " + money(found.qty) + ".", found);
    }
  });

  /* ============================================================
     الفواتير — invoices.v1 : {id, number, client, date, rows, total, paid}
     ============================================================ */

  var INV = "invoices.v1";

  register({
    id: "invoices.list", section: "invoices", title: "اعرض الفواتير",
    desc: "آخر الفواتير المحفوظة بأرقامها وإجمالياتها.",
    example: "اعرض الفواتير",
    handler: function () {
      var rows = readList(INV);
      if (!rows.length) return no("مفيش فواتير محفوظة لسه.");
      return ok("الفواتير: " + rows.length + "\n" + rows.slice(0, 20).map(function (it) {
        return "• فاتورة " + clean(it.number, 20) + " — " + clean(it.client || it.customer || "من غير اسم", 40) + " — " + money(it.total) + " ج.م" + (it.paid === false ? " (آجل)" : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "invoices.create", section: "invoices", title: "اعمل فاتورة",
    desc: "بتعمل فاتورة ببنود وتحسب المجموع والخصم والضريبة وتحفظها.",
    params: [{ name: "client", type: "string" }, { name: "items", type: "string", required: true }, { name: "discount", type: "number" }, { name: "tax", type: "number" }],
    example: "فاتورة لعميل اسمه أحمد: سكر 2 × 30، شاي 1 × 45",
    impact: "بتسجّل فاتورة في السجل",
    handler: function (p) {
      var rows = String(p.items || "").split(/[;\n،]/).map(function (chunk) {
        var text = String(chunk || "");
        var nums = text.match(/[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g) || [];
        var name = clean(text.replace(/[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g, " ")
          .replace(/[×x*\-+=]/gi, " ").replace(/\s+/g, " "), 60);
        if (!name) return null;
        var qty = nums.length ? num(nums[0]) : 1;
        var price = nums.length > 1 ? num(nums[1]) : 0;
        return { name: name, qty: qty || 1, price: price };
      }).filter(Boolean);
      if (!rows.length) return no("محتاج بنود الفاتورة — مثال: سكر 2 × 30");
      var subtotal = rows.reduce(function (sum, r) { return sum + r.qty * r.price; }, 0);
      var discount = subtotal * (Math.min(Math.max(num(p.discount), 0), 100) / 100);
      var after = subtotal - discount;
      var tax = after * (Math.min(Math.max(num(p.tax), 0), 100) / 100);
      var total = Math.round((after + tax) * 100) / 100;
      var saved = readList(INV);
      var next = saved.reduce(function (max, it) { return Math.max(max, num(it.number)); }, 0) + 1;
      var record = {
        id: "inv" + Date.now(), number: next, client: clean(p.client, 80), date: todayISO(),
        rows: rows, subtotal: Math.round(subtotal * 100) / 100, discount: Math.round(discount * 100) / 100,
        tax: Math.round(tax * 100) / 100, total: total, paid: true
      };
      saved.unshift(record);
      writeList(INV, saved, 80);
      return ok("فاتورة " + next + " اتحفظت — الإجمالي " + money(total) + " ج.م (" + rows.length + " بند).", record);
    }
  });

  register({
    id: "invoices.today", section: "invoices", title: "مبيعات النهاردة",
    desc: "عدد فواتير النهاردة ومجموعها.",
    example: "مبيعات النهاردة كام؟",
    handler: function () {
      var today = todayISO();
      var rows = readList(INV).filter(function (it) { return String(it.date || "") === today; });
      var total = rows.reduce(function (s, it) { return s + num(it.total); }, 0);
      return ok(rows.length ? ("مبيعات النهاردة: " + money(total) + " ج.م في " + rows.length + " فاتورة.") : "لسه مفيش فواتير النهاردة.", rows);
    }
  });

  /* ============================================================
     العملاء — customers.v1 : {id, name, phone, note, added}
     ============================================================ */

  var CUST = "customers.v1";

  register({
    id: "customers.list", section: "customers", title: "اعرض العملاء",
    desc: "سجل العملاء بأسماءهم وأرقامهم.",
    example: "اعرض العملاء",
    handler: function () {
      var rows = readList(CUST);
      if (!rows.length) return no("سجل العملاء فاضي.");
      return ok("العملاء: " + rows.length + "\n" + rows.slice(0, 40).map(function (it) {
        return "• " + clean(it.name, 60) + (it.phone ? " — " + clean(it.phone, 20) : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "customers.add", section: "customers", title: "ضيف عميل",
    desc: "بيضيف عميل جديد بالاسم والرقم والملاحظة.",
    params: [{ name: "name", type: "string", required: true }, { name: "phone", type: "string" }, { name: "note", type: "string" }],
    example: "ضيف عميل اسمه محمود 01000000000",
    impact: "بيغيّر سجل العملاء",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم العميل.");
      var rows = readList(CUST);
      var rec = { id: "c" + Date.now(), name: name, phone: clean(p.phone, 20), note: clean(p.note, 120), added: Date.now() };
      rows.unshift(rec);
      writeList(CUST, rows);
      return ok("اتضاف «" + name + "» لسجل العملاء.", rec);
    }
  });

  register({
    id: "customers.find", section: "customers", title: "دوّر على عميل",
    desc: "بحث بالاسم أو الرقم.",
    params: [{ name: "q", type: "string", required: true }],
    example: "دوّر على العميل أحمد",
    handler: function (p) {
      var q = clean(p.q, 60).toLowerCase();
      if (!q) return no("محتاج كلمة البحث.");
      var rows = readList(CUST).filter(function (it) {
        return String(it.name || "").toLowerCase().indexOf(q) > -1 || String(it.phone || "").indexOf(q) > -1;
      });
      if (!rows.length) return no("مفيش عميل بالاسم أو الرقم ده.");
      return ok("لقيت " + rows.length + ":\n" + rows.map(function (it) {
        return "• " + clean(it.name, 60) + (it.phone ? " — " + clean(it.phone, 20) : "") + (it.note ? " — " + clean(it.note, 60) : "");
      }).join("\n"), rows);
    }
  });

  /* ============================================================
     الأصناف والأسعار — catalog.items.v1 : {name, price, unit}
     ============================================================ */

  var CAT = "catalog.items.v1";

  register({
    id: "catalog.list", section: "catalog", title: "اعرض كتالوج الأسعار",
    desc: "قايمة الأصناف بأسعارها.",
    example: "اعرض كتالوج الأسعار",
    handler: function () {
      var rows = readList(CAT);
      if (!rows.length) return no("الكتالوج فاضي.");
      return ok("الكتالوج: " + rows.length + "\n" + rows.slice(0, 60).map(function (it) {
        return "• " + clean(it.name, 60) + " — " + money(it.price) + " ج.م" + (it.unit ? " / " + clean(it.unit, 12) : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "catalog.add", section: "catalog", title: "ضيف صنف للكتالوج",
    desc: "بيضيف صنف بسعره ووحدته للكتالوج.",
    params: [{ name: "name", type: "string", required: true }, { name: "price", type: "number", required: true }, { name: "unit", type: "string" }],
    example: "ضيف للكتالوج شاي بسعر 45",
    impact: "بيغيّر كتالوج الأسعار",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم الصنف.");
      var rows = readList(CAT);
      var rec = { name: name, price: num(p.price), unit: clean(p.unit, 12) };
      rows.unshift(rec);
      writeList(CAT, rows, 200);
      return ok("اتضاف «" + name + "» بسعر " + money(rec.price) + " ج.م.", rec);
    }
  });

  /* ============================================================
     الموردين — suppliers.v1 : {id, supplier, item, price}
     ============================================================ */

  var SUP = "suppliers.v1";

  register({
    id: "suppliers.list", section: "suppliers", title: "اعرض الموردين",
    desc: "أسعار الموردين لكل صنف.",
    example: "اعرض الموردين",
    handler: function () {
      var rows = readList(SUP);
      if (!rows.length) return no("مفيش موردين متسجلين.");
      return ok("الموردين: " + rows.length + "\n" + rows.slice(0, 40).map(function (it) {
        return "• " + clean(it.supplier, 60) + " — " + clean(it.item, 60) + " — " + money(it.price) + " ج.م";
      }).join("\n"), rows);
    }
  });

  register({
    id: "suppliers.add", section: "suppliers", title: "ضيف سعر مورد",
    desc: "بيسجّل سعر مورد لصنف معين.",
    params: [{ name: "supplier", type: "string", required: true }, { name: "item", type: "string", required: true }, { name: "price", type: "number", required: true }],
    example: "المورد النور عنده سكر بسعر 28",
    impact: "بيغيّر سجل الموردين",
    handler: function (p) {
      var supplier = clean(p.supplier, 80);
      var item = clean(p.item, 80);
      if (!supplier || !item) return no("محتاج اسم المورد واسم الصنف.");
      var rows = readList(SUP);
      var rec = { id: "s" + Date.now(), supplier: supplier, item: item, price: num(p.price) };
      rows.unshift(rec);
      writeList(SUP, rows);
      return ok("اتسجل «" + item + "» من «" + supplier + "» بسعر " + money(rec.price) + " ج.م.", rec);
    }
  });

  /* ============================================================
     المصاريف — expenses.v1 : {id, amount, note, date}
     ============================================================ */

  var EXP = "expenses.v1";

  register({
    id: "expenses.list", section: "expenses", title: "اعرض المصاريف",
    desc: "آخر المصاريف بتاريخها.",
    example: "اعرض المصاريف",
    handler: function () {
      var rows = readList(EXP);
      if (!rows.length) return no("مفيش مصاريف مسجلة.");
      return ok("المصاريف: " + rows.length + "\n" + rows.slice(0, 30).map(function (it) {
        return "• " + clean(it.date, 12) + " — " + money(it.amount) + " ج.م" + (it.note ? " — " + clean(it.note, 50) : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "expenses.add", section: "expenses", title: "ضيف مصروف",
    desc: "بيسجّل مصروف بمبلغ وملاحظة وتاريخ.",
    params: [{ name: "amount", type: "number", required: true }, { name: "note", type: "string" }, { name: "date", type: "string" }],
    example: "سجّل مصروف 150 كهربا",
    impact: "بيغيّر سجل المصاريف",
    handler: function (p) {
      var amount = num(p.amount);
      if (!amount) return no("محتاج مبلغ المصروف.");
      var rows = readList(EXP);
      var rec = { id: "e" + Date.now(), amount: amount, note: clean(p.note, 100), date: clean(p.date, 12) || todayISO() };
      rows.push(rec);
      writeList(EXP, rows);
      return ok("اتسجل مصروف " + money(amount) + " ج.م.", rec);
    }
  });

  register({
    id: "expenses.totals", section: "expenses", title: "إجمالي المصاريف",
    desc: "مصروف النهاردة والشهر كله.",
    example: "مصاريف الشهر كام؟",
    handler: function () {
      var rows = readList(EXP);
      var today = todayISO();
      var month = today.slice(0, 7);
      var daySum = rows.filter(function (it) { return String(it.date || "").slice(0, 10) === today; })
        .reduce(function (s, it) { return s + num(it.amount); }, 0);
      var monthSum = rows.filter(function (it) { return String(it.date || "").slice(0, 7) === month; })
        .reduce(function (s, it) { return s + num(it.amount); }, 0);
      return ok("مصروف النهاردة: " + money(daySum) + " ج.م · الشهر: " + money(monthSum) + " ج.م", { today: daySum, month: monthSum });
    }
  });

  /* ============================================================
     الديون — debts.v1 : {id, name, amount, dir, note, added}
     ============================================================ */

  var DEBT = "debts.v1";

  register({
    id: "debts.list", section: "debts", title: "اعرض الديون",
    desc: "دفتر الديون: مين عليه ومين له.",
    example: "اعرض الديون",
    handler: function () {
      var rows = readList(DEBT);
      if (!rows.length) return no("دفتر الديون فاضي.");
      return ok("الديون: " + rows.length + "\n" + rows.slice(0, 40).map(function (it) {
        return "• " + clean(it.name, 60) + " — " + money(it.amount) + " ج.م (" + (it.dir === "out" ? "ليه" : "عليه") + ")" + (it.note ? " — " + clean(it.note, 40) : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "debts.add", section: "debts", title: "ضيف دين",
    desc: "بيسجّل دين على حد أو ليه.",
    params: [{ name: "name", type: "string", required: true }, { name: "amount", type: "number", required: true }, { name: "dir", type: "string" }, { name: "note", type: "string" }],
    example: "سجّل إن محمود عليه 300",
    impact: "بيغيّر دفتر الديون",
    handler: function (p) {
      var name = clean(p.name, 80);
      var amount = num(p.amount);
      if (!name || !amount) return no("محتاج الاسم والمبلغ.");
      var rows = readList(DEBT);
      var rec = { id: "d" + Date.now(), name: name, amount: amount, dir: p.dir === "out" ? "out" : "in", note: clean(p.note, 120), added: Date.now() };
      rows.unshift(rec);
      writeList(DEBT, rows);
      return ok("اتسجل «" + name + "» بمبلغ " + money(amount) + " ج.م.", rec);
    }
  });

  register({
    id: "debts.totals", section: "debts", title: "إجمالي الديون",
    desc: "مجموع اللي عليك ومجموع اللي ليك.",
    example: "إجمالي الديون كام؟",
    handler: function () {
      var rows = readList(DEBT);
      var mine = rows.filter(function (it) { return it.dir === "out"; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
      var theirs = rows.filter(function (it) { return it.dir !== "out"; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
      return ok("ليك: " + money(mine) + " ج.م · عليك: " + money(theirs) + " ج.م", { in: theirs, out: mine });
    }
  });

  /* ============================================================
     الميزانية — budget.v1 : {items:[{id, name, planned, actual}]}
     ============================================================ */

  var BUD = "budget.v1";

  function budgetState() {
    try {
      var parsed = JSON.parse(raw(BUD) || "{}");
      if (parsed && Array.isArray(parsed.items)) return parsed;
    } catch (error) {}
    return { items: [] };
  }

  register({
    id: "budget.list", section: "budget", title: "اعرض الميزانية",
    desc: "بنود الميزانية: المخطط والمصروف الفعلي.",
    example: "اعرض الميزانية",
    handler: function () {
      var state = budgetState();
      if (!state.items.length) return no("الميزانية فاضية.");
      return ok("بنود الميزانية: " + state.items.length + "\n" + state.items.slice(0, 40).map(function (it) {
        return "• " + clean(it.name, 50) + " — مخطط " + money(it.planned) + " · فعلي " + money(it.actual);
      }).join("\n"), state.items);
    }
  });

  register({
    id: "budget.add", section: "budget", title: "ضيف بند ميزانية",
    desc: "بند بمبلغ مخطط ومبلغ فعلي.",
    params: [{ name: "name", type: "string", required: true }, { name: "planned", type: "number" }, { name: "actual", type: "number" }],
    example: "ضيف للميزانية إيجار 3000",
    impact: "بيغيّر الميزانية",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم البند.");
      var state = budgetState();
      var rec = { id: "b" + Date.now(), name: name, planned: num(p.planned), actual: num(p.actual) };
      state.items.unshift(rec);
      put(BUD, JSON.stringify(state));
      return ok("اتضاف بند «" + name + "» بمخطط " + money(rec.planned) + " ج.م.", rec);
    }
  });

  /* ============================================================
     التذكيرات — reminders.v1 : {id, title, date, time, note}
     ============================================================ */

  var REM = "reminders.v1";

  register({
    id: "reminders.list", section: "reminders", title: "اعرض التذكيرات",
    desc: "التذكيرات القادمة.",
    example: "اعرض التذكيرات",
    handler: function () {
      var rows = readList(REM);
      if (!rows.length) return no("مفيش تذكيرات.");
      return ok("التذكيرات: " + rows.length + "\n" + rows.slice(0, 30).map(function (it) {
        return "• " + clean(it.date, 12) + (it.time ? " " + clean(it.time, 8) : "") + " — " + clean(it.title, 60);
      }).join("\n"), rows);
    }
  });

  register({
    id: "reminders.add", section: "reminders", title: "ضيف تذكير",
    desc: "تذكير بعنوان وتاريخ ووقت.",
    params: [{ name: "title", type: "string", required: true }, { name: "date", type: "string" }, { name: "time", type: "string" }, { name: "note", type: "string" }],
    example: "فكرني أدفع الكهربا بكرة",
    impact: "بيغيّر التذكيرات",
    handler: function (p) {
      var title = clean(p.title, 100);
      if (!title) return no("محتاج عنوان التذكير.");
      var rows = readList(REM);
      var rec = { id: "r" + Date.now(), title: title, date: clean(p.date, 12) || todayISO(), time: clean(p.time, 8), note: clean(p.note, 100) };
      rows.push(rec);
      writeList(REM, rows);
      return ok("اتضاف تذكير «" + title + "» يوم " + rec.date + ".", rec);
    }
  });

  /* ============================================================
     التقارير — بتقرأ من نفس مفاتيح الشاشات
     ============================================================ */

  register({
    id: "reports.daily", section: "reports", title: "تقرير النهاردة",
    desc: "ملخص واحد: مبيعات النهاردة، مصاريف، مخزون ناقص، ديون، تذكيرات.",
    example: "قوللي تقرير النهاردة",
    handler: function () {
      var today = todayISO();
      var inv = readList(INV).filter(function (it) { return String(it.date || "") === today; });
      var sales = inv.reduce(function (s, it) { return s + num(it.total); }, 0);
      var exp = readList(EXP).filter(function (it) { return String(it.date || "").slice(0, 10) === today; })
        .reduce(function (s, it) { return s + num(it.amount); }, 0);
      var low = readList(STOCK).filter(function (it) { return num(it.qty) <= num(it.min); });
      var debts = readList(DEBT);
      var owed = debts.filter(function (it) { return it.dir !== "out"; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
      var mine = debts.filter(function (it) { return it.dir === "out"; }).reduce(function (s, it) { return s + num(it.amount); }, 0);
      var rem = readList(REM).filter(function (it) { return String(it.date || "") >= today; });
      var lines = [
        "تقرير " + today,
        "• مبيعات: " + money(sales) + " ج.م في " + inv.length + " فاتورة",
        "• مصاريف: " + money(exp) + " ج.م",
        "• صافي النهاردة: " + money(sales - exp) + " ج.م",
        "• مخزون تحت الحد: " + low.length + " صنف" + (low.length ? " (" + low.slice(0, 5).map(function (it) { return clean(it.name, 30); }).join(" · ") + ")" : ""),
        "• ديون: عليك " + money(owed) + " · ليك " + money(mine),
        "• تذكيرات قادمة: " + rem.length
      ];
      return ok(lines.join("\n"), { sales: sales, expenses: exp, low: low.length, owed: owed, mine: mine, reminders: rem.length });
    }
  });

  register({
    id: "reports.inventoryValue", section: "reports", title: "قيمة المخزون",
    desc: "قيمة البضاعة اللي في المخزن بسعر الكتالوج.",
    example: "المخزون قيمته كام؟",
    handler: function () {
      var prices = {};
      readList(CAT).forEach(function (it) { prices[clean(it.name, 80)] = num(it.price); });
      var total = 0;
      var missing = [];
      readList(STOCK).forEach(function (it) {
        var price = prices[clean(it.name, 80)];
        if (price) total += price * num(it.qty);
        else missing.push(clean(it.name, 40));
      });
      return ok("قيمة المخزون: " + money(total) + " ج.م" + (missing.length ? " · " + missing.length + " صنف من غير سعر في الكتالوج" : ""), { total: total, missing: missing });
    }
  });

  /* ============================================================
     المشاريع — workspace.projects.v1
     ============================================================ */

  var PRJ = "workspace.projects.v1";

  function projectList() {
    var parsed = readList(PRJ);
    return parsed;
  }

  register({
    id: "projects.list", section: "projects", title: "اعرض المشاريع",
    desc: "المشاريع ومهامها.",
    example: "اعرض المشاريع",
    handler: function () {
      var rows = projectList();
      if (!rows.length) return no("مفيش مشاريع.");
      return ok("المشاريع: " + rows.length + "\n" + rows.slice(0, 30).map(function (it) {
        var tasks = Array.isArray(it.tasks) ? it.tasks : [];
        var done = tasks.filter(function (t) { return t && t.done; }).length;
        return "• " + clean(it.name || it.title || "مشروع", 60) + (tasks.length ? " — مهام " + done + "/" + tasks.length : "");
      }).join("\n"), rows);
    }
  });

  register({
    id: "projects.add", section: "projects", title: "ضيف مشروع",
    desc: "مشروع جديد باسمه.",
    params: [{ name: "name", type: "string", required: true }],
    example: "اعمل مشروع اسمه متجر",
    impact: "بيغيّر المشاريع",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم المشروع.");
      var rows = projectList();
      var rec = { id: "p" + Date.now(), name: name, tasks: [], notes: [], links: [], at: new Date().toISOString() };
      rows.unshift(rec);
      writeList(PRJ, rows);
      return ok("اتعمل مشروع «" + name + "».", rec);
    }
  });

  register({
    id: "projects.addTask", section: "projects", title: "ضيف مهمة لمشروع",
    desc: "مهمة جوه مشروع موجود بالاسم.",
    params: [{ name: "project", type: "string", required: true }, { name: "text", type: "string", required: true }],
    example: "ضيف مهمة للمشروع متجر: تجهيز الصفحة",
    impact: "بيغيّر مهام المشروع",
    handler: function (p) {
      var name = clean(p.project, 80);
      var text = clean(p.text, 200);
      if (!name || !text) return no("محتاج اسم المشروع ونص المهمة.");
      var rows = projectList();
      var prj = rows.filter(function (it) { return clean(it.name || it.title, 80) === name; })[0];
      if (!prj) return no("مفيش مشروع اسمه «" + name + "».");
      if (!Array.isArray(prj.tasks)) prj.tasks = [];
      prj.tasks.push({ id: "t" + Date.now(), text: text, done: false });
      writeList(PRJ, rows);
      return ok("اتضافت مهمة لمشروع «" + name + "»: " + text, prj);
    }
  });

  /* ============================================================
     الملفات — من CoreFiles لو موجود
     ============================================================ */

  register({
    id: "files.list", section: "files", title: "اعرض الملفات",
    desc: "ملفات المنصة المخزّنة على الجهاز (مخزن المتصفح).",
    example: "اعرض الملفات",
    ready: function () { return !!(root.CoreFiles && typeof root.CoreFiles.makeStore === "function"); },
    reason: "مخزن الملفات بيتحمّل مع شاشة الملفات — افتحها مرة واحدة وبعدها يشتغل",
    handler: function () {
      var FS = root.CoreFiles;
      if (!FS || typeof FS.makeStore !== "function") return no("مخزن الملفات مش متاح في الصفحة دي.");
      var fs = FS.makeStore();
      return Promise.resolve(fs.all()).then(function (rows) {
        rows = Array.isArray(rows) ? rows : [];
        if (!rows.length) return no("مفيش ملفات محفوظة على الجهاز ده.");
        var size = typeof FS.formatSize === "function" ? FS.formatSize : function (n) { return money(n) + " بايت"; };
        return ok("الملفات: " + rows.length + "\n" + rows.slice(0, 30).map(function (it) {
          var name = clean(it.name || it.id, 60);
          var bytes = Number(it.size || (it.data && it.data.length) || 0);
          return "• " + name + (bytes ? " — " + size(bytes) : "");
        }).join("\n"), rows);
      });
    }
  });

  /* ============================================================
     الأتمتة — بتشتغل من GitHub Actions
     ============================================================ */

  var WORKER = "https://core.yy01035336255.workers.dev";

  function workerBase() {
    try {
      var s = store();
      var custom = s ? String(s.get("core.worker.url", "") || "").trim() : "";
      if (custom) return custom.replace(/\/+$/, "");
    } catch (error) {}
    return WORKER;
  }

  /* جلسة المستخدم: التوكن في localStorage بيديرها ملف الدخول.
     هنا بنقراه بس — مفيش أي تعديل عليه. */
  function sessionToken() {
    try {
      var raw = root.localStorage ? root.localStorage.getItem("core.auth.session") : "";
      var parsed = JSON.parse(raw || "{}");
      return String((parsed && parsed.token) || "");
    } catch (error) { return ""; }
  }

  function workerAutomation(body) {
    var token = sessionToken();
    if (!token) return Promise.resolve(no("الأتمتة على السيرفر ومحتاجة تسجيل دخول على المنصة الأول."));
    if (typeof root.fetch !== "function") return Promise.resolve(no("مفيش اتصال من الصفحة دي."));
    return root.fetch(workerBase() + "/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data || {} };
      });
    }).then(function (out) {
      var d = out.data || {};
      if (out.status === 401) return no("الجلسة خلصت — سجّل دخول تاني على المنصة.");
      if (out.status === 423) return no(d.message || "الوكيل موقوف من صفحة الصلاحيات.");
      if (out.status === 402) return no(d.message || "الإجراء فيه فلوس ومحتاج موافقة مستر يوسف الأول.");
      if (out.status >= 400 || d.ok === false) return no(d.message || ("السيرفر رجّع " + out.status));
      return ok("تم.", d);
    }).catch(function (error) {
      return no("مش قادر أوصل للسيرفر: " + ((error && error.message) || "خطأ شبكة"));
    });
  }

  register({
    id: "automation.status", section: "automation", title: "حالة الأتمتة",
    desc: "الووركفلوز المسجلة وآخر التشغيلات — من محرك الأتمتة على السيرفر.",
    example: "الأتمتة شغالة؟",
    ready: function () { return !!sessionToken(); },
    reason: "محتاجة تسجيل دخول على المنصة",
    handler: function () {
      return workerAutomation({ action: "list" }).then(function (res) {
        if (!res.ok) return res;
        var flows = (res.data && res.data.workflows) || [];
        return workerAutomation({ action: "runs", limit: 5 }).then(function (runs) {
          var list = (runs.ok && runs.data && runs.data.runs) || [];
          var lines = ["الووركفلوز: " + flows.length];
          flows.slice(0, 10).forEach(function (f) {
            lines.push("• " + clean(f.name || f.id, 50) + (f.enabled === false ? " (مقفول)" : ""));
          });
          lines.push("آخر التشغيلات: " + list.length);
          list.slice(0, 5).forEach(function (r) {
            var when = String(r.started_at || r.at || "").slice(0, 16).replace("T", " ");
            lines.push("• " + clean(r.workflow_name || r.workflow_id || "تشغيل", 40) + " — " + clean(r.status || "?", 12) + (when ? " · " + when : ""));
          });
          return ok(lines.join("\n"), { workflows: flows, runs: list });
        });
      });
    }
  });

  register({
    id: "automation.run", section: "automation", title: "شغّل أتمتة",
    desc: "بيشغّل ووركفلو مسجّل بالاسم أو بالمعرّف على محرك الأتمتة في السيرفر.",
    params: [{ name: "workflow", type: "string", required: true }],
    example: "شغّل أتمتة التقرير اليومي",
    impact: "بيشغّل ووركفلو على السيرفر",
    ready: function () { return !!sessionToken(); },
    reason: "محتاجة تسجيل دخول على المنصة",
    handler: function (p) {
      var wanted = clean(p.workflow || p.id || "", 80);
      if (!wanted) return no("محتاج اسم الووركفلو أو معرّفه.");
      return workerAutomation({ action: "list" }).then(function (res) {
        if (!res.ok) return res;
        var flows = (res.data && res.data.workflows) || [];
        var hit = flows.filter(function (f) {
          return String(f.id) === wanted || clean(f.name, 80) === wanted || clean(f.name, 80).indexOf(wanted) > -1;
        })[0];
        if (!hit) return no("مفيش ووركفلو بالاسم «" + wanted + "» — المتاح: " + (flows.slice(0, 6).map(function (f) { return clean(f.name || f.id, 30); }).join(" · ") || "مفيش"));
        return workerAutomation({ action: "run", id: hit.id }).then(function (run) {
          if (!run.ok) return run;
          var r = (run.data && run.data.run) || {};
          return ok("اتشغّل «" + clean(hit.name || hit.id, 40) + "» — الحالة: " + clean(r.status || "بدأ", 20) + ".", run.data);
        });
      });
    }
  });

  /* ============================================================
     الواجهات — فتح أقسام المنصة
     ============================================================ */

  register({
    id: "ui.open", section: "ui", title: "افتح قسم",
    desc: "بيفتح قسم في المنصة بالاسم.",
    params: [{ name: "section", type: "string", required: true }],
    example: "افتح المخزون",
    handler: function (p) {
      var name = clean(p.section, 40);
      if (!name) return no("محتاج اسم القسم.");
      var el = root.document ? (root.document.querySelector('.section-item[data-open="' + name + '"]') || root.document.querySelector('.tab[data-open="' + name + '"]')) : null;
      if (!el) return no("مفيش قسم اسمه «" + name + "» في اللوحة.");
      el.click();
      return ok("فتحت قسم " + name + ".");
    }
  });

  register({
    id: "ui.sections", section: "ui", title: "اعرض الأقسام",
    desc: "كل أقسام المنصة اللي تفتح من اللوحة.",
    example: "إيه أقسام المنصة؟",
    handler: function () {
      var doc = root.document;
      if (!doc) return no("مفيش واجهة في البيئة دي.");
      var nodes = [].slice.call(doc.querySelectorAll(".section-item[data-open], .tab[data-open]"));
      var names = [];
      nodes.forEach(function (n) {
        var key = n.getAttribute("data-open");
        if (key && names.indexOf(key) === -1) names.push(key);
      });
      if (!names.length) return no("مفيش أقسام ظاهرة.");
      return ok("الأقسام: " + names.length + "\n" + names.join(" · "), names);
    }
  });

  /* ============================================================
     قراءة الباراميترات من الكلام الحر
     ------------------------------------------------------------
     الوكيل بيمرّر نص المستخدم للأداة، فكل فعل بيعرف يستخرج
     اللي محتاجه بنفسه. لو ناقص حاجة، بيرجّع __missing عشان
     الوكيل يقول للمستخدم محتاج إيه بدل ما يفشل في صمت.
     ============================================================ */

  function numbersIn(text) {
    var found = String(text || "").match(/[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g) || [];
    return found.map(num);
  }

  function withoutNumbers(text) {
    return String(text || "").replace(/[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g, " ").replace(/\s+/g, " ").trim();
  }

  function tidy(text, drop) {
    var out = " " + String(text || "") + " ";
    (drop || []).forEach(function (word) {
      out = out.replace(new RegExp("\\s" + word + "\\s", "g"), " ");
    });
    return out.replace(/[\s:،,]+/g, " ").trim();
  }

  function need(params, keys) {
    var missing = keys.filter(function (k) { return !params[k] && params[k] !== 0; });
    if (missing.length) { params.__missing = missing; }
    return params;
  }

  var UI_KEYS = {
    "المخزون": "stock", "مخزون": "stock", "الفواتير": "invoices", "فواتير": "invoices",
    "العملاء": "customers", "عملاء": "customers", "المصاريف": "expenses", "مصاريف": "expenses",
    "الميزانية": "budget", "ميزانية": "budget", "التذكيرات": "reminders", "تذكيرات": "reminders",
    "المشاريع": "projects", "مشاريع": "projects", "الملفات": "filemanager", "ملفات": "filemanager",
    "الكتالوج": "catalog", "كتالوج": "catalog", "الموردين": "suppliers", "موردين": "suppliers",
    "الديون": "debts", "ديون": "debts", "التقارير": "home", "تقارير": "home",
    "الواجهات": "build", "الأتمتة": "automation", "اتمتة": "automation", "أتمتة": "automation"
  };

  function setParse(id, fn) { if (REG[id]) REG[id].parse = fn; }

  setParse("stock.add", function (text) {
    var body = tidy(text, ["ضيف", "أضف", "اضف", "للمخزن", "المخزن", "صنف", "جديد", "من"]);
    var nums = numbersIn(body);
    var name = tidy(withoutNumbers(body), ["كيس", "كيلو", "علبة", "علبه", "كرتونة", "كرتونه", "قطعة", "قطعه", "وحدة", "وحده"]);
    return need({ name: name, qty: nums.length ? nums[0] : 0, unit: "" }, ["name"]);
  });

  setParse("stock.setQty", function (text) {
    var nums = numbersIn(text);
    var name = tidy(text, ["خلي", "خلى", "كمية", "الكمية", "صنف", "بقت", "يكون", "تكون"]);
    name = withoutNumbers(name).trim();
    return need({ name: name, qty: nums.length ? nums[0] : 0 }, ["name", "qty"]);
  });

  setParse("customers.add", function (text) {
    var phone = (String(text).match(/[0-9٠-٩]{7,}/g) || [""])[0];
    var name = tidy(withoutNumbers(text), ["ضيف", "أضف", "اضف", "عميل", "جديد", "اسمه", "اسم", "رقمه", "تليفونه", "موبايله"]);
    return need({ name: name, phone: phone, note: "" }, ["name"]);
  });

  setParse("customers.find", function (text) {
    var q = tidy(text, ["دوّر", "دور", "على", "عن", "العميل", "عميل", "ابحث", "بحث", "هات", "لي"]);
    return need({ q: q }, ["q"]);
  });

  setParse("catalog.add", function (text) {
    var nums = numbersIn(text);
    var name = tidy(withoutNumbers(text), ["ضيف", "أضف", "اضف", "للكتالوج", "الكتالوج", "صنف", "بسعر", "سعر", "ج.م", "جنيه"]);
    return need({ name: name, price: nums.length ? nums[0] : 0, unit: "" }, ["name", "price"]);
  });

  setParse("suppliers.add", function (text) {
    var nums = numbersIn(text);
    var body = tidy(withoutNumbers(text), ["ضيف", "أضف", "اضف", "سعر", "بسعر", "المورد", "عنده", "من"]);
    var parts = body.split(/\s+/).filter(Boolean);
    var supplier = parts[0] || "";
    var item = parts.slice(1).join(" ");
    return need({ supplier: supplier, item: item, price: nums.length ? nums[0] : 0 }, ["supplier", "item", "price"]);
  });

  setParse("expenses.add", function (text) {
    var nums = numbersIn(text);
    var note = tidy(withoutNumbers(text), ["سجّل", "سجل", "مصروف", "بمبلغ", "مبلغ", "ج.م", "جنيه"]);
    return need({ amount: nums.length ? nums[0] : 0, note: note, date: "" }, ["amount"]);
  });

  setParse("debts.add", function (text) {
    var nums = numbersIn(text);
    var dir = /(ليه|لي|لى|عندي|لى عند)/.test(text) ? "out" : "in";
    var name = tidy(withoutNumbers(text), ["سجّل", "سجل", "إن", "ان", "دين", "عليه", "عليها", "عليك", "ليه", "لى", "لي", "بمبلغ", "مبلغ"]);
    return need({ name: name, amount: nums.length ? nums[0] : 0, dir: dir, note: "" }, ["name", "amount"]);
  });

  setParse("budget.add", function (text) {
    var nums = numbersIn(text);
    var name = tidy(withoutNumbers(text), ["ضيف", "أضف", "اضف", "للميزانية", "الميزانية", "بند", "بمبلغ", "مبلغ", "مخطط"]);
    return need({ name: name, planned: nums.length ? nums[0] : 0, actual: nums.length > 1 ? nums[1] : 0 }, ["name"]);
  });

  setParse("reminders.add", function (text) {
    var body = tidy(text, ["فكرني", "فكّرني", "ذكرني", "ضيف", "تذكير", "إن", "ان", "بـ", "ب"]);
    var date = "";
    if (/بكرة|بكره/.test(text)) {
      var d = new Date(); d.setDate(d.getDate() + 1);
      date = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    }
    return need({ title: withoutNumbers(body).trim() || body, date: date, time: "", note: "" }, ["title"]);
  });

  setParse("invoices.create", function (text) {
    var body = String(text || "");
    var client = "";
    var cm = body.match(/(?:لعميل|للعميل|العميل)\s+(?:اسمه\s+)?([^:،\n]+)/);
    if (cm) client = cm[1].trim();
    var items = body;
    var cut = body.indexOf(":");
    if (cut > -1) items = body.slice(cut + 1);
    items = items.replace(/(?:لعميل|للعميل|العميل)\s+[^:،\n]+/, "");
    return need({ client: client, items: items.trim(), discount: 0, tax: 0 }, ["items"]);
  });

  setParse("projects.add", function (text) {
    var name = tidy(text, ["اعمل", "ضيف", "أضف", "اضف", "مشروع", "جديد", "اسمه", "اسم"]);
    return need({ name: name }, ["name"]);
  });

  setParse("projects.addTask", function (text) {
    var body = String(text || "");
    var prj = "";
    var tx = body;
    var pm = body.match(/(?:للمشروع|المشروع|مشروع)\s+([^:\n]+)/);
    if (pm) prj = pm[1].trim();
    var cut = body.indexOf(":");
    if (cut > -1) tx = body.slice(cut + 1).trim();
    return need({ project: prj, text: tx }, ["project", "text"]);
  });

  setParse("automation.run", function (text) {
    var name = tidy(text, ["شغّل", "شغل", "أتمتة", "اتمتة", "الأتمتة", "الوركفلو", "ووركفلو", "أتمتة", "باسم"]);
    return need({ workflow: name }, ["workflow"]);
  });

  /* ============================================================
     جسر أدوات الأتمتة المحلية
     ------------------------------------------------------------
     أدوات الأتمتة (automation/nodes/tools) شغالة على الجهاز بنفس
     منطق أي أداة. هنا بنحمّلها ونعرّضها للوكيل كأفعال «tool.<id>».
     التحميل بيحصل في الخلفية؛ لو الملفات مش موجودة، مفيش أي عطل.
     ============================================================ */

  var TOOL_PATHS = [
    "automation/nodes/tools/index.js",
    "core/automation/nodes/tools/index.js"
  ];

  function registerLocalTools(nodes) {
    (nodes || []).forEach(function (node) {
      if (!node || !node.id || typeof node.execute !== "function") return;
      var id = "tool." + node.id;
      if (REG[id]) return;
      register({
        id: id,
        section: "tools",
        title: node.name || node.id,
        desc: node.description || "",
        params: (node.fields || []).map(function (f) {
          return { name: f.key, type: f.type || "text", required: !!f.required, label: f.label || f.key };
        }),
        example: "",
        level: 1,
        handler: function (params) {
          var input = (params && params.input) || {};
          var clean = {};
          (node.fields || []).forEach(function (f) {
            var v = params ? params[f.key] : undefined;
            clean[f.key] = v === undefined || v === "" ? f.default : v;
          });
          return Promise.resolve(node.execute({ input: input, params: clean, vars: {} })).then(function (res) {
            if (res && res.ok) {
              var data = res.data || {};
              return ok(data.text || toTextOf(data), data);
            }
            return no((res && res.error) || "الأداة مرجّعتش نتيجة");
          });
        },
        parse: function (text) {
          var raw = String(text || "").trim();
          if (raw.charAt(0) === "{") {
            try {
              var parsed = JSON.parse(raw);
              if (parsed && typeof parsed === "object") return parsed;
            } catch (error) {}
          }
          return { text: raw };
        }
      });
    });
  }

  function toTextOf(data) {
    if (data == null) return "";
    if (typeof data === "string") return data;
    try { return JSON.stringify(data, null, 2); } catch (error) { return String(data); }
  }

  /* الاستيراد المباشر بدل حقن <script> inline: سياسة الـCSP بتمنع السكريبت
     اللي متحطوط جوه الصفحة، فكانت الأدوات المحلية ما بتوصلش للمساعد خالص.
     import() ديناميكي بيشتغل من ملف عادي ومش محتاج CSP أوسع. */
  function loadLocalTools() {
    if (!root.document) return;
    if (root.PH && root.PH.localTools) { registerLocalTools(root.PH.localTools); return; }
    try {
      var here = String((root.location && root.location.pathname) || "");
      var base = here.indexOf("/core/") === 0 ? "/core/automation/nodes/tools/index.js" : "/automation/nodes/tools/index.js";
      import(base).then(function (m) {
        var list = m.default || m.TOOL_NODES || m.NODES || [];
        root.PH = root.PH || {};
        root.PH.localTools = list;
        try { root.dispatchEvent(new Event("ph:localtools")); } catch (error) {}
      }).catch(function () {});
    } catch (error) {}
  }

  if (root.addEventListener) {
    root.addEventListener("ph:localtools", function () {
      registerLocalTools(root.PH && root.PH.localTools);
    });
  }
  try {
    if (root.requestIdleCallback) root.requestIdleCallback(loadLocalTools, { timeout: 3000 });
    else setTimeout(loadLocalTools, 1200);
  } catch (error) {}

  setParse("ui.open", function (text) {
    var body = tidy(text, ["افتح", "روح", "وديني", "خدني", "انتقل", "اعرض", "شوف", "قسم"]);
    var key = "";
    Object.keys(UI_KEYS).forEach(function (word) { if (!key && body.indexOf(word) > -1) key = UI_KEYS[word]; });
    return need({ section: key || body }, ["section"]);
  });
})();
