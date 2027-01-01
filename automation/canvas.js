/* ============================================================
   الكانفاس — سحب العُقد، رسم الوصلات، تكبير وتصغير
   ------------------------------------------------------------
   ملف مستقل عن الشغل: بياخد الووركفلو (nodes + edges) ويرسمه،
   وبيرجّع أحداث للملف اللي فوقه (app.js). مفيش أي نداء شبكة هنا.
   ============================================================ */
  /* مفيش أخضر في الواجهة: أي لون عقدة أخضر من الكتالوج بيتحوّل لأسود */
  function safeColor(hex) {
    var m = String(hex || "").replace("#", "");
    if (m.length === 3) m = m[0] + m[0] + m[1] + m[1] + m[2] + m[2];
    if (!/^[0-9a-fA-F]{6}$/.test(m)) return "#111111";
    var r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
    /* أي لون أخضر أو تركواز أو زيتي بيتحوّل لأسود — مفيش أخضر خالص */
    if (g >= r && g >= b && g > 70) return "#111111";
    /* مفيش أصفر كمان: أي درجة صفرا بتتحوّل لأسود */
    if (r > 200 && g > 150 && b < 110) return "#111111";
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

(function (root) {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";
  var HEAD_Y = 24;          /* نص رأس العقدة — مكان المنفذ الأفقي */
  var MIN_SCALE = 0.35;
  var MAX_SCALE = 2.2;

  function el(tag, cls, attrs) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  /* عناصر SVG لازم تتخلق بالـnamespace، وإلا بتطلع عناصر HTML ومش بتترسم */
  function svgEl(tag, cls, attrs) {
    var node = document.createElementNS(SVGNS, tag);
    if (cls) node.setAttribute("class", cls);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function num(v) { return Math.round(Number(v) || 0); }

  function Canvas(opts) {
    this.canvas = opts.canvas;
    this.svg = opts.svg;
    this.edgeLayer = opts.edgeLayer;
    this.nodesEl = opts.nodesEl;
    this.handlers = opts.handlers || {};
    this.types = {};
    this.wf = { nodes: [], edges: [] };
    this.view = { scale: 1, tx: 0, ty: 0 };
    this.nodeEls = {};
    this.heights = {};
    this.selection = null;
    this.cutEl = null;
    this._drag = null;
    this._connect = null;
    this._pan = null;
    this._pointers = {};
    this._pinch = null;
    this._bind();
  }

  Canvas.prototype.setTypes = function (types) {
    var map = {};
    (types || []).forEach(function (t) { if (t && t.id) map[t.id] = t; });
    this.types = map;
  };

  Canvas.prototype.typeOf = function (type) {
    return this.types[type] || { id: type, name: type, icon: "•", inputs: 1, outputs: [{ id: "main" }], fields: [] };
  };

  Canvas.prototype.setWorkflow = function (wf) {
    this.wf = wf && wf.nodes ? wf : { nodes: [], edges: [] };
    this.render();
  };

  /* ---------------- الرسم ---------------- */
  Canvas.prototype.render = function () {
    var self = this;
    this.nodesEl.innerHTML = "";
    this.nodeEls = {};
    this.clearCut();

    this.wf.nodes.forEach(function (node) {
      var type = self.typeOf(node.type);
      var card = el("div", "au-node au-node--" + node.type);
      card.setAttribute("data-id", node.id);
      card.style.transform = "translate(" + num(node.x) + "px," + num(node.y) + "px)";
      if (self.selection && self.selection.kind === "node" && self.selection.id === node.id) card.classList.add("is-selected");

      var head = el("div", "au-node__head");
      var icon = el("span", "au-node__icon");
      icon.innerHTML = iconSvg(type.id);
      if (type.color) {
        var cc = safeColor(type.color);
        icon.style.color = cc;
        icon.style.background = hexA(cc, 0.13);
      }
      var title = el("span", "au-node__title");
      title.textContent = labelOf(node, type);
      head.appendChild(icon);
      head.appendChild(title);

      var body = el("div", "au-node__body");
      body.innerHTML = self.summary(node, type);

      var result = el("div", "au-node__result");
      result.setAttribute("data-result", "1");

      card.appendChild(head);
      card.appendChild(body);
      card.appendChild(result);

      var outs = type.outputs || [];
      if (type.inputs !== 0) {
        var inDot = el("button", "au-port au-port--in", { type: "button", "data-port": "in", "aria-label": "مدخل" });
        inDot.setAttribute("data-node", node.id);
        card.appendChild(inDot);
      }
      outs.forEach(function (out, index) {
        var dot = el("button", "au-port au-port--out", { type: "button", "data-port": out.id, "aria-label": "مخرج " + (out.label || out.id) });
        dot.setAttribute("data-node", node.id);
        dot.style.top = outs.length === 1 ? "24px" : (index === 0 ? "36%" : "72%");
        if (out.color) dot.style.borderColor = safeColor(out.color);
        card.appendChild(dot);
      });

      self.nodesEl.appendChild(card);
      self.nodeEls[node.id] = card;
    });

    /* الارتفاعات بعد ما العناصر بقت في الصفحة */
    this.measure();
    this.drawEdges();
    this.applyView();
    this.paintResults();
  };

  Canvas.prototype.measure = function () {
    var self = this;
    this.wf.nodes.forEach(function (node) {
      var card = self.nodeEls[node.id];
      if (card) self.heights[node.id] = card.offsetHeight || 84;
    });
  };

  Canvas.prototype.summary = function (node, type) {
    var cfg = node.config || {};
    if (typeof type.subtitle === "function") {
      try { return escapeHtml(String(type.subtitle(cfg) || "")); } catch (e) { return ""; }
    }
    var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); };

    if (node.type === "trigger") {
      if (cfg.mode === "schedule") return "على ميعاد · " + esc(everyLabel(cfg.every)) + (cfg.at_time ? " · " + esc(cfg.at_time) : "");
      return "تشغيل بإيدك";
    }
    if (node.type === "condition") return esc(testLabel(type, cfg.test)) + (cfg.value ? ": " + esc(cfg.value) : "");
    if (node.type === "ai") return esc(cfg.prompt ? cfg.prompt.slice(0, 60) : "من غير طلب") + (cfg.model ? " · " + esc(cfg.model) : "");
    if (node.type === "action") return esc(targetLabel(type, cfg.target)) + (cfg.target === "db" ? " · " + esc(cfg.table || "نتايج") : (cfg.url ? " · " + esc(String(cfg.url).slice(0, 28)) : ""));
    if (node.type === "end") return esc(cfg.note || "يقفل التشغيلة");
    return "";
  };

  function optionLabel(type, key, value) {
    var fields = (type && type.fields) || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].key !== key) continue;
      var options = fields[i].options || [];
      for (var j = 0; j < options.length; j++) if (options[j].value === value) return options[j].label;
    }
    return value || "";
  }
  function kindLabel(type, v) { return optionLabel(type, "kind", v); }
  function everyLabel(v) { return ({ hourly: "كل ساعة", daily: "كل يوم", weekly: "كل أسبوع" })[v] || v || ""; }
  function testLabel(type, v) { return optionLabel(type, "test", v); }
  function targetLabel(type, v) { return optionLabel(type, "target", v); }

  /* ---------------- الوصلات ---------------- */
  Canvas.prototype.portPoint = function (node, portId) {
    var type = this.typeOf(node.type);
    var card = this.nodeEls[node.id];
    var w = card ? card.offsetWidth : 186;
    var h = this.heights[node.id] || (card ? card.offsetHeight : 84) || 84;
    if (!portId || portId === "in") return { x: node.x + w, y: node.y + HEAD_Y };
    var outs = type.outputs || [];
    var index = 0;
    for (var i = 0; i < outs.length; i++) if (outs[i].id === portId) index = i;
    if (outs.length <= 1) return { x: node.x, y: node.y + HEAD_Y };
    return { x: node.x, y: node.y + Math.round(h * (index === 0 ? 0.36 : 0.72)) };
  };

  Canvas.prototype.outputColor = function (node, portId) {
    var outs = (this.typeOf(node.type).outputs) || [];
    for (var i = 0; i < outs.length; i++) if (outs[i].id === portId && outs[i].color) return safeColor(outs[i].color);
    return "";
  };

  Canvas.prototype.edgePath = function (a, b) {
    var dx = Math.max(46, Math.abs(a.x - b.x) * 0.45);
    return "M " + a.x + " " + a.y + " C " + (a.x - dx) + " " + a.y + ", " + (b.x + dx) + " " + b.y + ", " + b.x + " " + b.y;
  };

  Canvas.prototype.drawEdges = function () {
    var self = this;
    this.edgeLayer.innerHTML = "";
    this.wf.edges.forEach(function (edge) {
      var from = self.wf.nodes.filter(function (n) { return n.id === edge.from; })[0];
      var to = self.wf.nodes.filter(function (n) { return n.id === edge.to; })[0];
      if (!from || !to) return;
      var a = self.portPoint(from, edge.fromPort || "out");
      var b = self.portPoint(to, "in");
      var d = self.edgePath(a, b);

      var hit = svgEl("path", "au-edge au-edge--hit", { d: d, "data-edge": edge.id });
      hit.setAttribute("stroke", "transparent");
      var tone = self.outputColor(from, edge.fromPort || "main");
      var line = svgEl("path", "au-edge" + (self.selection && self.selection.kind === "edge" && self.selection.id === edge.id ? " is-selected" : ""), { d: d });
      if (tone) line.setAttribute("stroke", tone);
      if (edge.fromPort === "false") line.setAttribute("stroke-dasharray", "7 5");
      self.edgeLayer.appendChild(hit);
      self.edgeLayer.appendChild(line);
    });
  };

  Canvas.prototype.setTempEdge = function (from, to) {
    var existing = this.edgeLayer.querySelector(".au-edge--temp");
    if (existing) existing.remove();
    if (!from || !to) return;
    var path = svgEl("path", "au-edge au-edge--temp", { d: this.edgePath(from, to) });
    this.edgeLayer.appendChild(path);
  };

  /* ---------------- العرض ---------------- */
  Canvas.prototype.applyView = function () {
    var v = this.view;
    var t = "translate(" + v.tx + "px," + v.ty + "px) scale(" + v.scale + ")";
    this.nodesEl.style.transform = t;
    this.edgeLayer.setAttribute("transform", "translate(" + v.tx + "," + v.ty + ") scale(" + v.scale + ")");
    if (this.handlers.onZoom) this.handlers.onZoom(Math.round(v.scale * 100));
    this.positionCut();
  };

  Canvas.prototype.toWorld = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.view.tx) / this.view.scale,
      y: (clientY - rect.top - this.view.ty) / this.view.scale
    };
  };

  Canvas.prototype.viewCenter = function () {
    var rect = this.canvas.getBoundingClientRect();
    return this.toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  };

  Canvas.prototype.zoomBy = function (factor, around) {
    var v = this.view;
    var next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
    if (next === v.scale) return;
    var rect = this.canvas.getBoundingClientRect();
    var cx = around ? around.x : rect.left + rect.width / 2;
    var cy = around ? around.y : rect.top + rect.height / 2;
    var wx = (cx - rect.left - v.tx) / v.scale;
    var wy = (cy - rect.top - v.ty) / v.scale;
    v.scale = next;
    v.tx = cx - rect.left - wx * next;
    v.ty = cy - rect.top - wy * next;
    this.applyView();
  };

  Canvas.prototype.fit = function (animate) {
    var nodes = this.wf.nodes;
    if (!nodes.length) { this.view = { scale: 1, tx: 0, ty: 0 }; this.applyView(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var self = this;
    nodes.forEach(function (n) {
      var card = self.nodeEls[n.id];
      var w = card ? card.offsetWidth : 186;
      var h = self.heights[n.id] || 84;
      if (!isFinite(n.x) || !isFinite(n.y)) return;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + w);
      maxY = Math.max(maxY, n.y + h);
    });
    if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) { this.view = { scale: 1, tx: 0, ty: 0 }; this.applyView(); return; }
    var rect = this.canvas.getBoundingClientRect();
    var pad = 26;
    var scale = Math.min((rect.width - pad * 2) / Math.max(1, maxX - minX), (rect.height - pad * 2) / Math.max(1, maxY - minY));
    scale = Math.min(1.15, Math.max(0.45, scale));
    this.view.scale = scale;
    this.view.tx = (rect.width - (maxX - minX) * scale) / 2 - minX * scale;
    this.view.ty = (rect.height - (maxY - minY) * scale) / 2 - minY * scale;
    this.applyView();
  };

  Canvas.prototype.centerOn = function (node) {
    if (!node) return;
    var rect = this.canvas.getBoundingClientRect();
    var card = this.nodeEls[node.id];
    var w = card ? card.offsetWidth : 186;
    var h = this.heights[node.id] || 84;
    this.view.tx = rect.width / 2 - (node.x + w / 2) * this.view.scale;
    this.view.ty = rect.height / 2 - (node.y + h / 2) * this.view.scale;
    this.applyView();
  };

  /* ---------------- التحديد ---------------- */
  Canvas.prototype.select = function (kind, id) {
    this.selection = kind && id ? { kind: kind, id: id } : null;
    var self = this;
    Object.keys(this.nodeEls).forEach(function (nid) {
      self.nodeEls[nid].classList.toggle("is-selected", !!(self.selection && self.selection.kind === "node" && self.selection.id === nid));
    });
    this.drawEdges();
    if (this.selection && this.selection.kind === "edge") this.showCut(this.selection.id);
    else this.clearCut();
    if (this.handlers.onSelect) this.handlers.onSelect(this.selection);
  };

  Canvas.prototype.edgeById = function (id) {
    return this.wf.edges.filter(function (e) { return e.id === id; })[0] || null;
  };

  Canvas.prototype.showCut = function (edgeId) {
    var self = this;
    this.clearCut();
    var edge = this.edgeById(edgeId);
    if (!edge) return;
    var from = this.wf.nodes.filter(function (n) { return n.id === edge.from; })[0];
    var to = this.wf.nodes.filter(function (n) { return n.id === edge.to; })[0];
    if (!from || !to) return;
    var a = this.portPoint(from, edge.fromPort || "out");
    var b = this.portPoint(to, "in");
    var btn = el("button", "au-cut", { type: "button", "aria-label": "حذف الوصلة" });
    btn.textContent = "✕";
    btn.style.left = ((a.x + b.x) / 2) + "px";
    btn.style.top = ((a.y + b.y) / 2) + "px";
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (self.handlers.onDeleteEdge) self.handlers.onDeleteEdge(edgeId);
    });
    this.nodesEl.appendChild(btn);
    this.cutEl = btn;
  };

  Canvas.prototype.clearCut = function () {
    if (this.cutEl && this.cutEl.parentNode) this.cutEl.parentNode.removeChild(this.cutEl);
    this.cutEl = null;
  };

  Canvas.prototype.positionCut = function () {
    /* مكان زر الحذف بيتظبط مع التكبير */
    if (this.cutEl) this.showCut(this.selection && this.selection.id);
  };

  /* ---------------- نتايج التشغيل على العُقد ---------------- */
  Canvas.prototype.setNodeResult = function (nodeId, result) {
    var card = this.nodeEls[nodeId];
    if (!card) return;
    var box = card.querySelector("[data-result]");
    if (!box) return;
    if (!result) { box.className = "au-node__result"; box.innerHTML = ""; return; }
    var chip = result.status === "ok" ? "au-chip--ok" : (result.status === "skipped" ? "au-chip--mute" : "au-chip--bad");
    var label = result.status === "ok" ? "تمام" : (result.status === "skipped" ? "اتخطّت" : "فشلت");
    var ms = result.ms ? " · " + num(result.ms) + " مللي" : "";
    box.className = "au-node__result is-on";
    box.innerHTML = '<span class="au-chip ' + chip + '">' + label + ms + "</span>" +
      (result.output ? '<p class="au-node__out">' + escapeHtml(textOf(result.output, 220)) + "</p>" : "") +
      (result.error ? '<p class="au-node__out">' + escapeHtml(textOf(result.error, 180)) + "</p>" : "");
  };

  Canvas.prototype.paintResults = function () {
    var self = this;
    this.wf.nodes.forEach(function (node) {
      if (node.last) self.setNodeResult(node.id, node.last);
    });
  };

  Canvas.prototype.markRunning = function (nodeId) {
    var card = this.nodeEls[nodeId];
    if (card) card.classList.add("is-running");
  };
  Canvas.prototype.clearRunning = function () {
    var self = this;
    Object.keys(this.nodeEls).forEach(function (id) { self.nodeEls[id].classList.remove("is-running"); });
  };

  /* الاسم العربي من الكتالوج لو العنوان فاضي أو هو نفسه معرّف النوع */
  function labelOf(node, type) {
    var t = String(node && node.title || "").trim();
    var name = (type && (type.name || type.label)) || "";
    if (!t || t === node.type || t === (type && type.id)) return name || t || (node && node.type) || "";
    return t;
  }

  function textOf(value, max) {
    if (value == null) return "";
    if (typeof value === "object") {
      try { return JSON.stringify(value).slice(0, max || 400); } catch (e) { return String(value); }
    }
    return String(value).slice(0, max || 400);
  }

  function hexA(hex, alpha) {
    var m = /^#([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return "transparent";
    var n = parseInt(m[1], 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; });
  }

  /* ---------------- الأحداث ---------------- */
  Canvas.prototype._bind = function () {
    var self = this;

    this.canvas.addEventListener("pointerdown", function (ev) {
      if (ev.button && ev.button !== 0) return;
      var port = ev.target.closest && ev.target.closest(".au-port");
      var nodeEl = ev.target.closest && ev.target.closest(".au-node");
      var hitEdge = ev.target.closest && ev.target.closest("[data-edge]");

      self._pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(self._pointers);
      if (ids.length === 2) {
        var p1 = self._pointers[ids[0]], p2 = self._pointers[ids[1]];
        self._pinch = {
          dist: Math.hypot(p1.x - p2.x, p1.y - p2.y),
          scale: self.view.scale,
          cx: (p1.x + p2.x) / 2,
          cy: (p1.y + p2.y) / 2
        };
        self._drag = null; self._pan = null; self._connect = null;
        return;
      }

      if (port) {
        ev.preventDefault();
        var nodeId = port.getAttribute("data-node");
        var portId = port.getAttribute("data-port");
        var from = self.wf.nodes.filter(function (n) { return n.id === nodeId; })[0];
        if (!from) return;
        self._connect = { nodeId: nodeId, portId: portId, start: self.portPoint(from, portId) };
        return;
      }

      if (nodeEl) {
        var id = nodeEl.getAttribute("data-id");
        var node = self.wf.nodes.filter(function (n) { return n.id === id; })[0];
        if (!node) return;
        ev.preventDefault();
        var start = self.toWorld(ev.clientX, ev.clientY);
        self._drag = { id: id, dx: start.x - node.x, dy: start.y - node.y, moved: false, startX: ev.clientX, startY: ev.clientY };
        nodeEl.classList.add("is-drag");
        try { self.canvas.setPointerCapture(ev.pointerId); } catch (e) {}
        return;
      }

      if (hitEdge) {
        ev.preventDefault();
        self.select("edge", hitEdge.getAttribute("data-edge"));
        return;
      }

      /* خلفية: تحريك العرض */
      ev.preventDefault();
      self._pan = { x: ev.clientX, y: ev.clientY, tx: self.view.tx, ty: self.view.ty, moved: false };
      self.canvas.classList.add("is-panning");
    });

    this.canvas.addEventListener("pointermove", function (ev) {
      if (self._pointers[ev.pointerId]) { self._pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; }

      if (self._pinch) {
        var ids = Object.keys(self._pointers);
        if (ids.length < 2) return;
        var p1 = self._pointers[ids[0]], p2 = self._pointers[ids[1]];
        var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (self._pinch.dist > 10) {
          var factor = dist / self._pinch.dist;
          var target = Math.min(MAX_SCALE, Math.max(MIN_SCALE, self._pinch.scale * factor));
          var rect = self.canvas.getBoundingClientRect();
          var cx = (p1.x + p2.x) / 2 - rect.left;
          var cy = (p1.y + p2.y) / 2 - rect.top;
          var wx = (self._pinch.cx - rect.left - self.view.tx) / self.view.scale;
          var wy = (self._pinch.cy - rect.top - self.view.ty) / self.view.scale;
          self.view.scale = target;
          self.view.tx = cx - wx * target;
          self.view.ty = cy - wy * target;
          self.applyView();
        }
        return;
      }

      if (self._connect) {
        var world = self.toWorld(ev.clientX, ev.clientY);
        self.setTempEdge(self._connect.start, world);
        return;
      }

      if (self._drag) {
        var point = self.toWorld(ev.clientX, ev.clientY);
        var node = self.wf.nodes.filter(function (n) { return n.id === self._drag.id; })[0];
        if (!node) return;
        if (Math.abs(ev.clientX - self._drag.startX) > 4 || Math.abs(ev.clientY - self._drag.startY) > 4) self._drag.moved = true;
        node.x = Math.round(point.x - self._drag.dx);
        node.y = Math.round(point.y - self._drag.dy);
        var card = self.nodeEls[node.id];
        if (card) card.style.transform = "translate(" + node.x + "px," + node.y + "px)";
        self.drawEdges();
        return;
      }

      if (self._pan) {
        var dx = ev.clientX - self._pan.x;
        var dy = ev.clientY - self._pan.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) self._pan.moved = true;
        self.view.tx = self._pan.tx + dx;
        self.view.ty = self._pan.ty + dy;
        self.applyView();
      }
    });

    function finish(ev) {
      delete self._pointers[ev.pointerId];
      var ids = Object.keys(self._pointers);
      if (ids.length < 2) self._pinch = null;

      if (self._connect) {
        var world = self.toWorld(ev.clientX, ev.clientY);
        var target = self.hitNode(world);
        var from = self._connect;
        self._connect = null;
        self.setTempEdge(null, null);
        if (target && target.id !== from.nodeId && self.handlers.onConnect) {
          self.handlers.onConnect({ from: from.nodeId, fromPort: from.portId, to: target.id });
        }
        return;
      }

      if (self._drag) {
        var moved = self._drag.moved;
        var id = self._drag.id;
        var card = self.nodeEls[id];
        if (card) card.classList.remove("is-drag");
        self._drag = null;
        self.drawEdges();
        if (self.handlers.onNodeMove) self.handlers.onNodeMove(id);
        if (!moved) self.select("node", id);
        return;
      }

      if (self._pan) {
        var wasPan = self._pan.moved;
        self._pan = null;
        self.canvas.classList.remove("is-panning");
        if (!wasPan) self.select(null, null);
      }
    }
    this.canvas.addEventListener("pointerup", finish);
    this.canvas.addEventListener("pointercancel", finish);

    this.canvas.addEventListener("wheel", function (ev) {
      if (!ev.ctrlKey && Math.abs(ev.deltaY) < 2) return;
      ev.preventDefault();
      self.zoomBy(ev.deltaY > 0 ? 0.92 : 1.08, { x: ev.clientX, y: ev.clientY });
    }, { passive: false });

    root.addEventListener("resize", function () { self.measure(); self.drawEdges(); });
  };

  Canvas.prototype.hitNode = function (world) {
    var self = this;
    var found = null;
    this.wf.nodes.forEach(function (node) {
      var card = self.nodeEls[node.id];
      var w = card ? card.offsetWidth : 186;
      var h = self.heights[node.id] || 84;
      if (world.x >= node.x && world.x <= node.x + w && world.y >= node.y && world.y <= node.y + h) found = node;
    });
    return found;
  };

  Canvas.prototype.refreshNode = function (node) {
    var card = this.nodeEls[node.id];
    if (!card) return;
    var type = this.typeOf(node.type);
    var titleEl = card.querySelector(".au-node__title");
    if (titleEl) titleEl.textContent = labelOf(node, type);
    var body = card.querySelector(".au-node__body");
    if (body) body.innerHTML = this.summary(node, type);
    this.measure();
    this.drawEdges();
  };

  root.AutomationCanvas = Canvas;
})(typeof window !== "undefined" ? window : globalThis);
