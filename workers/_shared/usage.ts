/* عدّاد استهلاك فايربيس — في الذاكرة بس، صفر قراءات وصفر كتابات.
   الفكرة: كل نداء Firestore (من fsJson) بيزوّد عدّاد للمسار الحالي،
   والجدول بيتصفّر كل ساعة. الغرض معرفة مين بيولّد القراءات مش محاسبة دقيقة.

   حدود معروفة لازم تتقال: العدّاد لكل isolate على حدة (Cloudflare ممكن
   يشغّل أكتر من واحد)، فالأرقام تقديرية ومجموعها مش مضمون يساوي الكونسول. */

type Bucket = { reads: number; writes: number };

const HOUR_MS = 3600 * 1000;
/* الساعة وقت تحميل الموديول مش مضمونة: الـWorker بيقيس الوقت عند أول طلب
   (شوفنا /api/usage/reads بيرجّع since = 1970 لأن Date.now() عند التحميل = 0).
   فبنبدأ العدّاد كسول أول مرة يتنادى، مش في سطر الموديول. */
let startedAt = 0;
let hourIndex = -1;
const counts: Record<string, Bucket> = {};
let currentRoute = "";

function startMs(): number {
  if (!startedAt) startedAt = Date.now();
  return startedAt;
}

/* المسار الحالي — بيتظبط في الراوتر أول كل طلب وفي كل خطوة cron. */
export function setUsageRoute(route: string): void {
  currentRoute = String(route || "").slice(0, 60) || "unknown";
}

function rollIfNeeded(): void {
  const now = Math.floor(Date.now() / HOUR_MS);
  if (hourIndex < 0) {
    hourIndex = now;
    startMs();
    return;
  }
  if (now === hourIndex) return;
  hourIndex = now;
  for (const key of Object.keys(counts)) delete counts[key];
}

/* kind: قراءة أو كتابة · n: عدد المستندات المتأثرة (الافتراضي ١) */
export function usageRecord(kind: "read" | "write", n = 1): void {
  try {
    rollIfNeeded();
    const key = currentRoute || "unknown";
    const bucket = counts[key] || (counts[key] = { reads: 0, writes: 0 });
    const amount = Number.isFinite(n) && n > 0 ? n : 1;
    if (kind === "read") bucket.reads += amount;
    else bucket.writes += amount;
    /* نفس الزيادة بتتجمّع كمان في «المعلّق» اللي بيتكتب في فايربيس مرة كل دورة
       (usage-daily.ts)، فبيبقى عندنا رقم يوم كامل مش ساعة isolate واحدة. */
    const pend = pending[key] || (pending[key] = { reads: 0, writes: 0 });
    if (kind === "read") pend.reads += amount;
    else pend.writes += amount;
  } catch (error) {
    /* العدّاد عمره ما يعطّل طلب */
  }
}

/* المعلّق: اللي اتجمّع من آخر تصفير، بيتاخد مرة واحدة ويتكتب في فايربيس. */
const pending: Record<string, Bucket> = {};

export function takePending(): Record<string, Bucket> {
  const out: Record<string, Bucket> = {};
  for (const key of Object.keys(pending)) {
    out[key] = { reads: pending[key].reads, writes: pending[key].writes };
    delete pending[key];
  }
  return out;
}

export function pendingSnapshot(): Record<string, Bucket> {
  const out: Record<string, Bucket> = {};
  for (const key of Object.keys(pending)) out[key] = { reads: pending[key].reads, writes: pending[key].writes };
  return out;
}

export function usageSnapshot(): {
  since: string;
  hourStartedAt: string;
  totals: Bucket;
  rows: Array<{ route: string; reads: number; writes: number }>;
} {
  rollIfNeeded();
  const rows = Object.keys(counts)
    .map((route) => ({ route, reads: counts[route].reads, writes: counts[route].writes }))
    .sort((a, b) => (b.reads - a.reads) || (b.writes - a.writes));
  const totals = rows.reduce((acc, row) => ({ reads: acc.reads + row.reads, writes: acc.writes + row.writes }), { reads: 0, writes: 0 });
  return {
    since: new Date(startMs()).toISOString(),
    hourStartedAt: new Date(hourIndex * HOUR_MS).toISOString(),
    totals,
    rows,
  };
}
