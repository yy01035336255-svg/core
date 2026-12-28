/* ============================================================
   مستر يوسف — أفعال الأقسام اللي مكانش ليها أفعال
   ------------------------------------------------------------
   نفس عقد assets/actions.js بالحرف: كل فعل بيتسجّل في
   PH.actions.register، والوكيل بينفّذه من نفس الجدول.

   قاعدة البيانات هنا هي نفسها اللي الشاشة بتقراها:
   الصيدلية ليها مجموعاتها الخاصة في Firestore
   (pharmacy_items · pharmacy_suppliers · pharmacy_sales)،
   فالوكيل بيقرا ويكتب من نفس المكان اللي الكاشير بيكتب فيه.

   مفيش مفتاح ولا سر هنا، ومفيش نداء إلا على YC.rest.
   ============================================================ */
(function (root) {
  "use strict";

  var PH = root.PH = root.PH || {};
  var A = PH.actions;
  if (!A || typeof A.register !== "function") return;

  var ITEMS = "pharmacy_items";
  var SUPPLIERS = "pharmacy_suppliers";
  var SALES = "pharmacy_sales";

  function rest(path, opts) {
    if (!root.YC || typeof root.YC.rest !== "function") {
      return Promise.reject(new Error("طبقة الـAPI مش متحمّلة على الصفحة دي"));
    }
    return root.YC.rest(path, opts);
  }
  function ok(text, data) { return { ok: true, text: text, data: data || null }; }
  function no(text, data) { return { ok: false, text: text, data: data || null }; }
  function clean(v, max) { return String(v == null ? "" : v).trim().slice(0, max || 120); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function money(n) {
    var v = Math.round(num(n) * 100) / 100;
    try { return v.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (e) { return String(v); }
  }
  function newId(prefix) {
    return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function todayISO() {
    var d = new Date();
    var m = ("0" + (d.getMonth() + 1)).slice(-2);
    var day = ("0" + d.getDate()).slice(-2);
    return d.getFullYear() + "-" + m + "-" + day;
  }
  function list(collection, query) {
    return rest("/rest/v1/" + collection + (query || "?select=*&limit=500")).then(function (rows) {
      return Array.isArray(rows) ? rows : [];
    });
  }

  /* ---------- الصيدلية ---------- */

  A.register({
    id: "pharmacy.list", section: "pharmacy", sectionName: "الصيدلية",
    title: "اعرض أصناف الصيدلية",
    desc: "بيقرا نفس أصناف شاشة الصيدلية من قاعدة البيانات: الاسم والكمية والسعر.",
    example: "إيه الأصناف اللي في الصيدلية؟",
    handler: function () {
      return list(ITEMS, "?select=id,name,qty,price,unit&order=name.asc&limit=300").then(function (items) {
        if (!items.length) return ok("الصيدلية مفيهاش أصناف لسه.");
        var lines = items.slice(0, 40).map(function (it) {
          return "• " + clean(it.name, 60) + " — كمية " + money(it.qty) + " · سعر " + money(it.price);
        });
        return ok("أصناف الصيدلية: " + items.length + "\n" + lines.join("\n"), items);
      });
    }
  });

  A.register({
    id: "pharmacy.add", section: "pharmacy", sectionName: "الصيدلية",
    title: "ضيف صنف للصيدلية",
    desc: "بيضيف صنف جديد لمجموعة pharmacy_items بنفس شكل الشاشة، فبيظهر عند الكاشير فورًا.",
    params: [
      { name: "name", type: "string", required: true },
      { name: "price", type: "number" },
      { name: "qty", type: "number" },
      { name: "unit", type: "string" }
    ],
    example: "ضيف صنف بنادول بسعر 25 وكمية 30 في الصيدلية",
    impact: "بيغيّر بيانات الصيدلية",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم الصنف.");
      return list(ITEMS, "?select=id,name&limit=500").then(function (items) {
        var found = items.filter(function (it) { return clean(it.name, 80) === name; })[0];
        if (found) {
          var qty = num(found.qty) + num(p.qty || 0);
          var body = { qty: qty };
          if (p.price != null) body.price = num(p.price);
          return rest("/rest/v1/" + ITEMS + "?id=eq." + encodeURIComponent(found.id), { method: "PATCH", body: body })
            .then(function () { return ok("«" + name + "» كان موجود — الكمية بقت " + money(qty) + ".", { id: found.id, qty: qty }); });
        }
        var row = {
          id: newId("item"),
          name: name,
          price: num(p.price || 0),
          qty: num(p.qty || 0),
          unit: clean(p.unit, 12),
          created_at: new Date().toISOString()
        };
        return rest("/rest/v1/" + ITEMS, { method: "POST", body: [row] }).then(function () {
          return ok("اتضاف «" + name + "» بكمية " + money(row.qty) + " وسعر " + money(row.price) + ".", row);
        });
      });
    }
  });

  A.register({
    id: "pharmacy.low", section: "pharmacy", sectionName: "الصيدلية",
    title: "أصناف الصيدلية اللي قربت تخلص",
    desc: "الأصناف اللي كميتها أقل من أو تساوي الحد (افتراضي 5).",
    params: [{ name: "min", type: "number" }],
    example: "إيه اللي قرب يخلص في الصيدلية؟",
    handler: function (p) {
      var min = p.min == null ? 5 : num(p.min);
      return list(ITEMS, "?select=id,name,qty,price&limit=500").then(function (items) {
        var low = items.filter(function (it) { return num(it.qty) <= min; })
          .sort(function (a, b) { return num(a.qty) - num(b.qty); });
        if (!low.length) return ok("مفيش صنف تحت " + money(min) + " — الصيدلية تمام.");
        return ok("قرب يخلص: " + low.length + " صنف\n" + low.map(function (it) {
          return "• " + clean(it.name, 60) + ": " + money(it.qty);
        }).join("\n"), low);
      });
    }
  });

  A.register({
    id: "pharmacy.suppliers", section: "pharmacy", sectionName: "الصيدلية",
    title: "اعرض موردين الصيدلية",
    desc: "بيقرا موردين الصيدلية من نفس مجموعة الشاشة.",
    example: "مين موردين الصيدلية؟",
    handler: function () {
      return list(SUPPLIERS, "?select=id,name,phone&limit=200").then(function (rows) {
        if (!rows.length) return ok("مفيش موردين مسجّلين في الصيدلية.");
        return ok("موردين الصيدلية: " + rows.length + "\n" + rows.slice(0, 30).map(function (s) {
          return "• " + clean(s.name, 60) + (s.phone ? " — " + clean(s.phone, 20) : "");
        }).join("\n"), rows);
      });
    }
  });

  A.register({
    id: "pharmacy.salesToday", section: "pharmacy", sectionName: "الصيدلية",
    title: "مبيعات الصيدلية النهاردة",
    desc: "بيجمع فواتير النهاردة من pharmacy_sales ويستثني الملغى.",
    example: "مبيعات الصيدلية النهاردة كام؟",
    handler: function () {
      var from = todayISO() + "T00:00:00.000Z";
      return list(SALES, "?select=id,at,total,voided&at=gte." + encodeURIComponent(from) + "&limit=500").then(function (rows) {
        var live = rows.filter(function (r) { return r.voided !== true; });
        var total = live.reduce(function (sum, r) { return sum + num(r.total); }, 0);
        if (!live.length) return ok("مفيش مبيعات مسجّلة النهاردة.");
        return ok("مبيعات النهاردة: " + live.length + " فاتورة بإجمالي " + money(total) + ".", { count: live.length, total: total });
      });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
