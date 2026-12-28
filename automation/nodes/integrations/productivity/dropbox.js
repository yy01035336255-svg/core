/* الأتمتة — Dropbox: رفع من رابط، بحث، مشاركة، قراءة. توكن dropboxToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num, sleep } from '../_lib.js';

var API = 'https://api.dropboxapi.com/2';
var HINTS = { 401: 'توكن Dropbox غلط أو انتهى — جدّده من إعدادات اللوحة.', 409: 'المسار مش موجود أو فيه تعارض في الاسم.' };

var node = {
 id: 'dropbox',
 group: 'إنتاجية',
 name: 'Dropbox',
 icon: '📦',
 color: '#0061ff',
 description: 'يرفع ملف من رابط، يبحث، يعمل لينك مشاركة، أو يقرأ نص ملف.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [{ value: 'upload', label: 'رفع من رابط' }, { value: 'search', label: 'بحث' },
 { value: 'share', label: 'لينك مشاركة' }, { value: 'read', label: 'قراءة نص ملف' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'dropboxToken' },
 { key: 'fileUrl', label: 'رابط الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' } },
 { key: 'path', label: 'المسار في دروببوكس', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'upload' },
 placeholder: '/ملفات/تقرير.pdf' },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'search' } },
 { key: 'maxResults', label: 'عدد النتائج', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'search' } },
 { key: 'filePath', label: 'مسار الملف', type: 'text', required: true, default: '', showIf: { field: 'mode', in: ['share', 'read'] } }
 ],

 subtitle: function (p) { return (p && p.mode === 'search' ? 'بحث: ' + (p.query || '') : (p && (p.path || p.filePath)) || 'Dropbox'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'dropboxToken';
 var token = pick(secrets, [keyName, 'dropboxToken']);
 if (!token) return fail('توكن Dropbox مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'search';

 if (mode === 'upload') {
 var url = template(p.fileUrl, scope).trim();
 var path = template(p.path, scope).trim();
 if (!url || !/^https?:\/\//i.test(url)) return fail('رابط الملف مطلوب ولازم يبدأ بـ http');
 if (!path) return fail('مسار الملف في دروببوكس مطلوب');
 var res = await httpCall(ctx, { url: API + '/files/save_url', method: 'POST', headers: headers,
 body: JSON.stringify({ path: path, url: url }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Dropbox'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Dropbox', res, body, secrets, HINTS);
 if (body && body['.tag'] === 'async_job_id') {
 var job = body.async_job_id;
 for (var i = 0; i < 10; i++) {
 await sleep(ctx, 1500);
 var st = await httpCall(ctx, { url: API + '/files/save_url/check_job_status', method: 'POST', headers: headers,
 body: JSON.stringify({ async_job_id: job }), timeoutMs: 20000 });
 var sb = parseJson(st.text).value;
 if (sb && sb['.tag'] === 'complete') { body = sb; break; }
 if (sb && sb['.tag'] === 'failed') return fail('دروببوكس مش قادر ينزّل الرابط ده — جرّب رابط تاني');
 }
 }
 return ok({ uploaded: true, path: path, source: url, result: (body && body['.tag']) || 'complete', keyMasked: maskSecret(token) });
 }

 if (mode === 'search') {
 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var sres = await httpCall(ctx, { url: API + '/files/search_v2', method: 'POST', headers: headers,
 body: JSON.stringify({ query: q, options: { max_results: Math.min(50, Math.max(1, num(p.maxResults, 10))), file_status: 'active' } }),
 timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Dropbox'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('Dropbox', sres, sbody, secrets, HINTS);
 var matches = (sbody && sbody.matches) || [];
 return ok({ query: q, count: matches.length, files: matches.map(function (m) {
 var md = (m.metadata && m.metadata.metadata) || {};
 return { name: md.name || '', path: md.path_display || '', type: (m.metadata && m.metadata['.tag']) || '' };
 }) });
 }

 var target = template(p.filePath, scope).trim();
 if (!target) return fail('مسار الملف مطلوب');

 if (mode === 'share') {
 var sh = await httpCall(ctx, { url: API + '/sharing/create_shared_link_with_settings', method: 'POST', headers: headers,
 body: JSON.stringify({ path: target, settings: { access: 'viewer', audience: 'public' } }), timeoutMs: 30000 });
 if (sh.error) return fail(netError(scrub(sh.error, secrets), 'Dropbox'));
 var shb = parseJson(sh.text).value;
 if (!sh.ok) return apiError('Dropbox', sh, shb, secrets, HINTS);
 return ok({ shared: true, path: target, url: (shb && shb.url) || null, keyMasked: maskSecret(token) });
 }

 var rres = await httpCall(ctx, { url: 'https://content.dropboxapi.com/2/files/download', method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Dropbox-API-Arg': JSON.stringify({ path: target }) }, timeoutMs: 60000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Dropbox'));
 if (!rres.ok) return apiError('Dropbox', rres, parseJson(rres.text).value, secrets, HINTS);
 var text = String(rres.text || '');
 var cut = text.length > 20000;
 return ok({ path: target, text: cut ? text.slice(0, 20000) + '…' : text, truncated: cut });
 }
};

export default node;
