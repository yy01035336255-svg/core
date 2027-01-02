#!/usr/bin/env node
/* ============================================================
   بناء نسخة المعاينة (PREVIEW_DEMO)
   ------------------------------------------------------------
   بياخد academy/ زي ما هي، بيحطّ preview-demo.js بعد backend.js وقبل
   adapter.js، وبيضيف رقم بناء ظاهر. الناتج مجلد مستقل يتنشر على أصل
   منفصل تمامًا — الأكاديمية الحية مش بتتلمس.

   الاستخدام: node build/academy-preview.mjs
   ============================================================ */
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "academy");
const out = join(root, "dist-preview");

let commit = "unknown";
try { commit = execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim(); } catch {}
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const build = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, out, { recursive: true });

const page = join(out, "index.html");
let html = readFileSync(page, "utf8");
if (!html.includes("preview-demo.js")) {
  const anchor = '<script src="adapter.js';
  const at = html.indexOf(anchor);
  if (at === -1) { console.error("مفيش سطر adapter.js في index.html — البناء وقف."); process.exit(1); }
  html = html.slice(0, at) + `<script src="preview-demo.js?v=${build}"></script>` + html.slice(at);
}
html = html.replace("</head>", `<meta name="academy-build" content="${build}">\n<meta name="preview-demo" content="1">\n</head>`);
writeFileSync(page, html);

writeFileSync(join(out, "preview-build.json"), JSON.stringify({
  build, commit, at: now.toISOString(), mode: "PREVIEW_DEMO",
  note: "نسخة معاينة — بيانات تجريبية، مفيش تسجيل دخول حقيقي ولا نداءات للسيرفر.",
}, null, 2));

/* الملفات اللي مالهاش لازمة في المعاينة (نسخ قديمة وتطبيق أندرويد) */
for (const dead of ["v2", "desktop", "store"]) {
  const p = join(out, dead);
  if (existsSync(p)) rmSync(p, { recursive: true, force: true });
}

console.log("تم بناء المعاينة: " + out);
console.log("build=" + build + " commit=" + commit);
