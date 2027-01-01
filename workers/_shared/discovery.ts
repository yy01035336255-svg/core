// مزامنة المصادر — تحويل ردّ المصدر لبنود موحّدة، منع التكرار، واكتشاف التغيّر.
//
// قواعد ثابتة:
// ١) كل بند لازم مصدره الأصلي (source + external_id + url) — مفيش بند من غير أصل.
// ٢) التكرار بيتشال بالمعرّف الأصلي، وبالاسم المطبَّع كخط تاني.
// ٣) التغيّر بيتحسب بمقارنة النسخة/الوصف — والنتيجة حدث (update) مش كتابة فوق.
// ٤) أي مصدر بيتعامل كبيانات غير موثوقة: بنقرا حقول معروفة بس، ومفيش تنفيذ كود.
// ٥) حد أدنى بين مزامنتين لنفس المصدر — مفيش ضرب على حدود المصدر.

export type SourceKind = "github" | "npm" | "pypi" | "huggingface" | "apisguru";

export interface RawItem {
  external_id: string;
  name: string;
  url: string;
  version: string;
  description: string;
  license: string;
  pricing_model: string;
  stars?: number;
  updated_at?: string;
}

export interface DiscoveryEvent {
  kind: "new" | "update";
  external_id: string;
  name: string;
  field: string;
  from: string;
  to: string;
}

export class DiscoveryError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "DiscoveryError";
  }
}

