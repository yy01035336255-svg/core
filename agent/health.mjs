#!/usr/bin/env node
/* ============================================================
   فحص التشغيل الذاتي — المسار الحقيقي (worker/core على Firestore)
   ------------------------------------------------------------
   النسخة القديمة كانت بتدخل بحساب الإيجنت على سوبابيز وتكتب في agent_logs.
   الحساب ده اتقفل والمسار اتقاعد (٢٩/١٢)، فبقى الفحص بيسأل نفس المسار اللي
   التنفيذ بيشتغل منه فعلًا: worker/core — هل هو رادّ؟ وهل بيخدم اللوحة؟
   وكمان بيسجّل نتيجة آخر تشغيل مكتمل لـagent-run لو GH_TOKEN موجود.

   الخروج بكود ١ لو المسار الحقيقي مش رادّ. مفيش `|| true` في الـworkflow،
   فالوقفة بتبان في Actions بدل ما تتخبى.
   ============================================================ */

const WORKER = (process.env.WORKER_URL || "https://core.yy01035336255.workers.dev").replace(/\/+$/, "");
const REPO = process.env.CORE_REPO || "yy01035336255-svg/core";
const GH = process.env.GH_TOKEN || "";

async function get(url, headers) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { headers: headers || {}, signal: ctrl.signal });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch (error) {
    return { ok: false, status: 0, text: String((error && error.message) || error) };
  } finally {
    clearTimeout(timer);
  }
}

/* آخر تشغيل *مكتمل* لـagent-run — التشغيل الحالي بيبقى in_progress فبيتخطى */
async function lastRun() {
  if (!GH) return null;
  const res = await get(
    "https://api.github.com/repos/" + REPO + "/actions/workflows/agent-run.yml/runs?per_page=5",
    { Authorization: "Bearer " + GH, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
  );
  if (!res.ok) return null;
  let body = null;
  try { body = JSON.parse(res.text); } catch { body = null; }
  const runs = (body && body.workflow_runs) || [];
  const done = runs.filter((row) => row.status === "completed")[0];
  if (!done) return null;
  return { at: done.updated_at || done.created_at, conclusion: done.conclusion || done.status, url: done.html_url };
}

async function main() {
  const health = await get(WORKER + "/api/tokens/health");
  let healthBody = null;
  try { healthBody = JSON.parse(health.text); } catch { healthBody = null; }
  const root = await get(WORKER + "/");
  const run = await lastRun();

  const workerUp = Boolean(health.ok && healthBody && healthBody.ok === true);
  const panelUp = Boolean(root.ok && /<html/i.test(root.text));

  console.log("worker/core: " + (workerUp ? "شغال (200)" : "مش رادّ (" + (health.status || "خطأ") + ")"));
  if (workerUp) {
    console.log("vault_ready: " + String(healthBody.vault_ready) + " · platform_gemini: " + String(healthBody.platform_gemini));
  }
  console.log("اللوحة من الـworker: " + (panelUp ? "بتتخدم (200)" : "مش بتتخدم (" + (root.status || "خطأ") + ")"));
  if (run) {
    console.log("آخر agent-run مكتمل: " + String(run.at).replace("T", " ").slice(0, 16) + " · " + run.conclusion);
  } else {
    console.log("آخر agent-run مكتمل: مش معروف (مفيش GH_TOKEN)");
  }

  console.log("HEALTH " + JSON.stringify({
    checked_at: new Date().toISOString(),
    worker_ok: workerUp,
    panel_ok: panelUp,
    last_run_at: run ? run.at : null,
    last_run_conclusion: run ? run.conclusion : null,
  }));

  if (!workerUp) {
    console.error("FAIL: worker/core مش رادّ — التنفيذ الذاتي واقف.");
    process.exit(1);
  }
  if (!panelUp) {
    console.error("FAIL: الـworker مش بيخدم اللوحة.");
    process.exit(1);
  }
  console.log("OK");
}

main().catch((error) => {
  console.error("FAIL: " + String((error && error.message) || error));
  process.exit(1);
});
