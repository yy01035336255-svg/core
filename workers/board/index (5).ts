// Worker: لوحة الحالة — بترجّع ملخّص كل مشاريع المستخدم.
// منقول من النسخة المنشورة على Supabase (board). قراءة بس — مفيش أي كتابة.

import { whoami } from "../_shared/auth.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { listDocs } from "../_shared/fsquery.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";

interface Env extends FirebaseEnv {
  OWNER_EMAIL?: string;
  WORKER_UID?: string;
  OWNER_APP_UID?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

function appUserId(env: Env, user: FirebaseUser): string {
  const owner = (env.OWNER_EMAIL || "").toLowerCase();
  if (owner && user.email === owner && env.OWNER_APP_UID) return env.OWNER_APP_UID;
  return user.uid;
}

function newest(rows: Array<Record<string, any>>, field: string): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    const value = String(row[field] || "");
    if (value && (!latest || value > latest)) latest = value;
  }
  return latest;
}

export async function board(req: Request, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const user = await whoami(req, env.FIREBASE_PROJECT_ID, { email: env.OWNER_EMAIL, uid: env.WORKER_UID });
  if (!user) return json({ error: "sign_in_required" }, 401);
  const uid = appUserId(env, user);

  const [jobList, scheduleList, formList, subList, tableList, rowList, apiList, siteList] = await Promise.all([
    listDocs(env, "job_queue", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
    listDocs(env, "tool_schedules", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
    listDocs(env, "user_forms", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
    listDocs(env, "form_submissions", { max: 500 }),
    listDocs(env, "user_tables", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
    listDocs(env, "user_rows", { max: 1000 }),
    listDocs(env, "mini_apis", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
    listDocs(env, "published_sites", { where: { user_id: uid }, order: { field: "created_at", desc: true }, limit: 50 }),
  ]);

  const failedJobs = jobList.filter((j) => j.status === "failed");
  const queuedJobs = jobList.filter((j) => j.status === "queued" || j.status === "running");
  const stoppedSchedules = scheduleList.filter((r) => r.enabled === false);
  const openForms = formList.filter((f) => f.is_open === true);

  const projects = [
    {
      key: "serverjobs", name: "مهام السيرفر", icon: "⏱",
      count: jobList.length, unit: "مهمة",
      last: newest(jobList, "created_at"),
      state: failedJobs.length ? "bad" : queuedJobs.length ? "warn" : jobList.length ? "ok" : "idle",
      note: failedJobs.length ? failedJobs.length + " مهمة فشلت" : queuedJobs.length ? queuedJobs.length + " في الطابور" : "",
    },
    {
      key: "schedules", name: "الجدولة", icon: "🗓",
      count: scheduleList.length, unit: "جدولة",
      last: newest(scheduleList, "last_run") || newest(scheduleList, "created_at"),
      state: stoppedSchedules.length ? "warn" : scheduleList.length ? "ok" : "idle",
      note: stoppedSchedules.length ? stoppedSchedules.length + " جدولة موقوفة" : "",
    },
    {
      key: "forms", name: "فورمات", icon: "📝",
      count: formList.length, unit: "فورم",
      extra: subList.length + " رد",
      last: newest(formList, "created_at"),
      state: openForms.length ? "warn" : formList.length ? "ok" : "idle",
      note: openForms.length ? openForms.length + " فورم مفتوح للردود" : "",
    },
    {
      key: "mydb", name: "قاعدة بياناتي", icon: "🗄️",
      count: tableList.length, unit: "جدول",
      extra: rowList.length + " صف",
      last: newest(tableList, "created_at"),
      state: tableList.length ? "ok" : "idle",
      note: "",
    },
    {
      key: "mini-api", name: "مولّد API", icon: "🔌",
      count: apiList.length, unit: "API",
      last: newest(apiList, "created_at"),
      state: apiList.length ? "ok" : "idle",
      note: "",
    },
    {
      key: "publisher", name: "الناشر", icon: "🚀",
      count: siteList.length, unit: "موقع محفوظ",
      extra: siteList.filter((s) => s.is_public === true).length + " عام",
      last: newest(siteList, "created_at"),
      state: siteList.length ? "ok" : "idle",
      note: "",
    },
  ];

  const attention: Array<{ text: string; level: string }> = [];
  failedJobs.slice(0, 5).forEach((job) => {
    attention.push({
      level: "bad",
      text: "مهمة سيرفر فشلت (" + String(job.kind || "") + "): " + String(job.error || "من غير سبب مسجّل").slice(0, 120),
    });
  });
  stoppedSchedules.slice(0, 3).forEach((row) => {
    attention.push({ level: "warn", text: "جدولة موقوفة (" + String(row.kind || "") + ") — شغّلها من 🗓 الجدولة." });
  });
  if (openForms.length) {
    attention.push({ level: "warn", text: openForms.length + " فورم مفتوح — أي حد معاه اللينك يقدر يبعت. اقفله لو خلصت." });
  }

  return json({
    ok: true,
    generated_at: new Date().toISOString(),
    projects,
    attention,
    totals: {
      jobs: jobList.length,
      failed_jobs: failedJobs.length,
      schedules: scheduleList.length,
      forms: formList.length,
      submissions: subList.length,
      tables: tableList.length,
      rows: rowList.length,
      apis: apiList.length,
      sites: siteList.length,
    },
  });
}
