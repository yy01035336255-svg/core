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

/* ============================================================
   مفتاح الشريك — قرار نقي بيتختبر لوحده.
   ------------------------------------------------------------
   النداء بيتحوّل لمفتاح الشريك (Groq) لو كل ده صح:
   - المفتاح متسجّل على السيرفر،
   - اللي بينده داخل بتوكن وصول (مش جلسة)،
   - ومش صاحب المنصة،
   - ومالوش مفتاحه الخاص ولا إذن موافَق عليه.
   الغلط اللي الملف ده بيمنعه: عضو عنده «موافقة دايمة» على مفتاح
   صاحب المنصة كان بيتحوّل لمفتاح الشريك، يعني الموافقة كانت بتتلغي.
   ============================================================ */
export interface PartnerPick {
  kind?: string;
  ownerUid?: string;
}

export function usesPartnerKey(input: {
  partnerKey?: unknown;
  callerKind?: string;
  callerEmail?: string;
  ownerEmail?: string;
  provider?: string;
  pick?: PartnerPick | null;
}): boolean {
  if (!String(input.partnerKey || "").trim()) return false;
  if (String(input.callerKind || "") !== "access") return false;

  const ownerAddr = String(input.ownerEmail || "").trim().toLowerCase();
  const mineAddr = String(input.callerEmail || "").trim().toLowerCase();
  /* صاحب المنصة نفسه عمره ما يتحوّل لمفتاح الشريك */
  if (ownerAddr && mineAddr === ownerAddr) return false;
  /* حسابات خدمة المنصة (@core-agent.local) بتشتغل على مفتاح المنصة
     والفاتورة على صاحب المنصة — هي المنصة نفسها، مش شريك */
  if (mineAddr.endsWith("@core-agent.local")) return false;

  const pick = input.pick || null;
  /* معاه مفتاحه الخاص أو إذن على مفتاح عضو تاني: يفضل عليه */
  if (pick && pick.kind && pick.kind !== "platform") return false;
  /* إذن موافَق عليه على مفتاح المنصة: ownerUid متسجّل — يفضل على الشريك */
  if (pick && pick.kind === "platform" && String(pick.ownerUid || "")) return false;

  return true;
}

/* ============================================================
   بوابة العضوية — مين يحق له يستخدم الموديل.
   ------------------------------------------------------------
   مسموح: توكن وصول صادر بموافقة · صاحب المنصة (إيميل أو uid) ·
   حسابات الخدمة @core-agent.local · عضو صفه active (أو دوره owner).
   غير كده: 403 not_a_member. الحساب اللي بيدخل بجوجل لوحده بيتعمل له
   صف عضو من غير status — وده مش حق، فبيترفض.
   ============================================================ */
export interface MemberRow {
  status?: string;
  role?: string;
}

export function modelAccessDecision(input: {
  callerKind?: string;
  callerEmail?: string;
  callerUid?: string;
  ownerEmail?: string;
  ownerUid?: string;
  member?: MemberRow | null;
}): { allow: boolean; reason: string } {
  const kind = String(input.callerKind || "");
  if (kind === "access") return { allow: true, reason: "access_token" };

  const email = String(input.callerEmail || "").trim().toLowerCase();
  const ownerAddr = String(input.ownerEmail || "").trim().toLowerCase();
  if (email && ownerAddr && email === ownerAddr) return { allow: true, reason: "owner" };
  if (email.endsWith("@core-agent.local")) return { allow: true, reason: "service" };

  const ownerUid = String(input.ownerUid || "");
  if (ownerUid && String(input.callerUid || "") === ownerUid) return { allow: true, reason: "owner_uid" };

  const member = input.member || null;
  if (member) {
    if (String(member.status || "") === "active") return { allow: true, reason: "member" };
    if (String(member.role || "") === "owner") return { allow: true, reason: "owner_row" };
  }
  return { allow: false, reason: "not_a_member" };
}
