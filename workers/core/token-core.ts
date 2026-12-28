/* ============================================================
   منطق خزنة التوكنات النقي — من غير شبكة ولا قاعدة بيانات.
   ------------------------------------------------------------
   كل حاجة هنا دالة على قيم بس، عشان تتختبر لوحدها (tests/tokens.mjs).
   النداءات والتخزين في tokens.ts.
   ============================================================ */

export type ProviderId = "gemini" | "anthropic" | "openai" | "openrouter" | "groq" | "github" | "cloudflare";

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  /* بيشتغل في /api/model/generate؟ */
  model: boolean;
  hint: string;
}

export const PROVIDERS: ProviderMeta[] = [
  { id: "gemini", name: "Google Gemini", model: true, hint: "AIza…" },
  { id: "anthropic", name: "Anthropic Claude", model: true, hint: "sk-ant-…" },
  { id: "openai", name: "OpenAI", model: true, hint: "sk-…" },
  { id: "openrouter", name: "OpenRouter", model: true, hint: "sk-or-…" },
  { id: "groq", name: "Groq", model: true, hint: "gsk_…" },
  { id: "github", name: "GitHub", model: false, hint: "ghp_… أو github_pat_…" },
  { id: "cloudflare", name: "Cloudflare", model: false, hint: "API Token" },
];

const PROVIDER_IDS = PROVIDERS.map((p) => p.id);

export function providerOf(id: unknown): ProviderMeta | null {
  const key = String(id || "").trim().toLowerCase();
  if (PROVIDER_IDS.indexOf(key as ProviderId) === -1) return null;
  return PROVIDERS.find((p) => p.id === key) || null;
}

/* توكن الوصول بتاع المنصة: pk_ + ٣٢ حرف. السيرفر بيحفظ هاش بس. */
export const ACCESS_PREFIX = "pk_";
const ACCESS_RE = /^pk_[A-Za-z0-9_-]{24,64}$/;

export function isAccessTokenShape(value: unknown): boolean {
  return ACCESS_RE.test(String(value || "").trim());
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function newAccessToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return ACCESS_PREFIX + b64url(bytes);
}

/* آخر ٤ حروف بس — اللي بيتعرض في الواجهة عشان صاحب التوكن يعرف أنهي واحد */
export function tokenHint(secret: unknown): string {
  const text = String(secret || "");
  if (!text) return "";
  return "…" + text.slice(-4);
}

/* الطلبات المسجّلة في آخر فترة — إجمالي النداءات والحروف */
export function summarize(rows: Array<Record<string, any>>): { calls: number; chars: number } {
  let calls = 0;
  let chars = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    calls += 1;
    chars += Number(row.chars_in || 0) + Number(row.chars_out || 0);
  }
  return { calls, chars };
}

/* اسم مقروء من الإيميل لو الاسم مش موجود */
export function nameFromEmail(email: unknown): string {
  const text = String(email || "").trim();
  const at = text.indexOf("@");
  return at > 0 ? text.slice(0, at) : text;
}

/* حالة الإذن اللي الصفحة بتعرضها */
export function grantStatusLabel(status: unknown): string {
  const value = String(status || "");
  if (value === "approved") return "مسموح — دايم";
  if (value === "revoked") return "ملغي";
  if (value === "denied") return "مرفوض";
  return "مستني موافقة";
}
