/* ============================================================
   محرّك النشر — المحوّلات (adapters) بتاعة كل منصة
   ------------------------------------------------------------
   كل منصة فيها مزوّدين (provider). المزوّد هو الطريقة اللي بنوصل بيها:
   يوتيوب: توكن جوجل (OAuth refresh).
   فيسبوك: توكن صفحة جاهز، أو توكن مستخدم بنحوّله لتوكن صفحة.
   تيك توك: توكن OAuth.
   واتساب: WhatsApp Cloud API (نص أو قالب معتمد).

   كل مزوّد بيقول بالظبط إيه اللي محتاجه من صاحب الحساب (`needs`)،
   وبيدي «خطة» الطلبات قبل التنفيذ (dry) وبينفّذها لما live=true.
   مفيش مفتاح بيرجع في أي رد: كل الهيدرز بتتمسّح قبل العرض.
   ============================================================ */

export interface CredField {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  hint?: string;
  example?: string;
}

export interface Post {
  title: string;
  caption: string;
  hashtags?: string;
  video_url?: string;
  image_url?: string;
  link?: string;
}

export interface Step {
  label: string;
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: any;
  note?: string;
}

export interface RunResult {
  ok: boolean;
  status?: number;
  detail: string;
  steps: StepView[];
  account?: string;
  metrics?: Record<string, any>;
  credsUpdate?: Record<string, string>;
}

export interface StepView {
  label: string;
  method: string;
  url: string;
  status?: number;
  note?: string;
  response?: any;
}

export interface ProviderCtx {
  creds: Record<string, string>;
  meta: Record<string, string>;
  post: Post;
  live: boolean;
  json: (url: string, init?: any) => Promise<{ ok: boolean; status: number; body: any; text: string; headers: Headers }>;
  bytes: (url: string) => Promise<{ ok: boolean; status: number; buffer: ArrayBuffer | null; type: string; size: number; error?: string }>;
}

export interface CheckResult {
  ok: boolean;
  account?: string;
  detail: string;
  metrics?: Record<string, any>;
  credsUpdate?: Record<string, string>;
}

export interface Provider {
  id: string;
  label: string;
  needs: CredField[];
  docs: string[];
  metaFields?: CredField[];
  check: (c: ProviderCtx) => Promise<CheckResult>;
  plan: (c: ProviderCtx) => Promise<{ steps: Step[]; error?: string; credsUpdate?: Record<string, string> }>;
  execute: (c: ProviderCtx) => Promise<RunResult>;
}

export interface Platform {
  id: string;
  label: string;
  color: string;
  note: string;
  providers: Provider[];
}

/* ---------- أدوات ---------- */

export function mask(value: string): string {
  const s = String(value || "");
  if (!s) return "";
  if (s.length <= 8) return "••••";
  return "••••" + s.slice(-4);
}

export function maskHeaders(headers?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(headers || {})) {
    const value = String((headers as any)[key] || "");
    if (/^(authorization|x-api-key|content-type)$/i.test(key)) {
      if (/^content-type$/i.test(key)) { out[key] = value; continue; }
      out[key] = value.replace(/(Bearer\s+)?([A-Za-z0-9._\-]{12,})/g, (_m, p) => (p || "") + "••••");
      continue;
    }
    out[key] = /token|secret|key/i.test(key) ? mask(value) : value;
  }
  return out;
}

function viewOf(step: Step, status?: number, response?: any, note?: string): StepView {
  return {
    label: step.label,
    method: step.method,
    url: step.url,
    status,
    note: note || step.note,
    response: response === undefined ? undefined : trimResponse(response),
  };
}

function trimResponse(body: any): any {
  if (body == null) return null;
  let text = "";
  try { text = JSON.stringify(body); } catch { text = String(body); }
  if (text.length <= 1200) return body;
  return { note: "الرد طويل — اتقص", preview: text.slice(0, 1200) + "…" };
}

async function runSteps(c: ProviderCtx, steps: Step[], done: StepView[]): Promise<{ ok: boolean; last: any; status: number }> {
  let last: any = null;
  let status = 0;
  for (const step of steps) {
    const res = await c.json(step.url, {
      method: step.method,
      headers: step.headers,
      body: step.body === undefined ? undefined : (typeof step.body === "string" ? step.body : JSON.stringify(step.body)),
    });
    status = res.status;
    last = res.body;
    done.push(viewOf(step, res.status, res.body));
    if (!res.ok) return { ok: false, last, status };
  }
  return { ok: true, last, status };
}

function failText(prefix: string, res: { status: number; body: any; text?: string }): string {
  const body = res.body || {};
  const err = body.error || {};
  const msg =
    (err && (err.message || err.error_user_msg || err.type)) ||
    body.message ||
    body.error_description ||
    (body.errors && body.errors[0] && (body.errors[0].message || body.errors[0].reason)) ||
    (res.text || "").slice(0, 200) ||
    ("HTTP " + res.status);
  return prefix + " رفض الطلب: " + String(msg).slice(0, 300);
}

const GRAPH = "https://graph.facebook.com/v21.0";

/* ---------- أدوات مشتركة للنص والوسيط ---------- */

/** نص البوست النهائي: العنوان + الكابشن + الهاشتاجات + الرابط */
function postText(post: Post): string {
  const bits: string[] = [];
  const title = String(post.title || "").trim();
  const caption = String(post.caption || "").trim();
  if (title) bits.push(title);
  if (caption && caption !== title) bits.push(caption);
  const tags = String(post.hashtags || "").trim();
  if (tags) bits.push(tags);
  const link = String(post.link || "").trim();
  if (link) bits.push(link);
  return bits.join("\n\n").trim();
}

function linkedinBody(c: ProviderCtx, urn: string, text: string): any {
  const link = String(c.post.link || "").trim();
  const share: any = { shareCommentary: { text }, shareMediaCategory: link ? "ARTICLE" : "NONE" };
  if (link) share.media = [{ status: "READY", originalUrl: link }];
  return {
    author: urn,
    lifecycleState: "PUBLISHED",
    specificContent: { "com.linkedin.ugc.ShareContent": share },
    visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
  };
}

function mediaUrl(post: Post): string {
  return String(post.video_url || post.image_url || "").trim();
}

function instagramSteps(c: ProviderCtx, media: string): Step[] {
  const igId = String(c.creds.ig_user_id || "");
  const isVideo = /\.(mp4|mov|m4v|webm)(\?|$)/i.test(media);
  const fields: Record<string, string> = { caption: postText(c.post), access_token: String(c.creds.access_token || "") };
  if (isVideo) { fields.media_type = "REELS"; fields.video_url = media; }
  else fields.image_url = media;
  return [{
    label: isVideo ? "تجهيز الريل (container)" : "تجهيز الصورة (container)",
    method: "POST",
    url: GRAPH + "/" + encodeURIComponent(igId) + "/media",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
    note: "بعدها media_publish بمعرّف الـcontainer",
  }];
}

/* ---------- يوتيوب ---------- */

