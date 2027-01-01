// مسارات خزنة الأسرار — أدمن بس، وكل عملية بتتسجل في audit_logs.
// مفيش مسار بيرجّع السر: أي رد بيعدي على publicView.
import { json as routerJson } from "../_shared/http.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { queryEq, putDoc, nowISO } from "../_shared/db.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { appUserId } from "../_shared/owner.ts";
import {
  sealSecret, reencrypt, publicView, requireVaultAdmin, assertOutboundAllowed,
  classifyProbe, AttemptLimiter, VaultError,
} from "../_shared/vault.ts";
import type { SealedSecret, VaultEnv } from "../_shared/vault.ts";

const COLL = "vault_secrets";
const AUDIT = "audit_logs";
const limiter = new AttemptLimiter(20, 10 * 60 * 1000);

export type VaultApiEnv = FirebaseEnv & VaultEnv & { OWNER_EMAIL?: string };

function err(e: unknown): Response {
  const code = e instanceof VaultError ? e.code : "vault_error";
  const status = code === "vault_admin_only" ? 403
    : code === "vault_key_missing" || code === "vault_key_old_missing" ? 503
    : code === "vault_decrypt_failed" ? 409
    : 400;
  return routerJson({ ok: false, error: code }, status);
}

async function audit(env: VaultApiEnv, user: FirebaseUser, action: string, target: string, detail: string): Promise<void> {
  const id = "a_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  await putDoc(env as any, AUDIT, id, {
    uid: user.uid,
    email: user.email || "",
    action,
    target,
    detail,
    at: nowISO(),
  });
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
    const sealed = await sealSecret(env, String((body && body.secret) || ""), { key_hint: String((body && body.hint) || "") });
    await putDoc(env as any, COLL, uid + "_" + name, {
      uid,
      name,
      provider: String((body && body.provider) || "").slice(0, 80),
      ...sealed,
    });
    limiter.record(ip);
    await audit(env, user, "vault_save", name, "hint=" + sealed.key_hint + " last4=" + sealed.last4);
    return routerJson({ ok: true, secret: { name, ...publicView(sealed) } });
  }

  // POST /api/vault/rotate — إعادة تشفير بمفتاح جديد
  if (req.method === "POST" && action === "rotate") {
    if (!env.VAULT_KEY_OLD) return routerJson({ ok: false, error: "vault_key_old_missing" }, 503);
    const rows = await queryEq(env as any, COLL, "uid", uid, { limit: 200 });
    let done = 0;
    for (const row of rows) {
      const fresh = await reencrypt(env, row as unknown as SealedSecret);
      await putDoc(env as any, COLL, String(row.id || uid + "_" + row.name), { ...row, ...fresh });
      done++;
    }
    await audit(env, user, "vault_rotate", "vault", "reencrypted=" + done);
    return routerJson({ ok: true, reencrypted: done });
  }

  // POST /api/vault/probe — فحص مزوّد بقائمة هوستات مسموحة
  if (req.method === "POST" && action === "probe") {
    let body: any = null;
    try { body = await req.json(); } catch { return routerJson({ ok: false, error: "bad_json" }, 400); }
    const allow: string[] = Array.isArray(body && body.allow) ? body.allow.map(String) : [];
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

  return routerJson({ ok: false, error: "not_found" }, 404);
}
