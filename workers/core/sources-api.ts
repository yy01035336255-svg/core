// مسارات مزامنة المصادر — أدمن بس، وكل عملية بتتسجل في audit_logs.
// المصدر بيتقرا كبيانات غير موثوقة: parseSource بيسحب حقول معروفة بس.
import { json as routerJson } from "../_shared/http.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { queryEq, putDoc, nowISO } from "../_shared/db.ts";
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { appUserId } from "../_shared/owner.ts";
import { requireVaultAdmin, assertOutboundAllowed, AttemptLimiter, VaultError } from "../_shared/vault.ts";
import type { VaultEnv } from "../_shared/vault.ts";
import {
  parseSource, dedupe, diffItems, canSync, sourceRequest, DiscoveryError,
} from "../_shared/discovery.ts";
import type { RawItem, SourceKind } from "../_shared/discovery.ts";

const SOURCES = "sources";
const ITEMS = "source_items";
const EVENTS = "source_events";
const AUDIT = "audit_logs";
const KINDS: SourceKind[] = ["github", "npm", "pypi", "huggingface", "apisguru"];
const MIN_INTERVAL_MS = 60 * 60 * 1000;
const limiter = new AttemptLimiter(30, 10 * 60 * 1000);

export type SourcesApiEnv = FirebaseEnv & VaultEnv & { OWNER_EMAIL?: string };

function fail(code: string, status = 400): Response {
  return routerJson({ ok: false, error: code }, status);
}

async function audit(env: SourcesApiEnv, user: FirebaseUser, action: string, target: string, detail: string): Promise<void> {
  const id = "a_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  await putDoc(env as any, AUDIT, id, {
    uid: user.uid, email: user.email || "", action, target, detail, at: nowISO(),
  });
}