const youtubeGoogle: Provider = {
  id: "google_oauth",
  label: "حساب جوجل (OAuth)",
  needs: [
    { key: "client_id", label: "Client ID", required: true, hint: "من Google Cloud → APIs & Services → Credentials → OAuth client (Web application)." },
    { key: "client_secret", label: "Client Secret", secret: true, required: true },
    { key: "refresh_token", label: "Refresh Token", secret: true, required: true, hint: "بيطلع مرة واحدة بعد الموافقة على الصلاحيات." },
  ],
  docs: [
    "تطبيق مطوّر: Google Cloud Console → مشروع → تفعيل YouTube Data API v3.",
    "نوع التوكن: OAuth 2.0 refresh token (مش API key).",
    "الصلاحيات: youtube.upload للنشر، وyoutube.readonly للإحصائيات.",
    "مراجعة المنصة: مش مطلوبة للحساب بتاعك. الحصة المجانية ١٠٬٠٠٠ وحدة/يوم، ورفع الفيديو بياكل ١٦٠٠، يعني ~٦ فيديو يوميًا.",
    "الشاشة بتاعت الموافقة لازم تتظبط: Publishing status = In production، أو تضيف نفسك كـTest user.",
  ],
  async check(c) {
    const t = await c.json("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: c.creds.client_id || "",
        client_secret: c.creds.client_secret || "",
        refresh_token: c.creds.refresh_token || "",
        grant_type: "refresh_token",
      }).toString(),
    });
    if (!t.ok) {
      const why = (t.body && (t.body.error_description || t.body.error)) || ("HTTP " + t.status);
      return { ok: false, detail: "توكن جوجل مرفوض: " + String(why) + " — غالبًا الـrefresh token اتلغى أو الصلاحية مش مضافة." };
    }
    const token = String((t.body && t.body.access_token) || "");
    const ch = await c.json(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      { headers: { Authorization: "Bearer " + token } },
    );
    if (!ch.ok) {
      return { ok: false, detail: failText("يوتيوب", ch) + " — راجع صلاحية youtube.readonly.", credsUpdate: { access_token: token } };
    }
    const item = (ch.body && ch.body.items && ch.body.items[0]) || null;
    if (!item) return { ok: false, detail: "مفيش قناة يوتيوب على الحساب ده — اعمل قناة الأول." };
    const st = item.statistics || {};
    return {
      ok: true,
      account: String((item.snippet && item.snippet.title) || ""),
      detail: "متصل بقناة يوتيوب.",
      metrics: { subscribers: Number(st.subscriberCount || 0), views: Number(st.viewCount || 0), videos: Number(st.videoCount || 0), channel_id: String(item.id || "") },
      credsUpdate: { access_token: token },
    };
  },
  async plan(c) {
    if (!c.post.video_url) return { steps: [], error: "يوتيوب بياخد فيديو بس — مفيش رابط فيديو في المنشور." };
    const t = await c.json("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: c.creds.client_id || "",
        client_secret: c.creds.client_secret || "",
        refresh_token: c.creds.refresh_token || "",
        grant_type: "refresh_token",
      }).toString(),
    });
    if (!t.ok) return { steps: [], error: "توكن جوجل مرفوض — جدّد الـrefresh token." };
    const token = String((t.body && t.body.access_token) || "");
    const media = await c.bytes(c.post.video_url);
    if (!media.ok || !media.buffer) {
      return { steps: [], error: "مش قادر أحمّل الفيديو من الرابط: " + (media.error || ("HTTP " + media.status)) };
    }
    const init = await c.json(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "X-Upload-Content-Type": media.type || "video/mp4",
          "X-Upload-Content-Length": String(media.size),
        },
        body: JSON.stringify({
          snippet: {
            title: String(c.post.title || "").slice(0, 100),
            description: String(c.post.caption || "").slice(0, 5000),
            tags: String(c.post.hashtags || "").split(/[,#\s]+/).filter(Boolean).slice(0, 15),
            categoryId: "28",
          },
          status: { privacyStatus: String(c.meta.privacy || "public"), selfDeclaredMadeForKids: false },
        }),
      },
    );
    if (!init.ok) return { steps: [], error: failText("يوتيوب", init) };
    const uploadUrl = init.headers.get("location") || "";
    if (!uploadUrl) return { steps: [], error: "يوتيوب مرجّعش رابط رفع — جرّب تاني." };
    return {
      steps: [
        { label: "رفع الفيديو (" + Math.round(media.size / 1024) + " كيلو)", method: "PUT", url: uploadUrl, headers: { "Content-Type": media.type || "video/mp4", "Content-Length": String(media.size) }, note: "بيانات الفيديو نفسها" },
      ],
      credsUpdate: { access_token: token },
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const built = await this.plan(c);
    if (built.error) return { ok: false, detail: built.error, steps: done, credsUpdate: built.credsUpdate };
    const t = await c.json("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: c.creds.client_id || "",
        client_secret: c.creds.client_secret || "",
        refresh_token: c.creds.refresh_token || "",
        grant_type: "refresh_token",
      }).toString(),
    });
    const token = String((t.body && t.body.access_token) || "");
    const media = await c.bytes(c.post.video_url || "");
    if (!media.ok || !media.buffer) return { ok: false, detail: "مش قادر أحمّل الفيديو من الرابط.", steps: done };
    const init = await c.json(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "X-Upload-Content-Type": media.type || "video/mp4",
          "X-Upload-Content-Length": String(media.size),
        },
        body: JSON.stringify({
          snippet: {
            title: String(c.post.title || "").slice(0, 100),
            description: String(c.post.caption || "").slice(0, 5000),
            tags: String(c.post.hashtags || "").split(/[,#\s]+/).filter(Boolean).slice(0, 15),
            categoryId: "28",
          },
          status: { privacyStatus: String(c.meta.privacy || "public"), selfDeclaredMadeForKids: false },
        }),
      },
    );
    done.push(viewOf({ label: "بدء الرفع", method: "POST", url: "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable" }, init.status, init.body));
    if (!init.ok) return { ok: false, detail: failText("يوتيوب", init), steps: done, status: init.status };
    const uploadUrl = init.headers.get("location") || "";
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": media.type || "video/mp4", "Content-Length": String(media.size) },
      body: media.buffer,
    });
    let putBody: any = null;
    try { putBody = await put.json(); } catch { putBody = null; }
    done.push(viewOf({ label: "رفع الفيديو", method: "PUT", url: uploadUrl }, put.status, putBody));
    if (!put.ok) return { ok: false, detail: "رفع الفيديو فشل (HTTP " + put.status + ").", steps: done, status: put.status };
    const id = String((putBody && putBody.id) || "");
    return {
      ok: true,
      status: put.status,
      detail: "اتنشر على يوتيوب" + (id ? " — https://youtu.be/" + id : ""),
      steps: done,
      metrics: { video_id: id },
      credsUpdate: { access_token: token },
    };
  },
};

/* ---------- فيسبوك ---------- */

