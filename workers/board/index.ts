// لوحة المشاريع — ملخّص قراءة بس لكل مشاريع المستخدم. مفيش أي كتابة هنا.

import { json, preflight } from "../_shared/http.ts";
import { listDocs } from "../_shared/fsquery.ts";
import { queryEq, sortBy, newestAt, nowISO } from "../_shared/db.ts";

export interface BoardCtx { uid: string; ip: string }

function stateOf(bad: number, warn: number, total: number): string {
  if (bad) return "bad";
  if (warn) return "warn";
  return total ? "ok" : "idle";
}

export default async function board(req: Request, env: any, ctx: BoardCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const [jobList, scheduleList, formList, tableList, apiList, siteList] = await Promise.all([
    queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 100 }),
    queryEq(env, "tool_schedules", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "user_forms", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "user_tables", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "mini_apis", "user_id", ctx.uid, { limit: 60 }),
    queryEq(env, "published_sites", "user_id", ctx.uid, { limit: 60 }),
  ]);

  /* ردود الفورمات وصفوف الجداول بتاعت المستخدم بس (مش عدّاد المشروع كله) */
  let submissions = 0;
  for (const form of formList.slice(0, 20)) {
    submissions += (await queryEq(env, "form_submissions", "form_id", String(form.id || ""), { limit: 1000 })).length;
  }
  let rows = 0;
  for (const table of tableList.slice(0, 20)) {
    rows += (await queryEq(env, "user_rows", "table_id", String(table.id || ""), { limit: 1000 })).length;
  }

  /* الملغية مش مشكلة — بتتحسب لوحدها */
  const failedJobs = jobList.filter((j) => String(j.status) === "failed" && String(j.error || "") !== "اتلغت");
  const cancelledJobs = jobList.filter((j) => String(j.status) === "cancelled" || String(j.error || "") === "اتلغت");
  const queuedJobs = jobList.filter((j) => String(j.status) === "queued" || String(j.status) === "running");
  const stopped = scheduleList.filter((s) => s.enabled === false);
  const openForms = formList.filter((f) => f.is_open === true);

  const projects = [
    {
      key: "serverjobs", name: "مهام السيرفر", icon: "⏱",
      count: jobList.length, unit: "مهمة", last: newestAt(jobList, "created_at"),
      state: stateOf(failedJobs.length, queuedJobs.length, jobList.length),
      note: failedJobs.length ? failedJobs.length + " مهمة فشلت" : queuedJobs.length ? queuedJobs.length + " في الطابور" : cancelledJobs.length ? cancelledJobs.length + " ملغية" : "",
    },
    {
      key: "schedules", name: "الجدولة", icon: "🗓",
      count: scheduleList.length, unit: "جدولة", last: newestAt(scheduleList, "last_run") || newestAt(scheduleList, "created_at"),
      state: stateOf(0, stopped.length, scheduleList.length),
      note: stopped.length ? stopped.length + " جدولة موقوفة" : "",
    },
    {
      key: "forms", name: "فورمات", icon: "📝",
      count: formList.length, unit: "فورم", extra: submissions + " رد", last: newestAt(formList, "created_at"),
      state: stateOf(0, openForms.length, formList.length),
      note: openForms.length ? openForms.length + " فورم مفتوح للردود" : "",
    },
    {
      key: "mydb", name: "قاعدة بياناتي", icon: "🗄️",
      count: tableList.length, unit: "جدول", extra: rows + " صف", last: newestAt(tableList, "created_at"),
      state: stateOf(0, 0, tableList.length), note: "",
    },
    {
      key: "mini-api", name: "مولّد API", icon: "🔌",
      count: apiList.length, unit: "API", last: newestAt(apiList, "created_at"),
      state: stateOf(0, 0, apiList.length), note: "",
    },
    {
      key: "sites", name: "المواقع المنشورة", icon: "🌐",
      count: siteList.length, unit: "موقع", last: newestAt(siteList, "created_at"),
      state: stateOf(0, 0, siteList.length), note: "",
    },
  ];

  const attention: Array<{ level: string; text: string }> = [];
  if (failedJobs.length) attention.push({ level: "bad", text: failedJobs.length + " مهمة سيرفر فشلت — شوف سببها في «مهام السيرفر»." });
  if (stopped.length) attention.push({ level: "warn", text: stopped.length + " جدولة موقوفة." });
  if (queuedJobs.length) attention.push({ level: "warn", text: queuedJobs.length + " مهمة لسه في الطابور." });

  return json({ ok: true, projects, attention, generated_at: nowISO() });
}
