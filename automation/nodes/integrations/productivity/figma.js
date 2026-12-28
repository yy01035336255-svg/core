/* الأتمتة — Figma: قراءة ملف، تعليقات، إضافة تعليق، تصدير صور. توكن figmaToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.figma.com/v1';
var HINTS = { 401: 'توكن Figma غلط أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على الملف.', 404: 'الملف مش موجود — راجع المفتاح.' };

var node = {
 id: 'figma',
 group: 'إنتاجية',
 name: 'Figma',
 icon: '🎨',
 color: '#a259ff',
 description: 'يقرأ ملف أو تعليقات، يضيف تعليق، أو يصدّر صور من Figma.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'file',
 options: [{ value: 'file', label: 'قراءة الملف' }, { value: 'comments', label: 'التعليقات' },
 { value: 'comment', label: 'إضافة تعليق' }, { value: 'export', label: 'تصدير صور' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'figmaToken' },
 { key: 'fileKey', label: 'مفتاح الملف', type: 'text', required: true, default: '', help: 'الجزء اللي بعد /file/ أو /design/ في الرابط.' },
 { key: 'message', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'nodeId', label: 'معرّف العنصر', type: 'text', required: false, default: '', showIf: { field: 'mode', in: ['comment', 'export'] },
 placeholder: '12:34', help: 'لو فاضي، التعليق بيتحط على الملف كله.' },
 { key: 'format', label: 'الصيغة', type: 'select', required: false, default: 'png',
 options: [{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'svg', label: 'SVG' }, { value: 'pdf', label: 'PDF' }],
 showIf: { field: 'mode', equals: 'export' } },
 { key: 'scale', label: 'التكبير', type: 'number', required: false, default: 2, showIf: { field: 'mode', equals: 'export' } }
 ],

 subtitle: function (p) { return (p && p.fileKey ? 'ملف ' + String(p.fileKey).slice(0, 12) : 'Figma'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'figmaToken';
 var token = pick(secrets, [keyName, 'figmaToken']);
 if (!token) return fail('توكن Figma مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var key = template(p.fileKey, scope).trim();
 if (!key) return fail('مفتاح الملف مطلوب');
 var headers = { 'X-Figma-Token': token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'file';

 if (mode === 'file') {
 var res = await httpCall(ctx, { url: API + '/files/' + encodeURIComponent(key) + '?depth=1', method: 'GET', headers: headers, timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Figma'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Figma', res, body, secrets, HINTS);
 return ok({ fileKey: key, name: (body && body.name) || '', lastModified: (body && body.lastModified) || '',
 version: (body && body.version) || '', pages: ((body && body.document && body.document.children) || []).map(function (c) {
 return { id: c.id, name: c.name };
 }), url: 'https://www.figma.com/file/' + key });
 }

 if (mode === 'comments') {
 var cres = await httpCall(ctx, { url: API + '/files/' + encodeURIComponent(key) + '/comments', method: 'GET', headers: headers, timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'Figma'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('Figma', cres, cbody, secrets, HINTS);
 var list = (cbody && cbody.comments) || [];
 return ok({ count: list.length, comments: list.map(function (c) {
 return { id: c.id, message: c.message, author: (c.user && c.user.handle) || '', created: c.created_at || '', resolved: !!c.resolved_at };
 }) });
 }

 if (mode === 'comment') {
 var message = template(p.message, scope);
 if (!String(message).trim()) return fail('نص التعليق فاضي');
 var payload = { message: message };
 var nodeId = template(p.nodeId || '', scope).trim();
 if (nodeId) payload.client_meta = { node_id: nodeId };
 var ares = await httpCall(ctx, { url: API + '/files/' + encodeURIComponent(key) + '/comments', method: 'POST', headers: headers,
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (ares.error) return fail(netError(scrub(ares.error, secrets), 'Figma'));
 var abody = parseJson(ares.text).value;
 if (!ares.ok) return apiError('Figma', ares, abody, secrets, HINTS);
 return ok({ commented: true, id: (abody && abody.id) || null, url: 'https://www.figma.com/file/' + key, keyMasked: maskSecret(token) });
 }

 var ids = template(p.nodeId || '', scope).trim();
 if (!ids) return fail('معرّف العنصر مطلوب للتصدير');
 var fmt = p.format || 'png';
 var eres = await httpCall(ctx, { url: API + '/images/' + encodeURIComponent(key) + '?ids=' + encodeURIComponent(ids) +
 '&format=' + encodeURIComponent(fmt) + '&scale=' + num(p.scale, 2), method: 'GET', headers: headers, timeoutMs: 60000 });
 if (eres.error) return fail(netError(scrub(eres.error, secrets), 'Figma'));
 var ebody = parseJson(eres.text).value;
 if (!eres.ok) return apiError('Figma', eres, ebody, secrets, HINTS);
 var images = (ebody && ebody.images) || {};
 return ok({ exported: true, format: fmt, images: images, keyMasked: maskSecret(token) });
 }
};

export default node;
