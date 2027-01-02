// مهام اليوم على الساعة — بيتنده من الـcron كل دقيقة، وبيقرر بنفسه هل إحنا في
// ميعاد مهمة معيّنة بتوقيت القاهرة. الحماية من التكرار بمستند في فايربيس لكل
// (مهمة + يوم)، ولو الدقيقة اتخطّت بيفضل يحاول لحد ٤٥ دقيقة بعد الميعاد.
//
// ليه هنا مش على جيت هاب: الجدولة بتاعة GitHub Actions بتتأخر ساعات (مقيس:
// ٤ لـ٨ ساعات)، والـcron بتاع كلاودفلير بييجي على الدقيقة.
import { cairoParts } from "../_shared/cairo.ts";
import { getDoc } from "../_shared/fsquery.ts";
import { putDoc, nowISO } from "../_shared/db.ts";

const REPO = "yy01035336255-svg/core";
const SITE = "https://yy01035336255-svg.github.io/core";
const WORKER = "https://core.yy01035336255.workers.dev";
const RETRY_WINDOW_MIN = 45;

/* المسارات الحساسة: المفروض ترد 401/403 ومن غير ما تسمح لأي أصل يقرا الرد */
const SENSITIVE = ["/api/roles", "/api/tokens", "/api/permissions", "/api/settings/keys", "/jobs", "/schedules", "/cf_publish"];

export interface DailyJob {
  key: string;
  time: string;
  kind: "workflow" | "security";
  workflow?: string;
  event?: string;
  title: string;
}

