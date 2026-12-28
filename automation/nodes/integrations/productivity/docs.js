/* الأتمتة — Google Docs: إنشاء مستند، إضافة نص، قراءة نص. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick } from '../_lib.js';

var API = 'https://docs.googleapis.com/v1/documents';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية على Docs.', 404: 'المستند مش موجود — راجع المعرّف.' };

function extractText(doc) {
 var out = [];
 var content = (doc && doc.body && doc.body.content) || [];
 content.forEach(function (el) {
 var para = el && el.paragraph;
 if (!para || !para.elements) return;
 var line = '';
 para.elements.forEach(function (e) { if (e && e.textRun && e.textRun.content) line += e.textRun.content; });
 if (line.trim()) out.push(line.replace(/\n$/, ''));
 });
 return out.join('\n');
}

var node = {
 id: 'docs',
 group: 'إنتاجية',
 name: 'Google Docs',
 icon: '📄',
 color: '#1a73e8',
 description: 'ينشئ مستند Google Docs، يضيف نص، أو يقرأ نص المستند.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [
 { value: 'create', label: 'مستند جديد' },
 { value: 'append', label: 'إضافة نص لمستند' },
 { value: 'read', label: 'قراءة نص' }
 ] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'title', label: 'عنوان المستند', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'text', label: 'النص', type: 'code', required: false, default: '{{input}}',
 showIf: { field: 'mode', in: ['create', 'append'] }, help: 'لو فاضي بيتعمل مستند فاضي.' },
 { key: 'documentId', label: 'معرّف المستند', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['append', 'read'] }, help: 'الجزء اللي بين /d/ و /edit.' }
 ],

 subtitle: function (p) {
 if (!p) return 'Docs';
 if (p.mode === 'create') return 'مستند: ' + (p.title || '');
 return (p.mode === 'read' ? 'قراءة ' : 'إضافة نص لـ ') + (p.documentId || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };
 var jsonH = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('عنوان المستند مطلوب');
 var cres = await httpCall(ctx, { url: API, method: 'POST', headers: jsonH, body: JSON.stringify({ title: title }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'Google Docs'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('Docs', cres, cbody, secrets, HINTS);
 var docId = cbody && cbody.documentId;
 var text = template(p.text || '', scope);
 if (docId && String(text).trim()) {
 var ins = await httpCall(ctx, { url: API + '/' + encodeURIComponent(docId) + ':batchUpdate', method: 'POST', headers: jsonH,
 body: JSON.stringify({ requests: [{ insertText: { location: { index: 1 }, text: text } }] }), timeoutMs: 30000 });
 if (!ins.ok) {
 var ib = parseJson(ins.text).value;
 return apiError('Docs', ins, ib, secrets, HINTS);
 }
 }
 return ok({ created: true, documentId: docId, title: title,
 url: docId ? 'https://docs.google.com/document/d/' + docId + '/edit' : null, keyMasked: maskSecret(token) });
 }

 var id = template(p.documentId, scope).trim();
 if (!id) return fail('معرّف المستند مطلوب');

 if (mode === 'append') {
 var add = template(p.text || '', scope);
 if (!String(add).trim()) return fail('النص فاضي');
 var ares = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id) + ':batchUpdate', method: 'POST', headers: jsonH,
 body: JSON.stringify({ requests: [{ insertText: { endOfSegmentLocation: {}, text: add } }] }), timeoutMs: 30000 });
 if (ares.error) return fail(netError(scrub(ares.error, secrets), 'Google Docs'));
 var abody = parseJson(ares.text).value;
 if (!ares.ok) return apiError('Docs', ares, abody, secrets, HINTS);
 return ok({ appended: true, documentId: id, chars: String(add).length,
 url: 'https://docs.google.com/document/d/' + id + '/edit', keyMasked: maskSecret(token) });
 }

 var rres = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id), method: 'GET', headers: auth, timeoutMs: 30000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Google Docs'));
 var rbody = parseJson(rres.text).value;
 if (!rres.ok) return apiError('Docs', rres, rbody, secrets, HINTS);
 var body = extractText(rbody);
 var cut = body.length > 20000;
 return ok({ documentId: id, title: (rbody && rbody.title) || '', text: cut ? body.slice(0, 20000) + '…' : body, truncated: cut,
 url: 'https://docs.google.com/document/d/' + id + '/edit' });
 }
};

export default node;
