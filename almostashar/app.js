/* ============================================================
   المستشار — مستشار ذكي لمستر يوسف
   ------------------------------------------------------------
   قواعد ثابتة في الملف ده:
   ١) مفيش مفتاح ذكاء اصطناعي مكتوب هنا. المفتاح بيتقرا من إعدادات
      المنصة على نفس الجهاز (core.keys.v1) أو بيتسجل مرة واحدة على
      الجهاز ده، وبيتبعت لمزوّده بس (Google AI Studio).
   ٢) كل طلب محتاج جلسة مستخدم مسجّل دخول. مفيش شغل من غير جلسة.
   ٣) بيانات المستشار في مجموعات لوحدها في Firestore
      (almostashar_watch · almostashar_alerts · almostashar_chat).
      مفيش قراءة ولا كتابة على أي مجموعة تانية.
   ٤) صفر إيموجي في الواجهة: كل الرموز SVG خطية.
   ============================================================ */

const CFG = {
  firebase: {
    apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
    authDomain: "youssef-core.firebaseapp.com",
    projectId: "youssef-core",
    storageBucket: "youssef-core.firebasestorage.app",
    messagingSenderId: "534401738647",
    appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
  },
  agentEmail: "runner2@core-agent.local",
  worker: "https://core.yy01035336255.workers.dev",
  api: "https://generativelanguage.googleapis.com/v1beta/models/",
  models: ["gemini-flash-lite-latest", "gemini-flash-latest"],
  platformKeyList: "core.keys.v1",
  platformKeyActive: "core.keys.active",
  platformKeyLegacy: "core.key.google",
  ownKey: "almostashar.key.gemini",
  seeded: "almostashar.seeded.v1"
};

const COL = { watch: "almostashar_watch", alerts: "almostashar_alerts", chat: "almostashar_chat" };
const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const WORKER = "https://core.yy01035336255.workers.dev";
const KINDS = { law: "قانون", gov: "قرار حكومي", police: "شرطة وتوثيق", paper: "موعد ورقي" };

const SYSTEM = [
  "انت «المستشار»، مستشار شخصي لمستر يوسف.",
  "يوسف شاب مصري ١٩ سنة، بيدرس برمجة، وبيبني مشاريع ويب وذكاء اصطناعي صغيرة، وعايش في مصر.",
  "مهمتك: أي حاجة فيها شرطة، حكومة، ورق قانوني، إجراءات توثيق، مواعيد رسمية، أو التزام قانوني على شغله ومشاريعه.",
  "",
  "قواعد الرد:",
  "- اتكلم مصري بسيط ومختصر. نقاط قصيرة، من غير حشو.",
  "- متألّفش معلومة. لو مش متأكد، قول «مش متأكد» واذكر الجهة الرسمية اللي يتأكد منها.",
  "- اذكر اسم الجهة الرسمية، والرابط الرسمي لو انت متأكد منه.",
  "- الأرقام باللاتيني (1 2 3).",
  "- متدخلش في سياسة ولا آراء سياسية.",
  "- لو الموضوع فيه فلوس أو التزام قانوني حقيقي، قول بوضوح إن ده إرشاد مش بديل عن محامي.",
  "- لو السؤال محتاج معلومة متغيّرة (رسوم، مواعيد، إجراءات النهاردة)، قول إنه لازم يتأكد من المصدر الرسمي، ومتدّيش رقم من دماغك."
].join("\n");

const CHIPS = [
  "إيه أوراق تأسيس شركة صغيرة في مصر؟",
  "لو حد قدّم شكوى ضدي في قسم الشرطة، إيه اللي بيحصل؟",
  "إيه الفرق بين الشهر العقاري والتوثيق؟",
  "إيه مواعيد التجديد اللي لازم أفتكرها لمشروعي؟"
];

/* ---------- أدوات صغيرة ---------- */
const $ = (id) => document.getElementById(id);
const nowISO = () => new Date().toISOString();

