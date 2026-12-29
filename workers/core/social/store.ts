/* ============================================================
   مخزن حسابات النشر — مشفّر ومفصول لكل عميل (tenant)
   ------------------------------------------------------------
   • كل صف في Firestore تحت social_accounts، ومعرّف المستند
     soc_<tenant>__<platform>__<provider>، فمفيش عميل يقدر يلمس صف
     بتاع عميل تاني (والفلترة بالـtenant على كل قراءة كمان).
   • الأسرار بتتخزن مشفّرة AES-GCM بمفتاح في الـWorker (SOCIAL_KEY).
     مفيش مفتاح في الكود، ومفيش سر بيرجع في أي رد — بس آخر ٤ حروف.
   • المفاتيح اللي مش سرية (page_id / phone_number_id / to) بتتخزن عادي.
   ============================================================ */

import { createDoc, patchDoc, listDocs, getDoc, deleteDoc } from "../../_shared/fsquery.ts";
import { nowISO, putDoc, queryEq } from "../../_shared/db.ts";

const ACCOUNTS = "social_accounts";
const SETTINGS = "social_settings";
const RUNS = "social_runs";

export interface AccountRow {
  id?: string;
  tenant: string;
  platform: string;
  provider: string;
  label: string;
  account: string;
  status: "connected" | "error" | "empty";
  last_error: string;
  metrics: Record<string, any>;
  meta: Record<string, string>;
  keys: string[];
  secrets_enc: string;
  created_at: string;
  updated_at: string;
  checked_at: string;
}

/* ---------- تشفير ---------- */

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function unb64(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function keyOf(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecrets(secret: string, data: Record<string, string>): Promise<string> {
  if (!secret) throw new Error("no_key");
  const key = await keyOf(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(data || {})));
  return "v1." + b64(iv) + "." + b64(new Uint8Array(ct));
}

export async function decryptSecrets(secret: string, blob: string): Promise<Record<string, string>> {
  if (!secret || !blob) return {};
  const parts = String(blob).split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return {};
  try {
    const key = await keyOf(secret);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(parts[1]) }, key, unb64(parts[2]));
    const parsed = JSON.parse(dec.decode(plain));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    /* مفتاح غلط أو blob تالف = مفيش أسرار، مش استثناء بيوقع المسار */
    return {};
  }
}

/* ---------- معرّفات ---------- */

export function accountId(tenant: string, platform: string, provider: string): string {
  const clean = (v: string) => String(v || "").replace(/[^\w.-]/g, "_").slice(0, 80);
  return "soc_" + clean(tenant) + "__" + clean(platform) + "__" + clean(provider);
}

export function settingsId(tenant: string): string {
  return "soc_" + String(tenant || "").replace(/[^\w.-]/g, "_").slice(0, 80);
}

/* ---------- الحسابات ---------- */

export async function listAccounts(env: any, tenant: string): Promise<AccountRow[]> {
  const rows = await listDocs(env, ACCOUNTS, { where: { tenant }, limit: 60 });
  return rows.filter((r) => String(r.tenant || "") === tenant) as unknown as AccountRow[];
}

export async function getAccount(env: any, tenant: string, platform: string, provider: string): Promise<AccountRow | null> {
  const id = accountId(tenant, platform, provider);
  const row = await getDoc(env, ACCOUNTS, id);
  if (!row || String(row.tenant || "") !== tenant) return null;
  return row as unknown as AccountRow;
}

export async function saveAccount(env: any, row: AccountRow): Promise<void> {
  const id = accountId(row.tenant, row.platform, row.provider);
  const { id: _drop, ...rest } = row as any;
  const existing = await getDoc(env, ACCOUNTS, id);
  if (existing && String(existing.tenant || "") !== row.tenant) throw new Error("tenant_mismatch");
  if (existing) {
    await patchDoc(env, ACCOUNTS, id, { ...rest, updated_at: nowISO() });
  } else {
    await createDocWithId(env, ACCOUNTS, id, { ...rest, created_at: nowISO(), updated_at: nowISO() });
  }
}

