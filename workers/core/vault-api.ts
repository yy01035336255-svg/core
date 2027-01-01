// مسارات خزنة الأسرار — أدمن بس، وكل عملية بتتسجل في audit_logs.
// مفيش مسار بيرجّع السر: أي رد بيعدي على publicView.
import { json as routerJson } from "../_shared/http.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { queryEq, putDoc, nowISO } from "../_shared/db.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { appUserId } from "../_shared/owner.ts";
import {
  sealSecret, reencrypt, publicView, requireVaultAdmin, assertOutboundAllowed,
  classifyProbe, AttemptLimiter, VaultError, keyId,
} from "../_shared/vault.ts";
import type { SealedSecret, VaultEnv } from "../_shared/vault.ts";
import {
  probeRequest, classifyProvider, rotationRefused, fingerprint, rotationDue, safeView, providerSpec, hintOf,
  ProviderKeyError,
} from "../_shared/provider-keys.ts";

const COLL = "vault_secrets";
const AUDIT = "audit_logs";
const limiter = new AttemptLimiter(20, 10 * 60 * 1000);

/* (١) قايمة الفحص ثابتة هنا — ممنوع تيجي من العميل.
   البيئة تقدر تضيف هوستات بس بنفس الشكل الصارم (اسم + نقطة + اسم)،
   وأي مدخل فيه IP أو دومين ديناميكي أو شرطة في مكان غلط بيترمي. */
const PROBE_ALLOW_FIXED = [
  "api.github.com",
  "api.cloudflare.com",
  "api.groq.com",
  "openrouter.ai",
  "api.deepseek.com",
  "api.openai.com",
  "generativelanguage.googleapis.com",
];
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const DYNAMIC_DNS = /(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|ngrok\.io|localhost)$/i;
/* (٢) لوايح عامة: الهوست اللي آخر مقطعين فيه لاحقة عامة (co.uk · com.au · pages.dev …)
   بيترفض — يعني evil.co.uk مايعديش حتى لو شكله نطاق. */
const PUBLIC_SUFFIXES = [
  "co.uk", "org.uk", "me.uk", "ac.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp",
  "co.in", "com.br", "com.mx", "com.tr", "com.sa", "com.eg", "co.za",
  "pages.dev", "workers.dev", "github.io", "gitlab.io", "vercel.app", "netlify.app",
  "herokuapp.com", "onrender.com", "fly.dev", "appspot.com",
];
function publicSuffixOf(host: string): boolean {
  const parts = host.split(".");
  if (parts.length < 3) return false;
  return PUBLIC_SUFFIXES.indexOf(parts.slice(-2).join(".")) !== -1;
}
export function probeAllowlist(env: VaultApiEnv): string[] {
  const extra = String((env as any).PROBE_ALLOW_HOSTS || "")
    .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
    .filter((h) => HOST_RE.test(h) && !DYNAMIC_DNS.test(h) && !publicSuffixOf(h) && !/^\d+\.\d+\.\d+\.\d+$/.test(h));
  return Array.from(new Set(PROBE_ALLOW_FIXED.concat(extra)));
}

export type VaultApiEnv = FirebaseEnv & VaultEnv & { OWNER_EMAIL?: string };

function err(e: unknown): Response {
  const code = e instanceof VaultError ? e.code : e instanceof ProviderKeyError ? e.code : "vault_error";
  const status = code === "vault_admin_only" ? 403
    : code === "vault_key_missing" || code === "vault_key_old_missing" ? 503
    : code === "vault_decrypt_failed" ? 409
    : 400;
  return routerJson({ ok: false, error: code }, status);
}

/* (٥) سطر attempt قبل العملية وسطر result بعدها، والاتنين مايفشلوش الطلب */
async function audit(env: VaultApiEnv, user: FirebaseUser, action: string, target: string, detail: string): Promise<void> {
  const id = "a_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  try {
    await putDoc(env as any, AUDIT, id, {
      uid: user.uid,
      email: user.email || "",
      action,
      target,
      detail,
      at: nowISO(),
    });
  } catch { /* التسجيل مايوقفش العملية */ }
}

