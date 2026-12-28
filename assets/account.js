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

  // رابط الصفحة نفسها — أي لينك من سوبابيز لازم يرجع هنا مش على أصل الدومين
  function sbPageUrl() {
    var path = location.pathname || "/";
    if (!/\/$/.test(path)) path = path.replace(/[^/]*$/, "");
    return location.origin + path;
  }

  function sbWithRedirect(path) {
    return path + (path.indexOf("?") === -1 ? "?" : "&") + "redirect_to=" + encodeURIComponent(sbPageUrl());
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
    var data = await sbFetch(sbWithRedirect("/auth/v1/signup"), { method: "POST", body: { email: email, password: password } });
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

  // ---------- لينك استعادة كلمة السر
  // سوبابيز بترجّع التوكن في الـhash بعد ما تأكد اللينك، فبناخده وبنمسحه من العنوان.
  function sbTakeHashSession() {
    var raw = String(location.hash || "").replace(/^#/, "");
    if (!raw || raw.indexOf("access_token=") === -1) return null;
    var params;
    try { params = new URLSearchParams(raw); } catch (e) { return null; }
    var token = params.get("access_token");
    if (!token) return null;
    var expiresIn = Number(params.get("expires_in") || 3600);
    var session = {
      access_token: token,
      refresh_token: params.get("refresh_token") || "",
      expires_at: Date.now() + (expiresIn - 60) * 1000,
      user: null
    };
    sbSaveSession(session);
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { location.hash = ""; }
    return { session: session, type: params.get("type") || "" };
  }

  async function sbSetPassword(password) {
    await sbEnsureSession();
    return await sbFetch("/auth/v1/user", { method: "PUT", body: { password: password } });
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
    if (window.YC && window.YC.fb) window.YC.fb.mirror("threads", threadKey(thread), row);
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
          if (window.YC && window.YC.fb) window.YC.fb.mirror("memory", "u_" + user.id + "_" + String(item.text || "").slice(0, 40), { user_id: user.id, text: item.text, kind: item.kind || "", source: item.source || "" });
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

  /* ---------- مفاتيح السيرفر عبر الـWorker (ciphertext بس) ----------
     الـWorker بينقل ويخزن الحزمة المشفّرة زي ما هي؛ مفيش فك تشفير على السيرفر. */
  var WORKER_API = "https://core.yy01035336255.workers.dev";

  function workerToken() {
    try {
      var sb = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (sb && sb.access_token) return String(sb.access_token);
    } catch (e) {}
    try {
      var au = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (au && au.token) return String(au.token);
    } catch (e) {}
    return "";
  }

  async function workerKeys(method, keys) {
    var token = workerToken();
    if (!token) return null;
    var headers = { "Authorization": "Bearer " + token };
    var init = { method: method, headers: headers };
    if (keys) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify({ keys: keys }); }
    try {
      var res = await fetch(WORKER_API + "/api/settings/keys", init);
      if (!res.ok) return null;
      return await res.json().catch(function () { return null; });
    } catch (e) { return null; }
  }

  /* المفاتيح على السيرفر بقت مشفّرة برمز الخزنة. الدالة دي بتفكها،
     ولو لقيت النسخة القديمة (نص مكشوف) بترجّعها زي ما هي عشان الترحيل. */
  async function plainSavedKeys(savedKeys) {
    if (!savedKeys) return null;
    if (savedKeys && savedKeys.enc) {
      try {
        var V = window.CoreVault;
        return (V && V.decryptJSON) ? await V.decryptJSON(savedKeys) : null;
      } catch (e) { return null; }
    }
    return savedKeys;
  }

  /* تطبيق المفاتيح المحفوظة على المتصفح — مكان واحد لـ Firebase وSupabase */
  function applySavedKeys(savedKeys) {
    var keyMap = { google: "core.key.google", groq: "core.key.groq", openrouter: "core.key.openrouter", deepseek: "core.key.deepseek", anthropic: "core.key.anthropic", cerebras: "core.key.cerebras", zai: "core.key.zai" };
    if (!savedKeys) return false;
    var changed = false;
    Object.keys(keyMap).forEach(function (name) {
      var value = savedKeys[name];
      if (value && String(value).length > 8 && store.get(keyMap[name], "") !== String(value)) {
        store.set(keyMap[name], String(value));
        store.set("core.prov.key." + (name === "google" ? "gemini" : name), String(value));
        if (name === "openrouter") store.set("core.key.openrouter_free", String(value));
        changed = true;
      }
    });
    if (changed) document.dispatchEvent(new CustomEvent("core:models-changed"));
    return changed;
  }

  async function sbPushSettings() {
    var user = sbUser();
    if (!user) return false;
    await sbEnsureSession();
    var provider = store.get(STORE.provider, DEFAULT_PROVIDER);
    var model = $("model") ? $("model").value : "";
    var tab = store.get("core.tab", "ai");
    /* Firebase الأول — وبنحافظ على أي مفاتيح تانية جوه data */
    if (window.YC && window.YC.fb && (window.YC_CONFIG || {}).backend === "firebase") {
      try {
        var fbRow = await window.YC.fb.getSettings(user.id);
        var fbData = Object.assign({}, (fbRow && fbRow.data) || {}, { provider: provider, model: model, tab: tab });
        await window.YC.fb.setSettings({ data: fbData, updated_at: new Date().toISOString() });
      } catch (fbError) { /* Firebase مش متاح — نكمل على Supabase */ }
    }
    // بنقرا الصف الأول وبنحافظ على أي مفاتيح تانية (زي تقدّم الأكاديمية)
    var existing = {};
    try {
      var rows = await sbFetch("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(user.id));
      existing = (Array.isArray(rows) && rows[0] && rows[0].data) || {};
    } catch (error) {}
    await sbFetch("/rest/v1/settings?on_conflict=user_id", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
      body: [{ user_id: user.id, data: Object.assign({}, existing, { provider: provider, model: model, tab: tab }), updated_at: new Date().toISOString() }]
    });
    return true;
  }

  async function sbPullAll() {
    var user = sbUser();
    if (!user) return { ok: false, reason: "no-session" };
    await sbEnsureSession();

    // مفاتيح المزوّدين: Firebase الأول، وبعده Supabase (الخطة البديلة)
    var fbKeysApplied = false;
    if (window.YC && window.YC.fb && (window.YC_CONFIG || {}).backend === "firebase") {
      try {
        /* القراءة من الـWorker الأول، ومفاتيح المستخدم مش بتعدي على أي فك على السيرفر */
        var keysPack = await workerKeys("GET");
        var fbKeys = (keysPack && keysPack.keys) || null;
        if (!fbKeys) {
          /* رجوع للقراءة القديمة لو الـWorker مش رادّ — مفيش فقدان بيانات */
          var fbSettings = await window.YC.fb.getSettings(user.id);
          fbKeys = (fbSettings && fbSettings.data && fbSettings.data.keys) || null;
        }
        fbKeysApplied = applySavedKeys(await plainSavedKeys(fbKeys));
        /* ترحيل: لو على السيرفر نسخة نص مكشوف، بنستبدلها بالمشفّرة */
        if (fbKeys && !fbKeys.enc && fbKeysApplied && window.CoreVault && window.CoreVault.encryptJSON) {
          try {
            var plainKeys = await plainSavedKeys(fbKeys);
            var encKeys = await window.CoreVault.encryptJSON(plainKeys);
            var checkKeys = encKeys ? await window.CoreVault.decryptJSON(encKeys) : null;
            if (encKeys && checkKeys && JSON.stringify(checkKeys) === JSON.stringify(plainKeys)) {
              await workerKeys("PUT", encKeys);
            }
          } catch (migError) { /* الترحيل مش حرج — بنكمّل */ }
        }
      } catch (fbError) { /* نرجع لـ Supabase */ }
    }
    // مفاتيح المزوّدين المحفوظة على السيرفر: تتحط في المتصفح من غير ما المستخدم يلزقها
    if (!fbKeysApplied) try {
      var keyRows = await sbFetch("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(user.id));
      var keyData = (Array.isArray(keyRows) && keyRows[0] && keyRows[0].data) || {};
      var savedKeys = await plainSavedKeys(keyData && keyData.keys ? keyData.keys : null);
      var keyMap = { google: "core.key.google", groq: "core.key.groq", openrouter: "core.key.openrouter", deepseek: "core.key.deepseek", anthropic: "core.key.anthropic", cerebras: "core.key.cerebras", zai: "core.key.zai" };
      if (savedKeys) {
        Object.keys(keyMap).forEach(function (name) {
          var value = savedKeys[name];
          if (value && String(value).length > 8) {
            store.set(keyMap[name], String(value));
            store.set("core.prov.key." + (name === "google" ? "gemini" : name), String(value));
            if (name === "openrouter") store.set("core.key.openrouter_free", String(value));
          }
        });
        document.dispatchEvent(new CustomEvent("core:models-changed"));
      }
    } catch (e) {}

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
          at: row.updated_at ? new Date(row.updated_at).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }) : "",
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
          at: row.created_at ? new Date(row.created_at).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }) : ""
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
    var passBtn = $("sb-save-pass");
    var fromLink = sbTakeHashSession();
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
        setStatus("مسجّل دخول: " + (user.email || "حسابك") + (last ? " · آخر مزامنة: " + new Date(last).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }) : ""), "ok");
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
      if (busy) return false;
      busy = true;
      setStatus(label + "…");
      var failure = "";
      try {
        await action();
      } catch (error) {
        var message = error && error.message ? error.message : "حصلت مشكلة.";
        if (/already registered|User already/i.test(message)) message = "الإيميل ده معمول بيه حساب بالفعل — دوس «دخول».";
        if (/Invalid login credentials/i.test(message)) message = "الإيميل أو كلمة السر غلط.";
        if (/Email not confirmed/i.test(message)) message = "الحساب محتاج تأكيد من الإيميل اللي وصلك.";
        if (/Password should be/i.test(message)) message = "كلمة السر قصيرة — ٦ حروف على الأقل.";
        if (/Failed to fetch|NetworkError|Load failed|network/i.test(message)) message = "مش قادر أوصل لسوبابيز — اتأكد من الاتصال بالنت وجرب تاني.";
        failure = message;
      }
      busy = false;
      refresh();
      // refresh() بيكتب حالة الدخول فوق الرسالة، فالخطأ لازم يتحط بعده عشان يفضل ظاهر
      if (failure) { setStatus(failure, "bad"); return false; }
      return true;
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
          await sbFetch(sbWithRedirect("/auth/v1/recover"), { method: "POST", body: { email: email } });
          setStatus("اتبعتلك رسالة فيها لينك تغيير كلمة السر على " + email + ". بص في السبام كمان.", "ok");
        }, "ببعتلك لينك");
      });
    }

    // وصل من لينك استعادة كلمة السر: بنجيب بيانات الحساب بالتوكن ونوري زر الحفظ
    if (fromLink) {
      if (passBtn) passBtn.hidden = false;
      sbFetch("/auth/v1/user").then(function (user) {
        var session = sbSession();
        if (session && user && user.id) { session.user = user; sbSaveSession(session); }
        refresh();
        if (passBtn) passBtn.hidden = false;
        if (fromLink.type === "recovery") {
          setStatus("لينك استعادة كلمة السر شغّال ✓ — اكتب كلمة السر الجديدة فوق واضغط «احفظ كلمة السر الجديدة».", "ok");
        } else {
          setStatus("دخلت من لينك سوبابيز ✓ — لو عايز تحدد كلمة سر، اكتبها فوق واحفظها.", "ok");
        }
      }).catch(function () {
        refresh();
        setStatus("لينك استعادة كلمة السر مش شغّال أو انتهت صلاحيته — اطلب لينك جديد من «نسيت كلمة السر».", "bad");
      });
    }

    if (passBtn) {
      passBtn.addEventListener("click", function () {
        var fresh = passEl ? passEl.value : "";
        if (!fresh || fresh.length < 6) { setStatus("كلمة السر الجديدة قصيرة — ٦ حروف على الأقل.", "bad"); return; }
        run(async function () {
          await sbSetPassword(fresh);
          if (passEl) passEl.value = "";
          await sbSignOut();
          if (passBtn) passBtn.hidden = true;
        }, "بحفظ كلمة السر").then(function (ok) {
          if (ok) setStatus("كلمة السر اتغيرت ✓ — سجّل دخولك بالإيميل وكلمة السر الجديدة.", "ok");
        });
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
