// daily-digest — التقرير اليومي الآمن
// ------------------------------------------------------------
// الحماية: لازم هيدر x-runner يساوي السر RUNNER_SECRET (متغيّر بيئة).
// من غير السر → 401. مفيش اعتماد على verify_jwt لوحده (مفتاح الصفحة
// العام بيعدّيه)، والسر مش في الكود ولا في الريبو.
// القراءة والكتابة بمفتاح service_role اللي سوبابيز بتحطه للدالة لوحدها.
// الناتج: صف واحد في جدول digests (RLS على المالك بس).

const CAIRO = "Africa/Cairo";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function dayInCairo(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO, year: "numeric", month: "2-digit", day: "2-digit"
  }).format(d);
}

Deno.serve(async (req) => {
  const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!base || !key) return json({ error: "missing-project-env" }, 500);

  const headers = { apikey: key, Authorization: "Bearer " + key };

  // السر: من متغيّر البيئة، وإلا من جدول مقفول (service_role بس).
  let secret = Deno.env.get("RUNNER_SECRET") || "";
  if (!secret) {
    const res = await fetch(base + "/rest/v1/runner_secret?select=value&limit=1", { headers });
    if (res.ok) {
      const data = await res.json().catch(() => []);
      secret = (Array.isArray(data) && data[0] && String(data[0].value || "")) || "";
    }
  }
  const got = req.headers.get("x-runner") || new URL(req.url).searchParams.get("runner") || "";
  if (!secret) return json({ error: "no-secret-configured" }, 500);
  if (got !== secret) return json({ error: "unauthorized" }, 401);
  const day = dayInCairo(new Date());
  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();

  async function rows(path: string) {
    const res = await fetch(base + "/rest/v1/" + path, { headers });
    if (!res.ok) return [];
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data : [];
  }

  const logs = (await rows("agent_logs?select=tool,ok,note,source,created_at&created_at=gte." + since + "&order=created_at.desc&limit=200"))
    .filter((row: Record<string, unknown>) => dayInCairo(new Date(String(row.created_at))) === day);

  const done = logs.filter((r: Record<string, unknown>) => r.ok === true).length;
  const failed = logs.filter((r: Record<string, unknown>) => r.ok === false).length;
  const tools = Array.from(new Set(logs.map((r: Record<string, unknown>) => String(r.tool || "")).filter(Boolean)));
  const lastFails = logs.filter((r: Record<string, unknown>) => r.ok === false).slice(0, 5)
    .map((r: Record<string, unknown>) => String(r.note || "").slice(0, 120));

  const settings = await rows("agent_settings?select=key,enabled");
  const off = settings.filter((r: Record<string, unknown>) => r.enabled === false).map((r: Record<string, unknown>) => String(r.key));

  const memory = await rows("agent_memory?select=key,updated_at&order=updated_at.desc&limit=50");
  const memoryToday = memory.filter((r: Record<string, unknown>) => dayInCairo(new Date(String(r.updated_at))) === day).length;

  const digest = {
    day,
    at: new Date().toISOString(),
    tasks: { total: logs.length, done, failed },
    tools,
    lastFails,
    switchedOff: off,
    memoryToday
  };

  // صاحب الحساب: service_role مالوش auth.uid()، فبنجيبه من صفوف الإيجنت
  const owners = await rows("agent_settings?select=user_id&limit=1");
  const owner = String((owners[0] && owners[0].user_id) || "");
  if (!owner) return json({ ok: false, error: "no-owner-row", digest }, 200);

  const saved = await fetch(base + "/rest/v1/digests?on_conflict=user_id,day", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ user_id: owner, day, body: digest }])
  });

  return json({ ok: saved.ok, day, digest }, saved.ok ? 200 : 502);
});
