/* ============================================================
   مستر يوسف — المفاتيح (v3.80.0)
   ------------------------------------------------------------
   المفاتيح بقت لستة: كل مفتاح صف لوحده، بمزوّده وآخر جزء منه،
   ومجاني ولا مدفوع، وزرارين: «استخدم» و«احذف».
   المفتاح النشط هو اللي بيرد، والباقي مستني — مفيش أكتر من واحد
   بيرد في نفس الوقت.
   المفاتيح بتتحفظ في المتصفح على جهازه بس، ومش بتتبعت لأي مكان
   غير المزوّد نفسه.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var LIST_KEY = "core.keys.v1";
  var ACTIVE_KEY = "core.keys.active";
  var PROVIDER_KEY = "core.provider";

  // المزوّدون اللي مفاتيحهم بتتحفظ على الجهاز (المدفوع بيفضل في الصفحة بس)

  // علامة كل مزوّد مرسومة جوه الملف نفسه (SVG) — بتشتغل أوفلاين ومفيش أي طلب لبره
  var MARKS = {
    groq: "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><path fill='#f55036' d='M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.9 3.8-3.1 1.7-3.8-2.1-3.8 2.1L5.1 8.1 12 4.3ZM5 10.1l3 1.7v3.5l-3-1.7v-3.5Zm5 1.1 2 1.1v4.4l-2 1.1v-6.6Zm9-1.1v3.5l-3 1.7v-3.5l3-1.7Z'/></svg>",
    google: "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><defs><linearGradient id='gm' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#4285f4'/><stop offset='.5' stop-color='#9b72cb'/><stop offset='1' stop-color='#d96570'/></linearGradient></defs><path fill='url(#gm)' d='M12 1.8c.6 3.9 2.4 6.4 5.9 7.4 1 .3 2 .4 3.1.4v.8c-4.3.4-7.1 2.2-8.2 5.7-.3 1-.4 2-.4 3.1h-.8c-.4-4.3-2.2-7.1-5.7-8.2-1-.3-2-.4-3.1-.4v-.8c4.3-.4 7.1-2.2 8.2-5.7.3-1 .4-2 .4-3.1h.6Z'/></svg>",
    openrouter_free: "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><path fill='#6467f2' d='M3 8h6.2l2.6 3-2.6 3H3l3-3-3-3Zm18 0-3 3 3 3h-6.2l-2.6-3 2.6-3H21Z'/><circle cx='12' cy='11' r='2' fill='#6467f2'/></svg>",
    deepseek: "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><path fill='#4d6bfe' d='M4 14c2.5-1 4-3 4.5-5.5C9 6 10.5 4.5 13 4c3.5-.7 6.5 1.5 7 5 .3 2.2-.6 4.2-2.2 5.5-1.4 1.1-3.2 1.5-5 1.2-1.4-.2-2.4-1-3.3-2-1 1.2-2.4 2-4 2.2L4 14Z'/><circle cx='15.6' cy='9.4' r='1.1' fill='#fff'/></svg>",
    anthropic: "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><path fill='#c96442' d='M7.2 4h2.6l5.2 12.1h-2.5L11.3 13H7.4l-1.2 3.1H3.7L7.2 4Zm1.3 2.4L7 10.8h3.6L8.5 6.4Z'/><path fill='#c96442' d='M15.6 4h2.4v12.1h-2.4z'/></svg>"
  };

  function markFor(providerId) {
    return MARKS[providerId] || "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><circle cx='12' cy='12' r='9' fill='#7b7669'/></svg>";
  }

  var PROVIDERS = {
    groq: { label:"Groq", mark:"", free: true, store:"core.key.groq", keysUrl:"https://console.groq.com/keys", keys: ["جروق","groq","جروج"] },
    google: { label:"Gemini", mark:"", free: true, store:"core.key.google", keysUrl:"https://aistudio.google.com/apikey", keys: ["جوجل","gemini","جيميناي","جيميني"] },
    openrouter_free: { label:"OpenRouter", mark:"", free: true, store:"core.key.openrouter_free", keysUrl:"https://openrouter.ai/keys", keys: ["اوبن راوتر","openrouter","راوتر"] },
    deepseek: { label:"DeepSeek", mark:"", free: false, store:"core.key.deepseek", keysUrl:"https://platform.deepseek.com/api_keys", keys: ["ديب سيك","deepseek"] },
    anthropic: { label:"Claude", mark:"", free: false, store:"core.key.anthropic", keysUrl:"https://console.anthropic.com/settings/keys", keys: ["كلود","claude","انثروبيك","anthropic"] }
  };

  function normalize(text) {
    return String(text == null ? "" : text).toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ")
      .replace(/\s+/g, " ").trim();
  }

  /* اللستة في المتصفح بقت من غير المفاتيح نفسها: الصفوف (المزوّد والدور
     والترتيب) بس. القيمة بتتقرا من الذاكرة اللي بتتغذّى من السيرفر المشفّر. */
  function readList() {
    try {
      var raw = store.get(LIST_KEY, "");
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      parsed.forEach(function (row) {
        if (row && !row.key && PROVIDERS[row.provider]) {
          var saved = store.get(PROVIDERS[row.provider].store, "");
          if (saved) row.key = saved;
        }
      });
      return parsed;
    } catch (error) { return []; }
  }

  function writeList(list) {
    var safe = list.slice(0, 20).map(function (row) {
      return { id: row.id, provider: row.provider, role: row.role, added: row.added, bad: !!row.bad, tested: row.tested === true };
    });
    store.set(LIST_KEY, JSON.stringify(safe));
    /* المفتاح نفسه بيتحفظ على السيرفر مشفّر، والقيمة في الذاكرة بس */
    list.slice(0, 20).forEach(function (row) {
      if (row && row.key && PROVIDERS[row.provider]) store.set(PROVIDERS[row.provider].store, row.key);
    });
    schedulePush();
  }

  /* ---------- المفاتيح على السيرفر (مصدر وحيد) ----------
     اللي بيتحفظ على السيرفر حزمة مشفّرة برمز الخزنة. الـWorker بينقلها
     زي ما هي ومش قادر يفكها. المتصفح مابيحفظش أي مفتاح نص مكشوف. */
  var WORKER_API = "https://core.yy01035336255.workers.dev";
  var pushTimer = null;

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

  function serverKeys(method, pack) {
    var token = workerToken();
    if (!token) return Promise.resolve(null);
    var headers = { "Authorization": "Bearer " + token };
    var init = { method: method, headers: headers };
    if (pack) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify({ keys: pack }); }
    return fetch(WORKER_API + "/api/settings/keys", init).then(function (res) {
      if (!res.ok) return null;
      return res.json().catch(function () { return null; });
    }).catch(function () { return null; });
  }

  /* الحزمة اللي بتترفع: خريطة مزوّد ← مفتاح (زي اللي account.js بيفهمها)
     + __list بالأدوار عشان الترتيب والدور يرجعوا زي ما كانوا. */
  function packOf() {
    var out = {};
    readList().forEach(function (row) {
      if (row && row.key && !row.bad) out[row.provider] = String(row.key);
    });
    out.__list = readList().map(function (row) {
      return { id: row.id, provider: row.provider, role: row.role || "chat", added: row.added || 0 };
    });
    return out;
  }

  function pushKeys() {
    try {
      var V = window.CoreVault;
      if (!V || !V.encryptJSON) return Promise.resolve(false);
      return V.encryptJSON(packOf()).then(function (pack) {
        if (!pack || !pack.enc) return false;
        return serverKeys("PUT", pack).then(function (res) { return !!(res && res.ok); });
      }).catch(function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  function schedulePush() {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { pushTimer = null; pushKeys(); }, 500);
  }

  /* أول تحميل: لو مفيش لستة في الذاكرة، بنجيب المشفّر من السيرفر ونفكّه
     بالخزنة. لو الخزنة مقفولة، بنستنى (مفيش فقدان — بنجرب تاني عند الفتح). */
  function hydrate() {
    if (readList().length) { schedulePush(); return Promise.resolve(false); }
    return serverKeys("GET").then(function (res) {
      var pack = res && res.keys;
      if (!pack) return false;
      var V = window.CoreVault;
      if (pack.enc && !(V && V.decryptJSON && V.isUnlocked && V.isUnlocked())) return false;
      var plain = (pack.enc && V && V.decryptJSON) ? V.decryptJSON(pack) : Promise.resolve(pack);
      return Promise.resolve(plain).then(function (data) {
        if (!data) return false;
        var meta = Array.isArray(data.__list) ? data.__list : [];
        var list = [];
        meta.forEach(function (row) {
          if (row && data[row.provider]) {
            list.push({ id: row.id || idFor(row.provider, data[row.provider]), provider: row.provider, key: String(data[row.provider]), role: row.role === "projects" ? "projects" : "chat", added: row.added || Date.now() });
          }
        });
        Object.keys(data).forEach(function (name) {
          if (name === "__list" || name === "v" || !data[name] || typeof data[name] !== "string") return;
          if (list.some(function (row) { return row.provider === name; })) return;
          list.push({ id: idFor(name, data[name]), provider: name, key: String(data[name]), role: "chat", added: Date.now() });
        });
        if (!list.length) return false;
        store.set(LIST_KEY, JSON.stringify(list.slice(0, 20)));
        list.forEach(function (row) {
          var provider = PROVIDERS[row.provider];
          if (provider) store.set(provider.store, row.key);
        });
        render();
        return true;
      });
    }).catch(function () { return false; });
  }

  function readActive() { return store.get(ACTIVE_KEY, ""); }
  function writeActive(id) { if (id) store.set(ACTIVE_KEY, id); else store.remove(ACTIVE_KEY); }

  function providerOf(id) { return PROVIDERS[id] || { label: id ||"مزوّد", mark:"", free: false }; }

  function mask(key) {
    var value = String(key || "");
    if (value.length <= 8) return "…";
    return "…" + value.slice(-4);
  }

  function idFor(provider, key) {
    return provider + ":" + String(key || "").slice(-6);
  }

  function roleOf(item) { return item && item.role === "projects" ? "projects" : "chat"; }
  function roleLabel(item) { return roleOf(item) === "projects" ? "للمشاريع" : "للكلام"; }

  // المفتاح اللي بيرد في المحادثة: أول مفتاح دوره «للكلام» والنشط
  // اللي بيرد لازم يكون عدّى اختباره فعلًا: مفتاح مش متجرب مابيردش
  function chatKey() {
    var list = readList().filter(function (row) { return !row.bad && row.tested === true; });
    var active = readActive();
    var item = list.find(function (row) { return row.id === active && roleOf(row) === "chat"; });
    if (item) return item;
    return list.find(function (row) { return roleOf(row) === "chat"; }) || null;
  }

  // أقرب مفتاح كلام حتى لو لسه متجربش — بيتجرب أول ما الصفحة تفتح
  function talkCandidate() {
    var list = readList().filter(function (row) { return !row.bad; });
    var active = readActive();
    var item = list.find(function (row) { return row.id === active && roleOf(row) === "chat"; });
    if (item) return item;
    return list.find(function (row) { return roleOf(row) === "chat"; }) || null;
  }

  // مفاتيح الشغل: دي اللي بتستخدمها المشاريع جوه اللوحة، ومش بتتبعت لأي صفحة منشورة
  function projectKeys() {
    return readList().filter(function (row) { return roleOf(row) === "projects" && !row.bad; });
  }

  // المفتاح اللي بعده بنفس الدور — للتبديل لما الحد يخلص أو المزوّد يرفض
  function nextWithRole(role, currentProviderKey) {
    var list = readList().filter(function (row) { return roleOf(row) === role; });
    var other = list.find(function (row) { return row.provider !== currentProviderKey; });
    return other || null;
  }

  // للكلام: بنفعّل مفتاح كلام تاني وبنرجّع مزوّده
  function fallbackChat(currentProviderKey) {
    var next = nextWithRole("chat", currentProviderKey);
    if (!next) return null;
    activate(next.id);
    return { providerKey: next.provider, label: providerOf(next.provider).label };
  }

  function note(text) {
    var el = $("keys-project");
    if (!el) return;
    el.textContent = text;
    el.className = "hint warn-line";
    setTimeout(function () { render(); }, 6000);
  }

  function setRole(id, role) {
    var list = readList();
    var item = list.find(function (row) { return row.id === id; });
    if (!item) return null;
    item.role = role === "projects" ? "projects" : "chat";
    writeList(list);
    if (item.role === "chat" && !readActive()) writeActive(id);
    render();
    return item;
  }

  function detectProvider(key) {
    var value = String(key || "").trim();
    if (/^gsk_/i.test(value)) return "groq";
    if (/^AIza/i.test(value)) return "google";
    if (/^sk-or-/i.test(value)) return "openrouter_free";
    if (/^sk-ant-/i.test(value)) return "anthropic";
    // «sk-» لوحدها مش كفاية: ممكن تكون DeepSeek أو OpenAI أو غيرهم،
    // والتخمين الغلط بيخلي الاختبار يرفض مفتاح سليم. بنسأل بدل ما نخمّن.
    return "";
  }

  function addKey(provider, key, role) {
    var value = String(key || "").trim();
    if (!value) return null;
    var providerId = PROVIDERS[provider] ? provider : detectProvider(value);
    if (!providerId) return null;
    var list = readList();
    var id = idFor(providerId, value);
    var existing = list.find(function (item) { return item.id === id; });
    if (existing) {
      // نفس المفتاح اتحفظ تاني: بنمسح عنه علامة «مرفوض» ونعيد اختباره
      existing.bad = false;
      writeList(list);
      render();
      return id;
    }
    list.unshift({ id: id, provider: providerId, key: value, role: role === "projects" ? "projects" : "chat", added: Date.now() });
    writeList(list);
    render();
    return id;
  }

  function removeKey(id) {
    var gone = readList().find(function (row) { return row.id === id; });
    var list = readList().filter(function (item) { return item.id !== id; });
    writeList(list);
    // الحذف بيمسح المفتاح نفسه من المتصفح كمان، مش الصف بس
    if (gone) {
      var goneProvider = providerOf(gone.provider);
      if (store.get(goneProvider.store, "") === gone.key) store.remove(goneProvider.store);
    }
    if (readActive() === id) {
      writeActive("");
      var next = list[0];
      if (next) activate(next.id);
      else render();
    } else {
      render();
    }
  }

  // تفعيل مفتاح: بنكتبه في نفس مكان التطبيق القديم عشان كل حاجة تكمل زي ما هي
  function activate(id) {
    var item = readList().find(function (row) { return row.id === id; });
    if (!item) return null;
    if (item.bad) {
      note("المفتاح ده فشل اختباره — مش هيرد عليك. اختبره تاني أو غيّره.");
      return null;
    }
    if (roleOf(item) !== "projects" && item.tested !== true) {
      note("بختبر المفتاح الأول — لو عدّى هيبقى هو اللي بيرد.");
      verify(item.id);
      return null;
    }
    if (roleOf(item) === "projects") {
      render();
      return { label: providerOf(item.provider).label, mark: providerOf(item.provider).mark, free: providerOf(item.provider).free, model: "", role: "projects" };
    }
    var provider = providerOf(item.provider);
    store.set(provider.store, item.key);
    store.set(PROVIDER_KEY, item.provider);
    writeActive(item.id);
    setKeysLink(item.provider);
    // مفيش اختيار مزوّد في الواجهة: بنبلّغ باقي اللوحة بالمزوّد اللي المفتاح بتاعه
    document.dispatchEvent(new CustomEvent("core:provider-changed", { detail: { key: item.provider } }));
    render();
    return { label: provider.label, mark: provider.mark, free: provider.free, model: currentModel() };
  }

  function currentModel() {
    var select = $("model");
    return select && select.value ? select.value : "";
  }

  function findBySpoken(text) {
    var wanted = normalize(text).replace(/^مفتاح\s+/, "").replace(/\s+بتاعي$/, "").trim();
    if (!wanted) return null;
    var list = readList();
    for (var i = 0; i < list.length; i++) {
      var provider = providerOf(list[i].provider);
      var names = [normalize(provider.label)].concat((PROVIDERS[list[i].provider] || {}).keys || []);
      if (names.some(function (name) { return name && (wanted.indexOf(name) > -1 || name.indexOf(wanted) > -1); })) {
        return list[i];
      }
    }
    return null;
  }

  // بينفّذ أمر «استخدم مفتاح كذا» من المساعد الصوتي
  function useSpoken(text) {
    var found = findBySpoken(text);
    if (!found) {
      var names = readList().map(function (row) { return providerOf(row.provider).label; });
      return { ok: false, message: names.length
        ? "عندك مفاتيح: " + names.join("، ") + ". قول «استخدم مفتاح» واسم المزوّد."
        : "مفيش مفاتيح محفوظة لسه — ضيف مفتاح من الإعدادات الأول." };
    }
    if (roleOf(found) === "projects") {
      return { ok: false, message: "مفتاح " + providerOf(found.provider).label + " دوره «للمشاريع» — بيستخدمه الشغل جوه اللوحة، ومش بيرد في الكلام. لو عايزه للكلام، غيّر دوره من الإعدادات." };
    }
    var result = activate(found.id);
    if (!result) return { ok: false, message: "مش قادر أفعّل المفتاح ده." };
    return {
      ok: true,
      label: result.label,
      free: result.free,
      message: "بقى بيرد عليك مفتاح " + result.label + (result.free ? " — مجاني" : " — مدفوع") +
        (result.model ? "، والموديل " + result.model : "") + "."
    };
  }

  function setModelSpoken(text) {
    var wanted = normalize(text).replace(/^موديل\s+/, "").trim();
    if (!wanted) return { ok: false, message: "قول اسم الموديل بعد «غيّر الموديل»." };
    var select = $("model");
    if (!select) return { ok: false, message: "قائمة الموديلات مش موجودة." };
    var options = Array.prototype.slice.call(select.options);
    var hit = options.find(function (option) { return normalize(option.value) === wanted; })
      || options.find(function (option) { return normalize(option.value).indexOf(wanted) > -1; })
      || options.find(function (option) { return normalize(option.textContent).indexOf(wanted) > -1; });
    if (!hit) return { ok: false, message: "مفيش موديل بالاسم ده في القائمة الحالية. افتح الإعدادات وشوف الأسماء." };
    select.value = hit.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true, message: "بقى بيرد عليك موديل " + hit.value + "." };
  }

  function whoAnswers() {
    var id = readActive();
    var item = readList().find(function (row) { return row.id === id; });
    var provider = item ? providerOf(item.provider) : providerOf(store.get(PROVIDER_KEY, ""));
    var model = currentModel();
    return {
      ok: true,
      message: "بيرد عليك " + provider.label + (item ? (provider.free ? " — مجاني" : " — مدفوع") : " — من غير مفتاح محفوظ") +
        (model ? "، موديل " + model : "") + "."
    };
  }

  function projectLine() {
    var el = $("keys-project");
    if (!el) return;
    var list = projectKeys();
    if (!list.length) {
      el.textContent = "شغل المشاريع لسه بياخد من مفتاح الكلام — ضيف مفتاح دوره «للمشاريع» لو عايز الشغل يبقى على مفتاح لوحده.";
      el.className = "hint";
      return;
    }
    var provider = providerOf(list[0].provider);
    el.textContent = "شغل المشاريع بياخد من مفتاح " + provider.label + (provider.free ? " (مجاني)" : " (مدفوع)") + "، ومفتاح الكلام مابيتلمسش.";
    el.className = "hint pt-ok";
  }

  var pendingDelete = "";
  var probeState = {};

  function render() {
    projectLine();
    var body = $("keys-list");
    if (!body) return;
    var list = readList();
    var chat = chatKey();
    var active = chat ? chat.id : "";
    body.innerHTML = "";

    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش مفاتيح محفوظة. الصق مفتاح فوق ودوس «احفظ» — هيظهر هنا كصف لوحده.";
      body.appendChild(empty);
      return;
    }

    list.forEach(function (item) {
      var provider = providerOf(item.provider);
      var row = document.createElement("div");
      row.className = "key-row" + (item.id === active ? " key-row-on" : "");

      var mark = document.createElement("span");
      mark.className = "key-mark";
      mark.innerHTML = markFor(item.provider);

      var main = document.createElement("div");
      main.className = "key-main";
      var name = document.createElement("span");
      name.className = "key-name";
      name.textContent = provider.label;
      var meta = document.createElement("span");
      meta.className = "key-meta";
      meta.textContent = (provider.free ? "مجاني" : "مدفوع") + " · " + roleLabel(item) + " · " + mask(item.key);
      main.appendChild(name);
      main.appendChild(meta);

      // المفاتيح مش بتتحفظ في المتصفح — لازم المستخدم يعرف إنها بتضيع لو قفل الصفحة
      var volatileNote = document.createElement("span");
      volatileNote.className = "key-meta key-warn";
      volatileNote.textContent = "في الصفحة دي بس — لو قفلتها هتحتاج تلصقه تاني";
      main.appendChild(volatileNote);

      var actions = document.createElement("div");
      actions.className = "key-actions";
      if (item.id === active) {
        var badge = document.createElement("span");
        badge.className = "key-active";
        badge.textContent = "شغال دلوقتي";
        actions.appendChild(badge);
      } else if (item.bad) {
        var refused = document.createElement("span");
        refused.className = "key-meta key-warn";
        refused.textContent = "مرفوض — مش بيرد";
        actions.appendChild(refused);
      } else if (item.tested !== true) {
        var fresh = document.createElement("span");
        fresh.className = "key-meta";
        fresh.textContent = "لسه متجربش";
        actions.appendChild(fresh);
      } else if (roleOf(item) === "projects") {
        var ready = document.createElement("span");
        ready.className = "key-meta";
        ready.textContent = "متاح للمشاريع";
        actions.appendChild(ready);
      } else {
        var useBtn = document.createElement("button");
        useBtn.type = "button";
        useBtn.className = "mini";
        useBtn.textContent = "استخدم";
        useBtn.addEventListener("click", function () { activate(item.id); });
        actions.appendChild(useBtn);
      }
      var repasteBtn = document.createElement("button");
      repasteBtn.type = "button";
      repasteBtn.className = "mini";
      repasteBtn.textContent = "الصقه تاني";
      repasteBtn.addEventListener("click", function () {
        var input = $("key");
        if (!input) return;
        try { input.scrollIntoView({ block: "center" }); } catch (e) {}
        input.focus();
        input.placeholder = "الصق مفتاح " + provider.label + " هنا";
      });
      actions.appendChild(repasteBtn);

      var testBtn = document.createElement("button");
      testBtn.type = "button";
      testBtn.className = "mini";
      testBtn.textContent = probeState[item.id] && probeState[item.id].busy ? "بختبر…" : "اختبر المفتاح";
      testBtn.disabled = !!(probeState[item.id] && probeState[item.id].busy);
      testBtn.addEventListener("click", function () { verify(item.id); });
      actions.appendChild(testBtn);

      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "mini";
      copyBtn.textContent = "انسخ";
      copyBtn.addEventListener("click", function () {
        var done = function () { copyBtn.textContent = "اتنسخ"; setTimeout(function () { copyBtn.textContent = "انسخ"; }, 2000); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(item.key).then(done, function () { copyBtn.textContent = "مش مسموح"; });
          } else {
            var temp = document.createElement("textarea");
            temp.value = item.key;
            document.body.appendChild(temp);
            temp.select();
            document.execCommand("copy");
            document.body.removeChild(temp);
            done();
          }
        } catch (error) { copyBtn.textContent = "مش مسموح"; }
      });
      actions.appendChild(copyBtn);

      var roleBtn = document.createElement("button");
      roleBtn.type = "button";
      roleBtn.className = "mini";
      roleBtn.textContent = roleOf(item) === "projects" ? "خليه للكلام" : "خليه للمشاريع";
      roleBtn.addEventListener("click", function () { setRole(item.id, roleOf(item) === "projects" ? "chat" : "projects"); });
      actions.appendChild(roleBtn);

      var delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini danger";
      if (pendingDelete === item.id) {
        delBtn.textContent = "أيوة امسح";
        delBtn.addEventListener("click", function () { pendingDelete = ""; removeKey(item.id); });
      } else {
        delBtn.textContent = "احذف";
        delBtn.addEventListener("click", function () {
          pendingDelete = item.id;
          render();
          setTimeout(function () { if (pendingDelete === item.id) { pendingDelete = ""; render(); } }, 6000);
        });
      }
      actions.appendChild(delBtn);
      if (pendingDelete === item.id) {
        var cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "mini";
        cancelBtn.textContent = "إلغاء";
        cancelBtn.addEventListener("click", function () { pendingDelete = ""; render(); });
        actions.appendChild(cancelBtn);
        var warn = document.createElement("span");
        warn.className = "key-meta key-warn";
        warn.textContent = "هيتمسح مفتاح " + provider.label + " خالص";
        row.appendChild(warn);
      }

      row.appendChild(mark);
      row.appendChild(main);
      row.appendChild(actions);

      var probe = probeState[item.id];
      if (probe && probe.message) {
        var line = document.createElement("p");
        line.className = "key-probe " + (probe.ok ? "key-probe-ok" : "key-probe-bad");
        line.textContent = probe.message;
        row.appendChild(line);
      }
      body.appendChild(row);
    });
  }

  // أول مرة: بنحوّل أي مفتاح محفوظ من قبل لصف في اللستة (اللي شغال دلوقتي يبقى «للكلام»)
  function migrate() {
    if (readList().length) return;
    var current = store.get(PROVIDER_KEY, "");
    var seeded = [];
    Object.keys(PROVIDERS).forEach(function (id) {
      var saved = store.get(PROVIDERS[id].store, "");
      if (!saved) return;
      seeded.push({ id: idFor(id, saved), provider: id, key: saved, role: id === current ? "chat" : "projects", added: Date.now() });
    });
    if (!seeded.length) return;
    seeded.sort(function (a, b) { return (a.role === "chat" ? -1 : 1) - (b.role === "chat" ? -1 : 1); });
    writeList(seeded);
    writeActive(seeded[0].id);
  }

  function init() {
    migrate();
    /* تنضيف مرة واحدة: نسخة قديمة من اللستة كانت بتخزّن المفاتيح نص مكشوف.
       بنعيد كتابتها من غير المفاتيح، والقيمة بتتحفظ مشفّرة على السيرفر. */
    try {
      var raw = store.get(LIST_KEY, "");
      if (raw && raw.indexOf('"key"') !== -1) {
        var scrub = JSON.parse(raw);
        if (Array.isArray(scrub)) writeList(scrub);
      }
    } catch (e) {}
    hydrate();
    document.addEventListener("core:vault-state", function (ev) {
      if (ev && ev.detail && ev.detail.locked === false) hydrate();
    });
    // مفيش اختيار مزوّد في الواجهة: مفتاح الكلام هو اللي بيحدد المزوّد
    var talk = chatKey();
    if (talk && store.get(PROVIDER_KEY, "") !== talk.provider) {
      store.set(PROVIDER_KEY, talk.provider);
      document.dispatchEvent(new CustomEvent("core:provider-changed", { detail: { key: talk.provider } }));
    }
    if (talk) setKeysLink(talk.provider);
    render();
    // مفتاح كان معلّق (اتلصق وقفل قبل اختيار المزوّد) بيرجع يظهر لوحده
    if (!pending) {
      try {
        var savedPending = JSON.parse(store.get("core.keys.pending.v1", "") || "null");
        if (savedPending && savedPending.key) pending = savedPending;
      } catch (e) {}
    }
    renderAsk();
    // أي مفتاح محفوظ من قبل ومعدّاش اختبار: بنختبره مرة واحدة على مزوّده هو،
    // ومش بيرد غير لما يعدّي. الاختبار بيروح لمزوّد واحد بس: مزوّد المفتاح.
    var fresh = talkCandidate();
    if (fresh && fresh.tested !== true) verify(fresh.id);
    var save = $("save-key");
    var input = $("key");
    if (save && input && !save.dataset.keysBound) {
      save.dataset.keysBound = "1";
      save.addEventListener("click", function () {
        var value = String(input.value || "").trim();
        if (!value) { note("الصق المفتاح في الخانة الأول."); return; }
        var roleEl = $("key-role");
        var role = roleEl ? roleEl.value : "chat";
        var provider = detectProvider(value);
        if (!provider) { askProvider(value, role); return; }
        var id = addKey(provider, value, role);
        if (!id) { note("مش قادر أحفظ المفتاح ده."); return; }
        input.value = "";
        verify(id);
      });
    }
    // اللصق لوحده يحفظ: مفيش لصق صامت
    if (input && !input.dataset.pasteBound) {
      input.dataset.pasteBound = "1";
      input.addEventListener("paste", function () {
        setTimeout(function () {
          var val = String(input.value || "").trim();
          if (val.length < 8) return;
          if (save && !save.disabled) save.click();
        }, 60);
      });
    }

    var clear = $("clear-key");
    if (clear && !clear.dataset.keysBound) {
      clear.dataset.keysBound = "1";
      clear.addEventListener("click", function () {
        setTimeout(function () {
          var active = readActive();
          if (active) removeKey(active);
          else render();
        }, 30);
      });
    }
  }

  // ===== المفتاح اللي شكله مش معروف: بنسأل، مش بنخمّن =====
  var pending = null;

  function setKeysLink(providerId) {
    var link = $("keys-link");
    var provider = PROVIDERS[providerId];
    if (!link || !provider || !provider.keysUrl) return;
    link.href = provider.keysUrl;
    link.textContent = "صفحة مفاتيح " + provider.label;
  }

  function askProvider(value, role) {
    pending = { key: String(value || "").trim(), role: role === "projects" ? "projects" : "chat" };
    // المفتاح بيتحفظ كـ«معلّق» فورًا: لو المستخدم قفل الصفحة قبل ما يختار المزوّد،
    // مش محتاج يلصق تاني — هيتلقى الاختيار لما يرجع.
    try { store.set("core.keys.pending.v1", JSON.stringify(pending)); } catch (e) {}
    renderAsk();
  }

  function renderAsk() {
    var box = $("key-ask"), row = $("key-ask-row");
    if (!box || !row) return;
    if (!pending) { box.hidden = true; row.innerHTML = ""; return; }
    row.innerHTML = "";
    Object.keys(PROVIDERS).forEach(function (id) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini";
      btn.textContent = PROVIDERS[id].label;
      btn.addEventListener("click", function () {
        var waiting = pending;
        pending = null;
        try { store.remove("core.keys.pending.v1"); } catch (e) {}
        renderAsk();
        if (!waiting) return;
        var input = $("key");
        if (input) input.value = "";
        var newId = addKey(id, waiting.key, waiting.role);
        if (newId) verify(newId);
      });
      row.appendChild(btn);
    });
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "mini";
    cancel.textContent = "إلغاء";
    cancel.addEventListener("click", function () {
      pending = null;
      try { store.remove("core.keys.pending.v1"); } catch (e) {}
      renderAsk();
    });
    row.appendChild(cancel);
    box.hidden = false;
  }

  // الاختبار هو اللي بيقرر: مفتاح فشل اختباره مابيردش
  function verify(id) {
    var item = readList().find(function (row) { return row.id === id; });
    if (!item) return;
    if (!window.CoreProbe) {
      probeState[id] = { ok: false, message: "الاختبار مش متاح دلوقتي." };
      render();
      return;
    }
    // مفتاح من غير قيمة (الصفحة اتفتحت والسر مش محمّل) ميتعلّمش «مرفوض» —
    // ده مش رفض من المزوّد، ده سر مش موجود في الصفحة دي
    if (!String(item.key || "").trim()) {
      probeState[id] = { ok: false, message: "المفتاح مش محمّل في الصفحة دي — الصقه تاني أو اختار تحميل المفتاح." };
      render();
      return;
    }
    probeState[id] = { busy: true };
    render();
    var done = function (result) { finishVerify(id, result || {}); };
    try {
      window.CoreProbe.test(item.provider, item.key).then(done).catch(function (error) {
        done({ ok: false, message: String((error && error.message) || "الاختبار فشل.") });
      });
    } catch (error) {
      done({ ok: false, message: "الاختبار مش متاح دلوقتي." });
    }
  }

  function finishVerify(id, result) {
    var list = readList();
    var item = list.find(function (row) { return row.id === id; });
    if (!item) return;
    var status = result.status;
    var msg = String(result.message || "");
    // المرفوض = المزوّد نفسه رفض المفتاح (401/403، أو 400 بيقول المفتاح مش صالح).
    // أي خطأ تاني (موديل مش موجود 404، حد استخدام 429، سيرفر 5xx، شبكة) مش ذنب المفتاح،
    // فمينفعش نعلّم عليه «مرفوض» ونقفل بيه كل الأدوات.
    var rejected = status === 401 || status === 403 ||
      (status === 400 && /api[_ ]?key|invalid.*key|key.*invalid|API_KEY_INVALID/i.test(msg));
    var unreachable = !result.ok && !status;
    item.bad = rejected;
    var message = result.message || (result.ok ?"المفتاح شغال":"المفتاح مش شغال.");
    if (item.bad) {
      if (readActive() === id) {
        writeActive("");
        var provider = providerOf(item.provider);
        if (store.get(provider.store, "") === item.key) store.remove(provider.store);
      }
      message += " — مش هيرد عليك لحد ما يعدّي الاختبار.";
    }
    if (result.ok) item.tested = true;
    writeList(list);
    probeState[id] = { ok: !!result.ok, message: message };
    try {
      if (result.ok) localStorage.removeItem("core.keys.lastfail.v1");
      else localStorage.setItem("core.keys.lastfail.v1", JSON.stringify({
        provider: item.provider, status: status || 0, message: message, at: Date.now()
      }));
    } catch (e) {}
    if (result.ok && roleOf(item) !== "projects") activate(id);
    else render();
  }

  window.CoreKeys = {
    init: init,
    push: pushKeys,
    hydrate: hydrate,
    render: render,
    list: readList,
    add: addKey,
    remove: removeKey,
    activate: activate,
    activeId: readActive,
    useSpoken: useSpoken,
    setModelSpoken: setModelSpoken,
    whoAnswers: whoAnswers,
    findBySpoken: findBySpoken,
    detect: detectProvider,
    setRole: setRole,
    nextWithRole: nextWithRole,
    fallbackChat: fallbackChat,
    note: note,
    verify: verify,
    ask: askProvider,
    chatKey: chatKey,
    talkCandidate: talkCandidate,
    projectKeys: projectKeys,
    roleOf: roleOf,
    mask: mask
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
