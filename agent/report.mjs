#!/usr/bin/env node
/* ============================================================
   التقرير اليومي — بيتولّد لوحده من غير ما حد يفتح حاجة
   ------------------------------------------------------------
   بيتشغّل من GitHub Actions كل يوم (وكمان يدويًا لو احتجت)، وبيعمل:
     ١) يدخل بحساب الإيجنت (نفس حساب run.mjs) — مش بحساب المستخدم.
     ٢) يقرا طابور الأوامر وسجل المحاولات لآخر ٢٤ ساعة.
     ٣) يعدّ المواقع اللي اتبنت في آخر ٢٤ ساعة من تاريخ المستودع.
     ٤) يحفظ التقرير في watch_reports (بيظهر في التطبيق + إشعار)
        وفي reports/daily/latest.json (بيتعرض في صفحة المتابعة).
   ============================================================ */
import { writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadStages, stageLines } from "./stages.mjs";

const SB = (process.env.SB_URL || "https://jbmhwoxrvcokvsaerlla.supabase.co").replace(/\/+$/, "");
const KEY = process.env.SB_KEY || "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
const EMAIL = process.env.AGENT_EMAIL || "";
const PASS = process.env.AGENT_PASSWORD || "";
const GH = process.env.GH_TOKEN || "";
const REPO = process.env.CORE_REPO || "yy01035336255-svg/core";
const OWNER = process.env.OWNER_UID || "239d4a93-00e1-4363-b561-aac117eab53d";
const SINCE = new Date(Date.now() - 24 * 3600 * 1000);
// --text-only: يطبع التقرير بس من غير أي حفظ أو إشعار (للاختبار)
const TEXT_ONLY = process.argv.includes("--text-only");

let TOKEN = "";

async function signIn() {
  if (!EMAIL || !PASS) throw new Error("مفيش بيانات حساب الإيجنت");
  const response = await fetch(SB + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token) throw new Error("دخول حساب الإيجنت فشل: " + (data && data.msg ? data.msg : response.status));
  TOKEN = data.access_token;
}

