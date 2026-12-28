/* الأتمتة — Snapchat (Marketing API)
 بيرفع صورة أو فيديو كوسيط إعلاني على Snapchat، واختياريًا يعمل Creative.
 التوكن من ctx.secrets (snapchatToken). المفتاح عمره ما يظهر في أي ناتج.
 ملاحظة: Snapchat ماعندهاش نشر عضوي بالـ API — ده مسار الإعلانات الرسمي.
 مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://adsapi.snapchat.com/v1';

function scError(res, body, secrets) {
 var reqStatus = body && body.request_status;
 var msg = (reqStatus && reqStatus.reason) || (body && (body.message || body.error)) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن غلط أو انتهى.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية snapchat-marketing-api.';
 else if (res.status === 404) hint = ' — معرّف حساب الإعلانات غلط.';
 return fail(scrub('Snapchat رفض الطلب: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'snapchat',
 group: 'سوشيال ميديا',
 name: 'سناب شات (Snapchat)',
 icon: '👻',
 color: '#fffc00',
 description: 'بيرفع صورة أو فيديو كوسيط إعلاني على Snapchat، واختياريًا يعمل Creative.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'snapchatToken',
 help: 'Marketing API token من Snapchat Business.' },
 { key: 'adAccountId', label: 'معرّف حساب الإعلانات', type: 'text', required: true, default: '' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'media',
 options: [
 { value: 'media', label: 'رفع وسيط بس' },
 { value: 'creative', label: 'وسيط + Creative' }
 ] },
 { key: 'mediaType', label: 'نوع الوسيط', type: 'select', required: true, default: 'IMAGE',
 options: [{ value: 'IMAGE', label: 'صورة' }, { value: 'VIDEO', label: 'فيديو' }] },
 { key: 'mediaUrl', label: 'رابط الوسيط', type: 'text', required: true, default: '', help: 'رابط مباشر قابل للتحميل.' },
 { key: 'name', label: 'اسم الوسيط', type: 'text', required: true, default: 'automation-media' },
 { key: 'headline', label: 'عنوان الإعلان', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'creative' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'creative' ? 'وسيط + Creative' : 'وسيط') + ' → Snapchat'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'snapchatToken';
 var token = secrets[keyName] || secrets.snapchatToken || '';
 if (!token) return fail('توكن Snapchat مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.adAccountId) return fail('معرّف حساب الإعلانات مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var mediaUrl = String(template(p.mediaUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(mediaUrl)) return fail('رابط الوسيط مطلوب ولازم يبدأ بـ http(s)');

 var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
 var acct = encodeURIComponent(String(p.adAccountId));

 var up = await httpCall(ctx, {
 url: API + '/adaccounts/' + acct + '/media', method: 'POST', headers: headers,
 body: JSON.stringify({
 media: [{
 name: String(p.name || 'automation-media').slice(0, 100),
 type: p.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE',
 download_link: mediaUrl
 }]
 }), timeoutMs: 60000
 });
 if (up.error) return fail(scrub(up.error, secrets));
 var ub = parseJson(up.text).value;
 if (!up.ok) return scError(up, ub, secrets);
 var first = (ub && ub.media && ub.media[0]) || {};
 if (first.sub_request_status && first.sub_request_status !== 'SUCCESS') {
 return fail(scrub('Snapchat رفض الوسيط: ' + (first.sub_request_status_message || first.sub_request_status), secrets), { mediaId: first.media && first.media.id });
 }
 var mediaId = (first.media && first.media.id) || null;
 if (!mediaId) return fail('Snapchat مرجّعش معرّف الوسيط — جرّب تاني');

 var creativeId = null;
 if (p.mode === 'creative') {
 var cr = await httpCall(ctx, {
 url: API + '/adaccounts/' + acct + '/creatives', method: 'POST', headers: headers,
 body: JSON.stringify({
 creatives: [{
 name: String(p.name || 'automation') + ' creative',
 ad_account_id: String(p.adAccountId),
 type: 'SNAP_AD',
 headline: String(p.headline || p.name || 'إعلان'),
 branding_type: 'BRAND_LOGO',
 shareable: true,
 top_snap_media_id: mediaId
 }]
 }), timeoutMs: 45000
 });
 if (cr.error) return fail(scrub(cr.error, secrets), { mediaId: mediaId });
 var cb = parseJson(cr.text).value;
 if (!cr.ok) {
 var e = scError(cr, cb, secrets);
 return fail(e.error, { mediaId: mediaId });
 }
 creativeId = (cb && cb.creatives && cb.creatives[0] && cb.creatives[0].creatives && cb.creatives[0].creatives[0].id)
 || (cb && cb.creatives && cb.creatives[0] && cb.creatives[0].id) || null;
 }

 return ok({
 uploaded: true, mediaId: mediaId, creativeId: creativeId,
 mediaType: p.mediaType || 'IMAGE', adAccountId: String(p.adAccountId),
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