function fbPublishSteps(c: ProviderCtx, token: string, pageId: string): { steps: Step[]; error?: string } {
  if (c.post.video_url) {
    return {
      steps: [
        {
          label: "نشر فيديو على الصفحة",
          method: "POST",
          url: GRAPH + "/" + pageId + "/videos",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            file_url: c.post.video_url,
            description: String(c.post.caption || ""),
            access_token: token,
          }).toString(),
          note: "فيسبوك بيسحب الفيديو من الرابط بنفسه",
        },
      ],
    };
  }
  return {
    steps: [
      {
        label: "نشر بوست على الصفحة",
        method: "POST",
        url: GRAPH + "/" + pageId + "/feed",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          message: String(c.post.caption || ""),
          ...(c.post.link ? { link: c.post.link } : {}),
          access_token: token,
        }).toString(),
      },
    ],
  };
}

const facebookPageToken: Provider = {
  id: "page_token",
  label: "توكن صفحة جاهز",
  needs: [
    { key: "page_id", label: "Page ID", required: true, hint: "من صفحة الصفحة → About → Page transparency، أو من Graph API Explorer." },
    { key: "page_access_token", label: "Page Access Token", secret: true, required: true, hint: "توكن طويل المدى (long-lived) للصفحة، بصلاحيات pages_manage_posts وpages_read_engagement." },
  ],
  docs: [
    "تطبيق مطوّر: developers.facebook.com → Create App → نوع Business.",
    "نوع التوكن: Page Access Token طويل المدى (مش User token، ومش app secret).",
    "الصلاحيات: pages_manage_posts + pages_read_engagement + read_insights للإحصائيات.",
    "مراجعة المنصة: مش مطلوبة طالما انت أدمن الصفحة والتطبيق في Development mode. البروفايل الشخصي مفيش عليه API للنشر — لازم صفحة (Page).",
    "التطبيق لازم يكون مربوط بالصفحة من App Dashboard → Use cases.",
  ],
  metaFields: [
    { key: "privacy", label: "الخصوصية", hint: "public افتراضي" },
  ],
  async check(c) {
    const res = await c.json(
      GRAPH + "/" + encodeURIComponent(c.creds.page_id || "") + "?fields=name,fan_count,followers_count",
      { headers: { Authorization: "Bearer " + (c.creds.page_access_token || "") } },
    );
    if (!res.ok) return { ok: false, detail: failText("فيسبوك", res) };
    const b = res.body || {};
    return {
      ok: true,
      account: String(b.name || ""),
      detail: "متصل بصفحة فيسبوك.",
      metrics: { followers: Number(b.followers_count || b.fan_count || 0), fans: Number(b.fan_count || 0), page_id: String(c.creds.page_id || "") },
    };
  },
  async plan(c) {
    const built = fbPublishSteps(c, c.creds.page_access_token || "", c.creds.page_id || "");
    return built;
  },
  async execute(c) {
    const done: StepView[] = [];
    const built = fbPublishSteps(c, c.creds.page_access_token || "", c.creds.page_id || "");
    const run = await runSteps(c, built.steps, done);
    if (!run.ok) return { ok: false, detail: failText("فيسبوك", { status: run.status, body: run.last }), steps: done, status: run.status };
    const id = String((run.last && (run.last.id || (run.last.post_id))) || "");
    return { ok: true, status: run.status, detail: "اتنشر على صفحة فيسبوك" + (id ? " — " + id : ""), steps: done, metrics: { post_id: id } };
  },
};

const facebookUserToken: Provider = {
  id: "user_token",
  label: "توكن مستخدم (بيتحوّل لتوكن صفحة)",
  needs: [
    { key: "user_token", label: "User Access Token", secret: true, required: true, hint: "توكن طويل المدى للمستخدم، بصلاحيات pages_show_list وpages_manage_posts." },
  ],
  docs: [
    "نفس تطبيق Business، بس بتوكن مستخدم طويل المدى بدل توكن الصفحة.",
    "المزوّد ده بيسحب قائمة الصفحات ويختار الصفحة المطلوبة ويحوّلها لتوكن صفحة قبل النشر.",
    "الصلاحيات: pages_show_list + pages_manage_posts + pages_read_engagement + read_insights.",
  ],
  metaFields: [
    { key: "page_id", label: "Page ID", hint: "لو فاضي بياخد أول صفحة" },
  ],
  async check(c) {
    const res = await c.json(GRAPH + "/me/accounts?fields=id,name,access_token,fan_count&limit=50", {
      headers: { Authorization: "Bearer " + (c.creds.user_token || "") },
    });
    if (!res.ok) return { ok: false, detail: failText("فيسبوك", res) };
    const pages = (res.body && res.body.data) || [];
    if (!pages.length) return { ok: false, detail: "التوكن شغال بس مفيش صفحات عليه — لازم تكون أدمن صفحة واحدة على الأقل." };
    const wanted = String(c.meta.page_id || "");
    const page = (wanted && pages.find((p: any) => String(p.id) === wanted)) || pages[0];
    return {
      ok: true,
      account: String(page.name || ""),
      detail: "متصل — الصفحة: " + String(page.name || "") + " (" + pages.length + " صفحة متاحة).",
      metrics: { followers: Number(page.fan_count || 0), page_id: String(page.id || ""), pages: pages.length },
      credsUpdate: { page_access_token: String(page.access_token || ""), page_id: String(page.id || "") },
    };
  },
  async plan(c) {
    const res = await c.json(GRAPH + "/me/accounts?fields=id,name,access_token&limit=50", {
      headers: { Authorization: "Bearer " + (c.creds.user_token || "") },
    });
    if (!res.ok) return { steps: [], error: failText("فيسبوك", res) };
    const pages = (res.body && res.body.data) || [];
    const wanted = String(c.meta.page_id || c.creds.page_id || "");
    const page = (wanted && pages.find((p: any) => String(p.id) === wanted)) || pages[0];
    if (!page) return { steps: [], error: "مفيش صفحات على التوكن ده." };
    const built = fbPublishSteps(c, String(page.access_token || ""), String(page.id || ""));
    return { steps: built.steps, credsUpdate: { page_access_token: String(page.access_token || ""), page_id: String(page.id || "") } };
  },
  async execute(c) {
    const done: StepView[] = [];
    const res = await c.json(GRAPH + "/me/accounts?fields=id,name,access_token&limit=50", {
      headers: { Authorization: "Bearer " + (c.creds.user_token || "") },
    });
    done.push(viewOf({ label: "هات الصفحات", method: "GET", url: GRAPH + "/me/accounts" }, res.status, res.body));
    if (!res.ok) return { ok: false, detail: failText("فيسبوك", res), steps: done, status: res.status };
    const pages = (res.body && res.body.data) || [];
    const wanted = String(c.meta.page_id || c.creds.page_id || "");
    const page = (wanted && pages.find((p: any) => String(p.id) === wanted)) || pages[0];
    if (!page) return { ok: false, detail: "مفيش صفحات على التوكن ده.", steps: done };
    const built = fbPublishSteps(c, String(page.access_token || ""), String(page.id || ""));
    const run = await runSteps(c, built.steps, done);
    if (!run.ok) return { ok: false, detail: failText("فيسبوك", { status: run.status, body: run.last }), steps: done, status: run.status };
    const id = String((run.last && (run.last.id || run.last.post_id)) || "");
    return {
      ok: true,
      status: run.status,
      detail: "اتنشر على صفحة " + String(page.name || "") + (id ? " — " + id : ""),
      steps: done,
      metrics: { post_id: id, page_id: String(page.id || "") },
      credsUpdate: { page_access_token: String(page.access_token || ""), page_id: String(page.id || "") },
    };
  },
};

