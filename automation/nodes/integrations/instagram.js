/* الأتمتة — تكامل Instagram (صورة / ريلز) عبر Instagram Graph API
 خطوتين: إنشاء حاوية (media) وبعدها نشر (media_publish).
 التوكن من ctx.secrets (instagramToken، أو facebookToken).
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var V = 'v21.0';

function igError(res, body, secrets, stage) {
 var e = (body && body.error) || {};
 var msg = e.message || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى، جدّده.';
 else if (e.code === 4 || e.code === 17 || e.code === 32) hint = ' — تجاوزت حد النشر في إنستجرام، جرّب بعد شوية.';
 else if (e.code === 9007) hint = ' — الحساب لازم يكون Business أو Creator ومربوط بصفحة فيسبوك.';
 else if (/media/i.test(msg) && stage === 'publish') hint = ' — الحاوية لسه بتتجهز، جرّب تاني بعد شوية.';
 return fail(scrub('إنستجرام رفض الطلب: ' + msg + hint, secrets), { status: res.status, code: e.code || null, stage: stage });
}

function sleep(ctx, ms) {
 if (ctx && typeof ctx.sleep === 'function') return ctx.sleep(ms);
 return new Promise(function (r) { setTimeout(r, ms); });
}

var node = {
 id: 'instagram',
 group: 'سوشيال ميديا',
 name: 'إنستجرام',
 icon: '📸',
 color: '#e1306c',
 description: 'ينشر صورة أو ريلز على حساب إنستجرام للأعمال.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'نوع المنشور', type: 'select', required: true, default: 'image',
 options: [{ value: 'image', label: 'صورة' }, { value: 'reel', label: 'ريلز (فيديو)' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'instagramToken',
 help: 'لو مفيش، بيستخدم facebookToken.' },
 { key: 'igUserId', label: 'معرّف حساب إنستجرام', type: 'text', required: true, default: '',
 help: 'IG Business account id (مش اسم المستخدم).' },
 { key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'image' }, help: 'JPG — رابط مباشر.' },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'reel' }, help: 'MP4 — رابط مباشر.' },
 { key: 'caption', label: 'الكابشن', type: 'code', required: false, default: '{{input}}' },
 { key: 'shareToFeed', label: 'يظهر في الفيد', type: 'boolean', required: false, default: true,
 showIf: { field: 'mode', equals: 'reel' } },
 { key: 'waitSeconds', label: 'أقصى انتظار لمعالجة الفيديو (ثانية)', type: 'number', required: false, default: 60,
 showIf: { field: 'mode', equals: 'reel' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'reel' ? 'ريلز' : 'صورة') + ' → ' + (p && p.igUserId ? p.igUserId : 'إنستجرام'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'instagramToken';
 var token = secrets[keyName] || secrets.instagramToken || secrets.facebookToken || '';
 if (!token) return fail('توكن إنستجرام مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.igUserId) return fail('معرّف حساب إنستجرام مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var igId = String(p.igUserId).trim();
 var caption = template(p.caption || '', scope);
 var base = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(igId);
 var form = { access_token: token };

 if (p.mode === 'reel') {
 var videoUrl = template(p.videoUrl, scope).trim();
 if (!videoUrl) return fail('رابط الفيديو مطلوب');
 form.media_type = 'REELS';
 form.video_url = videoUrl;
 form.share_to_feed = p.shareToFeed === false ? 'false' : 'true';
 } else {
 var imageUrl = template(p.imageUrl, scope).trim();
 if (!imageUrl) return fail('رابط الصورة مطلوب');
 form.image_url = imageUrl;
 }
 if (String(caption || '').trim()) form.caption = caption;

 var createRes = await httpCall(ctx, { url: base + '/media', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
 body: Object.keys(form).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(form[k]); }).join('&'),
 timeoutMs: 60000 });
 if (createRes.error) return fail(scrub(createRes.error, secrets));
 var createBody = parseJson(createRes.text).value;
 if (!createRes.ok || (createBody && createBody.error)) return igError(createRes, createBody, secrets, 'create');
 var creationId = createBody && createBody.id;
 if (!creationId) return fail('إنستجرام ماردّش بمعرّف الحاوية — جرّب تاني');

 /* الريلز محتاجة استنى لحد ما المعالجة تخلص */
 if (p.mode === 'reel') {
 var limit = Math.max(10, Math.min(300, Number(p.waitSeconds) || 60));
 var waited = 0;
 var finished = false;
 while (waited < limit) {
 await sleep(ctx, 3000);
 waited += 3;
 var stRes = await httpCall(ctx, { url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(creationId) +
 '?fields=status_code,status&access_token=' + encodeURIComponent(token), method: 'GET', timeoutMs: 20000 });
 if (stRes.error) return fail(scrub(stRes.error, secrets));
 var stBody = parseJson(stRes.text).value || {};
 var code = stBody.status_code || '';
 if (code === 'FINISHED') { finished = true; break; }
 if (code === 'ERROR') return fail(scrub('إنستجرام مش قادر يعالج الفيديو: ' + (stBody.status || 'خطأ'), secrets));
 }
 if (!finished) return fail('الفيديو لسه بيتعالج عند إنستجرام — استنى دقيقة وجرّب تاني (الحاوية: ' + creationId + ')');
 }

 var pubRes = await httpCall(ctx, { url: base + '/media_publish', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
 body: 'creation_id=' + encodeURIComponent(creationId) + '&access_token=' + encodeURIComponent(token),
 timeoutMs: 60000 });
 if (pubRes.error) return fail(scrub(pubRes.error, secrets));
 var pubBody = parseJson(pubRes.text).value;
 if (!pubRes.ok || (pubBody && pubBody.error)) return igError(pubRes, pubBody, secrets, 'publish');

 return ok({ published: true, mode: p.mode || 'image', mediaId: (pubBody && pubBody.id) || null,
 creationId: creationId, igUserId: igId, keyMasked: maskSecret(token) });
 }
};

export default node;
