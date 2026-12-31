/* الأدوار — أدمن · مشرف · مستخدم
   الصفحة دي بتقرا وتكتب عن طريق /api/roles، والـWorker نفسه بيرفض
   أي حد مش أدمن. يعني حتى لو حد فتح الصفحة بإيده، الطلب بيترجع 403. */
(function () {
  var WORKER_API = "https://core.yy01035336255.workers.dev";
  var AR = { admin: "أدمن", supervisor: "مشرف", user: "مستخدم" };

  function $(id) { return document.getElementById(id); }

  function sessionToken() {
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    return "";
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  async function api(path, init) {
    var token = sessionToken();
    if (!token) throw new Error("no_session");
    var options = init || {};
    var headers = Object.assign({ Authorization: "Bearer " + token }, options.headers || {});
    if (options.body) headers["Content-Type"] = "application/json";
    var res = await fetch(WORKER_API + path, Object.assign({}, options, { headers: headers }));
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      var error = new Error((data && (data.message || data.error)) || ("http " + res.status));
      error.status = res.status;
      error.data = data;
      throw error;
    }
    return data || {};
  }

  function status(text, bad) {
    var box = $("roles-status");
    if (!box) return;
    box.textContent = text || "";
    box.style.color = bad ? "#b91c1c" : "";
  }

  function row(item) {
    var card = el("div", "service");
    var head = el("div", "service-top");
    var name = el("b", "", item.email || item.uid || "");
    name.setAttribute("dir", "ltr");
    var chip = el("span", "chip " + (item.role === "admin" ? "solid" : "ghost"), AR[item.role] || item.role);
    head.appendChild(name);
    head.appendChild(chip);
    card.appendChild(head);

    var actions = el("div", "row-actions");
    var select = document.createElement("select");
    ["user", "supervisor", "admin"].forEach(function (role) {
      var option = document.createElement("option");
      option.value = role;
      option.textContent = AR[role];
      if (role === item.role) option.selected = true;
      select.appendChild(option);
    });
    select.setAttribute("aria-label", "دور " + (item.email || item.uid));
    var save = el("button", "btn small", "احفظ الدور");
    save.type = "button";
    save.addEventListener("click", async function () {
      save.disabled = true;
      status("بيتحفظ…");
      try {
        await api("/api/roles", { method: "POST", body: JSON.stringify({ uid: item.uid, email: item.email, role: select.value }) });
        status("اتحفظ: " + (item.email || item.uid) + " → " + AR[select.value]);
        await render();
      } catch (error) {
        status("مش قادر أحفظ: " + (error.message || "خطأ") + " — لازم تكون أدمن.", true);
      }
      save.disabled = false;
    });
    actions.appendChild(select);
    actions.appendChild(save);
    card.appendChild(actions);
    return card;
  }

  async function render() {
    var box = $("roles-list");
    var chip = $("roles-chip");
    if (!box) return;
    try {
      var data = await api("/api/roles");
      var roles = (data && data.roles) || [];
      var invites = (data && data.invites) || [];
      var me = (data && data.me) || {};
      box.innerHTML = "";
      if (chip) chip.textContent = (me.role ? "دورك: " + (AR[me.role] || me.role) : "—");
      if (!roles.length && !invites.length) {
        box.appendChild(el("p", "hint", "لسه محدش له دور غيرك. اكتب إيميل الحساب تحت واختار دوره."));
      }
      roles.forEach(function (item) { box.appendChild(row(item)); });
      invites.forEach(function (item) {
        var card = el("div", "service");
        var head = el("div", "service-top");
        var name = el("b", "", item.email);
        name.setAttribute("dir", "ltr");
        head.appendChild(name);
        head.appendChild(el("span", "chip ghost", (AR[item.role] || item.role) + " — دعوة"));
        card.appendChild(head);
        box.appendChild(card);
      });
      var matrix = (data && data.matrix) || {};
      var list = $("roles-matrix");
      if (list) {
        list.innerHTML = "";
        ["admin", "supervisor", "user"].forEach(function (role) {
          var info = matrix[role] || {};
          var line = el("p", "meta");
          line.textContent = (info.ar || AR[role]) + ": " + (info.sees || "");
          list.appendChild(line);
        });
      }
    } catch (error) {
      box.innerHTML = "";
      box.appendChild(el("p", "hint", error.status === 403
        ? "الصفحة دي للأدمن بس — دورك الحالي مش مسموح له."
        : "محتاج تسجيل دخول على المنصة عشان تشوف الأدوار."));
      if (chip) chip.textContent = "—";
    }
  }

  function init() {
    var form = $("role-form");
    if (form) {
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        var email = String(($("role-email") || {}).value || "").trim().toLowerCase();
        var role = String(($("role-value") || {}).value || "user");
        if (!email || email.indexOf("@") === -1) { status("اكتب إيميل صحيح", true); return; }
        status("بيتحفظ…");
        try {
          await api("/api/roles", { method: "POST", body: JSON.stringify({ email: email, role: role }) });
          status("اتحفظ: " + email + " → " + (AR[role] || role) + " (بيتفعّل أول ما يدخل)");
          if ($("role-email")) $("role-email").value = "";
          await render();
        } catch (error) {
          status("مش قادر أحفظ: " + (error.message || "خطأ") + " — لازم تكون أدمن.", true);
        }
      });
    }
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
