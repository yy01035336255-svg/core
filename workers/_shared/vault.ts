// خزنة أسرار الـWorker — AES-GCM بمفتاح مستقل (VAULT_KEY).
//
// قواعد ثابتة (شروط المراجع):
// ١) VAULT_KEY سرّ Worker مستقل. ممنوع يكون مشتق من أي مفتاح توكن، وممنوع يساوي أي مفتاح توكن موجود.
// ٢) AES-GCM من Web Crypto، nonce عشوائي 96-bit لكل عملية، ومتخزن مع النص المشفر.
// ٣) مفيش مفتاح افتراضي في الكود. لو VAULT_KEY مش موجود → رفض بخطأ واضح.
// ٤) مفيش مسار بيرجّع السر. القراءة بترجع key_hint وآخر ٤ حروف بس.
// ٥) الحماية أدمن من السيرفر (إيميل المالك) مش من التوكن، وكل عملية بتتسجل في audit_logs.
// ٦) مفيش سرّ في العميل — أي رد للواجهة يعدي على publicView.
// ٧) أي نداء خارجي عليه قائمة هوستات مسموحة، ورفض النطاقات الداخلية.
// ٨) تغيير المفتاح: إعادة تشفير بمسار موثّق (VAULT_KEY_OLD → VAULT_KEY).

import { blockedIp } from "./net.ts";
import type { FirebaseUser } from "./auth.ts";

export const VAULT_VERSION = 1;
export const VAULT_ALG = "AES-GCM";
const IV_BYTES = 12; // 96-bit
const KEY_BYTES = 32; // AES-256

export class VaultError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message || code);
    this.code = code;
    this.name = "VaultError";
  }
}

export interface VaultEnv {
  VAULT_KEY?: string;
  VAULT_KEY_OLD?: string;
  ADMIN_TOKEN?: string;
  TOKEN_KEY?: string;
  GITHUB_TOKEN?: string;
  CLOUDFLARE_API_TOKEN?: string;
  OWNER_EMAIL?: string;
}

export interface SealedSecret {
  v: number;
  alg: string;
  iv: string;
  ct: string;
  key_hint: string;
  last4: string;
  created_at: string;
  updated_at: string;
}

export interface SecretMeta {
  key_hint?: string;
  now?: string;
}

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(text: string): Uint8Array {
  const s = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function tokenKeys(env: VaultEnv): string[] {
  return [env.ADMIN_TOKEN, env.TOKEN_KEY, env.GITHUB_TOKEN, env.CLOUDFLARE_API_TOKEN]
    .map((v) => String(v || ""))
    .filter((v) => v.length > 0);
}

/** مفتاح الخزنة: لازم موجود، ٣٢ بايت، ومش نفس أي مفتاح توكن. */
export async function vaultKey(env: VaultEnv, which: "current" | "old" = "current"): Promise<CryptoKey> {
  const raw = String(which === "old" ? env.VAULT_KEY_OLD || "" : env.VAULT_KEY || "");
  if (!raw) throw new VaultError(which === "old" ? "vault_key_old_missing" : "vault_key_missing");
  if (tokenKeys(env).indexOf(raw) !== -1) throw new VaultError("vault_key_reused_token");
  let bytes: Uint8Array;
  try {
    bytes = b64uDecode(raw);
  } catch {
    throw new VaultError("vault_key_invalid");
  }
  if (bytes.length !== KEY_BYTES) throw new VaultError("vault_key_invalid");
  return crypto.subtle.importKey("raw", bytes, { name: VAULT_ALG }, false, ["encrypt", "decrypt"]);
}

export function keyHint(value: string): string {
  const raw = String(value || "");
  if (!raw) return "";
  if (raw.length <= 8) return "…" + raw.slice(-2);
  return raw.slice(0, 4) + "…" + raw.slice(-4);
}

/** تشفير سرّ. بيرجّع سجل جاهز للتخزين — مفيهوش أي نص صريح غير آخر ٤ حروف. */
export async function sealSecret(env: VaultEnv, plaintext: string, meta: SecretMeta = {}): Promise<SealedSecret> {
  const value = String(plaintext == null ? "" : plaintext);
  if (!value) throw new VaultError("secret_empty");
  const key = await vaultKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = await crypto.subtle.encrypt({ name: VAULT_ALG, iv }, key, new TextEncoder().encode(value));
  const now = meta.now || new Date().toISOString();
  return {
    v: VAULT_VERSION,
    alg: VAULT_ALG,
    iv: b64uEncode(iv),
    ct: b64uEncode(new Uint8Array(cipher)),
    key_hint: keyHint(meta.key_hint || value),
    last4: value.slice(-4),
    created_at: now,
    updated_at: now,
  };
}

/** فك التشفير — للسيرفر بس. ممنوع أي مسار API يرجّع الناتج. */
export async function openSecret(env: VaultEnv, sealed: SealedSecret, which: "current" | "old" = "current"): Promise<string> {
  if (!sealed || Number(sealed.v) !== VAULT_VERSION || String(sealed.alg) !== VAULT_ALG) {
    throw new VaultError("vault_record_invalid");
  }
  const key = await vaultKey(env, which);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: VAULT_ALG, iv: b64uDecode(sealed.iv) },
      key,
      b64uDecode(sealed.ct),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new VaultError("vault_decrypt_failed");
  }
}