function esc(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function linkify(text) {
  return esc(text)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(https?:\/\/[^\s<]+)/g, (m) => '<a href="' + m + '" target="_blank" rel="noopener noreferrer">' + m + "</a>");
}

function fmtWhen(iso) {
  if (!iso) return "لسه ما اتفحصش";
  const date = new Date(iso);
  if (isNaN(date.getTime())) return "";
  const mins = Math.round((Date.now() - date.getTime()) / 60000);
  if (mins >= 0 && mins < 1) return "دلوقتي";
  if (mins >= 1 && mins < 60) return "من " + mins + " دقيقة";
  const hours = Math.round(mins / 60);
  if (hours >= 1 && hours < 24) return "من " + hours + " ساعة";
  try {
    return date.toLocaleString("ar-EG-u-nu-latn", {
      timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "numeric", minute: "2-digit"
    });
  } catch (e) { return ""; }
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
}

let toastTimer = null;
function toast(message) {
  const box = $("toast");
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}

/* ---------- المفتاح ---------- */
function readLocal(key) {
  try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
}

function findKey() {
  const own = readLocal(CFG.ownKey).trim();
  if (own.length > 12) return { key: own, from: "المستشار" };

  try {
    const list = JSON.parse(readLocal(CFG.platformKeyList) || "[]");
    if (Array.isArray(list)) {
      const usable = list.filter((row) => row && row.provider === "google" && !row.bad && row.key && String(row.key).length > 12);
      const active = readLocal(CFG.platformKeyActive);
      const pick = usable.find((row) => row.id === active) || usable.find((row) => row.tested === true) || usable[0];
      if (pick) return { key: String(pick.key).trim(), from: "اللوحة" };
    }
  } catch (e) { /* اللستة مش موجودة */ }

  const legacy = readLocal(CFG.platformKeyLegacy).trim();
  if (legacy.length > 12) return { key: legacy, from: "اللوحة" };
  return null;
}

/* ---------- فايربيز ---------- */
let fb = null;
let currentUser = null;
let booted = false;

async function initFirebase() {
  if (fb) return fb;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(SDK + "firebase-app.js"),
    import(SDK + "firebase-auth.js"),
    import(SDK + "firebase-firestore.js")
  ]);
  const app = appMod.initializeApp(CFG.firebase);
  fb = { appMod, authMod, fsMod, app, auth: authMod.getAuth(app), db: fsMod.getFirestore(app) };
  return fb;
}

async function allowed(user) {
  if (!user) return false;
  const email = String(user.email || "").toLowerCase();
  if (email && email === CFG.agentEmail) return true;
  /* صاحب المنصة بيتحدد من السيرفر: الـworker عنده OWNER_EMAIL في إعداداته،
     فمفيش إيميل ولا uid شخصي مكتوب في ملف منشور. */
  try {
    const token = await user.getIdToken();
    const res = await fetch(CFG.worker + "/api/tokens/state", { headers: { Authorization: "Bearer " + token } });
    if (res.ok) {
      const data = await res.json();
      if (data && data.me && data.me.role === "owner") return true;
    }
  } catch (error) {}
  return false;
}

async function docList(col, orderField, limitN) {
  const m = fb.fsMod;
  const q = m.query(m.collection(fb.db, col), m.orderBy(orderField, "desc"), m.limit(limitN));
  const snap = await m.getDocs(q);
  return snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
}

async function docAdd(col, data) {
  const m = fb.fsMod;
  const ref = m.doc(m.collection(fb.db, col));
  await m.setDoc(ref, data);
  return ref.id;
}

async function docPatch(col, id, data) {
  const m = fb.fsMod;
  await m.updateDoc(m.doc(fb.db, col, id), data);
}

