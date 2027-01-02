/* فحص تعارض الأسماء بين سكربتات كل صفحة على حدة.
   السكربتات بتتحمّل كلها في نفس النطاق العام، فأي const/let/function بنفس
   الاسم في ملفين على نفس الصفحة بيكسر الملف التاني كله من غير أي رسالة.
   الصفحات: index.html · admin.html · account/index.html
   التشغيل: node academy/tests/bindings.mjs */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pages = ["index.html", "admin.html", join("account", "index.html")];

function scriptsOf(htmlPath) {
  const html = readFileSync(join(dir, htmlPath), "utf8");
  const out = [];
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
    const src = m[1].split("?")[0];
    if (/^https?:/.test(src)) continue;
    const p = join(dir, htmlPath.includes("account") ? "account" : "", src.replace(/^\.\.\//, ""));
    const rel = p.startsWith(dir + "/account/") ? p.slice(dir.length + 1) : p.slice(dir.length + 1);
    if (existsSync(p)) out.push(rel);
  }
  return out;
}

function namesOf(relPath) {
  const text = readFileSync(join(dir, relPath), "utf8");
  const out = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/);
    if (m) out.push(m[1]);
  }
  return out;
}

let bad = 0;
for (const page of pages) {
  const scripts = scriptsOf(page);
  const owner = new Map();
  const clashes = [];
  for (const file of scripts) {
    for (const name of namesOf(file)) {
      if (owner.has(name) && owner.get(name) !== file) clashes.push(`${name}: ${owner.get(name)} ↔ ${file}`);
      else owner.set(name, file);
    }
  }
  if (clashes.length) {
    bad++;
    console.error(`FAIL  ${page}: تعارض أسماء\n  ` + clashes.join("\n  "));
  } else {
    console.log(`PASS  ${page} · ${scripts.length} سكربت · ${owner.size} اسم`);
  }
}
if (bad) process.exit(1);
