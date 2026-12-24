/* ============================================================
   قاعدة البيانات والمزامنة — مستر يوسف
   ------------------------------------------------------------
   تخزين أوفلاين أولًا: كل حاجة بتتحفظ في المتصفح فورًا (بدون نت).
   والمزامنة اختيارية: لما تحط رابط مشروع Supabase والمفتاح بتاعه
   (بيتحفظوا في المتصفح بس، مش في الكود ولا في المستودع).
   • CoreData.upsert(table, row)   إضافة أو تعديل
   • CoreData.remove(table, id)    حذف (بيتسجّل كمحذوف)
   • CoreData.list(table)          قراءة
   • CoreData.sync()               مزامنة الطابور مع Supabase
   • CoreData.pull(table)          تنزيل الجديد وحل التعارض بالأحدث
   • CoreData.stats()              أرقام الحالة
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "core.data.v1";
  var TABLES = ["items", "customers", "invoices"];

  function now() { return new Date().toISOString(); }

  function empty() {
    return { version: 1, records: [], queue: [], config: { url: "", key: "" }, lastSync: null };
  }

  function read() {
    try {
      var raw = root.localStorage.getItem(KEY);
      if (!raw) return empty();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.records)) return empty();
      parsed.queue = parsed.queue || [];
      parsed.config = parsed.config || { url: "", key: "" };
      return parsed;
    } catch (e) { return empty(); }
  }

  function write(state) {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }

  function uid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function list(table) {
    return read().records.filter(function (row) { return row.table === table && !row.deleted; });
  }

  function upsert(table, row) {
    var state = read();
    var record = {
      table: table,
      id: row.id || uid(),
      data: row.data || {},
      updated_at: now(),
      deleted: false
    };
    var existing = state.records.findIndex(function (item) { return item.table === table && item.id === record.id; });
    if (existing >= 0) state.records[existing] = record; else state.records.push(record);
    state.queue.push({ table: table, id: record.id, updated_at: record.updated_at, op: "upsert" });
    write(state);
    return record;
  }

  function remove(table, id) {
    var state = read();
    var record = state.records.find(function (item) { return item.table === table && item.id === id; });
    if (record) { record.deleted = true; record.updated_at = now(); }
    state.queue.push({ table: table, id: id, updated_at: now(), op: "delete" });
    write(state);
    return !!record;
  }

  function setConfig(url, key) {
    var state = read();
    state.config = { url: (url || "").trim().replace(/\/+$/, ""), key: (key || "").trim() };
    write(state);
    return state.config;
  }

  function config() { return read().config; }

  // بيدوّر على إعدادات Supabase المحفوظة في المتصفح من التطبيق الأساسي
  function detectConfig() {
    var found = { url: "", key: "" };
    try {
      for (var i = 0; i < root.localStorage.length; i += 1) {
        var name = root.localStorage.key(i) || "";
        if (!/supa|core/i.test(name)) continue;
        var value = root.localStorage.getItem(name) || "";
        var url = value.match(/https:\/\/[a-z0-9]+\.supabase\.co/i);
        var key = value.match(/eyJ[A-Za-z0-9_\-\.]{20,}/);
        if (url && !found.url) found.url = url[0];
        if (key && !found.key) found.key = key[0];
      }
    } catch (e) {}
    return found;
  }

  function stats() {
    var state = read();
    var live = state.records.filter(function (row) { return !row.deleted; });
    var byTable = {};
    live.forEach(function (row) { byTable[row.table] = (byTable[row.table] || 0) + 1; });
    return {
      records: live.length,
      byTable: byTable,
      queue: state.queue.length,
      lastSync: state.lastSync,
      configured: !!(state.config.url && state.config.key),
      online: root.navigator ? root.navigator.onLine !== false : true
    };
  }

  function headers(cfg, extra) {
    var base = { apikey: cfg.key, Authorization: "Bearer " + cfg.key, "Content-Type": "application/json" };
    return Object.assign(base, extra || {});
  }

  async function sync() {
    var state = read();
    if (!state.config.url || !state.config.key) return { ok: false, reason: "no-config", sent: 0 };
    if (root.navigator && root.navigator.onLine === false) return { ok: false, reason: "offline", sent: 0 };
    if (!state.queue.length) {
      state.lastSync = now();
      write(state);
      return { ok: true, sent: 0, remaining: 0 };
    }

    var sent = 0;
    var remaining = [];
    for (var i = 0; i < state.queue.length; i += 1) {
      var change = state.queue[i];
      var record = state.records.find(function (item) { return item.table === change.table && item.id === change.id; });
      try {
        var body;
        if (change.op === "delete") {
          body = { id: change.id, deleted: true, updated_at: change.updated_at };
        } else if (record) {
          body = Object.assign({ id: record.id, updated_at: record.updated_at, deleted: !!record.deleted }, record.data);
        } else {
          continue;
        }
        var response = await root.fetch(state.config.url + "/rest/v1/" + change.table + "?on_conflict=id", {
          method: "POST",
          headers: headers(state.config, { Prefer: "resolution=merge-duplicates,return=minimal" }),
          body: JSON.stringify(body)
        });
        if (response && response.ok) sent += 1; else remaining.push(change);
      } catch (error) {
        remaining.push(change);
      }
    }

    state = read();
    state.queue = remaining;
    if (!remaining.length) state.lastSync = now();
    write(state);
    return { ok: remaining.length === 0, sent: sent, remaining: remaining.length };
  }

  async function pull(table) {
    var state = read();
    if (!state.config.url || !state.config.key) return { ok: false, reason: "no-config", merged: 0 };
    try {
      var response = await root.fetch(state.config.url + "/rest/v1/" + table + "?select=*", { headers: headers(state.config) });
      if (!response || !response.ok) return { ok: false, reason: "http", merged: 0 };
      var remote = await response.json();
      var merged = 0;
      (Array.isArray(remote) ? remote : []).forEach(function (row) {
        var id = row.id;
        if (!id) return;
        var local = state.records.find(function (item) { return item.table === table && item.id === id; });
        if (local && new Date(local.updated_at) >= new Date(row.updated_at || 0)) return; // المحلي أحدث
        var payload = Object.assign({}, row);
        delete payload.id; delete payload.updated_at; delete payload.deleted;
        var record = { table: table, id: id, data: payload, updated_at: row.updated_at || now(), deleted: !!row.deleted };
        if (local) state.records[state.records.indexOf(local)] = record; else state.records.push(record);
        merged += 1;
      });
      write(state);
      return { ok: true, merged: merged };
    } catch (error) {
      return { ok: false, reason: "network", merged: 0 };
    }
  }

  root.CoreData = {
    version: "1.0.0",
    tables: TABLES,
    list: list,
    upsert: upsert,
    remove: remove,
    config: config,
    setConfig: setConfig,
    detectConfig: detectConfig,
    stats: stats,
    sync: sync,
    pull: pull
  };
})(typeof window !== "undefined" ? window : globalThis);