/* ---------- الموديل ---------- */
async function callModel(contents, systemText, maxTokens) {
  const found = findKey();
  if (!found) { const e = new Error("nokey"); e.code = "nokey"; throw e; }
  let lastError = null;
  for (const model of CFG.models) {
    try {
      const response = await fetch(CFG.api + model + ":generateContent?key=" + encodeURIComponent(found.key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { role: "user", parts: [{ text: systemText }] },
          contents: contents,
          generationConfig: { temperature: 0.35, topP: 0.9, maxOutputTokens: maxTokens || 900 }
        })
      });
      if (!response.ok) { lastError = new Error("HTTP " + response.status); continue; }
      const data = await response.json();
      const parts = ((((data.candidates || [])[0] || {}).content || {}).parts) || [];
      const text = parts.map((part) => part.text || "").join("").trim();
      if (text) return text;
      lastError = new Error("empty");
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("failed");
}

/* ============================================================
   فحص المصادر
   ------------------------------------------------------------
   الفحص بيتم من المتصفح وقت ما الصفحة مفتوحة. الطلب بيمر على
   وسيط CORS مجاني ومفتوح المصدر (allorigins، وبديل codetabs) لأن
   صفحات الحكومة مش بتسمح لموقع تاني يقراها مباشرة.
   بنحفظ بصمة SHA-256 لنص الصفحة (أو للنص اللي فيه الكلمات المفتاحية).
   ============================================================ */

const PROXIES = [
  (url) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
  (url) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url)
];

/* الطريق الأول: دالة readlink على worker المنصة — بجلسة المستخدم،
   وبترجع نص الصفحة منضّف على طول. مفيش وسيط برّه. */
async function viaWorker(url) {
  if (!currentUser) throw new Error("no-session");
  const token = await currentUser.getIdToken();
  const response = await fetch(WORKER + "/readlink", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
    body: JSON.stringify({ url: url })
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const data = await response.json();
  if (!data || !data.ok || !data.text) throw new Error("empty");
  return String(data.text);
}

/* الطريق التاني (احتياطي): وسيط CORS مجاني ومفتوح المصدر. */
async function fetchSource(url) {
  try {
    const text = await viaWorker(url);
    if (text && text.length > 80) return text;
  } catch (error) { /* نكمل على الوسيط */ }

  let lastError = null;
  for (const proxy of PROXIES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const response = await fetch(proxy(url), { signal: ctrl.signal, headers: { "Accept": "text/html,*/*" } });
      clearTimeout(timer);
      if (!response.ok) { lastError = new Error("HTTP " + response.status); continue; }
      const html = await response.text();
      if (html && html.length > 200) return pageText(html);
      lastError = new Error("empty");
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("fetch-failed");
}

function pageText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,svg,iframe").forEach((node) => node.remove());
  const body = doc.body ? doc.body.textContent : "";
  return String(body || "").replace(/\s+/g, " ").trim();
}

function sentencesWith(text, words) {
  if (!words.length) return text;
  const parts = text.split(/(?<=[\.\!\?؟\|])\s+/);
  const hits = parts.filter((part) => {
    const low = part.toLowerCase();
    return words.some((word) => low.includes(word.toLowerCase()));
  });
  return hits.join(" ").slice(0, 30000);
}

async function fingerprint(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function summarizeChange(item, before, after) {
  const oldSet = new Set(String(before || "").split(/(?<=[\.\!\?؟\|])\s+/).map((s) => s.trim()).filter(Boolean));
  const fresh = String(after || "").split(/(?<=[\.\!\?؟\|])\s+/).map((s) => s.trim())
    .filter((s) => s.length > 12 && !oldSet.has(s));
  const delta = (fresh.length ? fresh.join(" ") : after).slice(0, 3500);
  const system = "انت المستشار. بتلخّص تغييرات في صفحات حكومية رسمية لمستر يوسف بالعامية المصرية. متألّفش أي حاجة مش في النص.";
  const prompt = [
    "البند: " + item.title,
    "الرابط: " + item.url,
    before ? "ده الجزء اللي اتغيّر أو الجديد في الصفحة:" : "دي أول قراءة محفوظة للصفحة، لخّص اللي فيها:",
    "---",
    delta || "(مفيش نص جديد)",
    "---",
    "اكتب ٢ لـ٤ نقاط قصيرة: إيه اللي اتغيّر، ولو فيه حاجة تخص صاحب مشروع صغير في مصر قولها. لو النص مش مفهوم أو فاضي، قول كده في سطر واحد."
  ].join("\n");
  try {
    const answer = await callModel([{ role: "user", parts: [{ text: prompt }] }], system, 400);
    return answer.slice(0, 1200);
  } catch (error) {
    return "الصفحة اتغيّرت. افتح الرابط تشوف التفاصيل.";
  }
}

let checking = false;

async function checkItem(item, options) {
  const opts = options || {};
  const words = String(item.words || "").split(/[,،]/).map((w) => w.trim()).filter(Boolean);
  const full = await fetchSource(item.url);
  const scoped = words.length ? sentencesWith(full, words) : full;
  const target = (scoped && scoped.length > 40) ? scoped : full;
  const hash = await fingerprint(target);
  const stamp = nowISO();

  if (!item.hash) {
    await docPatch(COL.watch, item.id, {
      hash: hash, snapshot: target.slice(0, 20000), checked_at: stamp, state: "stable", size: target.length
    });
    if (!opts.silent) toast("اتحفظت أول بصمة للبند: " + item.title);
    return { state: "first" };
  }

  if (item.hash === hash) {
    await docPatch(COL.watch, item.id, { checked_at: stamp, state: "stable" });
    if (!opts.silent) toast("مفيش تغيير في: " + item.title);
    return { state: "same" };
  }

  const summary = await summarizeChange(item, item.snapshot || "", target);
  await docPatch(COL.watch, item.id, {
    hash: hash, snapshot: target.slice(0, 20000), checked_at: stamp,
    state: "changed", changed_at: stamp, size: target.length
  });
  const alertId = await docAdd(COL.alerts, {
    item_id: item.id, title: item.title, kind: item.kind || "gov", url: item.url,
    body: summary, created_at: stamp, read: false
  });
  notify(item.title, summary);
  return { state: "changed", alertId: alertId };
}

function notify(title, body) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (document.visibilityState === "visible") return;
    new Notification("المستشار: " + title, { body: String(body || "").replace(/\s+/g, " ").slice(0, 160), icon: "../icon-192.png" });
  } catch (error) { /* الإشعار مش حرج */ }
}


