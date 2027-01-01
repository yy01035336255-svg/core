// محرك التقييم الذكي — ١٠٠ نقطة، أوزان قابلة للتعديل، أدلة إلزامية، ودرجة ثقة.
//
// قواعد ثابتة:
// ١) مفيش تقييم مرتفع من غير دليل: أي معيار من غير دليل بيتحسب صفر وبيقلل الثقة.
// ٢) الأوزان لكل فئة (مكتبة ≠ نموذج ذكاء اصطناعي)، ومجموعها لازم ١٠٠.
// ٣) النتيجة النهائية = مجموع (درجة المعيار × وزنه) / ١٠٠.
// ٤) الثقة من تغطية الأدلة وحداثتها — مش من شعبية الأداة.
// ٥) كل تقييم بيرجّع تفاصيل المعايير والأدلة والمعلومات الناقصة وأسباب تغيّر الترتيب.

export const CRITERIA = [
  { key: "quality", label: "الجودة والموثوقية", weight: 20 },
  { key: "activity", label: "النشاط والتحديثات", weight: 15 },
  { key: "value", label: "القيمة مقابل التكلفة", weight: 15 },
  { key: "security", label: "الأمان", weight: 15 },
  { key: "docs", label: "التوثيق", weight: 10 },
  { key: "compatibility", label: "التوافق", weight: 10 },
  { key: "community", label: "المجتمع والانتشار", weight: 5 },
  { key: "usability", label: "سهولة الاستخدام", weight: 5 },
  { key: "continuity", label: "الاستمرارية", weight: 5 },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];

export type Weights = Partial<Record<CriterionKey, number>>;

export interface Evidence {
  criterion: CriterionKey;
  url?: string;
  note?: string;
  at?: string; // ISO date
  strength?: number; // 0..1
}

export interface ScoreInput {
  scores: Partial<Record<CriterionKey, number | null>>; // 0..100
  evidence?: Evidence[];
  now?: string;
}

export interface CriterionResult {
  key: CriterionKey;
  label: string;
  weight: number;
  raw: number | null;
  counted: number;
  evidence: number;
  hasEvidence: boolean;
}

export interface EvaluationResult {
  score: number; // 0..100
  confidence: number; // 0..100
  criteria: CriterionResult[];
  missing: CriterionKey[];
  reasons: string[];
  weights: Record<CriterionKey, number>;
  at: string;
}

const DAY = 86400000;

function clampScore(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

/** أوزان فئة: بتترجع كاملة ومجموعها ١٠٠ دايمًا. */
export function weightsFor(profile: Weights = {}): Record<CriterionKey, number> {
  const base: Record<string, number> = {};
  let total = 0;
  for (const c of CRITERIA) {
    const w = profile[c.key] === undefined ? c.weight : Math.max(0, Number(profile[c.key]) || 0);
    base[c.key] = w;
    total += w;
  }
  if (total <= 0) for (const c of CRITERIA) base[c.key] = c.weight;
  total = CRITERIA.reduce((sum, c) => sum + base[c.key], 0);
  const out: Record<string, number> = {};
  for (const c of CRITERIA) out[c.key] = Math.round((base[c.key] / total) * 1000) / 10; // %
  return out as Record<CriterionKey, number>;
}

function evidenceAgeDays(at: string | undefined, now: string): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  const n = Date.parse(now);
  if (!Number.isFinite(t) || !Number.isFinite(n)) return null;
  return Math.max(0, (n - t) / DAY);
}