export const DAILY_JOBS: DailyJob[] = [
  { key: "report", time: "00:00", kind: "workflow", workflow: "daily-report.yml", event: "daily-report", title: "التقرير اليومي" },
  { key: "video", time: "06:00", kind: "workflow", workflow: "daily-video.yml", event: "daily-video", title: "فيديو النشر اليومي" },
  { key: "security", time: "09:00", kind: "security", title: "الفحص الأمني اليومي" },
  { key: "backup", time: "21:15", kind: "workflow", workflow: "backup.yml", event: "backup", title: "النسخة الاحتياطية" },
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function minutesOfDay(h: number, m: number): number {
  return h * 60 + m;
}

const attempted = new Set<string>();
/* نجح في النسخة دي — مش محتاج قراءة تانية عشان نتأكد */
const doneToday = new Set<string>();
/* آخر دقيقة حاولنا فيها لكل مهمة (لتنظيم إعادة المحاولة جوه النافذة) */
const lastTry = new Map<string, number>();

/* دورة واحدة بس في عمر الـisolate للميعاد اللي فات — حماية من حلقة لو
   الكتابة في فايربيس وقعت والمستند عمره ما اتكتب. */
function dueMinute(job: DailyJob, nowMin: number): "window" | "catchup" | "" {
  const parts = job.time.split(":");
  const target = minutesOfDay(Number(parts[0]), Number(parts[1]));
  const diff = nowMin - target;
  if (diff < 0) return "";
  if (diff <= RETRY_WINDOW_MIN) return "window";
  /* الميعاد اللي فات النهاردة بيتنفّذ مرة واحدة كتعويض (في حدود ١٢ ساعة)،
     عشان أول تشغيل بعد أي توقف ميضيّعش يوم كامل. */
  return diff <= 12 * 60 ? "catchup" : "";
}

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

interface GhResult { ok: boolean; status: number; text: string }

async function gh(env: any, path: string, init: any = {}): Promise<GhResult> {
  const token = String((env && env.GH_TOKEN) || "").trim();
  if (!token) return { ok: false, status: 0, text: "GH_TOKEN مش متظبط على السيرفر" };
  try {
    const res = await fetch("https://api.github.com" + path, {
      method: init.method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "User-Agent": "core-worker-daily",
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
      body: init.body,
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text: text.slice(0, 400) };
  } catch (error) {
    return { ok: false, status: 0, text: String((error && (error as any).message) || error).slice(0, 200) };
  }
}

/* كتابة ملف JSON في المستودع (بيبان على الموقع المنشور كدليل) */
async function commitJson(env: any, path: string, data: unknown, message: string): Promise<{ ok: boolean; note: string }> {
  const body = JSON.stringify(data, null, 2) + "\n";
  const existing = await gh(env, "/repos/" + REPO + "/contents/" + path);
  let sha = "";
  if (existing.ok) {
    try { sha = String(JSON.parse(existing.text).sha || ""); } catch { sha = ""; }
  }
  const payload: Record<string, unknown> = { message: message, content: b64(body), branch: "main" };
  if (sha) payload.sha = sha;
  const res = await gh(env, "/repos/" + REPO + "/contents/" + path, { method: "PUT", body: JSON.stringify(payload) });
  return { ok: res.ok, note: res.ok ? path : "GitHub " + res.status + " " + res.text.slice(0, 120) };
}

/* يوم التقرير اللي مرفوع فعلاً على جيت هاب — عشان نتأكد إن الملف اتحفظ
   مش بس إن الدالة رجعت. بيرجع "" لو الملف مش موجود أو مش مقروء. */
async function reportDay(env: any, path: string): Promise<string> {
  const res = await gh(env, "/repos/" + REPO + "/contents/" + path);
  if (!res.ok) return "";
  try {
    const j = JSON.parse(res.text);
    const raw = String(j.content || "").replace(/\s/g, "");
    if (!raw) return "";
    const txt = atob(raw);
    return String(JSON.parse(txt).day || "");
  } catch { return ""; }
}

async function dispatchWorkflow(env: any, job: DailyJob): Promise<{ ok: boolean; note: string; detail: string }> {
  const file = String(job.workflow || "");
  const first = await gh(env, "/repos/" + REPO + "/actions/workflows/" + file + "/dispatches", {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
  if (first.ok) return { ok: true, note: "workflow_dispatch", detail: file };
  const second = await gh(env, "/repos/" + REPO + "/dispatches", {
    method: "POST",
    body: JSON.stringify({ event_type: String(job.event || ""), client_payload: { from: "worker-cron" } }),
  });
  if (second.ok) return { ok: true, note: "repository_dispatch", detail: file + " · workflow_dispatch " + first.status };
  return {
    ok: false,
    note: "الإطلاق فشل",
    detail: "workflow_dispatch " + first.status + " · repository_dispatch " + second.status + " · " + second.text.slice(0, 140),
  };
}

async function securityScan(env: any, day: string): Promise<{ ok: boolean; note: string; detail: string }> {
  const origin = "https://probe.invalid";
  const findings: Record<string, unknown>[] = [];
  for (const path of SENSITIVE) {
    try {
      const res = await fetch(WORKER + path, { method: "GET", headers: { Origin: origin } });
      const acao = String(res.headers.get("access-control-allow-origin") || "");
      const open = acao === "*" || acao.toLowerCase() === origin;
      const denied = res.status === 401 || res.status === 403;
      if (open) findings.push({ path: path, status: res.status, acao: acao, problem: "CORS مفتوح لأي أصل" });
      else if (!denied) findings.push({ path: path, status: res.status, acao: acao, problem: "مسار حساس بيرد " + res.status });
    } catch (error) {
      findings.push({ path: path, problem: "مش قادر أوصل: " + String((error && (error as any).message) || error).slice(0, 120) });
    }
  }
  let siteStatus = 0;
  try {
    const res = await fetch(SITE + "/?probe=" + Date.now());
    siteStatus = res.status;
  } catch { siteStatus = 0; }
  if (siteStatus !== 200) findings.push({ path: "/", status: siteStatus, problem: "الموقع المنشور مش بيرد 200" });

  const ok = findings.length === 0;
  const report = {
    at: nowISO(),
    day: day,
    checks: SENSITIVE.length + 1,
    ok: ok,
    site_status: siteStatus,
    findings: findings,
    note: ok ? "كل المسارات الحساسة مقفولة والموقع بيرد 200" : findings.length + " ملاحظة",
  };
  const commit = await commitJson(env, "reports/security/latest.json", report, "فحص أمني " + day + " [skip ci]");
  try {
    await putDoc(env, "watch_reports", "security-" + day, {
      title: "الفحص الأمني — " + day,
      kind: "security",
      body: ok ? "تمام: " + report.checks + " مسار مفحوص، مفيش ملاحظات." : findings.length + " ملاحظة: " + findings.map((f) => String(f.path) + " — " + String(f.problem)).join(" · "),
      created_at: nowISO(),
    });
  } catch { /* الإشعار مش حرج */ }
  /* ok هنا معناه "المهمة اتنفذت": الفحص دار والتقرير اتحفظ فعلاً على جيت هاب.
     لو الحفظ فشل، المهمة تفشل وتتعاد — قبل كده كانت بتتعلّم ok والملف مش موجود. */
  return {
    ok: commit.ok,
    note: (ok ? "مفيش ملاحظات" : findings.length + " ملاحظة") + (commit.ok ? "" : " · التقرير مش اتحفظ"),
    detail: commit.ok ? commit.note : "التقرير مش اتحفظ: " + commit.note,
  };
}

async function runOne(env: any, job: DailyJob, day: string): Promise<{ ok: boolean; note: string; detail: string }> {
  try {
    return await runOneInner(env, job, day);
  } catch (error) {
    return { ok: false, note: "استثناء", detail: String((error && (error as any).message) || error).slice(0, 160) };
  }
}

async function runOneInner(env: any, job: DailyJob, day: string): Promise<{ ok: boolean; note: string; detail: string }> {
  if (job.kind === "security") return await securityScan(env, day);
  const result = await dispatchWorkflow(env, job);
  if (result.ok && job.key === "backup") {
    try {
      await putDoc(env, "watch_reports", "backup-" + day, {
        title: "النسخة الاحتياطية — " + day,
        kind: "backup",
        body: "النسخة اتبنت على السيرفر: https://github.com/" + REPO + "/releases/tag/backup-" + day,
        created_at: nowISO(),
      });
    } catch { /* مش حرج */ }
  }
  return result;
}

/** بتتنادى من الـcron كل دقيقة. بترجع اللي اشتغل فعلًا في الدورة دي. */
export async function runDailyJobs(env: any, event?: any): Promise<{ ran: string[]; day: string }> {
  const at = Number(event && event.scheduledTime) || Date.now();
  const p = cairoParts(at);
  const nowMin = minutesOfDay(p.h, p.mi);
  const day = p.y + "-" + pad(p.mo) + "-" + pad(p.d);

  /* الجوبات دي يومية على ساعة محددة — كل ٥ دقايق كفاية (أقصى تأخير ٥ دقايق). */
  if (p.mi % 5 !== 0) return { ran: [], day };

  /* مفيش جوب مستحق دلوقتي؟ مفيش أي قراءة فايربيس خالص. */
  const dueJobs = DAILY_JOBS.filter((job) => !!dueMinute(job, nowMin));
  if (!dueJobs.length) return { ran: [], day };

  /* قراءة واحدة لمستند اليوم المشترك — بدل مستند لكل جوب في كل دورة.
     الشكل: { report:"ok", backup:"failed", report_at:"…", … }
     الحالة هنا مشتركة بين كل النسخ، فمفيش الاعتماد على ذاكرة الـisolate. */
  const stateId = "day-" + day;
  let state: Record<string, any> = {};
  let readOk = true;
  try { state = (await getDoc(env, "daily_jobs", stateId)) || {}; } catch { state = {}; readOk = false; }

  /* أول مرة النهاردة (أو القراءة المشتركة فشلت): بنقرا مستندات الجوبات مرة واحدة
     عشان منعيدش تنفيذ جوب خلص قبل النشر ده. ٤ قراءات في اليوم كله. */
  let seeded = false;
  if (!readOk || Object.keys(state).length === 0) {
    seeded = true;
    for (const job of DAILY_JOBS) {
      try {
        const doc = await getDoc(env, "daily_jobs", job.key + "-" + day);
        if (doc && String(doc.status || "") === "ok") state[job.key] = "ok";
      } catch { /* المستند مش موجود = لسه ما اتنفذش */ }
    }
  }

  const ran: string[] = [];
  let changed = false;
  for (const job of dueJobs) {
    if (String(state[job.key] || "") === "ok") {
      /* مهمة الفحص الأمني: الحالة "ok" لوحدها مش دليل إن الملف اتحفظ
         (ده اللي ضيّع فحص ٢/١). بنتأكد من يوم الملف المرفوع مرة واحدة،
         وبعدها بنحط علامة عشان مانعملش الطلب ده كل ٥ دقايق. */
      if (job.kind !== "security") continue;
      if (String(state[job.key + "_file"] || "") === day) continue;
      const filed = await reportDay(env, "reports/security/latest.json");
      if (filed === day) { state[job.key + "_file"] = day; changed = true; continue; }
      state[job.key] = "stale";
      changed = true;
    }
    const result = await runOne(env, job, day);
    state[job.key] = result.ok ? "ok" : "failed";
    if (result.ok && job.kind === "security") state[job.key + "_file"] = day;
    state[job.key + "_at"] = nowISO();
    state[job.key + "_note"] = String(result.note || "").slice(0, 120);
    changed = true;
    try {
      await putDoc(env, "daily_jobs", job.key + "-" + day, {
        key: job.key,
        day: day,
        at: job.time,
        status: result.ok ? "ok" : "failed",
        note: result.note,
        detail: result.detail,
        created_at: nowISO(),
      });
    } catch { /* لو فايربيس وقع، مش بنمنع التنفيذ */ }
    if (result.ok) ran.push(job.key);
    else console.error("[daily] " + job.key + " failed: " + result.note + " · " + result.detail);
  }
  /* كتابة واحدة لمستند اليوم بعد أي تغيير — وكمان بعد البذر، وإلا كل دورة
     هتبذر من جديد (٤ قراءات كل ٥ دقايق = 1,152 في اليوم). */
  if (changed || seeded) {
    try { await putDoc(env, "daily_jobs", stateId, { ...state, day: day, updated_at: nowISO() }); } catch { /* مش حرج */ }
  }
  return { ran: ran, day: day };
}