async function rest(path, options = {}) {
  const response = await fetch(SB + "/rest/v1" + path, {
    method: options.method || "GET",
    headers: {
      apikey: KEY,
      Authorization: "Bearer " + TOKEN,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (error) { data = null; }
  return { ok: response.ok, status: response.status, data };
}

/* ---------- الأرقام ---------- */

async function queueStats() {
  let rows = [];
  const withTime = await rest("/agent_queue?select=id,command,status,note,created_at&order=id.desc&limit=200");
  if (withTime.ok && Array.isArray(withTime.data)) rows = withTime.data;
  else {
    const plain = await rest("/agent_queue?select=id,command,status,note&order=id.desc&limit=200");
    rows = plain.ok && Array.isArray(plain.data) ? plain.data : [];
  }
  const recent = rows.filter((row) => {
    if (!row.created_at) return true;
    const at = new Date(row.created_at);
    return !isNaN(at) && at >= SINCE;
  });
  const count = (status) => recent.filter((row) => row.status === status).length;
  return {
    total: recent.length,
    done: count("done"),
    failed: count("failed"),
    queued: count("queued"),
    running: count("running"),
    rejected: count("rejected"),
    last: recent.slice(0, 5).map((row) => ({ command: String(row.command || "").slice(0, 60), status: row.status, note: String(row.note || "").slice(0, 80) })),
  };
}

async function sitesBuilt() {
  if (!GH) return { count: 0, names: [] };
  const url = "https://api.github.com/repos/" + REPO + "/commits?path=sites&since=" + SINCE.toISOString() + "&per_page=100";
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + GH, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (!response.ok) return { count: 0, names: [], error: "HTTP " + response.status };
  const commits = await response.json().catch(() => []);
  const names = new Set();
  for (const commit of Array.isArray(commits) ? commits : []) {
    const message = String((commit.commit && commit.commit.message) || "");
    const match = message.match(/studio:\s*([a-z0-9-]+)/i);
    if (match) names.add(match[1]);
  }
  return { count: names.size, names: Array.from(names).slice(0, 6), commits: Array.isArray(commits) ? commits.length : 0 };
}

/* ---------- التقرير ---------- */

export function buildText(queue, sites, stageBlock = [], authError = "") {
  const lines = [];
  if (!queue) {
    lines.push("طابور الأوامر: مش متاح النهاردة — دخول حساب الإيجنت فشل" + (authError ? " (" + authError + ")" : "") + ".");
    lines.push("باقي التقرير من المستودع مباشرة: المواقع والمراحل.");
  } else {
  lines.push("أوامر: " + queue.total + " في آخر ٢٤ ساعة — نجح " + queue.done + " · فشل " + queue.failed + " · مستني " + queue.queued + (queue.running ? " · شغال " + queue.running : ""));
  if (queue.last.length) {
    lines.push("آخر الأوامر: " + queue.last.map((row) => row.command + " (" + row.status + ")").join(" · "));
  } else {
    lines.push("مفيش أوامر اتسجلت في آخر ٢٤ ساعة.");
  }
  lines.push(sites.count ? "مواقع اتبنت: " + sites.count + " — " + sites.names.join(" · ") : "مفيش مواقع جديدة اتبنت في آخر ٢٤ ساعة.");
  }
  const needs = [];
  if (!queue) needs.push("الدخول لحساب الإيجنت فشل — محتاج تحديث السر");
  if (queue && queue.failed) needs.push(queue.failed + " أمر فشل ومحتاج مراجعة");
  if (queue && queue.queued > 3) needs.push(queue.queued + " أمر مستني دورهم — الطابور واقف أو بطيء");
  if (queue && queue.running > 2) needs.push(queue.running + " أمر شغال في نفس الوقت — ممكن يكون في تعليق");
  if (stageBlock.length) {
    lines.push("");
    lines.push(...stageBlock);
  }
  lines.push("");
  lines.push(needs.length ? "محتاج منك: " + needs.join(" · ") : "مفيش حاجة محتاجة منك النهارده.");
  return lines.join("\n");
}

async function main() {
  // لو الدخول فشل، التقرير مايقفش: بنكتب اللي نعرفه ونقول بصراحة إن الطابور مش متاح.
  let authError = "";
  let queue = null;
  try {
    await signIn();
    queue = await queueStats();
  } catch (error) {
    authError = error && error.message ? error.message : String(error);
    console.log("تنبيه: " + authError);
  }
  const sites = await sitesBuilt();
  let stages = { title: "الخطة", stages: [] };
  let stageBlock = [];
  try {
    stages = loadStages();
    stageBlock = stageLines(stages);
  } catch (error) {
    stageBlock = ["المراحل: مقدرتش أقرا agent/stages.json (" + (error && error.message ? error.message : error) + ")"];
  }
  const text = buildText(queue, sites, stageBlock, authError);
  const today = new Date().toISOString().slice(0, 10);

  if (TEXT_ONLY) {
    console.log("(تجربة) التقرير مطبوع تحت — مفيش حفظ ومفيش إشعار.\n");
    console.log(text);
    return;
  }

  let saved = { ok: false, status: 0 };
  if (queue) {
    saved = await rest("/watch_reports", {
      method: "POST",
      prefer: "return=minimal",
      body: [{ user_id: OWNER, title: "التقرير اليومي — " + today, kind: "daily", body: text.slice(0, 900) }],
    });
    console.log("التقرير: " + (saved.ok ? "اتحفظ في watch_reports" : "فشل الحفظ (" + saved.status + ")"));
  } else {
    console.log("التقرير: اتحفظ في الملف بس (مفيش إشعار — الدخول فشل)");
  }
  console.log(text);

  const payload = {
    at: new Date().toISOString(),
    date: today,
    queue: queue,
    sites: sites,
    stages: stages.stages || [],
    text: text,
    saved: saved.ok,
    auth_error: authError || null,
  };
  let fileWritten = false;
  try {
    mkdirSync("reports/daily", { recursive: true });
    writeFileSync("reports/daily/latest.json", JSON.stringify(payload, null, 2) + "\n", "utf8");
    fileWritten = true;
    console.log("reports/daily/latest.json اتكتب");
  } catch (error) {
    console.log("مقدرتش أكتب الملف: " + (error && error.message));
  }
  // بنفشل بس لو مفيش لا حفظ ولا ملف — غير كده التقرير وصل للصفحة وده اللي يهم.
  if (!saved.ok && !fileWritten) process.exit(1);
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((error) => {
    console.log("فشل: " + (error && error.message ? error.message : error));
    process.exit(1);
  });
}
