#!/usr/bin/env node
/* ============================================================
   جسر تنفيذ الطرفية
   ------------------------------------------------------------
   run:   بيقرا term/*.cmd، بيتحقق من الأمر، بينفذه، وبيكتب النتيجة.
   push:  بيرفع النتيجة على نفس الفرع، وبينضّف فروع term-* القديمة.
   الأمر بيتنفذ من غير شل: مفيش | > ; & $( ) ولا أي حاجة تانية.
   ============================================================ */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { join } from "node:path";

const ALLOW = ["pwd", "ls", "cat", "head", "tail", "wc", "grep", "find", "du", "df",
  "date", "whoami", "uname", "node", "python3", "git", "echo", "file", "stat",
  "sha256sum", "sort", "uniq", "cut", "tr", "jq"];
const MAX_OUT = 8000;
const MAX_LINES = 200;
const TIMEOUT_MS = 20000;
const DIR = "term";
const mode = process.argv[2] || "run";

function fail(msg) { console.error(msg); process.exit(1); }

function validate(cmd) {
  if (!cmd) return "الأمر فاضي";
  if (cmd.length > 300) return "الأمر طويل (الحد 300 حرف)";
  const words = cmd.trim().split(/\s+/);
  const prog = words[0];
  if (!ALLOW.includes(prog)) return "الأمر مش في القائمة المسموحة: " + prog;
  for (const w of words.slice(1)) {
    if (w.includes("..")) return "ممنوع .. في المسارات";
    if (w.startsWith("/")) return "ممنوع المسار المطلق: " + w;
    if (!/^[A-Za-z0-9_.\/:=\-,+@*]+$/.test(w)) return "فيه رموز ممنوعة في: " + w;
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

function runOne(file) {
  const token = file.replace(/\.cmd$/, "");
  const raw = readFileSync(join(DIR, file), "utf8").trim();
  const problem = validate(raw);
  const base = { cmd: raw, at: new Date().toISOString(), runner: "GitHub Actions / ubuntu-latest" };
  if (problem) {
    return Object.assign(base, { ok: false, code: 126, out: "", err: "مرفوض: " + problem, ms: 0 });
  }
  const words = raw.split(/\s+/);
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
  if (!files.length) fail("مفيش أمر في " + DIR);
  for (const file of files) {
    const token = file.replace(/\.cmd$/, "");
    const result = runOne(file);
    writeFileSync(join(DIR, token + ".out.json"), JSON.stringify(result, null, 2) + "\n");
    console.log("[" + token + "] " + (result.ok ? "OK" : "FAIL") + " — " + result.cmd);
  }
  process.exit(0);
}

if (mode === "push") {
  const name = process.env.GITHUB_REF_NAME || "";
  const repo = process.env.GITHUB_REPOSITORY || "";
  const token = process.env.TOKEN || "";
  const branch = name;
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: "pipe" });
  git("config", "user.name", "terminal");
  git("config", "user.email", "terminal@users.noreply.github.com");
  git("add", DIR);
  try { git("commit", "-m", "terminal: نتيجة " + branch); } catch (e) { console.log("مفيش تغيير للكوميت"); }
  if (token) {
    const url = "https://x-access-token:" + token + "@github.com/" + repo + ".git";
    git("push", url, "HEAD:" + branch);
    console.log("اترفع على " + branch);
  } else {
    console.log("مفيش توكن — النتيجة مش هتترفع");
  }
  /* تنضيف فروع term-* الأقدم من يوم (ما عدا الفرع الحالي) */
  try {
    const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
    const refs = await (await fetch("https://api.github.com/repos/" + repo + "/git/matching-refs/heads/term-", { headers })).json();
    const now = Date.now();
    for (const ref of (Array.isArray(refs) ? refs.slice(0, 30) : [])) {
      const b = ref.ref.replace("refs/heads/", "");
      if (b === branch) continue;
      const c = await (await fetch("https://api.github.com/repos/" + repo + "/commits/" + ref.object.sha, { headers })).json();
      const when = Date.parse((c && c.commit && c.commit.committer && c.commit.committer.date) || 0);
      if (when && now - when > 24 * 3600 * 1000) {
        await fetch("https://api.github.com/repos/" + repo + "/git/refs/heads/" + b, { method: "DELETE", headers });
        console.log("اتشال الفرع القديم: " + b);
      }
    }
  } catch (e) {
    console.log("التنضيف اتخطى: " + e.message);
  }
  process.exit(0);
}

fail("وضع مش معروف: " + mode);
