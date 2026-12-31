/* صفحة التوكنات — بتكلم الـWorker بجلسة أو بتوكن وصول (pk_…)، ومابتشوفش أي سرّ. */
(function () {
  var WORKER_API = "https://core.yy01035336255.workers.dev";
  var PERSONAL = "core.token.personal";
  var state = null;

  function $(id) { return document.getElementById(id); }

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }

  /* توكن الوصول بتاعي (لو دخلت بيه) بياخد الأولوية على أي جلسة */
  function personal() {
    try { return String(localStorage.getItem(PERSONAL) || ""); } catch (e) { return ""; }
  }

  function sessionToken() {
    var au = readJson("core.auth.session");
    if (au && au.token) return String(au.token);
    var sb = readJson("core.sb.session");
    if (sb && sb.access_token) return String(sb.access_token);
    return "";
  }

  function bearer() { return personal() || sessionToken(); }

  function banner(text, kind) {
    var el = $("banner");
    if (!text) { el.hidden = true; return; }
    el.textContent = text;
    el.className = "banner" + (kind ? " " + kind : "");
    el.hidden = false;
  }

  var toastTimer = null;
  function toast(text) {
    var el = $("toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2800);
  }

  async function api(path, init) {
    var token = bearer();
    if (!token) throw new Error("no_session");
    var options = init || {};
    var headers = Object.assign({ Authorization: "Bearer " + token }, options.headers || {});
    if (options.body) headers["Content-Type"] = "application/json";
    var res = await fetch(WORKER_API + path, Object.assign({}, options, { headers: headers }));
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401) throw new Error("no_session");
    if (!res.ok) {
      var error = new Error((data && (data.message || data.hint || data.error)) || ("http " + res.status));
      error.data = data;
      error.status = res.status;
      throw error;
    }
    return data || {};
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function fmtDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return value; }
  }

  function chip(text, kind) {
    var node = el("span", "chip" + (kind ? " " + kind : ""), text);
    return node;
  }

  /* الشرائح مابتظهرش غير لما يبقى فيها كلام فعلي — عشان مايبقاش فيه دايرة «...» */
  function setChip(id, text, kind) {
    var node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.className = "chip" + (kind ? " " + kind : "");
    node.style.display = text ? "" : "none";
  }

  function hideAllChips() {
    var ids = ["me-chip", "access-chip", "platform-chip", "mine-count", "incoming-count", "outgoing-count", "vault-count", "members-count", "projects-count", "usage-window", "devices-count", "calls-count"];
    for (var i = 0; i < ids.length; i++) setChip(ids[i], "", "");
    /* السطور اللي بتبدأ بـ«...» لحد ما البيانات تيجي — بنخفيها بدل ما تبان كأنها لسه بتحمّل */
    var metas = ["me-line", "access-meta"];
    for (var j = 0; j < metas.length; j++) {
      var node = $(metas[j]);
      if (!node) continue;
      node.textContent = "";
      node.style.display = "none";
    }
  }

  function setMeta(id, text) {
    var node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.style.display = text ? "" : "none";
  }

  function empty(text) { return el("p", "empty", text); }

  /* ---------- إظهار التوكن مرة واحدة ---------- */
  function showOnce(token, note) {
    var box = $("token-once");
    $("token-once-value").textContent = token;
    box.hidden = false;
    box.setAttribute("data-token", token);
    if (note) {
      var title = box.querySelector(".once-title");
      if (title) title.textContent = note;
    }
    try { box.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      var area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- حسابي ---------- */
  function renderMe() {
    var me = (state && state.me) || {};
    setChip("me-chip", me.role === "owner" ? "صاحب المنصة" : "عضو", me.role === "owner" ? "solid" : "ghost");
    var line = (me.name ? me.name + " · " : "") + (me.email || "بدون إيميل") + " · ";
    line += me.via === "access" ? "داخل بتوكن وصول" : "داخل بجلسة";
    setMeta("me-line", line);

    var access = (state && state.access) || {};
    if (access.active) {
      setChip("access-chip", "شغال", "on");
      setMeta("access-meta", "يبدأ بـ " + (access.prefix || "pk_") + "… · اتعمل " + fmtDate(access.created_at) +
        (access.last_used_at ? " · آخر استخدام " + fmtDate(access.last_used_at) : " · لسه ماستخدمش") +
        " · " + (access.uses || 0) + " نداء");
    } else {
      setChip("access-chip", "مفيش", "off");
      setMeta("access-meta", "بيتولّد لوحده أول ما حد يوافق على إذن، أو لما تدوس «جدّد توكن الوصول».");
    }
    $("rotate-btn").disabled = false;
  }

  /* ---------- مفتاح المنصة ---------- */
  function renderPlatform() {
    var platform = (state && state.platform) || {};
    var isOwner = state && state.me && state.me.role === "owner";
    setChip("platform-chip", platform.gemini ? "متصل" : "مش متصل", platform.gemini ? "on" : "off");

    var actions = $("platform-actions");
    actions.innerHTML = "";
    if (!platform.gemini) {
      actions.appendChild(el("p", "meta", "المفتاح مش متظبط على السيرفر لسه. أول ما يتضاف، أي عضو تقدر تديله إذن استخدامه."));
      return;
    }
    if (isOwner) {
      actions.appendChild(el("p", "meta", "ده مفتاحك انت. الاستهلاك بيتحسب عليك، وأي عضو بياخد إذن بيستخدمه بتوكن وصول."));
      return;
    }
    var already = (state.outgoing || []).some(function (row) {
      return row.token_id === "platform:gemini" && (row.status === "approved" || row.status === "pending");
    });
    var button = el("button", "btn primary", already ? "الطلب اتبعت — مستني الموافقة" : "اطلب إذن استخدام مفتاح المنصة");
    button.type = "button";
    button.disabled = already;
    button.addEventListener("click", function () { requestToken("platform:gemini", "gemini", "مفتاح المنصة"); });
    actions.appendChild(button);
  }

  /* ---------- توكنات الأجهزة ---------- */
  function reasonLabel(code) {
    if (code === "scope_denied") return "التوكن مش مسموح له بالأداة دي";
    if (code === "tool_not_found") return "المسار ده مش أداة متاحة لتوكنات الأجهزة";
    if (code === "revoked") return "التوكن ملغي";
    if (code === "expired") return "التوكن منتهي";
    if (code === "invalid") return "التوكن مش معروف";
    return code;
  }

  function renderDeviceForm() {
    var box = $("device-tools");
    box.innerHTML = "";
    var tools = (state && state.tools) || [];
    tools.forEach(function (tool) {
      var label = el("label", "check");
      var input = el("input");
      input.type = "checkbox";
      input.value = tool.id;
      label.title = tool.method + " " + tool.path;
      label.appendChild(input);
      label.appendChild(el("span", null, tool.name));
      box.appendChild(label);
    });

    var select = $("device-days");
    select.innerHTML = "";
    ((state && state.durations) || []).forEach(function (item) {
      var option = el("option", null, item.label);
      option.value = String(item.days);
      select.appendChild(option);
    });
    if (select.options.length) select.value = "30";

    var all = $("device-all");
    all.checked = false;
    all.onchange = function () { syncAllTools(all.checked); };
  }

  function syncAllTools(on) {
    var boxes = $("device-tools").querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].checked = !!on;
      boxes[i].disabled = !!on;
    }
  }

  function chosenScopes() {
    if ($("device-all").checked) return ["*"];
    var boxes = $("device-tools").querySelectorAll("input[type=checkbox]");
    var out = [];
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) out.push(boxes[i].value);
    return out;
  }

  function renderDevices() {
    var box = $("devices");
    box.innerHTML = "";
    var rows = (state && state.devices) || [];
    setChip("devices-count", rows.length ? rows.length + " توكن" : "مفيش", "ghost");
    if (!rows.length) {
      box.appendChild(empty("لسه مفيش توكن جهاز. اختار الأدوات والمدة من فوق واضغط «ولّد التوكن»."));
      return;
    }

    rows.forEach(function (row) {
      var card = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.label || "جهاز"));
      var kind = row.status === "active" ? "on" : row.status === "expired" ? "wait" : "off";
      var text = row.status === "active" ? "شغال" : row.status === "expired" ? "منتهي" : "ملغي";
      top.appendChild(chip(text, kind));
      card.appendChild(top);
      card.appendChild(el("p", "row-meta", row.scopes_label + " · آخر ٤ حروف " + (row.hint || "…") + " · " + (row.uses || 0) + " نداء"));
      var line = [row.expires_at ? "ينتهي " + fmtDate(row.expires_at) : "دايم — لحد ما تلغيه"];
      if (row.last_used_at) line.push("آخر استخدام " + fmtDate(row.last_used_at));
      card.appendChild(el("p", "row-meta", line.join(" · ")));
      if (row.status === "active") {
        var actions = el("div", "row-actions");
        var revoke = el("button", "btn danger small", "شيل التوكن");
        revoke.type = "button";
        revoke.addEventListener("click", function () { revokeDevice(row.id, row.label); });
        actions.appendChild(revoke);
        card.appendChild(actions);
      }
      box.appendChild(card);
    });
  }

  /* ---------- سجل الاستخدام ---------- */
  function renderCalls() {
    var box = $("calls");
    box.innerHTML = "";
    var rows = (state && state.calls) || [];
    setChip("calls-count", rows.length ? rows.length + " نداء" : "مفيش", "ghost");
    if (!rows.length) {
      box.appendChild(empty("مفيش نداءات مسجلة لسه. أول ما توكن جهاز يشتغل، بيتسجل هنا بالوقت والأداة والنتيجة."));
      return;
    }

    rows.forEach(function (row) {
      var card = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", (row.tool || "مسار غير معروف") + (row.method ? " · " + row.method : "")));
      top.appendChild(chip(row.ok ? "نجح" : "فشل " + (row.status || ""), row.ok ? "on" : "off"));
      card.appendChild(top);
      var who = row.device_label ? row.device_label + (row.hint ? " " + row.hint : "") : (row.who || "—");
      var line = [who, fmtDate(row.at)];
      if (row.path) line.push(row.path);
      if (row.ms) line.push(row.ms + " م.ث");
      card.appendChild(el("p", "row-meta", line.join(" · ")));
      if (!row.ok && row.reason) card.appendChild(el("p", "row-note", reasonLabel(row.reason)));
      box.appendChild(card);
    });
  }

  /* ---------- توكناتي ---------- */
  function renderMine() {
    var box = $("mine");
    box.innerHTML = "";
    var rows = (state && state.my_tokens) || [];
    setChip("mine-count", rows.length ? rows.length + " توكن" : "مفيش", "ghost");
    if (!rows.length) { box.appendChild(empty("لسه مفيش توكن ليك. ضيف مفتاحك من الفورم فوق.")); return; }

    rows.forEach(function (row) {
      var card = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.provider_name + (row.label ? " · " + row.label : "")));
      top.appendChild(chip(row.status === "active" ? "شغال" : "ملغي", row.status === "active" ? "on" : "off"));
      card.appendChild(top);
      var meta = el("p", "row-meta", "آخر ٤ حروف " + (row.hint || "…") + " · " + (row.uses || 0) + " نداء");
      if (row.last_used_at) meta.textContent += " · آخر استخدام " + fmtDate(row.last_used_at);
      card.appendChild(meta);
      if (row.granted_to && row.granted_to.length) {
        card.appendChild(el("p", "row-note", "مسموح بيه لـ: " + row.granted_to.join(" · ")));
      }
      if (row.status === "active") {
        var actions = el("div", "row-actions");
        var revoke = el("button", "btn danger small", "الغي التوكن");
        revoke.type = "button";
        revoke.addEventListener("click", function () { revokeToken(row.id); });
        actions.appendChild(revoke);
        card.appendChild(actions);
      }
      box.appendChild(card);
    });
  }

  /* ---------- الطلبات ---------- */
  function renderIncoming() {
    var box = $("incoming");
    box.innerHTML = "";
    var rows = (state && state.incoming) || [];
    setChip("incoming-count", rows.length ? String(rows.length) : "مفيش", rows.length ? "wait" : "ghost");
    if (!rows.length) { box.appendChild(empty("مفيش طلبات مستنية.")); return; }

    rows.forEach(function (row) {
      var card = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.grantee_name || row.grantee_email || "عضو"));
      top.appendChild(chip("مستني موافقة", "wait"));
      card.appendChild(top);
      card.appendChild(el("p", "row-meta", "طالب يستخدم: " + (row.token_label || row.token_id) + " (" + (row.provider || "") + ") · " + fmtDate(row.requested_at)));
      if (row.note) card.appendChild(el("p", "row-note", "«" + row.note + "»"));

      var actions = el("div", "row-actions");
      var approve = el("button", "btn primary small", "موافقة دايمة");
      approve.type = "button";
      approve.addEventListener("click", function () { decide(row.id, "approve"); });
      var deny = el("button", "btn small", "رفض");
      deny.type = "button";
      deny.addEventListener("click", function () { decide(row.id, "deny"); });
      actions.appendChild(approve);
      actions.appendChild(deny);
      card.appendChild(actions);
      box.appendChild(card);
    });
  }

  function renderOutgoing() {
    var box = $("outgoing");
    box.innerHTML = "";
    var rows = (state && state.outgoing) || [];
    setChip("outgoing-count", rows.length ? String(rows.length) : "مفيش", "ghost");
    if (!rows.length) { box.appendChild(empty("مفيش طلبات بعتها.")); return; }

    rows.forEach(function (row) {
      var card = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.owner_email || "صاحب توكن"));
      var kind = row.status === "approved" ? "on" : row.status === "pending" ? "wait" : "off";
      var label = row.status === "approved" ? "مسموح — دايم" : row.status === "pending" ? "مستني" : row.status === "denied" ? "مرفوض" : "ملغي";
      top.appendChild(chip(label, kind));
      card.appendChild(top);
      card.appendChild(el("p", "row-meta", (row.provider || "") + (row.approved_at ? " · اتوافق " + fmtDate(row.approved_at) : " · اتبعت " + fmtDate(row.requested_at))));
      if (row.status === "approved") {
        var actions = el("div", "row-actions");
        var cancel = el("button", "btn danger small", "الغي الإذن");
        cancel.type = "button";
        cancel.addEventListener("click", function () { revokeGrant(row.id); });
        actions.appendChild(cancel);
        card.appendChild(actions);
      }
      box.appendChild(card);
    });
  }

  /* ---------- خزنة الفريق ---------- */
  function renderVault() {
    var card = $("vault-card");
    var isOwner = state && state.me && state.me.role === "owner";
    card.hidden = !isOwner;
    if (!isOwner) return;
    var box = $("vault");
    box.innerHTML = "";
    var rows = (state && state.vault) || [];
    setChip("vault-count", rows.length ? rows.length + " توكن" : "فاضية", "ghost");
    if (!rows.length) { box.appendChild(empty("لسه مفيش توكنات من الفريق.")); return; }

    rows.forEach(function (row) {
      var mine = state.me && row.owner_uid === state.me.uid;
      var item = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.provider_name + (row.label ? " · " + row.label : "")));
      top.appendChild(chip(row.status === "active" ? "شغال" : "ملغي", row.status === "active" ? "on" : "off"));
      item.appendChild(top);
      item.appendChild(el("p", "row-meta", (row.owner_email || "عضو") + " · " + (row.hint || "") + " · " + (row.uses || 0) + " نداء"));
      if (row.granted_to && row.granted_to.length) item.appendChild(el("p", "row-note", "مسموح بيه لـ: " + row.granted_to.join(" · ")));
      if (!mine && row.status === "active") {
        var actions = el("div", "row-actions");
        var ask = el("button", "btn small", "اطلب إذن استخدامه");
        ask.type = "button";
        ask.addEventListener("click", function () { requestToken(row.id, row.provider, row.label); });
        actions.appendChild(ask);
        item.appendChild(actions);
      }
      box.appendChild(item);
    });
  }

  /* ---------- الأعضاء ---------- */
  function renderMembers() {
    var card = $("members-card");
    var isOwner = state && state.me && state.me.role === "owner";
    var box = $("members");
    box.innerHTML = "";

    if (isOwner) {
      var form = el("form", "form inline");
      var nameInput = el("input");
      nameInput.type = "text";
      nameInput.placeholder = "اسم العضو";
      var phoneInput = el("input");
      phoneInput.type = "tel";
      phoneInput.dir = "ltr";
      phoneInput.placeholder = "01xxxxxxxxx";
      var addButton = el("button", "btn primary small", "ضيف عضو");
      addButton.type = "submit";
      form.appendChild(nameInput);
      form.appendChild(phoneInput);
      form.appendChild(addButton);
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        addMember(nameInput.value, phoneInput.value);
      });
      box.appendChild(form);
    }

    var rows = (state && state.members) || [];
    setChip("members-count", rows.length ? String(rows.length) : "مفيش", "ghost");
    if (!rows.length) {
      if (!isOwner) card.hidden = true;
      box.appendChild(empty(isOwner ? "لسه مفيش أعضاء. ضيف أول واحد من فوق." : "مفيش أعضاء."));
      return;
    }

    rows.forEach(function (row) {
      var item = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.name || row.email || row.uid));
      top.appendChild(chip(row.role === "owner" ? "صاحب المنصة" : "عضو", row.role === "owner" ? "solid" : "ghost"));
      item.appendChild(top);
      var meta = [];
      if (row.phone) meta.push(row.phone);
      if (row.email) meta.push(row.email);
      if (row.last_seen_at) meta.push("آخر دخول " + fmtDate(row.last_seen_at));
      item.appendChild(el("p", "row-meta", meta.join(" · ") || "—"));
      if (isOwner && row.role !== "owner") {
        var actions = el("div", "row-actions");
        var remove = el("button", "btn danger small", "شيله");
        remove.type = "button";
        remove.addEventListener("click", function () { removeMember(row.uid, row.name); });
        actions.appendChild(remove);
        item.appendChild(actions);
      }
      box.appendChild(item);
    });
  }

  /* ---------- المشاريع ---------- */
  function renderProjects() {
    var box = $("projects");
    box.innerHTML = "";
    var isOwner = state && state.me && state.me.role === "owner";
    var rows = (state && state.projects) || [];
    var levels = (state && state.levels) || [];

    if (isOwner) {
      var form = el("form", "form inline");
      var nameInput = el("input");
      nameInput.type = "text";
      nameInput.placeholder = "اسم المشروع";
      var select = el("select");
      levels.forEach(function (level) {
        var option = el("option", null, level.label);
        option.value = level.id;
        select.appendChild(option);
      });
      select.value = "private";
      var addButton = el("button", "btn primary small", "أنشئ مشروع");
      addButton.type = "submit";
      form.appendChild(nameInput);
      form.appendChild(select);
      form.appendChild(addButton);
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        createProject(nameInput.value, select.value);
      });
      box.appendChild(form);
    }

    setChip("projects-count", rows.length ? String(rows.length) : "مفيش", "ghost");
    if (!rows.length) { box.appendChild(empty("مفيش مشاريع ظاهرة لك.")); return; }

    rows.forEach(function (row) {
      var item = el("div", "row");
      var top = el("div", "row-top");
      top.appendChild(el("span", "row-name", row.name));
      var kind = row.level === "public" ? "on" : row.level === "internal" ? "wait" : "ghost";
      top.appendChild(chip(row.level_label, kind));
      item.appendChild(top);
      item.appendChild(el("p", "row-meta", "أعضاء بالاسم: " + (row.members_count || 0) + (row.mine ? " · انت جوّاه" : "")));

      if (isOwner) {
        var actions = el("div", "row-actions");
        var levelSelect = el("select", "select-small");
        levels.forEach(function (level) {
          var option = el("option", null, level.label);
          option.value = level.id;
          levelSelect.appendChild(option);
        });
        levelSelect.value = row.level;
        levelSelect.addEventListener("change", function () { setProjectLevel(row.id, levelSelect.value); });
        actions.appendChild(levelSelect);

        var membersButton = el("button", "btn small", "الأعضاء");
        membersButton.type = "button";
        membersButton.addEventListener("click", function () { toggleMembers(item, row); });
        actions.appendChild(membersButton);
        item.appendChild(actions);
      }
      box.appendChild(item);
    });
  }

  function toggleMembers(item, project) {
    var existing = item.querySelector(".members-picker");
    if (existing) { existing.remove(); return; }
    var picker = el("div", "members-picker");
    picker.appendChild(el("p", "row-meta", "المستوى «خاص» بيشوفه اللي متعلم عليه بس. «داخلي» كل الأعضاء. «عام» أي حد باللينك."));
    var chosen = {};
    ((state && state.members) || []).forEach(function (member) {
      if (member.role === "owner") return;
      var label = el("label", "check");
      var input = el("input");
      input.type = "checkbox";
      input.value = member.uid;
      input.addEventListener("change", function () { save(); });
      label.appendChild(input);
      label.appendChild(el("span", null, member.name || member.email || member.uid));
      picker.appendChild(label);
    });
    var saveButton = el("button", "btn small primary", "احفظ الأعضاء");
    saveButton.type = "button";
    function save() {
      var ids = Array.prototype.slice.call(picker.querySelectorAll("input[type=checkbox]"))
        .filter(function (box) { return box.checked; })
        .map(function (box) { return box.value; });
      setProjectMembers(project.id, ids);
    }
    saveButton.addEventListener("click", save);
    picker.appendChild(saveButton);
    item.appendChild(picker);
  }

  /* ---------- الاستهلاك ---------- */
  function renderUsage() {
    var box = $("usage");
    box.innerHTML = "";
    var usage = (state && state.usage) || {};
    var mine = usage.mine || { calls: 0, chars: 0 };
    setChip("usage-window", usage.window || "", "ghost");

    var summary = el("div", "row");
    var top = el("div", "row-top");
    top.appendChild(el("span", "row-name", "استهلاك توكناتي"));
    top.appendChild(chip((mine.calls || 0) + " نداء", "ghost"));
    summary.appendChild(top);
    summary.appendChild(el("p", "row-meta", "إجمالي " + (mine.chars || 0) + " حرف اتبعتوا ورجعوا · بيتحسب عليّا أنا"));
    box.appendChild(summary);

    var team = usage.team || [];
    if (team.length) {
      var teamRow = el("div", "row");
      teamRow.appendChild(el("p", "row-name", "استهلاك الفريق (على صاحب كل توكن)"));
      team.forEach(function (row) {
        teamRow.appendChild(el("p", "row-meta", (row.email || row.uid) + " · " + (row.calls || 0) + " نداء · " + (row.chars || 0) + " حرف"));
      });
      box.appendChild(teamRow);
    }
  }

  /* ---------- أفعال ---------- */
  async function load() {
    if (!bearer()) {
      $("banner").hidden = false;
      banner("محتاج تدخل الأول: جلسة المنصة، أو توكن وصول pk_…");
      return;
    }
    try {
      state = await api("/api/tokens");
      banner("");
      renderAll();
    } catch (error) {
      if (error.message === "no_session") {
        /* جلسة قديمة أو مش موجودة: بنوري خانة الدخول بتوكن الوصول، ومابنمسحش جلسة حد */
        if ($("login-box")) $("login-box").hidden = false;
        banner("محتاج تدخل: الزق توكن الوصول pk_… تحت، أو ادخل بحسابك من اللوحة الأول.", "err");
      } else {
        banner("مش قادر أجيب البيانات: " + error.message, "err");
      }
    }
  }

  function renderAll() {
    fillProviders();
    renderMe();
    renderDeviceForm();
    renderDevices();
    renderCalls();
    renderPlatform();
    renderMine();
    renderIncoming();
    renderOutgoing();
    renderVault();
    renderMembers();
    renderProjects();
    renderUsage();
  }

  async function addToken(provider, label, value) {
    banner("");
    try {
      await api("/api/tokens/register", { method: "POST", body: JSON.stringify({ provider: provider, label: label, value: value }) });
      toast("التوكن اتخزن واتختبر");
      $("add-value").value = "";
      $("add-label").value = "";
      await load();
    } catch (error) {
      banner("مش اتحفظ: " + error.message, "err");
    }
  }

  async function revokeToken(id) {
    try {
      await api("/api/tokens/revoke", { method: "POST", body: JSON.stringify({ token_id: id }) });
      toast("التوكن اتلغى، وأي إذن عليه وقف");
      await load();
    } catch (error) { banner("مش اتلغى: " + error.message, "err"); }
  }

  async function requestToken(tokenId, provider, label) {
    try {
      var res = await api("/api/tokens/request", { method: "POST", body: JSON.stringify({ token_id: tokenId, provider: provider, note: label || "" }) });
      toast(res.status === "approved" ? "الإذن موجود أصلاً" : "الطلب اتبعت لصاحب التوكن");
      await load();
    } catch (error) { banner("مش اتبعت: " + error.message, "err"); }
  }

  async function decide(grantId, action) {
    try {
      var res = await api("/api/tokens/" + action, { method: "POST", body: JSON.stringify({ grant_id: grantId }) });
      if (res && res.access_token) {
        showOnce(res.access_token, "التوكن الجديد لـ" + (res.grantee_email || "العضو") + " — هيظهر مرة واحدة");
        toast("تمت الموافقة الدايمة، والتوكن اتولّد");
      } else {
        toast("تم");
      }
      await load();
    } catch (error) { banner("مش تم: " + error.message, "err"); }
  }

  async function revokeGrant(grantId) {
    try {
      await api("/api/tokens/grant-revoke", { method: "POST", body: JSON.stringify({ grant_id: grantId }) });
      toast("الإذن اتلغى");
      await load();
    } catch (error) { banner("مش اتلغى: " + error.message, "err"); }
  }

  async function rotate() {
    try {
      var res = await api("/api/tokens/rotate", { method: "POST", body: JSON.stringify({}) });
      if (res && res.access_token) {
        try { localStorage.setItem(PERSONAL, res.access_token); } catch (e) {}
        showOnce(res.access_token, "توكنك الجديد — القديم اتلغى، والصفحة حفظت الجديد هنا");
      }
      await load();
    } catch (error) { banner("مش اتجدد: " + error.message, "err"); }
  }

  async function addMember(name, phone) {
    try {
      var res = await api("/api/tokens/member-add", { method: "POST", body: JSON.stringify({ name: name, phone: phone }) });
      if (res && res.access_token) showOnce(res.access_token, "توكن " + name + " — ابعتهوله، بيظهر مرة واحدة");
      toast("العضو اتضاف");
      await load();
    } catch (error) { banner("مش اتضاف: " + error.message, "err"); }
  }

  async function removeMember(uid, name) {
    try {
      await api("/api/tokens/member-remove", { method: "POST", body: JSON.stringify({ uid: uid }) });
      toast("اتشال: " + (name || uid));
      await load();
    } catch (error) { banner("مش اتشال: " + error.message, "err"); }
  }

  async function createProject(name, level) {
    try {
      await api("/api/tokens/projects", { method: "POST", body: JSON.stringify({ op: "create", name: name, level: level }) });
      toast("المشروع اتعمل");
      await load();
    } catch (error) { banner("مش اتعمل: " + error.message, "err"); }
  }

  async function setProjectLevel(id, level) {
    try {
      await api("/api/tokens/projects", { method: "POST", body: JSON.stringify({ op: "level", project_id: id, level: level }) });
      toast("المستوى اتغير");
      await load();
    } catch (error) { banner("مش اتغير: " + error.message, "err"); }
  }

  async function setProjectMembers(id, members) {
    try {
      await api("/api/tokens/projects", { method: "POST", body: JSON.stringify({ op: "members", project_id: id, members: members }) });
      toast("أعضاء المشروع اتحفظوا");
      await load();
    } catch (error) { banner("مش اتحفظوا: " + error.message, "err"); }
  }

  async function createDevice(label, days, scopes) {
    banner("");
    try {
      var res = await api("/api/tokens/device-new", {
        method: "POST",
        body: JSON.stringify({ label: label, days: Number(days), scopes: scopes }),
      });
      if (res && res.access_token) {
        showOnce(res.access_token, "توكن «" + (label || "الجهاز") + "» — هيظهر مرة واحدة بس، انسخه دلوقتي");
      }
      toast("التوكن اتولّد");
      $("device-label").value = "";
      await load();
    } catch (error) { banner("مش اتولّد: " + error.message, "err"); }
  }

  async function revokeDevice(id, label) {
    try {
      await api("/api/tokens/device-revoke", { method: "POST", body: JSON.stringify({ device_id: id }) });
      toast("التوكن اتشال: " + (label || id));
      await load();
    } catch (error) { banner("مش اتشال: " + error.message, "err"); }
  }

  function enterWithToken(value) {
    var token = String(value || "").trim();
    if (!/^pk_[A-Za-z0-9_-]{24,64}$/.test(token)) { banner("التوكن مش بالشكل الصح — لازم يبدأ بـ pk_", "err"); return; }
    try { localStorage.setItem(PERSONAL, token); } catch (e) {}
    $("login-box").hidden = true;
    banner("");
    load();
  }

  /* ---------- التركيب ---------- */
  function fillProviders() {
    var select = $("add-provider");
    var providers = (state && state.providers) || [];
    select.innerHTML = "";
    providers.forEach(function (provider) {
      var option = el("option", null, provider.name + (provider.model ? "" : " (خدمة)"));
      option.value = provider.id;
      select.appendChild(option);
    });
  }

  function init() {
    hideAllChips();
    $("add-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var provider = $("add-provider").value;
      addToken(provider, $("add-label").value, $("add-value").value);
    });
    $("rotate-btn").addEventListener("click", rotate);
    $("device-form").addEventListener("submit", function (event) {
      event.preventDefault();
      createDevice($("device-label").value.trim(), $("device-days").value, chosenScopes());
    });
    $("token-once-copy").addEventListener("click", function () {
      var value = $("token-once").getAttribute("data-token") || "";
      toast(copyText(value) ? "اتنسخ" : "انسخه بإيدك");
    });
    var loginForm = $("login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", function (event) {
        event.preventDefault();
        enterWithToken($("login-value").value);
      });
    }

    if (!bearer()) {
      if ($("login-box")) $("login-box").hidden = false;
      banner("دخل بتوكن الوصول pk_… أو بجلسة المنصة.");
      return;
    }
    load().catch(function () {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