function slug(v: unknown): string {
  return String(v || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
}

export async function sourcesRoute(
  req: Request,
  env: SourcesApiEnv,
  user: FirebaseUser | null,
  parts: string[],
): Promise<Response> {
  if (!user) return fail("sign_in_required", 401);
  try {
    requireVaultAdmin(env, user);
  } catch {
    await audit(env, user, "sources_denied", "sources", "email=" + String(user.email || "")).catch(() => {});
    return fail("vault_admin_only", 403);
  }
  const uid = appUserId(env, user);
  const action = parts[0] || "";
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  if (limiter.blocked(ip)) return fail("too_many_attempts", 429);

  // GET /api/sources — المصادر المسجلة
  if (req.method === "GET" && (!action || action === "list")) {
    let rows: Record<string, any>[] = [];
    try { rows = await queryEq(env as any, SOURCES, "uid", uid, { limit: 100 }); } catch { rows = []; }
    await audit(env, user, "sources_list", "sources", "count=" + rows.length);
    return routerJson({ ok: true, sources: rows.map((r) => ({
      id: r.id, kind: r.kind, query: r.query, label: r.label || "",
      last_sync: r.last_sync || null, item_count: Number(r.item_count || 0),
    })) });
  }

  // POST /api/sources/add {kind,query,label}
  if (req.method === "POST" && action === "add") {
    let body: any = null;
    try { body = await req.json(); } catch { return fail("bad_json"); }
    const kind = String((body && body.kind) || "") as SourceKind;
    if (KINDS.indexOf(kind) === -1) return fail("source_kind_unknown");
    const query = String((body && body.query) || "").trim().slice(0, 120);
    if (!query) return fail("query_required");
    const id = uid + "_" + slug(kind + "-" + query);
    await putDoc(env as any, SOURCES, id, {
      uid, id, kind, query,
      label: String((body && body.label) || "").slice(0, 80),
      last_sync: null, item_count: 0, created_at: nowISO(),
    });
    limiter.record(ip);
    await audit(env, user, "sources_add", id, "kind=" + kind + " query=" + query);
    return routerJson({ ok: true, source: { id, kind, query, last_sync: null, item_count: 0 } });
  }

  // POST /api/sources/sync {id}
  if (req.method === "POST" && action === "sync") {
    let body: any = null;
    try { body = await req.json(); } catch { return fail("bad_json"); }
    const id = String((body && body.id) || "");
    if (!id) return fail("id_required");
    const rows = await queryEq(env as any, SOURCES, "uid", uid, { limit: 100 });
    const src = rows.find((r) => String(r.id) === id);
    if (!src) return fail("source_not_found", 404);
    if (!canSync(src.last_sync || undefined, MIN_INTERVAL_MS)) {
      return routerJson({ ok: false, error: "sync_too_soon", last_sync: src.last_sync, min_interval_ms: MIN_INTERVAL_MS }, 429);
    }
    const kind = String(src.kind) as SourceKind;
    let target: { url: string; host: string };
    try { target = sourceRequest(kind, String(src.query || ""), 30); } catch (e) {
      return fail(e instanceof DiscoveryError ? e.code : "source_request_failed");
    }
    // نفس قايمة الهوستات المسموحة بتاعة الخزنة: هوست واحد بالظبط لكل مصدر
    try { assertOutboundAllowed(target.url, [target.host]); } catch (e) {
      return fail(e instanceof VaultError ? e.code : "host_not_allowed", 403);
    }
    let payload: unknown = null;
    let status = 0;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(target.url, {
        method: "GET", signal: ctrl.signal, redirect: "manual",
        headers: { Accept: "application/json", "User-Agent": "orbitx-discovery/1" },
      });
      clearTimeout(timer);
      status = res.status;
      if (status === 200) payload = await res.json();
    } catch {
      status = 0;
    }
    if (status !== 200) {
      limiter.record(ip);
      await audit(env, user, "sources_sync_failed", id, "status=" + status);
      return routerJson({ ok: false, error: "upstream_failed", status }, 502);
    }
    let incoming: RawItem[] = [];
    try { incoming = dedupe(parseSource(kind, payload)); } catch (e) {
      return fail(e instanceof DiscoveryError ? e.code : "parse_failed", 502);
    }
    const existingRows = await queryEq(env as any, ITEMS, "source_id", id, { limit: 500 }).catch(() => [] as Record<string, any>[]);
    const existing: RawItem[] = existingRows.map((r) => ({
      external_id: String(r.external_id || ""), name: String(r.name || ""), url: String(r.url || ""),
      version: String(r.version || ""), description: String(r.description || ""),
      license: String(r.license || ""), pricing_model: String(r.pricing_model || "unknown"),
    }));
    const events = diffItems(existing, incoming);
    const stamp = nowISO();
    for (const it of incoming) {
      const key = id + "_" + slug(it.external_id.replace(/[/\\]/g, "-"));
      await putDoc(env as any, ITEMS, key, { uid, source_id: id, ...it, seen_at: stamp });
    }
    for (const ev of events) {
      const key = "ev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      await putDoc(env as any, EVENTS, key, { uid, source_id: id, ...ev, at: stamp });
    }
    await putDoc(env as any, SOURCES, id, {
      ...src, last_sync: stamp, item_count: incoming.length,
    });
    limiter.record(ip);
    await audit(env, user, "sources_sync", id,
      "kind=" + kind + " fetched=" + incoming.length + " events=" + events.length);
    return routerJson({ ok: true, id, kind, fetched: incoming.length, new: events.filter((e) => e.kind === "new").length,
      updated: events.filter((e) => e.kind === "update").length, last_sync: stamp });
  }

  // GET /api/sources/items?id=...
  if (req.method === "GET" && action === "items") {
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!id) return fail("id_required");
    const rows = await queryEq(env as any, ITEMS, "source_id", id, { limit: 200 }).catch(() => [] as Record<string, any>[]);
    await audit(env, user, "sources_items", id, "count=" + rows.length);
    return routerJson({ ok: true, items: rows.map((r) => ({
      external_id: r.external_id, name: r.name, url: r.url, version: r.version,
      description: r.description, license: r.license, pricing_model: r.pricing_model,
    })) });
  }

  // GET /api/sources/events — آخر الأحداث
  if (req.method === "GET" && action === "events") {
    const rows = await queryEq(env as any, EVENTS, "uid", uid, { limit: 100 }).catch(() => [] as Record<string, any>[]);
    const sorted = rows.slice().sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, 50);
    await audit(env, user, "sources_events", "events", "count=" + sorted.length);
    return routerJson({ ok: true, events: sorted.map((r) => ({
      kind: r.kind, external_id: r.external_id, name: r.name, field: r.field,
      from: r.from, to: r.to, at: r.at, source_id: r.source_id,
    })) });
  }

  return fail("not_found", 404);
}
