/* عدّاد استهلاك فايربيس — في الذاكرة بس، صفر قراءات وصفر كتابات.
   الفكرة: كل نداء Firestore (من fsJson) بيزوّد عدّاد للمسار الحالي،
   والجدول بيتصفّر كل ساعة. الغرض معرفة مين بيولّد القراءات مش محاسبة دقيقة.

   حدود معروفة لازم تتقال: العدّاد لكل isolate على حدة (Cloudflare ممكن
   يشغّل أكتر من واحد)، فالأرقام تقديرية ومجموعها مش مضمون يساوي الكونسول. */

type Bucket = { reads: number; writes: number };

const HOUR_MS = 3600 * 1000;
const START = Date.now();
let hourIndex = Math.floor(START / HOUR_MS);
const counts: Record<string, Bucket> = {};
let currentRoute = "";

/* المسار الحالي — بيتظبط في الراوتر أول كل طلب وفي كل خطوة cron. */
export function setUsageRoute(route: string): void {
  currentRoute = String(route || "").slice(0, 60) || "unknown";
}

function rollIfNeeded(): void {
  const now = Math.floor(Date.now() / HOUR_MS);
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
  } catch (error) {
    /* العدّاد عمره ما يعطّل طلب */
  }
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
    since: new Date(START).toISOString(),
    hourStartedAt: new Date(hourIndex * HOUR_MS).toISOString(),
    totals,
    rows,
  };
}
