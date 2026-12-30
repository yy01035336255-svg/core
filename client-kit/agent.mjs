#!/usr/bin/env node
/* ============================================================
   وكيل المشاريع — بينفّذ طلبات العملاء لوحده
   ------------------------------------------------------------
   المسار: طلب في الطابور → بناء من القالب → فحص التسليم →
   نشر على Cloudflare Pages → تحديث السجل بالنتيجة واللينك.

   المتغيرات (من بيئة GitHub Actions، مش من الكود):
     SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY · OWNER_UID
     CLOUDFLARE_API_TOKEN · CLOUDFLARE_ACCOUNT_ID

   أوضاع التشغيل:
     node client-kit/agent.mjs --file queue.json     محلي: طلبات من ملف
     node client-kit/agent.mjs                       من الطابور في Supabase
   بدون CLOUDFLARE_API_TOKEN بينفّذ كل حاجة ما عدا النشر
   (status = built_not_published) — عشان الاختبار المحلي يبقى آمن.
   ============================================================ */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const REPO = path.resolve(ROOT, "..");
const args = process.argv.slice(2);
const fileArg = args.indexOf("--file") > -1 ? args[args.indexOf("--file") + 1] : "";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const OWNER_UID = process.env.OWNER_UID || "";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";
const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "";

function log(message) { console.log("[agent] " + message); }

