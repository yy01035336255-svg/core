/* الأتمتة — Google Drive: رفع ملف، بحث، قراءة، مشاركة. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { fetchBlob, headerOf, netError, apiError, pick, num } from '../_lib.js';

var API = 'https://www.googleapis.com/drive/v3/files';
var UP = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,webViewLink';

var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على Drive.', 404: 'الملف مش موجود — راجع المعرّف.', 429: 'تجاوزت حد طلبات Google.' };

var node = {
 id: 'drive',
 group: 'إنتاجية',
 name: 'Google Drive',
 icon: '🗄️',
 color: '#0f9d58',
 description: 'يرفع ملف من رابط، يبحث، يقرأ نص، أو يشارك ملف على Drive.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [
 { value: 'upload', label: 'رفع ملف من رابط' },
 { value: 'search', label: 'بحث' },
 { value: 'read', label: 'قراءة ملف' },
 { value: 'share', label: 'مشاركة' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'fileUrl', label: 'رابط الملف', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'upload' }, help: 'رابط مباشر؛ الدريڤ بياخد نسخة منه.' },
 { key: 'fileName', label: 'اسم الملف في الدريڤ', type: 'text', required: false, default: '' },
 { key: 'folderId', label: 'مجلد (اختياري)', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'upload' }, help: 'معرّف المجلد لو عايزه جواه.' },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'search' }, help: 'اسم الملف. لو كتبت شرط كامل زي name contains "تقرير" بيتنفذ زي ما هو.' },
 { key: 'pageSize', label: 'عدد النتائج', type: 'number', required: false, default: 10,
 showIf: { field: 'mode', equals: 'search' } },
 { key: 'fileId', label: 'معرّف الملف', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['read', 'share'] }, help: 'الجزء اللي بين /d/ و /view في الرابط.' },
 { key: 'role', label: 'الصلاحية', type: 'select', required: false, default: 'reader',
 showIf: { field: 'mode', equals: 'share' },
 options: [{ value: 'reader', label: 'قراءة' }, { value: 'commenter', label: 'تعليق' }, { value: 'writer', label: 'تعديل' }] },
 { key: 'shareType', label: 'المشاركة مع', type: 'select', required: false, default: 'anyone',
 showIf: { field: 'mode', equals: 'share' },
 options: [{ value: 'anyone', label: 'أي حد عنده الرابط' }, { value: 'user', label: 'شخص بالإيميل' }] },
 { key: 'email', label: 'إيميل الشخص', type: 'text', required: true, default: '',
 showIf: { field: 'shareType', equals: 'user' } }
 ],

 subtitle: function (p) {
 var m = { upload: 'رفع', search: 'بحث', read: 'قراءة', share: 'مشاركة' };
 return (m[(p && p.mode) || 'search'] || 'Drive') + ((p && p.query) ? ': ' + String(p.query).slice(0, 25) : '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };
 var mode = p.mode || 'search';

 if (mode === 'upload') {
 var url = template(p.fileUrl, scope).trim();
 if (!url || !/^https?:\/\//i.test(url)) return fail('رابط الملف مطلوب ولازم يبدأ بـ http');
 var got = await fetchBlob(ctx, url);
 if (!got.ok) return fail(got.error);
 var name = template(p.fileName || '', scope).trim() || 'ملف ' + new Date().toISOString().slice(0, 10);
 var meta = { name: name };
 var folder = template(p.folderId || '', scope).trim();
 if (folder) meta.parents = [folder];
 var init = await httpCall(ctx, { url: UP, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8',
 'X-Upload-Content-Type': got.blob.type || 'application/octet-stream' },
 body: JSON.stringify(meta), timeoutMs: 30000 });
 if (init.error) return fail(netError(scrub(init.error, secrets), 'Google Drive'));
 var ibody = parseJson(init.text).value;
 if (!init.ok) return apiError('Drive', init, ibody, secrets, HINTS);
 var location = headerOf(init.headers, 'location');
 if (!location) return fail('الدريڤ ماردّش برابط الرفع — جرّب تاني');
 var put = await httpCall(ctx, { url: location, method: 'PUT',
 headers: { 'Content-Type': got.blob.type || 'application/octet-stream' }, body: got.blob, timeoutMs: 900000 });
 if (put.error) return fail(netError(scrub(put.error, secrets), 'Google Drive'));
 var pbody = parseJson(put.text).value;
 if (!put.ok) return apiError('Drive', put, pbody, secrets, HINTS);
 return ok({ uploaded: true, id: (pbody && pbody.id) || null, name: (pbody && pbody.name) || name,
 bytes: got.blob.size, link: (pbody && pbody.webViewLink) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'search') {
 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var qq = /(contains|^name\s*=|trashed|mimeType|fullText)/i.test(q) ? q : "name contains '" + q.replace(/'/g, "\\'") + "' and trashed = false";
 var listUrl = API + '?q=' + encodeURIComponent(qq) + '&pageSize=' + Math.min(50, Math.max(1, num(p.pageSize, 10))) +
 '&fields=files(id,name,mimeType,webViewLink,modifiedTime,size)&orderBy=modifiedTime desc';
 var res = await httpCall(ctx, { url: listUrl, method: 'GET', headers: auth, timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google Drive'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Drive', res, body, secrets, HINTS);
 var files = (body && body.files) || [];
 return ok({ count: files.length, query: qq, files: files.map(function (f) {
 return { id: f.id, name: f.name, mimeType: f.mimeType, link: f.webViewLink, modified: f.modifiedTime, size: f.size || null };
 }) });
 }

 var fileId = template(p.fileId, scope).trim();
 if (!fileId) return fail('معرّف الملف مطلوب');

 if (mode === 'share') {
 var who = p.shareType || 'anyone';
 var payload = { role: p.role || 'reader', type: who === 'user' ? 'user' : 'anyone' };
 if (who === 'user') {
 var email = template(p.email || '', scope).trim();
 if (!email || email.indexOf('@') === -1) return fail('إيميل الشخص مطلوب');
 payload.emailAddress = email;
 }
 var sh = await httpCall(ctx, { url: API + '/' + encodeURIComponent(fileId) + '/permissions?sendNotificationEmail=false',
 method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (sh.error) return fail(netError(scrub(sh.error, secrets), 'Google Drive'));
 var shBody = parseJson(sh.text).value;
 if (!sh.ok) return apiError('Drive', sh, shBody, secrets, HINTS);
 return ok({ shared: true, fileId: fileId, permissionId: (shBody && shBody.id) || null,
 with: who === 'user' ? payload.emailAddress : 'أي حد عنده الرابط', role: payload.role,
 link: 'https://drive.google.com/file/d/' + fileId + '/view', keyMasked: maskSecret(token) });
 }

 /* قراءة */
 var metaRes = await httpCall(ctx, { url: API + '/' + encodeURIComponent(fileId) + '?fields=id,name,mimeType,webViewLink,size',
 method: 'GET', headers: auth, timeoutMs: 30000 });
 if (metaRes.error) return fail(netError(scrub(metaRes.error, secrets), 'Google Drive'));
 var metaBody = parseJson(metaRes.text).value;
 if (!metaRes.ok) return apiError('Drive', metaRes, metaBody, secrets, HINTS);
 var mime = (metaBody && metaBody.mimeType) || '';
 var readUrl = API + '/' + encodeURIComponent(fileId);
 if (mime.indexOf('application/vnd.google-apps') === 0) {
 var exportAs = mime.indexOf('spreadsheet') !== -1 ? 'text/csv' : 'text/plain';
 readUrl += '/export?mimeType=' + encodeURIComponent(exportAs);
 } else {
 readUrl += '?alt=media';
 }
 var rres = await httpCall(ctx, { url: readUrl, method: 'GET', headers: auth, timeoutMs: 60000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Google Drive'));
 if (!rres.ok) return apiError('Drive', rres, parseJson(rres.text).value, secrets, HINTS);
 var text = String(rres.text || '');
 var truncated = text.length > 20000;
 return ok({ id: fileId, name: (metaBody && metaBody.name) || '', mimeType: mime,
 link: (metaBody && metaBody.webViewLink) || null,
 text: truncated ? text.slice(0, 20000) + '…' : text, truncated: truncated });
 }
};

export default node;