/* ---------- تيك توك ---------- */

function tiktokPostInfo(c: ProviderCtx) {
  return {
    title: String(c.post.caption || "").slice(0, 2200),
    privacy_level: String(c.meta.privacy || "SELF_ONLY"),
    disable_comment: false,
    disable_duet: false,
    disable_stitch: false,
  };
}

const tiktokOauth: Provider = {
  id: "oauth",
  label: "تيك توك OAuth",
  needs: [
    { key: "client_key", label: "Client Key", required: true },
    { key: "client_secret", label: "Client Secret", secret: true, required: true },
    { key: "access_token", label: "Access Token", secret: true, required: true },
    { key: "refresh_token", label: "Refresh Token", secret: true, required: false, hint: "لو موجود بنجدّد بيه تلقائيًا قبل كل نشر." },
  ],
  docs: [
    "تطبيق مطوّر: developers.tiktok.com → Manage apps → تطبيق من نوع Content Posting API.",
    "نوع التوكن: OAuth access_token + refresh_token (Login Kit).",
    "الصلاحيات: video.publish (نشر مباشر) وvideo.list + user.info.stats للإحصائيات.",
    "مراجعة المنصة: **مطلوبة** للنشر العام. قبل المراجعة، أي فيديو بيطلع SELF_ONLY (خاص بيك) — ده قيد تيك توك نفسه مش عندنا.",
    "مصدر الفيديو: افتراضيًا رفع مباشر (FILE_UPLOAD) — مش محتاج دومين متحقَّق. لو عايز PULL_FROM_URL، حط source = pull في إعدادات المزوّد ودومين الفيديو لازم يكون متحقَّق في التطبيق.",
  ],
  metaFields: [
    { key: "privacy", label: "الخصوصية", hint: "SELF_ONLY افتراضي لحد المراجعة، بعدها PUBLIC_TO_EVERYONE" },
  ],
  async check(c) {
    const res = await c.json("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,follower_count,likes_count,video_count", {
      headers: { Authorization: "Bearer " + (c.creds.access_token || "") },
    });
    if (!res.ok) return { ok: false, detail: failText("تيك توك", res) };
    const err = res.body && res.body.error;
    if (err && err.code && err.code !== "ok") return { ok: false, detail: "تيك توك: " + String(err.code) + " — " + String(err.message || "") };
    const u = (res.body && res.body.data && res.body.data.user) || {};
    return {
      ok: true,
      account: String(u.display_name || ""),
      detail: "متصل بحساب تيك توك.",
      metrics: { followers: Number(u.follower_count || 0), likes: Number(u.likes_count || 0), videos: Number(u.video_count || 0) },
    };
  },
  async refresh(c): Promise<{ token: string; credsUpdate?: Record<string, string>; error?: string }> {
    const t = await c.json("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: c.creds.client_key || "",
        client_secret: c.creds.client_secret || "",
        grant_type: "refresh_token",
        refresh_token: c.creds.refresh_token || "",
      }).toString(),
    });
    if (t.ok && t.body && t.body.access_token) {
      return {
        token: String(t.body.access_token),
        credsUpdate: {
          access_token: String(t.body.access_token),
          ...(t.body.refresh_token ? { refresh_token: String(t.body.refresh_token) } : {}),
        },
      };
    }
    if (c.creds.access_token) return { token: String(c.creds.access_token) };
    return { token: "", error: "مش قادر أجدّد توكن تيك توك — راجع client_key/secret/refresh_token." };
  },
  async plan(c) {
    if (!c.post.video_url) return { steps: [], error: "تيك توك بياخد فيديو بس — مفيش رابط فيديو في المنشور." };
    const r = await (this as any).refresh(c);
    if (!r.token) return { steps: [], error: r.error };
    const mode = String(c.meta.source || "upload");
    if (mode === "pull") {
      return {
        steps: [
          {
            label: "بدء نشر فيديو (بيسحب من الرابط)",
            method: "POST",
            url: "https://open.tiktokapis.com/v2/post/publish/video/init/",
            headers: { Authorization: "Bearer ••••", "Content-Type": "application/json; charset=UTF-8" },
            body: {
              post_info: tiktokPostInfo(c),
              source_info: { source: "PULL_FROM_URL", video_url: c.post.video_url },
            },
            note: "الدومين بتاع الفيديو لازم يكون متحقَّق في تطبيق تيك توك",
          },
        ],
        credsUpdate: r.credsUpdate,
      };
    }
    const media = await c.bytes(c.post.video_url);
    if (!media.ok || !media.buffer) return { steps: [], error: "مش قادر أحمّل الفيديو من الرابط: " + (media.error || ("HTTP " + media.status)) };
    return {
      steps: [
        {
          label: "بدء نشر فيديو (رفع مباشر من عندنا)",
          method: "POST",
          url: "https://open.tiktokapis.com/v2/post/publish/video/init/",
          headers: { Authorization: "Bearer ••••", "Content-Type": "application/json; charset=UTF-8" },
          body: {
            post_info: tiktokPostInfo(c),
            source_info: { source: "FILE_UPLOAD", video_size: media.size, chunk_size: media.size, total_chunk_count: 1 },
          },
          note: "مش محتاج دومين متحقَّق — بنرفع الملف بنفسنا",
        },
        { label: "رفع الفيديو (" + Math.round(media.size / 1024) + " كيلو)", method: "PUT", url: "<upload_url من الخطوة اللي قبلها>", headers: { "Content-Type": media.type || "video/mp4", "Content-Range": "bytes 0-" + (media.size - 1) + "/" + media.size }, note: "بيانات الفيديو" },
      ],
      credsUpdate: r.credsUpdate,
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const r = await (this as any).refresh(c);
    if (!r.token) return { ok: false, detail: r.error || "توكن تيك توك مش شغال.", steps: done };
    const mode = String(c.meta.source || "upload");
    let source: any = { source: "PULL_FROM_URL", video_url: c.post.video_url };
    let media: any = null;
    if (mode !== "pull") {
      media = await c.bytes(c.post.video_url || "");
      if (!media.ok || !media.buffer) return { ok: false, detail: "مش قادر أحمّل الفيديو من الرابط: " + (media.error || ""), steps: done, credsUpdate: r.credsUpdate };
      source = { source: "FILE_UPLOAD", video_size: media.size, chunk_size: media.size, total_chunk_count: 1 };
    }
    const init = await c.json("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers: { Authorization: "Bearer " + r.token, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ post_info: tiktokPostInfo(c), source_info: source }),
    });
    done.push(viewOf({ label: "بدء نشر فيديو", method: "POST", url: "https://open.tiktokapis.com/v2/post/publish/video/init/" }, init.status, init.body));
    const errCode = init.body && init.body.error && init.body.error.code;
    if (!init.ok || (errCode && errCode !== "ok")) {
      const hint = /url_ownership_unverified/.test(String(errCode))
        ? " — الدومين بتاع الفيديو مش متحقَّق في تطبيق تيك توك (URL properties)."
        : /unaudited|spam_risk/.test(String(errCode)) ? " — التطبيق لسه مش متحقَّق من تيك توك، النشر بيبقى خاص." : "";
      return { ok: false, detail: failText("تيك توك", init) + hint, steps: done, status: init.status, credsUpdate: r.credsUpdate };
    }
    const publishId = String((init.body && init.body.data && init.body.data.publish_id) || "");
    const uploadUrl = String((init.body && init.body.data && init.body.data.upload_url) || "");
    if (media && media.buffer) {
      if (!uploadUrl) return { ok: false, detail: "تيك توك مدّاش رابط رفع — جرّب تاني.", steps: done, status: init.status, credsUpdate: r.credsUpdate };
      try {
        const put = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": media.type || "video/mp4",
            "Content-Range": "bytes 0-" + (media.size - 1) + "/" + media.size,
          },
          body: media.buffer,
        });
        let body: any = null;
        try { body = await put.json(); } catch { body = null; }
        done.push(viewOf({ label: "رفع الفيديو", method: "PUT", url: uploadUrl }, put.status, body));
        if (!put.ok) return { ok: false, detail: "رفع الفيديو على تيك توك فشل (HTTP " + put.status + ").", steps: done, status: put.status, credsUpdate: r.credsUpdate };
      } catch (error: any) {
        return { ok: false, detail: "رفع الفيديو وقع: " + String((error && error.message) || error), steps: done, credsUpdate: r.credsUpdate };
      }
    }
    return {
      ok: true,
      status: init.status,
      detail: "تيك توك قبِل النشر" + (publishId ? " (publish_id: " + publishId + ")" : ""),
      steps: done,
      metrics: { publish_id: publishId },
      credsUpdate: r.credsUpdate,
    };
  },
};

