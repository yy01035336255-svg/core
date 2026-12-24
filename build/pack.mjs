#!/usr/bin/env node
/* ============================================================
   تجهيز مجلد النشر — مستر يوسف
   ------------------------------------------------------------
   بعد البناء، بيلف الملفات اللي الموقع محتاجها بس ويحطها في dist/:
   الصفحة، الأصول، الأيقونات، المانيفست، عامل الخدمة، الصفحات الجاهزة،
   ومعاهم مجلدات hub/ و studio/ و ui/ (أدوات مستقلة ليها صفحتها).
   الاستخدام: node build/pack.mjs
   ============================================================ */
import { rmSync, mkdirSync, cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const files = ["index.html", "manifest.webmanifest", "sw.js", "version.json"];
const dirs = ["assets", "sites", "hub", "studio", "ui", "export", "data", "project", "shared", "agent", "stock", "books", "operations", "content", "front", "code", "automation", "files"];
const icons = readdirSync(root).filter((name) => /^icon-.*\.(png|svg)$/.test(name));

let count = 0;
for (const file of files) {
  const from = join(root, file);
  if (!existsSync(from)) { console.error("ناقص: " + file); process.exit(1); }
  cpSync(from, join(dist, file));
  count += 1;
}
for (const dir of dirs) {
  const from = join(root, dir);
  if (!existsSync(from)) continue;
  cpSync(from, join(dist, dir), { recursive: true });
  count += readdirSync(from).length;
}

// ملفات الجافاسكريبت الأصلية مش محتاجة تتنشر: الباندل لوحده هو اللي بيشتغل
const builtAssets = join(dist, "assets");
if (existsSync(builtAssets)) {
  for (const name of readdirSync(builtAssets)) {
    if (!name.endsWith(".js")) continue;
    if (name === "bundle.min.js") continue;
    rmSync(join(builtAssets, name));
  }
}
for (const icon of icons) {
  cpSync(join(root, icon), join(dist, icon));
  count += 1;
}

// نسخة قديمة من الستايل/السكريبتات مش محتاجة تتنشر
for (const stale of ["assets/styles.css"]) {
  const path = join(dist, stale);
  if (existsSync(path)) rmSync(path);
}

const walk = (dir) => readdirSync(dir).reduce((total, name) => {
  const full = join(dir, name);
  return total + (statSync(full).isDirectory() ? walk(full) : statSync(full).size);
}, 0);

console.log("dist جاهز: " + count + " ملف، " + (walk(dist) / 1024 / 1024).toFixed(2) + " ميجا");
