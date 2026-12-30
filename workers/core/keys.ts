// صفحة «المفاتيح» — كل خدمة في سطر: يلزق المفتاح، نحفظه مشفّر، ونختبره بنداء حقيقي.
//
// قواعد ثابتة:
// ١) المفتاح بيتخزن مشفّر على السيرفر (AES-GCM بمفتاح الـWorker) ومش بيرجع لأي صفحة.
// ٢) الاختبار بنداء حقيقي على الخدمة — مش تخمين. بيرجّع «شغال» أو الخطأ بالعربي.
// ٣) مفيش مفتاح في الكود ولا في الصفحة ولا في الرد.

import { json, readJson } from "../_shared/http.ts";
import { nowISO } from "../_shared/db.ts";

export type KeyField = { key: string; label: string; hint?: string; required?: boolean };

export type KeyService = {
  id: string;
  name: string;
  what: string;
  tools: number;
  fields: KeyField[];
  test: (values: Record<string, string>) => Promise<{ ok: boolean; account?: string; error?: string }>;
};

const T = 12000;

async function call(url: string, init: RequestInit = {}, ms = T): Promise<{ ok: boolean; status: number; body: any }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, Object.assign({}, init, { signal: ctrl.signal }));
    let body: any = null;
    try { body = await res.json(); } catch { body = null; }
    return { ok: res.ok, status: res.status, body };
  } catch (error: any) {
    return { ok: false, status: 0, body: { error: String((error && error.message) || "network") } };
  } finally {
    clearTimeout(timer);
  }
}

function arabicError(status: number, body: any, fallback: string): string {
  const msg = String((body && (body.error_description || (body.error && (body.error.message || body.error)) || body.message)) || "");
  if (status === 401 || status === 403) return "المفتاح مرفوض (401/403)" + (msg ? ": " + msg.slice(0, 120) : "");
  if (status === 404) return "الخدمة مش لاقية العنوان (404)" + (msg ? ": " + msg.slice(0, 100) : "");
  if (status === 429) return "الخدمة رافضة بسبب كثرة الطلبات (429)";
  if (status === 0) return "مفيش اتصال بالخدمة — جرّب تاني";
  return fallback + (status ? " (" + status + ")" : "") + (msg ? ": " + msg.slice(0, 120) : "");
}

