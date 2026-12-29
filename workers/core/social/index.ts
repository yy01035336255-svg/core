/* ============================================================
   النشر اليومي — المسار والماكينة
   ------------------------------------------------------------
   POST /api/social  {action}
   كل حساب Firebase = عميل (tenant) لوحده: حساباته وإحصائياته وسجله
   محدودة بمستنده، ومفيش عميل بيشوف عميل تاني.

   الأكشنز:
   • status    الحالة الكاملة (المنصات + المزوّدين + إيه الناقص + المنشور + التقرير)
   • save      حفظ بيانات اتصال مزوّد (بتتشفّر على السيرفر)
   • verify    إعادة التحقق من اتصال
   • disconnect فصل حساب
   • plan      عرض الطلبات اللي هتتبعت بالظبط (من غير تنفيذ)
   • run       تشغيل الدورة اليومية دلوقتي (dry أو live)
   • settings  جدولة + محتوى + وسائط
   • digest    معاينة التقرير / إرساله
   • runs      سجل التشغيل
   ============================================================ */

import { json, preflight, readJson } from "../../_shared/http.ts";
import { verifyFirebaseIdToken } from "../../_shared/auth.ts";
import { appUserId } from "../../_shared/owner.ts";
import { safeRequest } from "../automation-fetch.ts";
import { queryEq, nowISO } from "../../_shared/db.ts";
import { dayInCairo, cairoParts } from "../../_shared/cairo.ts";
import { PLATFORMS, platformOf, providerOf, missingFields, mask } from "./adapters.ts";
import type { Provider, ProviderCtx, Post, Step } from "./adapters.ts";
import {
  listAccounts, getAccount, saveAccount, deleteAccount, patchAccount,
  getSettings, saveSettings, enabledSettings, recordRun, listRuns,
  encryptSecrets, decryptSecrets, defaultSettings,
} from "./store.ts";
import type { AccountRow, SettingsRow } from "./store.ts";

/* ---------- أدوات الشبكة ---------- */

async function jsonCall(url: string, init: any = {}) {
  try {
    const res = await safeRequest(url, {
      method: init.method || "GET",
      headers: init.headers || {},
      body: init.body,
    });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { ok: res.ok, status: res.status, body: body == null ? { raw: String(text).slice(0, 400) } : body, text, headers: res.headers as any };
  } catch (error: any) {
    /* نداء الشبكة وقع (DNS/تحويل/مهلة) — بنرجّعه كفشل واضح مش استثناء بيوقع المسار */
    return { ok: false, status: 0, body: { error: "network", message: String((error && error.message) || error) }, text: "", headers: { get: () => null } as any };
  }
}

const MAX_MEDIA = 64 * 1024 * 1024;

async function mediaBytes(url: string) {
  if (!/^https?:\/\//i.test(String(url || ""))) return { ok: false, status: 0, buffer: null, type: "", size: 0, error: "رابط الفيديو لازم يبدأ بـ http" };
  try {
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) return { ok: false, status: res.status, buffer: null, type: "", size: 0, error: "HTTP " + res.status };
    const len = Number(res.headers.get("content-length") || 0);
    if (len && len > MAX_MEDIA) return { ok: false, status: 0, buffer: null, type: "", size: len, error: "الفيديو أكبر من ٦٤ ميجا" };
    const buffer = await res.arrayBuffer();
    return { ok: true, status: res.status, buffer, type: res.headers.get("content-type") || "video/mp4", size: buffer.byteLength };
  } catch (error: any) {
    return { ok: false, status: 0, buffer: null, type: "", size: 0, error: String((error && error.message) || error) };
  }
}

/* أي مزوّد بيرمي استثناء = فشل باسمه، مش 500 */
async function safeCheck(provider: Provider, ctx: ProviderCtx): Promise<{ ok: boolean; account?: string; detail: string; metrics?: Record<string, any>; credsUpdate?: Record<string, string> }> {
  try {
    return await provider.check(ctx);
  } catch (error: any) {
    return { ok: false, detail: "التحقق وقع: " + String((error && error.message) || error).slice(0, 300) };
  }
}

function providerCtx(creds: Record<string, string>, meta: Record<string, string>, post: Post, live: boolean): ProviderCtx {
  return { creds, meta, post, live, json: jsonCall as any, bytes: mediaBytes as any };
}

