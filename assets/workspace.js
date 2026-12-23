/* ============================================================
   مستر يوسف — مساحة المشروع (v3.58.0)
   ------------------------------------------------------------
   كل مشروع في مكان واحد: الاسم والفكرة، شيك ليست للمهام،
   ملاحظات، لينكات، ونشاط بيترتب لوحده. الحفظ على جهازك،
   والتصدير JSON أو Markdown.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "workspace.projects.v1";

  function uid(prefix) {
    return (prefix || "p") + Date.now().toString(36) + Math.floor(Math.random() * 10000).toString(36);
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function cleanText(text, max) {
    return String(text == null ? "" : text).replace(/\s+$/g, "").slice(0, max || 2000);
  }

  function newProject(name) {
    var at = nowIso();
    return {
      id: uid("p"),
      name: cleanText(name || "مشروع جديد", 120) || "مشروع جديد",
      brief: "",
      createdAt: at,
      updatedAt: at,
      tasks: [],
      notes: [],
      links: []
    };
  }

  function emptyState() {
    var project = newProject("مشروعي الأول");
    return { projects: [project], activeId: project.id };
  }

  function sanitizeState(raw) {
    var out = { projects: [], activeId: "" };
    if (!raw || !Array.isArray(raw.projects)) return out;
    raw.projects.forEach(function (p) {
      if (!p || typeof p !== "object") return;
      var project = {
        id: String(p.id || uid("p")),
        name: cleanText(p.name || "مشروع", 120) || "مشروع",
        brief: cleanText(p.brief || "", 4000),
        createdAt: String(p.createdAt || nowIso()),
        updatedAt: String(p.updatedAt || p.createdAt || nowIso()),
        tasks: [],
        notes: [],
        links: []
      };
      (Array.isArray(p.tasks) ? p.tasks : []).forEach(function (t) {
        if (!t) return;
        var text = cleanText(typeof t === "string" ? t : t.text, 300);
        if (!text) return;
        project.tasks.push({ id: String(t.id || uid("t")), text: text, done: !!t.done });
      });
      (Array.isArray(p.notes) ? p.notes : []).forEach(function (n) {
        if (!n) return;
        var text = cleanText(typeof n === "string" ? n : n.text, 2000);
        if (!text) return;
        project.notes.push({ id: String(n.id || uid("n")), text: text, at: String(n.at || nowIso()) });
      });
      (Array.isArray(p.links) ? p.links : []).forEach(function (l) {
        if (!l || !l.url) return;
        var url = cleanText(l.url, 600);
        if (!/^https?:\/\//i.test(url)) return;
        project.links.push({ id: String(l.id || uid("l")), label: cleanText(l.label || url, 120), url: url, at: String(l.at || nowIso()) });
      });
      out.projects.push(project);
    });
    out.activeId = String(raw.activeId || (out.projects[0] ? out.projects[0].id : ""));
    if (!out.projects.some(function (p) { return p.id === out.activeId; })) {
      out.activeId = out.projects[0] ? out.projects[0].id : "";
    }
    return out;
  }

  function progressOf(project) {
    var tasks = project && Array.isArray(project.tasks) ? project.tasks : [];
    var done = tasks.filter(function (t) { return t.done; }).length;
    return { done: done, total: tasks.length, percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
  }

  function projectMarkdown(project) {
    var p = project || newProject();
    var progress = progressOf(p);
    var lines = [];
    lines.push("# " + p.name);
    lines.push("");
    if (p.brief) { lines.push(p.brief); lines.push(""); }
    lines.push("التقدّم: " + progress.done + " من " + progress.total + " (" + progress.percent + "%)");
    lines.push("");
    if (p.tasks.length) {
      lines.push("## المهام");
      p.tasks.forEach(function (t) { lines.push("- [" + (t.done ? "x" : " ") + "] " + t.text); });
      lines.push("");
    }
    if (p.links.length) {
      lines.push("## لينكات");
      p.links.forEach(function (l) { lines.push("- [" + l.label + "](" + l.url + ")"); });
      lines.push("");
    }
    if (p.notes.length) {
      lines.push("## ملاحظات");
      p.notes.forEach(function (n) { lines.push("- " + n.at.slice(0, 10) + " — " + n.text); });
      lines.push("");
    }
    lines.push("_اتعمل بـ لوحة مستر يوسف_");
    return lines.join("\n");
  }

  function timelineOf(project) {
    var items = [];
    if (!project) return items;
    items.push({ at: project.createdAt, text: "المشروع اتفتح" });
    project.tasks.forEach(function (t) {
      if (t.done) items.push({ at: project.updatedAt, text: "خلصت: " + t.text });
    });
    project.notes.forEach(function (n) { items.push({ at: n.at, text: "ملاحظة: " + n.text.slice(0, 60) }); });
    project.links.forEach(function (l) { items.push({ at: l.at, text: "لينك: " + l.label }); });
    items.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return items.slice(0, 12);
  }

  function initWorkspacePanel() {
    var listEl = $("ws-list"), nameEl = $("ws-name"), briefEl = $("ws-brief");
    var tasksEl = $("ws-tasks"), taskInput = $("ws-task-input");
    var notesEl = $("ws-notes"), noteInput = $("ws-note-input");
    var linksEl = $("ws-links"), linkLabel = $("ws-link-label"), linkUrl = $("ws-link-url");
    var statusEl = $("ws-status"), countEl = $("ws-count"), progressEl = $("ws-progress"), timelineEl = $("ws-timeline");
    if (!listEl || !nameEl) return;

    var state = emptyState();

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try { return store.set(KEY, JSON.stringify(state)); } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        var parsed = JSON.parse(raw);
        var clean = sanitizeState(parsed);
        if (!clean.projects.length) return false;
        state = clean;
        return true;
      } catch (error) { return false; }
    }

    function active() {
      return state.projects.find(function (p) { return p.id === state.activeId; }) || state.projects[0] || null;
    }

    function touch(project) {
      project.updatedAt = nowIso();
      save();
    }

    function renderList() {
      listEl.innerHTML = "";
      state.projects.forEach(function (project) {
        var progress = progressOf(project);
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ws-item" + (project.id === state.activeId ? " ws-item-active" : "");
        btn.setAttribute("data-id", project.id);
        var name = document.createElement("span");
        name.className = "ws-item-name";
        name.textContent = project.name;
        var meta = document.createElement("span");
        meta.className = "ws-item-meta";
        meta.textContent = arNum(progress.done) + "/" + arNum(progress.total) + " مهمة";
        btn.appendChild(name);
        btn.appendChild(meta);
        listEl.appendChild(btn);
      });
      if (countEl) countEl.textContent = arNum(state.projects.length) + " مشروع";
    }

    function renderTasks(project) {
      if (!tasksEl) return;
      tasksEl.innerHTML = "";
      if (!project.tasks.length) {
        var empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "مفيش مهام — اكتب أول مهمة تحت.";
        tasksEl.appendChild(empty);
        return;
      }
      project.tasks.forEach(function (task) {
        var row = document.createElement("label");
        row.className = "ws-task" + (task.done ? " ws-task-done" : "");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !!task.done;
        box.setAttribute("data-task", task.id);
        var text = document.createElement("span");
        text.className = "ws-task-text";
        text.textContent = task.text;
        var del = document.createElement("button");
        del.type = "button";
        del.className = "mini ws-task-del";
        del.textContent = "✕";
        del.setAttribute("data-del-task", task.id);
        del.setAttribute("aria-label", "امسح المهمة");
        row.appendChild(box);
        row.appendChild(text);
        row.appendChild(del);
        tasksEl.appendChild(row);
      });
    }

    function renderNotes(project) {
      if (!notesEl) return;
      notesEl.innerHTML = "";
      if (!project.notes.length) {
        var empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "مفيش ملاحظات لسه.";
        notesEl.appendChild(empty);
        return;
      }
      project.notes.forEach(function (note) {
        var row = document.createElement("div");
        row.className = "ws-note";
        var text = document.createElement("span");
        text.className = "ws-note-text";
        text.textContent = note.text;
        var del = document.createElement("button");
        del.type = "button";
        del.className = "mini";
        del.textContent = "✕";
        del.setAttribute("data-del-note", note.id);
        del.setAttribute("aria-label", "امسح الملاحظة");
        row.appendChild(text);
        row.appendChild(del);
        notesEl.appendChild(row);
      });
    }

    function renderLinks(project) {
      if (!linksEl) return;
      linksEl.innerHTML = "";
      if (!project.links.length) {
        var empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "مفيش لينكات مربوطة بالمشروع.";
        linksEl.appendChild(empty);
        return;
      }
      project.links.forEach(function (link) {
        var row = document.createElement("div");
        row.className = "ws-link";
        var a = document.createElement("a");
        a.href = link.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = link.label;
        var del = document.createElement("button");
        del.type = "button";
        del.className = "mini";
        del.textContent = "✕";
        del.setAttribute("data-del-link", link.id);
        del.setAttribute("aria-label", "امسح اللينك");
        row.appendChild(a);
        row.appendChild(del);
        linksEl.appendChild(row);
      });
    }

    function renderTimeline(project) {
      if (!timelineEl) return;
      timelineEl.innerHTML = "";
      timelineOf(project).forEach(function (item) {
        var row = document.createElement("div");
        row.className = "ws-time-row";
        var when = document.createElement("span");
        when.className = "ws-time-when";
        when.textContent = String(item.at).slice(0, 10);
        var what = document.createElement("span");
        what.className = "ws-time-what";
        what.textContent = item.text;
        row.appendChild(when);
        row.appendChild(what);
        timelineEl.appendChild(row);
      });
    }

    function renderProgress(project) {
      if (!progressEl) return;
      var progress = progressOf(project);
      progressEl.textContent = "خلصت " + arNum(progress.done) + " من " + arNum(progress.total) + " مهمة · " + arNum(progress.percent) + "%";
    }

    function renderAll() {
      var project = active();
      renderList();
      if (!project) return;
      if (document.activeElement !== nameEl) nameEl.value = project.name;
      if (document.activeElement !== briefEl) briefEl.value = project.brief;
      renderTasks(project);
      renderNotes(project);
      renderLinks(project);
      renderTimeline(project);
      renderProgress(project);
    }

    listEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-id]") : null;
      if (!btn) return;
      state.activeId = btn.getAttribute("data-id");
      save();
      renderAll();
    });

    [nameEl, briefEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener("input", function () {
        var project = active();
        if (!project) return;
        if (el === nameEl) project.name = cleanText(el.value, 120) || "مشروع";
        else project.brief = cleanText(el.value, 4000);
        touch(project);
        renderList();
        setStatus("اتحفظ ✓", "ok");
      });
    });

    function addTask() {
      var project = active();
      if (!project || !taskInput) return;
      var text = cleanText(taskInput.value, 300).trim();
      if (!text) { setStatus("اكتب المهمة الأول.", "bad"); return; }
      project.tasks.push({ id: uid("t"), text: text, done: false });
      taskInput.value = "";
      touch(project);
      renderAll();
      setStatus("اتضافت مهمة ✓", "ok");
    }

    var taskAddBtn = $("ws-task-add");
    if (taskAddBtn) taskAddBtn.addEventListener("click", addTask);
    if (taskInput) {
      taskInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); addTask(); }
      });
    }

    if (tasksEl) {
      tasksEl.addEventListener("change", function (event) {
        var box = event.target;
        if (!box || !box.getAttribute || !box.getAttribute("data-task")) return;
        var project = active();
        if (!project) return;
        var id = box.getAttribute("data-task");
        project.tasks.forEach(function (task) { if (task.id === id) task.done = !!box.checked; });
        touch(project);
        renderAll();
        setStatus(box.checked ? "خلصت مهمة ✓" : "رجعت المهمة مفتوحة", "ok");
      });
      tasksEl.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-del-task]") : null;
        if (!btn) return;
        var project = active();
        if (!project) return;
        var id = btn.getAttribute("data-del-task");
        project.tasks = project.tasks.filter(function (task) { return task.id !== id; });
        touch(project);
        renderAll();
        setStatus("المهمة اتمسحت ✓", "ok");
      });
    }

    function addNote() {
      var project = active();
      if (!project || !noteInput) return;
      var text = cleanText(noteInput.value, 2000).trim();
      if (!text) { setStatus("اكتب الملاحظة الأول.", "bad"); return; }
      project.notes.unshift({ id: uid("n"), text: text, at: nowIso() });
      noteInput.value = "";
      touch(project);
      renderAll();
      setStatus("الملاحظة اتسجلت ✓", "ok");
    }

    var noteAddBtn = $("ws-note-add");
    if (noteAddBtn) noteAddBtn.addEventListener("click", addNote);

    if (notesEl) {
      notesEl.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-del-note]") : null;
        if (!btn) return;
        var project = active();
        if (!project) return;
        var id = btn.getAttribute("data-del-note");
        project.notes = project.notes.filter(function (note) { return note.id !== id; });
        touch(project);
        renderAll();
      });
    }

    function addLink() {
      var project = active();
      if (!project || !linkUrl) return;
      var url = cleanText(linkUrl.value, 600).trim();
      if (!/^https?:\/\//i.test(url)) { setStatus("اللينك لازم يبدأ بـ http أو https.", "bad"); return; }
      var label = cleanText(linkLabel ? linkLabel.value : "", 120).trim() || url;
      project.links.unshift({ id: uid("l"), label: label, url: url, at: nowIso() });
      linkUrl.value = "";
      if (linkLabel) linkLabel.value = "";
      touch(project);
      renderAll();
      setStatus("اللينك اتضاف ✓", "ok");
    }

    var linkAddBtn = $("ws-link-add");
    if (linkAddBtn) linkAddBtn.addEventListener("click", addLink);

    if (linksEl) {
      linksEl.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-del-link]") : null;
        if (!btn) return;
        var project = active();
        if (!project) return;
        var id = btn.getAttribute("data-del-link");
        project.links = project.links.filter(function (link) { return link.id !== id; });
        touch(project);
        renderAll();
      });
    }

    var newBtn = $("ws-new");
    if (newBtn) {
      newBtn.addEventListener("click", function () {
        var project = newProject("مشروع جديد");
        state.projects.unshift(project);
        state.activeId = project.id;
        save();
        renderAll();
        setStatus("مشروع جديد ✓ — اكتب اسمه وفكرته.", "ok");
        nameEl.focus();
      });
    }

    var delBtn = $("ws-delete");
    if (delBtn) {
      delBtn.addEventListener("click", function () {
        var project = active();
        if (!project) return;
        if (!window.confirm("هتمسح مشروع «" + project.name + "» بكل مهامه وملاحظاته. متأكد؟")) return;
        state.projects = state.projects.filter(function (p) { return p.id !== project.id; });
        if (!state.projects.length) state.projects.push(newProject("مشروعي الأول"));
        state.activeId = state.projects[0].id;
        save();
        renderAll();
        setStatus("المشروع اتمسح ✓", "ok");
      });
    }

    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (error) { return false; }
    }

    function fileBase() {
      var project = active();
      var base = project ? project.name : "project";
      return String(base).replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 50) || "project";
    }

    var jsonBtn = $("ws-export-json");
    if (jsonBtn) {
      jsonBtn.addEventListener("click", function () {
        var project = active();
        if (!project) return;
        var ok = download(JSON.stringify(project, null, 2), fileBase() + ".json", "application/json;charset=utf-8");
        setStatus(ok ? "نزل المشروع JSON ✓" : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    var mdBtn = $("ws-export-md");
    if (mdBtn) {
      mdBtn.addEventListener("click", function () {
        var project = active();
        if (!project) return;
        var ok = download(projectMarkdown(project), fileBase() + ".md", "text/markdown;charset=utf-8");
        setStatus(ok ? "نزل المشروع Markdown ✓" : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    var importFile = $("ws-import"), importPick = $("ws-import-pick");
    if (importPick && importFile) {
      importPick.addEventListener("click", function () { importFile.click(); });
      importFile.addEventListener("change", function () {
        var file = importFile.files && importFile.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var data = JSON.parse(String(reader.result || "{}"));
            var clean = sanitizeState({ projects: [data], activeId: data.id });
            if (!clean.projects.length) { setStatus("الملف مش مشروع صالح.", "bad"); return; }
            var imported = clean.projects[0];
            imported.id = uid("p");
            state.projects.unshift(imported);
            state.activeId = imported.id;
            save();
            renderAll();
            setStatus("المشروع اتحمّل ✓", "ok");
          } catch (error) { setStatus("مش قادر أقرا الملف.", "bad"); }
        };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(file);
      });
    }

    load();
    renderAll();
    if (!store.get(KEY, "")) setStatus("ابدأ باسم المشروع وفكرته — كل حاجة بتتحفظ لوحدها.", "");
  }

  window.CoreWorkspace = {
    init: initWorkspacePanel,
    newProject: newProject,
    sanitizeState: sanitizeState,
    progressOf: progressOf,
    projectMarkdown: projectMarkdown,
    timelineOf: timelineOf,
    emptyState: emptyState
  };

  try { initWorkspacePanel(); } catch (error) { console.error("workspace panel failed", error); }
})();