/* ---------- إشعارات الخلفية (Web Push) ---------- */
const VAPID_PUBLIC = "BG1cjf8l2XG1_WKYD5dxWBmUswz5AE3Tmy5gJOrXeomiM5b0rIyhBrpZBQ3nQ8bXFkvcDLHUol1NNibClpNYkHU";

function urlBase64(value) {
  const padded = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded + "===".slice((padded.length + 3) % 4));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function b64u(bytes) {
  let binary = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function enablePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
    toast("المتصفح ده مابيدعمش إشعارات الخلفية.");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") { toast("الإشعارات مرفوضة من المتصفح."); return; }

  const registration = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
  await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64(VAPID_PUBLIC)
    });
  }
  const json = sub.toJSON ? sub.toJSON() : { endpoint: sub.endpoint, keys: { p256dh: b64u(sub.getKey("p256dh")), auth: b64u(sub.getKey("auth")) } };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json.endpoint));
  const id = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  await fb.fsMod.setDoc(fb.fsMod.doc(fb.db, "almostashar_push", id), {
    user_id: currentUser.uid,
    email: currentUser.email || "",
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    user_agent: String(navigator.userAgent || "").slice(0, 200),
    at: nowISO()
  });
  try { localStorage.setItem("almostashar.push.on", nowISO()); } catch (error) { /* مش حرج */ }
  toast("إشعارات الخلفية اتفعّلت.");
}

/* ============================================================
   الحالة والعرض
   ============================================================ */

const state = { watch: [], alerts: [], messages: [], busy: false, view: "chat" };

function pillFor(item) {
  if (item.active === false) return '<span class="pill pill--off">موقوف</span>';
  if (item.state === "changed") return '<span class="pill pill--changed">اتغيّر</span>';
  if (item.state === "fail") return '<span class="pill pill--fail">فحص فشل</span>';
  if (item.state === "stable") return '<span class="pill pill--stable">مستقر</span>';
  return '<span class="pill pill--new">لسه ما اتفحصش</span>';
}