/* ---------- المحتوى ---------- */

/* بنك أفكار عربي — بيدور كل يوم لو المستخدم مكتبش كابشن بنفسه */
const IDEAS: Array<{ title: string; caption: string }> = [
  { title: "أداة صغيرة كل يوم", caption: "كل يوم ببني أداة صغيرة بتوفّر وقت. النهاردة: أداة بتجمّع أرقامك في رسالة واحدة وتوصلك أول ما تصحى.\n#برمجة #أتمتة" },
  { title: "الأتمتة مش رفاهية", caption: "الشغل اليدوي المتكرر هو اللي بياكل اليوم. أي حاجة بتعملها أكتر من مرتين في الأسبوع — اعملها أداة مرة واحدة.\n#أتمتة #إنتاجية" },
  { title: "الذكاء الاصطناعي كمساعد", caption: "مش عايز ذكاء اصطناعي يكتبلك كل حاجة. عايزه يخلّص الروتين ويسيبلك القرار.\n#ذكاء_اصطناعي #برمجة" },
  { title: "من فكرة لتطبيق", caption: "الفكرة اللي في دماغك مش هتتنفذ لوحدها. أول خطوة: اكتبها في سطر واحد، وبعدها ابدأ بأصغر نسخة تشتغل.\n#تطبيقات #برمجة" },
  { title: "أرقامك في مكان واحد", caption: "لو أرقام شغلك متفرقة على ٥ تطبيقات، انت مش عارف حاجة. لمّها في لوحة واحدة وشوفها كل صبح.\n#بيانات #إنتاجية" },
];

function pickIdea(day: string): { title: string; caption: string } {
  const index = Math.abs(Number(String(day).replace(/-/g, ""))) % IDEAS.length;
  return IDEAS[index];
}

export /* الفيديو الافتراضي: بيتولّد كل يوم على GitHub Actions وبيتحفظ على Pages (مجاني) */
const DEFAULT_MEDIA = "https://yy01035336255-svg.github.io/core/social/media/latest.mp4";

export function buildPost(settings: SettingsRow, day: string): { post: Post; source: string } {
  const idea = pickIdea(day);
  const configured = Array.isArray(settings.post.media) ? settings.post.media.filter(Boolean) : [];
  const media = configured.length ? configured : [DEFAULT_MEDIA];
  const index = media.length ? Math.abs(Number(String(day).replace(/-/g, ""))) % media.length : -1;
  const picked = index >= 0 ? String(media[index]) : "";
  const isVideo = /\.(mp4|mov|m4v|webm)(\?|$)/i.test(picked);
  const captionRaw = String(settings.post.caption || "").trim();
  const caption = (captionRaw || idea.caption).replace(/\{date\}/g, day).replace(/\{title\}/g, settings.post.title || idea.title);
  return {
    post: {
      title: String(settings.post.title || "").trim() || idea.title,
      caption,
      hashtags: String(settings.post.hashtags || ""),
      video_url: isVideo ? picked : "",
      image_url: picked && !isVideo ? picked : "",
      link: String(settings.post.link || ""),
    },
    source: captionRaw ? "كابشن مكتوب عندك" : "فكرة تلقائية من بنك الأفكار",
  };
}

/* ---------- التقرير ---------- */

