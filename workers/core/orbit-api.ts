// مسارات التقييم والمالية على ستاك core — نفس المصادقة (فايربيز) ونفس التخزين (Firestore).
import { json as routerJson } from "../_shared/http.ts";
import type { FirebaseUser } from "../_shared/auth.ts";
import { queryEq, putDoc, nowISO } from "../_shared/db.ts";
import { periodOf as cairoPeriod } from "../_shared/finance.ts";

/* (٨) أي مفتاح نطاق بيتنضف قبل ما يدخل مسار Firestore — نفس قاعدة الخزنة */
function slugScope(v: unknown): string {
  return String(v || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/* (٧) كل كتابة في audit_logs */
async function auditWrite(env: any, user: FirebaseUser, action: string, target: string, detail: string): Promise<void> {
  const id = "a_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  await putDoc(env, "audit_logs", id, { uid: user.uid, email: user.email || "", action, target, detail, at: nowISO() }).catch(() => {});
}
import type { FirebaseEnv } from "../_shared/firebase.ts";
import { appUserId } from "../_shared/owner.ts";
import { evaluate, weightsFor, compare, rank } from "../_shared/evaluation.ts";
import type { EvaluationResult } from "../_shared/evaluation.ts";
import { validateExpense, evaluateBudgets, report, savings, budgetStatus } from "../_shared/finance.ts";
import type { Expense, Budget, Alert } from "../_shared/finance.ts";

export type OrbitEnv = FirebaseEnv & { OWNER_EMAIL?: string };

const EXP = "finance_expenses";
const BUD = "finance_budgets";
const ALERT = "finance_alerts";

function bad(code: string, status = 400): Response {
  return routerJson({ ok: false, error: code }, status);
}

async function readJson(req: Request): Promise<any> {
  try { return await req.json(); } catch { return null; }
}

export async function orbitRoute(
  req: Request,
  env: OrbitEnv,
  user: FirebaseUser | null,
  area: string,
  parts: string[],
): Promise<Response> {
  if (!user) return routerJson({ ok: false, error: "sign_in_required" }, 401);
  const uid = appUserId(env, user);
  const action = parts[0] || "";

  /* ---------- التقييم ---------- */
  if (area === "evaluation") {
    if (req.method === "GET" && (!action || action === "weights")) {
      return routerJson({ ok: true, weights: weightsFor({}) });
    }
    if (req.method === "POST" && action === "run") {
      const body = await readJson(req);
      if (!body || typeof body !== "object") return bad("body_required");
      const result = evaluate({ scores: body.scores || {}, evidence: body.evidence || [], now: nowISO() }, body.profile || {});
      /* الدرجات جاية من الطلب نفسه — المحرك بيرفض دليل غائب، وده بيتسجل في الرد */
      return routerJson({ ok: true, result, scores_source: "request", evidence_source: "request" });
    }
    if (req.method === "POST" && action === "compare") {
      const body = await readJson(req);
      const items: EvaluationResult[] = Array.isArray(body && body.items) ? body.items : [];
      const ids: string[] = Array.isArray(body && body.ids) ? body.ids : items.map((_, i) => String(i));
      if (items.length < 2) return bad("need_two_items");
      return routerJson({ ok: true, comparison: compare(items, ids) });
    }
    if (req.method === "POST" && action === "rank") {
      const body = await readJson(req);
      const rows = Array.isArray(body && body.rows) ? body.rows : [];
      return routerJson({ ok: true, ranked: rank(rows) });
    }
    return bad("not_found", 404);
  }

  /* ---------- المالية ---------- */
  if (area === "finance") {
    let expenses: Expense[] = [];
    let budgets: Budget[] = [];
    try {
      expenses = (await queryEq(env as any, EXP, "uid", uid, { limit: 500 })) as unknown as Expense[];
      budgets = (await queryEq(env as any, BUD, "uid", uid, { limit: 50 })) as unknown as Budget[];
    } catch {
      expenses = [];
      budgets = [];
    }

    if (req.method === "GET" && (!action || action === "summary")) {
      const period = cairoPeriod(nowISO());
      const statuses = budgets.map((b) => ({ scope_key: b.scope_key, ...budgetStatus(b, expenses, period) }));
      return routerJson({ ok: true, period, total_usd: report(expenses, period).total_usd, budgets: statuses });
    }

    if (req.method === "GET" && action === "report") {
      const period = (new URL(req.url).searchParams.get("period") || cairoPeriod(nowISO())).slice(0, 7);
      return routerJson({ ok: true, report: report(expenses, period) });
    }

    if (req.method === "POST" && action === "expense") {
      const body = await readJson(req);
      let row: Expense;
      try {
        row = validateExpense({ ...(body || {}), at: (body && body.at) || nowISO() });
      } catch (e: any) {
        return bad(String((e && e.code) || "expense_invalid"));
      }
      const id = "e_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
      await auditWrite(env, user, "finance_expense_attempt", id, "title=" + row.title + " amount=" + row.amount_usd + " " + (row.currency || "USD"));
      await putDoc(env as any, EXP, id, { ...row, uid, source_type: "manual" });
      await auditWrite(env, user, "finance_expense", id,
        "usd=" + row.amount_usd + " cur=" + (row.currency || "USD") + " usd_per_unit=" + (row.usd_per_unit ?? "-"));
      const existing: Alert[] = [];
      const fresh = evaluateBudgets(budgets, expenses.concat([row]), existing, nowISO());
      for (const a of fresh) {
        const aid = "a_" + a.scope_key + "_" + a.period + "_" + a.level;
        await putDoc(env as any, ALERT, aid, { ...a, uid, at: nowISO(), is_resolved: false });
      }
      return routerJson({ ok: true, expense: { id, ...row }, alerts: fresh.length }, 201);
    }

    if (req.method === "PUT" || (req.method === "POST" && action === "budget")) {
      const body = await readJson(req);
      const scope = slugScope(body && body.scope_key);
      const limit = Number(body && body.monthly_limit_usd);
      if (!scope) return bad("scope_required");
      if (!Number.isFinite(limit) || limit <= 0) return bad("limit_invalid");
      const row = {
        uid,
        scope_key: scope,
        monthly_limit_usd: Math.round(limit * 100) / 100,
        alert_threshold_pct: Math.max(0, Math.min(100, Number((body && body.alert_threshold_pct) ?? 80))),
        is_active: body && body.is_active !== false,
        updated_at: nowISO(),
      };
      await auditWrite(env, user, "finance_budget_attempt", scope, "limit_usd=" + row.monthly_limit_usd);
      await putDoc(env as any, BUD, uid + "_" + scope, row);
      await auditWrite(env, user, "finance_budget", scope, "limit_usd=" + row.monthly_limit_usd);
      return routerJson({ ok: true, budget: row });
    }

    if (req.method === "POST" && action === "savings") {
      const body = await readJson(req);
      try {
        return routerJson({ ok: true, savings: savings(Number(body && body.current_usd), Number(body && body.alternative_usd), Number((body && body.units_per_month) || 1)) });
      } catch (e: any) {
        return bad(String((e && e.code) || "savings_invalid"));
      }
    }

    return bad("not_found", 404);
  }

  return bad("not_found", 404);
}