/* ---------- X (تويتر) ---------- */

const XAPI = "https://api.x.com/2";

const xUserToken: Provider = {
  id: "user_token",
  label: "توكن مستخدم (OAuth 2.0)",
  needs: [
    { key: "access_token", label: "Access Token", secret: true, required: true, hint: "OAuth 2.0 user context بصلاحية tweet.write وusers.read." },
    { key: "refresh_token", label: "Refresh Token", secret: true, required: false, hint: "اختياري." },
    { key: "client_id", label: "Client ID", required: false },
    { key: "client_secret", label: "Client Secret", secret: true, required: false },
  ],
  docs: [
    "تطبيق مطوّر: developer.x.com → User authentication settings → OAuth 2.0.",
    "الـscopes: tweet.read tweet.write users.read offline.access.",
    "الخطة المجانية: ٥٠٠ بوست في الشهر على مستوى التطبيق — كفاية للنشر اليومي.",
    "الصور والفيديو على X محتاجين OAuth 1.0a؛ النسخة دي بتنشر نص (+رابط) بس.",
  ],
  async check(c) {
    const res = await c.json(XAPI + "/users/me", { headers: { Authorization: "Bearer " + (c.creds.access_token || "") } });
    if (!res.ok) return { ok: false, detail: failText("X", res) };
    const user = (res.body && res.body.data) || {};
    return {
      ok: true,
      account: user.username ? "@" + String(user.username) : String(user.id || ""),
      detail: "متصل بحساب X.",
      metrics: { user_id: String(user.id || ""), username: String(user.username || ""), followers: Number((user.public_metrics || {}).followers_count || 0) },
    };
  },
  async plan(c) {
    const text = postText(c.post);
    if (!text) return { steps: [], error: "مفيش نص للبوست" };
    const media = Boolean(c.post.video_url || c.post.image_url);
    return {
      steps: [{
        label: "نشر البوست على X",
        method: "POST",
        url: XAPI + "/tweets",
        headers: { Authorization: "Bearer ••••", "Content-Type": "application/json" },
        body: { text },
        note: media ? "الوسيط مش بيترفع على X (محتاج OAuth 1.0a) — البوست نصي + الرابط" : undefined,
      }],
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const text = postText(c.post);
    if (!text) return { ok: false, detail: "مفيش نص للبوست", steps: done };
    const res = await c.json(XAPI + "/tweets", {
      method: "POST",
      headers: { Authorization: "Bearer " + (c.creds.access_token || ""), "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    done.push(viewOf({ label: "نشر البوست على X", method: "POST", url: XAPI + "/tweets" }, res.status, res.body));
    if (!res.ok) return { ok: false, status: res.status, detail: failText("X", res), steps: done };
    const id = String((res.body && res.body.data && res.body.data.id) || "");
    const media = Boolean(c.post.video_url || c.post.image_url);
    return { ok: true, status: res.status, detail: "اتنشر على X" + (id ? " — " + id : "") + (media ? " (نص + رابط، بدون وسيط)" : ""), steps: done, metrics: { post_id: id } };
  },
};

/* ---------- لينكدإن ---------- */

const LINKEDIN = "https://api.linkedin.com/v2";

const linkedinMember: Provider = {
  id: "member_token",
  label: "توكن عضو (w_member_social)",
  needs: [
    { key: "access_token", label: "Access Token", secret: true, required: true, hint: "OAuth 2.0 بصلاحية w_member_social + openid profile." },
    { key: "author_urn", label: "Author URN", required: false, hint: "urn:li:person:XXXX أو urn:li:organization:XXXX — لو فاضي بنجيبه من الحساب." },
  ],
  docs: [
    "تطبيق مطوّر: developer.linkedin.com → Create app → ربطه بصفحة LinkedIn.",
    "المنتج: Share on LinkedIn (w_member_social) — بيتفعّل من غير مراجعة في معظم الحالات.",
    "النشر على صفحة شركة محتاج w_organization_social وauthor_urn بـurn:li:organization:.",
  ],
  async check(c) {
    const res = await c.json(LINKEDIN + "/userinfo", { headers: { Authorization: "Bearer " + (c.creds.access_token || "") } });
    if (!res.ok) return { ok: false, detail: failText("لينكدإن", res) };
    const b = res.body || {};
    const urn = String(c.creds.author_urn || (b.sub ? "urn:li:person:" + b.sub : ""));
    return {
      ok: true,
      account: String(b.name || b.sub || ""),
      detail: "متصل بحساب لينكدإن.",
      metrics: { member_id: String(b.sub || ""), author_urn: urn },
      credsUpdate: urn && !c.creds.author_urn ? { author_urn: urn } : undefined,
    };
  },
  async plan(c) {
    const text = postText(c.post);
    if (!text) return { steps: [], error: "مفيش نص للبوست" };
    return {
      steps: [
        { label: "هات معرّف الحساب (Author URN)", method: "GET", url: LINKEDIN + "/userinfo", headers: { Authorization: "Bearer ••••" }, note: "لو Author URN متسجل، الخطوة دي بتتخطى" },
        { label: "نشر البوست على لينكدإن", method: "POST", url: LINKEDIN + "/ugcPosts", headers: { Authorization: "Bearer ••••", "Content-Type": "application/json" }, body: linkedinBody(c, String(c.creds.author_urn || ""), text) },
      ],
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    let urn = String(c.creds.author_urn || "");
    if (!urn) {
      const who = await c.json(LINKEDIN + "/userinfo", { headers: { Authorization: "Bearer " + (c.creds.access_token || "") } });
      done.push(viewOf({ label: "هات معرّف الحساب (Author URN)", method: "GET", url: LINKEDIN + "/userinfo" }, who.status, who.body));
      if (!who.ok) return { ok: false, status: who.status, detail: failText("لينكدإن", who), steps: done };
      const sub = String((who.body && who.body.sub) || "");
      if (!sub) return { ok: false, status: who.status, detail: "لينكدإن مرجّعش معرّف الحساب — حط Author URN بإيدك.", steps: done };
      urn = "urn:li:person:" + sub;
    }
    const text = postText(c.post);
    if (!text) return { ok: false, detail: "مفيش نص للبوست", steps: done, credsUpdate: { author_urn: urn } };
    const res = await c.json(LINKEDIN + "/ugcPosts", {
      method: "POST",
      headers: { Authorization: "Bearer " + (c.creds.access_token || ""), "Content-Type": "application/json", "X-Restli-Protocol-Version": "2.0.0" },
      body: JSON.stringify(linkedinBody(c, urn, text)),
    });
    done.push(viewOf({ label: "نشر البوست على لينكدإن", method: "POST", url: LINKEDIN + "/ugcPosts" }, res.status, res.body));
    if (!res.ok) return { ok: false, status: res.status, detail: failText("لينكدإن", res), steps: done, credsUpdate: { author_urn: urn } };
    const id = String(res.headers.get("x-restli-id") || (res.body && res.body.id) || "");
    return { ok: true, status: res.status, detail: "اتنشر على لينكدإن" + (id ? " — " + id : ""), steps: done, metrics: { post_id: id }, credsUpdate: { author_urn: urn } };
  },
};

/* ---------- إنستجرام ---------- */

const instagramBusiness: Provider = {
  id: "business_account",
  label: "حساب أعمال (Graph API)",
  needs: [
    { key: "ig_user_id", label: "Instagram User ID", required: true, hint: "معرّف حساب الأعمال من Graph API Explorer — أرقام." },
    { key: "access_token", label: "Access Token", secret: true, required: true, hint: "توكن صفحة فيسبوك المربوطة بالحساب، بصلاحيات instagram_basic + instagram_content_publish." },
  ],
  docs: [
    "لازم حساب Instagram Business أو Creator مربوط بصفحة فيسبوك.",
    "تطبيق Meta → Use case: Instagram Graph API → instagram_basic, instagram_content_publish, pages_show_list.",
    "النشر محتاج رابط صورة/فيديو عام (مش ملف محلي).",
  ],
  async check(c) {
    const id = String(c.creds.ig_user_id || "");
    const res = await c.json(GRAPH + "/" + encodeURIComponent(id) + "?fields=username,account_type,followers_count", {
      headers: { Authorization: "Bearer " + (c.creds.access_token || "") },
    });
    if (!res.ok) return { ok: false, detail: failText("إنستجرام", res) };
    const b = res.body || {};
    return {
      ok: true,
      account: b.username ? "@" + String(b.username) : id,
      detail: "متصل بحساب إنستجرام (" + String(b.account_type || "business") + ").",
      metrics: { followers: Number(b.followers_count || 0), ig_user_id: id, account_type: String(b.account_type || "") },
    };
  },
  async plan(c) {
    const media = mediaUrl(c.post);
    if (!media) return { steps: [], error: "إنستجرام مش بينشر نص لوحده — محتاج صورة أو فيديو برابط عام." };
    return { steps: instagramSteps(c, media) };
  },
  async execute(c) {
    const done: StepView[] = [];
    const media = mediaUrl(c.post);
    if (!media) return { ok: false, detail: "إنستجرام مش بينشر نص لوحده — محتاج صورة أو فيديو برابط عام.", steps: done };
    const steps = instagramSteps(c, media);
    const created = await c.json(steps[0].url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: String(steps[0].body || ""),
    });
    done.push(viewOf(steps[0], created.status, created.body));
    const creationId = String((created.body && created.body.id) || "");
    if (!created.ok || !creationId) return { ok: false, status: created.status, detail: failText("إنستجرام", created), steps: done };

    const publishUrl = GRAPH + "/" + encodeURIComponent(String(c.creds.ig_user_id || "")) + "/media_publish";
    const published = await c.json(publishUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ creation_id: creationId, access_token: String(c.creds.access_token || "") }).toString(),
    });
    done.push(viewOf({ label: "نشر الوسيط على إنستجرام", method: "POST", url: publishUrl }, published.status, published.body));
    if (!published.ok) {
      return { ok: false, status: published.status, detail: failText("إنستجرام", published) + " (الوسيط اتجهّز بس النشر فشل — الفيديو ممكن يكون لسه بيتعالج)", steps: done };
    }
    const id = String((published.body && published.body.id) || "");
    return { ok: true, status: published.status, detail: "اتنشر على إنستجرام" + (id ? " — " + id : ""), steps: done, metrics: { post_id: id } };
  },
};

/* ---------- واتساب ---------- */

const whatsappCloud: Provider = {
  id: "meta_cloud",
  label: "WhatsApp Cloud API",
  needs: [
    { key: "phone_number_id", label: "Phone Number ID", required: true, hint: "من Meta for Developers → WhatsApp → API Setup." },
    { key: "access_token", label: "Access Token", secret: true, required: true, hint: "توكن System User دائم (مش التوكن المؤقت بتاع ٢٤ ساعة)." },
  ],
  docs: [
    "تطبيق مطوّر: developers.facebook.com → Create App → Business → WhatsApp.",
    "نوع التوكن: System User permanent token من Business Settings، أو التوكن المؤقت للتجربة.",
    "رقم المرسل: رقم الاختبار المجاني بتاع ميتا (بيقدر يبعت لـ٥ أرقام متحقَّقة) أو رقم واتساب بيزنس خاص.",
    "الرسالة: أول ٢٤ ساعة بعد ما تبعت انت رسالة للرقم، النص العادي بيشتغل. بعدها لازم **قالب معتمد (template)** — وده اللي بيتطلب لكل تقرير يومي.",
    "الصلاحيات: whatsapp_business_messaging + whatsapp_business_management.",
  ],
  metaFields: [
    { key: "to", label: "رقم المستلم", hint: "بصيغة دولية بدون +، مثال 201000000000" },
    { key: "mode", label: "نوع الرسالة", hint: "auto | text | template" },
    { key: "template_name", label: "اسم القالب", hint: "مثال daily_report" },
    { key: "template_lang", label: "لغة القالب", hint: "ar أو ar_EG أو en_US" },
  ],
  async check(c) {
    const res = await c.json(GRAPH + "/" + encodeURIComponent(c.creds.phone_number_id || "") + "?fields=display_phone_number,verified_name,quality_rating", {
      headers: { Authorization: "Bearer " + (c.creds.access_token || "") },
    });
    if (!res.ok) return { ok: false, detail: failText("واتساب", res) };
    const b = res.body || {};
    return {
      ok: true,
      account: String(b.display_phone_number || b.verified_name || ""),
      detail: "متصل برقم واتساب" + (b.verified_name ? " — " + String(b.verified_name) : ""),
      metrics: { phone: String(b.display_phone_number || ""), quality: String(b.quality_rating || "") },
    };
  },
  build(c: ProviderCtx): { body: any; error?: string } {
    const to = String(c.meta.to || "").replace(/[^\d]/g, "");
    if (!to) return { body: null, error: "محتاج رقم المستلم في إعدادات واتساب." };
    const mode = String(c.meta.mode || "auto");
    const text = String(c.post.caption || "");
    const useTemplate = mode === "template" || (mode === "auto" && !!c.meta.template_name);
    if (useTemplate) {
      const name = String(c.meta.template_name || "");
      if (!name) return { body: null, error: "وضع القالب محتاج اسم القالب المعتمد." };
      return {
        body: {
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name,
            language: { code: String(c.meta.template_lang || "ar") },
            components: [{ type: "body", parameters: [{ type: "text", text: text.slice(0, 1000) }] }],
          },
        },
      };
    }
    return { body: { messaging_product: "whatsapp", to, type: "text", text: { preview_url: false, body: text.slice(0, 4000) } } };
  },
  async plan(c) {
    const built = (this as any).build(c);
    if (built.error) return { steps: [], error: built.error };
    return {
      steps: [
        {
          label: "إرسال رسالة واتساب",
          method: "POST",
          url: GRAPH + "/" + encodeURIComponent(c.creds.phone_number_id || "") + "/messages",
          headers: { Authorization: "Bearer ••••", "Content-Type": "application/json" },
          body: built.body,
        },
      ],
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const built = (this as any).build(c);
    if (built.error) return { ok: false, detail: built.error, steps: done };
    const res = await c.json(GRAPH + "/" + encodeURIComponent(c.creds.phone_number_id || "") + "/messages", {
      method: "POST",
      headers: { Authorization: "Bearer " + (c.creds.access_token || ""), "Content-Type": "application/json" },
      body: JSON.stringify(built.body),
    });
    done.push(viewOf({ label: "إرسال رسالة واتساب", method: "POST", url: GRAPH + "/" + encodeURIComponent(c.creds.phone_number_id || "") + "/messages" }, res.status, res.body));
    if (!res.ok) {
      const extra = /24|re-engagement|template/i.test(JSON.stringify(res.body || {}))
        ? " — لو الرسالة بره نافذة ٢٤ ساعة، لازم قالب معتمد (template)."
        : "";
      return { ok: false, detail: failText("واتساب", res) + extra, steps: done, status: res.status };
    }
    const id = String((res.body && res.body.messages && res.body.messages[0] && res.body.messages[0].id) || "");
    return { ok: true, status: res.status, detail: "اتبعتت على واتساب" + (id ? " — " + id : ""), steps: done, metrics: { message_id: id } };
  },
};

/* ---------- بلوسكاي (قناة تجربة مجانية بدون مراجعة) ---------- */

const BSky = "https://bsky.social/xrpc";

const blueskyAppPassword: Provider = {
  id: "app_password",
  label: "Bluesky (App Password)",
  needs: [
    { key: "identifier", label: "الهاندل", required: true, hint: "زي name.bsky.social" },
    { key: "app_password", label: "App Password", secret: true, required: true, hint: "من Settings → App Passwords (مش باسورد الحساب)." },
  ],
  docs: [
    "منصة مجانية بدون أي مراجعة: الحساب فوري والـApp Password بيتعمل من الإعدادات.",
    "مش محتاجة تطبيق مطوّر ولا موافقة — بتشتغل في نفس اللحظة.",
    "بنستخدمها كقناة إثبات كاملة (اتصال → تحقق → نشر → إحصائيات) قبل ما حسابات تيك توك/فيسبوك/يوتيوب توصل.",
  ],
  async check(c) {
    const s = await c.json(BSky + "/com.atproto.server.createSession", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: c.creds.identifier || "", password: c.creds.app_password || "" }),
    });
    if (!s.ok) return { ok: false, detail: "بلوسكاي رفض الدخول: " + String((s.body && (s.body.message || s.body.error)) || ("HTTP " + s.status)) + " — راجع الهاندل والـApp Password." };
    const did = String((s.body && s.body.did) || "");
    const jwt = String((s.body && s.body.accessJwt) || "");
    const p = await c.json(BSky + "/app.bsky.actor.getProfile?actor=" + encodeURIComponent(did), {
      headers: { Authorization: "Bearer " + jwt },
    });
    const prof = (p.body && p.body) || {};
    return {
      ok: true,
      account: String(prof.handle || c.creds.identifier || ""),
      detail: "متصل بحساب بلوسكاي.",
      metrics: { followers: Number(prof.followersCount || 0), posts: Number(prof.postsCount || 0), did },
    };
  },
  async plan(c) {
    const text = String(c.post.caption || "").slice(0, 290);
    return {
      steps: [
        { label: "فتح جلسة", method: "POST", url: BSky + "/com.atproto.server.createSession", headers: { "Content-Type": "application/json" }, body: { identifier: c.creds.identifier, password: "••••" } },
        { label: "نشر البوست", method: "POST", url: BSky + "/com.atproto.repo.createRecord", headers: { Authorization: "Bearer ••••", "Content-Type": "application/json" }, body: { collection: "app.bsky.feed.post", record: { text, langs: ["ar"], createdAt: "<now>" } } },
      ],
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const s = await c.json(BSky + "/com.atproto.server.createSession", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: c.creds.identifier || "", password: c.creds.app_password || "" }),
    });
    done.push(viewOf({ label: "فتح جلسة", method: "POST", url: BSky + "/com.atproto.server.createSession" }, s.status, s.body));
    if (!s.ok) return { ok: false, detail: "بلوسكاي رفض الدخول.", steps: done, status: s.status };
    const did = String((s.body && s.body.did) || "");
    const jwt = String((s.body && s.body.accessJwt) || "");
    const handle = String((s.body && s.body.handle) || c.creds.identifier || "");
    const text = String(c.post.caption || "").slice(0, 290);
    const rec = await c.json(BSky + "/com.atproto.repo.createRecord", {
      method: "POST",
      headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
      body: JSON.stringify({
        repo: did,
        collection: "app.bsky.feed.post",
        record: { text, langs: ["ar"], createdAt: new Date().toISOString() },
      }),
    });
    done.push(viewOf({ label: "نشر البوست", method: "POST", url: BSky + "/com.atproto.repo.createRecord" }, rec.status, rec.body));
    if (!rec.ok) return { ok: false, detail: "بلوسكاي رفض النشر: " + String((rec.body && (rec.body.message || rec.body.error)) || "HTTP " + rec.status), steps: done, status: rec.status };
    const uri = String((rec.body && rec.body.uri) || "");
    const rkey = uri.split("/").pop() || "";
    return {
      ok: true,
      status: rec.status,
      detail: "اتنشر على بلوسكاي — https://bsky.app/profile/" + handle + "/post/" + rkey,
      steps: done,
      metrics: { uri, url: "https://bsky.app/profile/" + handle + "/post/" + rkey },
    };
  },
};

