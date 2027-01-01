// إدارة مفاتيح المزوّدين — فحص المفتاح وتدويره وتاريخ الصلاحية.
//
// قواعد ثابتة:
// ١) المفتاح مش بيتطبع ولا بيترجع في أي رد — آخر ٤ حروف بس.
// ٢) كل مزوّد له هوست واحد بالظبط، وأي طلب لفايلات تانية بيترفض قبل ما يخرج.
// ٣) 401 / 403 / 404 معناها «المفتاح مش شغال» — مش نجاح.
// ٤) 429 معناها «المفتاح شغال بس مشغول» — مش فشل مفتاح.
// ٥) التدوير بيرفض المفتاح اللي زي القديم بالظبط، وكل تدوير بيسجل kid ووقت.

import { keyHint } from "./vault.ts";

export type ProviderName = "gemini" | "groq" | "openrouter" | "github" | "cloudflare" | "deepseek" | "openai";

export interface ProviderSpec {
  name: ProviderName;
  label: string;
  host: string;
  path: string;
  auth: "bearer" | "x-api-key" | "query";
  queryParam?: string;
  defaultRotationDays: number;
}

export const PROVIDERS: Record<ProviderName, ProviderSpec> = {
  gemini: { name: "gemini", label: "Google Gemini", host: "generativelanguage.googleapis.com", path: "/v1beta/models", auth: "query", queryParam: "key", defaultRotationDays: 90 },
  groq: { name: "groq", label: "Groq", host: "api.groq.com", path: "/openai/v1/models", auth: "bearer", defaultRotationDays: 90 },
  openrouter: { name: "openrouter", label: "OpenRouter", host: "openrouter.ai", path: "/api/v1/key", auth: "bearer", defaultRotationDays: 90 },
  github: { name: "github", label: "GitHub", host: "api.github.com", path: "/rate_limit", auth: "bearer", defaultRotationDays: 180 },
  cloudflare: { name: "cloudflare", label: "Cloudflare", host: "api.cloudflare.com", path: "/client/v4/user/tokens/verify", auth: "bearer", defaultRotationDays: 180 },
  deepseek: { name: "deepseek", label: "DeepSeek", host: "api.deepseek.com", path: "/models", auth: "bearer", defaultRotationDays: 90 },
  openai: { name: "openai", label: "OpenAI", host: "api.openai.com", path: "/v1/models", auth: "bearer", defaultRotationDays: 90 },
};

export class ProviderKeyError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "ProviderKeyError";
  }
}

/* التلميح واحد في المنصة كلها: نفس دالة الخزنة (keyHint) — آخر ١٢ حرف
   للمفتاح الطويل، وآخر ٤ للمفتاح القصير. مفيش نسختين مختلفتين. */
export function hintOf(secret: string): string {
  return keyHint(secret);
}

export function providerSpec(name: string): ProviderSpec {
  const spec = PROVIDERS[String(name || "").toLowerCase() as ProviderName];
  if (!spec) throw new ProviderKeyError("provider_unknown");
  return spec;
}

/** بناء طلب الفحص. المفتاح بيتحط في الهيدر أو الكويري، ومش بيرجع في أي نص. */
export function probeRequest(name: string, secret: string): { url: string; host: string; headers: Record<string, string> } {
  const spec = providerSpec(name);
  const key = String(secret || "");
  if (!key) throw new ProviderKeyError("secret_required");
  const headers: Record<string, string> = { Accept: "application/json" };
  let path = spec.path;
  if (spec.auth === "bearer") headers.Authorization = "Bearer " + key;
  else if (spec.auth === "x-api-key") headers["x-api-key"] = key;
  else path = path + "?" + String(spec.queryParam || "key") + "=" + encodeURIComponent(key);
  return { url: "https://" + spec.host + path, host: spec.host, headers };
}

/** تصنيف رد المزوّد: الشغّال بس هو 2xx. */
export function classifyProvider(status: number): { ok: boolean; state: "ok" | "unauthorized" | "not_found" | "rate_limited" | "server_error" | "unreachable"; reason: string } {
  if (status === 401 || status === 403) return { ok: false, state: "unauthorized", reason: "key_rejected" };
  if (status === 404) return { ok: false, state: "not_found", reason: "endpoint_not_found" };
  if (status === 429) return { ok: false, state: "rate_limited", reason: "key_busy_not_broken" };
  if (status >= 500) return { ok: false, state: "server_error", reason: "provider_down" };
  if (status === 0) return { ok: false, state: "unreachable", reason: "no_response" };
  if (status >= 200 && status < 300) return { ok: true, state: "ok", reason: "working" };
  return { ok: false, state: "server_error", reason: "unexpected_status" };
}

/** مفتاح متساوي بالظبط أو بنفس آخر ٤ حروف مع نفس المزوّد = تدوير مرفوض. */
export function rotationRefused(prev: { provider: string; hint: string; fingerprint: string } | null, next: { provider: string; secret: string; fingerprint: string }): { refused: boolean; code: string } {
  if (!prev) return { refused: false, code: "" };
  if (String(prev.provider || "") !== String(next.provider || "")) return { refused: false, code: "" };
  /* البصمة بس: مفتاح جديد سليم ممكن يصادف نفس آخر ٤ حروف بالصدفة،
     ورفضه غلط. الشرط الوحيد إنه مش نفس المفتاح فعلاً. */
  if (String(prev.fingerprint || "") && prev.fingerprint === next.fingerprint) return { refused: true, code: "rotation_same_key" };
  return { refused: false, code: "" };
}

/** بصمة للتحقق من التكرار — مش المفتاح نفسه، ومش قابلة للعكس. */
export async function fingerprint(secret: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("provider-key-v1:" + String(secret || "")));
  return Array.from(new Uint8Array(buf)).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** هل المفتاح محتاج تدوير؟ */
export function rotationDue(record: { rotated_at?: string; rotation_days?: number } | null, now = Date.now()): { due: boolean; days_left: number } {
  const days = Math.max(1, Number(record?.rotation_days || 90));
  const at = Date.parse(String(record?.rotated_at || ""));
  if (!Number.isFinite(at)) return { due: true, days_left: 0 };
  const left = Math.floor((at + days * 86400000 - now) / 86400000);
  return { due: left <= 0, days_left: left };
}

/** عرض آمن: مفيش سر خالص. */
export function safeView(record: Record<string, any>): Record<string, unknown> {
  return {
    provider: String(record.provider || ""),
    label: String(record.label || ""),
    hint: String(record.hint || ""),
    kid: String(record.kid || ""),
    rotated_at: record.rotated_at || null,
    rotation_days: Number(record.rotation_days || 0),
    last_status: record.last_status == null ? null : Number(record.last_status),
    last_state: String(record.last_state || ""),
    last_checked_at: record.last_checked_at || null,
  };
}
