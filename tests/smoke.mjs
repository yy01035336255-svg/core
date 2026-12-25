/* اختبار تلقائي للتطبيق — بيشتغل على كل push (GitHub Actions) قبل النشر.
   لو أي فحص فشل، الـ workflow بيرجّع آخر commit لوحده.
   كل الفحوصات محلية: مفيش نت، مفيش مفاتيح، مفيش حساب. */

import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const ROOT = process.cwd();
const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail });
    console.log(`PASS  ${name}${detail ? " — " + detail : ""}`);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log(`FAIL  ${name} — ${error.message}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const html = read("index.html");

// رقم النسخة في version.json لازم يطابق رقم التطبيق، وإلا التحديث الذاتي هيلف
check("version.json مطابق لرقم التطبيق", () => {
  const appSrc = read("assets/app.js");
  const running = (appSrc.match(/APP_VERSION = "([^"]+)"/) || [])[1];
  const remote = JSON.parse(read("version.json")).version;
  assert(running && remote && running === remote, `app=${running} version.json=${remote}`);
  return running;
});

const app = read("assets/app.js");

// ---------------------------------------------------------------- الملفات
const localRefs = [...html.matchAll(/(?:src|href)="((?!https?:|data:|#)[^"]+)"/g)].map((m) => m[1].split("?")[0]);
check("كل الملفات المربوطة موجودة", () => {
  const missing = [...new Set(localRefs)].filter((rel) => rel && !exists(rel));
  assert(!missing.length, "ناقص: " + missing.join(", "));
  return [...new Set(localRefs)].length + " ملف";
});

// ---------------------------------------------------------------- الإصدار
const version = (app.match(/APP_VERSION\s*=\s*"([0-9.]+)"/) || [])[1];
check("رقم الإصدار موجود في app.js", () => { assert(version, "مفيش APP_VERSION"); return "v" + version; });
check("نفس الرقم في شارة الصفحة", () => {
  assert(html.includes("v" + version), "الصفحة مش فيها v" + version);
  return "v" + version;
});
check("نسخة الكاش في كل الملفات المحلية = الإصدار", () => {
  const wrong = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))\?v=([0-9.]+)"/g)].filter((m) => m[2] !== version);
  assert(!wrong.length, "ملفات بنسخة قديمة: " + wrong.map((m) => m[1]).join(", "));
  return "متطابقة";
});

// ---------------------------------------------------------------- الصيغة
check("الصفحة RTL بالعربي", () => {
  assert(/<html[^>]+lang="ar"/.test(html) && /dir="rtl"/.test(html), "lang/dir مش مظبوطين");
  return "ar / rtl";
});
check("كل ملفات JS صيغتها سليمة", () => {
  const files = fs.readdirSync(path.join(ROOT, "assets")).filter((f) => f.endsWith(".js"));
  for (const file of files) {
    const code = read("assets/" + file);
    try { new Function(code); } catch (error) { throw new Error(file + ": " + error.message); }
  }
  return files.length + " ملف";
});
check("الصفحة بتتقرأ كـ DOM من غير أخطاء", () => {
  const dom = new JSDOM(html);
  const d = dom.window.document;
  assert(d.querySelector("header.topbar"), "مفيش شريط علوي");
  assert(d.querySelectorAll("section[data-section]").length >= 6, "الأقسام أقل من المتوقع");
  const sections = [...d.querySelectorAll("section[data-section]")].map((s) => s.getAttribute("data-section"));
  assert(sections.length >= 6, "الأقسام أقل من المتوقع");
  const targets = [...d.querySelectorAll("[data-open]")].map((b) => b.getAttribute("data-open"));
  const orphans = targets.filter((name) => sections.indexOf(name) === -1);
  assert(!orphans.length, "زرار بيفتح قسم مش موجود: " + orphans.join(", "));
  const unreachable = sections.filter((name) => name !== "ai" && targets.indexOf(name) === -1 && name !== "home" && name !== "soon" && name !== "group-code" && name !== "group-auto" && name !== "group-content");
  assert(!unreachable.length, "أقسام مفيش حاجة بتفتحها: " + unreachable.join(", "));
  return sections.length + " قسم";
});

// ---------------------------------------------------------------- العناصر المهمة
const REQUIRED = [
  "version-badge", "tabs", "settings-sheet", "kb-body", "kb-save", "kb-ask", "kb-docs",
  "task-input", "task-add", "task-list", "inbox-body", "brief-body", "changelog-body", "guard-status",
  "build-input", "build-plan-btn", "build-apply", "build-list",
  "home-stats", "home-latest", "home-tasks", "home-health", "home-at",
  "mon-url", "mon-needle", "mon-every", "mon-add", "mon-list", "mon-status",
  "backup-download", "backup-status", "backup-restore",
  "install-app", "install-hint", "net-status", "push-enable", "push-disable", "push-status",
  "zip-input", "zip-pick", "zip-status", "zip-list", "zip-view-wrap",
  "content-kind", "content-topic", "content-lang", "content-run", "content-out", "content-status",
  "msg-kind", "msg-topic", "msg-lang", "msg-run", "msg-out", "msg-status",
  "site-brief", "site-run", "site-status", "site-preview", "site-preview-wrap", "site-download",
  "site-publish", "site-live", "site-public", "site-public-wrap", "site-public-warn",
  "runner-code", "runner-run", "runner-out", "runner-status", "runner-clear",
  "review-code", "review-lang", "review-run", "review-status", "review-out",
  "template-grid", "template-preview", "template-preview-wrap", "template-actions", "template-status",
  "plan-idea", "plan-run", "plan-status", "plan-out", "plan-save",
  "design-brief", "design-kind", "design-color", "design-run", "design-status", "design-preview", "design-actions",
  "unified-q", "unified-search", "unified-ask", "unified-status", "unified-list", "unified-answer",
  "file-drop", "file-input", "file-mode", "file-status", "file-summary", "file-table", "file-text", "file-actions", "file-preview",
  "jobs-kind", "jobs-url", "jobs-add", "jobs-refresh", "jobs-status", "jobs-list",
  "db-name", "db-columns", "db-create", "db-refresh", "db-status", "db-tables", "db-open", "db-title",
  "db-row-fields", "db-add-row", "db-filter", "db-csv", "db-row-status", "db-rows", "db-rows-wrap", "db-stats",
  "fm-name", "fm-fields", "fm-create", "fm-refresh", "fm-status", "fm-list", "fm-open", "fm-title",
  "fm-toggle", "fm-copy", "fm-csv", "fm-row-status", "fm-warn", "fm-rows", "fm-rows-wrap",
  "sch-kind", "sch-url", "sch-every", "sch-time", "sch-add", "sch-refresh", "sch-status", "sch-list",
  "cv-drop", "cv-input", "cv-target", "cv-run", "cv-status", "cv-out", "cv-actions", "cv-preview",
  "diff-a", "diff-b", "diff-run", "diff-swap", "diff-status", "diff-out", "diff-stats", "diff-actions",
  "diff-ignore-space", "diff-ignore-case", "diff-words", "diff-file-a", "diff-file-b", "diff-pick-a", "diff-pick-b",
  "ls-url", "ls-run", "ls-status", "ls-out", "ls-actions",
  "ig-prompt", "ig-mode", "ig-size", "ig-run", "ig-status", "ig-preview", "ig-preview-wrap", "ig-actions",
  "board-refresh", "board-status", "board-grid", "board-attention", "board-when",
  "ocr-drop", "ocr-input", "ocr-status", "ocr-out", "ocr-actions", "ocr-preview", "ocr-preview-wrap",
  "tr-direction", "tr-input", "tr-run", "tr-status", "tr-out", "tr-actions", "tr-pick", "tr-file",
  "ed-title", "ed-font", "ed-size", "ed-direction", "ed-toolbar", "ed-paper", "ed-print", "ed-doc", "ed-txt", "ed-reset", "ed-status", "ed-count",
  "sh-grid", "sh-formula", "sh-cell-label", "sh-add-row", "sh-add-col", "sh-sample", "sh-file", "sh-pick", "sh-csv-out", "sh-clear", "sh-status", "sh-stats",
  "sl-list", "sl-add", "sl-dup", "sl-delete", "sl-up", "sl-down", "sl-title", "sl-body", "sl-notes", "sl-layout",
  "sl-preview", "sl-prev", "sl-next", "sl-present", "sl-print", "sl-save", "sl-file", "sl-pick", "sl-new", "sl-status", "sl-count", "sl-stage",
  "mf-drop", "mf-input", "mf-pick", "mf-search", "mf-list", "mf-status", "mf-stats", "mf-clear",
  "mf-preview", "mf-preview-wrap", "mf-preview-close",
  "ws-list", "ws-new", "ws-delete", "ws-name", "ws-brief", "ws-task-input", "ws-task-add", "ws-tasks",
  "ws-note-input", "ws-note-add", "ws-notes", "ws-link-label", "ws-link-url", "ws-link-add", "ws-links",
  "ws-status", "ws-count", "ws-progress", "ws-timeline", "ws-export-json", "ws-export-md", "ws-import", "ws-import-pick",
  "tt-label", "tt-toggle", "tt-elapsed", "tt-status", "tt-today", "tt-week", "tt-all",
  "tt-m-label", "tt-m-start", "tt-m-end", "tt-m-add", "tt-list", "tt-days", "tt-clear",
  "va-mic", "va-text", "va-send", "va-log", "va-status", "va-note", "va-mute", "va-clear", "va-help",
  "bk-export", "bk-file", "bk-pick", "bk-status", "bk-last", "bk-size", "bk-secrets", "bk-preview", "bk-list", "bk-restore", "bk-cancel",
  "pt-steps", "pt-status", "pt-name", "pt-pitch", "pt-phone", "pt-next-1", "pt-styles", "pt-build", "pt-back-2",
  "pt-step-1", "pt-step-2", "pt-step-3", "pt-step-4", "pt-built-note", "pt-preview", "pt-edit", "pt-download", "pt-publish",
  "pt-auth-note", "pt-open-settings", "pt-link", "pt-copy", "pt-public", "pt-public-warn", "pt-edit-2", "pt-take-down",
  "pt-public-now", "pt-public-now-warn", "pt-link-row", "pt-done-note",
  "pt-token-wrap", "pt-token", "pt-token-save", "pt-token-clear", "pt-token-status", "pt-token-state",
  "brain-who", "brain-caps", "brain-state", "brain-detect",
  "pt-orders", "pt-orders-note", "pt-see-orders", "pt-install", "keys-list", "key-role", "key-ask", "key-ask-row", "update-line", "update-now", "home-start-path", "pr-name", "pr-material", "pr-calc", "pr-save", "pr-list", "pr-result", "inv-client", "inv-rows", "inv-total", "inv-save", "inv-add-row", "inv-list", "cat-name", "cat-price", "cat-add", "cat-list", "cat-preview", "cat-copy", "st-name", "st-qty", "st-min", "st-add", "st-list", "st-low", "cu-name", "cu-phone", "cu-note", "cu-add", "cu-copy", "cu-search", "cu-list", "cu-count", "cu-status", "debt-name", "debt-amount", "debt-dir", "debt-note", "debt-add", "debt-copy", "debt-list", "debt-total", "debt-status", "inst-amount", "inst-down", "inst-months", "inst-rate", "inst-calc", "inst-copy", "inst-status", "inst-result", "inst-list", "bud-income", "bud-name", "bud-plan", "bud-actual", "bud-add", "bud-copy", "bud-status", "bud-total", "bud-list", "vc-name", "vc-title", "vc-org", "vc-phone", "vc-email", "vc-site", "vc-address", "vc-build", "vc-download", "vc-copy", "vc-preview", "vc-status", "sh-name", "sh-tag", "sh-style", "sh-bg", "sh-fg", "sh-build", "sh-download", "sh-copy", "sh-preview", "sh-status", "im-title", "im-sub", "im-bg", "im-fg", "im-build", "im-download", "im-canvas", "im-status", "dc-name", "dc-price", "dc-mode", "dc-value", "dc-calc", "dc-copy", "dc-result", "dc-status", "sp-supplier", "sp-item", "sp-price", "sp-add", "sp-list", "sp-best", "sp-status", "dg-refresh", "dg-copy", "dg-list", "dg-when", "dg-status", "wg-name", "wg-rate", "wg-hours", "wg-extra", "wg-deduct", "wg-calc", "wg-copy", "wg-result", "wg-status", "dl-zone-name", "dl-zone-price", "dl-add-zone", "dl-zone", "dl-order", "dl-free", "dl-calc", "dl-copy", "dl-result", "dl-zones", "dl-status", "rm-title", "rm-date", "rm-time", "rm-note", "rm-add", "rm-copy", "rm-list", "rm-count", "rm-status", "ex-amount", "ex-note", "ex-date", "ex-add", "ex-copy", "ex-list", "ex-total", "ex-status", "sl-item", "sl-qty", "sl-add", "sl-clear", "sl-copy", "sl-list", "sl-count", "sl-status",
  "api-title", "api-slug", "api-create", "api-refresh", "api-status", "api-list", "api-row", "api-add-row",
  "router-body",
  "res-input", "res-go", "res-status", "res-results", "res-summary",
];
check("كل العناصر اللي الكود بيدوّر عليها موجودة", () => {
  const dom = new JSDOM(html);
  const missing = REQUIRED.filter((id) => !dom.window.document.getElementById(id));
  assert(!missing.length, "ناقص: " + missing.join(", "));
  return REQUIRED.length + " عنصر";
});

// ---------------------------------------------------------------- الأسرار
check("مفيش مفاتيح أو أسرار في المستودع", () => {
  const patterns = [
    /sk-[A-Za-z0-9]{20,}/,
    /eyJhbGciOi[A-Za-z0-9._-]{20,}/,
    /service_role/,
    /SUPABASE_SERVICE/,
    /ghp_[A-Za-z0-9]{20,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ];
  const skip = ["node_modules", ".git", "tests", "dist"];
  // مفتاح Supabase anon عام (الحماية في الـRLS) — بنشيله قبل الفحص، وأي مفتاح تاني بيفضل مرفوض
  const stripAnon = (text) => text.replace(/eyJ[A-Za-z0-9._-]{40,}/g, (token) => {
    try {
      const payload = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64").toString("utf8"));
      return payload && payload.role === "anon" ? "[anon-key]" : token;
    } catch (e) { return token; }
  });
  // ملفات بتتعرّف على المفاتيح: بتحتوي أنماط وأسماء أدوار، مش مفاتيح حقيقية
  // ملفات بتذكر أسماء الأسرار بس (متغيرات بيئة) — مفيش أي قيمة مفتاح فيها
  const allow = ["shared/keydetect.js", "client-kit/agent.mjs", "client-kit/check.mjs", "client-kit/TOKEN-SETUP.md", ".github/workflows/client-agent.yml"];
  const bad = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (allow.includes(path.relative(ROOT, full))) continue;
      if (!/\.(js|mjs|html|json|css|md|yml|yaml|py|txt)$/.test(entry.name)) continue;
      const text = stripAnon(fs.readFileSync(full, "utf8"));
      for (const re of patterns) {
        if (re.test(text)) { bad.push(path.relative(ROOT, full)); break; }
      }
    }
  };
  walk(ROOT);
  assert(!bad.length, "ملفات فيها حاجة شبه مفتاح: " + bad.join(", "));
  return "نضيف";
});

// ---------------------------------------------------------------- التطبيق (PWA + التقطيع)
check("manifest سليم وأيقوناته موجودة", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert(manifest.name && manifest.start_url, "بيانات ناقصة");
  const icons = (manifest.icons || []).map((i) => i.src.split("?")[0]);
  const missing = icons.filter((src) => !exists(src));
  assert(!missing.length, "أيقونات ناقصة: " + missing.join(", "));
  return icons.length + " أيقونة";
});
check("سجل التغييرات سليم وبالعربي", () => {
  const log = JSON.parse(read("assets/changelog.json"));
  assert(Array.isArray(log.entries) && log.entries.length, "مفيش إدخالات");
  const newest = log.entries[0];
  assert(newest.version === version, "أحدث إدخال " + newest.version + " مش " + version);
  assert(/[\u0600-\u06FF]/.test(newest.title), "العنوان مش عربي");
  for (const entry of log.entries) {
    assert(entry.version && entry.title && entry.date, "إدخال ناقص: " + JSON.stringify(entry));
    assert(Array.isArray(entry.changes) && entry.changes.length, "إدخال من غير تغييرات: " + entry.version);
  }
  return log.entries.length + " إصدار";
});
check("تقطيع النصوص شغال", () => {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  const w = dom.window;
  w.CoreBridge = {
    store: { get: (k, d) => d, set: () => {}, remove: () => {} },
    $: (id) => w.document.getElementById(id),
    el: (tag, cls, text) => { const n = w.document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; },
  };
  w.eval(read("assets/kb.js"));
  const parts = w.CoreKB.split("ب".repeat(2000));
  assert(parts.length >= 3, "النص الطويل ماتقطعش");
  assert(parts.every((p) => p.length <= 820), "قطعة أطول من الحد");
  assert(w.CoreKB.split("  ").length === 0, "النص الفاضي رجّع قطع");
  return parts.length + " قطعة";
});

// ---------------------------------------------------------------- النتيجة
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} فحص ناجح`);
if (failed.length) {
  console.log("\nالفحوصات اللي فشلت:");
  failed.forEach((r) => console.log(" - " + r.name + ": " + r.detail));
  process.exit(1);
}
