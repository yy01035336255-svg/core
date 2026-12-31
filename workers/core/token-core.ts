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
   توكنات الأجهزة — كل جهاز/حساب بتوكنه، وإذن محدّد بمدة.
   ------------------------------------------------------------
   نفس منطق خزنة التوكنات: كل حاجة هنا دالة على قيم بس (بتتختبر في
   tests/tokens.mjs)، والنداءات والتخزين في tokens.ts.
   ============================================================ */

/* توكن جهاز: dt_ + ٢٤ بايت. السيرفر بيحفظ هاش بس — مفيش نسخة ترجع. */
export const DEVICE_PREFIX = "dt_";
const DEVICE_RE = /^dt_[A-Za-z0-9_-]{24,64}$/;

export function isDeviceTokenShape(value: unknown): boolean {
  return DEVICE_RE.test(String(value || "").trim());
}

export function newDeviceToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return DEVICE_PREFIX + b64url(bytes);
}

/* الأدوات اللي توكن الجهاز يقدر يستخدمها.
   المسار هو نفس مسار الـAPI: التوكن بيمشي على نفس البوابة، مفيش باب خلفي. */
export interface ToolMeta {
  id: string;
  name: string;
  method: string;
  path: string;
  note: string;
}

export const TOOLS: ToolMeta[] = [
  { id: "model.generate", name: "توليد نص بموديل", method: "POST", path: "/api/model/generate", note: "المفتاح من الخزنة، مش من المتصفح" },
  { id: "model.proxy", name: "بروكسي مزوّد", method: "POST", path: "/api/proxy", note: "أي مزوّد ليه مفتاح على السيرفر" },
  { id: "tokens.state", name: "حالة التوكن", method: "GET", path: "/api/tokens/state", note: "التوكن يقرا صلاحياته واستهلاكه" },
  { id: "tokens.usage", name: "سجل الاستهلاك", method: "GET", path: "/api/tokens/usage", note: "آخر النداءات المسجلة" },
  /* ---------- /v1: واجهة برمجة واحدة للمنصة ---------- */
  { id: "text.generate", name: "توليد نص (API)", method: "POST", path: "/v1/text", note: "سؤال ← نص بمفتاح المنصة" },
  { id: "code.generate", name: "توليد كود (API)", method: "POST", path: "/v1/code", note: "وصف برنامج ← كود جاهز" },
  { id: "image.generate", name: "توليد صورة (API)", method: "POST", path: "/v1/image", note: "وصف ← صورة base64" },
  { id: "search.web", name: "بحث في الويب (API)", method: "POST", path: "/v1/search", note: "كلمة بحث ← نتائج حقيقية" },
  { id: "site.publish", name: "نشر موقع (API)", method: "POST", path: "/v1/site", note: "HTML ← لينك موقع شغّال" },
  { id: "api.me", name: "حالة المفتاح (API)", method: "GET", path: "/v1/me", note: "المفتاح يقرا نوعه وصلاحياته" },
  { id: "agent.run", name: "الإيجنت (API)", method: "POST", path: "/v1/agent", note: "مهمة ← نتيجة بأدوات المنصة" },
  { id: "vision.to-code", name: "صورة ← كود (API)", method: "POST", path: "/v1/vision", note: "سكرين شوت ← صفحة HTML شغّالة" },
  { id: "jobs.enqueue", name: "إنشاء مهمة (API)", method: "POST", path: "/v1/jobs", note: "مهمة على الطابور تتنفّذ في الخلفية" },
  { id: "jobs.read", name: "حالة المهام (API)", method: "GET", path: "/v1/jobs", note: "قايمة المهام ونتايجها" },
  { id: "automation.read", name: "الأتمتة — قراءة (API)", method: "GET", path: "/v1/automation", note: "الووركفلوهات وآخر تشغيلاتها" },
];

const TOOL_IDS = TOOLS.map((tool) => tool.id);

/* كل الأدوات — للحالات اللي بتدّي إذن شامل */
export const ALL_SCOPES = "*";

export function toolOf(id: unknown): ToolMeta | null {
  const key = String(id || "").trim();
  return TOOLS.find((tool) => tool.id === key) || null;
}

/* المسار + الطريقة ← الأداة. مسار مش في السجل = مفيش أداة = الطلب بيقف. */
export function toolForPath(method: unknown, pathname: unknown): ToolMeta | null {
  const verb = String(method || "GET").trim().toUpperCase();
  let path = String(pathname || "").trim();
  if (!path) return null;
  if (path.length > 1 && path.endsWith("/")) path = path.replace(/\/+$/, "");
  return TOOLS.find((tool) => tool.path === path && (tool.method === verb || tool.method === "ANY")) || null;
}

/* الصلاحيات: «*» أو قايمة أدوات معروفة. أي أداة مش في السجل بترفض الطلب كله —
   الإذن مايتوسّعش بالغلط. */
export function parseScopes(input: unknown): { ok: boolean; scopes: string[]; bad: string[] } {
  const raw = Array.isArray(input) ? input : (input == null ? [] : [input]);
  const seen: string[] = [];
  const bad: string[] = [];
  for (const item of raw) {
    const key = String(item || "").trim();
    if (!key) continue;
    if (key === ALL_SCOPES) return { ok: true, scopes: [ALL_SCOPES], bad: [] };
    if (TOOL_IDS.indexOf(key) === -1) { bad.push(key); continue; }
    if (seen.indexOf(key) === -1) seen.push(key);
  }
  return { ok: bad.length === 0 && seen.length > 0, scopes: seen, bad };
}