export const KEY_SERVICES: KeyService[] = [
  {
    id: "gemini", name: "Google Gemini", what: "أدوات الذكاء الاصطناعي (١٠١ أداة)", tools: 101,
    fields: [{ key: "token", label: "مفتاح API", hint: "AIza...", required: true }],
    test: async (v) => {
      const r = await call("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(v.token || ""));
      if (r.ok) {
        const count = Array.isArray(r.body && r.body.models) ? r.body.models.length : 0;
        return { ok: true, account: count + " موديل متاح" };
      }
      return { ok: false, error: arabicError(r.status, r.body, "المفتاح مش شغال") };
    },
  },
  {
    id: "anthropic", name: "Anthropic Claude", what: "أدوات Claude (٤ أدوات)", tools: 4,
    fields: [{ key: "token", label: "مفتاح API", hint: "sk-ant-...", required: true }],
    test: async (v) => {
      const r = await call("https://api.anthropic.com/v1/models", {
        headers: { "x-api-key": v.token || "", "anthropic-version": "2023-06-01" },
      });
      if (r.ok) {
        const list = (r.body && r.body.data) || [];
        return { ok: true, account: list.length + " موديل" };
      }
      return { ok: false, error: arabicError(r.status, r.body, "المفتاح مش شغال") };
    },
  },
  {
    id: "telegram", name: "تليجرام", what: "بوت تليجرام (ضمن أدوات التواصل ٤١)", tools: 6,
    fields: [{ key: "token", label: "توكن البوت", hint: "123456:ABC...", required: true }],
    test: async (v) => {
      const r = await call("https://api.telegram.org/bot" + encodeURIComponent(v.token || "") + "/getMe");
      if (r.ok && r.body && r.body.ok) return { ok: true, account: "@" + String((r.body.result || {}).username || "") };
      if (r.status === 404 || r.status === 401) return { ok: false, error: "التوكن غلط — تليجرام مش عارفه" };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "whatsapp", name: "واتساب Cloud API", what: "إرسال واستقبال واتساب (ضمن ٤١)", tools: 12,
    fields: [
      { key: "token", label: "Access Token", required: true },
      { key: "phone_id", label: "Phone Number ID", hint: "من لوحة Meta", required: true },
    ],
    test: async (v) => {
      const r = await call("https://graph.facebook.com/v19.0/" + encodeURIComponent(v.phone_id || "") + "?access_token=" + encodeURIComponent(v.token || ""));
      if (r.ok) return { ok: true, account: String((r.body && (r.body.display_phone_number || r.body.verified_name)) || v.phone_id) };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن أو Phone ID مش شغال") };
    },
  },
  {
    id: "supabase", name: "Supabase", what: "قواعد البيانات (٣٠ أداة)", tools: 30,
    fields: [
      { key: "url", label: "رابط المشروع", hint: "https://xxxx.supabase.co", required: true },
      { key: "token", label: "anon / service key", required: true },
    ],
    test: async (v) => {
      const base = String(v.url || "").replace(/\/+$/, "");
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)) return { ok: false, error: "الرابط لازم يكون https://xxx.supabase.co" };
      const r = await call(base + "/rest/v1/", { headers: { apikey: v.token || "", Authorization: "Bearer " + (v.token || "") } });
      if (r.ok || r.status === 404) return { ok: true, account: base.replace("https://", "") };
      return { ok: false, error: arabicError(r.status, r.body, "المفتاح مش شغال") };
    },
  },
  {
    id: "github", name: "GitHub", what: "أدوات البرمجة (٣٢ أداة)", tools: 32,
    fields: [{ key: "token", label: "Personal Access Token", hint: "ghp_...", required: true }],
    test: async (v) => {
      const r = await call("https://api.github.com/user", {
        headers: { Authorization: "Bearer " + (v.token || ""), "User-Agent": "core-permissions", Accept: "application/vnd.github+json" },
      });
      if (r.ok) return { ok: true, account: String((r.body && r.body.login) || "") };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "x", name: "X (تويتر)", what: "سوشيال ميديا (٢٥ أداة)", tools: 10,
    fields: [{ key: "token", label: "Bearer Token", required: true }],
    test: async (v) => {
      const r = await call("https://api.twitter.com/2/users/me", { headers: { Authorization: "Bearer " + (v.token || "") } });
      if (r.ok) return { ok: true, account: String((((r.body || {}).data || {}).username) || "") };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "facebook", name: "فيسبوك (صفحة)", what: "نشر على صفحة فيسبوك — عُقد الأتمتة", tools: 4,
    fields: [
      { key: "token", label: "Page Access Token", hint: "توكن الصفحة، مش توكن المستخدم", required: true },
      { key: "page_id", label: "Page ID", hint: "اختياري — بيتحقق منه لو موجود", required: false },
    ],
    test: async (v) => {
      const r = await call("https://graph.facebook.com/v21.0/me?fields=id,name&access_token=" + encodeURIComponent(v.token || ""));
      if (r.ok && r.body && r.body.id) {
        const wanted = String(v.page_id || "").trim();
        if (wanted && wanted !== String(r.body.id)) return { ok: false, error: "التوكن شغال بس لصفحة تانية (" + String(r.body.name || r.body.id) + ") — راجع Page ID" };
        return { ok: true, account: String(r.body.name || r.body.id) };
      }
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "instagram", name: "إنستجرام (حساب أعمال)", what: "نشر على إنستجرام — عُقد الأتمتة", tools: 5,
    fields: [
      { key: "token", label: "Access Token", hint: "توكن حساب الأعمال (نفس توكن صفحة فيسبوك المربوطة)", required: true },
      { key: "ig_id", label: "Instagram User ID", hint: "معرّف حساب الأعمال، من Graph API Explorer", required: true },
    ],
    test: async (v) => {
      const id = String(v.ig_id || "").trim();
      if (!/^\d{5,}$/.test(id)) return { ok: false, error: "Instagram User ID لازم يكون أرقام" };
      const r = await call("https://graph.facebook.com/v21.0/" + encodeURIComponent(id) + "?fields=username,account_type&access_token=" + encodeURIComponent(v.token || ""));
      if (r.ok && r.body && r.body.id) return { ok: true, account: "@" + String(r.body.username || id) };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن أو الـID مش شغال") };
    },
  },
  {
    id: "tiktok", name: "تيك توك", what: "نشر فيديو — عُقد الأتمتة", tools: 3,
    fields: [
      { key: "token", label: "Access Token", hint: "توكن مستخدم بصلاحية video.publish", required: true },
      { key: "open_id", label: "Open ID", hint: "اختياري — بيتحقق منه لو موجود", required: false },
    ],
    test: async (v) => {
      const r = await call("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username", {
        headers: { Authorization: "Bearer " + (v.token || "") },
      });
      const errCode = String((r.body && r.body.error && r.body.error.code) || "ok");
      if (r.ok && errCode === "ok" && r.body && r.body.data && r.body.data.user) {
        const user = r.body.data.user;
        const wanted = String(v.open_id || "").trim();
        if (wanted && wanted !== String(user.open_id || "")) return { ok: false, error: "التوكن شغال بس لحساب تاني — راجع Open ID" };
        return { ok: true, account: String(user.display_name || user.username || user.open_id) };
      }
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "youtube", name: "يوتيوب", what: "رفع فيديو — عُقد الأتمتة", tools: 3,
    fields: [
      { key: "token", label: "Access Token", hint: "ya29... — بيخلص بعد ساعة، سيب الباقي فاضي لو مش عندك refresh", required: false },
      { key: "refresh_token", label: "Refresh Token", hint: "الأفضل: بيه نجدّد التوكن لوحده قبل كل تشغيل", required: false },
      { key: "client_id", label: "Client ID", hint: "من Google Cloud → OAuth client", required: false },
      { key: "client_secret", label: "Client Secret", required: false },
    ],
    test: async (v) => {
      let token = String(v.token || "").trim();
      if (v.refresh_token && v.client_id && v.client_secret) {
        const body = new URLSearchParams({
          client_id: v.client_id, client_secret: v.client_secret,
          refresh_token: v.refresh_token, grant_type: "refresh_token",
        });
        const fresh = await call("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString(),
        });
        if (!fresh.ok || !fresh.body || !fresh.body.access_token) {
          return { ok: false, error: arabicError(fresh.status, fresh.body, "Refresh Token مرفوض — لازم توافق جديد من حساب جوجل") };
        }
        token = String(fresh.body.access_token);
      }
      if (!token) return { ok: false, error: "محتاج Access Token أو Refresh Token مع Client ID وSecret" };
      const r = await call("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
        headers: { Authorization: "Bearer " + token },
      });
      if (r.ok && r.body && Array.isArray(r.body.items) && r.body.items.length) {
        return { ok: true, account: String((r.body.items[0].snippet || {}).title || "قناة يوتيوب") };
      }
      if (r.ok) return { ok: false, error: "التوكن شغال بس الحساب ده مش عليه قناة يوتيوب" };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "linkedin", name: "لينكدإن", what: "نشر بوست — عُقد الأتمتة", tools: 3,
    fields: [
      { key: "token", label: "Access Token", hint: "بصلاحية w_member_social", required: true },
    ],
    test: async (v) => {
      const r = await call("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: "Bearer " + (v.token || "") } });
      if (r.ok && r.body && (r.body.sub || r.body.name)) return { ok: true, account: String(r.body.name || r.body.sub) };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "bluesky", name: "بلوسكاي", what: "نشر بوست — عُقد الأتمتة", tools: 2,
    fields: [
      { key: "identifier", label: "الهاندل", hint: "name.bsky.social", required: true },
      { key: "app_password", label: "App Password", hint: "من Settings → App Passwords (مش باسورد الحساب)", required: true },
    ],
    test: async (v) => {
      const r = await call("https://bsky.social/xrpc/com.atproto.server.createSession", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: v.identifier || "", password: v.app_password || "" }),
      });
      if (r.ok && r.body && r.body.did) return { ok: true, account: "@" + String(r.body.handle || v.identifier) };
      return { ok: false, error: arabicError(r.status, r.body, "الهاندل أو App Password مش شغال") };
    },
  },
  {
    id: "cloudflare", name: "Cloudflare", what: "سيرفرات وworkers (٣٠ أداة)", tools: 30,
    fields: [{ key: "token", label: "API Token", required: true }],
    test: async (v) => {
      const r = await call("https://api.cloudflare.com/client/v4/user/tokens/verify", {
        headers: { Authorization: "Bearer " + (v.token || "") },
      });
      if (r.ok && r.body && r.body.success) return { ok: true, account: String(((r.body.result || {}).status) || "active") };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "notion", name: "Notion", what: "إنتاجية (٣١ أداة)", tools: 8,
    fields: [{ key: "token", label: "Integration Token", hint: "secret_...", required: true }],
    test: async (v) => {
      const r = await call("https://api.notion.com/v1/users/me", {
        headers: { Authorization: "Bearer " + (v.token || ""), "Notion-Version": "2022-06-28" },
      });
      if (r.ok) return { ok: true, account: String((r.body && (r.body.name || r.body.id)) || "") };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
  {
    id: "slack", name: "Slack", what: "تواصل وإنتاجية", tools: 8,
    fields: [{ key: "token", label: "Bot Token", hint: "xoxb-...", required: true }],
    test: async (v) => {
      const r = await call("https://slack.com/api/auth.test", {
        method: "POST",
        headers: { Authorization: "Bearer " + (v.token || ""), "Content-Type": "application/json" },
        body: "{}",
      });
      if (r.ok && r.body && r.body.ok) return { ok: true, account: String(r.body.team || r.body.user || "") };
      if (r.body && r.body.ok === false) return { ok: false, error: "التوكن مرفوض: " + String(r.body.error || "invalid_auth") };
      return { ok: false, error: arabicError(r.status, r.body, "التوكن مش شغال") };
    },
  },
];

export const KEY_IDS = KEY_SERVICES.map((s) => s.id);

/* الصفحة بتشوف الحالة بس — ولا حرف من المفتاح */
export function publicKeys(state: any): any[] {
  const saved = (state && state.keys) || {};
  return KEY_SERVICES.map((s) => {
    const row = saved[s.id];
    return {
      id: s.id,
      name: s.name,
      what: s.what,
      tools: s.tools,
      fields: s.fields.map((f) => ({ key: f.key, label: f.label, hint: f.hint || "", required: Boolean(f.required) })),
      connected: Boolean(row && row.secret),
      account: row ? String(row.account || "") : "",
      connected_at: row ? String(row.connected_at || "") : "",
      last_test: row ? String(row.last_test || "") : "",
      last_error: row ? String(row.last_error || "") : "",
    };
  });
}

export async function keysAction(
  req: Request,
  env: any,
  ctx: { uid: string },
  action: string,
  state: any,
  helpers: { seal: (v: unknown) => Promise<any>; unseal: (box: any) => Promise<any>; writeState: (s: any) => Promise<void> }
): Promise<Response | null> {
  if (action !== "keys") return null;
  const url = new URL(req.url);
  const tail = (url.pathname.replace(/^\/+/, "").split("/")[3] || "").toLowerCase();

  if (req.method === "GET" && !tail) return json({ ok: true, services: publicKeys(state) });

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJson(req);
  const service = String(body.service || "").toLowerCase();
  const meta = KEY_SERVICES.find((s) => s.id === service);
  if (!meta) return json({ ok: false, error: "unknown_service" }, 400);

  /* حفظ + اختبار */
  if (tail === "save" || tail === "test" || !tail) {
    const values: Record<string, string> = {};
    for (const field of meta.fields) {
      const value = String((body.values && body.values[field.key]) || body[field.key] || "").trim();
      if (field.required && !value) return json({ ok: false, error: "missing_" + field.key, message: "محتاج " + field.label }, 400);
      values[field.key] = value;
    }

    /* لو الاختبار على مفتاح محفوظ ومفيش قيم جديدة، بنفك المحفوظ */
    const saved = (state.keys || {})[service];
    let use = values;
    if (tail === "test" && !values.token && saved && saved.secret) {
      const opened = await helpers.unseal(saved.secret);
      if (!opened) return json({ ok: false, error: "storage_not_ready", message: "مش قادر أفك المفتاح المحفوظ" }, 503);
      use = opened as Record<string, string>;
    }

    const result = await meta.test(use);

    if (tail === "test") {
      const keys = Object.assign({}, state.keys || {});
      if (keys[service]) {
        keys[service] = Object.assign({}, keys[service], {
          last_test: nowISO(),
          last_error: result.ok ? "" : String(result.error || ""),
        });
        await helpers.writeState(Object.assign({}, state, { keys }));
      }
      return json({ ok: result.ok, service, account: result.account || "", error: result.error || "" }, result.ok ? 200 : 400);
    }

    if (!result.ok) return json({ ok: false, error: "test_failed", message: result.error || "المفتاح مش شغال", tested: false }, 400);

    const box = await helpers.seal(use);
    if (!box) return json({ ok: false, error: "storage_not_ready", message: "مفتاح التشفير مش متظبط على الـWorker" }, 503);
    const keys = Object.assign({}, state.keys || {});
    keys[service] = {
      secret: box,
      account: String(result.account || ""),
      connected_at: nowISO(),
      connected_by: ctx.uid,
      last_test: nowISO(),
      last_error: "",
    };
    await helpers.writeState(Object.assign({}, state, { keys }));
    return json({ ok: true, service, account: result.account || "", status: "connected" });
  }

  if (tail === "delete") {
    const keys = Object.assign({}, state.keys || {});
    delete keys[service];
    await helpers.writeState(Object.assign({}, state, { keys }));
    return json({ ok: true, service, status: "removed" });
  }

  return json({ error: "not_found" }, 404);
}