function slug(name: string): string {
  return String(name || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export async function vaultRoute(
  req: Request,
  env: VaultApiEnv,
  user: FirebaseUser | null,
  parts: string[],
): Promise<Response> {
  if (!user) return routerJson({ ok: false, error: "sign_in_required" }, 401);
  try {
    requireVaultAdmin(env, user);
  } catch {
    await audit(env, user, "vault_denied", "vault", "email=" + String(user.email || "")).catch(() => {});
    return routerJson({ ok: false, error: "vault_admin_only" }, 403);
  }

  const uid = appUserId(env, user);
  const action = parts[0] || "";
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  if (limiter.blocked(ip)) return routerJson({ ok: false, error: "too_many_attempts" }, 429);

  // GET /api/vault — قائمة بالميتاداتا بس
  if (req.method === "GET" && (!action || action === "list")) {
    let rows: Record<string, any>[] = [];
    try {
      rows = await queryEq(env as any, COLL, "uid", uid, { limit: 200 });
    } catch {
      rows = [];
    }
    await audit(env, user, "vault_list", "vault", "count=" + rows.length);
    return routerJson({ ok: true, secrets: rows.map((r) => ({ name: r.name, provider: r.provider, ...publicView(r) })) });
  }

  // POST /api/vault/save — تشفير وتخزين
  if (req.method === "POST" && action === "save") {
    let body: any = null;
    try { body = await req.json(); } catch { return routerJson({ ok: false, error: "bad_json" }, 400); }
    const name = slug(body && body.name);
    if (!name) return routerJson({ ok: false, error: "name_required" }, 400);
    /* التلميح بيتولد على السيرفر من السر نفسه — أي hint جاي من العميل بيتجاهل */
    const sealed = await sealSecret(env, String((body && body.secret) || ""));
    await putDoc(env as any, COLL, uid + "_" + name, {
      uid,
      name,
      provider: String((body && body.provider) || "").slice(0, 80),
      ...sealed,
    });
    limiter.record(ip);
    await audit(env, user, "vault_save", name, "hint=" + sealed.key_hint);
    return routerJson({ ok: true, secret: { name, ...publicView(sealed) } });
  }

  // POST /api/vault/rotate — إعادة تشفير بمفتاح جديد
  if (req.method === "POST" && action === "rotate") {
    if (!env.VAULT_KEY_OLD) return routerJson({ ok: false, error: "vault_key_old_missing" }, 503);
    const rows = await queryEq(env as any, COLL, "uid", uid, { limit: 200 });
    const currentKid = await keyId(env as any);
    let done = 0;
    const failed: string[] = [];
    const skipped: string[] = [];
    for (const row of rows) {
      const id = String(row.id || uid + "_" + row.name);
      /* السجل اللي متشفر بالمفتاح الحالي خلاص — مش بيتلمس */
      if (String(row.kid || "") === currentKid) { skipped.push(id); continue; }
      /* فشل سجل واحد مايقفلش التدوير للباقي */
      try {
        const fresh = await reencrypt(env, row as unknown as SealedSecret);
        await putDoc(env as any, COLL, id, { ...row, ...fresh, kid: currentKid });
        done++;
      } catch (e) {
        failed.push(id + ":" + (e instanceof VaultError ? e.code : "unknown"));
      }
    }
    await audit(env, user, "vault_rotate", "vault",
      "reencrypted=" + done + " skipped=" + skipped.length + " failed=" + failed.length);
    return routerJson({ ok: failed.length === 0, reencrypted: done, skipped: skipped.length, failed: failed.length, errors: failed.slice(0, 10), kid: currentKid });
  }

  // POST /api/vault/probe — فحص مزوّد بقائمة هوستات مسموحة
  if (req.method === "POST" && action === "probe") {
    let body: any = null;
    try { body = await req.json(); } catch { return routerJson({ ok: false, error: "bad_json" }, 400); }
    /* العميل بيبعت الهوست المطلوب بس، والقايمة من الكود/البيئة */
    const allow: string[] = probeAllowlist(env);
    let url: URL;
    try {
      url = assertOutboundAllowed(String((body && body.url) || ""), allow);
    } catch (e) {
      return err(e);
    }
    let status = 0;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(url.toString(), { method: "GET", signal: ctrl.signal, redirect: "manual", headers: { Accept: "application/json" } });
      clearTimeout(timer);
      status = res.status;
    } catch {
      status = 0;
    }
    // redirect: manual — أي 3xx بيتعامل معاه كفشل، مش بنتبع تحويلات بره القايمة
    const verdict = classifyProbe(status);
    limiter.record(ip);
    await audit(env, user, "vault_probe", url.hostname, "status=" + status + " ok=" + verdict.ok + " reason=" + verdict.reason);
    return routerJson({ ok: verdict.ok, status, reason: verdict.reason, host: url.hostname });
  }


  // POST /api/vault/provider-save {provider,secret,label} — تخزين مفتاح مزوّد مع بصمة ومنع تدوير وهمي
  if (req.method === "POST" && action === "provider-save") {
    let body: any = null;
    try { body = await req.json(); } catch { return routerJson({ ok: false, error: "bad_json" }, 400); }
    let spec;
    try { spec = providerSpec(String((body && body.provider) || "")); } catch (e) { return err(e); }
    const secret = String((body && body.secret) || "");
    if (!secret) return routerJson({ ok: false, error: "secret_required" }, 400);
    const docId = uid + "_provider_" + spec.name;
    const prevRows = await queryEq(env as any, COLL, "uid", uid, { limit: 200 }).catch(() => [] as Record<string, any>[]);
    const prev = prevRows.find((r) => String(r.id) === docId) || null;
    const fp = await fingerprint(secret);
    const check = rotationRefused(
      prev ? { provider: String(prev.provider || ""), hint: String(prev.hint || ""), fingerprint: String(prev.fingerprint || "") } : null,
      { provider: spec.name, secret, fingerprint: fp },
    );
    if (check.refused) {
      await audit(env, user, "vault_provider_save_denied", spec.name, check.code);
      return routerJson({ ok: false, error: check.code }, 409);
    }
    const sealed = await sealSecret(env, secret, { key_hint: hintOf(secret) });
    await putDoc(env as any, COLL, docId, {
      uid, id: docId, name: spec.name, provider: spec.name,
      label: spec.label, hint: hintOf(secret), fingerprint: fp,
      kid: "kid-" + Date.now().toString(36),
      rotated_at: nowISO(), rotation_days: spec.defaultRotationDays,
      last_status: null, last_state: "", last_checked_at: null,
      ...sealed,
    });
    limiter.record(ip);
    await audit(env, user, "vault_provider_save", spec.name, "hint=" + hintOf(secret) + " kid=new");
    return routerJson({ ok: true, provider: safeView({ provider: spec.name, label: spec.label, hint: hintOf(secret), rotation_days: spec.defaultRotationDays, rotated_at: nowISO() }) });
  }

  // POST /api/vault/provider-test {provider} — فحص حقيقي على هوست المزوّد بس
  if (req.method === "POST" && action === "provider-test") {
    let body: any = null;
    try { body = await req.json(); } catch { return routerJson({ ok: false, error: "bad_json" }, 400); }
    let spec;
    try { spec = providerSpec(String((body && body.provider) || "")); } catch (e) { return err(e); }
    const docId = uid + "_provider_" + spec.name;
    const rows = await queryEq(env as any, COLL, "uid", uid, { limit: 200 }).catch(() => [] as Record<string, any>[]);
    const rec = rows.find((r) => String(r.id) === docId);
    if (!rec) return routerJson({ ok: false, error: "provider_key_missing" }, 404);
    let secret = "";
    try {
      secret = await openSecret(env, rec as unknown as SealedSecret);
    } catch (e) { return err(e); }
    let req2: { url: string; host: string; headers: Record<string, string> };
    try { req2 = probeRequest(spec.name, secret); } catch (e) { return err(e); }
    try { assertOutboundAllowed(req2.url, [req2.host]); } catch (e) { return err(e); }
    let status = 0;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(req2.url, { method: "GET", headers: req2.headers, redirect: "manual", signal: ctrl.signal });
      clearTimeout(timer);
      status = res.status;
    } catch {
      status = 0;
    }
    const verdict = classifyProvider(status);
    await putDoc(env as any, COLL, docId, {
      ...rec, last_status: status, last_state: verdict.state, last_checked_at: nowISO(),
    });
    limiter.record(ip);
    await audit(env, user, "vault_provider_test", spec.name, "status=" + status + " state=" + verdict.state);
    const rot = rotationDue(rec as any);
    return routerJson({ ok: verdict.ok, provider: spec.name, status, state: verdict.state, reason: verdict.reason,
      hint: String(rec.hint || ""), rotation_due: rot.due, days_left: rot.days_left });
  }

  return routerJson({ ok: false, error: "not_found" }, 404);
}
