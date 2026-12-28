/* الأتمتة — Pinterest: بين
 بينشر بين (صورة) على لوحة Pinterest. التوكن من ctx.secrets (pinterestToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function pinError(res, body, secrets) {
 var msg = (body && (body.message || body.error)) || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (res.status === 401) hint = ' — التوكن انتهى، جدّده.';
 else if (res.status === 403) hint = ' — التوكن مش معاه صلاحية pins:write.';
 else if (res.status === 404) hint = ' — اللوحة مش موجودة — راجع boardId.';
 else if (res.status === 429) hint = ' — تجاوزت حد Pinterest، استنى شوية.';
 return fail(scrub('Pinterest رفض البين: ' + msg + hint, secrets), { status: res.status });
}

var node = {
 id: 'pinterest',
 group: 'سوشيال ميديا',
 name: 'بينترست (Pinterest)',
 icon: '📌',
 color: '#e60023',
 description: 'ينشر بين صورة على لوحة Pinterest.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'pinterestToken',
 help: 'Access token بصلاحية pins:write و boards:read.' },
 { key: 'boardId', label: 'معرّف اللوحة', type: 'text', required: true, default: '' },
 { key: 'imageUrl', label: 'رابط الصورة', type: 'text', required: true, default: '',
 help: 'JPEG أو PNG مباشر.' },
 { key: 'title', label: 'العنوان', type: 'text', required: false, default: '', help: 'الحد ١٠٠ حرف.' },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '{{input}}' },
 { key: 'link', label: 'رابط عند الضغط', type: 'text', required: false, default: '' }
 ],

 subtitle: function (p) { return 'بين → لوحة ' + (p && p.boardId ? p.boardId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'pinterestToken';
 var token = secrets[keyName] || secrets.pinterestToken || '';
 if (!token) return fail('توكن Pinterest مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 if (!p.boardId) return fail('معرّف اللوحة مطلوب');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var imageUrl = String(template(p.imageUrl, scope) || '').trim();
 if (!/^https?:\/\//i.test(imageUrl)) return fail('رابط الصورة مطلوب ولازم يبدأ بـ http(s)');

 var payload = {
 board_id: String(p.boardId),
 media_source: { source_type: 'image_url', url: imageUrl }
 };
 if (p.title) payload.title = String(template(p.title, scope)).slice(0, 100);
 if (p.description) payload.description = String(template(p.description, scope)).slice(0, 800);
 if (p.link) payload.link = String(template(p.link, scope));

 var res = await httpCall(ctx, {
 url: 'https://api.pinterest.com/v5/pins', method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok) return pinError(res, body, secrets);

 return ok({
 published: true, pinId: (body && body.id) || null,
 boardId: String(p.boardId),
 url: body && body.id ? 'https://www.pinterest.com/pin/' + body.id : null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
