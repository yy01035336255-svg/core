#!/usr/bin/env node
/* فحص المنصة على مقاسات الموبايل من غير أي مكتبة خارجية.
   بيشغّل كروم هيدلس، بيفتح كل صفحة، وبيفحص خمس حاجات:
     ١) عناصر بره الشاشة        ٢) سكرول أفقي
     ٣) أزرار أصغر من ٤٤×٤٤      ٤) نص مقطوع
     ٥) نص مغطّى بعنصر تاني
   الاستخدام:
     node tools/audit-390.mjs                     # ٣٩٠ و٣٧٥ على كل الصفحات
     node tools/audit-390.mjs --widths 390        # عرض واحد
     node tools/audit-390.mjs --only hub,pharmacy # صفحات محددة
     node tools/audit-390.mjs --json out.json     # يحفظ النتايج كاملة
   الأساسي على Pages، وينفع --base على الـworker. */

import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf("--" + name); return i > -1 && args[i + 1] ? args[i + 1] : def; };
const BASE = opt("base", "https://yy01035336255-svg.github.io/core/").replace(/\/?$/, "/");
const WIDTHS = opt("widths", "390,375").split(",").map(Number);
const ONLY = opt("only", "").split(",").map(s => s.trim()).filter(Boolean);
const JSON_OUT = opt("json", "");
const PORT = Number(opt("port", "9333"));

/* كل صفحة رئيسية في المنصة — المسار نسبة للأساس */
const PAGES = [
  "", "academy/", "academy-admin/", "agent/", "agent/connections/", "agent/live/",
  "almostashar/", "api/", "apps/", "apps/a11y/", "apps/access/", "apps/agent/",
  "apps/daman/", "apps/review/", "apps/shop/", "automation/", "books/", "code/",
  "commands/", "content/", "data/", "dev/", "downloads/", "editor/", "export/",
  "files/", "front/", "hub/", "hub/open.html", "operations/", "permissions/",
  "pharmacy/", "progress/", "project/", "rules/", "sites/sites-verify.html",
  "stock/", "storehouse/", "studio/", "syscheck/", "terminal/", "tokens/",
  "ui/", "usage/", "versions/"
];