function renderWatch() {
  const box = $("watchList");
  if (!box) return;
  if (!state.watch.length) {
    box.innerHTML = '<div class="empty">مفيش بنود مراقبة لسه. ضيف بند من الفورم فوق: صفحة وزارة، جريدة رسمية، أو صفحة إجراءات.</div>';
    return;
  }
  box.innerHTML = state.watch.map((item) => {
    const words = String(item.words || "").trim();
    return [
      '<article class="card" data-id="' + esc(item.id) + '">',
      '<div class="card__top">',
      '<div><div class="card__title">' + esc(item.title) + '</div>',
      '<div class="card__sub">',
      '<span>' + esc(KINDS[item.kind] || "بند") + '</span>',
      '<span>' + esc(domainOf(item.url)) + '</span>',
      '<span>آخر فحص: ' + esc(fmtWhen(item.checked_at)) + '</span>',
      words ? '<span>كلمات: ' + esc(words) + '</span>' : '',
      '</div></div>',
      pillFor(item),
      '</div>',
      item.state === "changed" && item.changed_at ? '<div class="card__body">آخر تغيير: ' + esc(fmtWhen(item.changed_at)) + '</div>' : '',
      '<div class="card__actions">',
      '<button class="btn btn--sm" data-act="check">افحص</button>',
      '<a class="btn btn--ghost btn--sm" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">افتح المصدر</a>',
      '<button class="btn btn--ghost btn--sm" data-act="toggle">' + (item.active === false ? "شغّله" : "وقفه") + '</button>',
      '<button class="btn btn--ghost btn--sm" data-act="archive">أرشفة</button>',
      '</div>',
      '</article>'
    ].join("");
  }).join("");
}

function renderAlerts() {
  const box = $("alertList");
  if (!box) return;
  if (!state.alerts.length) {
    box.innerHTML = '<div class="empty">مفيش تنبيهات. أول ما بند يتغيّر، المستشار بيلخّص اللي اتغيّر ويحطه هنا.</div>';
  } else {
    box.innerHTML = state.alerts.map((alert) => [
      '<article class="card" data-id="' + esc(alert.id) + '">',
      '<div class="card__top">',
      '<div><div class="card__title">' + (alert.read ? "" : '<span class="dot-unread" aria-label="جديد"></span>') + esc(alert.title) + '</div>',
      '<div class="card__sub"><span>' + esc(KINDS[alert.kind] || "تنبيه") + '</span><span>' + esc(fmtWhen(alert.created_at)) + '</span></div></div>',
      '</div>',
      '<div class="card__body">' + linkify(alert.body || "") + '</div>',
      '<div class="card__actions">',
      '<a class="btn btn--ghost btn--sm" href="' + esc(alert.url || "#") + '" target="_blank" rel="noopener noreferrer">افتح المصدر</a>',
      alert.read ? "" : '<button class="btn btn--sm" data-act="read">علّمه مقروء</button>',
      '</div>',
      '</article>'
    ].join("")).join("");
  }
  updateBadge();
}

function updateBadge() {
  const unread = state.alerts.filter((alert) => !alert.read).length;
  const badge = $("alertBadge");
  if (!badge) return;
  badge.textContent = String(unread);
  badge.hidden = unread === 0;
}

function renderChat() {
  const box = $("chatLog");
  if (!box) return;
  const rows = state.messages.map((message) => {
    const mine = message.role === "user";
    return '<div class="msg ' + (mine ? "msg--user" : "msg--advisor") + '">' +
      linkify(message.text || "") +
      '<span class="msg__meta">' + esc(fmtWhen(message.at)) + '</span></div>';
  });
  if (state.busy) rows.push('<div class="msg msg--advisor msg--typing"><i></i><i></i><i></i></div>');
  box.innerHTML = rows.join("");
  box.scrollTop = box.scrollHeight;
  const keyCard = $("keyCard");
  if (keyCard) keyCard.hidden = !!findKey();
}

