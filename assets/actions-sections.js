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
  /* كل الأفعال هنا بتقرا وتكتب في Firestore مباشرة — بنعلّمها عشان
     الوكيل يفضّلها على فعل قديم بيخزّن محلي لما الاتنين يتساووا. */
  var registerRaw = A.register.bind(A);
  A.register = function (def) {
    if (def && !def.store) def.store = "firestore";
    return registerRaw(def);
  };

  var ITEMS = "pharmacy_items";
  var SUPPLIERS = "pharmacy_suppliers";
  var SALES = "pharmacy_sales";

  function rest(path, opts) {
    if (!root.YC || typeof root.YC.rest !== "function") {
      return Promise.reject(new Error("طبقة الـAPI مش متحمّلة على الصفحة دي"));
    }
    return root.YC.rest(path, opts);
  }
  /* تأكيد الكتابة: بنقرا الصف من السيرفر بعد الكتابة. لو مش لاقينه،
     الفعل ميقولش «تم» — يقول إنه نفّذ بس مش متأكد. */
  function verifyRow(table, id) {
    if (!id) return Promise.resolve(false);
    try { root.YC_FORCE_FRESH = true; } catch (e) {}
    return rest("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id) + "&select=id").then(function (rows) {
      try { root.YC_FORCE_FRESH = false; } catch (e) {}
      return !!(rows && rows.length);
    }, function () {
      try { root.YC_FORCE_FRESH = false; } catch (e) {}
      return false;
    });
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
          if (p.price != null) body.sellPrice = num(p.price);
          return rest("/rest/v1/" + ITEMS + "?id=eq." + encodeURIComponent(found.id), { method: "PATCH", body: body })
            .then(function () { return ok("«" + name + "» كان موجود — الكمية بقت " + money(qty) + ".", { id: found.id, qty: qty }); });
        }
        /* شكل الصف زي ما شاشة الصيدلية بتقراه بالحرف:
           sellPrice · buyPrice · minQty. قبل كده كنا بنكتب price
           فالشاشة كانت بتعرض 0.00. */
        var row = {
          id: newId("item"),
          name: name,
          barcode: "",
          buyPrice: num(p.buy || 0),
          sellPrice: num(p.price || 0),
          qty: num(p.qty || 0),
          minQty: num(p.min || 0),
          unit: clean(p.unit, 12),
          created_at: new Date().toISOString()
        };
        return rest("/rest/v1/" + ITEMS, { method: "POST", body: [row] }).then(function () {
          return verifyRow(ITEMS, row.id).then(function (there) {
            if (!there) return no("نفّذت الطلب بس مش لاقي «" + name + "» في البيانات — مش متأكد إنه اتسجل.");
            return ok("اتضاف «" + name + "» بكمية " + money(row.qty) + " وسعر " + money(row.price) + ".", row);
          });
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

/* ---------- المركز (hub) ---------- */
(function (root) {
  "use strict";
  var PH = root.PH || {};
  var A = PH.actions;
  if (!A || typeof A.register !== "function") return;

  function sites() {
    var S = root.CoreSites;
    if (!S || typeof S.list !== "function") return [];
    return S.list() || [];
  }
  function hubState() {
    try { return JSON.parse(root.localStorage.getItem("hub.state") || "{}") || {}; } catch (e) { return {}; }
  }
  function pushHub() {
    try {
      if (root.YC && root.YC.data && root.YC.data.kvSet) {
        var raw = root.localStorage.getItem("hub.state");
        root.YC.data.kvSet("hub.state", raw ? JSON.parse(raw) : {}, "g");
      }
    } catch (e) {}
  }
  function open(id) {
    var S = root.CoreSites;
    if (!S) return null;
    try { return S.isOpen(id); } catch (e) { return null; }
  }

  A.register({
    id: "hub.programs", section: "hub", sectionName: "المركز",
    title: "اعرض برامج المنصة وحالتها",
    desc: "كل برامج المنصة ومعاها مفتوح ولا مقفول.",
    example: "إيه البرامج اللي في المنصة؟",
    handler: function () {
      var all = sites();
      if (!all.length) {
        /* قايمة الأسماء ساكنة في shared/sites.js — مش محمّلة على كل صفحة.
           بنقول الحقيقة بدل ما نرجّع فاضي: مين مقفول بس، والأسماء من صفحة المركز. */
        var st = hubState();
        var closed = Object.keys((st && st.closed) || {});
        if (!closed.length) return { ok: true, text: "مفيش برنامج مقفول. قايمة الأسماء الكاملة في صفحة المركز." };
        return { ok: true, text: "مقفول دلوقتي: " + closed.length + " برنامج\n" + closed.map(function (id) { return "• " + id; }).join("\n") + "\n(الأسماء الكاملة في صفحة المركز)", data: { closed: closed } };
      }
      var lines = all.map(function (s) {
        var isOpen = open(s.id);
        return "• " + (s.ar || s.id) + " — " + (isOpen === false ? "مقفول" : "مفتوح");
      });
      return { ok: true, text: "برامج المنصة: " + all.length + "\n" + lines.join("\n"), data: all.map(function (s) { return { id: s.id, name: s.ar || s.id, open: open(s.id) !== false }; }) };
    }
  });

  A.register({
    id: "hub.toggle", section: "hub", sectionName: "المركز",
    title: "افتح أو اقفل برنامج",
    desc: "بيقفل برنامج من المركز (مفيش وصول له من لينك مباشر) أو يفتحه تاني، ويرفع الحالة على السيرفر.",
    params: [{ name: "id", type: "string", required: true }, { name: "open", type: "boolean" }],
    example: "اقفل برنامج الصيدلية",
    impact: "بيغيّر وصول المستخدم لبرنامج",
    handler: function (p) {
      var id = String(p.id == null ? "" : p.id).trim();
      if (!id) return { ok: false, text: "محتاج معرّف البرنامج." };
      var S = root.CoreSites;
      var all = sites();
      var hit = all.filter(function (s) { return s.id === id || s.ar === id || s.en === id; })[0];
      if (all.length && !hit) return { ok: false, text: "مفيش برنامج اسمه «" + id + "»." };
      var target = hit ? hit.id : id;
      var label = hit ? (hit.ar || hit.id) : id;
      var want = p.open === false ? false : true;
      if (S && typeof S.setOpen === "function" && hit) {
        S.setOpen(target, want);
      } else {
        var st = hubState();
        st.closed = st.closed || {};
        if (want) delete st.closed[target]; else st.closed[target] = true;
        try { root.localStorage.setItem("hub.state", JSON.stringify(st)); } catch (e) { return { ok: false, text: "مقدرتش أحفظ حالة البرنامج." }; }
      }
      pushHub();
      return { ok: true, text: "«" + label + "» بقى " + (want ? "مفتوح" : "مقفول") + ".", data: { id: target, open: want } };
    }
  });

  /* ---------- عدّاد الاستخدام ---------- */
  function usage() {
    try { return JSON.parse(root.localStorage.getItem("core.usage.v1") || "{}") || {}; } catch (e) { return {}; }
  }
  function budget() {
    try { return Number(root.localStorage.getItem("core.usage.budget") || 0) || 0; } catch (e) { return 0; }
  }
  function dayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  A.register({
    id: "usage.today", section: "usage", sectionName: "عدّاد الاستخدام",
    title: "استخدام النهاردة",
    desc: "عدد الطلبات والتوكنز والتكلفة التقديرية النهاردة، لكل مزوّد.",
    example: "صرفت كام توكن النهاردة؟",
    handler: function () {
      var raw = usage();
      var day = (raw.days || {})[dayKey()] || {};
      var providers = Object.keys(day);
      if (!providers.length) return { ok: true, text: "مفيش استخدام مسجّل النهاردة. الميزانية: " + budget() };
      var total = 0, req = 0;
      var lines = providers.map(function (name) {
        var b = day[name] || {};
        total += Number(b.total || b.est || 0) || 0;
        req += Number(b.req || 0) || 0;
        return "• " + name + ": " + (b.req || 0) + " طلب · " + (b.total || 0) + " توكن";
      });
      return { ok: true, text: "النهاردة: " + req + " طلب · " + total + " توكن\n" + lines.join("\n"), data: { req: req, total: total, providers: providers } };
    }
  });

  A.register({
    id: "usage.budget", section: "usage", sectionName: "عدّاد الاستخدام",
    title: "اعرض أو ظبّط ميزانية الاستخدام",
    desc: "من غير رقم بيرجّع الميزانية الحالية. برقم بيحطها.",
    params: [{ name: "amount", type: "number" }],
    example: "خلي ميزانية الاستخدام 1000",
    impact: "بيغيّر حد الصرف",
    handler: function (p) {
      if (p.amount == null) return { ok: true, text: "الميزانية الحالية: " + budget(), data: { budget: budget() } };
      var v = Number(p.amount);
      if (!isFinite(v) || v < 0) return { ok: false, text: "الميزانية لازم تكون رقم موجب." };
      try { root.localStorage.setItem("core.usage.budget", String(v)); } catch (e) { return { ok: false, text: "مقدرتش أحفظ الميزانية." }; }
      return { ok: true, text: "الميزانية بقت " + v + ".", data: { budget: v } };
    }
  });
})(typeof window !== "undefined" ? window : globalThis);

/* ---------- مخزن مشترك للأقسام اللي بتكتب عبر CoreTenant ----------
   نفس عقد CoreTenant بالحرف: مفتاح المستأجر في localStorage + صف tool_state.
   بنستخدمه بدل ما نعتمد على وجود CoreTenant على الصفحة اللي الوكيل شغال عليها. */
(function (root) {
  "use strict";
  var PH = root.PH || {};
  var A = PH.actions;
  if (!A || typeof A.register !== "function") return;

  function tenant() {
    try { return (root.YC && root.YC.data && root.YC.data.tenant && root.YC.data.tenant()) || ""; } catch (e) { return ""; }
  }
  function tGet(name, fb) {
    try {
      var t = tenant();
      var raw = t ? root.localStorage.getItem("t:" + t + ":" + name) : null;
      if (raw == null) raw = root.localStorage.getItem(name);
      return raw == null ? fb : JSON.parse(raw);
    } catch (e) { return fb; }
  }
  function tSet(name, value) {
    try {
      var t = tenant();
      root.localStorage.setItem(t ? "t:" + t + ":" + name : name, JSON.stringify(value));
    } catch (e) { return false; }
    try { if (root.YC && root.YC.data && root.YC.data.kvSet) root.YC.data.kvSet(name, value); } catch (e) {}
    return true;
  }
  function ok(text, data) { return { ok: true, text: text, data: data || null }; }
  function no(text) { return { ok: false, text: text }; }
  function clean(v, max) { return String(v == null ? "" : v).trim().slice(0, max || 120); }

  /* ---------- المحتوى ---------- */
  var STAGES = { idea: "الفكرة", script: "السكربت", voice: "الصوت", scenes: "المشاهد", pack: "الحزمة" };

  function pipeState() {
    var st = tGet("content.pipe", null) || {};
    var on = st.on || {};
    var merged = {};
    Object.keys(STAGES).forEach(function (k) { merged[k] = on[k] === undefined ? true : !!on[k]; });
    return { on: merged, draft: st.draft || {} };
  }

  A.register({
    id: "content.pipe", section: "content", sectionName: "المحتوى",
    title: "حالة خط إنتاج المحتوى",
    desc: "بين كل مرحلة في الخط (الفكرة/السكربت/الصوت/المشاهد/الحزمة) شغالة ولا مقفولة، والمسودة الحالية.",
    example: "خط المحتوى شغال إزاي؟",
    handler: function () {
      var st = pipeState();
      var lines = Object.keys(STAGES).map(function (k) { return "• " + STAGES[k] + ": " + (st.on[k] ? "شغالة" : "مقفولة"); });
      var draft = Object.keys(st.draft || {}).length;
      return ok("خط المحتوى:\n" + lines.join("\n") + "\nالمسودة: " + (draft ? draft + " عنصر" : "فاضية"), st);
    }
  });

  A.register({
    id: "content.stage", section: "content", sectionName: "المحتوى",
    title: "شغّل أو اقفل مرحلة في خط المحتوى",
    desc: "بيقلب مرحلة واحدة (idea/script/voice/scenes/pack) ويحفظ في نفس مفتاح الشاشة.",
    params: [{ name: "stage", type: "string", required: true }, { name: "on", type: "boolean" }],
    example: "اقفل مرحلة الصوت في المحتوى",
    impact: "بيغيّر إعدادات خط المحتوى",
    handler: function (p) {
      var key = clean(p.stage, 20).toLowerCase();
      var map = { "الفكرة": "idea", "السكربت": "script", "الصوت": "voice", "المشاهد": "scenes", "الحزمة": "pack" };
      if (map[key]) key = map[key];
      if (!STAGES[key]) return no("مرحلة مش معروفة: «" + p.stage + "». المتاح: " + Object.keys(STAGES).join(" · "));
      var st = pipeState();
      st.on[key] = p.on === false ? false : true;
      if (!tSet("content.pipe", st)) return no("مقدرتش أحفظ إعدادات المحتوى.");
      return ok("مرحلة «" + STAGES[key] + "» بقت " + (st.on[key] ? "شغالة" : "مقفولة") + ".", st.on);
    }
  });

  /* ---------- افحص نظامي ---------- */
  A.register({
    id: "syscheck.report", section: "syscheck", sectionName: "افحص نظامي",
    title: "آخر تقرير فحص للنظام",
    desc: "بيقرا آخر تقرير محفوظ من شاشة «افحص نظامي».",
    example: "آخر فحص للنظام طلع إيه؟",
    handler: function () {
      var rep = tGet("syscheck.report.v1", null);
      if (!rep) return ok("مفيش تقرير فحص محفوظ لسه — شغّل الفحص من الشاشة.");
      var score = rep.score != null ? rep.score : rep.total;
      var text = "آخر فحص: " + (rep.at || rep.date || "من غير تاريخ") + (score != null ? " · النتيجة " + score : "");
      var issues = Array.isArray(rep.issues) ? rep.issues : (Array.isArray(rep.items) ? rep.items : []);
      if (issues.length) text += "\nمشاكل: " + issues.length;
      return ok(text, rep);
    }
  });

  A.register({
    id: "syscheck.leads", section: "syscheck", sectionName: "افحص نظامي",
    title: "العملاء المحتملين من الفحص",
    desc: "آخر ٣٠ عميل محتمل اتسجلوا من شاشة الفحص.",
    example: "فيه عملاء جايين من الفحص؟",
    handler: function () {
      var leads = tGet("syscheck.leads.v1", []);
      if (!Array.isArray(leads) || !leads.length) return ok("مفيش عملاء محتملين مسجّلين.");
      return ok("عملاء محتملين: " + leads.length + "\n" + leads.slice(0, 20).map(function (l) {
        return "• " + clean(l && (l.name || l.phone || l.id) || "—", 60);
      }).join("\n"), leads);
    }
  });

  /* ---------- الإيجنت ---------- */
  A.register({
    id: "agent.lastRun", section: "agent", sectionName: "الإيجنت",
    title: "آخر تشغيل للإيجنت",
    desc: "حالة آخر تشغيل محفوظ (المهام اللي اتخطّطت والنتيجة).",
    example: "آخر مرة الإيجنت اشتغل عمل إيه؟",
    handler: function () {
      var st = tGet("agent.orch.v1", null);
      if (!st) return ok("مفيش تشغيل محفوظ للإيجنت.");
      var tasks = Array.isArray(st.tasks) ? st.tasks : [];
      return ok("آخر تشغيل: " + (st.at || st.startedAt || "من غير وقت") + " · مهام: " + tasks.length + (st.status ? " · " + st.status : ""), st);
    }
  });

  A.register({
    id: "agent.history", section: "agent", sectionName: "الإيجنت",
    title: "سجل تشغيلات الإيجنت",
    desc: "آخر التشغيلات المحفوظة بالتاريخ والحالة.",
    params: [{ name: "limit", type: "number" }],
    example: "الإيجنت اشتغل كام مرة؟",
    handler: function (p) {
      var h = tGet("agent.orch.history.v1", []);
      if (!Array.isArray(h) || !h.length) return ok("سجل الإيجنت فاضي.");
      var n = Math.min(Math.max(Number(p.limit) || 10, 1), 50);
      return ok("سجل الإيجنت: " + h.length + " تشغيل\n" + h.slice(0, n).map(function (r) {
        return "• " + (r && (r.at || r.startedAt) || "—") + (r && r.status ? " — " + r.status : "");
      }).join("\n"), h.slice(0, n));
    }
  });
})(typeof window !== "undefined" ? window : globalThis);

/* ---------- المخزن · التصدير · الاستوديو · المحرر · الأكاديمية · القواعد ---------- */
(function (root) {
  "use strict";
  var PH = root.PH || {};
  var A = PH.actions;
  if (!A || typeof A.register !== "function") return;

  function tenant() {
    try { return (root.YC && root.YC.data && root.YC.data.tenant && root.YC.data.tenant()) || ""; } catch (e) { return ""; }
  }
  function tGet(name, fb) {
    try {
      var t = tenant();
      var raw = t ? root.localStorage.getItem("t:" + t + ":" + name) : null;
      if (raw == null) raw = root.localStorage.getItem(name);
      return raw == null ? fb : JSON.parse(raw);
    } catch (e) { return fb; }
  }
  function tSet(name, value) {
    try {
      var t = tenant();
      root.localStorage.setItem(t ? "t:" + t + ":" + name : name, JSON.stringify(value));
    } catch (e) { return false; }
    try { if (root.YC && root.YC.data && root.YC.data.kvSet) root.YC.data.kvSet(name, value); } catch (e) {}
    return true;
  }
  function ok(text, data) { return { ok: true, text: text, data: data || null }; }
  function no(text) { return { ok: false, text: text }; }
  function clean(v, max) { return String(v == null ? "" : v).trim().slice(0, max || 120); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function money(n) {
    var v = Math.round(num(n) * 100) / 100;
    try { return v.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); } catch (e) { return String(v); }
  }
  function arr(v) { return Array.isArray(v) ? v : []; }

  /* ---------- المخزن ---------- */
  A.register({
    id: "storehouse.state", section: "storehouse", sectionName: "المخزن",
    title: "إيه اللي مركون وإيه اللي رجع للشغل",
    desc: "بيقرا حالة المخزن: المشاريع اللي اتشالت من الشغل واللي رجعت.",
    example: "إيه المركون في المخزن؟",
    handler: function () {
      var st = tGet("core.storehouse.v1", {}) || {};
      var active = st.active || {};
      var ids = Object.keys(active).filter(function (id) { return active[id]; });
      var known = (root.STOREHOUSE && Array.isArray(root.STOREHOUSE.projects)) ? root.STOREHOUSE.projects : [];
      var nameOf = function (id) {
        var p = known.filter(function (x) { return x && x.id === id; })[0];
        return p ? (p.name || id) : id;
      };
      if (!ids.length) return ok("كل المشاريع مركونة — مفيش حاجة رجعت للشغل.", { active: [] });
      return ok("رجعت للشغل: " + ids.length + "\n" + ids.map(function (id) { return "• " + nameOf(id); }).join("\n"), { active: ids });
    }
  });

  A.register({
    id: "storehouse.activate", section: "storehouse", sectionName: "المخزن",
    title: "رجّع مشروع للشغل أو ركّنه",
    desc: "بيغيّر حالة مشروع في المخزن (مركون ↔ شغال) ويحفظ في نفس مفتاح الشاشة.",
    params: [{ name: "id", type: "string", required: true }, { name: "active", type: "boolean" }],
    example: "رجّع مشروع الصيدلية للشغل",
    impact: "بيغيّر حالة مشروع",
    handler: function (p) {
      var id = clean(p.id, 60);
      if (!id) return no("محتاج معرّف المشروع.");
      var st = tGet("core.storehouse.v1", {}) || {};
      st.active = st.active || {};
      var want = p.active === false ? false : true;
      if (want) st.active[id] = true; else delete st.active[id];
      if (!tSet("core.storehouse.v1", st)) return no("مقدرتش أحفظ حالة المخزن.");
      return ok("المشروع «" + id + "» بقى " + (want ? "شغال" : "مركون") + ".", { id: id, active: want });
    }
  });

  /* ---------- التصدير ---------- */
  A.register({
    id: "export.list", section: "export", sectionName: "التصدير",
    title: "اعرض بنود التصدير",
    desc: "بنود جدول التصدير زي ما هي في الشاشة (الصنف، الكمية، السعر، الإجمالي).",
    example: "إيه البنود اللي في التصدير؟",
    handler: function () {
      var rows = arr(tGet("core.export.items.v1", []));
      if (!rows.length) return ok("جدول التصدير فاضي.");
      var total = rows.reduce(function (s, r) { return s + num(r && (r.total != null ? r.total : num(r.price) * num(r.qty))); }, 0);
      return ok("بنود التصدير: " + rows.length + " · الإجمالي " + money(total) + "\n" + rows.slice(0, 20).map(function (r) {
        return "• " + clean(r && r.name || "—", 50) + " × " + money(r && r.qty);
      }).join("\n"), rows);
    }
  });

  A.register({
    id: "export.add", section: "export", sectionName: "التصدير",
    title: "ضيف بند للتصدير",
    desc: "بيضيف بند (اسم/كمية/سعر) ويحسب الإجمالي زي الشاشة.",
    params: [{ name: "name", type: "string", required: true }, { name: "qty", type: "number" }, { name: "price", type: "number" }, { name: "unit", type: "string" }],
    example: "ضيف بند عسل ١٠ × ٩٠ للتصدير",
    impact: "بيغيّر جدول التصدير",
    handler: function (p) {
      var name = clean(p.name, 80);
      if (!name) return no("محتاج اسم البند.");
      var rows = arr(tGet("core.export.items.v1", []));
      var qty = num(p.qty || 1), price = num(p.price || 0);
      var row = { name: name, qty: qty, unit: clean(p.unit, 12), price: price, total: Math.round(qty * price * 100) / 100 };
      rows.push(row);
      if (!tSet("core.export.items.v1", rows)) return no("مقدرتش أحفظ جدول التصدير.");
      return ok("اتضاف «" + name + "» بإجمالي " + money(row.total) + ".", row);
    }
  });

  /* ---------- الاستوديو ---------- */
  A.register({
    id: "studio.projects", section: "studio", sectionName: "الاستوديو",
    title: "اعرض مشاريع الاستوديو",
    desc: "مشاريع الاستوديو المحفوظة بالاسم وتاريخ آخر تحديث.",
    example: "إيه مشاريع الاستوديو؟",
    handler: function () {
      var list = arr(tGet("studio.projects.v1", []));
      if (!list.length) return ok("الاستوديو مفيهوش مشاريع.");
      return ok("مشاريع الاستوديو: " + list.length + "\n" + list.slice(0, 20).map(function (p) {
        return "• " + clean(p && p.name || p && p.id || "—", 60) + (p && p.updated ? " — " + String(p.updated).slice(0, 10) : "");
      }).join("\n"), list.map(function (p) { return { id: p.id, name: p.name, updated: p.updated }; }));
    }
  });

  /* ---------- المحرر ---------- */
  A.register({
    id: "editor.projects", section: "editor", sectionName: "المحرر",
    title: "اعرض مشاريع المحرر",
    desc: "مشاريع المحرر وعدد ملفات كل واحد.",
    example: "إيه المشاريع اللي في المحرر؟",
    handler: function () {
      var data = tGet("mry.editor.v1", null);
      if (!data || !arr(data.projects).length) return ok("المحرر مفيهوش مشاريع محفوظة.");
      return ok("مشاريع المحرر: " + data.projects.length + "\n" + data.projects.slice(0, 20).map(function (p) {
        return "• " + clean(p && p.name || p && p.id || "—", 60) + " — " + arr(p && p.files).length + " ملف";
      }).join("\n"), data.projects.map(function (p) { return { id: p.id, name: p.name, files: arr(p.files).length }; }));
    }
  });

  /* ---------- الأكاديمية ---------- */
  A.register({
    id: "academy.progress", section: "academy", sectionName: "الأكاديمية",
    title: "تقدّم الأكاديمية",
    desc: "عدد الدروس اللي خلصت والامتحانات اللي عدّت، واسم الطالب.",
    example: "وصلت فين في الأكاديمية؟",
    handler: function () {
      var st = tGet("academy.progress.v1", null);
      if (!st) return ok("مفيش تقدّم محفوظ في الأكاديمية.");
      var lessons = Object.keys(st.lessons || {}).filter(function (k) { return st.lessons[k]; });
      var exams = Object.keys(st.exam || {});
      var passed = exams.filter(function (k) { return st.exam[k] && st.exam[k].passed; });
      return ok("الأكاديمية: " + lessons.length + " درس خلص · " + exams.length + " امتحان (" + passed.length + " ناجح)" + (st.name ? "\nالطالب: " + st.name : ""), { lessons: lessons.length, exams: exams.length, passed: passed.length });
    }
  });

  /* ---------- القواعد ---------- */
  A.register({
    id: "rules.list", section: "rules", sectionName: "القواعد",
    title: "اعرض قواعد الإيجنت",
    desc: "القواعد اللي الإيجنت بيتعلمها ويطبّقها، مع سبب كل قاعدة.",
    params: [{ name: "limit", type: "number" }],
    example: "إيه القواعد اللي الإيجنت اتعلمها؟",
    handler: function (p) {
      var list = arr(tGet("agent.rules.v1", [])).filter(function (r) { return r && !r.disabled; });
      if (!list.length) return ok("مفيش قواعد محفوظة لسه.");
      var n = Math.min(Math.max(Number(p.limit) || 20, 1), 50);
      return ok("قواعد الإيجنت: " + list.length + "\n" + list.slice(-n).map(function (r) {
        return "• " + clean(r.text, 90) + (r.why ? " (" + clean(r.why, 40) + ")" : "");
      }).join("\n"), list.slice(-n));
    }
  });

  A.register({
    id: "rules.add", section: "rules", sectionName: "القواعد",
    title: "ضيف قاعدة للإيجنت",
    desc: "بيضيف قاعدة جديدة بنفس شكل شاشة القواعد.",
    params: [{ name: "text", type: "string", required: true }, { name: "why", type: "string" }],
    example: "اتعلم قاعدة: متبعتش رسالة من غير إذن",
    impact: "بيغيّر سلوك الإيجنت",
    handler: function (p) {
      var text = clean(p.text, 240);
      if (!text) return no("محتاج نص القاعدة.");
      var list = arr(tGet("agent.rules.v1", []));
      if (list.some(function (r) { return r && r.text === text; })) return ok("القاعدة دي موجودة بالفعل.");
      var id = 1;
      list.forEach(function (r) { if (r && Number(r.id) >= id) id = Number(r.id) + 1; });
      var rule = { id: id, text: text, pattern: "", why: clean(p.why, 120), source: "الإيجنت", at: new Date().toISOString(), disabled: false, hits: 0 };
      list.push(rule);
      if (!tSet("agent.rules.v1", list)) return no("مقدرتش أحفظ القاعدة.");
      return ok("اتضافت قاعدة #" + id + ": " + text, rule);
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