/* ---------- ntfy (قناة تقرير فورية مجانية بدون تسجيل) ---------- */

/* ntfy: النص العربي في الهيدر بيكسر النداء (الهيدرز Latin-1 بس) —
   بنبعت بالـJSON publishing: النص كله في الجسم. */
function ntfyPayload(c: ProviderCtx): any {
  return {
    topic: String(c.creds.topic || ""),
    title: String(c.post.title || "تقرير يومي"),
    message: String(c.post.caption || ""),
    priority: 3,
    tags: ["bar_chart"],
  };
}

const ntfyTopic: Provider = {
  id: "topic",
  label: "ntfy — إشعار فوري",
  needs: [
    { key: "topic", label: "اسم الموضوع (Topic)", required: true, hint: "أي اسم من عندك، مثال: youssef-daily-2026. أي حد يعرفه يقدر يقرا — اختار اسم طويل." },
    { key: "server", label: "السيرفر", required: false, hint: "افتراضي https://ntfy.sh" },
  ],
  docs: [
    "خدمة إشعارات مجانية بدون تسجيل ولا مفتاح — تفتح الموضوع على الموبايل (تطبيق ntfy) وتوصلك الرسالة.",
    "الصيغة: POST على https://ntfy.sh/<الموضوع> والنص في الجسم.",
    "مناسبة كقناة تقرير بديلة لحد ما واتساب يتربّط (واتساب محتاج تطبيق ميتا وقالب معتمد).",
  ],
  async check(c) {
    const topic = String(c.creds.topic || "").trim();
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(topic)) return { ok: false, detail: "اسم الموضوع لازم حروف وأرقام وشرطات، من ٣ لـ٦٤ حرف." };
    const base = String(c.creds.server || "https://ntfy.sh").replace(/\/+$/, "");
    const res = await c.json(base + "/" + topic + "/json?poll=1&since=all", { headers: {} });
    if (!res.ok) return { ok: false, detail: "ntfy رفض الموضوع: HTTP " + res.status };
    return { ok: true, account: base.replace("https://", "") + "/" + topic, detail: "القناة شغالة — " + base + "/" + topic, metrics: { topic } };
  },
  async plan(c) {
    const base = String(c.creds.server || "https://ntfy.sh").replace(/\/+$/, "");
    return {
      steps: [
        {
          label: "إرسال التقرير كإشعار",
          method: "POST",
          url: base + "/",
          headers: { "Content-Type": "application/json" },
          body: ntfyPayload(c),
          note: "JSON publishing — النص العربي في الجسم مش في الهيدر",
        },
      ],
    };
  },
  async execute(c) {
    const done: StepView[] = [];
    const base = String(c.creds.server || "https://ntfy.sh").replace(/\/+$/, "");
    const topic = String(c.creds.topic || "");
    const res = await c.json(base + "/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ntfyPayload(c)),
    });
    done.push(viewOf({ label: "إرسال التقرير كإشعار", method: "POST", url: base + "/" + topic }, res.status, res.body));
    if (!res.ok) return { ok: false, detail: "ntfy رفض الرسالة: HTTP " + res.status, steps: done, status: res.status };
    const id = String((res.body && res.body.id) || "");
    return {
      ok: true,
      status: res.status,
      detail: "التقرير اتبعت كإشعار على " + base.replace("https://", "") + "/" + topic + (id ? " — id " + id : ""),
      steps: done,
      metrics: { id, url: base + "/" + topic },
    };
  },
};