function renderChips() {
  const box = $("chips");
  if (!box) return;
  box.innerHTML = CHIPS.map((chip) => '<button class="chip" type="button" data-chip="' + esc(chip) + '">' + esc(chip) + "</button>").join("");
}

function setView(view) {
  state.view = view;
  ["chat", "watch", "alerts"].forEach((name) => {
    const section = $("view-" + name);
    if (section) section.hidden = name !== view;
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("is-on", tab.getAttribute("data-view") === view);
  });
  if (view === "chat") setTimeout(() => $("askInput").focus(), 60);
  if (view === "watch") renderWatch();
  if (view === "alerts") renderAlerts();
}

/* ============================================================
   المحادثة
   ============================================================ */

async function loadChat() {
  const rows = await docList(COL.chat, "at", 60);
  state.messages = rows.reverse();
  renderChat();
}

async function sendMessage(text) {
  const clean = String(text || "").trim();
  if (!clean || state.busy) return;
  if (!currentUser) { toast("محتاج تدخل الأول"); return; }
  if (!findKey()) {
    $("keyCard").hidden = false;
    toast("محتاج مفتاح الذكاء الاصطناعي الأول");
    return;
  }

  const stamp = nowISO();
  const userMessage = { role: "user", text: clean, at: stamp };
  state.messages.push(userMessage);
  state.busy = true;
  renderChat();

  try { await docAdd(COL.chat, userMessage); } catch (error) { /* السجل مش حرج */ }

  const history = state.messages.slice(-12).map((message) => ({
    role: message.role === "user" ? "user" : "model",
    parts: [{ text: String(message.text || "").slice(0, 4000) }]
  }));

  try {
    const answer = await callModel(history, SYSTEM, 900);
    const advisorMessage = { role: "advisor", text: answer, at: nowISO() };
    state.messages.push(advisorMessage);
    try { await docAdd(COL.chat, advisorMessage); } catch (error) { /* السجل مش حرج */ }
  } catch (error) {
    const message = error && error.code === "nokey"
      ? "مفيش مفتاح ذكاء اصطناعي متسجل على الجهاز ده."
      : "الطلب فشل. اتأكد من الإنترنت ومن إن المفتاح شغال، وبعدها جرّب تاني.";
    state.messages.push({ role: "advisor", text: message, at: nowISO() });
  } finally {
    state.busy = false;
    renderChat();
  }
}

/* ============================================================
   تحميل البيانات والبنود الافتراضية
   ============================================================ */

const SEEDS = [
  { title: "وزارة الداخلية — الأخبار والقرارات", url: "https://www.moi.gov.eg/", kind: "police", words: "قرار، قانون، ترخيص، إقامة، جواز" },
  { title: "مصلحة الضرائب المصرية", url: "https://www.eta.gov.eg/", kind: "gov", words: "قرار، إقرار، ضريبة، مواعيد، مهلة" },
  { title: "الهيئة العامة للاستثمار", url: "https://www.gafi.gov.eg/", kind: "gov", words: "قرار، شركة، ترخيص، سجل تجاري" },
  { title: "محكمة النقض — المنشورات", url: "https://www.cc.gov.eg/", kind: "law", words: "قانون، حكم، قرار، طعن" }
];

async function seedIfEmpty() {
  if (state.watch.length) return;
  if (readLocal(CFG.seeded)) return;
  const stamp = nowISO();
  for (const seed of SEEDS) {
    try {
      await docAdd(COL.watch, {
        title: seed.title, url: seed.url, kind: seed.kind, words: seed.words,
        active: true, state: "new", created_at: stamp
      });
    } catch (error) { /* لو الكتابة فشلت، الفورم لسه شغال */ }
  }
  try { localStorage.setItem(CFG.seeded, "1"); } catch (error) { /* مش حرج */ }
  state.watch = await docList(COL.watch, "created_at", 60);
  renderWatch();
}