/* الفحص نفسه — بيتنفّذ جوه الصفحة ويرجّع كائن */
const PROBE = String.raw`(() => {
  const W = innerWidth;
  const de = document.documentElement;
  const vis = el => { const s = getComputedStyle(el); return s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0"; };
  const desc = el => (el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0,2).join(".") : "")).slice(0, 60);
  /* محرّر الأكواد (موناكو) عنده طبقات سكرول أفقي بعرض ضخم بالتصميم — مش باچ */
  const isEditor = el => {
    if (el.closest && el.closest(".monaco-editor, .cm-editor, textarea")) return true;
    /* عناصر مخبّية بصريًا (قارئ الشاشة): مكعب ١×١ بعيد بره الشاشة — مش باچ */
    const r = el.getBoundingClientRect();
    return r.width <= 2 && r.height <= 2;
  };
  const all = [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().width > 0 && vis(el) && !isEditor(el));

  const off = [];
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.right <= W + 0.5 && r.left >= -0.5) continue;
    let p = el.parentElement, scrollOk = false;
    while (p && p !== document.body) {
      const s = getComputedStyle(p);
      if ((s.overflowX === "auto" || s.overflowX === "scroll") && p.scrollWidth > p.clientWidth) { scrollOk = true; break; }
      p = p.parentElement;
    }
    /* قايمة جانبية مقفولة (position:fixed بره الشاشة) مش باچ — دي مخبّية بقصد */
    /* أي أب بره الشاشة أفقيًا = لوحة مخبّية (drawer/sheet) — مش باچ */
    let f = el, offCanvas = false;
    while (f && f !== document.documentElement) {
      const fr = f.getBoundingClientRect();
      if (fr.width > 0 && (fr.right <= 0 || fr.left >= W)) { offCanvas = true; break; }
      f = f.parentElement;
    }
    if (!scrollOk && !offCanvas) off.push({ el: desc(el), x: Math.round(r.left), right: Math.round(r.right) });
  }

  const hscroll = de.scrollWidth > W + 1 ? de.scrollWidth : 0;

  /* ٣) مساحة اللمس: بنقيس فعليًا بنقطة على بُعد ٢١px من المركز (يعني ٤٤×٤٤) */
  const hitEl = (x, y) => document.elementFromPoint(x, y);
  const small = [], hitBoxes = [];
  for (const el of document.querySelectorAll("button, a, [role=button], input[type=submit], .btn, .tab")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || !vis(el) || isEditor(el)) continue;
    if (r.top < 0 || r.bottom > innerHeight) continue;
    if (r.right <= 0 || r.left >= W) continue; /* بره الشاشة — مش قابل للقياس */
    /* استثناءات مقصودة: نقط ربط السحب في محرّر الأتمتة وزرارين الزوم المتلاصقين */
    if (el.matches(".au-port, #au-zoom-in, #au-zoom-out")) continue;
    /* عنصر بيسيب الدوسة تعدّي (زي الأورب اللي بيتراجع) مش بيزحم */
    if (getComputedStyle(el).pointerEvents === "none") continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const okX = (() => { const e = hitEl(cx - 21, cy) || hitEl(cx + 21, cy); return !!e && (el.contains(e) || e === el); })();
    const okY = (() => { const e = hitEl(cx, cy - 21) || hitEl(cx, cy + 21); return !!e && (el.contains(e) || e === el); })();
    const hw = Math.max(r.width, okX ? 44 : r.width), hh = Math.max(r.height, okY ? 44 : r.height);
    hitBoxes.push({ el: desc(el), left: cx - hw / 2, right: cx + hw / 2, top: cy - hh / 2, bottom: cy + hh / 2 });
    if (!okX || !okY) small.push({ el: desc(el), w: Math.round(r.width), h: Math.round(r.height), t: (el.textContent || "").trim().slice(0, 14) });
  }
  /* تراكب مساحات اللمس: زرارين مساحتهم متداخلة = دوسة على الغلط */
  let overlaps = 0; const overlapSample = [];
  for (let i = 0; i < hitBoxes.length; i++) for (let j = i + 1; j < hitBoxes.length; j++) {
    const a = hitBoxes[i], b = hitBoxes[j];
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ix > 0 && iy > 0) { overlaps++; if (overlapSample.length < 3) overlapSample.push(a.el + " × " + b.el); }
  }

  const clipped = [];
  for (const el of all) {
    const s = getComputedStyle(el);
    if (s.overflow === "hidden" && el.scrollWidth > el.clientWidth + 2 && el.children.length === 0 && el.textContent.trim().length > 3)
      clipped.push({ el: desc(el), cut: el.scrollWidth - el.clientWidth, t: el.textContent.trim().slice(0, 16) });
  }

  const covered = [];
  const texts = [...document.querySelectorAll("h1,h2,h3,p,button,a,span,label")].filter(el => el.textContent.trim().length > 3 && vis(el) && !isEditor(el) && el.getBoundingClientRect().width > 30);
  for (const el of texts.slice(0, 400)) {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight) continue;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) covered.push({ el: desc(el), by: desc(hit) });
  }

  /* ٦) على الديسكتوب: سطر طويل أوتوي (>٩٠ حرف) وصعب يتقري */
  const longLines = [], wideText = [];
  /* عرض الحرف بنقيسه فعليًا (٤٠ حرف في سبان مخفي) بدل تخمين 0.5em —
     العربي أعرض من اللاتيني والتخمين كان بيبالغ في عدد الحروف. */
  const cwCache = {};
  function charWidth(el) {
    const s = getComputedStyle(el);
    const key = s.fontSize + "|" + s.fontFamily + "|" + s.fontWeight;
    if (cwCache[key]) return cwCache[key];
    const sp = document.createElement("span");
    sp.textContent = "م".repeat(40);
    sp.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font:" + s.font + ";letter-spacing:" + s.letterSpacing;
    (el.parentElement || document.body).appendChild(sp);
    const w = sp.getBoundingClientRect().width / 40;
    sp.remove();
    cwCache[key] = w > 0 ? w : s.fontSize * 0.5;
    return cwCache[key];
  }
  if (W >= 1200) {
    for (const el of all) {
      if (el.children.length) continue;
      const txt = el.textContent.trim();
      if (txt.length < 60) continue;
      const s = getComputedStyle(el);
      const fs = parseFloat(s.fontSize) || 16;
      const lh = parseFloat(s.lineHeight) || fs * 1.5;
      const r = el.getBoundingClientRect();
      if (r.width < 200) continue;
      const charsPerLine = Math.round(r.width / charWidth(el));
      if (r.height <= lh * 1.6 && charsPerLine > 90) longLines.push({ el: desc(el), chars: charsPerLine, w: Math.round(r.width), t: txt.slice(0, 20) });
      if (r.width > W * 0.8 && txt.length > 80) wideText.push({ el: desc(el), w: Math.round(r.width), pct: Math.round(r.width / W * 100), t: txt.slice(0, 20) });
    }
  }

  return {
    W, hscroll,
    longCount: longLines.length, long: longLines.slice(0, 4),
    wideCount: wideText.length, wide: wideText.slice(0, 4),
    offCount: off.length, off: off.slice(0, 4),
    smallCount: small.length, small: small.slice(0, 5),
    overlapCount: overlaps, overlaps: overlapSample,
    clipCount: clipped.length, clipped: clipped.slice(0, 3),
    coverCount: covered.length, covered: covered.slice(0, 3)
  };
})()`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect() {
  const chrome = spawn("google-chrome", [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/audit-chrome-profile", "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let wsUrl = "";
  chrome.stderr.on("data", d => {
    const m = String(d).match(/ws:\/\/[^\s]+/);
    if (m && !wsUrl) wsUrl = m[0];
  });
  for (let i = 0; i < 60 && !wsUrl; i++) await sleep(150);
  if (!wsUrl) throw new Error("كروم مش راضي يفتح منفذ التنقيح");
  const listUrl = "http://127.0.0.1:" + PORT + "/json/list";
  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    try { const list = await (await fetch(listUrl)).json(); target = list.find(t => t.type === "page"); } catch (e) {}
    if (!target) await sleep(150);
  }
  if (!target) throw new Error("مفيش تاب");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const events = [];
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result); }
    else events.push(msg);
  };
  const send = (method, params) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  return { chrome, send, events, ws };
}