/** تقييم أداة واحدة. */
export function evaluate(input: ScoreInput, profile: Weights = {}): EvaluationResult {
  const now = input.now || new Date().toISOString();
  const weights = weightsFor(profile);
  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  const criteria: CriterionResult[] = [];
  const missing: CriterionKey[] = [];
  const reasons: string[] = [];
  let weighted = 0;
  let coveredWeight = 0;

  for (const c of CRITERIA) {
    const raw = clampScore(input.scores ? input.scores[c.key] : null);
    const evs = evidence.filter((e) => e && e.criterion === c.key);
    const hasEvidence = evs.length > 0 && evs.some((e) => Number(e.strength ?? 1) > 0);
    // ١) من غير دليل: الدرجة مبتتحسبش، والمعيار بيتسجل ناقص
    const counted = raw !== null && hasEvidence ? raw : 0;
    if (raw !== null && !hasEvidence) reasons.push(c.label + ": درجة من غير دليل — متحسبتش");
    if (raw === null) missing.push(c.key);
    const w = weights[c.key];
    weighted += (counted * w) / 100;
    coveredWeight += hasEvidence ? w : 0;
    criteria.push({ key: c.key, label: c.label, weight: w, raw, counted, evidence: evs.length, hasEvidence });
  }

  const score = Math.round(weighted * 10) / 10;

  // ٤) الثقة: تغطية الوزن المُدعّم + حداثة الأدلة
  let freshness = 1;
  const ages = evidence.map((e) => evidenceAgeDays(e.at, now)).filter((v): v is number => v !== null);
  if (ages.length) {
    const avg = ages.reduce((a, b) => a + b, 0) / ages.length;
    freshness = avg <= 90 ? 1 : avg <= 365 ? 0.7 : 0.4;
  } else {
    freshness = 0.5;
  }
  const coverage = coveredWeight / 100;
  const confidence = Math.round(Math.max(0, Math.min(100, coverage * 100 * freshness)));

  if (score >= 70 && confidence < 40) reasons.push("النتيجة عالية والثقة منخفضة — محتاج أدلة أقوى قبل الاعتماد");

  return { score, confidence, criteria, missing, reasons, weights, at: now };
}

/** ترتيب: النتيجة الأول، والثقة كاسر تعادل. */
export function rank<T extends { id: string; score: number; confidence: number }>(items: T[]): T[] {
  return items.slice().sort((a, b) => (b.score - a.score) || (b.confidence - a.confidence));
}

export interface ComparisonRow {
  id: string;
  score: number;
  confidence: number;
  perCriterion: Record<string, { counted: number; delta: number | null }>;
}

/** مقارنة أداتين أو أكتر: الفرق في كل معيار + الفرق الكلي. */
export function compare(items: EvaluationResult[], ids: string[]): { winner: string | null; rows: ComparisonRow[]; notes: string[] } {
  const notes: string[] = [];
  if (!Array.isArray(items) || items.length < 2) {
    return { winner: null, rows: [], notes: ["المقارنة محتاجة أداتين على الأقل"] };
  }
  const best = items.reduce((a, b) => (b.score > a.score ? b : a), items[0]);
  const rows: ComparisonRow[] = items.map((it, i) => {
    const perCriterion: Record<string, { counted: number; delta: number | null }> = {};
    for (const c of it.criteria) {
      const other = best.criteria.find((x) => x.key === c.key);
      perCriterion[c.key] = { counted: c.counted, delta: other ? Math.round((c.counted - other.counted) * 10) / 10 : null };
    }
    return { id: (ids && ids[i]) || String(i), score: it.score, confidence: it.confidence, perCriterion };
  });
  if (best.confidence < 40) notes.push("الفايز ثقته أقل من ٤٠٪ — راجع الأدلة قبل قرار الشراء أو الاعتماد");
  if (items.some((it) => it.missing.length >= 4)) notes.push("فيه أدوات فيها ٤ معايير أو أكتر بدون بيانات");
  return { winner: (ids && ids[items.indexOf(best)]) || null, rows, notes };
}

/** أسباب تغيّر الترتيب بين تقييمين لنفس الأداة. */
export function changeReasons(before: EvaluationResult, after: EvaluationResult): string[] {
  const out: string[] = [];
  const delta = Math.round((after.score - before.score) * 10) / 10;
  if (delta !== 0) out.push("النتيجة اتغيرت " + (delta > 0 ? "+" : "") + delta + " نقطة");
  for (const c of after.criteria) {
    const old = before.criteria.find((x) => x.key === c.key);
    if (!old) continue;
    if (old.counted !== c.counted) out.push(c.label + ": " + old.counted + " → " + c.counted);
    if (!old.hasEvidence && c.hasEvidence) out.push(c.label + ": بقى ليه دليل");
  }
  const confDelta = after.confidence - before.confidence;
  if (confDelta !== 0) out.push("الثقة اتغيرت " + (confDelta > 0 ? "+" : "") + confDelta);
  return out;
}