/* createDoc بتولّد معرّف تلقائي — هنا عايزين معرّفنا إحنا */
async function createDocWithId(env: any, coll: string, id: string, row: Record<string, unknown>): Promise<void> {
  await putDoc(env, coll, id, { ...row, id });
}

export async function deleteAccount(env: any, tenant: string, platform: string, provider: string): Promise<boolean> {
  const id = accountId(tenant, platform, provider);
  const row = await getDoc(env, ACCOUNTS, id);
  if (!row || String(row.tenant || "") !== tenant) return false;
  await deleteDoc(env, ACCOUNTS, id);
  return true;
}

export async function patchAccount(env: any, tenant: string, platform: string, provider: string, fields: Record<string, unknown>): Promise<void> {
  const id = accountId(tenant, platform, provider);
  const row = await getDoc(env, ACCOUNTS, id);
  if (!row || String(row.tenant || "") !== tenant) return;
  await patchDoc(env, ACCOUNTS, id, fields);
}

/* ---------- الإعدادات ---------- */

export interface SettingsRow {
  id?: string;
  tenant: string;
  enabled: boolean;
  at_time: string;
  timezone: string;
  platforms: string[];
  post: { title: string; caption: string; hashtags: string; media: string[]; link: string };
  next_due_at: string;
  last_run_date: string;
  last_run_at: string;
  updated_at: string;
}

export function defaultSettings(tenant: string): SettingsRow {
  return {
    tenant,
    enabled: false,
    at_time: "09:00",
    timezone: "Africa/Cairo",
    platforms: ["tiktok", "facebook", "youtube"],
    post: { title: "", caption: "", hashtags: "", media: [], link: "" },
    next_due_at: "",
    last_run_date: "",
    last_run_at: "",
    updated_at: "",
  };
}

export async function getSettings(env: any, tenant: string): Promise<SettingsRow> {
  const row = await getDoc(env, SETTINGS, settingsId(tenant));
  if (!row || String(row.tenant || "") !== tenant) return defaultSettings(tenant);
  const base = defaultSettings(tenant);
  return {
    ...base,
    ...row,
    tenant,
    post: { ...base.post, ...((row.post as any) || {}) },
    platforms: Array.isArray(row.platforms) ? row.platforms : base.platforms,
  } as SettingsRow;
}

export async function saveSettings(env: any, row: SettingsRow): Promise<void> {
  const id = settingsId(row.tenant);
  const existing = await getDoc(env, SETTINGS, id);
  const body = { ...row, id, updated_at: nowISO() };
  if (existing) await patchDoc(env, SETTINGS, id, body);
  else await createDocWithId(env, SETTINGS, id, body);
}

export async function allSettings(env: any): Promise<SettingsRow[]> {
  const rows = await listDocs(env, SETTINGS, { limit: 200 });
  return rows as unknown as SettingsRow[];
}

/* للـtick: المفعّل بس. كان بيمسح كل الإعدادات كل دقيقة (لحد ٢٠٠ مستند)
   واللوب بعدها بيرمي غير المفعّل — نفس النتيجة بقراءات أقل. */
export async function enabledSettings(env: any): Promise<SettingsRow[]> {
  const rows = await queryEq(env, SETTINGS, "enabled", true, { limit: 200 });
  return rows as unknown as SettingsRow[];
}

/* ---------- سجل التشغيل ---------- */

export async function recordRun(env: any, row: Record<string, any>): Promise<string> {
  try {
    const created = await createDoc(env, RUNS, { ...row, created_at: nowISO() });
    return String(created.id || "");
  } catch {
    return "";
  }
}

export async function listRuns(env: any, tenant: string, limit = 20): Promise<Record<string, any>[]> {
  const rows = await listDocs(env, RUNS, { where: { tenant }, order: { field: "created_at", desc: true }, limit });
  return rows;
}