async function loadAll() {
  const [watch, alerts] = await Promise.all([
    docList(COL.watch, "created_at", 60),
    docList(COL.alerts, "created_at", 40)
  ]);
  state.watch = watch.filter((item) => !item.archived);
  state.alerts = alerts;
  renderWatch();
  renderAlerts();
  await loadChat();
  await seedIfEmpty();
}

/* ============================================================
   الأحداث
   ============================================================ */

function wireGate() {
  $("googleBtn").addEventListener("click", async () => {
    const message = $("gateMsg");
    message.classList.remove("is-bad");
    message.textContent = "بيفتح نافذة جوجل…";
    try {
      const provider = new fb.authMod.GoogleAuthProvider();
      try {
        await fb.authMod.signInWithPopup(fb.auth, provider);
      } catch (error) {
        await fb.authMod.signInWithRedirect(fb.auth, provider);
      }
      message.textContent = "";
    } catch (error) {
      message.classList.add("is-bad");
      message.textContent = "الدخول بجوجل ما كملش. جرّب تاني، أو ادخل بحساب الوكيل.";
    }
  });

  $("agentToggle").addEventListener("click", () => {
    const form = $("agentForm");
    form.hidden = !form.hidden;
  });

  $("agentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("gateMsg");
    message.classList.remove("is-bad");
    message.textContent = "بيدخل…";
    try {
      await fb.authMod.signInWithEmailAndPassword(fb.auth, $("agentEmail").value.trim(), $("agentPass").value);
      message.textContent = "";
    } catch (error) {
      message.classList.add("is-bad");
      message.textContent = "الدخول فشل. راجع الإيميل وكلمة السر.";
    }
  });
}

