#!/usr/bin/env node
/* ============================================================
   فحص التشغيل الذاتي — بيتشغّل من health.yml كل نص ساعة
   ------------------------------------------------------------
   بيسأل: الطابور فيه كام مستني؟ كام فشل؟ آخر مرة الإيجنت اشتغل
   إمتى؟ آخر run في Actions نتيجته إيه؟ وبيكتب ده في assets/health.json
   اللي صفحة المتابعة والتطبيق بيقروه. لو التشغيل واقف بيعلّم
   status=down عشان الإصلاح الذاتي في health.yml يتنفّذ.
   ============================================================ */

const SB = (process.env.SB_URL || "https://jbmhwoxrvcokvsaerlla.supabase.co").replace(/\/+$/, "");
const KEY = process.env.SB_KEY || "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
const EMAIL = process.env.AGENT_EMAIL || "";
const PASS = process.env.AGENT_PASSWORD || "";
const GH = process.env.GH_TOKEN || "";
const REPO = process.env.CORE_REPO || "yy01035336255-svg/core";
const STALE_MINUTES = 45;

let TOKEN = "";

async function signIn() {
  if (!EMAIL || !PASS) throw new Error("مفيش بيانات حساب الإيجنت");
  const response = await fetch(SB + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token) throw new Error("دخول فشل: " + (data && data.msg ? data.msg : response.status));
  TOKEN = data.access_token;
}

async function rest(path) {
  const response = await fetch(SB + "/rest/v1" + path, {
    headers: { apikey: KEY, Authorization: "Bearer " + TOKEN, Accept: "application/json" },
  });
  if (!response.ok) return { ok: false, status: response.status, data: null };
  return { ok: true, status: response.status, data: await response.json().catch(() => null) };
}

async function lastRun() {
  if (!GH) return null;
  const response = await fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/agent-run.yml/runs?per_page=1", {
    headers: { Authorization: "Bearer " + GH, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  const run = body && body.workflow_runs && body.workflow_runs[0];
  if (!run) return null;
  return { at: run.updated_at || run.created_at, conclusion: run.conclusion || run.status, url: run.html_url };
}

function minutesSince(iso) {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (isNaN(at)) return null;
  return Math.round((Date.now() - at) / 60000);
}

async function main() {
  await signIn();

  const queue = await rest("/agent_queue?select=status");
  const rows = queue.ok && Array.isArray(queue.data) ? queue.data : [];
  const count = (status) => rows.filter((row) => row.status === status).length;

  const logs = await rest("/agent_logs?select=id,created_at&order=id.desc&limit=1");
  const lastLog = logs.ok && Array.isArray(logs.data) && logs.data[0] ? logs.data[0].created_at : null;
  const run = await lastRun();

  const waiting = count("queued");
  const failed = count("failed");
  const running = count("running");

  // آخر نشاط = الأحدث بين آخر سطر في سجل الإيجنت وآخر run للوكيل
  const logIdle = minutesSince(lastLog);
  const runIdle = minutesSince(run && run.at);
  const idle = logIdle === null ? runIdle : (runIdle === null ? logIdle : Math.min(logIdle, runIdle));
  const stalled = idle === null || idle > STALE_MINUTES;
  const runBad = !!(run && run.conclusion && run.conclusion !== "success");

  health.queue = {
    waiting: waiting,
    failed: failed,
    running: running,
    last_log_at: lastLog,
    last_run_at: run ? run.at : null,
    last_run_conclusion: run ? run.conclusion : null,
    idle_minutes: idle,
    stalled: stalled,
    checked_at: new Date().toISOString(),
  };

  // بنكتب صف واحد بس في agent_logs (source=health) — صفحة المتابعة بتقراه
  // من غير أي كوميت على main
  const payload = {
    waiting: waiting,
    failed: failed,
    running: running,
    last_log_at: lastLog,
    last_run_at: run ? run.at : null,
    last_run_conclusion: run ? run.conclusion : null,
    idle_minutes: idle,
    stalled: stalled,
    checked_at: new Date().toISOString(),
  };
  const parts = [];
  parts.push(stalled ? "التشغيل الذاتي واقف: آخر نشاط من " + (idle === null ? "مش معروف" : idle + " دقيقة") : "التشغيل شغال (آخر نشاط من " + idle + " دقيقة)");
  if (runBad) parts.push("آخر run " + run.conclusion);
  if (failed) parts.push(failed + " أمر فشل");
  if (waiting) parts.push(waiting + " أمر مستني");
  payload.note = parts.join(" · ");

  await fetch(SB + "/rest/v1/agent_logs?source=eq.health", {
    method: "DELETE",
    headers: { apikey: KEY, Authorization: "Bearer " + TOKEN, Prefer: "return=minimal" },
  });
  const saved = await fetch(SB + "/rest/v1/agent_logs", {
    method: "POST",
    headers: { apikey: KEY, Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify([{ tool: "health", ok: !stalled, note: JSON.stringify(payload), ms: 0, source: "health" }]),
  });
  console.log(JSON.stringify(payload));
  console.log("حفظ الحالة: " + (saved.ok ? "تمام" : "فشل " + saved.status));
  if (!saved.ok) process.exit(1);
}

main().catch((error) => {
  console.log("فشل الفحص: " + (error && error.message ? error.message : error));
  process.exit(1);
});
