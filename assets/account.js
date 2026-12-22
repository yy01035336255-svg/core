/* ============================================================
   مستر يوسف — الحساب والمزامنة (Supabase)
   بيتحمّل بعد assets/app.js، وبياخد الأدوات المشتركة من window.CoreBridge،
   وبيعرّض window.CoreSync عشان app.js يبعت إشارة المزامنة بعد أي حفظ.

   الأمان: RLS على كل جدول في سوبابيز، وكل صف مربوط بـ auth.uid().
   مفتاح النشر (publishable) بيتحفظ في المتصفح، مش في المستودع.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;
  var newId = B.newId;
  var loadThreads = B.loadThreads;
  var saveThreads = B.saveThreads;
  var loadMemory = B.loadMemory;
  var saveMemory = B.saveMemory;
  var MEMORY_KINDS = B.MEMORY_KINDS;
  var STORE = B.STORE;
  var DEFAULT_PROVIDER = B.DEFAULT_PROVIDER;

  /* ---------- ٦د) الحساب والمزامنة (Supabase) ----------
     تسجيل دخول بالإيميل، والمحادثات والذاكرة والإعدادات بتتزامن مع Supabase.
     الأمان في قاعدة البيانات نفسها: RLS على كل جدول، وكل صف مربوط بـ auth.uid()،
     فمحدش يقدر يقرا صفوف حد تاني حتى لو معاه المفتاح العام.
     مفتاح النشر (publishable) مش سر — الحماية بتيجي من RLS مش من المفتاح،
     وبرضه مابنحطوش في المستودع: بيتحفظ في المتصفح زي باقي المفاتيح.
  ------------------------------------- */

  var SB_STORE = { url: "core.sb.url", key: "core.sb.key", session: "core.sb.session", syncAt: "core.sb.sync" };
  var SB_DEFAULT_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  // مفتاح النشر (publishable): مش سر. سوبابيز بتصممه للنشر في المتصفح،
  // والحماية الحقيقية من RLS في قاعدة البيانات — كل صف مربوط بصاحب الحساب.
  // لو المشروع اتغير، بدّله من الإعدادات أو من هنا.
  var SB_PUBLIC_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";

  function sbConfig() {
    return {
      url: String(store.get(SB_STORE.url, "") || SB_DEFAULT_URL).replace(/\/+$/, ""),
      key: store.get(SB_STORE.key, "") || SB_PUBLIC_KEY
    };
  }

  function sbReady() {
    var config = sbConfig();
    return !!(config.url && config.key);
  }

  function sbSession() {
    try {
      var raw = store.get(SB_STORE.session, "");
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  function sbSaveSession(session) {
    if (!session) { store.remove(SB_STORE.session); return null; }
    store.set(SB_STORE.session, JSON.stringify(session));
    return session;
  }

  function sbUser() {
    var session = sbSession();
    return session && session.user ? session.user : null;
  }

  async function sbFetch(path, options) {
    var config = sbConfig();
    if (!config.key) throw new Error("مفيش مفتاح نشر لسوبابيز محفوظ في الإعدادات.");
    var session = sbSession();
    var headers = Object.assign({
      "apikey": config.key,
      "Authorization": "Bearer " + (session && session.access_token ? session.access_token : config.key),
      "Content-Type": "application/json"
    }, (options && options.headers) || {});
    var response = await fetch(config.url + path, {
      method: (options && options.method) || "GET",
      headers: headers,
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var text = "";
    try { text = await response.text(); } catch (e) {}
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!response.ok) {
      var message = (data && (data.msg || data.message || data.error_description || data.error)) || ("HTTP " + response.status);
      var error = new Error(message);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function sbSessionFrom(data) {
    if (!data || !data.access_token) return null;
    var expiresIn = Number(data.expires_in || 3600);
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (expiresIn - 60) * 1000,
      user: data.user || (sbSession() && sbSession().user) || null
    };
  }

  async function sbSignUp(email, password) {
    var data = await sbFetch("/auth/v1/signup", { method: "POST", body: { email: email, password: password } });
    var session = sbSessionFrom(data);
    if (session) sbSaveSession(session);
    return { session: session, needsConfirm: !session };
  }

  async function sbSignIn(email, password) {
    var data = await sbFetch("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email, password: password } });
    var session = sbSessionFrom(data);
    if (!session) throw new Error("الدخول رجع من غير جلسة. جرب تاني.");
    sbSaveSession(session);
    return session;
  }

  async function sbRefresh() {
    var session = sbSession();
    if (!session || !session.refresh_token) return null;
    try {
      var data = await sbFetch("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token } });
      var fresh = sbSessionFrom(data);
      if (fresh) { fresh.user = fresh.user || session.user; sbSaveSession(fresh); }
      return fresh;
    } catch (error) {
      if (error.status === 400 || error.status === 401) sbSaveSession(null);
      return null;
    }
  }

  async function sbEnsureSession() {
    var session = sbSession();
    if (!session) return null;
    if (session.expires_at && Date.now() > session.expires_at) return await sbRefresh();
    return session;
  }

  async function sbSignOut() {
    try { await sbFetch("/auth/v1/logout", { method: "POST" }); } catch (e) {}
    sbSaveSession(null);
    document.dispatchEvent(new CustomEvent("core:auth-changed"));
  }

  // ---------- المزامنة
  function threadKey(thread) {
    return thread.id || ("t" + (thread.at || Date.now()));
  }

  async function sbPushThread(thread) {
    var user = sbUser();
    if (!user || !thread) return false;
    await sbEnsureSession();
    var row = {
      user_id: user.id,
      thread_key: threadKey(thread),
      title: thread.title || "",
      model: thread.model || "",
      messages: thread.messages || [],
      updated_at: new Date().toISOString()
    };
    await sbFetch("/rest/v1/threads?on_conflict=user_id,thread_key", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
      body: [row]
    });
    return true;
  }

  async function sbPushMemory() {
    var user = sbUser();
    if (!user) return false;
    await sbEnsureSession();
    var facts = loadMemory().facts;
    // بنمسح اللي اتشال من عندنا، وبنعمل upsert للباقي
    await sbFetch("/rest/v1/memory?user_id=eq." + user.id, { method: "DELETE" });
    if (facts.length) {
      await sbFetch("/rest/v1/memory", {
        method: "POST",
        headers: { "Prefer": "return=minimal" },
        body: facts.map(function (item) {
          return {
            user_id: user.id,
            text: item.text,
            kind: item.kind || "fact",
            source: item.source || "",
            created_at: new Date().toISOString()
          };
        })
      });
    }
    return true;
  }

  async function sbPushSettings() {
    var user = sbUser();
    if (!user) return false;
    await sbEnsureSession();
    var provider = store.get(STORE.provider, DEFAULT_PROVIDER);
    var model = $("model") ? $("model").value : "";
    var tab = store.get("core.tab", "ai");
    await sbFetch("/rest/v1/settings?on_conflict=user_id", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
      body: [{ user_id: user.id, data: { provider: provider, model: model, tab: tab }, updated_at: new Date().toISOString() }]
    });
    return true;
  }

  async function sbPullAll() {
    var user = sbUser();
    if (!user) return { ok: false, reason: "no-session" };
    await sbEnsureSession();

    var remoteThreads = await sbFetch("/rest/v1/threads?select=thread_key,title,model,messages,updated_at&order=updated_at.desc&limit=50");
    var localThreads = loadThreads();
    var byKey = {};
    localThreads.forEach(function (item) { byKey[threadKey(item)] = item; });
    var added = 0;
    (remoteThreads || []).forEach(function (row) {
      var key = row.thread_key;
      var local = byKey[key];
      var remoteAt = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      var localAt = local && local.at ? new Date(local.at).getTime() : 0;
      if (!local) {
        byKey[key] = {
          id: key,
          title: row.title || "محادثة",
          model: row.model || "",
          at: row.updated_at ? new Date(row.updated_at).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }) : "",
          messages: Array.isArray(row.messages) ? row.messages : []
        };
        added += 1;
      } else if (remoteAt > localAt) {
        local.messages = Array.isArray(row.messages) ? row.messages : local.messages;
        local.title = row.title || local.title;
        byKey[key] = local;
        added += 1;
      }
    });
    var merged = Object.keys(byKey).map(function (key) { return byKey[key]; });
    merged.sort(function (a, b) { return (b.at || "").localeCompare(a.at || ""); });
    saveThreads(merged.slice(0, 30));

    var remoteMemory = await sbFetch("/rest/v1/memory?select=text,kind,source,created_at&order=created_at.desc&limit=200");
    if (Array.isArray(remoteMemory) && remoteMemory.length) {
      var memory = loadMemory();
      var seen = {};
      memory.facts.forEach(function (item) { seen[item.text] = true; });
      var before = memory.facts.length;
      remoteMemory.forEach(function (row) {
        if (!row || !row.text || seen[row.text]) return;
        memory.facts.push({
          id: newId("m"),
          text: row.text,
          kind: MEMORY_KINDS[row.kind] ? row.kind : "fact",
          source: row.source || "سوبابيز",
          at: row.created_at ? new Date(row.created_at).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }) : ""
        });
        seen[row.text] = true;
      });
      if (memory.facts.length !== before) saveMemory(memory);
    }

    store.set(SB_STORE.syncAt, new Date().toISOString());
    document.dispatchEvent(new CustomEvent("core:threads-changed"));
    return { ok: true, threads: merged.length, added: added };
  }

  // مزامنة هادية في الخلفية: مابتوقفش الواجهة ولا بتزعّق لو فشلت
  var sbSyncTimer = null;
  function sbQueueSync(kind, payload) {
    if (!sbUser()) return;
    clearTimeout(sbSyncTimer);
    sbSyncTimer = setTimeout(async function () {
      try {
        if (kind === "thread" && payload) await sbPushThread(payload);
        else if (kind === "memory") await sbPushMemory();
        else if (kind === "settings") await sbPushSettings();
      } catch (error) {
        console.warn("sync failed", kind, error && error.message);
      }
    }, 800);
  }

  // لوحة الحساب: تسجيل دخول بالإيميل + مزامنة مع سوبابيز
  function initAccountPanel() {
    var emailEl = $("sb-email"), passEl = $("sb-password");
    var inBtn = $("sb-signin"), upBtn = $("sb-signup"), outBtn = $("sb-signout");
    var statusEl = $("sb-status");
    var urlEl = $("sb-url"), keyEl = $("sb-key"), saveCfg = $("sb-save-config"), pullBtn = $("sb-pull");
    if (!emailEl || !inBtn) return;

    var busy = false;

    function setStatus(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (kind ? " " + kind : "");
    }

    function refresh() {
      var config = sbConfig();
      if (urlEl && !urlEl.value) urlEl.value = config.url || SB_DEFAULT_URL;
      if (keyEl && !keyEl.value) keyEl.value = config.key || "";
      var user = sbUser();
      if (user) {
        var last = store.get(SB_STORE.syncAt, "");
        setStatus("مسجّل دخول: " + (user.email || "حسابك") + (last ? " · آخر مزامنة: " + new Date(last).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }) : ""), "ok");
        if (outBtn) outBtn.hidden = false;
        if (inBtn) inBtn.textContent = "دخول";
      } else if (!config.key) {
        setStatus("لسه محتاج تحط رابط المشروع ومفتاح النشر تحت (مرة واحدة على كل جهاز).");
        if (outBtn) outBtn.hidden = true;
      } else {
        setStatus("مش مسجّل دخول. بياناتك المحلية شغالة عادي، والمزامنة بتبدأ أول ما تدخل.");
        if (outBtn) outBtn.hidden = true;
      }
    }

    function guard() {
      if (!sbReady()) {
        setStatus("حط رابط المشروع ومفتاح النشر الأول (تحت في «إعدادات سوبابيز»).", "bad");
        return false;
      }
      return true;
    }

    async function run(action, label) {
      if (busy) return;
      busy = true;
      setStatus(label + "…");
      try {
        await action();
      } catch (error) {
        var message = error && error.message ? error.message : "حصلت مشكلة.";
        if (/already registered|User already/i.test(message)) message = "الإيميل ده معمول بيه حساب بالفعل — دوس «دخول».";
        if (/Invalid login credentials/i.test(message)) message = "الإيميل أو كلمة السر غلط.";
        if (/Email not confirmed/i.test(message)) message = "الحساب محتاج تأكيد من الإيميل اللي وصلك.";
        if (/Password should be/i.test(message)) message = "كلمة السر قصيرة — ٦ حروف على الأقل.";
        setStatus(message, "bad");
      } finally {
        busy = false;
        refresh();
      }
    }

    if (saveCfg) {
      saveCfg.addEventListener("click", function () {
        var url = urlEl ? urlEl.value.trim() : "";
        var key = keyEl ? keyEl.value.trim() : "";
        if (!url || !key) { setStatus("محتاج الرابط والمفتاح الاتنين.", "bad"); return; }
        store.set(SB_STORE.url, url);
        store.set(SB_STORE.key, key);
        setStatus("اتحفظوا ✓", "ok");
        refresh();
      });
    }

    if (upBtn) {
      upBtn.addEventListener("click", function () {
        if (!guard()) return;
        var email = emailEl.value.trim();
        var password = passEl.value;
        if (!email || !password) { setStatus("اكتب الإيميل وكلمة السر الأول.", "bad"); return; }
        run(async function () {
          var result = await sbSignUp(email, password);
          if (result.needsConfirm) {
            setStatus("اتبعتلك رسالة تأكيد على " + email + ". أكّد الحساب وبعدين دوس «دخول».", "ok");
            return;
          }
          setStatus("اتعمل الحساب ودخلت ✓", "ok");
          document.dispatchEvent(new CustomEvent("core:auth-changed"));
          await sbPullAll();
        }, "بعمل حساب");
      });
    }

    if (inBtn) {
      inBtn.addEventListener("click", function () {
        if (!guard()) return;
        var email = emailEl.value.trim();
        var password = passEl.value;
        if (!email || !password) { setStatus("اكتب الإيميل وكلمة السر الأول.", "bad"); return; }
        run(async function () {
          await sbSignIn(email, password);
          passEl.value = "";
          setStatus("دخلت ✓ — بجيب بياناتك…", "ok");
          document.dispatchEvent(new CustomEvent("core:auth-changed"));
          var result = await sbPullAll();
          setStatus("دخلت ✓ — " + (result.threads || 0) + " محادثة وذاكرتك اتنزلوا.", "ok");
        }, "بدخل");
      });
    }

    if (outBtn) {
      outBtn.addEventListener("click", function () {
        run(async function () {
          await sbSignOut();
          setStatus("خرجت. بياناتك المحلية زي ما هي على الجهاز ده.");
        }, "بخرج");
      });
    }

    if (pullBtn) {
      pullBtn.addEventListener("click", function () {
        if (!guard()) return;
        if (!sbUser()) { setStatus("سجّل دخول الأول عشان تنزّل بياناتك.", "bad"); return; }
        run(async function () {
          var result = await sbPullAll();
          setStatus("اتنزّل: " + (result.threads || 0) + " محادثة.", "ok");
        }, "بنزّل بياناتك");
      });
    }

    var forgotBtn = $("sb-forgot");
    if (forgotBtn) {
      forgotBtn.addEventListener("click", function () {
        if (!guard()) return;
        var email = emailEl.value.trim();
        if (!email) { setStatus("اكتب الإيميل الأول، وبعدها دوس «نسيت كلمة السر».", "bad"); return; }
        run(async function () {
          await sbFetch("/auth/v1/recover", { method: "POST", body: { email: email } });
          setStatus("اتبعتلك رسالة فيها لينك تغيير كلمة السر على " + email + ". بص في السبام كمان.", "ok");
        }, "ببعتلك لينك");
      });
    }

    // أي تغيير في المزوّد أو الموديل بيترفع مع الإعدادات
    document.addEventListener("core:provider-changed", function () { sbQueueSync("settings"); });

    document.addEventListener("core:auth-changed", refresh);
    refresh();

    // أول ما الصفحة تفتح وهي مسجّلة: مزامنة هادية
    if (sbUser()) {
      sbEnsureSession().then(function (session) {
        if (!session) { refresh(); return; }
        var last = store.get(SB_STORE.syncAt, "");
        var stale = !last || (Date.now() - new Date(last).getTime()) > 10 * 60 * 1000;
        if (stale) sbPullAll().then(function () { refresh(); }).catch(function () {});
      });
    }
  }

  window.CoreSync = { queue: sbQueueSync };

  try { initAccountPanel(); } catch (error) { console.error("account panel failed", error); }
})();