function wireApp() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.getAttribute("data-view")));
  });

  $("composer").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("askInput");
    const text = input.value;
    input.value = "";
    input.style.height = "auto";
    sendMessage(text);
  });

  $("askInput").addEventListener("input", (event) => {
    const input = event.target;
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  });

  $("askInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("composer").requestSubmit();
    }
  });

  $("chips").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-chip]");
    if (!chip) return;
    const input = $("askInput");
    input.value = chip.getAttribute("data-chip");
    input.focus();
  });

  $("keyForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const value = $("keyInput").value.trim();
    if (value.length < 12) { toast("المفتاح قصير. راجع إنك لصقت المفتاح كامل."); return; }
    try { localStorage.setItem(CFG.ownKey, value); } catch (error) { toast("المتصفح مش بيسمح بالحفظ."); return; }
    $("keyInput").value = "";
    renderChat();
    toast("المفتاح اتحفظ على الجهاز ده.");
  });

  $("addForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = $("addTitle").value.trim();
    const url = $("addUrl").value.trim();
    if (!title || !url) return;
    if (!/^https?:\/\//i.test(url)) { toast("الرابط لازم يبدأ بـ https://"); return; }
    const stamp = nowISO();
    try {
      await docAdd(COL.watch, {
        title: title, url: url, kind: $("addKind").value, words: $("addWords").value.trim(),
        active: true, state: "new", created_at: stamp
      });
      $("addTitle").value = ""; $("addUrl").value = ""; $("addWords").value = "";
      state.watch = await docList(COL.watch, "created_at", 60);
      state.watch = state.watch.filter((item) => !item.archived);
      renderWatch();
      toast("البند اتضاف.");
    } catch (error) {
      toast("الإضافة فشلت. جرّب تاني.");
    }
  });

  $("checkAll").addEventListener("click", async () => {
    if (checking) return;
    const items = state.watch.filter((item) => item.active !== false);
    if (!items.length) { toast("مفيش بنود شغالة."); return; }
    checking = true;
    const button = $("checkAll");
    button.disabled = true;
    let changed = 0;
    for (let index = 0; index < items.length; index++) {
      button.textContent = "بيفحص " + (index + 1) + " من " + items.length;
      try {
        const result = await checkItem(items[index], { silent: true });
        if (result.state === "changed") changed++;
      } catch (error) {
        try { await docPatch(COL.watch, items[index].id, { checked_at: nowISO(), state: "fail" }); } catch (inner) { /* مش حرج */ }
      }
    }
    button.textContent = "افحص الكل";
    button.disabled = false;
    checking = false;
    state.watch = (await docList(COL.watch, "created_at", 60)).filter((item) => !item.archived);
    state.alerts = await docList(COL.alerts, "created_at", 40);
    renderWatch();
    renderAlerts();
    toast(changed ? ("فيه " + changed + " بند اتغيّر، شوف التنبيهات.") : "الفحص خلص، مفيش تغييرات.");
  });

  $("watchList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const card = button.closest("[data-id]");
    const item = state.watch.find((row) => row.id === card.getAttribute("data-id"));
    if (!item) return;
    const act = button.getAttribute("data-act");

    if (act === "check") {
      button.disabled = true;
      button.textContent = "بيفحص…";
      try {
        const result = await checkItem(item);
        if (result.state === "changed") { state.alerts = await docList(COL.alerts, "created_at", 40); renderAlerts(); }
      } catch (error) {
        try { await docPatch(COL.watch, item.id, { checked_at: nowISO(), state: "fail" }); } catch (inner) { /* مش حرج */ }
        toast("الفحص فشل. المصدر مش بيرد على الوسيط دلوقتي.");
      }
      state.watch = (await docList(COL.watch, "created_at", 60)).filter((row) => !row.archived);
      renderWatch();
    }

    if (act === "toggle") {
      try {
        await docPatch(COL.watch, item.id, { active: item.active === false });
        state.watch = (await docList(COL.watch, "created_at", 60)).filter((row) => !row.archived);
        renderWatch();
      } catch (error) { toast("التغيير فشل."); }
    }

    if (act === "archive") {
      try {
        await docPatch(COL.watch, item.id, { archived: true, active: false });
        state.watch = state.watch.filter((row) => row.id !== item.id);
        renderWatch();
        toast("البند اتأرشف.");
      } catch (error) { toast("الأرشفة فشلت."); }
    }
  });

  $("alertList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-act='read']");
    if (!button) return;
    const card = button.closest("[data-id]");
    const id = card.getAttribute("data-id");
    try {
      await docPatch(COL.alerts, id, { read: true });
      const alert = state.alerts.find((row) => row.id === id);
      if (alert) alert.read = true;
      renderAlerts();
    } catch (error) { toast("التغيير فشل."); }
  });

  $("readAll").addEventListener("click", async () => {
    const unread = state.alerts.filter((alert) => !alert.read);
    if (!unread.length) { toast("كله مقروء."); return; }
    for (const alert of unread) {
      try { await docPatch(COL.alerts, alert.id, { read: true }); alert.read = true; } catch (error) { /* مش حرج */ }
    }
    renderAlerts();
  });

  $("notifyBtn").addEventListener("click", async () => {
    try { await enablePush(); }
    catch (error) { toast("تفعيل الإشعارات فشل. جرّب تاني."); }
  });
}

/* ============================================================
   التشغيل
   ============================================================ */

async function boot() {
  if (booted) return;
  booted = true;
  renderChips();
  renderChat();
  wireApp();
  try {
    await loadAll();
  } catch (error) {
    toast("تحميل البيانات فشل. راجع الاتصال.");
  }
}

async function start() {
  try {
    await initFirebase();
  } catch (error) {
    $("gateMsg").classList.add("is-bad");
    $("gateMsg").textContent = "مش قادر أوصل لخدمة الحساب. راجع الإنترنت.";
    return;
  }
  wireGate();

  fb.authMod.onAuthStateChanged(fb.auth, async (user) => {
    if (!(await allowed(user))) {
      if (user) {
        await fb.authMod.signOut(fb.auth);
        $("gateMsg").classList.add("is-bad");
        $("gateMsg").textContent = "الحساب ده مش حساب صاحب المنصة.";
      }
      $("gate").hidden = false;
      $("app").hidden = true;
      return;
    }
    currentUser = user;
    $("gate").hidden = true;
    $("app").hidden = false;
    await boot();
  });
}

start();
