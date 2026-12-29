/* اختبار محرّك النشر — بيتجمّع بـesbuild وبيتشغّل بـnode، من غير أي شبكة. */
import { PLATFORMS, platformOf, providerOf, missingFields } from "../workers/core/social/adapters.ts";
import { encryptSecrets, decryptSecrets, accountId, defaultSettings } from "../workers/core/social/store.ts";
import { buildPost, buildDigest } from "../workers/core/social/index.ts";

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra ? " — " + JSON.stringify(extra).slice(0, 300) : "")); }
}

const stub = (map) => async (url, init = {}) => {
  for (const key of Object.keys(map)) {
    if (url.indexOf(key) !== -1) {
      const hit = map[key];
      return { ok: hit.status < 400, status: hit.status, body: hit.body, text: JSON.stringify(hit.body), headers: { get: () => hit.location || null } };
    }
  }
  return { ok: false, status: 404, body: { error: "no_stub", url }, text: "", headers: { get: () => null } };
};

const post = { title: "عنوان", caption: "كابشن التجربة", hashtags: "برمجة,أتمتة", video_url: "https://example.com/v.mp4", image_url: "" };

console.log("\n[1] التشفير");
{
  const blob = await encryptSecrets("key-one", { token: "abc123", other: "x" });
  ok(blob.startsWith("v1."), "الصيغة v1");
  const back = await decryptSecrets("key-one", blob);
  ok(back.token === "abc123" && back.other === "x", "فك التشفير رجّع نفس القيم", back);
  const wrong = await decryptSecrets("key-two", blob);
  ok(Object.keys(wrong).length === 0, "مفتاح غلط مابيفكش");
  let threw = false;
  try { await encryptSecrets("", { a: "b" }); } catch { threw = true; }
  ok(threw, "من غير مفتاح بيرمي (مش بيخزّن مكشوف)");
}

console.log("\n[2] العزل بين العملاء");
{
  ok(accountId("tenant-a", "tiktok", "oauth") !== accountId("tenant-b", "tiktok", "oauth"), "معرّف كل عميل مختلف");
  ok(accountId("tenant-a", "tiktok", "oauth").startsWith("soc_tenant-a__tiktok__"), "المعرّف مبني على العميل والمنصة والمزوّد");
}

console.log("\n[3] اللي ناقص من كل مزوّد");
{
  const yt = providerOf("youtube", "google_oauth");
  ok(missingFields(yt, {}).length === 3, "يوتيوب: ٣ حقول مطلوبة", missingFields(yt, {}));
  ok(missingFields(yt, { client_id: "a", client_secret: "b", refresh_token: "c" }).length === 0, "يوتيوب: مفيش ناقص لما الثلاثة موجودين");
  ok(missingFields(providerOf("facebook", "page_token"), { page_id: "1" }).length === 1, "فيسبوك: ناقص توكن الصفحة");
  ok(missingFields(providerOf("whatsapp", "meta_cloud"), { phone_number_id: "1", access_token: "t" }).length === 0, "واتساب: مكتمل");
  ok(PLATFORMS.length === 6, "٦ قنوات مسجّلة", PLATFORMS.map(p => p.id));
}

console.log("\n[4] خطط النشر (dry)");
{
  const ctx = (creds, meta, p) => ({ creds, meta, post: p, live: false, json: stub({}), bytes: async () => ({ ok: false, status: 0, buffer: null, type: "", size: 0, error: "no" }) });

  const ctxBytes = (creds, meta, p) => ({ creds, meta, post: p, live: false, json: stub({}), bytes: async () => ({ ok: true, status: 200, buffer: new ArrayBuffer(1024), type: "video/mp4", size: 1024 }) });
  const tk = await providerOf("tiktok", "oauth").plan(ctxBytes({ client_key: "k", client_secret: "s", access_token: "a" }, {}, post));
  ok(tk.steps.length === 2 && tk.steps[0].url.indexOf("publish/video/init") !== -1, "تيك توك: بيبدأ من publish/video/init", tk.error);
  ok(tk.steps[1] && tk.steps[1].method === "PUT", "تيك توك: بيرفع الملف بنفسه (FILE_UPLOAD) مش محتاج دومين متحقَّق");
  ok(tk.steps[0].body.source_info.source === "FILE_UPLOAD" && tk.steps[0].body.source_info.video_size === 1024, "تيك توك: source_info فيها الحجم الصح");
  const tkPull = await providerOf("tiktok", "oauth").plan(ctxBytes({ client_key: "k", client_secret: "s", access_token: "a" }, { source: "pull" }, post));
  ok(tkPull.steps.length === 1 && tkPull.steps[0].body.source_info.source === "PULL_FROM_URL", "تيك توك: وضع PULL لو اتحط في الإعدادات");
  const tkNoVideo = await providerOf("tiktok", "oauth").plan(ctx({ access_token: "a" }, {}, { ...post, video_url: "" }));
  ok(!!tkNoVideo.error, "تيك توك من غير فيديو: بيقول السبب", tkNoVideo.error);

  const ytNoVideo = await providerOf("youtube", "google_oauth").plan(ctx({ client_id: "a", client_secret: "b", refresh_token: "c" }, {}, { ...post, video_url: "" }));
  ok(!!ytNoVideo.error && ytNoVideo.error.indexOf("فيديو") !== -1, "يوتيوب من غير فيديو: بيقول السبب", ytNoVideo.error);

  const fb = await providerOf("facebook", "page_token").plan(ctx({ page_id: "123", page_access_token: "tok" }, {}, post));
  ok(fb.steps[0].url.indexOf("/123/videos") !== -1, "فيسبوك: الفيديو بيروح على الصفحة الصح", fb.steps[0].url);
  ok(String(fb.steps[0].body).indexOf("tok") !== -1, "فيسبوك: التوكن في جسم الطلب");
  const fbText = await providerOf("facebook", "page_token").plan(ctx({ page_id: "123", page_access_token: "tok" }, {}, { ...post, video_url: "" }));
  ok(fbText.steps[0].url.indexOf("/123/feed") !== -1, "فيسبوك من غير فيديو: بوست على /feed");

  const wa = await providerOf("whatsapp", "meta_cloud").plan(ctx({ phone_number_id: "555", access_token: "t" }, { to: "201122826438", mode: "text" }, { title: "", caption: "تقرير" }));
  ok(wa.steps[0].url.indexOf("/555/messages") !== -1, "واتساب: بيروح على /messages");
  ok(wa.steps[0].body.to === "201122826438" && wa.steps[0].body.type === "text", "واتساب: نص للرقم الصح");
  const waTpl = await providerOf("whatsapp", "meta_cloud").plan(ctx({ phone_number_id: "555", access_token: "t" }, { to: "201122826438", mode: "template", template_name: "daily_report", template_lang: "ar" }, { title: "", caption: "تقرير" }));
  ok(waTpl.steps[0].body.type === "template" && waTpl.steps[0].body.template.name === "daily_report", "واتساب: وضع القالب");
  const waNoTo = await providerOf("whatsapp", "meta_cloud").plan(ctx({ phone_number_id: "555", access_token: "t" }, {}, { title: "", caption: "x" }));
  ok(!!waNoTo.error, "واتساب من غير رقم: بيقول السبب");

  const bs = await providerOf("bluesky", "app_password").plan(ctx({ identifier: "a.bsky.social", app_password: "p" }, {}, { title: "", caption: "x".repeat(400) }));
  ok(bs.steps.length === 2 && bs.steps[1].body.record.text.length === 290, "بلوسكاي: بيقص النص لـ٢٩٠ حرف");
}