async function main() {
  const pages = ONLY.length ? PAGES.filter(p => ONLY.includes(p.replace(/\/$/, "")) || ONLY.includes(p)) : PAGES;
  const { chrome, send, events } = await connect();
  await send("Page.enable"); await send("Runtime.enable");
  /* كاش المتصفح بيخلّي إعادة الفحص بعد أي تعديل CSS ترجّع نتيجة قديمة */
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });

  const rows = [];
  for (const width of WIDTHS) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
    for (const path of pages) {
      const url = BASE + path + "?audit=" + Date.now();
      events.length = 0;
      let loaded = false;
      try {
        await send("Page.navigate", { url });
        for (let i = 0; i < 60; i++) {
          await sleep(200);
          if (events.some(e => e.method === "Page.loadEventFired")) { loaded = true; break; }
        }
        await sleep(700);
        const res = await send("Runtime.evaluate", { expression: PROBE, returnByValue: true, awaitPromise: false });
        const v = res.result && res.result.value;
        if (!v) throw new Error("الفحص رجّع فاضي");
        const bad = v.offCount + (v.hscroll ? 1 : 0) + v.smallCount + v.clipCount + v.coverCount + (v.overlapCount || 0) + (v.longCount || 0) + (v.wideCount || 0);
        rows.push({ page: path || "/", width, loaded, ...v, bad });
      } catch (e) {
        rows.push({ page: path || "/", width, loaded, error: String(e.message || e).slice(0, 90), bad: -1 });
      }
    }
  }

  /* الجدول */
  const pad = (s, n) => { s = String(s); return s + " ".repeat(Math.max(0, n - s.length)); };
  console.log("\n" + pad("الصفحة", 24) + pad("عرض", 6) + pad("بره", 5) + pad("سكرول", 7) + pad("صغيرة", 7) + pad("مقطوع", 7) + pad("مغطّى", 7) + "الحكم");
  console.log("-".repeat(78));
  for (const r of rows) {
    const verdict = r.error ? "خطأ: " + r.error : (r.bad === 0 ? "نضيفة" : "فيها " + r.bad);
    console.log(pad(r.page, 24) + pad(r.width, 6) + pad(r.offCount ?? "-", 5) + pad(r.hscroll ? "أيوة" : "لأ", 7) +
      pad(r.smallCount ?? "-", 7) + pad(r.clipCount ?? "-", 7) + pad(r.coverCount ?? "-", 7) + verdict);
  }
  const dirty = rows.filter(r => r.bad > 0);
  console.log("\nصفحات نضيفة: " + rows.filter(r => r.bad === 0).length + " / " + rows.length + " · فيها مشاكل: " + dirty.length);
  for (const r of dirty.slice(0, 12)) {
    console.log("\n● " + r.page + " @" + r.width);
    if (r.off.length) console.log("  بره الشاشة: " + r.off.map(o => o.el + " (" + o.x + "→" + o.right + ")").join(" | "));
    if (r.hscroll) console.log("  سكرول أفقي: " + r.hscroll + "px");
    if (r.small.length) console.log("  مساحة لمس صغيرة: " + r.small.map(o => o.t + " " + o.w + "×" + o.h).join(" | "));
    if (r.overlaps && r.overlaps.length) console.log("  تراكب: " + r.overlaps.join(" | "));
    if (r.long && r.long.length) console.log("  سطر طويل: " + r.long.map(o => o.t + " (~" + o.chars + " حرف/سطر)").join(" | "));
    if (r.wide && r.wide.length) console.log("  عرض كامل: " + r.wide.map(o => o.t + " (" + o.pct + "%)").join(" | "));
    if (r.clipped.length) console.log("  نص مقطوع: " + r.clipped.map(o => o.t + " (−" + o.cut + ")").join(" | "));
    if (r.covered.length) console.log("  مغطّى: " + r.covered.map(o => o.el + " ← " + o.by).join(" | "));
  }
  if (JSON_OUT) { writeFileSync(JSON_OUT, JSON.stringify(rows, null, 2)); console.log("\nالنتايج الكاملة: " + JSON_OUT); }
  chrome.kill("SIGKILL");
  process.exit(0);
}

main().catch(e => { console.error("فشل الفحص: " + (e && e.message)); process.exit(1); });
