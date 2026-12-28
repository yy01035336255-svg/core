/* الأتمتة — Box: رفع من رابط، بحث، مشاركة، قراءة. توكن boxToken.
 ملاحظة: Box مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { fetchBlob, netError, apiError, pick, num, doFetchOf } from '../_lib.js';

var API = 'https://api.box.com/2.0';
var HINTS = { 401: 'توكن Box غلط أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية.', 404: 'الملف أو المجلد مش موجود.' };

var node = {
 id: 'box',
 group: 'إنتاجية',
 name: 'Box',
 icon: '🗃️',
 color: '#0061d5',
 description: 'يرفع ملف من رابط، يبحث، يعمل لينك مشاركة، أو يقرأ نص ملف (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [{ value: 'upload', label: 'رفع من رابط' }, { value: 'search', label: 'بحث' },
 { value: 'share', label: 'لينك مشاركة' }, { value: 'read', label: 'قراءة نص ملف' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'boxToken' },
 { key: 'fileUrl', label: 'رابط الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' } },
 { key: 'fileName', label: 'اسم الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' } },
 { key: 'folderId', label: 'معرّف المجلد', type: 'text', required: false, default: '0', showIf: { field: 'mode', equals: 'upload' }, help: '0 = الجذر.' },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'search' } },
 { key: 'fileId', label: 'معرّف الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', in: ['share', 'read'] } }
 ],

 subtitle: function (p) { return (p && p.mode === 'search' ? 'بحث: ' + (p.query || '') : (p && (p.fileName || p.fileId)) || 'Box'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'boxToken';
 var token = pick(secrets, [keyName, 'boxToken']);
 if (!token) return fail('توكن Box مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var mode = p.mode || 'search';

 if (mode === 'upload') {
 var url = template(p.fileUrl, scope).trim();
 var name = template(p.fileName, scope).trim();
 if (!url || !/^https?:\/\//i.test(url)) return fail('رابط الملف مطلوب ولازم يبدأ بـ http');
 if (!name) return fail('اسم الملف مطلوب');
 var got = await fetchBlob(ctx, url);
 if (!got.ok) return fail(got.error);
 var fd = new FormData();
 fd.append('attributes', JSON.stringify({ name: name, parent: { id: template(p.folderId || '0', scope).trim() || '0' } }));
 fd.append('file', got.blob, name);
 var f = doFetchOf(ctx);
 if (!f) return fail('طلب الشبكة غير متاح في بيئة التشغيل');
 var res;
 try {
 res = await f('https://upload.box.com/api/2.0/files/content', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: fd });
 } catch (e) {
 return fail(netError('فشل الاتصال بـ Box', 'Box'));
 }
 var text = await res.text();
 var body = parseJson(text).value;
 if (!res.ok) return apiError('Box', res, body, secrets, HINTS);
 var entry = (body && body.entries && body.entries[0]) || {};
 return ok({ uploaded: true, id: entry.id || null, name: entry.name || name, size: entry.size || got.blob.size, keyMasked: maskSecret(token) });
 }

 if (mode === 'search') {
 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var sres = await httpCall(ctx, { url: API + '/search?query=' + encodeURIComponent(q) + '&limit=' + Math.min(50, Math.max(1, num(p.maxResults, 10))) +
 '&type=file', method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Box'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('Box', sres, sbody, secrets, HINTS);
 var entries = (sbody && sbody.entries) || [];
 return ok({ query: q, count: entries.length, files: entries.map(function (e) {
 return { id: e.id, name: e.name, size: e.size, modified: e.modified_at };
 }) });
 }

 var id = template(p.fileId, scope).trim();
 if (!id) return fail('معرّف الملف مطلوب');

 if (mode === 'share') {
 var sh = await httpCall(ctx, { url: API + '/files/' + encodeURIComponent(id), method: 'PUT',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify({ shared_link: { access: 'open' } }), timeoutMs: 30000 });
 if (sh.error) return fail(netError(scrub(sh.error, secrets), 'Box'));
 var shb = parseJson(sh.text).value;
 if (!sh.ok) return apiError('Box', sh, shb, secrets, HINTS);
 return ok({ shared: true, id: id, url: (shb && shb.shared_link && shb.shared_link.url) || null, keyMasked: maskSecret(token) });
 }

 var rres = await httpCall(ctx, { url: API + '/files/' + encodeURIComponent(id) + '/content', method: 'GET',
 headers: { Authorization: 'Bearer ' + token }, timeoutMs: 60000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Box'));
 if (!rres.ok) return apiError('Box', rres, parseJson(rres.text).value, secrets, HINTS);
 var t = String(rres.text || '');
 var cut = t.length > 20000;
 return ok({ id: id, text: cut ? t.slice(0, 20000) + '…' : t, truncated: cut });
 }
};

export default node;
