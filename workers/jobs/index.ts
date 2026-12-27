// مهام السيرفر — طابور في Firestore، والـcron (كل دقيقة) بينفّذ.
// POST {action:"enqueue", kind, params} / {action:"list"} / {action:"cancel", id}
// التنفيذ نفسه في runQueue، بيتنده من الـscheduled handler في workers/core.

import { json, preflight, readJson } from "../_shared/http.ts";
import { safeUrl, safeFetch, stripHtml } from "../_shared/net.ts";
import { createDoc, patchDoc } from "../_shared/fsquery.ts";
import { queryEq, sortBy, nowISO } from "../_shared/db.ts";

const KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];

export interface JobCtx { uid: string; ip: string }

async function runJob(job: Record<string, any>): Promise<string> {
  const url = safeUrl(job.params && job.params.url);
  if (!url) throw new Error("الرابط مش صح — لازم يبدأ بـ http أو https.");

  if (job.kind === "fetch_page") {
    const { response, text, ms } = await safeFetch(url);
    const title = stripHtml((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const plain = stripHtml(text).slice(0, 2000);
    return "العنوان: " + (title || "بدون عنوان") + "\nالحالة: " + response.status + " · " + ms + " مللي\n\n" + plain;
  }

  if (job.kind === "probe_url") {
    const { response, text, ms } = await safeFetch(url);
    return "الحالة: " + response.status + " " + response.statusText + "\nالزمن: " + ms + " مللي\nالنوع: " +
      (response.headers.get("content-type") || "غير معروف") + "\nالحجم: " + text.length + " حرف";
  }

  if (job.kind === "csv_stats") {
    const { response, text } = await safeFetch(url);
    if (!response.ok) throw new Error("مش قادر أجيب الملف: " + response.status);
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
    if (!lines.length) throw new Error("الملف فاضي.");
    const delimiter = (lines[0].match(/\t/g) || []).length > (lines[0].match(/,/g) || []).length ? "\t" : ",";
    const header = lines[0].split(delimiter).map((cell) => cell.replace(/^"|"$/g, "").trim());
    const rows = lines.slice(1).map((line) => line.split(delimiter));
    const sums: string[] = [];
    header.forEach((name, index) => {
      let total = 0;
      let counted = 0;
      rows.forEach((cells) => {
        const value = Number(String(cells[index] || "").replace(/[^\d.-]/g, ""));
        if (!Number.isNaN(value) && String(cells[index] || "").trim() !== "") {
          total += value;
          counted++;
        }
      });
      if (counted && counted === rows.length) sums.push(name + ": " + Math.round(total * 100) / 100);
    });
    return "صفوف: " + rows.length + " · أعمدة: " + header.length + "\nالأعمدة: " + header.join(" | ") +
      (sums.length ? "\n\nمجاميع:\n" + sums.join("\n") : "");
  }

  if (job.kind === "api_ping") {
    const { response, text, ms } = await safeFetch(url);
    let shape = "";
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data)) shape = "مصفوفة فيها " + data.length + " عنصر";
      else if (data && typeof data === "object") shape = "كائن بمفاتيح: " + Object.keys(data).slice(0, 8).join(", ");
    } catch {
      shape = "الرد مش JSON";
    }
    return "الحالة: " + response.status + " · " + ms + " مللي\n" + shape + "\n\n" + text.slice(0, 800);
  }

  throw new Error("نوع المهمة مش معروف: " + job.kind);
}

/** بينفّذ أقدم المهام اللي في الطابور. بيرجّع ملخص لكل مهمة. */
export async function runQueue(env: any, limit = 3): Promise<Array<{ id: string; ok: boolean; note: string }>> {
  const queued = sortBy(await queryEq(env, "job_queue", "status", "queued", { limit: 30 }), "created_at", false);
  const done: Array<{ id: string; ok: boolean; note: string }> = [];
  for (const job of queued.slice(0, Math.max(1, Math.min(limit, 5)))) {
    const id = String(job.id || "");
    if (!id) continue;
    await patchDoc(env, "job_queue", id, { status: "running", started_at: nowISO() });
    try {
      const result = String(await runJob(job));
      await patchDoc(env, "job_queue", id, { status: "done", result: result.slice(0, 8000), finished_at: nowISO() });
      done.push({ id, ok: true, note: result.slice(0, 80) });
    } catch (error) {
      const message = String((error as Error).message || error).slice(0, 500);
      await patchDoc(env, "job_queue", id, { status: "failed", error: message, finished_at: nowISO() });
      done.push({ id, ok: false, note: message.slice(0, 80) });
    }
  }
  return done;
}

export default async function jobs(req: Request, env: any, ctx: JobCtx): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ctx.uid) return json({ error: "sign_in_required" }, 401);

  const body = await readJson(req);
  const action = String(body.action || "");

  if (action === "enqueue") {
    const kind = String(body.kind || "");
    if (KINDS.indexOf(kind) === -1) return json({ error: "unknown_kind", kinds: KINDS }, 400);
    const params = body.params && typeof body.params === "object" ? body.params : {};
    const url = safeUrl((params as Record<string, any>).url);
    if (!url) return json({ error: "bad_url" }, 400);
    const row = await createDoc(env, "job_queue", {
      user_id: ctx.uid, kind, params: { url }, status: "queued", created_at: nowISO(),
    });
    return json({ ok: true, job: row }, 201);
  }

  /* تشغيل الطابور دلوقتي — بديل يدوي لو الـcron اتأخر */
  if (action === "run") {
    const done = await runQueue(env, 3);
    return json({ ok: true, ran: done.length, done });
  }

  if (action === "list") {
    const rows = sortBy(await queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 60 }), "created_at", true);
    return json({ ok: true, jobs: rows.slice(0, 30) });
  }

  if (action === "cancel") {
    const id = String(body.id || "").slice(0, 200);
    if (!id) return json({ error: "missing_id" }, 400);
    const mine = (await queryEq(env, "job_queue", "user_id", ctx.uid, { limit: 60 })).filter((row) => String(row.id) === id);
    const job = mine[0];
    if (!job) return json({ error: "not_found" }, 404);
    if (String(job.status) !== "queued") return json({ ok: true, cancelled: false, status: job.status });
    await patchDoc(env, "job_queue", id, { status: "cancelled", error: "اتلغت", finished_at: nowISO() });
    return json({ ok: true, cancelled: true });
  }

  return json({ error: "unknown_action" }, 400);
}
