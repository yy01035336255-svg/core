/* الأتمتة — OneDrive (Microsoft Graph): رفع من رابط، بحث، مشاركة، قراءة. توكن onedriveToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { fetchBlob, netError, apiError, pick, num } from '../_lib.js';

var API = 'https://graph.microsoft.com/v1.0/me/drive';
var HINTS = { 401: 'توكن مايكروسوفت غلط أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية Files.', 404: 'الملف أو المسار مش موجود.' };

var node = {
 id: 'onedrive',
 group: 'إنتاجية',
 name: 'OneDrive',
 icon: '☁️',
 color: '#0078d4',
 description: 'يرفع ملف من رابط، يبحث، يعمل لينك مشاركة، أو يقرأ نص ملف.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [{ value: 'upload', label: 'رفع من رابط' }, { value: 'search', label: 'بحث' },
 { value: 'share', label: 'لينك مشاركة' }, { value: 'read', label: 'قراءة نص ملف' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'onedriveToken' },
 { key: 'fileUrl', label: 'رابط الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' } },
 { key: 'path', label: 'المسار في OneDrive', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' },
 placeholder: 'ملفات/تقرير.pdf', help: 'من غير سلاش في الأول.' },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'search' } },
 { key: 'itemId', label: 'معرّف العنصر', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'share' } },
 { key: 'filePath', label: 'مسار الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'read' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'search' ? 'بحث: ' + (p.query || '') : (p && (p.path || p.filePath)) || 'OneDrive'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'onedriveToken';
 var token = pick(secrets, [keyName, 'onedriveToken']);
 if (!token) return fail('توكن مايكروسوفت مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };
 var mode = p.mode || 'search';

 if (mode === 'upload') {
 var url = template(p.fileUrl, scope).trim();
 var path = template(p.path, scope).trim().replace(/^\/+/, '');
 if (!url || !/^https?:\/\//i.test(url)) return fail('رابط الملف مطلوب ولازم يبدأ بـ http');
 if (!path) return fail('المسار مطلوب');
 var got = await fetchBlob(ctx, url);
 if (!got.ok) return fail(got.error);
 if (got.blob.size > 4 * 1024 * 1024) return fail('الملف أكبر من 4 ميجا — OneDrive بيحتاج رفع بالجلسات للحجم ده');
 var put = await httpCall(ctx, { url: API + '/root:/' + encodeURI(path) + ':/content', method: 'PUT',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': got.blob.type || 'application/octet-stream' },
 body: got.blob, timeoutMs: 300000 });
 if (put.error) return fail(netError(scrub(put.error, secrets), 'OneDrive'));
 var pbody = parseJson(put.text).value;
 if (!put.ok) return apiError('OneDrive', put, pbody, secrets, HINTS);
 return ok({ uploaded: true, id: (pbody && pbody.id) || null, name: (pbody && pbody.name) || path,
 size: (pbody && pbody.size) || got.blob.size, link: (pbody && pbody.webUrl) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'search') {
 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var sres = await httpCall(ctx, { url: API + "/root/search(q='" + encodeURIComponent(q) + "')?$top=" + Math.min(50, Math.max(1, num(p.maxResults, 10))) +
 '&$select=id,name,webUrl,size,lastModifiedDateTime', method: 'GET', headers: auth, timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'OneDrive'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('OneDrive', sres, sbody, secrets, HINTS);
 var files = (sbody && sbody.value) || [];
 return ok({ query: q, count: files.length, files: files.map(function (f) {
 return { id: f.id, name: f.name, link: f.webUrl, size: f.size, modified: f.lastModifiedDateTime };
 }) });
 }

 if (mode === 'share') {
 var itemId = template(p.itemId, scope).trim();
 if (!itemId) return fail('معرّف العنصر مطلوب');
 var sh = await httpCall(ctx, { url: API + '/items/' + encodeURIComponent(itemId) + '/createLink', method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify({ type: 'view', scope: 'anonymous' }), timeoutMs: 30000 });
 if (sh.error) return fail(netError(scrub(sh.error, secrets), 'OneDrive'));
 var shb = parseJson(sh.text).value;
 if (!sh.ok) return apiError('OneDrive', sh, shb, secrets, HINTS);
 return ok({ shared: true, id: itemId, url: (shb && shb.link && shb.link.webUrl) || null, keyMasked: maskSecret(token) });
 }

 var path2 = template(p.filePath, scope).trim().replace(/^\/+/, '');
 if (!path2) return fail('مسار الملف مطلوب');
 var rres = await httpCall(ctx, { url: API + '/root:/' + encodeURI(path2) + ':/content', method: 'GET', headers: auth, timeoutMs: 60000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'OneDrive'));
 if (!rres.ok) return apiError('OneDrive', rres, parseJson(rres.text).value, secrets, HINTS);
 var text = String(rres.text || '');
 var cut = text.length > 20000;
 return ok({ path: path2, text: cut ? text.slice(0, 20000) + '…' : text, truncated: cut });
 }
};

export default node;