export function scopeAllows(scopes: unknown, toolId: unknown): boolean {
  const list = Array.isArray(scopes) ? scopes.map((item) => String(item || "")) : [];
  if (list.indexOf(ALL_SCOPES) !== -1) return true;
  return list.indexOf(String(toolId || "")) !== -1;
}

export function scopeLabel(scopes: unknown): string {
  const list = Array.isArray(scopes) ? scopes.map((item) => String(item || "")) : [];
  if (!list.length) return "بدون أدوات";
  if (list.indexOf(ALL_SCOPES) !== -1) return "كل الأدوات";
  const names = list.map((id) => (toolOf(id) || { name: id }).name);
  return names.join(" · ");
}

/* المدد المعروضة في الصفحة. ٠ = دايم لحد ما يتشال. */
export const DURATIONS: Array<{ days: number; label: string }> = [
  { days: 1, label: "٢٤ ساعة" },
  { days: 7, label: "٧ أيام" },
  { days: 30, label: "٣٠ يوم" },
  { days: 90, label: "٩٠ يوم" },
  { days: 365, label: "سنة" },
  { days: 0, label: "دايم — لحد ما تلغيه" },
];

export function isDurationDays(days: unknown): boolean {
  const value = Number(days);
  return DURATIONS.some((item) => item.days === value);
}

/* تاريخ الانتهاء ISO، أو "" للدايم */
export function expiryFromDays(days: unknown, now: number = Date.now()): string {
  const value = Number(days);
  if (!value || value <= 0) return "";
  return new Date(now + value * 24 * 60 * 60 * 1000).toISOString();
}

export function isExpired(expiresAt: unknown, now: number = Date.now()): boolean {
  const text = String(expiresAt || "");
  if (!text) return false;
  const at = Date.parse(text);
  if (!Number.isFinite(at)) return false;
  return at <= now;
}

/* حالة التوكن دلوقتي: شغال / ملغي / منتهي */
export function deviceState(row: Record<string, any> | null, now: number = Date.now()): "active" | "revoked" | "expired" {
  if (!row) return "revoked";
  if (String(row.status || "") !== "active") return "revoked";
  if (isExpired(row.expires_at, now)) return "expired";
  return "active";
}

/* اللي الصفحة بتشوفه: آخر ٤ حروف وأول ٩ — ولا الهاش ولا التوكن */
export function deviceView(row: Record<string, any> | null, now: number = Date.now()): Record<string, any> {
  const item = row || {};
  const state = deviceState(item, now);
  return {
    id: String(item.device_id || item.id || ""),
    label: String(item.label || ""),
    hint: String(item.hint || ""),
    prefix: String(item.prefix || ""),
    scopes: Array.isArray(item.scopes) ? item.scopes.map((value: unknown) => String(value || "")) : [],
    scopes_label: scopeLabel(item.scopes),
    status: state,
    expires_at: String(item.expires_at || ""),
    created_at: String(item.created_at || ""),
    last_used_at: String(item.last_used_at || ""),
    uses: Number(item.uses || 0),
  };
}

/* رسالة 401 واضحة لكل حالة — المستخدم لازم يعرف يعمل إيه */
export function denyMessage(code: string): string {
  if (code === "revoked") return "التوكن ده اتلغى من صفحة التوكنات. ولّد توكن جديد من هناك.";
  if (code === "expired") return "التوكن ده خلصت مدته. ولّد توكن جديد بمدة أطول من صفحة التوكنات.";
  return "التوكن مش معروف على المنصة. اتأكد إنه متنسخش كامل، أو ولّد واحد جديد.";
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
  /* حسابات الخدمة: مش كلها إيميلها @core-agent.local، فبنطابق الـuid كمان
     (SERVICE_UIDS + WORKER_UID) عشان مايتقفلش حساب شغّال. */
  serviceUids?: string[];
  workerUid?: string;
  member?: MemberRow | null;
}): { allow: boolean; reason: string } {
  const kind = String(input.callerKind || "");
  if (kind === "access") return { allow: true, reason: "access_token" };

  const email = String(input.callerEmail || "").trim().toLowerCase();
  const ownerAddr = String(input.ownerEmail || "").trim().toLowerCase();
  if (email && ownerAddr && email === ownerAddr) return { allow: true, reason: "owner" };
  if (email.endsWith("@core-agent.local")) return { allow: true, reason: "service" };

  const callerUid = String(input.callerUid || "");
  const ownerUid = String(input.ownerUid || "");
  if (ownerUid && callerUid === ownerUid) return { allow: true, reason: "owner_uid" };

  /* حسابات الخدمة بالـuid — قبل قراءة صف العضو، عشان توفر قراءة فايربيس */
  const serviceUids = Array.isArray(input.serviceUids) ? input.serviceUids.map((value) => String(value)) : [];
  if (callerUid && serviceUids.indexOf(callerUid) !== -1) return { allow: true, reason: "service_uid" };
  if (callerUid && String(input.workerUid || "") && callerUid === String(input.workerUid)) {
    return { allow: true, reason: "service_uid" };
  }

  const member = input.member || null;
  if (member) {
    if (String(member.status || "") === "active") return { allow: true, reason: "member" };
    if (String(member.role || "") === "owner") return { allow: true, reason: "owner_row" };
  }
  return { allow: false, reason: "not_a_member" };
}