console.log("\n[5] تنفيذ حقيقي (شبكة وهمية)");
{
  const json = stub({
    "com.atproto.server.createSession": { status: 200, body: { did: "did:plc:x", handle: "trial.bsky.social", accessJwt: "jwt" } },
    "com.atproto.repo.createRecord": { status: 200, body: { uri: "at://did:plc:x/app.bsky.feed.post/abc123" } },
  });
  const run = await providerOf("bluesky", "app_password").execute({ creds: { identifier: "trial.bsky.social", app_password: "p" }, meta: {}, post, live: true, json, bytes: async () => ({}) });
  ok(run.ok && run.detail.indexOf("bsky.app/profile/trial.bsky.social/post/abc123") !== -1, "بلوسكاي: رجّع رابط البوست", run.detail);

  const bad = stub({ "com.atproto.server.createSession": { status: 401, body: { message: "Invalid identifier or password" } } });
  const run2 = await providerOf("bluesky", "app_password").execute({ creds: { identifier: "x", app_password: "y" }, meta: {}, post, live: true, json: bad, bytes: async () => ({}) });
  ok(!run2.ok && run2.detail.indexOf("رفض") !== -1, "بلوسكاي: رفض الدخول بيظهر كفشل مش نجاح", run2.detail);
}

console.log("\n[6] المنشور والتقرير");
{
  const s = defaultSettings("t");
  s.post.media = ["https://cdn.example.com/a.mp4", "https://cdn.example.com/b.jpg"];
  const day1 = buildPost(s, "2026-12-29");
  const day2 = buildPost(s, "2026-12-30");
  ok(day1.post.caption.length > 0, "كابشن تلقائي موجود لما مفيش كابشن مكتوب");
  ok(day1.post.video_url !== day2.post.video_url, "الوسائط بتدور كل يوم", [day1.post.video_url, day2.post.video_url]);
  const picked = day1.post.video_url || day1.post.image_url;
  ok(/\.mp4$/.test(picked) ? day1.post.video_url === picked : day1.post.image_url === picked, "نوع الوسيط اتحدد صح (فيديو→video_url، صورة→image_url)", { v: day1.post.video_url, i: day1.post.image_url });

  const s2 = defaultSettings("t");
  s2.post.caption = "كابشني أنا {date}";
  const custom = buildPost(s2, "2026-12-29");
  ok(custom.post.caption === "كابشني أنا 2026-12-29", "الكابشن المكتوب بيتحترم والـ{date} بيتحوّل");

  const digest = await buildDigest({}, "tenant-x", s, [
    { platform: "youtube", provider: "google_oauth", status: "connected", metrics: { subscribers: 12, views: 900 }, account: "ch", meta: {}, label: "", last_error: "", keys: [], secrets_enc: "", created_at: "", updated_at: "", checked_at: "" },
    { platform: "tiktok", provider: "oauth", status: "error", metrics: {}, account: "", meta: {}, label: "", last_error: "", keys: [], secrets_enc: "", created_at: "", updated_at: "", checked_at: "" },
  ], "2026-12-29");
  ok(digest.indexOf("29/12/2026") !== -1, "التقرير فيه التاريخ");
  ok(digest.indexOf("مشتركين 12") !== -1, "التقرير فيه أرقام يوتيوب");
  ok(digest.indexOf("تيك توك: مش متصل") !== -1, "التقرير بيقول مين مش متصل");
}

console.log("\n" + (fail === 0 ? "كله تمام" : "فيه فشل") + " — نجح " + pass + " · فشل " + fail);
if (fail) process.exit(1);