export async function buildDigest(env: any, tenant: string, settings: SettingsRow, accounts: AccountRow[], day: string): Promise<string> {
  const lines: string[] = [];
  lines.push("تقرير المنصة — " + day.split("-").reverse().join("/"));

  /* تشغيلات الأتمتة النهاردة */
  let autoTotal = 0, autoOk = 0, autoFail = 0;
  try {
    const rows = await queryEq(env, "automation_runs", "user_id", tenant, { limit: 300 });
    const today = rows.filter((r) => String(r.started_at || "").slice(0, 10) >= day);
    autoTotal = today.length;
    autoOk = today.filter((r) => String(r.status) === "success").length;
    autoFail = autoTotal - autoOk;
  } catch { /* لو القراءة فشلت، بنكتب صفر بدل ما التقرير يقع */ }

  let posts = 0, postFails = 0;
  try {
    const rows = await listRuns(env, tenant, 40);
    const today = rows.filter((r) => String(r.day || "") === day);
    posts = today.reduce((sum, r) => sum + Number((r.published || []).length || 0), 0);
    postFails = today.reduce((sum, r) => sum + Number((r.failed || []).length || 0), 0);
  } catch { /* نفس الحكاية */ }

  lines.push("");
  lines.push("المنصة:");
  lines.push("• تشغيلات الأتمتة: " + autoTotal + " (نجح " + autoOk + " · فشل " + autoFail + ")");
  lines.push("• منشورات النهاردة: " + posts + (postFails ? " (فشل " + postFails + ")" : ""));

  if (accounts.length) {
    lines.push("");
    lines.push("النشر:");
    for (const account of accounts) {
      const platform = platformOf(account.platform);
      const name = platform ? platform.label : account.platform;
      const m = account.metrics || {};
      const bits: string[] = [];
      if (m.followers != null) bits.push("متابعين " + m.followers);
      if (m.subscribers != null) bits.push("مشتركين " + m.subscribers);
      if (m.views != null) bits.push("مشاهدات " + m.views);
      if (m.videos != null) bits.push("فيديوهات " + m.videos);
      lines.push("• " + name + ": " + (account.status === "connected" ? (bits.join(" · ") || "متصل") : "مش متصل"));
    }
  }

  lines.push("");
  lines.push("— اتبعت تلقائي من لوحة مستر يوسف");
  return lines.join("\n");
}

/* ---------- دورة يومية ---------- */

export interface DayResult {
  tenant: string;
  day: string;
  live: boolean;
  published: Array<{ platform: string; provider: string; ok: boolean; detail: string }>;
  failed: Array<{ platform: string; provider: string; ok: boolean; detail: string }>;
  skipped: Array<{ platform: string; reason: string }>;
  digest: { text: string; sent: boolean; detail: string };
  post: Post;
}

export async function runDay(env: any, tenant: string, opts: { live?: boolean; only?: string } = {}): Promise<DayResult> {
  const live = opts.live === true;
  const settings = await getSettings(env, tenant);
  const day = dayInCairo();
  const accounts = await listAccounts(env, tenant);
  const { post, source } = buildPost(settings, day);
  const wanted = (settings.platforms && settings.platforms.length ? settings.platforms : ["tiktok", "facebook", "youtube"]).filter((p) => !opts.only || p === opts.only);

  const result: DayResult = { tenant, day, live, published: [], failed: [], skipped: [], digest: { text: "", sent: false, detail: "" }, post };

  for (const platformId of wanted) {
    const account = accounts.find((a) => a.platform === platformId && a.status === "connected");
    if (!account) {
      result.skipped.push({ platform: platformId, reason: "مفيش حساب متصل" });
      continue;
    }
    const provider = providerOf(platformId, account.provider);
    if (!provider) {
      result.skipped.push({ platform: platformId, reason: "المزوّد مش معروف" });
      continue;
    }
    const creds = await decryptSecrets(env.SOCIAL_KEY, account.secrets_enc);
    const ctx = providerCtx(creds, account.meta || {}, post, live);
    if (!live) {
      const plan = await provider.plan(ctx);
      const detail = plan.error ? plan.error : "جاهز — " + plan.steps.length + " طلب";
      result.published.push({ platform: platformId, provider: provider.id, ok: !plan.error, detail });
      continue;
    }
    const run = await provider.execute(ctx);
    if (run.credsUpdate) {
      try {
        const merged = { ...creds, ...run.credsUpdate };
        const secrets_enc = await encryptSecrets(env.SOCIAL_KEY, merged);
        await patchAccount(env, tenant, platformId, provider.id, { secrets_enc, checked_at: nowISO() });
      } catch { /* لو الحفظ فشل، النشر نفسه نجح */ }
    }
    if (run.ok) result.published.push({ platform: platformId, provider: provider.id, ok: true, detail: run.detail });
    else result.failed.push({ platform: platformId, provider: provider.id, ok: false, detail: run.detail });
  }

  result.digest.text = await buildDigest(env, tenant, settings, accounts, day);

  /* تقرير: واتساب لو موصول، وإلا إشعار ntfy */
  const channel = reportChannel(accounts);
  if (channel) {
    const whatsapp = channel.account;
    const provider = providerOf(channel.platform, whatsapp.provider);
    if (provider) {
      const creds = await decryptSecrets(env.SOCIAL_KEY, whatsapp.secrets_enc);
      const ctx = providerCtx(creds, whatsapp.meta || {}, { title: "تقرير يومي", caption: result.digest.text }, live);
      if (live) {
        const run = await provider.execute(ctx);
        result.digest.sent = run.ok;
        result.digest.detail = run.detail;
      } else {
        const plan = await provider.plan(ctx);
        result.digest.sent = false;
        result.digest.detail = plan.error ? plan.error : "جاهز — " + plan.steps.length + " طلب";
      }
    }
  } else {
    result.digest.detail = "مفيش قناة تقرير موصولة (واتساب أو ntfy)";
  }

  await recordRun(env, {
    tenant,
    day,
    live,
    source,
    post: { title: post.title, caption: post.caption.slice(0, 500), video_url: post.video_url, image_url: post.image_url },
    published: result.published,
    failed: result.failed,
    skipped: result.skipped,
    digest_sent: result.digest.sent,
    digest_detail: result.digest.detail,
  });

  return result;
}

