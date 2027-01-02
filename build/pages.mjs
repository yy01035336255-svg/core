#!/usr/bin/env node
/* ============================================================
   نسخة Cloudflare Pages — مستر يوسف
   ------------------------------------------------------------
   المشكلة اللي السكربت ده بيحلها:
   بناء جيت هاب بيولّد version.json من رقم تشغيل الـCI
   (GITHUB_RUN_NUMBER)، لكن أي بناء محلي (زي نسخة pages.dev)
   كان بياخد version.json القديم اللي في المستودع — فالمحتوى يبقى
   جديد والختم يفضل قديم.

   الحل: السكربت بيقرا رقم الإصدار المنشور فعلاً على جيت هاب،
   وبيبني نسخة Pages بنفس المولّد ونفس الرقم ونفس الكوميت،
   وبعد كده يقارن الختمين. لو مختلفين، البناء بيرفض.

   الاستخدام:
     node build/pages.mjs            بناء dist-cf برقم مطابق لجيت هاب
     node build/pages.mjs --verify   مقارنة version.json على الأصلين

   بعد البناء:
     npx wrangler@3 pages deploy dist-cf --project-name mr-youssef --branch main
     node build/pages.mjs --verify
   ============================================================ */
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const GH_URL = "https://yy01035336255-svg.github.io/core/version.json";
const CF_URL = "https://mr-youssef.pages.dev/version.json";
/* Cloudflare Pages بيرفض أي ملف أكبر من ٢٥ ميجا */
const MAX_FILE = 25 * 1024 * 1024;

/* في الـsandbox fetch بتاع نود بيمسك ساعات على الشبكة، فبنستخدم curl
   وبنرجع لـfetch لو curl مش موجود. */
const readLive = async (url) => {
  const target = url + "?t=" + Date.now();
  try {
    const { execFileSync } = await import("node:child_process");
    const out = execFileSync("curl", ["-sS", "--max-time", "20", target], { encoding: "utf8" });
    return JSON.parse(out);
  } catch (error) {
    const res = await fetch(target, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error("تعذّر قراءة " + url + " — HTTP " + res.status);
    return await res.json();
  }
};

/* ---------- المقارنة بعد الرفع ---------- */
const verify = async () => {
  const [gh, cf] = await Promise.all([readLive(GH_URL), readLive(CF_URL)]);
  console.log("جيت هاب:   " + gh.version + "  (" + gh.at + ")");
  console.log("pages.dev: " + cf.version + "  (" + cf.at + ")");
  if (String(gh.version) !== String(cf.version)) {
    console.error("✗ الختمين مختلفين — الرفع مايعتبرش ناجح.");
    process.exit(1);
  }
  console.log("✓ الختمين متطابقين");
};

/* ---------- البناء ---------- */
const build = async () => {
  const gh = await readLive(GH_URL);
  const m = String(gh.version).match(/^4\.(\d{8})\.(\d+)$/);
  if (!m) throw new Error("رقم غير متوقع على جيت هاب: " + gh.version);
  const runNo = m[2];
  console.log("المنشور على جيت هاب: " + gh.version + " (تشغيل " + runNo + ")");

  /* نفس المولّد: build.mjs بيفهم GITHUB_RUN_NUMBER وبيطلع نفس الرقم */
  const env = { ...process.env, GITHUB_RUN_NUMBER: runNo };
  delete env.GITHUB_REDIRECT; /* نسخة pages.dev من غير تحويل جيت هاب */

  let r = spawnSync(process.execPath, [join(root, "build/build.mjs")], { cwd: root, env, stdio: "inherit" });
  if (r.status !== 0) { console.error("✗ البناء فشل"); process.exit(1); }

  r = spawnSync(process.execPath, [join(root, "build/pack.mjs")], { cwd: root, env: { ...env, DIST_DIR: "dist-cf" }, stdio: "inherit" });
  if (r.status !== 0) { console.error("✗ تجهيز dist-cf فشل"); process.exit(1); }

  const dist = join(root, "dist-cf");
  const zip = join(dist, "platform.zip");
  if (existsSync(zip)) { rmSync(zip); console.log("اتشال platform.zip — أكبر من حد ٢٥ ميجا"); }

  const tooBig = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (s.size > MAX_FILE) tooBig.push(p.slice(dist.length + 1) + " (" + (s.size / 1048576).toFixed(1) + " ميجا)");
    }
  };
  walk(dist);
  if (tooBig.length) { console.error("✗ ملفات فوق حد ٢٥ ميجا:\n  " + tooBig.join("\n  ")); process.exit(1); }

  const built = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
  if (String(built.version) !== String(gh.version)) {
    console.error("✗ dist-cf/version.json = " + built.version + " وجيت هاب = " + gh.version);
    process.exit(1);
  }
  console.log("✓ dist-cf/version.json = " + built.version + " (مطابق لجيت هاب)");
};

if (process.argv.includes("--verify")) await verify();
else await build();
