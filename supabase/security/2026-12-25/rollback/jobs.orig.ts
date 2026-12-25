// Supabase Edge Function: مهام السيرفر — بتشتغل بعد ما التطبيق يتقفل.
// POST { action: "enqueue", kind, params }   (بجلسة المستخدم) → تحط مهمة في الطابور
// POST { action: "list" }                    (بجلسة المستخدم) → مهامه وحالتها ونتايجها
// POST { action: "cancel", id }              (بجلسة المستخدم) → تلغي مهمة لسه ما بدأتش
// POST { action: "run" } + هيدر x-runner     (من pg_cron بس) → تشغّل أقدم المهام
//
// مفيش مفاتيح في الكود: كله من env بتاع المشروع.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-runner",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

async function sb(path: string, init: RequestInit = {}) {
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: "Bearer " + SERVICE_KEY,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

async function whoami(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: SERVICE_KEY, Authorization: "Bearer " + token },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && user.id ? user : null;
}

const KINDS = ["fetch_page", "probe_url", "csv_stats", "api_ping"];

function cleanUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!/^https?:\/\//i.test(raw)) return "";
  if (raw.length > 500) return "";
  return raw;
}

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function timedFetch(url: string) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "core-jobs/1.0 (+dashboard)" },
    });
    const text = await response.text();
    return { response, text, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

async function runJob(job: { id: string; kind: string; params: Record<string, unknown> }) {
  const url = cleanUrl(job.params && job.params.url);
  if (!url) throw new Error("الرابط مش صح — لازم يبدأ بـ http أو https.");

  if (job.kind === "fetch_page") {
    const { response, text, ms } = await timedFetch(url);
    const title = (text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
    const plain = stripHtml(text).slice(0, 2000);
    return `العنوان: ${stripHtml(title) || "بدون عنوان"}\nالحالة: ${response.status} · ${ms} مللي\n\n${plain}`;
  }

  if (job.kind === "probe_url") {
    const { response, text, ms } = await timedFetch(url);
    return `الحالة: ${response.status} ${response.statusText}\nالزمن: ${ms} مللي\nالنوع: ${response.headers.get("content-type") || "غير معروف"}\nالحجم: ${text.length} حرف`;
  }

  if (job.kind === "csv_stats") {
    const { response, text } = await timedFetch(url);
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
      if (counted && counted === rows.length) sums.push(`${name}: ${Math.round(total * 100) / 100}`);
    });
    return `صفوف: ${rows.length} · أعمدة: ${header.length}\nالأعمدة: ${header.join(" | ")}${sums.length ? "\n\nمجاميع:\n" + sums.join("\n") : ""}`;
  }

  if (job.kind === "api_ping") {
    const { response, text, ms } = await timedFetch(url);
    let shape = "";
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data)) shape = `مصفوفة فيها ${data.length} عنصر`;
      else if (data && typeof data === "object") shape = "كائن بمفاتيح: " + Object.keys(data).slice(0, 8).join(", ");
    } catch {
      shape = "الرد مش JSON";
    }
    return `الحالة: ${response.status} · ${ms} مللي\n${shape}\n\n${text.slice(0, 800)}`;
  }

  throw new Error("نوع المهمة مش معروف: " + job.kind);
}

async function runnerToken() {
  const result = await sb("/rest/v1/job_runner_secret?select=token&id=eq.1&limit=1");
  const row = Array.isArray(result.data) ? result.data[0] : null;
  return row ? String(row.token) : "";
}

async function runQueue(limit: number) {
  const picked = await sb(
    `/rest/v1/job_queue?select=id,kind,params&status=eq.queued&order=created_at.asc&limit=${limit}`,
  );
  const jobs = Array.isArray(picked.data) ? picked.data : [];
  const done: Array<{ id: string; ok: boolean; note: string }> = [];

  for (const job of jobs) {
    const claim = await sb(`/rest/v1/job_queue?id=eq.${job.id}&status=eq.queued`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "running", started_at: new Date().toISOString() }),
    });
    if (!Array.isArray(claim.data) || !claim.data.length) continue;

    try {
      const result = await runJob(job);
      await sb(`/rest/v1/job_queue?id=eq.${job.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "done", result: result.slice(0, 8000), finished_at: new Date().toISOString() }),
      });
      done.push({ id: job.id, ok: true, note: result.slice(0, 80) });
    } catch (error) {
      await sb(`/rest/v1/job_queue?id=eq.${job.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          status: "failed",
          error: String((error as Error).message || error).slice(0, 500),
          finished_at: new Date().toISOString(),
        }),
      });
      done.push({ id: job.id, ok: false, note: String((error as Error).message || error).slice(0, 80) });
    }
  }

  return done;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const action = String(body.action || "");

  if (action === "run") {
    const header = (req.headers.get("x-runner") || "").trim();
    const expected = await runnerToken();
    if (!header || !expected || header !== expected) return json({ error: "forbidden" }, 403);
    const done = await runQueue(Math.min(Number(body.limit || 3), 5));
    return json({ ok: true, ran: done.length, done });
  }

  const user = await whoami(req);
  if (!user) return json({ error: "sign_in_required" }, 401);

  if (action === "enqueue") {
    const kind = String(body.kind || "");
    if (!KINDS.includes(kind)) return json({ error: "unknown_kind", kinds: KINDS }, 400);
    const params = (body.params && typeof body.params === "object") ? body.params : {};
    const url = cleanUrl((params as Record<string, unknown>).url);
    if (!url) return json({ error: "bad_url" }, 400);
    const inserted = await sb("/rest/v1/job_queue", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ user_id: user.id, kind, params: { url } }),
    });
    const row = Array.isArray(inserted.data) ? inserted.data[0] : inserted.data;
    return json({ ok: true, job: row }, 201);
  }

  if (action === "list") {
    const rows = await sb(`/rest/v1/job_queue?select=*&user_id=eq.${user.id}&order=created_at.desc&limit=30`);
    return json({ ok: true, jobs: Array.isArray(rows.data) ? rows.data : [] });
  }

  if (action === "cancel") {
    const id = String(body.id || "");
    if (!id) return json({ error: "missing_id" }, 400);
    const updated = await sb(`/rest/v1/job_queue?id=eq.${id}&user_id=eq.${user.id}&status=eq.queued`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "failed", error: "اتلغت", finished_at: new Date().toISOString() }),
    });
    return json({ ok: true, cancelled: Array.isArray(updated.data) && updated.data.length > 0 });
  }

  return json({ error: "unknown_action" }, 400);
});