const clean = (v: unknown, max = 300): string => String(v == null ? "" : v).trim().slice(0, max);
const safeUrl = (v: unknown): string => {
  const s = clean(v, 500);
  if (!/^https:\/\//i.test(s)) return "";
  return s;
};

/** تحويل ردّ المصدر لبنود موحّدة. أي شكل غير معروف بيرمي خطأ واضح. */
export function parseSource(kind: SourceKind, payload: unknown): RawItem[] {
  const rows: RawItem[] = [];
  const push = (item: RawItem) => {
    if (!item.external_id || !item.name || !item.url) return;
    rows.push(item);
  };

  if (kind === "github") {
    const list = Array.isArray((payload as any)?.items) ? (payload as any).items : Array.isArray(payload) ? payload : null;
    if (!list) throw new DiscoveryError("payload_shape_unknown");
    for (const r of list) {
      push({
        external_id: clean(r.full_name || r.name, 160),
        name: clean(r.name || r.full_name, 160),
        url: safeUrl(r.html_url),
        version: clean(r.pushed_at, 40),
        description: clean(r.description),
        license: clean(r.license?.spdx_id || r.license?.name, 60),
        pricing_model: "open_source",
        stars: Number(r.stargazers_count) || 0,
        updated_at: clean(r.updated_at, 40),
      });
    }
    return rows;
  }

  if (kind === "npm") {
    const list = Array.isArray((payload as any)?.objects) ? (payload as any).objects : null;
    if (!list) throw new DiscoveryError("payload_shape_unknown");
    for (const o of list) {
      const p = o?.package || {};
      push({
        external_id: clean(p.name, 160),
        name: clean(p.name, 160),
        url: safeUrl("https://www.npmjs.com/package/" + encodeURIComponent(clean(p.name, 160))),
        version: clean(p.version, 40),
        description: clean(p.description),
        license: clean(p.license, 60),
        pricing_model: "open_source",
        updated_at: clean(p.date, 40),
      });
    }
    return rows;
  }

  if (kind === "pypi") {
    const list = Array.isArray((payload as any)?.data) ? (payload as any).data : null;
    if (!list) throw new DiscoveryError("payload_shape_unknown");
    for (const o of list) {
      const p = o?.info || o || {};
      push({
        external_id: clean(p.name, 160),
        name: clean(p.name, 160),
        url: safeUrl(p.project_url || ("https://pypi.org/project/" + encodeURIComponent(clean(p.name, 160)) + "/")),
        version: clean(p.version, 40),
        description: clean(p.summary),
        license: clean(p.license, 60),
        pricing_model: "open_source",
      });
    }
    return rows;
  }

  if (kind === "huggingface") {
    const list = Array.isArray(payload) ? payload : null;
    if (!list) throw new DiscoveryError("payload_shape_unknown");
    for (const m of list) {
      const id = clean(m.id || m.modelId, 160);
      push({
        external_id: id,
        name: id,
        url: safeUrl("https://huggingface.co/" + id),
        version: clean(m.lastModified, 40),
        description: clean(m.pipeline_tag, 80),
        license: clean(m.cardData?.license, 60),
        pricing_model: "open_source",
        updated_at: clean(m.lastModified, 40),
      });
    }
    return rows;
  }

  if (kind === "apisguru") {
    const map = (payload as any)?.apis;
    if (!map || typeof map !== "object") throw new DiscoveryError("payload_shape_unknown");
    for (const key of Object.keys(map)) {
      const a = map[key];
      const url = safeUrl(a?.swaggerUrl || a?.openapiUrl);
      if (!url) continue;
      push({
        external_id: clean(key, 200),
        name: clean(a?.info?.title || key, 160),
        url,
        version: clean(a?.info?.version, 40),
        description: clean(a?.info?.description),
        license: clean(a?.info?.license?.name, 60),
        pricing_model: "unknown",
      });
    }
    return rows;
  }

  throw new DiscoveryError("source_kind_unknown");
}

export function normalizeName(name: string): string {
  return clean(name, 200).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** منع التكرار: بالمعرّف الأصلي، وبالاسم المطبَّع. */
export function dedupe(items: RawItem[]): RawItem[] {
  const seenId = new Set<string>();
  const seenName = new Set<string>();
  const out: RawItem[] = [];
  for (const it of items || []) {
    const key = it.external_id.toLowerCase();
    const nameKey = normalizeName(it.name);
    if (seenId.has(key) || seenName.has(nameKey)) continue;
    seenId.add(key);
    seenName.add(nameKey);
    out.push(it);
  }
  return out;
}

/** مقارنة الجديد بالقديم → أحداث بس، مفيش كتابة فوق. */
export function diffItems(existing: RawItem[], incoming: RawItem[]): DiscoveryEvent[] {
  const byId = new Map<string, RawItem>();
  for (const e of existing || []) byId.set(e.external_id.toLowerCase(), e);
  const events: DiscoveryEvent[] = [];
  for (const it of incoming || []) {
    const old = byId.get(it.external_id.toLowerCase());
    if (!old) {
      events.push({ kind: "new", external_id: it.external_id, name: it.name, field: "", from: "", to: it.version });
      continue;
    }
    if (clean(old.version) !== clean(it.version)) {
      events.push({ kind: "update", external_id: it.external_id, name: it.name, field: "version", from: old.version, to: it.version });
    }
    if (clean(old.description) !== clean(it.description)) {
      events.push({ kind: "update", external_id: it.external_id, name: it.name, field: "description", from: old.description, to: it.description });
    }
    if (clean(old.license) !== clean(it.license)) {
      events.push({ kind: "update", external_id: it.external_id, name: it.name, field: "license", from: old.license, to: it.license });
    }
  }
  return events;
}

/** جدولة: أقل مدة بين مزامنتين لنفس المصدر. */
export function canSync(lastSyncISO: string | undefined, minIntervalMs: number, now = Date.now()): boolean {
  if (!lastSyncISO) return true;
  const t = Date.parse(lastSyncISO);
  if (!Number.isFinite(t)) return true;
  return now - t >= Math.max(0, minIntervalMs);
}

/** رابط الطلب لكل مصدر — https بس، وبحد صفحات معقول. */
export function sourceRequest(kind: SourceKind, query: string, limit = 30): { url: string; host: string } {
  const q = encodeURIComponent(clean(query, 120));
  const n = Math.max(1, Math.min(100, Number(limit) || 30));
  switch (kind) {
    case "github": return { url: "https://api.github.com/search/repositories?q=" + q + "&per_page=" + n, host: "api.github.com" };
    case "npm": return { url: "https://registry.npmjs.org/-/v1/search?text=" + q + "&size=" + n, host: "registry.npmjs.org" };
    case "pypi": return { url: "https://pypi.org/search/?q=" + q, host: "pypi.org" };
    case "huggingface": return { url: "https://huggingface.co/api/models?search=" + q + "&limit=" + n, host: "huggingface.co" };
    case "apisguru": return { url: "https://api.apis.guru/v2/list.json", host: "api.apis.guru" };
    default: throw new DiscoveryError("source_kind_unknown");
  }
}
