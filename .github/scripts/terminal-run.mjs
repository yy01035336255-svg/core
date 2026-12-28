#!/usr/bin/env node
/* ============================================================
   جسر تنفيذ الطرفية
   ------------------------------------------------------------
   run:   بيقرا term/*.cmd، بيتحقق من الأمر، بينفذه، وبيكتب
          term/out/<كود>.json، وبيشيل ملف الأمر بعد ما خلص.
   push:  بيرفع النتيجة على main، وبينضّف النتايج الأقدم من ساعتين.
   الأمر بيتنفذ من غير شل: مفيش | > ; & $( ) ولا أي حاجة تانية.
   ============================================================ */
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { join } from "node:path";

const ALLOW = ["pwd", "ls", "cat", "head", "tail", "wc", "grep", "find", "du", "df",
  "date", "whoami", "uname", "node", "python3", "git", "echo", "file", "stat",
  "sha256sum", "sort", "uniq", "cut", "tr", "jq"];
/* فلاجات بتفتح تنفيذ تاني جوه أمر مسموح (find -exec، node -e ...) — ممنوعة */
const FLAG_GUARDS = {
  find: ["-exec", "-execdir", "-ok", "-okdir", "-delete", "-fprint", "-fprintf", "-fls"],
  node: ["-e", "--eval", "-p", "--print", "-r", "--require", "--import", "--loader", "--experimental-loader"],
  python3: ["-c", "-m", "-"],
  git: ["-c", "--exec-path", "--upload-pack", "--receive-pack"],
  sort: ["-o", "--output"],
  date: ["-s", "--set"],
};
const MAX_OUT = 8000;
const MAX_LINES = 200;
const TIMEOUT_MS = 20000;
const DIR = "term";
const OUT = "term/out";
const KEEP_MS = 2 * 3600 * 1000;
const mode = process.argv[2] || "run";

const fail = (msg) => { console.error(msg); process.exit(1); };

function validate(cmd) {
  if (!cmd) return "الأمر فاضي";
  if (cmd.length > 300) return "الأمر طويل (الحد 300 حرف)";
  const words = cmd.trim().split(/\s+/);
  if (!ALLOW.includes(words[0])) return "الأمر مش في القائمة المسموحة: " + words[0];
  const guards = FLAG_GUARDS[words[0]] || [];
  for (const w of words.slice(1)) {
    if (w.includes("..")) return "ممنوع .. في المسارات";
    if (w.startsWith("/")) return "ممنوع المسار المطلق: " + w;
    if (!/^[A-Za-z0-9_.\/:=\-,+@*]+$/.test(w)) return "فيه رموز ممنوعة في: " + w;
    if (guards.indexOf(w) >= 0 || guards.indexOf(w.split("=")[0]) >= 0) {
      return "الفلاج ده ممنوع مع " + words[0] + ": " + w;
    }
  }
  return null;
}

function clip(text) {
  let s = String(text || "");
  const lines = s.split("\n");
  if (lines.length > MAX_LINES) s = lines.slice(0, MAX_LINES).join("\n") + "\n… اتقص (سقف " + MAX_LINES + " سطر)";
  if (s.length > MAX_OUT) s = s.slice(0, MAX_OUT) + "\n… اتقص (سقف " + MAX_OUT + " حرف)";
  return s;
}

function runOne(token, raw) {
  const cmd = String(raw || "").trim();
  const problem = validate(cmd);
  const base = { token, cmd, at: new Date().toISOString(), runner: "GitHub Actions / ubuntu-latest" };
  if (problem) return Object.assign(base, { ok: false, code: 126, out: "", err: "مرفوض: " + problem, ms: 0 });
  const words = cmd.split(/\s+/);
  const started = Date.now();
  const res = spawnSync(words[0], words.slice(1), {
    cwd: process.cwd(),
    timeout: TIMEOUT_MS,
    maxBuffer: 1024 * 1024,
    encoding: "utf8",
    env: { PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin", LANG: "C.UTF-8", HOME: process.env.HOME || "/home/runner" }
  });
  const ms = Date.now() - started;
  let err = res.error ? String(res.error.message) : "";
  if (res.status === null && res.signal) err = err || "اتوقف بعد " + (TIMEOUT_MS / 1000) + " ثانية (" + res.signal + ")";
  return Object.assign(base, {
    ok: res.status === 0,
    code: res.status == null ? 124 : res.status,
    out: clip(res.stdout || ""),
    err: clip(res.stderr || err),
    ms
  });
}

if (mode === "run") {
  if (!existsSync(DIR)) fail("مفيش مجلد " + DIR);
  const files = readdirSync(DIR).filter((f) => f.endsWith(".cmd"));
  if (!files.length) { console.log("مفيش أوامر"); process.exit(0); }
  mkdirSync(OUT, { recursive: true });
  for (const file of files) {
    const token = file.replace(/\.cmd$/, "");
    const result = runOne(token, readFileSync(join(DIR, file), "utf8"));
    writeFileSync(join(OUT, token + ".json"), JSON.stringify(result, null, 2) + "\n");
    rmSync(join(DIR, file), { force: true });
    console.log("[" + token + "] " + (result.ok ? "OK" : "FAIL") + " — " + result.cmd);
  }
  process.exit(0);
}

if (mode === "push") {
  const token = process.env.TOKEN || "";
  const repo = process.env.GITHUB_REPOSITORY || "";
  /* تنضيف النتايج القديمة */
  if (existsSync(OUT)) {
    for (const name of readdirSync(OUT)) {
      const full = join(OUT, name);
      try { if (Date.now() - statSync(full).mtimeMs > KEEP_MS) rmSync(full, { force: true }); } catch (e) {}
    }
  }
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: "pipe" });
  git("config", "user.name", "terminal");
  git("config", "user.email", "terminal@users.noreply.github.com");
  git("add", "-A", DIR);
  try { git("commit", "-m", "terminal: نتيجة الأمر"); } catch (e) { console.log("مفيش تغيير للكوميت"); process.exit(0); }
  if (!token) fail("مفيش توكن — النتيجة مش هتترفع");
  const url = "https://x-access-token:" + token + "@github.com/" + repo + ".git";
  let pushed = false;
  for (let attempt = 1; attempt <= 3 && !pushed; attempt++) {
    try { git("push", url, "HEAD:main"); pushed = true; }
    catch (e) { try { git("pull", "--rebase", url, "main"); } catch (e2) { console.log("pull: " + e2.message); } }
  }
  console.log(pushed ? "اترفع على main" : "الرفع فشل");
  process.exit(pushed ? 0 : 1);
}

fail("وضع مش معروف: " + mode);
