#!/usr/bin/env node
/* ============================================================
   تحقق على الملف اللايف — مستر يوسف
   ------------------------------------------------------------
   بيجيب assets/fb-rest.js من الأصل المنشور فعلاً (مش من المستودع)،
   وبيشغّل عليه نفس اختبارات assets/fb-rest.test.mjs.

   الاستخدام:
     node assets/verify-live.mjs                       (pages.dev + الـworker)
     node assets/verify-live.mjs https://example.com   (أصل واحد أو أكتر)
   ============================================================ */
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

/* الملف ده عايش جنب fb-rest.test.mjs في assets/ */
const BASE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const origins = args.length
  ? args
  : ["https://mr-youssef.pages.dev", "https://core.yy01035336255.workers.dev"];

let bad = 0;
for (const origin of origins) {
  const url = origin.replace(/\/$/, "") + "/assets/fb-rest.js";
  const dir = mkdtempSync(join(tmpdir(), "fb-live-"));
  process.stdout.write("\n=== " + url + "\n");
  try {
    const src = execFileSync("curl", ["-sS", "--max-time", "30", "-w", "\n%{http_code}", url], { encoding: "utf8" });
    const cut = src.lastIndexOf("\n");
    const code = src.slice(cut + 1).trim();
    const body = src.slice(0, cut);
    if (code !== "200" || !body.length) throw new Error("HTTP " + code);
    execFileSync("bash", ["-c", "cat > " + join(dir, "fb-rest.js")], { input: body });
    console.log("اتحمّل: " + body.length + " بايت");
  } catch (error) {
    console.log("✗ تعذّر تحميل الملف اللايف: " + error.message);
    bad++;
    continue;
  }
  copyFileSync(join(BASE, "fb-rest.test.mjs"), join(dir, "fb-rest.test.mjs"));
  try {
    const out = execFileSync(process.execPath, [join(dir, "fb-rest.test.mjs")], { encoding: "utf8", cwd: dir });
    console.log(out.trim().split("\n").slice(-1)[0]);
    const line = out.split("\n").filter((l) => l.indexOf("نتيجة:") > -1).pop() || "";
    const m = line.match(/نتيجة: (\d+) نجح، (\d+) فشل/);
    if (!m || Number(m[2]) > 0) bad++;
    for (const key of ["limit وصل للاستعلام", "orderBy اتبعت (حقل واحد بدون فلتر)", "فلتر + ترتيب: مفيش limit على الاستعلام"]) {
      console.log((out.indexOf("✓ " + key) > -1 ? "  ✓ " : "  ✗ ") + key);
    }
  } catch (error) {
    console.log("✗ الاختبارات فشلت على الملف اللايف");
    if (error.stdout) console.log(String(error.stdout).trim().split("\n").slice(-6).join("\n"));
    bad++;
  }
}
console.log(bad ? "\n✗ أصل واحد أو أكتر فشل" : "\n✓ كل الأصول نجحت");
process.exit(bad ? 1 : 0);
