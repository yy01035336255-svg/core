/* ============================================================
   /api/suite — واجهة البرامج العشرة على واجهة المنصة
   ------------------------------------------------------------
   • GET  /api/suite                 كتالوج البرامج ومساراتها (بمفتاح)
   • POST /api/suite/<slug>/<action> نداء حسابي حقيقي
   الدخول بمفتاح المنصة: Authorization: Bearer pk_… أو dt_…
   (نفس نظام التوكنات الموجود — مفيش نظام مفاتيح تاني).
   مفيش تخزين هنا: الحسابات صافية، والبيانات بتفضل في جهاز العميل.
   ============================================================ */

import { json, preflight, readJson } from "../_shared/http.ts";
import { hit } from "../_shared/ratelimit.ts";
import { resolveCallerDetailed } from "./tokens.ts";
import { COMPUTE } from "./suite-compute.ts";

export const SUITE_VERSION = "1.0.0";

/* مسار كل برنامج على واجهة المنصة */
export const SUITE_ENDPOINTS = [
  { slug: "businessos", path: "/api/suite/businessos/invoice", name: "فاتورة بيع", what: "بنود الفاتورة ← الإجمالي والضريبة والربح" },
  { slug: "buildflow", path: "/api/suite/buildflow/margin", name: "هامش مشروع", what: "قيمة العقد والتكاليف ← الربح والهامش" },
  { slug: "clientsphere", path: "/api/suite/clientsphere/aging", name: "أعمار الديون", what: "الفواتير وتواريخها ← توزيع 30/60/90 وأقدم دين" },
  { slug: "stockpilot", path: "/api/suite/stockpilot/valuation", name: "تقييم مخزون", what: "الأصناف ← قيمة المخزون واقتراح إعادة الطلب" },
  { slug: "propertyflow", path: "/api/suite/propertyflow/arrears", name: "متأخرات إيجار", what: "الإيجار والمدفوع شهريًا ← المتأخرات" },
  { slug: "fintrack", path: "/api/suite/fintrack/forecast", name: "توقع تدفق", what: "الرصيد والداخل والخارج ← 8 أسابيع" },
  { slug: "peopledesk", path: "/api/suite/peopledesk/payroll", name: "راتب من الحضور", what: "الراتب وأيام الحضور ← الصافي" },
  { slug: "commercepilot", path: "/api/suite/commercepilot/profit", name: "ربحية طلبات", what: "الطلبات وتكاليفها ← الربح والهامش" },
  { slug: "secureops", path: "/api/suite/secureops/risk", name: "درجة خطر", what: "الأصول والثغرات ← درجة وتصنيف" },
  { slug: "docuvault", path: "/api/suite/docuvault/expiring", name: "اللي بينتهي", what: "المستندات وتواريخها ← اللي داخل على الانتهاء" },
];

const LIMIT = { windowSec: 3600, max: 300 };

export async function suiteRoute(req: Request, env: any, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

  /* الدخول بمفتاح المنصة — قبل أي شغل */
  const caller = await resolveCallerDetailed(req, env, null);
  if (!caller.caller) {
    return json({
      ok: false,
      error: "unauthorized",
      message: "المسار ده بيحتاج مفتاح المنصة: Authorization: Bearer pk_… أو dt_… — المفتاح بيتعمل من صفحة التوكنات.",
    }, 401);
  }

  const parts = url.pathname.replace(/^\/+/, "").split("/");
  /* api / suite / <slug> / <action> */
  const slug = String(parts[2] || "");
  const action = String(parts[3] || "");

  if (req.method === "GET" && !slug) {
    return json({ ok: true, version: SUITE_VERSION, endpoints: SUITE_ENDPOINTS }, 200);
  }

  const key = slug + "/" + action;
  const fn = COMPUTE[key];
  if (!fn) {
    return json({
      ok: false,
      error: "not_found",
      message: "مفيش مسار بالاسم ده. المسارات الشغالة في /api/suite.",
      endpoints: SUITE_ENDPOINTS.map((e) => e.path),
    }, 404);
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed", message: "المسار ده POST." }, 405);
  }

  const gate = await hit(env, { scope: "suite", id: caller.caller.uid || "anon", windowSec: LIMIT.windowSec, max: LIMIT.max });
  if (!gate.allowed) {
    return json({
      ok: false,
      error: "rate_limited",
      message: "المفتاح ده عدّى حده: " + LIMIT.max + " نداء في الساعة. جرّب بعد " + Math.ceil(Number(gate.retryAfter || 60) / 60) + " دقيقة.",
      retry_after: gate.retryAfter,
    }, 429);
  }

  const body = await readJson(req);
  const started = Date.now();
  const result = fn(body || {});
  const status = result && (result as any).ok ? 200 : 400;
  return json({ ...result, ms: Date.now() - started }, status);
}
