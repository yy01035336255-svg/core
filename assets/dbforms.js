/* ============================================================
   مستر يوسف — قاعدة بياناتي + فورمات (v3.45.0)
   ------------------------------------------------------------
   المشروعين ١٣ و١٤ في ملف لوحدهم عشان app.js يفضل صغير
   وقابل للرفع والتعديل. بيستخدموا CoreBridge اللي app.js بيظبطه.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;

  var SITE_HOST = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  /* الواجهة العامة للفورم بقت على الـworker — دوال سوبابيز اتشالت */
  var WORKER_HOST = "https://core.yy01035336255.workers.dev";

  /* توكن الجلسة (فايربيز) — الـworker بيعرف صاحب الطلب بيه */
  function workerAuth() {
    try {
      var s = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!s) s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? { "Authorization": "Bearer " + s.token } : {};
    } catch (e) { return {}; }
  }

  function jobsSession() {
    try {
      var session = JSON.parse(store.get("core.sb.session", ""));
      return session && session.access_token ? session : null;
    } catch (error) { return null; }
  }

  function jobsAgo(iso) {
    if (!iso) return "";
    var when = new Date(iso).getTime();
    if (!when) return "";
    var minutes = Math.round((Date.now() - when) / 60000);
    if (minutes < 1) return "دلوقتي";
    if (minutes < 60) return "من " + minutes + " دقيقة";
    var hours = Math.round(minutes / 60);
    if (hours < 24) return "من " + hours + " ساعة";
    return "من " + Math.round(hours / 24) + " يوم";
  }

  /* ---------- ٦ع) قاعدة بياناتي (v3.44.0) ----------
     المستخدم بيعمل جداوله بنفسه (اسم + أعمدة بأنواع)، يملا صفوف،
     يدوّر، وينزّل CSV. كله على حسابه بـ RLS — مفيش أي وصول عام.
  ---------------------------------------------- */

  var DB_TYPES = { "نص": "text", "رقم": "number", "تاريخ": "date", "صح-غلط": "bool", "صح/غلط": "bool", text: "text", number: "number", date: "date", bool: "bool" };

  async function dbCall(payload) {
    var session = jobsSession();
    if (!session) throw new Error("سجّل دخولك من الإعدادات الأول عشان الجداول تشتغل.");
    var response;
    try {
      response = await fetch(WORKER_HOST + "/smalldb", {
      method: "POST",
      headers: Object.assign({ "Authorization": "Bearer " + session.access_token, "Content-Type": "application/json" }, workerAuth()),
      body: JSON.stringify(payload)
    });
    } catch (netError) {
      throw new Error("مش قادر أوصل للسيرفر — اتأكد من الإنترنت وجرّب تاني.");
    }
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason === "sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من الإعدادات تاني.");
      throw new Error("السيرفر رفض الطلب (" + reason + ")");
    }
    return data || {};
  }

  function parseColumnsSpec(spec) {
    return String(spec || "").split(/[,،]/).map(function (part) {
      var bits = part.split(":");
      var label = String(bits[0] || "").trim();
      var typeRaw = String(bits[1] || "نص").trim();
      if (!label) return null;
      var type = DB_TYPES[typeRaw] || DB_TYPES[typeRaw.toLowerCase()] || "text";
      return { key: label.replace(/\s+/g, "_").toLowerCase(), label: label, type: type };
    }).filter(Boolean).slice(0, 12);
  }

  function initMyDbPanel() {
    var nameEl = $("db-name"), colsEl = $("db-columns"), createBtn = $("db-create");
    var refreshBtn = $("db-refresh"), statusEl = $("db-status");
    var tablesEl = $("db-tables"), openEl = $("db-open"), titleEl = $("db-title");
    var fieldsEl = $("db-row-fields"), addRowBtn = $("db-add-row"), filterEl = $("db-filter");
    var csvBtn = $("db-csv"), rowStatusEl = $("db-row-status"), rowsWrap = $("db-rows-wrap"), rowsEl = $("db-rows"), statsEl = $("db-stats");
    if (!createBtn || !tablesEl) return;
    var active = null;
    var currentRows = [];

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function setRowStatus(text, tone) {
      if (!rowStatusEl) return;
      rowStatusEl.textContent = text || "";
      rowStatusEl.className = "status" + (tone ? " " + tone : "");
    }

    function renderTables(tables) {
      tablesEl.innerHTML = "";
      if (!tables || !tables.length) {
        tablesEl.appendChild(el("p", "hint", "مفيش جداول لسه. اعمل أول جدول من فوق."));
        return;
      }
      tables.forEach(function (table) {
        var row = el("button", "db-table-card" + (active && active.id === table.id ? " active" : ""));
        row.type = "button";
        row.appendChild(el("span", "db-table-name", table.name));
        row.appendChild(el("span", "db-table-meta", (table.columns || []).length + " عمود · " + (table.row_count || 0) + " صف"));
        row.addEventListener("click", function () { openTable(table); });
        tablesEl.appendChild(row);
      });
    }

    function renderFields(table) {
      fieldsEl.innerHTML = "";
      (table.columns || []).forEach(function (column) {
        var wrap = el("div", "db-field");
        var label = document.createElement("label");
        label.textContent = column.label;
        label.setAttribute("for", "db-f-" + column.key);
        var input = document.createElement("input");
        input.id = "db-f-" + column.key;
        input.type = column.type === "number" ? "number" : column.type === "date" ? "date" : column.type === "bool" ? "checkbox" : "text";
        input.setAttribute("data-key", column.key);
        input.setAttribute("data-type", column.type);
        wrap.appendChild(label);
        wrap.appendChild(input);
        fieldsEl.appendChild(wrap);
      });
    }

    function renderRows() {
      if (!rowsEl) return;
      rowsEl.innerHTML = "";
      var columns = (active && active.columns) || [];
      if (!currentRows.length) {
        if (rowsWrap) rowsWrap.hidden = true;
        return;
      }
      if (rowsWrap) rowsWrap.hidden = false;
      var head = document.createElement("tr");
      columns.forEach(function (column) {
        var th = document.createElement("th");
        th.textContent = column.label;
        head.appendChild(th);
      });
      var actions = document.createElement("th");
      actions.textContent = "";
      head.appendChild(actions);
      rowsEl.appendChild(head);

      currentRows.forEach(function (row) {
        var tr = document.createElement("tr");
        columns.forEach(function (column) {
          var td = document.createElement("td");
          var value = row.data ? row.data[column.key] : "";
          td.textContent = value === true ? "أيوه" : value === false ? "لأ" : String(value == null ? "" : value);
          tr.appendChild(td);
        });
        var cell = document.createElement("td");
        var del = el("button", "mini", "×");
        del.type = "button";
        del.addEventListener("click", async function () {
          try {
            await dbCall({ action: "delete_row", id: row.id, table_id: active.id });
            await loadRows();
            setRowStatus("اتشال", "ok");
          } catch (error) { setRowStatus(error.message, "bad"); }
        });
        cell.appendChild(del);
        tr.appendChild(cell);
        rowsEl.appendChild(tr);
      });
    }

    async function loadStats() {
      if (!statsEl || !active) return;
      try {
        var data = await dbCall({ action: "stats", table_id: active.id });
        var parts = ["عدد الصفوف: " + data.rows];
        Object.keys(data.numeric || {}).forEach(function (label) {
          var item = data.numeric[label];
          parts.push(label + ": " + Math.round(item.sum * 100) / 100);
        });
        statsEl.textContent = parts.join(" · ");
        statsEl.hidden = false;
      } catch (error) { statsEl.hidden = true; }
    }

    async function loadRows() {
      if (!active) return;
      var data = await dbCall({ action: "list_rows", table_id: active.id });
      currentRows = data.rows || [];
      var needle = filterEl ? filterEl.value.trim().toLowerCase() : "";
      if (needle) {
        currentRows = currentRows.filter(function (row) {
          return JSON.stringify(row.data || {}).toLowerCase().indexOf(needle) > -1;
        });
      }
      renderRows();
      await loadStats();
    }

    async function openTable(table) {
      active = table;
      if (titleEl) titleEl.textContent = table.name;
      if (openEl) openEl.hidden = false;
      renderFields(table);
      setRowStatus("");
      try { await loadRows(); } catch (error) { setRowStatus(error.message, "bad"); }
      renderTables(await dbCall({ action: "list_tables" }).then(function (data) { return data.tables || []; }).catch(function () { return [table]; }));
    }

    async function loadTables() {
      if (!jobsSession()) {
        tablesEl.innerHTML = "";
        tablesEl.appendChild(el("p", "hint", "سجّل دخولك من الإعدادات عشان تشوف جداولك."));
        return;
      }
      try {
        var data = await dbCall({ action: "list_tables" });
        renderTables(data.tables || []);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب الجداول.", "bad");
      }
    }

    createBtn.addEventListener("click", async function () {
      var name = (nameEl && nameEl.value || "").trim();
      var columns = parseColumnsSpec(colsEl && colsEl.value);
      if (!name) { setStatus("اكتب اسم الجدول.", "bad"); return; }
      if (!columns.length) { setStatus("اكتب عمود واحد على الأقل — مثلاً «البند:نص».", "bad"); return; }
      createBtn.disabled = true;
      setStatus("بعمل الجدول…");
      try {
        var data = await dbCall({ action: "create_table", name: name, columns: columns });
        if (nameEl) nameEl.value = "";
        if (colsEl) colsEl.value = "";
        setStatus("الجدول اتعمل", "ok");
        await loadTables();
        if (data.table) await openTable(data.table);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أعمل الجدول.", "bad");
      } finally {
        createBtn.disabled = false;
      }
    });

    if (addRowBtn) {
      addRowBtn.addEventListener("click", async function () {
        if (!active) return;
        var data = {};
        fieldsEl.querySelectorAll("input").forEach(function (input) {
          var key = input.getAttribute("data-key");
          var type = input.getAttribute("data-type");
          data[key] = type === "bool" ? input.checked : input.value;
        });
        addRowBtn.disabled = true;
        setRowStatus("بضيف…");
        try {
          await dbCall({ action: "add_row", table_id: active.id, data: data });
          fieldsEl.querySelectorAll("input").forEach(function (input) {
            if (input.type === "checkbox") input.checked = false; else input.value = "";
          });
          await loadRows();
          await loadTables();
          setRowStatus("اتضاف", "ok");
        } catch (error) {
          setRowStatus(error && error.message ? error.message : "مش قادر أضيف الصف.", "bad");
        } finally {
          addRowBtn.disabled = false;
        }
      });
    }

    if (filterEl) {
      filterEl.addEventListener("input", function () { loadRows().catch(function () {}); });
    }

    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        if (!active || !currentRows.length) { setRowStatus("مفيش صفوف تنزّلها.", "bad"); return; }
        var columns = active.columns || [];
        var lines = [columns.map(function (column) { return column.label; }).join(",")];
        currentRows.forEach(function (row) {
          lines.push(columns.map(function (column) {
            var value = row.data ? row.data[column.key] : "";
            var text = value === true ? "أيوه" : value === false ? "لأ" : String(value == null ? "" : value);
            return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
          }).join(","));
        });
        var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = active.name + ".csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setRowStatus("اتنزّل", "ok");
      });
    }

    if (refreshBtn) refreshBtn.addEventListener("click", function () { loadTables(); if (active) loadRows().catch(function () {}); });
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "mydb") loadTables();
    });
    document.addEventListener("core:auth-changed", function () { loadTables(); });
    loadTables();
  }

  async function toolSmallDb(args) {
    var action = String(args.action || "list_tables");
    if (action === "create_table") {
      var columns = parseColumnsSpec(args.columns || "");
      if (!columns.length) throw new Error("اكتب الأعمدة بالشكل «الاسم:نص, المبلغ:رقم».");
      var created = await dbCall({ action: "create_table", name: String(args.name || "جدول"), columns: columns });
      return "الجدول «" + (created.table && created.table.name ? created.table.name : args.name) + "» اتعمل — تقدر تملاوه من قسم  قاعدة بياناتي.";
    }
    if (action === "add_row") {
      var tables = await dbCall({ action: "list_tables" });
      var list = tables.tables || [];
      var target = list.find(function (table) { return table.name === String(args.name || ""); }) || list[0];
      if (!target) throw new Error("مفيش جداول لسه — اعمل جدول الأول.");
      var payload = args.data && typeof args.data === "object" ? args.data : {};
      await dbCall({ action: "add_row", table_id: target.id, data: payload });
      return "الصف اتضاف في جدول «" + target.name + "».";
    }
    var all = await dbCall({ action: "list_tables" });
    var rows = all.tables || [];
    if (!rows.length) return "مفيش جداول لسه في قاعدة بياناتك.";
    return rows.map(function (table) { return "• " + table.name + " — " + (table.columns || []).length + " عمود · " + (table.row_count || 0) + " صف"; }).join("\n");
  }

  /* ---------- ٦ف) فورمات (v3.45.0) ----------
     المستخدم بيعمل فورم وياخد لينك، والردود بتتجمع في قاعدة البيانات
     وتنزل CSV. الفورم بيبدأ مقفول — الفتح اختيار صريح، ومحدش يقدر
     يقرا الردود من غير حساب صاحب الفورم.
  ---------------------------------------------- */

  var FORM_TYPES = { "نص": "text", "رقم": "number", "ايميل": "email", "إيميل": "email", "تليفون": "tel", "تاريخ": "date", "طويل": "long", text: "text", number: "number", email: "email", tel: "tel", date: "date", long: "long" };

  async function formCall(payload) {
    var session = jobsSession();
    if (!session) throw new Error("سجّل دخولك من الإعدادات الأول عشان الفورمات تشتغل.");
    var response;
    try {
      response = await fetch(WORKER_HOST + "/forms", {
      method: "POST",
      headers: Object.assign({ "Authorization": "Bearer " + session.access_token, "Content-Type": "application/json" }, workerAuth()),
      body: JSON.stringify(payload)
    });
    } catch (netError) {
      throw new Error("مش قادر أوصل للسيرفر — اتأكد من الإنترنت وجرّب تاني.");
    }
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason === "sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من الإعدادات تاني.");
      throw new Error("السيرفر رفض الطلب (" + reason + ")");
    }
    return data || {};
  }

  function parseFormFields(spec) {
    return String(spec || "").split(/[,،]/).map(function (part) {
      var required = part.indexOf("*") > -1;
      var clean = part.replace(/\*/g, "");
      var bits = clean.split(":");
      var label = String(bits[0] || "").trim();
      if (!label) return null;
      var typeRaw = String(bits[1] || "نص").trim();
      var type = FORM_TYPES[typeRaw] || FORM_TYPES[typeRaw.toLowerCase()] || "text";
      return { key: label.replace(/\s+/g, "_").toLowerCase(), label: label, type: type, required: required };
    }).filter(Boolean).slice(0, 12);
  }

  function formLink(slug) {
    return WORKER_HOST + "/forms?slug=" + encodeURIComponent(slug);
  }

  function initFormsPanel() {
    var nameEl = $("fm-name"), fieldsEl = $("fm-fields"), createBtn = $("fm-create");
    var refreshBtn = $("fm-refresh"), statusEl = $("fm-status"), listEl = $("fm-list");
    var openEl = $("fm-open"), titleEl = $("fm-title"), toggleBtn = $("fm-toggle");
    var copyBtn = $("fm-copy"), csvBtn = $("fm-csv"), rowStatusEl = $("fm-row-status");
    var warnEl = $("fm-warn"), rowsWrap = $("fm-rows-wrap"), rowsEl = $("fm-rows");
    if (!createBtn || !listEl) return;
    var active = null;
    var currentSubs = [];

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function setRowStatus(text, tone) {
      if (!rowStatusEl) return;
      rowStatusEl.textContent = text || "";
      rowStatusEl.className = "status" + (tone ? " " + tone : "");
    }

    function renderList(forms) {
      listEl.innerHTML = "";
      if (!forms || !forms.length) {
        listEl.appendChild(el("p", "hint", "مفيش فورمات لسه. اعمل أول واحد من فوق."));
        return;
      }
      forms.forEach(function (form) {
        var card = el("button", "db-table-card" + (active && active.id === form.id ? " active" : ""));
        card.type = "button";
        card.appendChild(el("span", "db-table-name", form.name));
        card.appendChild(el("span", "db-table-meta", (form.submissions || 0) + " رد · " + (form.is_open ? "مفتوح" : "مقفول") + (form.auto_created ? " · اتعمل تلقائيًا" : "")));
        card.addEventListener("click", function () { openForm(form); });
        listEl.appendChild(card);
      });
    }

    function renderSubs() {
      if (!rowsEl || !active) return;
      rowsEl.innerHTML = "";
      var fields = active.fields || [];
      if (!currentSubs.length) {
        if (rowsWrap) rowsWrap.hidden = true;
        return;
      }
      if (rowsWrap) rowsWrap.hidden = false;
      var head = document.createElement("tr");
      fields.forEach(function (field) {
        var th = document.createElement("th");
        th.textContent = field.label;
        head.appendChild(th);
      });
      var when = document.createElement("th");
      when.textContent = "الوقت";
      head.appendChild(when);
      rowsEl.appendChild(head);
      currentSubs.forEach(function (sub) {
        var tr = document.createElement("tr");
        fields.forEach(function (field) {
          var td = document.createElement("td");
          td.textContent = String((sub.data && sub.data[field.key]) || "");
          tr.appendChild(td);
        });
        var td = document.createElement("td");
        td.textContent = jobsAgo(sub.created_at);
        tr.appendChild(td);
        rowsEl.appendChild(tr);
      });
    }

    async function loadSubs() {
      if (!active) return;
      var data = await formCall({ action: "list_submissions", id: active.id });
      currentSubs = data.submissions || [];
      renderSubs();
    }

    async function openForm(form) {
      active = form;
      if (titleEl) titleEl.textContent = form.name;
      if (openEl) openEl.hidden = false;
      if (toggleBtn) toggleBtn.textContent = form.is_open ? "اقفل الفورم" : "افتح الفورم";
      if (copyBtn) copyBtn.hidden = !form.is_open;
      if (warnEl) warnEl.hidden = !form.is_open;
      setRowStatus("");
      try {
        await loadSubs();
        await loadForms();
      } catch (error) { setRowStatus(error.message, "bad"); }
    }

    async function loadForms() {
      if (!jobsSession()) {
        listEl.innerHTML = "";
        listEl.appendChild(el("p", "hint", "سجّل دخولك من الإعدادات عشان تشوف فورماتك."));
        return;
      }
      try {
        var data = await formCall({ action: "list_forms" });
        renderList(data.forms || []);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أجيب الفورمات.", "bad");
      }
    }

    createBtn.addEventListener("click", async function () {
      var name = (nameEl && nameEl.value || "").trim();
      var fields = parseFormFields(fieldsEl && fieldsEl.value);
      if (!name) { setStatus("اكتب اسم الفورم.", "bad"); return; }
      if (!fields.length) { setStatus("اكتب حقل واحد على الأقل — مثلاً «الاسم:نص*».", "bad"); return; }
      createBtn.disabled = true;
      setStatus("بعمل الفورم…");
      try {
        var data = await formCall({ action: "create_form", name: name, fields: fields });
        if (nameEl) nameEl.value = "";
        if (fieldsEl) fieldsEl.value = "";
        setStatus("الفورم اتعمل — مقفول لحد ما تفتحه.", "ok");
        await loadForms();
        if (data.form) await openForm(data.form);
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أعمل الفورم.", "bad");
      } finally {
        createBtn.disabled = false;
      }
    });

    if (toggleBtn) {
      toggleBtn.addEventListener("click", async function () {
        if (!active) return;
        var open = !active.is_open;
        toggleBtn.disabled = true;
        setRowStatus(open ? "بفتح…" : "بقفل…");
        try {
          var data = await formCall({ action: "toggle", id: active.id, open: open });
          active = data.form || active;
          toggleBtn.textContent = active.is_open ? "اقفل الفورم" : "افتح الفورم";
          if (copyBtn) copyBtn.hidden = !active.is_open;
          if (warnEl) warnEl.hidden = !active.is_open;
          await loadForms();
          setRowStatus(active.is_open ? "اتفتح — انسخ اللينك وابعته" : "اتقفل — مش بياخد ردود", "ok");
        } catch (error) {
          setRowStatus(error && error.message ? error.message : "مش قادر أغيّر الحالة.", "bad");
        } finally {
          toggleBtn.disabled = false;
        }
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!active) return;
        try {
          navigator.clipboard.writeText(formLink(active.slug));
          setRowStatus("اللينك اتنسخ", "ok");
        } catch (error) {
          setRowStatus(formLink(active.slug));
        }
      });
    }

    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        if (!active) return;
        if (!currentSubs.length) { setRowStatus("مفيش ردود تنزّلها.", "bad"); return; }
        var fields = active.fields || [];
        var lines = [fields.map(function (field) { return field.label; }).concat(["الوقت"]).join(",")];
        currentSubs.forEach(function (sub) {
          var cells = fields.map(function (field) {
            var text = String((sub.data && sub.data[field.key]) || "");
            return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
          });
          cells.push(new Date(sub.created_at).toISOString());
          lines.push(cells.join(","));
        });
        var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = active.name + "-ردود.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setRowStatus("اتنزّل", "ok");
      });
    }

    if (refreshBtn) refreshBtn.addEventListener("click", function () { loadForms(); if (active) loadSubs().catch(function () {}); });
    document.addEventListener("core:section", function (event) {
      if (event && event.detail && event.detail.name === "forms") loadForms();
    });
    document.addEventListener("core:auth-changed", function () { loadForms(); });
    loadForms();
  }

  async function toolForms(args) {
    var action = String(args.action || "list_forms");
    if (action === "create_form") {
      var fields = parseFormFields(args.fields || "");
      if (!fields.length) throw new Error("اكتب الحقول بالشكل «الاسم:نص*, الإيميل:إيميل».");
      var created = await formCall({ action: "create_form", name: String(args.name || "فورم"), fields: fields });
      return "الفورم «" + (created.form && created.form.name ? created.form.name : args.name) + "» اتعمل ومقفول. تفتحه وتاخد اللينك من قسم  فورمات.";
    }
    var data = await formCall({ action: "list_forms" });
    var list = data.forms || [];
    if (!list.length) return "مفيش فورمات لسه.";
    return list.map(function (form) { return "• " + form.name + " — " + (form.submissions || 0) + " رد · " + (form.is_open ? "مفتوح" : "مقفول"); }).join("\n");
  }


  window.CoreDbForms = {
    initMyDb: initMyDbPanel,
    initForms: initFormsPanel,
    toolSmallDb: toolSmallDb,
    toolForms: toolForms
  };

  try { initMyDbPanel(); } catch (error) { console.error("mydb panel failed", error); }
  try { initFormsPanel(); } catch (error) { console.error("forms panel failed", error); }
})();