/* ---------- المنصات ---------- */

export const PLATFORMS: Platform[] = [
  {
    id: "tiktok",
    label: "تيك توك",
    color: "#fe2c55",
    note: "فيديو. النشر العام محتاج مراجعة التطبيق من تيك توك.",
    providers: [tiktokOauth],
  },
  {
    id: "facebook",
    label: "فيسبوك",
    color: "#1877f2",
    note: "صفحة فيسبوك (مش بروفايل). فيديو أو بوست نصي.",
    providers: [facebookPageToken, facebookUserToken],
  },
  {
    id: "youtube",
    label: "يوتيوب",
    color: "#ff0000",
    note: "فيديو. حصة مجانية ~٦ فيديو يوميًا.",
    providers: [youtubeGoogle],
  },
  {
    id: "whatsapp",
    label: "واتساب",
    color: "#25d366",
    note: "تقرير الإحصائيات اليومي على رقمك.",
    providers: [whatsappCloud],
  },
  {
    id: "x",
    label: "X (تويتر)",
    color: "#111111",
    note: "نص (+رابط). الصور والفيديو محتاجين OAuth 1.0a.",
    providers: [xUserToken],
  },
  {
    id: "linkedin",
    label: "لينكدإن",
    color: "#0a66c2",
    note: "بوست نصي (+رابط) على حسابك أو صفحتك.",
    providers: [linkedinMember],
  },
  {
    id: "instagram",
    label: "إنستجرام",
    color: "#e1306c",
    note: "صورة أو ريل برابط عام — مش نص لوحده.",
    providers: [instagramBusiness],
  },
  {
    id: "ntfy",
    label: "ntfy (إشعار فوري)",
    color: "#338574",
    note: "قناة تقرير مجانية بدون تسجيل — بديل جاهز لحد ما واتساب يتربّط.",
    providers: [ntfyTopic],
  },
  {
    id: "bluesky",
    label: "بلوسكاي",
    color: "#0085ff",
    note: "قناة مجانية بدون مراجعة — بتشتغل فورًا، ومفيدة للإثبات والتجربة.",
    providers: [blueskyAppPassword],
  },
];

export function platformOf(id: string): Platform | null {
  return PLATFORMS.find((p) => p.id === id) || null;
}

export function providerOf(platformId: string, providerId: string): Provider | null {
  const platform = platformOf(platformId);
  if (!platform) return null;
  return platform.providers.find((p) => p.id === providerId) || null;
}

/** إيه الناقص بالظبط في بيانات الاتصال */
export function missingFields(provider: Provider, creds: Record<string, string>): string[] {
  return provider.needs.filter((f) => f.required && !String((creds || {})[f.key] || "").trim()).map((f) => f.label);
}
