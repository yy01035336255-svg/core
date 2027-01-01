/* ============================================================
   الأتمتة — التطبيق
   ------------------------------------------------------------
   الكانفاس + لوحة العُقد + الإعدادات + السجل + التشغيل.
   مكتبة العُقد نفسها في automation/nodes/ (catalog + fields + subtitle)،
   فالواجهة بتتبني من الكتالوج: أي عقدة جديدة تظهر لوحدها.
   كل نداء سيرفر بيعدّي من AutomationAPI (api.js). مفيش مفاتيح هنا.
   ============================================================ */
(function (root) {
  "use strict";

  var API = root.AutomationAPI;
  var KEY_WF = "automation.v2.workflow";
  var KEY_RUNS = "automation.v2.runs";
  var KEY_MIGRATED = "automation.v2.migrated";
  var KEY_SELECTED = "automation.v2.selected";
  var OLD = { repeat: "auto.repeat", steps: "auto.steps", rules: "auto.rules", log: "auto.log" };

  var $ = function (id) { return document.getElementById(id); };
  /* مفيش أخضر: أي لون أخضر جاي من كتالوج العُقد بيتحوّل لأسود */
  function safeColor(hex) {
    var m = String(hex || "").replace("#", "");
    if (m.length === 3) m = m[0] + m[0] + m[1] + m[1] + m[2] + m[2];
    if (!/^[0-9a-fA-F]{6}$/.test(m)) return "#111111";
    var r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
    /* أي لون أخضر أو تركواز أو زيتي بيتحوّل لأسود — مفيش أخضر خالص */
    if (g >= r && g >= b && g > 70) return "#111111";
    /* مفيش أصفر ولا كريمي ولا ذهبي ولا عنبري: أي درجة دافية بتتحوّل لأسود */
    if (r > 200 && g > 150 && b < 110) return "#111111";
    if (r >= 200 && g >= 90 && g <= 200 && b < 120) return "#111111";
    if (r >= 235 && g >= 215 && b < 210 && (g - b) >= 12) return "#111111";
    return "#" + m.toLowerCase();
  }

  /* أيقونات مرسومة بسيطة (مفيش إيموجي ولا ملصقات) */
  function iconSvg(seed) {
    var str = String(seed || "x"), h = 0;
    for (var i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0;
    var k = Math.abs(h) % 4;
    var shapes = [
      '<circle cx="9" cy="9" r="5.6"/>',
      '<rect x="3.6" y="3.6" width="10.8" height="10.8" rx="2.4"/>',
      '<path d="M9 3.2 15.2 14.6H2.8z"/>',
      '<path d="M9 2.8 15.2 9 9 15.2 2.8 9z"/>'
    ];
    return '<svg viewBox="0 0 18 18" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' + shapes[k] + '</svg>';
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function clock(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  /* ---------------- التخزين ---------------- */
  var store = (function () {
    var T = root.CoreTenant;
    if (T && typeof T.get === "function" && typeof T.set === "function") {
      return {
        get: function (k, d) { try { var v = T.get(k, null); return v == null ? d : v; } catch (e) { return d; } },
        set: function (k, v) { try { T.set(k, v); return true; } catch (e) { return false; } }
      };
    }
    return {
      get: function (k, d) { try { var raw = root.localStorage.getItem(k); return raw == null ? d : JSON.parse(raw); } catch (e) { return d; } },
      set: function (k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    };
  })();

  /* ---------------- الحالة ---------------- */
  var state = {
    wf: null, nodes: [], map: {}, selection: null,
    busy: false, dirty: false, runs: [], logFilter: "all"
  };
  var canvas = null;

  /* ---------------- أدوات ---------------- */
  function toast(text) {
    var box = $("au-toast");
    box.textContent = text;
    box.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { box.classList.remove("is-on"); }, 2800);
  }
  function setStatus(text, tone) {
    var el = $("au-status");
    el.textContent = text;
    el.className = "au-status" + (tone ? " au-status--" + tone : "");
  }
  function uid(prefix) { return (prefix || "n") + Date.now().toString(36).slice(-5) + Math.floor(Math.random() * 900 + 100); }
  function typeDef(id) {
    if (state.map[id]) return state.map[id];
    var mod = root.AutomationNodes;
    if (mod && typeof mod.getNode === "function") {
      try { var n = mod.getNode(id); if (n) { state.map[id] = n; return n; } } catch (e) {}
    }
    return { id: id, name: id, icon: "•", description: "", inputs: 1, outputs: [{ id: "main" }], fields: [] };
  }
  function nodeById(id) { return (state.wf.nodes || []).filter(function (n) { return n.id === id; })[0] || null; }

  function normResult(item) {
    if (!item) return { status: "error", output: "", error: "مفيش نتيجة للعقدة", ms: 0 };
    var s = String(item.status || "").toLowerCase();
    var status = (s === "ok" || s === "done" || s === "success" || s === "succeeded") ? "ok"
      : (s === "skipped" || s === "skip") ? "skipped" : "error";
    return {
      status: status,
      output: item.output != null ? item.output : (item.data != null ? item.data : (item.result != null ? item.result : "")),
      error: item.error || "",
      ms: item.ms || item.duration_ms || 0
    };
  }

  /* ---------------- الكتالوج ---------------- */
  function loadCatalog() {
    var mod = root.AutomationNodes;
    var list = (mod && Array.isArray(mod.NODES) && mod.NODES.length) ? mod.NODES : (API.typesFallback || []);
    state.nodes = list;
    state.map = {};
    list.forEach(function (n) { if (n && n.id) state.map[n.id] = n; });
  }

  function defaultsFor(id) {
    var def = typeDef(id);
    var cfg = {};
    (def.fields || []).forEach(function (f) {
      if (f.default !== undefined) cfg[f.key] = clone(f.default);
    });
    return cfg;
  }
  function clone(v) {
    if (v == null || typeof v !== "object") return v;
    return JSON.parse(JSON.stringify(v));
  }

  function makeNode(typeId, x, y, config) {
    var def = typeDef(typeId);
    return {
      id: uid("n"), type: typeId, title: def.name || typeId,
      x: Math.round(x), y: Math.round(y),
      config: Object.assign(defaultsFor(typeId), clone(config || {}))
    };
  }

  /* العقد الجاية من السيرفر ممكن تنقص x/y أو config — بنظبطها قبل الرسم */
  function normalizeNode(node, index) {
    if (!node || typeof node !== "object") return null;
    if (!node.id) node.id = uid("n");
    if (!node.type) node.type = "http";
    if (!node.config || typeof node.config !== "object") node.config = {};
    /* الافتراضي القديم كان رابط الـworker نفسه (Cloudflare بترفضه) — بنبدّله بعنوان عام */
    if (node.type === "http" && /^https?:\/\/core\.yy01035336255\.workers\.dev\/?$/.test(String(node.config.url || ""))) {
      node.config.url = "https://api.open-meteo.com/v1/forecast?latitude=30.04&longitude=31.24&current=temperature_2m";
    }
    if (!isFinite(Number(node.x)) || !isFinite(Number(node.y))) {
      node.x = 620 - (index % 4) * 300;
      node.y = 120 + Math.floor(index / 4) * 150;
      node._placed = true;
    } else {
      node.x = Math.round(Number(node.x));
      node.y = Math.round(Number(node.y));
    }
    return node;
  }

  function normalizeWorkflow(wf) {
    var out = wf && typeof wf === "object" ? wf : {};
    out.nodes = (Array.isArray(out.nodes) ? out.nodes : []).map(normalizeNode).filter(Boolean);
    out.edges = (Array.isArray(out.edges) ? out.edges : []).map(function (e, i) {
      if (!e || typeof e !== "object") return null;
      var port = e.fromPort || e.port || "main";
      return { id: e.id || uid("e"), from: e.from, fromPort: port, port: port, to: e.to };
    }).filter(function (e) { return e && e.from && e.to; });
    if (!out.id) out.id = null;
    return out;
  }

  function newWorkflow() {
    var wf = { id: null, name: "أتمتتي", nodes: [], edges: [], updated_at: new Date().toISOString() };
    /* مسار البداية: طلب HTTP بسيط، وبعده شرط — عشان اللي يفتح الصفحة
       أول مرة يفهم الفكرة من نظرة واحدة. مساحة فاضية حواليها عشان تبان
       كاملة على شاشة ٣٦٠ من غير تصغير مقرِف. */
    var http = makeNode("http", 300, 130, { method: "GET", url: "https://api.open-meteo.com/v1/forecast?latitude=30.04&longitude=31.24&current=temperature_2m" });
    var cond = makeNode("condition", 40, 130, { combinator: "and", conditions: [{ left: "input.status", op: "eq", right: "200" }] });
    wf.nodes = [http, cond];
    wf.edges = [
      { id: uid("e"), from: http.id, fromPort: "main", port: "main", to: cond.id }
    ];
    return wf;
  }

  function markDirty() {
    state.dirty = true;
    state.wf.updated_at = new Date().toISOString();
    store.set(KEY_WF, state.wf);
  }

  /* ---------------- الترحيل من النسخة القديمة ---------------- */
  function migrateOld() {
    if (store.get(KEY_MIGRATED, false)) return 0;
    var repeat = store.get(OLD.repeat, []) || [];
    var rules = store.get(OLD.rules, []) || [];
    var steps = store.get(OLD.steps, null);
    if (!Array.isArray(repeat)) repeat = [];
    if (!Array.isArray(rules)) rules = [];
    var count = 0;
    var y = 0;

    repeat.forEach(function (row) {
      if (!row || !row.title) return;
      var node = makeNode("trigger", 620, y, { mode: "manual" });
      node.title = String(row.title).slice(0, 40);
      node.migrated = true;
      state.wf.nodes.push(node);
      y += 120;
      count++;
    });
    rules.forEach(function (row) {
      if (!row || !row.when) return;
      var cond = makeNode("condition", 620, y, { combinator: "and", conditions: [{ left: "input.value", op: "contains", right: String(row.when).slice(0, 40) }] });
      cond.title = String(row.when).slice(0, 28);
      var note = makeNode("transform", 320, y, { mode: "pick", paths: "status" });
      note.title = String(row.then || "تنفيذ").slice(0, 28);
      cond.migrated = true; note.migrated = true;
      state.wf.nodes.push(cond, note);
      state.wf.edges.push({ id: uid("e"), from: cond.id, fromPort: "true", port: "true", to: note.id });
      y += 130;
      count += 2;
    });
    if (steps && Array.isArray(steps.items) && steps.items.length) {
      var t = makeNode("transform", 620, y, { mode: "json2text", indent: 2 });
      t.title = steps.title || "خطوات قديمة";
      t.migrated = true;
      state.wf.nodes.push(t);
      count++;
    }
    store.set(KEY_MIGRATED, true);
    if (count) {
      store.set(KEY_WF, state.wf);
      toast("اترحّلت " + count + " عقدة من بياناتك القديمة");
    }
    return count;
  }

  /* ---------------- الكانفاس ---------------- */
  function initCanvas() {
    canvas = new root.AutomationCanvas({
      canvas: $("au-canvas"),
      svg: $("au-edges"),
      edgeLayer: $("au-edges-g"),
      nodesEl: $("au-nodes"),
      handlers: {
        onSelect: function (sel) {
          state.selection = sel;
          store.set(KEY_SELECTED, sel);
          if (sel && sel.kind === "node") openNode(sel.id);
          else closeSheets();
        },
        onNodeMove: function () { markDirty(); },
        onConnect: function (link) { connect(link); },
        onDeleteEdge: function (id) { deleteEdge(id); },
        onZoom: function (pct) { $("au-zoom-val").textContent = pct + "%"; }
      }
    });
    canvas.setTypes(state.nodes);
  }

  function connect(link) {
    if (!nodeById(link.from) || !nodeById(link.to)) return;
    if (link.from === link.to) { toast("مش ينفع العقدة توصل بنفسها"); return; }
    if (isUpstream(link.to, link.from)) { toast("الوصلة دي بتعمل لفة (دايرة) — مش مسموحة"); return; }
    var same = state.wf.edges.filter(function (e) { return e.from === link.from && e.fromPort === link.fromPort; })[0];
    if (same && same.to === link.to) { toast("الوصلة موجودة خلاص"); return; }
    if (same) state.wf.edges = state.wf.edges.filter(function (e) { return e !== same; });
    state.wf.edges.push({ id: uid("e"), from: link.from, fromPort: link.fromPort, port: link.fromPort, to: link.to });
    canvas.setWorkflow(state.wf);
    markDirty();
    toast("اتوصلت");
  }

  function isUpstream(candidate, of) {
    var seen = {};
    var stack = [candidate];
    while (stack.length) {
      var id = stack.pop();
      if (id === of) return true;
      if (seen[id]) continue;
      seen[id] = true;
      state.wf.edges.forEach(function (e) { if (e.from === id) stack.push(e.to); });
    }
    return false;
  }

  function deleteEdge(id) {
    state.wf.edges = state.wf.edges.filter(function (e) { return e.id !== id; });
    canvas.select(null, null);
    canvas.setWorkflow(state.wf);
    markDirty();
    toast("اتحذفت الوصلة");
  }

  /* ---------------- لوحة العُقد ---------------- */
  function ensurePaletteStyles() {
    if (document.getElementById("au-pal-styles")) return;
    var st = document.createElement("style");
    st.id = "au-pal-styles";
    st.textContent = [
      ".au-pal-sections{display:grid;gap:14px}",
      ".au-sec__title{margin:0 0 7px;font-size:.78rem;font-weight:800;color:var(--my-muted);display:flex;align-items:center;gap:6px}",
      ".au-sec__count{font-size:.68rem;font-weight:700;color:var(--my-muted);opacity:.75}",
      ".au-sec .au-palette{display:grid;grid-template-columns:1fr 1fr;gap:8px}",
      ".au-pal__jump{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px;position:sticky;top:0;z-index:3;background:var(--my-surface,#fff);padding:6px 0 8px;border-bottom:1px solid var(--my-line,rgba(0,0,0,.08))}",
      ".au-jump{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--my-line,rgba(0,0,0,.14));background:transparent;border-radius:999px;padding:4px 9px;font:inherit;font-size:.72rem;font-weight:700;color:var(--my-text,#111);cursor:pointer;white-space:nowrap}",
      ".au-jump:hover,.au-jump:focus-visible{border-color:var(--my-primary,#111111);color:var(--my-primary,#111111)}",
      ".au-jump__n{font-size:.66rem;opacity:.6;font-weight:700}",
      "@media(min-width:900px){.au-sec .au-palette{grid-template-columns:1fr}}",
      ".au-pal__tools{display:flex;gap:8px;margin:0 0 10px;position:sticky;top:0;background:var(--au-bg,#fff);padding:8px 0;z-index:3}",
      ".au-search{flex:1;min-width:0;padding:10px 12px;border-radius:12px;border:1px solid var(--au-line,#e5e0d3);font:inherit;background:#fff}",
      ".au-filter{padding:10px 12px;border-radius:12px;border:1px solid var(--au-line,#e5e0d3);font:inherit;background:#fff;max-width:45%}"
    ].join("");
    (document.head || document.documentElement).appendChild(st);
  }

  function palButton(def) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "au-pal";
    btn.innerHTML = '<span class="au-pal__name"><span class="au-pal__icon" style="color:' + esc(safeColor(def.color)) + '">' +
      iconSvg(def.id) + "</span>" + esc(def.name || def.id) + "</span>" +
      '<span class="au-pal__desc">' + esc(def.description || "") + "</span>";
    btn.addEventListener("click", function () { addNode(def.id); });
    return btn;
  }

  /* الأقسام جاهزة من nodes/index.js (sections) أو من الكتالوج — بنبنيها من group/groupLabel */
  function renderPalette() {
    var box = $("au-palette");
    if (!box) return;
    ensurePaletteStyles();
    box.classList.remove("au-palette");
    box.classList.add("au-pal-sections");
    box.innerHTML = "";

    var mod = root.AutomationNodes;
    var sections = null;
    if (mod && typeof mod.sections === "function") {
      try { sections = mod.sections(); } catch (e) { sections = null; }
    }
    var order = [];
    var groups = {};
    if (sections && sections.length) {
      sections.forEach(function (sec) {
        if (!sec || !sec.nodes || !sec.nodes.length) return;
        groups[sec.label] = { label: sec.label, icon: sec.icon || "", nodes: sec.nodes };
        order.push(sec.label);
      });
    } else {
      state.nodes.forEach(function (def) {
        var label = def.groupLabel || def.group || "أساسي";
        if (!groups[label]) {
          groups[label] = { label: label, icon: def.groupIcon || "", nodes: [] };
          order.push(label);
        }
        groups[label].nodes.push(def);
      });
    }

    /* البحث والفلتر: بالاسم أو الوصف أو المعرّف، وقسم واحد بس لو اتحدد */
    var searchEl = $("au-search");
    var filterEl = $("au-sec-filter");
    var q = searchEl ? String(searchEl.value || "").trim().toLowerCase() : "";
    var only = filterEl ? String(filterEl.value || "") : "";
    if (filterEl && filterEl.options.length !== order.length + 1) {
      var keep = filterEl.value;
      filterEl.innerHTML = '<option value="">كل الأقسام</option>' + order.map(function (label) {
        return '<option value="' + esc(label) + '">' + esc(label) + " (" + groups[label].nodes.length + ")</option>";
      }).join("");
      filterEl.value = keep || "";
      only = filterEl.value;
    }
    if (q || only) {
      Object.keys(groups).forEach(function (label) {
        if (only && label !== only) { delete groups[label]; return; }
        groups[label].nodes = groups[label].nodes.filter(function (def) {
          if (!q) return true;
          var hay = (String(def.name || "") + " " + String(def.description || "") + " " + String(def.id || "")).toLowerCase();
          return hay.indexOf(q) > -1;
        });
      });
      order = order.filter(function (label) { return groups[label] && groups[label].nodes.length; });
    }

    var total = 0;
    order.forEach(function (label) { total += groups[label].nodes.length; });
    var titleEl = document.querySelector("#au-palette-sheet .au-sheet__title");
    if (titleEl) titleEl.textContent = "إضافة عقدة · " + total;

    /* شريط تنقّل بين الأقسام — بيظهر بس لما يكون فيه أكتر من قسم،
       عشان العدد ميتكررش مرتين (chip + عنوان القسم) وقت الفلترة */
    if (order.length > 1) {
    var nav = document.createElement("nav");
    nav.className = "au-pal__jump";
    nav.setAttribute("aria-label", "أقسام العُقد");
    order.forEach(function (label, idx) {
      var sec = groups[label];
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "au-jump";
      chip.innerHTML = iconSvg(sec.label) +
        esc(sec.label) + '<span class="au-jump__n">' + sec.nodes.length + "</span>";
      chip.addEventListener("click", function () {
        var target = box.querySelector('[data-sec="' + idx + '"]');
        if (!target) return;
        var scroller = box.closest(".au-sheet__body") || box;
        var delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        var top = Math.max(0, scroller.scrollTop + delta - (nav.offsetHeight || 0) - 12);
        try { scroller.scrollTo({ top: top, behavior: "smooth" }); }
        catch (e) { scroller.scrollTop = top; }
      });
      nav.appendChild(chip);
    });
    box.appendChild(nav);
    }

    if (!order.length) {
      var empty = document.createElement("p");
      empty.className = "au-hint";
      empty.textContent = q ? ("مفيش أداة فيها «" + q + "»") : "مفيش أدوات في القسم ده";
      box.appendChild(empty);
      return;
    }

    order.forEach(function (label, idx) {
      var sec = groups[label];
      var wrap = document.createElement("section");
      wrap.className = "au-sec";
      wrap.dataset.sec = String(idx);
      var head = document.createElement("h3");
      head.className = "au-sec__title";
      head.innerHTML = iconSvg(sec.label) + "<span>" + esc(sec.label) + "</span>" +
        '<span class="au-sec__count">' + sec.nodes.length + "</span>";
      var grid = document.createElement("div");
      grid.className = "au-palette";
      sec.nodes.forEach(function (def) { grid.appendChild(palButton(def)); });
      wrap.appendChild(head);
      wrap.appendChild(grid);
      box.appendChild(wrap);
    });
  }

  /* البحث: إعادة رسم بعد توقف الكتابة، والفلتر فورًا */
  var palSearchTimer = null;
  document.addEventListener("input", function (event) {
    if (!event.target || event.target.id !== "au-search") return;
    clearTimeout(palSearchTimer);
    palSearchTimer = setTimeout(function () { try { renderPalette(); } catch (e) {} }, 180);
  });
  document.addEventListener("change", function (event) {
    if (!event.target || event.target.id !== "au-sec-filter") return;
    try { renderPalette(); } catch (e) {}
  });

  function addNode(typeId) {
    var center = canvas.viewCenter();
    var node = makeNode(typeId, center.x - 90 + Math.round(Math.random() * 40), center.y - 40 + Math.round(Math.random() * 40));
    state.wf.nodes.push(node);
    canvas.setWorkflow(state.wf);
    closeSheets();
    canvas.select("node", node.id);
    markDirty();
    toast("اتضافت عقدة: " + (typeDef(typeId).name || typeId));
  }

  /* ---------------- إعدادات العقدة ---------------- */
  function openNode(id) {
    var node = nodeById(id);
    if (!node) return;
    var def = typeDef(node.type);
    $("au-node-title").textContent = node.title || def.name || node.type;

    var box = $("au-node-fields");
    box.innerHTML = "";

    var nameField = document.createElement("label");
    nameField.className = "au-field";
    nameField.innerHTML = '<span class="au-field__label">اسم العقدة</span>';
    var nameInput = document.createElement("input");
    nameInput.className = "au-input";
    nameInput.value = node.title || "";
    nameInput.addEventListener("input", function () {
      node.title = nameInput.value;
      $("au-node-title").textContent = node.title || def.name;
      canvas.refreshNode(node);
      markDirty();
    });
    nameField.appendChild(nameInput);
    box.appendChild(nameField);

    (def.fields || []).forEach(function (field) {
      if (!fieldVisible(field, node.config)) return;
      box.appendChild(fieldControl(node, field));
    });

    var note = $("au-node-note");
    note.textContent = def.requiresKey
      ? (def.description || "") + " — العقدة دي محتاجة مفتاح محفوظ في إعدادات اللوحة، مش هنا."
      : (def.description || "");

    $("au-node-sheet").classList.add("is-open");
  }

  function fieldVisible(field, params) {
    var showIf = field.showIf;
    if (!showIf) return true;
    var v = (params || {})[showIf.field];
    if (showIf.equals !== undefined) return v === showIf.equals;
    if (showIf.in) return showIf.in.indexOf(v) !== -1;
    if (showIf.notEquals !== undefined) return v !== showIf.notEquals;
    return true;
  }

  function fieldWrap(field) {
    var wrap = document.createElement("div");
    wrap.className = "au-field";
    var label = document.createElement("span");
    label.className = "au-field__label";
    label.textContent = field.label + (field.required ? " *" : "");
    wrap.appendChild(label);
    return wrap;
  }

  function fieldControl(node, field) {
    var value = node.config[field.key] !== undefined ? node.config[field.key] : clone(field.default);
    var wrap = fieldWrap(field);
    var input;

    if (field.type === "select") {
      input = document.createElement("select");
      input.className = "au-select";
      (field.options || []).forEach(function (o) {
        var opt = document.createElement("option");
        opt.value = o.value;
        opt.textContent = o.label;
        if (String(o.value) === String(value)) opt.selected = true;
        input.appendChild(opt);
      });
      input.addEventListener("change", function () { setField(node, field, input.value, true); });
    } else if (field.type === "boolean") {
      var row = document.createElement("label");
      row.className = "au-switch";
      input = document.createElement("input");
      input.type = "checkbox";
      input.checked = value === true;
      input.addEventListener("change", function () { setField(node, field, input.checked, false); });
      var txt = document.createElement("span");
      txt.textContent = input.checked ? "مفعّل" : "مقفول";
      input.addEventListener("change", function () { txt.textContent = input.checked ? "مفعّل" : "مقفول"; });
      row.appendChild(input);
      row.appendChild(txt);
      wrap.appendChild(row);
      if (field.help) wrap.appendChild(helpText(field.help));
      return wrap;
    } else if (field.type === "code") {
      input = document.createElement("textarea");
      input.className = "au-textarea au-code";
      input.dir = "ltr";
      input.rows = 5;
      input.value = value == null ? "" : value;
      if (field.placeholder) input.placeholder = field.placeholder;
      input.addEventListener("change", function () { setField(node, field, input.value, false); });
      input.addEventListener("blur", function () { setField(node, field, input.value, false); });
    } else if (field.type === "keyvalue") {
      wrap.appendChild(keyValueEditor(node, field, Array.isArray(value) ? value : []));
      if (field.help) wrap.appendChild(helpText(field.help));
      return wrap;
    } else if (field.type === "conditionlist") {
      wrap.appendChild(conditionEditor(node, field, Array.isArray(value) ? value : []));
      if (field.help) wrap.appendChild(helpText(field.help));
      return wrap;
    } else {
      input = document.createElement("input");
      input.className = "au-input";
      input.type = field.type === "number" ? "number" : (field.type === "password" ? "password" : "text");
      if (field.type === "password") input.autocomplete = "off";
      input.value = value == null ? "" : value;
      if (field.placeholder) input.placeholder = field.placeholder;
      if (/url|json|code/i.test(field.key)) input.dir = "ltr";
      input.addEventListener("change", function () { setField(node, field, field.type === "number" ? Number(input.value) : input.value, false); });
      input.addEventListener("blur", function () { setField(node, field, field.type === "number" ? Number(input.value) : input.value, false); });
    }

    wrap.appendChild(input);
    if (field.help) wrap.appendChild(helpText(field.help));
    return wrap;
  }

  function helpText(text) {
    var el = document.createElement("p");
    el.className = "au-hint";
    el.textContent = text;
    return el;
  }

  function setField(node, field, value, refreshFields) {
    node.config[field.key] = value;
    canvas.refreshNode(node);
    markDirty();
    if (refreshFields) openNode(node.id);
  }

  function keyValueEditor(node, field, rows) {
    var box = document.createElement("div");
    box.className = "au-rows";
    function paint() {
      box.innerHTML = "";
      rows.forEach(function (row, index) {
        var line = document.createElement("div");
        line.className = "au-row-line";
        var k = document.createElement("input");
        k.className = "au-input";
        k.placeholder = "الاسم";
        k.value = row.key || "";
        var v = document.createElement("input");
        v.className = "au-input";
        v.placeholder = "القيمة";
        v.value = row.value || "";
        var del = document.createElement("button");
        del.type = "button";
        del.className = "au-x";
        del.textContent = "✕";
        del.setAttribute("aria-label", "احذف الصف");
        k.addEventListener("change", function () { row.key = k.value; commit(); });
        v.addEventListener("change", function () { row.value = v.value; commit(); });
        del.addEventListener("click", function () { rows.splice(index, 1); commit(); paint(); });
        line.appendChild(k); line.appendChild(v); line.appendChild(del);
        box.appendChild(line);
      });
      var add = document.createElement("button");
      add.type = "button";
      add.className = "au-btn au-btn--sm";
      add.textContent = "+ صف";
      add.addEventListener("click", function () { rows.push({ key: "", value: "" }); commit(); paint(); });
      box.appendChild(add);
    }
    function commit() {
      node.config[field.key] = rows.map(function (r) { return { key: r.key || "", value: r.value || "" }; });
      markDirty();
      canvas.refreshNode(node);
    }
    paint();
    return box;
  }

  function conditionEditor(node, field, rows) {
    var def = typeDef(node.type);
    var operators = def.operators || [
      { value: "eq", label: "يساوي (=)" }, { value: "neq", label: "لا يساوي (≠)" },
      { value: "gt", label: "أكبر من (>)" }, { value: "lt", label: "أصغر من (<)" },
      { value: "contains", label: "يحتوي" }, { value: "empty", label: "فاضي" }, { value: "not_empty", label: "مش فاضي" }
    ];
    var box = document.createElement("div");
    box.className = "au-rows";
    if (!rows.length) rows.push({ left: "input.value", op: "eq", right: "" });
    function paint() {
      box.innerHTML = "";
      rows.forEach(function (row, index) {
        var line = document.createElement("div");
        line.className = "au-row-line au-row-line--cond";
        var left = document.createElement("input");
        left.className = "au-input";
        left.placeholder = "input.status";
        left.dir = "ltr";
        left.value = row.left || "";
        var op = document.createElement("select");
        op.className = "au-select";
        operators.forEach(function (o) {
          var opt = document.createElement("option");
          opt.value = o.value; opt.textContent = o.label;
          if (o.value === (row.op || "eq")) opt.selected = true;
          op.appendChild(opt);
        });
        var right = document.createElement("input");
        right.className = "au-input";
        right.placeholder = "القيمة";
        right.value = row.right == null ? "" : row.right;
        var del = document.createElement("button");
        del.type = "button";
        del.className = "au-x";
        del.textContent = "✕";
        del.setAttribute("aria-label", "احذف الشرط");
        left.addEventListener("change", function () { row.left = left.value; commit(); });
        op.addEventListener("change", function () { row.op = op.value; commit(); });
        right.addEventListener("change", function () { row.right = right.value; commit(); });
        del.addEventListener("click", function () { rows.splice(index, 1); commit(); paint(); });
        line.appendChild(left); line.appendChild(op); line.appendChild(right); line.appendChild(del);
        box.appendChild(line);
      });
      var add = document.createElement("button");
      add.type = "button";
      add.className = "au-btn au-btn--sm";
      add.textContent = "+ شرط";
      add.addEventListener("click", function () { rows.push({ left: "input.value", op: "eq", right: "" }); commit(); paint(); });
      box.appendChild(add);
    }
    function commit() {
      node.config[field.key] = rows.map(function (r) { return { left: r.left || "", op: r.op || "eq", right: r.right == null ? "" : r.right }; });
      markDirty();
      canvas.refreshNode(node);
    }
    paint();
    return box;
  }

  function deleteNode() {
    if (!state.selection || state.selection.kind !== "node") return;
    var id = state.selection.id;
    state.wf.nodes = state.wf.nodes.filter(function (n) { return n.id !== id; });
    state.wf.edges = state.wf.edges.filter(function (e) { return e.from !== id && e.to !== id; });
    canvas.select(null, null);
    canvas.setWorkflow(state.wf);
    closeSheets();
    markDirty();
    toast("العقدة اتحذفت");
  }

  /* ---------------- اللوحات ---------------- */
  function closeSheets() {
    ["au-palette-sheet", "au-node-sheet", "au-log-sheet"].forEach(function (id) {
      var el = $(id);
      if (el) el.classList.remove("is-open");
    });
  }
  function openSheet(id) { closeSheets(); var el = $(id); if (el) el.classList.add("is-open"); }

  /* ---------------- السجل ---------------- */
  function saveRuns() { store.set(KEY_RUNS, state.runs.slice(0, 20)); }
  function runChip(run) {
    var okRun = run.status === "done" || run.status === "ok" || run.status === "success";
    var tone = okRun ? "au-chip--ok" : (run.status === "running" ? "au-chip--warn" : "au-chip--bad");
    return '<span class="au-chip ' + tone + '">' + (okRun ? "تمام" : (run.status === "running" ? "بيشتغل" : "فشل")) + "</span>";
  }

  /* ملخص عربي قصير لكل عقدة — مفيش JSON خام في الواجهة. */
  function nodeSummary(node, item) {
    if (!item) return "";
    if (item.error) return String(item.error);
    var out = item.output;
    var type = node && node.type;
    var cfg = (node && node.config) || {};
    if (type === "trigger") {
      if (cfg.mode === "schedule") return "جدولة · " + describeSchedule(cfg).replace(/^كل /, "كل ");
      if (cfg.mode === "webhook") return "ويب هوك";
      return "تشغيل يدوي";
    }
    if (!out || typeof out !== "object") return out == null ? "" : String(out).slice(0, 120);
    if (type === "http") return "الحالة " + (out.status == null ? "—" : out.status) + (out.ok ? " · نجح" : " · فشل");
    if (type === "condition") return out.result ? "الشرط صح" : "الشرط غلط";
    if (type === "filter") return "اتفلتر: " + (out.count == null ? 0 : out.count) + " من " + ((out.count || 0) + (out.dropped || 0));
    if (type === "aggregate") return "الناتج: " + (out.result && typeof out.result === "object" ? Object.keys(out.result).length + " مجموعة" : out.result);
    if (type === "set") { var ks = Object.keys(out); return ks.length ? "اتظبط: " + ks.slice(0, 3).join(" · ") : ""; }
    var keys = Object.keys(out);
    return keys.length ? keys.slice(0, 3).join(" · ") : "";
  }

  function renderLog() {
    var body = $("au-log-body");
    var all = state.runs || [];
    var filter = state.logFilter || "all";
    /* التشغيلات اللي ملهاش أي عقدة مش بتوسّخ السجل — بتتعدّ في سطر باهت تحت. */
    var emptyCount = all.filter(function (run) { return !Object.keys(run.nodes || {}).length; }).length;
    var runs = all.filter(function (run) {
      if (!Object.keys(run.nodes || {}).length) return false;
      if (filter === "all") return true;
      var okRun = run.status === "done" || run.status === "ok" || run.status === "success";
      return filter === "ok" ? okRun : !okRun;
    });
    var html = '<div class="au-log-filter">' +
      ["all", "ok", "fail"].map(function (key) {
        var label = key === "all" ? "الكل" : (key === "ok" ? "نجح" : "فشل");
        return '<button class="au-btn au-btn--sm' + (filter === key ? " au-btn--primary" : "") + '" type="button" data-logfilter="' + key + '">' + label + "</button>";
      }).join("") + "</div>";
    if (!runs.length) {
      html += '<p class="au-empty">' + (all.length ? "مفيش تشغيلات بالحالة دي." : "مفيش تشغيلات لسه.<br>دوس «تشغيل» فوق، ونتايج كل عقدة هتظهر هنا وفي الكانفاس.") + "</p>";
    } else {
      runs.forEach(function (run) {
        var nodes = run.nodes || {};
        var ids = Object.keys(nodes);
        var okCount = ids.filter(function (id) { return normResult(nodes[id]).status === "ok"; }).length;
        html += '<article class="au-run">' +
          '<div class="au-run__head"><span>' + runChip(run) + " " + (run.local ? '<span class="au-chip au-chip--warn">على جهازك</span>' : '<span class="au-chip">على السيرفر</span>') + " " + esc(run.workflow_name || state.wf.name || "أتمتة") + "</span>" +
          '<span class="au-run__time">' + esc(clock(run.started_at || run.at)) + "</span></div>" +
          '<div style="font-size:.74rem;color:var(--my-muted);margin-top:4px">' + okCount + " من " + ids.length + " عقدة نجحت" +
          (runDuration(run) ? " · " + runDuration(run) + " مللي" : "") + "</div>" +
          '<ul class="au-run__nodes">' + ids.map(function (id) {
            var item = normResult(nodes[id]);
            var node = nodeById(id);
            var tone = item.status === "ok" ? "is-ok" : (item.status === "skipped" ? "is-skip" : "is-bad");
            var label = (node && node.title) || (nodes[id] && nodes[id].label) || id;
            var detail = nodeSummary(node, item);
            return '<li class="' + tone + '"><span class="au-dot"></span><span><b>' + esc(label) + "</b>" +
              (item.ms ? " · " + item.ms + " مللي" : "") +
              (detail ? "<small>" + esc(String(detail).slice(0, 160)) + "</small>" : "") + "</span></li>";
          }).join("") + "</ul></article>";
      });
    }

    if (emptyCount) {
      html += '<p class="au-hint">' + emptyCount + " تشغيل من غير عُقد — متجاهل.</p>";
    }

    var oldLog = store.get(OLD.log, []) || [];
    if (Array.isArray(oldLog) && oldLog.length) {
      html += '<h3 class="au-sheet__title" style="font-size:.84rem;margin:14px 0 6px">سجل النسخة القديمة (محلي)</h3>' +
        '<ul class="au-run__nodes">' + oldLog.slice(0, 12).map(function (row) {
          return '<li class="is-skip"><span class="au-dot"></span><span><b>' + esc(row.title || "") + "</b><small>" +
            esc(String(row.at || "").replace("T", " ").slice(0, 16)) + (row.detail ? " · " + esc(String(row.detail).slice(0, 80)) : "") + "</small></span></li>";
        }).join("") + "</ul>";
    }
    body.innerHTML = html;
  }

  async function loadRuns() {
    if (!API.signedIn()) { renderLog(); return; }
    try {
      /* بنقرا المحلي من التخزين الأول، مش من الذاكرة — عشان تاريخ جهازك
         يفضل موجود حتى لو الذاكرة اتمسحت في أي مسار تاني. */
      var stored = store.get(KEY_RUNS, []) || [];
      var body = await API.runs(state.wf.id, 20);
      if (body && Array.isArray(body.runs)) {
        state.runs = mergeList(stored, body.runs);
        saveRuns();
      } else {
        state.runs = mergeList(stored, []);
        renderLog();
      }
    } catch (e) { /* السجل المحلي يكفي */ }
    renderLog();
  }

  /* دمج تشغيلات السيرفر مع تشغيلات الجهاز — من غير ما نمسح تاريخ حد فيهم. */
  function mergeList(localRuns, serverRuns) {
    var byId = {};
    (localRuns || []).forEach(function (r) { if (r && r.id) byId[r.id] = r; });
    (serverRuns || []).forEach(function (r) { if (r && r.id) byId[r.id] = r; });
    return Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) {
      return new Date(b.started_at || b.at || 0) - new Date(a.started_at || a.at || 0);
    }).slice(0, 20);
  }
  function mergeRuns(serverRuns) { state.runs = mergeList(state.runs, serverRuns); }

  /* مدة التشغيل: من بدايته لنهايته، ولو مش متسجلة بنجمع مدد العُقد. */
  function runDuration(run) {
    var a = run && (run.started_at || run.at), b = run && run.finished_at;
    if (a && b) { var d = new Date(b) - new Date(a); if (isFinite(d) && d >= 0) return d; }
    var nodes = (run && run.nodes) || {};
    return Object.keys(nodes).reduce(function (sum, id) { return sum + (normResult(nodes[id]).ms || 0); }, 0);
  }

  /* ---------------- التشغيل ---------------- */
  function applyRun(run) {
    var nodes = (run && run.nodes) || {};
    Object.keys(nodes).forEach(function (id) {
      var node = nodeById(id);
      if (!node) return;
      var clean = normResult(nodes[id]);
      node.last = clean;
      canvas.setNodeResult(id, clean);
    });
    canvas.clearRunning();
  }

  function validateAll() {
    var mod = root.AutomationNodes;
    if (!mod || typeof mod.validate !== "function") return [];
    var problems = [];
    state.wf.nodes.forEach(function (node) {
      try {
        var errors = mod.validate(node.type, node.config || {}) || [];
        errors.forEach(function (msg) { problems.push({ node: node, msg: msg }); });
      } catch (e) { /* عقدة غريبة ما توقفش التشغيل كله */ }
    });
    return problems;
  }

  /* ---------------- الجدولة ----------------
     الجدولة بتتحفظ على السيرفر، فمحتاجة تسجيل دخول. بنقول الحالة صريحة:
     «محفوظة على السيرفر» بعد ما الـAPI يرد بنجاح بس، ومش بنقول «تم» قبل كده. */
  function openSchedule() {
    if (!state.wf) return;
    var trigger = state.wf.nodes.filter(function (n) { return n.type === "trigger"; })[0];
    var cfg = (trigger && trigger.config) || {};
    var every = cfg.preset === "weekly" ? "weekly" : (cfg.preset === "hourly" ? "hourly" : "daily");
    $("au-sched-every").value = every;
    if (cfg.time) $("au-sched-time").value = cfg.time;
    if (cfg.weekday != null) $("au-sched-weekday").value = String(cfg.weekday);
    syncScheduleRows();
    var stateEl = $("au-sched-state");
    if (trigger && cfg.mode === "schedule") {
      stateEl.textContent = "الجدولة المحفوظة في المسار: " + describeSchedule(cfg) + ". أي تعديل بيتحفظ على السيرفر لما تدوس الحفظ.";
    } else {
      stateEl.textContent = "مفيش جدولة على المسار ده. اختار التكرار ودوس حفظ.";
    }
    openSheet("au-sched-sheet");
  }

  function describeSchedule(cfg) {
    if (!cfg || cfg.mode !== "schedule") return "مفيش";
    if (cfg.preset === "hourly") return "كل ساعة";
    if (cfg.preset === "weekly") return "كل أسبوع · يوم " + weekdayLabel(cfg.weekday) + " · " + (cfg.time || "09:00");
    return "كل يوم · " + (cfg.time || "09:00");
  }

  function weekdayLabel(v) {
    var names = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    var i = Number(v);
    return names[isFinite(i) && names[i] ? i : 0];
  }

  function syncScheduleRows() {
    var every = $("au-sched-every").value;
    $("au-sched-time-row").hidden = every === "hourly";
    $("au-sched-weekday-row").hidden = every !== "weekly";
  }

  async function saveSchedule() {
    if (!state.wf) return;
    var stateEl = $("au-sched-state");
    var every = $("au-sched-every").value;
    var time = $("au-sched-time").value || "09:00";
    var weekday = $("au-sched-weekday").value;
    var trigger = state.wf.nodes.filter(function (n) { return n.type === "trigger"; })[0];
    if (!trigger) {
      trigger = makeNode("trigger", 620, 140, { mode: "schedule" });
      state.wf.nodes.push(trigger);
    }
    var cfg = trigger.config || {};
    cfg.mode = "schedule";
    cfg.preset = every;
    cfg.time = time;
    cfg.weekday = weekday;
    cfg.timezone = cfg.timezone || "Africa/Cairo";
    trigger.config = cfg;
    markDirty();
    canvas.setWorkflow(state.wf);
    canvas.fit();

    if (!API.signedIn()) {
      stateEl.textContent = "مش قادر أحفظ — محتاج تسجيل دخول. الجدولة اتسجلت في المسار على جهازك بس، ومش على السيرفر.";
      showLoginNote();
      return;
    }
    stateEl.textContent = "بيتحفظ على السيرفر…";
    try {
      if (!state.wf.id) await saveWorkflow(true);
      if (!state.wf.id) throw new Error("المسار ماتحفظش على السيرفر");
      await API.schedule(state.wf.id, {
        enabled: true,
        every: every,
        at_time: time,
        weekday: weekday,
        timezone: cfg.timezone
      });
      stateEl.textContent = "محفوظة على السيرفر: " + describeSchedule(cfg) + ".";
    } catch (error) {
      stateEl.textContent = "مش قادر أحفظ: " + ((error && (error.message || error.code)) || "خطأ مش معروف");
    }
  }

  /* ---------------- التشغيل المحلي (في المتصفح) ----------------
     من غير تسجيل دخول، بنشغّل نفس كود المحرك (AutomationNodes) هنا في المتصفح.
     نفس الشكل اللي بيرجع من السيرفر: {status, output, error, ms} لكل عقدة،
     فالسجل والكانفاس بيترسموا بنفس الكود. أي تشغيل محلي بيتعلّم بشارة «على جهازك». */
  function graphOrder() {
    var nodes = state.wf.nodes.slice();
    var edges = state.wf.edges || [];
    var hasIn = {};
    edges.forEach(function (e) { hasIn[e.to] = true; });
    var roots = nodes.filter(function (n) { return !hasIn[n.id]; });
    var order = [], seen = {};
    var queue = (roots.length ? roots : nodes.slice(0, 1)).slice();
    while (queue.length) {
      var n = queue.shift();
      if (!n || seen[n.id]) continue;
      seen[n.id] = true;
      order.push(n);
      edges.filter(function (e) { return e.from === n.id; }).forEach(function (e) {
        var next = nodeById(e.to);
        if (next && !seen[next.id]) queue.push(next);
      });
    }
    nodes.forEach(function (n) { if (!seen[n.id]) order.push(n); });
    return order;
  }

  /* رسالة خطأ مفهومة بالعربي، مع النص التقني الأصلي في الآخر
     عشان اللي بيفهم يقدر يشوف السبب الحقيقي. */
  function friendlyError(msg) {
    var s = String(msg == null ? "" : msg).trim();
    if (!s) return "العقدة رجّعت فشل من غير رسالة";
    if (/failed to fetch|networkerror|load failed|network request failed|cors/i.test(s)) {
      return "مش قادر يوصل للرابط — الدومين غلط أو الطلب مرفوض من السيرفر (" + s + ")";
    }
    if (/abort/i.test(s)) return "الطلب أخد وقت أطول من المسموح واتلغى (" + s + ")";
    if (/timeout/i.test(s)) return "الطلب اتأخر أكتر من المهلة (" + s + ")";
    return s;
  }

  async function runLocal() {
    var mod = root.AutomationNodes;
    var order = graphOrder();
    var results = {};
    var input = null;
    var run = {
      id: "local-" + Date.now(),
      local: true,
      status: "done",
      started_at: new Date().toISOString(),
      workflow_name: state.wf.name || "أتمتة",
      nodes: results
    };
    var stopped = null;
    for (var i = 0; i < order.length; i++) {
      var node = order[i];
      var started = Date.now();
      canvas.markRunning(node.id);
      var def = (mod && typeof mod.getNode === "function") ? mod.getNode(node.type) : null;
      if (!def || typeof def.execute !== "function") {
        results[node.id] = { status: "error", error: "النوع ده مش بيتشغّل في المتصفح (" + node.type + "). سجّل دخولك عشان يشتغل على السيرفر.", ms: 0 };
        stopped = results[node.id].error;
        break;
      }
      try {
        var res = await def.execute({ params: node.config || {}, input: input, vars: {} });
        var ms = Date.now() - started;
        if (res && res.ok) {
          results[node.id] = { status: "ok", output: res.data, ms: ms };
          /* بنمرّر بيانات العقدة اللي قبلها معاها، عشان اللي بعد «شرط» يقدر
             يقرا الرد الأصلي (input.json / input.text) مش بس نتيجة الشرط. */
          input = (res.data && typeof res.data === "object" && !Array.isArray(res.data) && input && typeof input === "object" && !Array.isArray(input))
            ? Object.assign({}, input, res.data)
            : res.data;
        } else {
          results[node.id] = { status: "error", error: friendlyError(res && (res.error || res.message)), ms: ms };
          stopped = results[node.id].error;
          break;
        }
      } catch (error) {
        var msg = friendlyError(error && (error.message || error.toString()));
        results[node.id] = { status: "error", error: msg, ms: Date.now() - started };
        stopped = msg;
        break;
      }
    }
    canvas.clearRunning();
    run.status = stopped ? "error" : "done";
    run.finished_at = new Date().toISOString();
    applyRun(run);
    state.runs.unshift(run);
    state.runs = state.runs.slice(0, 20);
    saveRuns();
    renderLog();
    openSheet("au-log-sheet");
    var ids = Object.keys(results);
    var okCount = ids.filter(function (id) { return results[id].status === "ok"; }).length;
    if (stopped) {
      setStatus("فشل", "bad");
      toast("وقف: " + String(stopped).slice(0, 90));
    } else {
      setStatus("تمام", "ok");
      toast("خلص على جهازك — " + okCount + " عقدة نجحت");
    }
  }

  /* ---------------- القوالب الجاهزة ----------------
     كل قالب مخطط كامل (٢–٤ عُقد) بيشتغل في المتصفح من غير تسجيل دخول،
     وكل الروابط اللي فيه بتسمح بالطلب من المتصفح (CORS). */
  var TEMPLATES = [
    {
      id: "watch",
      name: "مراقبة موقع",
      desc: "يقرا رد الموقع ويتأكد إن فيه كلمة معيّنة، ولو لقاها يجهّز تنبيه.",
      build: function () {
        var http = makeNode("http", 620, 140, { method: "GET", url: "https://api.github.com/repos/yy01035336255-svg/core", timeoutMs: 15000 });
        var cond = makeNode("condition", 320, 140, { combinator: "and", conditions: [{ left: "input.json.full_name", op: "contains", right: "core" }] });
        var set = makeNode("set", 20, 140, { values: [{ key: "alert", value: "الكلمة موجودة في الرد" }, { key: "status", value: "{{input.status}}" }] });
        return { nodes: [http, cond, set], edges: [edge(http, cond), edge(cond, set)] };
      }
    },
    {
      id: "price",
      name: "سعر منتج",
      desc: "يجيب السعر الحالي من API، ولو نزل تحت رقم معيّن يجهّز تنبيه بالسعر.",
      build: function () {
        var http = makeNode("http", 620, 140, { method: "GET", url: "https://api.coinbase.com/v2/prices/BTC-USD/spot", timeoutMs: 15000 });
        var cond = makeNode("condition", 320, 140, { combinator: "and", conditions: [{ left: "input.json.data.amount", op: "lt", right: "200000" }] });
        var set = makeNode("set", 20, 140, { values: [{ key: "alert", value: "السعر نزل تحت الحد" }, { key: "price", value: "{{input.json.data.amount}}" }] });
        return { nodes: [http, cond, set], edges: [edge(http, cond), edge(cond, set)] };
      }
    },
    {
      id: "daily",
      name: "ملخص يومي",
      desc: "يجيب قايمة من API، يفلترها بشرط، ويعدّ اللي فاضل.",
      build: function () {
        var http = makeNode("http", 620, 140, { method: "GET", url: "https://api.github.com/repos/yy01035336255-svg/core/commits?per_page=10", timeoutMs: 15000 });
        var filter = makeNode("filter", 320, 140, { path: "input.json", combinator: "and", conditions: [{ left: "item.commit.author.date", op: "contains", right: "2026" }] });
        var agg = makeNode("aggregate", 20, 140, { path: "input.items", operation: "count" });
        return { nodes: [http, filter, agg], edges: [edge(http, filter), edge(filter, agg)] };
      }
    },
    {
      id: "text",
      name: "تحويل نص",
      desc: "يجيب نص من API، يستخرج منه حقل، ويتأكد إنه مش فاضي.",
      build: function () {
        var http = makeNode("http", 620, 140, { method: "GET", url: "https://catfact.ninja/fact", timeoutMs: 15000 });
        var set = makeNode("set", 320, 140, { values: [{ key: "quote", value: "{{input.json.fact}}" }] });
        var cond = makeNode("condition", 20, 140, { combinator: "and", conditions: [{ left: "input.quote", op: "not_empty", right: "" }] });
        return { nodes: [http, set, cond], edges: [edge(http, set), edge(set, cond)] };
      }
    },
    {
      id: "scheduled",
      name: "تشغيل مجدول",
      desc: "مُشغّل بجدولة يومية الساعة ٩، بيقرا بيانات الجو كل يوم.",
      build: function () {
        var trigger = makeNode("trigger", 620, 140, { mode: "schedule", preset: "daily", time: "09:00", timezone: "Africa/Cairo" });
        var http = makeNode("http", 320, 140, { method: "GET", url: "https://api.open-meteo.com/v1/forecast?latitude=30.04&longitude=31.24&current=temperature_2m", timeoutMs: 15000 });
        return { nodes: [trigger, http], edges: [edge(trigger, http)] };
      }
    },
    {
      id: "failalert",
      name: "إشعار فشل",
      desc: "يطلب رابط، ولو الحالة مش 200 يجهّز تنبيه بالحالة.",
      build: function () {
        var http = makeNode("http", 620, 140, { method: "GET", url: "https://api.github.com/repos/yy01035336255-svg/nope-xyz-404", timeoutMs: 15000, failOnError: false });
        var cond = makeNode("condition", 320, 140, { combinator: "and", conditions: [{ left: "input.status", op: "neq", right: "200" }] });
        var set = makeNode("set", 20, 140, { values: [{ key: "alert", value: "الطلب فشل" }, { key: "status", value: "{{input.status}}" }] });
        return { nodes: [http, cond, set], edges: [edge(http, cond), edge(cond, set)] };
      }
    }
  ];

  function edge(from, to) {
    return { id: uid("e"), from: from.id, fromPort: "main", port: "main", to: to.id };
  }

  function renderTemplates() {
    var box = $("au-tpl-list");
    if (!box) return;
    box.innerHTML = TEMPLATES.map(function (tpl) {
      return '<article class="au-tpl">' +
        '<div class="au-tpl__head"><strong>' + esc(tpl.name) + "</strong></div>" +
        '<p class="au-tpl__desc">' + esc(tpl.desc) + "</p>" +
        '<button class="au-btn au-btn--sm" type="button" data-tpl="' + esc(tpl.id) + '">افتح القالب</button>' +
        "</article>";
    }).join("");
  }

  function useTemplate(id) {
    if (!state.wf) return;
    var tpl = TEMPLATES.filter(function (t) { return t.id === id; })[0];
    if (!tpl) return;
    var built = tpl.build();
    state.wf = { id: null, name: tpl.name, nodes: built.nodes, edges: built.edges, updated_at: new Date().toISOString() };
    state.selection = null;
    state.dirty = true;
    store.set(KEY_WF, state.wf);
    canvas.setWorkflow(state.wf);
    canvas.fit();
    closeSheets();
    toast("اتفتح قالب: " + tpl.name + " — دوس «تشغيل»");
  }

  async function runWorkflow() {
    try {
      if (state.busy) { toast("في تشغيل شغال دلوقتي…"); return; }
      if (!state.wf.nodes.length) { toast("ضيف عقدة الأول"); return; }
      var problems = validateAll();
      if (problems.length) {
        toast(problems[0].msg);
        if (problems[0].node) canvas.select("node", problems[0].node.id);
        return;
      }
      if (!API.signedIn()) { await runLocal(); return; }
    } catch (early) {
      toast("مش قادر أبدأ التشغيل: " + ((early && early.message) || early));
      return;
    }

    state.busy = true;
    setStatus("بيشتغل", "busy");
    $("au-run").disabled = true;
    state.wf.nodes.forEach(function (node) {
      node.last = null;
      canvas.setNodeResult(node.id, null);
      canvas.markRunning(node.id);
    });
    try {
      if (!state.wf.id) {
        var savedBody = await API.save(state.wf);
        if (savedBody && savedBody.workflow && savedBody.workflow.id) { state.wf.id = savedBody.workflow.id; state.dirty = false; }
      }
      var body = await API.run(payloadOf(), state.wf.id);
      var run = (body && body.run) || null;
      if (!run) throw new Error("السيرفر مرجّعش نتيجة");
      run.workflow_name = state.wf.name;
      applyRun(run);
      state.runs.unshift(run);
      state.runs = state.runs.slice(0, 20);
      saveRuns();
      renderLog();
      var okCount = Object.keys(run.nodes || {}).filter(function (id) { return normResult(run.nodes[id]).status === "ok"; }).length;
      toast("خلص: " + okCount + " عقدة نجحت");
      setStatus("جاهز", "ok");
      openSheet("au-log-sheet");
    } catch (error) {
      canvas.clearRunning();
      handleError(error, "التشغيل");
    } finally {
      state.busy = false;
      $("au-run").disabled = false;
    }
  }

  async function runNode() {
    if (!state.selection || state.selection.kind !== "node") return;
    var node = nodeById(state.selection.id);
    if (!node) return;
    if (!API.signedIn()) { toast("محتاج تسجيل دخول"); showLoginNote(); return; }
    toast("بجرّب العقدة…");
    canvas.markRunning(node.id);
    try {
      var single = { id: null, name: node.title || "عقدة", nodes: [node], edges: [] };
      var body = await API.run(single, null);
      var result = body && body.run && body.run.nodes ? body.run.nodes[node.id] : null;
      if (!result) throw new Error("مفيش نتيجة للعقدة دي");
      var clean = normResult(result);
      node.last = clean;
      canvas.setNodeResult(node.id, clean);
      toast(clean.status === "ok" ? "العقدة شغالة ✓" : "العقدة رجّعت خطأ");
    } catch (error) {
      handleError(error, "تجربة العقدة");
    } finally {
      canvas.clearRunning();
    }
  }

  function handleError(error, where) {
    var message = (error && error.message) || "حصلت مشكلة";
    if (error && error.code === "sign_in_required") { showLoginNote(); setStatus("مش مسجل", "bad"); toast("سجّل دخولك الأول"); return; }
    if (error && error.code === "engine_missing") { setStatus("المحرك مش منشور", "bad"); toast("مسار الأتمتة على السيرفر لسه مش جاهز"); return; }
    setStatus("مشكلة", "bad");
    toast(where + ": " + message);
  }

  /* ---------------- الحفظ والجدولة ---------------- */
  /* الشكل اللي بيتبعت للسيرفر: العقد بإحداثياتها وحقولها كاملة */
  function payloadOf() {
    return {
      id: state.wf.id || null,
      name: state.wf.name || "أتمتتي",
      updated_at: state.wf.updated_at,
      nodes: (state.wf.nodes || []).map(function (n) {
        return {
          id: n.id, type: n.type, title: n.title,
          x: Math.round(Number(n.x) || 0), y: Math.round(Number(n.y) || 0),
          position: { x: Math.round(Number(n.x) || 0), y: Math.round(Number(n.y) || 0) },
          config: n.config || {}
        };
      }),
      edges: (state.wf.edges || []).map(function (e) {
        var port = e.fromPort || e.port || "main";
        return { id: e.id, from: e.from, fromPort: port, port: port, to: e.to };
      })
    };
  }

  async function saveWorkflow(silent) {
    if (!API.signedIn()) {
      store.set(KEY_WF, state.wf);
      state.dirty = false;
      if (!silent) { toast("اتحفظ على الجهاز (مش على السيرفر — محتاج دخول)"); showLoginNote(); }
      return;
    }
    try {
      var body = await API.save(payloadOf());
      if (body && body.workflow) {
        state.wf.id = body.workflow.id || state.wf.id;
        state.wf.updated_at = body.workflow.updated_at || state.wf.updated_at;
      }
      state.dirty = false;
      store.set(KEY_WF, state.wf);
      if (!silent) toast("اتحفظ على السيرفر");
      setStatus("جاهز", "ok");
    } catch (error) {
      store.set(KEY_WF, state.wf);
      state.dirty = false;
      if (!silent) handleError(error, "الحفظ");
    }
  }

  async function scheduleWorkflow() {
    var trigger = state.wf.nodes.filter(function (n) { return n.type === "trigger"; })[0];
    if (!trigger) { toast("ضيف عقدة المُشغِّل الأول"); return; }
    if (!API.signedIn()) { toast("الجدولة محتاجة تسجيل دخول"); showLoginNote(); return; }
    if (!state.wf.id) await saveWorkflow(true);
    if (!state.wf.id) { toast("مش قادر أحفظ الووركفلو الأول"); return; }
    var cfg = trigger.config || {};
    try {
      await API.schedule(state.wf.id, {
        enabled: true,
        every: cfg.preset || "daily",
        at_time: cfg.time || "09:00",
        weekday: cfg.weekday,
        timezone: cfg.timezone || "Africa/Cairo",
        cron: cfg.cron
      });
      toast("اتظبطت الجدولة على السيرفر");
    } catch (error) {
      handleError(error, "الجدولة");
    }
  }

  /* ---------------- الدخول ---------------- */
  function showLoginNote() {
    var note = $("au-note");
    note.classList.add("is-on");
    note.innerHTML = '<span>مش مسجل: «تشغيل» بيشتغل هنا في المتصفح على جهازك. الحفظ والجدولة على السيرفر محتاجين دخول.</span>' +
      '<a href="../">سجّل دخولك من اللوحة</a>';
  }
  function hideLoginNote() { $("au-note").classList.remove("is-on"); }

  function refreshAuthState() {
    if (API.signedIn()) { hideLoginNote(); setStatus("متصل", "ok"); }
    else { showLoginNote(); setStatus("مش مسجل", "bad"); }
  }

  /* ---------------- العرض الأول ---------------- */
  function startView() {
    var rect = $("au-canvas").getBoundingClientRect();
    if (!state.wf.nodes.length) return;
    /* الموبايل والكمبيوتر بنفس القاعدة: المسار كله يبان في النص.
       fit بتحسب المقاس لوحدها وبتحدد سقف أدنى ٠.٤٥ عشان مايبقاش مقرِف. */
    canvas.fit();
  }

  /* لو مكتبة العُقد ما اتحمّلش وقت الفتح (نشر ناقص أو نت وقع) بنجرب نحمّلها تاني */
  async function ensureCatalog() {
    var mod = root.AutomationNodes;
    if (!mod || !Array.isArray(mod.NODES) || mod.NODES.length <= 6) {
      try { await import("./nodes/index.js?v=c802f1c"); } catch (e) { /* بنكمل بالاحتياطي */ }
      mod = root.AutomationNodes;
    }
    /* عُقد التكاملات بتتسجّل ديناميكيًا من مجلدات — لازم نستنى ready قبل ما نقرا الكتالوج،
       وإلا اللوحة بتعرض العُقد الأساسية بس بدل الـ130 */
    if (mod && mod.ready && typeof mod.ready.then === "function") {
      try { await mod.ready; } catch (e) { /* مجلد تكاملات وقع — بنكمل باللي اتسجّل */ }
    }
    loadCatalog();
  }

  /* لو عُقد اتسجّلت بعد الرسم (import متأخر) بنعيد بناء اللوحة بالعدد الجديد */
  function watchCatalogGrowth() {
    var last = (state.nodes || []).length;
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      var mod = root.AutomationNodes;
      var now = (mod && Array.isArray(mod.NODES)) ? mod.NODES.length : 0;
      if (now > last) {
        last = now;
        loadCatalog();
        try { renderPalette(); } catch (e) {}
      }
      if (tries > 12) clearInterval(t);
    }, 800);
  }

  async function boot() {
    try {
      await ensureCatalog();
      var saved = store.get(KEY_WF, null);
      state.wf = (saved && Array.isArray(saved.nodes) && saved.nodes.length) ? normalizeWorkflow(saved) : newWorkflow();
      state.runs = store.get(KEY_RUNS, []) || [];

      initCanvas();
      try { renderPalette(); } catch (e) { toast("لوحة العُقد مش اترسمت: " + ((e && e.message) || e)); }
      watchCatalogGrowth();
      canvas.setWorkflow(state.wf);
      startView();
      refreshAuthState();
      renderLog();

      if (migrateOld()) { canvas.setWorkflow(state.wf); startView(); }

      if (API.signedIn()) {
        try {
          var remote = null;
          if (state.wf.id) {
            var one = await API.get(state.wf.id);
            remote = one && one.workflow;
          } else {
            var all = await API.list();
            var firstWf = all && all.workflows && all.workflows[0];
            if (firstWf && firstWf.id) { var loaded = await API.get(firstWf.id); remote = loaded && loaded.workflow; }
          }
          if (remote && Array.isArray(remote.nodes) && remote.nodes.length) {
            state.wf = normalizeWorkflow(remote);
            store.set(KEY_WF, state.wf);
            canvas.setWorkflow(state.wf);
            startView();
          }
        } catch (e) { /* نسخة الجهاز تكفي */ }
      }

      var sel = store.get(KEY_SELECTED, null);
      if (sel && sel.kind === "node" && nodeById(sel.id)) canvas.select("node", sel.id);
    } catch (error) {
      setStatus("مشكلة", "bad");
      toast("حصلت مشكلة في التحميل: " + ((error && error.message) || ""));
    }
  }

  /* ---------------- الأزرار ---------------- */
  function wire() {
    $("au-add").addEventListener("click", function () { openSheet("au-palette-sheet"); });
    $("au-tpl-open").addEventListener("click", function () { renderTemplates(); openSheet("au-tpl-sheet"); });
    $("au-sched-open").addEventListener("click", openSchedule);
    $("au-sched-save").addEventListener("click", saveSchedule);
    $("au-sched-every").addEventListener("change", syncScheduleRows);
    document.addEventListener("click", function (ev) {
      var f = ev.target && ev.target.closest ? ev.target.closest("[data-logfilter]") : null;
      if (f) { state.logFilter = f.getAttribute("data-logfilter"); renderLog(); }
    });
    document.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("[data-tpl]") : null;
      if (btn) useTemplate(btn.getAttribute("data-tpl"));
    });
    $("au-run").addEventListener("click", runWorkflow);
    $("au-save").addEventListener("click", function () { saveWorkflow(false); });
    $("au-log-open").addEventListener("click", function () { openSheet("au-log-sheet"); loadRuns(); });
    $("au-log-refresh").addEventListener("click", loadRuns);
    $("au-node-del").addEventListener("click", deleteNode);
    $("au-node-run").addEventListener("click", runNode);
    $("au-node-schedule").addEventListener("click", scheduleWorkflow);
    $("au-zoom-in").addEventListener("click", function () { canvas.zoomBy(1.15); });
    $("au-zoom-out").addEventListener("click", function () { canvas.zoomBy(1 / 1.15); });
    $("au-fit").addEventListener("click", function () { canvas.fit(); });
    document.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { closeSheets(); canvas.select(null, null); });
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Delete" || ev.key === "Backspace") {
        if (document.activeElement && /input|textarea|select/i.test(document.activeElement.tagName)) return;
        if (state.selection && state.selection.kind === "edge") deleteEdge(state.selection.id);
        else if (state.selection && state.selection.kind === "node") deleteNode();
      }
      if (ev.key === "Escape") { closeSheets(); canvas.select(null, null); }
    });
    document.addEventListener("core:auth-changed", refreshAuthState);
  }

  root.addEventListener("error", function (ev) {
    var msg = ev && ev.message ? ev.message : "خطأ غير معروف";
    try { setStatus("مشكلة", "bad"); toast("خطأ في الصفحة: " + String(msg).slice(0, 90)); } catch (e) {}
  });

  function start() {
    try { wire(); } catch (e) { toast("الأزرار مش اتوصلت: " + ((e && e.message) || e)); }
    boot().catch(function (e) { toast("مش قادر أحمّل: " + ((e && e.message) || e)); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  root.AutomationApp = { state: state, run: runWorkflow, save: saveWorkflow, schedule: scheduleWorkflow, toast: toast };
})(typeof window !== "undefined" ? window : globalThis);
