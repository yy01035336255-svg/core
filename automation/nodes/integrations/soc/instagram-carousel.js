/* الأتمتة — Instagram: ألبوم (Carousel)
 بينشر ألبوم من ٢ لـ ١٠ صور أو فيديوهات على إنستجرام للأعمال.
 التوكن من ctx.secrets (instagramToken أو facebookToken). المفتاح عمره ما يظهر في أي ناتج.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var V = 'v21.0';

function igError(res, body, secrets, stage) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (e.code === 190) hint = ' — التوكن انتهى، جدّده.';
 else if (e.code === 4 || e.code === 17 || e.code === 32) hint = ' — تجاوزت حد النشر، جرّب بعد شوية.';
 else if (e.code === 9007) hint = ' — الحساب لازم Business أو Creator ومربوط بصفحة.';
 else if (e.code === 100) hint = ' — عدد العناصر لازم بين ٢ و١٠، وكل عنصر رابط مباشر.';
 return fail(scrub('إنستجرام رفض الألبوم: ' + msg + hint, secrets), { status: res.status, code: e.code || null, stage: stage });
}

function sleep(ctx, ms) {
 if (ctx && typeof ctx.sleep === 'function') return ctx.sleep(ms);
 return new Promise(function (r) { setTimeout(r, ms); });
}

function listFrom(v) {
 if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
 if (typeof v === 'string' && v.trim()) {
 var t = v.trim();
 if (t.charAt(0) === '[') {
 var j = parseJson(t);
 if (j.ok && Array.isArray(j.value)) return j.value.map(function (x) { return String(x).trim(); }).filter(Boolean);
 }
 return t.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
 }
 return [];
}

var node = {
 id: 'instagram-carousel',
 group: 'سوشيال ميديا',
 name: 'إنستجرام — ألبوم',
 icon: '🖼️',
 color: '#c13584',
 description: 'ينشر ألبوم من ٢ لـ ١٠ صور أو فيديوهات على إنستجرام للأعمال.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'instagramToken',
 help: 'لو مفيش، بيستخدم facebookToken.' },
 { key: 'igUserId', label: 'معرّف حساب إنستجرام', type: 'text', required: true, default: '' },
 { key: 'items', label: 'روابط العناصر', type: 'code', required: true, default: '',
 help: 'كل رابط في سطر (٢ لـ ١٠) — صور JPG أو فيديوهات MP4 مباشرة.' },
 { key: 'videoItems', label: 'فيها فيديو؟', type: 'boolean', required: false, default: false,
 help: 'لو فيه أي فيديو في العناصر خلّيها مفعّلة.' },
 { key: 'caption', label: 'الكابشن', type: 'code', required: false, default: '{{input}}' },
 { key: 'waitSeconds', label: 'أقصى انتظار للمعالجة (ثانية)', type: 'number', required: false, default: 90 }
 ],

 subtitle: function (p) { return 'ألبوم → ' + (p && p.igUserId ? p.igUserId : 'إنستجرام'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'instagramToken';
 var token = secrets[keyName] || secrets.instagramToken || secrets.facebookToken || '';
 if (!token) return fail('توكن إنستجرام مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.igUserId) return fail('معرّف حساب إنستجرام مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var items = listFrom(template(p.items || '', scope));
 if (items.length < 2) return fail('الألبوم محتاج عنصرين على الأقل — حط كل رابط في سطر');
 if (items.length > 10) return fail('إنستجرام بيسمح بـ ١٠ عناصر كتير كده');
 for (var i = 0; i < items.length; i++) {
 if (!/^https?:\/\//i.test(items[i])) return fail('العنصر رقم ' + (i + 1) + ' مش رابط مباشر يبدأ بـ http(s)');
 }

 var base = 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(String(p.igUserId));
 var isVideo = !!p.videoItems || items.some(function (u) { return /\.(mp4|mov|m4v)(\?|$)/i.test(u); });
 var children = [];

 for (var k = 0; k < items.length; k++) {
 var form = new URLSearchParams();
 form.set('is_carousel_item', 'true');
 if (isVideo) form.set('media_type', 'VIDEO');
 form.set(isVideo ? 'video_url' : 'image_url', items[k]);
 var r = await httpCall(ctx, {
 url: base + '/media', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: form.toString(), timeoutMs: 45000
 });
 if (r.error) return fail(scrub(r.error, secrets));
 var rb = parseJson(r.text).value;
 if (!r.ok || (rb && rb.error) || !rb || !rb.id) return igError(r, rb, secrets, 'item ' + (k + 1));
 children.push(rb.id);
 }

 var cForm = new URLSearchParams();
 cForm.set('media_type', 'CAROUSEL');
 cForm.set('children', children.join(','));
 var caption = String(template(p.caption || '', scope) || '');
 if (caption.trim()) cForm.set('caption', caption.slice(0, 2200));
 var cRes = await httpCall(ctx, {
 url: base + '/media', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: cForm.toString(), timeoutMs: 45000
 });
 if (cRes.error) return fail(scrub(cRes.error, secrets));
 var cBody = parseJson(cRes.text).value;
 if (!cRes.ok || (cBody && cBody.error) || !cBody || !cBody.id) return igError(cRes, cBody, secrets, 'carousel');
 var creationId = cBody.id;

 var maxWait = Math.max(0, Math.min(300, Number(p.waitSeconds) || 90));
 var waited = 0;
 while (waited < maxWait) {
 await sleep(ctx, 5000);
 waited += 5;
 var st = await httpCall(ctx, {
 url: 'https://graph.facebook.com/' + V + '/' + encodeURIComponent(creationId) + '?fields=status_code',
 method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 20000
 });
 var sb = parseJson(st.text).value;
 var status = sb && sb.status_code;
 if (status === 'FINISHED' || status === 'PUBLISHED') break;
 if (status === 'ERROR') return fail('إنستجرام مقدرش يعالج الألبوم — راجع الروابط.', { creationId: creationId });
 }

 var pub = await httpCall(ctx, {
 url: base + '/media_publish', method: 'POST',
 headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
 body: 'creation_id=' + encodeURIComponent(creationId), timeoutMs: 45000
 });
 if (pub.error) return fail(scrub(pub.error, secrets));
 var pb = parseJson(pub.text).value;
 if (!pub.ok || (pb && pb.error) || !pb || !pb.id) return igError(pub, pb, secrets, 'publish');

 return ok({
 published: true, mediaId: pb.id, kind: 'carousel', items: children.length,
 igUserId: String(p.igUserId), waitedSeconds: waited,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