async function sb(pathname, options) {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("مفيش اتصال بقاعدة البيانات");
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + pathname, Object.assign({
    headers: {
      apikey: SERVICE_KEY,
      Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    }
  }, options || {}));
  const text = await response.text();
  if (!response.ok) throw new Error("Supabase " + response.status + ": " + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

async function loadQueue() {
  if (fileArg) {
    const rows = JSON.parse(fs.readFileSync(fileArg, "utf8"));
    return Array.isArray(rows) ? rows : [];
  }
  return await sb("client_requests?status=eq.queued&order=created_at.asc&limit=5");
}

async function setStatus(id, status, note, url) {
  if (fileArg) return;
  await sb("client_requests?id=eq." + encodeURIComponent(id), {
    method: "PATCH",
    body: JSON.stringify({ status: status, note: note || "", result_url: url || null, updated_at: new Date().toISOString() })
  });
}

async function startRun(row) {
  const record = {
    request_id: row.id || null,
    slug: (row.payload && row.payload.slug) || "",
    status: "running",
    started_at: new Date().toISOString()
  };
  if (fileArg) return record;
  const out = await sb("client_runs", { method: "POST", body: JSON.stringify(record) });
  return Array.isArray(out) ? out[0] : record;
}

async function finishRun(run, patch) {
  if (fileArg || !run || !run.id) return;
  await sb("client_runs?id=eq." + encodeURIComponent(run.id), {
    method: "PATCH",
    body: JSON.stringify(Object.assign({ finished_at: new Date().toISOString() }, patch))
  });
}

function runNode(script, scriptArgs) {
  try {
    const out = execFileSync(process.execPath, [path.join(ROOT, script)].concat(scriptArgs), { cwd: REPO, encoding: "utf8" });
    return { ok: true, out: out.trim() };
  } catch (error) {
    return { ok: false, out: String((error.stdout || "") + (error.stderr || "")).trim() };
  }
}

function publish(slug, dir) {
  if (!CF_TOKEN || !CF_ACCOUNT) return { ok: false, skipped: true, note: "مفيش توكن Cloudflare — البناء والفحص خلصوا والنشر مستني" };
  try {
    const out = execFileSync("npx", ["--yes", "wrangler@4", "pages", "deploy", dir,
      "--project-name", slug, "--branch", "main", "--commit-dirty=true"], {
      cwd: REPO,
      encoding: "utf8",
      env: Object.assign({}, process.env, { CLOUDFLARE_API_TOKEN: CF_TOKEN, CLOUDFLARE_ACCOUNT_ID: CF_ACCOUNT })
    });
    const match = out.match(/https:\/\/[a-z0-9-]+\.pages\.dev/i);
    return { ok: true, url: match ? match[0] : "https://" + slug + ".pages.dev", out: out.slice(-400) };
  } catch (error) {
    return { ok: false, out: String((error.stdout || "") + (error.stderr || "")).slice(-500) };
  }
}

async function handle(row) {
  const payload = row.payload || row;
  const slug = String(payload.slug || "").trim();
  if (!slug) return { status: "failed", note: "الطلب من غير slug" };
  if (OWNER_UID && row.user_id && String(row.user_id) !== String(OWNER_UID)) {
    return { status: "rejected", note: "طلب مش من صاحب المنصة" };
  }

  const run = await startRun(row);
  await setStatus(row.id, "running", "", null);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "client-"));
  const clientFile = path.join(work, "client.json");
  fs.writeFileSync(clientFile, JSON.stringify(payload, null, 2), "utf8");
  const outDir = path.join(work, "site");

  const built = runNode("generate.mjs", [clientFile, outDir]);
  if (!built.ok) {
    await finishRun(run, { status: "failed", step: "build", note: built.out.slice(0, 400) });
    await setStatus(row.id, "failed", "البناء فشل: " + built.out.slice(0, 300), null);
    return { status: "failed", note: built.out };
  }

  const checked = runNode("check.mjs", [outDir, "--trap", String(payload.trap || "")]);
  if (!checked.ok) {
    await finishRun(run, { status: "failed", step: "check", note: checked.out.slice(0, 400) });
    await setStatus(row.id, "failed", "فحص التسليم فشل: " + checked.out.slice(-300), null);
    return { status: "failed", note: checked.out };
  }

  const outZips = path.join(REPO, "dist-clients");
  fs.mkdirSync(outZips, { recursive: true });
  const zipPath = path.join(outZips, slug + ".zip");
  try { execFileSync("zip", ["-qr", zipPath, "."], { cwd: outDir }); } catch (error) { /* الـzip اختياري */ }

  const shipped = publish(slug, outDir);
  const status = shipped.ok ? "done" : (shipped.skipped ? "built_not_published" : "failed");
  await finishRun(run, {
    status: status,
    step: shipped.ok ? "published" : "publish",
    result_url: shipped.url || null,
    note: shipped.ok ? "اتنشر" : (shipped.note || String(shipped.out || "").slice(0, 300))
  });
  await setStatus(row.id, status, shipped.ok ? "اتنشر" : (shipped.note || "النشر فشل"), shipped.url || null);
  return { status: status, url: shipped.url || "", note: shipped.note || "" };
}

/* لو مفاتيح قاعدة البيانات مش متظبّطة (سر ناقص في GitHub)، الوكيل مالوش أي شغل
   يقدر يعمله — قبل كده كان بيرمي استثناء ويطلع أحمر كل ١٠ دقايق (١٤٤ تشغيل
   فاشل في اليوم) واللون الأحمر ده كان بيغطي على أي فشل حقيقي. */
if (!SUPABASE_URL || !SERVICE_KEY) {
  const msg = "الوكيل مش متظبّط: مفاتيح قاعدة البيانات (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) مش موجودة — مفيش طلبات هتتنفّذ.";
  console.log("[agent] " + msg);
  if (process.env.GITHUB_ACTIONS) console.log("::warning::" + msg);
  process.exit(0);
}

const queue = await loadQueue();
log("طلبات في الطابور: " + queue.length);
const summary = [];
for (const row of queue) {
  const result = await handle(row);
  log((row.payload && row.payload.slug ? row.payload.slug : row.id) + " → " + result.status + (result.url ? " " + result.url : ""));
  summary.push(result);
}
log("خلص: " + summary.filter((item) => item.status === "done").length + " منشور · " + summary.filter((item) => item.status === "failed").length + " فشل");