/* ---------- الـcron ---------- */

export async function socialTick(env: any): Promise<number> {
  let rows: SettingsRow[] = [];
  try { rows = await enabledSettings(env); } catch { return 0; }
  const now = Date.now();
  const parts = cairoParts(now);
  const hhmm = String(parts.h).padStart(2, "0") + ":" + String(parts.mi).padStart(2, "0");
  const day = dayInCairo(now);
  let ran = 0;
  for (const row of rows) {
    if (!row || row.enabled !== true) continue;
    if (String(row.last_run_date || "") === day) continue;
    const at = /^\d{1,2}:\d{2}$/.test(String(row.at_time || "")) ? String(row.at_time) : "09:00";
    if (hhmm !== at) continue;
    try {
      await runDay(env, String(row.tenant), { live: true });
      await saveSettings(env, { ...(await getSettings(env, String(row.tenant))), last_run_date: day, last_run_at: nowISO() });
      ran += 1;
    } catch { /* عميل فاشل مش بيوقف اللي بعده */ }
  }
  return ran;
}

/* ---------- المسار ---------- */

async function caller(req: Request, env: any) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try {
    const user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
    return { user, tenant: appUserId(env, user) || user.uid };
  } catch {
    return null;
  }
}

/* قناة التقرير: واتساب لو موصول، وإلا إشعار ntfy المجاني */
function reportChannel(accounts: AccountRow[]): { platform: string; provider: string; account: AccountRow } | null {
  for (const id of ["whatsapp", "ntfy"]) {
    const account = accounts.find((a) => a.platform === id && a.status === "connected");
    if (account) return { platform: id, provider: account.provider, account };
  }
  return null;
}

function platformView(accounts: AccountRow[]) {
  return PLATFORMS.map((platform) => ({
    id: platform.id,
    label: platform.label,
    color: platform.color,
    note: platform.note,
    providers: platform.providers.map((provider) => {
      const account = accounts.find((a) => a.platform === platform.id && a.provider === provider.id) || null;
      return {
        id: provider.id,
        label: provider.label,
        needs: provider.needs,
        docs: provider.docs,
        metaFields: provider.metaFields || [],
        connected: Boolean(account && account.status === "connected"),
        status: account ? account.status : "empty",
        account: account ? account.account : "",
        last_error: account ? account.last_error : "",
        metrics: account ? account.metrics || {} : {},
        keys: account ? account.keys || [] : [],
        checked_at: account ? account.checked_at : "",
      };
    }),
  }));
}