/** الشكل الوحيد المسموح يطلع للواجهة: مفيهوش iv ولا ct ولا السر. */
export function publicView(record: Partial<SealedSecret> & Record<string, unknown>): Record<string, unknown> {
  return {
    v: record.v ?? VAULT_VERSION,
    key_hint: record.key_hint || "",
    last4: record.last4 || "",
    created_at: record.created_at || "",
    updated_at: record.updated_at || "",
  };
}

/** حماية أدمن من السيرفر: إيميل المالك بس. */
export function isVaultAdmin(env: VaultEnv, user: FirebaseUser | null): boolean {
  const owner = String(env.OWNER_EMAIL || "").toLowerCase();
  if (!user || !user.email) return false;
  if (!owner) return false;
  return String(user.email).toLowerCase() === owner;
}

export function requireVaultAdmin(env: VaultEnv, user: FirebaseUser | null): void {
  if (!isVaultAdmin(env, user)) throw new VaultError("vault_admin_only");
}

/** إعادة التشفير عند تغيير المفتاح: يفك بالقديم ويشفر بالجديد. */
export async function reencrypt(env: VaultEnv, sealed: SealedSecret, meta: SecretMeta = {}): Promise<SealedSecret> {
  const plain = await openSecret(env, sealed, "old");
  const fresh = await sealSecret(env, plain, { key_hint: sealed.key_hint, now: meta.now });
  return { ...fresh, created_at: sealed.created_at || fresh.created_at };
}

/** نداء خارجي: هوست في القائمة المسموحة + ممنوع أي عنوان داخلي. */
export function assertOutboundAllowed(rawUrl: string, allowedHosts: string[]): URL {
  let url: URL;
  try {
    url = new URL(String(rawUrl || ""));
  } catch {
    throw new VaultError("outbound_url_invalid");
  }
  if (url.protocol !== "https:") throw new VaultError("outbound_scheme_blocked");
  const host = url.hostname.toLowerCase();
  if (!host) throw new VaultError("outbound_host_blocked");
  // ٧) النطاقات الداخلية بالنص
  if (/^(localhost|.*\.local|.*\.internal)$/.test(host)) throw new VaultError("outbound_host_blocked");
  if (/^\[?[0-9a-f:.]+\]?$/.test(host) && blockedIp(host.replace(/^\[|\]$/g, ""))) {
    throw new VaultError("outbound_ip_blocked");
  }
  if (/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    if (a === 127 || a === 10 || a === 0 || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)) {
      throw new VaultError("outbound_ip_blocked");
    }
  }
  const allow = (allowedHosts || []).map((h) => String(h || "").toLowerCase().trim()).filter(Boolean);
  const ok = allow.some((h) => host === h || host.endsWith("." + h));
  if (!ok) throw new VaultError("outbound_host_not_allowed");
  return url;
}

/** فحص مزوّد: 401/403/404 مش «شغال». */
export function classifyProbe(status: number): { ok: boolean; reason: string } {
  const code = Number(status) || 0;
  if (code >= 200 && code < 300) return { ok: true, reason: "ok" };
  if (code === 401) return { ok: false, reason: "auth_failed" };
  if (code === 403) return { ok: false, reason: "forbidden" };
  if (code === 404) return { ok: false, reason: "not_found" };
  if (code === 429) return { ok: false, reason: "rate_limited" };
  if (code === 0) return { ok: false, reason: "network" };
  return { ok: false, reason: "error_" + code };
}

/** حد محاولات الدخول: نافذة زمنية + سقف. */
export class AttemptLimiter {
  max: number;
  windowMs: number;
  hits: Map<string, number[]>;
  constructor(max = 8, windowMs = 15 * 60 * 1000) {
    this.max = Math.max(1, Number(max) || 8);
    this.windowMs = Math.max(1000, Number(windowMs) || 900000);
    this.hits = new Map();
  }
  private fresh(id: string, now: number): number[] {
    const list = (this.hits.get(id) || []).filter((t) => now - t < this.windowMs);
    this.hits.set(id, list);
    return list;
  }
  blocked(id: string, now = Date.now()): boolean {
    return this.fresh(String(id), now).length >= this.max;
  }
  record(id: string, now = Date.now()): boolean {
    const list = this.fresh(String(id), now);
    list.push(now);
    this.hits.set(String(id), list);
    return list.length > this.max;
  }
  reset(id: string): void {
    this.hits.delete(String(id));
  }
}