export async function socialRoute(req: Request, env: any, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

  const who = await caller(req, env);
  if (!who) return json({ error: "sign_in_required" }, 401);
  const tenant = who.tenant;

  let body: Record<string, any> = {};
  if (req.method !== "GET") {
    try { body = (await req.json()) as Record<string, any>; } catch { body = {}; }
    if (!body || typeof body !== "object") body = {};
  }
  const action = req.method === "GET" ? "status" : String(body.action || "status");

  /* ---------- الحالة ---------- */
  if (action === "status") {
    const accounts = await listAccounts(env, tenant);
    const settings = await getSettings(env, tenant);
    const day = dayInCairo();
    const { post, source } = buildPost(settings, day);
    const digest = await buildDigest(env, tenant, settings, accounts, day);
    const runs = await listRuns(env, tenant, 10);
    return json({
      ok: true,
      tenant,
      encryption: Boolean(env.SOCIAL_KEY),
      platforms: platformView(accounts),
      settings,
      post,
      post_source: source,
      digest: { text: digest, channel: reportChannel(accounts) },
      runs,
      today: day,
    });
  }

  /* ---------- حفظ اتصال ---------- */
  if (action === "save") {
    const platformId = String(body.platform || "");
    const providerId = String(body.provider || "");
    const platform = platformOf(platformId);
    const provider = providerOf(platformId, providerId);
    if (!platform || !provider) return json({ error: "unknown_platform" }, 400);
    if (!env.SOCIAL_KEY) return json({ error: "no_encryption_key", hint: "مفتاح التشفير SOCIAL_KEY مش مضبوط على السيرفر." }, 503);

    const creds: Record<string, string> = {};
    for (const field of provider.needs) {
      const value = String((body.creds || {})[field.key] || "").trim();
      if (value) creds[field.key] = value;
    }
    const meta: Record<string, string> = {};
    for (const field of provider.metaFields || []) {
      const value = String((body.meta || {})[field.key] || "").trim();
      if (value) meta[field.key] = value;
    }

    /* لو المزوّد شغّال بالفعل، بنكمّل الأسرار القديمة اللي مش مبعوتة */
    const existing = await getAccount(env, tenant, platformId, providerId);
    if (existing && existing.secrets_enc) {
      const old = await decryptSecrets(env.SOCIAL_KEY, existing.secrets_enc);
      for (const key of Object.keys(old)) if (!creds[key]) creds[key] = old[key];
      for (const key of Object.keys(existing.meta || {})) if (!meta[key]) meta[key] = String((existing.meta as any)[key]);
    }

    const missing = missingFields(provider, creds);
    if (missing.length) return json({ error: "missing_fields", missing }, 400);

    const ctx = providerCtx(creds, meta, buildPost(await getSettings(env, tenant), dayInCairo()).post, false);
    const check = await safeCheck(provider, ctx);
    const finalCreds = { ...creds, ...(check.credsUpdate || {}) };
    const finalMeta = { ...meta, ...(check.ok && check.metrics && check.metrics.page_id ? { page_id: String(check.metrics.page_id) } : {}) };

    await saveAccount(env, {
      tenant,
      platform: platformId,
      provider: providerId,
      label: platform.label + " — " + provider.label,
      account: check.ok ? String(check.account || "") : "",
      status: check.ok ? "connected" : "error",
      last_error: check.ok ? "" : String(check.detail || "").slice(0, 400),
      metrics: check.metrics || {},
      meta: finalMeta,
      keys: provider.needs.map((f) => f.key).concat((provider.metaFields || []).map((f) => f.key)),
      secrets_enc: await encryptSecrets(env.SOCIAL_KEY, finalCreds),
      created_at: existing ? existing.created_at : nowISO(),
      updated_at: nowISO(),
      checked_at: nowISO(),
    });

    return json({ ok: check.ok, status: check.ok ? "connected" : "error", detail: check.detail, account: check.account || "", metrics: check.metrics || {} }, check.ok ? 200 : 400);
  }

  /* ---------- تحقق ---------- */
  if (action === "verify") {
    const platformId = String(body.platform || "");
    const providerId = String(body.provider || "");
    const account = await getAccount(env, tenant, platformId, providerId);
    if (!account) return json({ error: "not_connected" }, 404);
    const provider = providerOf(platformId, providerId);
    if (!provider) return json({ error: "unknown_provider" }, 400);
    const creds = await decryptSecrets(env.SOCIAL_KEY, account.secrets_enc);
    const ctx = providerCtx(creds, account.meta || {}, buildPost(await getSettings(env, tenant), dayInCairo()).post, false);
    const check = await safeCheck(provider, ctx);
    await patchAccount(env, tenant, platformId, providerId, {
      status: check.ok ? "connected" : "error",
      last_error: check.ok ? "" : String(check.detail || "").slice(0, 400),
      account: check.ok ? String(check.account || account.account || "") : account.account || "",
      metrics: check.metrics || account.metrics || {},
      checked_at: nowISO(),
    });
    return json({ ok: check.ok, detail: check.detail, account: check.account || "", metrics: check.metrics || {} });
  }

  /* ---------- فصل ---------- */
  if (action === "disconnect") {
    const done = await deleteAccount(env, tenant, String(body.platform || ""), String(body.provider || ""));
    return json({ ok: done });
  }

  /* ---------- خطة (dry) ---------- */
  if (action === "plan") {
    const platformId = String(body.platform || "");
    const account = await getAccount(env, tenant, platformId, String(body.provider || ""));
    if (!account) return json({ error: "not_connected" }, 404);
    const provider = providerOf(platformId, account.provider);
    if (!provider) return json({ error: "unknown_provider" }, 400);
    const creds = await decryptSecrets(env.SOCIAL_KEY, account.secrets_enc);
    const settings = await getSettings(env, tenant);
    const { post } = buildPost(settings, dayInCairo());
    const plan = await provider.plan(providerCtx(creds, account.meta || {}, post, false));
    const steps = plan.steps.map((step: Step) => ({
      label: step.label,
      method: step.method,
      url: step.url,
      headers: Object.fromEntries(Object.keys(step.headers || {}).map((k) => [k, /authorization|x-api-key/i.test(k) ? "••••" : String((step.headers as any)[k])])),
      body: typeof step.body === "string" ? step.body.replace(/(access_token|key|secret)=[^&]+/gi, "$1=••••") : step.body,
      note: step.note,
    }));
    return json({ ok: !plan.error, error: plan.error || "", steps, post });
  }

  /* ---------- تشغيل ---------- */
  if (action === "run") {
    const live = body.live === true;
    const result = await runDay(env, tenant, { live, only: body.only ? String(body.only) : undefined });
    return json({ ok: result.failed.length === 0, result });
  }

  /* ---------- إعدادات ---------- */
  if (action === "settings") {
    const current = await getSettings(env, tenant);
    const next: SettingsRow = {
      ...current,
      tenant,
      enabled: body.enabled === undefined ? current.enabled : body.enabled === true,
      at_time: /^\d{1,2}:\d{2}$/.test(String(body.at_time || "")) ? String(body.at_time) : current.at_time,
      platforms: Array.isArray(body.platforms) ? body.platforms.map(String).filter((p: string) => platformOf(p)) : current.platforms,
      post: {
        title: body.post && body.post.title !== undefined ? String(body.post.title).slice(0, 200) : current.post.title,
        caption: body.post && body.post.caption !== undefined ? String(body.post.caption).slice(0, 4000) : current.post.caption,
        hashtags: body.post && body.post.hashtags !== undefined ? String(body.post.hashtags).slice(0, 300) : current.post.hashtags,
        link: body.post && body.post.link !== undefined ? String(body.post.link).slice(0, 400) : current.post.link,
        media: body.post && Array.isArray(body.post.media) ? body.post.media.map(String).filter((u: string) => /^https?:\/\//i.test(u)).slice(0, 60) : current.post.media,
      },
      last_run_date: current.last_run_date,
      last_run_at: current.last_run_at,
      next_due_at: "",
    };
    await saveSettings(env, next);
    return json({ ok: true, settings: next });
  }

  /* ---------- التقرير ---------- */
  if (action === "digest") {
    const settings = await getSettings(env, tenant);
    const accounts = await listAccounts(env, tenant);
    const text = await buildDigest(env, tenant, settings, accounts, dayInCairo());
    if (body.send !== true) return json({ ok: true, text, sent: false });
    const channel = reportChannel(accounts);
    if (!channel) return json({ ok: false, text, sent: false, detail: "مفيش قناة تقرير موصولة (واتساب أو ntfy)" }, 400);
    const provider = providerOf(channel.platform, channel.account.provider);
    if (!provider) return json({ ok: false, text, sent: false, detail: "المزوّد مش معروف" }, 400);
    const creds = await decryptSecrets(env.SOCIAL_KEY, channel.account.secrets_enc);
    const run = await provider.execute(providerCtx(creds, channel.account.meta || {}, { title: "تقرير يومي", caption: text }, true));
    return json({ ok: run.ok, text, sent: run.ok, detail: run.detail, steps: run.steps, channel: channel.platform }, run.ok ? 200 : 400);
  }

  /* ---------- السجل ---------- */
  if (action === "runs") {
    return json({ ok: true, runs: await listRuns(env, tenant, 20) });
  }

  return json({ error: "unknown_action", actions: ["status", "save", "verify", "disconnect", "plan", "run", "settings", "digest", "runs"] }, 400);
}
