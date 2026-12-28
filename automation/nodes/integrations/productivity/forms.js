/* الأتمتة — Google Forms: إنشاء نموذج، قراءة أسئلته، قراءة الردود. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://forms.googleapis.com/v1/forms';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية على Forms.', 404: 'النموذج مش موجود — راجع المعرّف.' };

var node = {
 id: 'forms',
 group: 'إنتاجية',
 name: 'Google Forms',
 icon: '📝',
 color: '#7248b9',
 description: 'ينشئ نموذج، يقرأ أسئلته، أو يقرأ الردود.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'نموذج جديد' }, { value: 'get', label: 'قراءة النموذج' }, { value: 'responses', label: 'قراءة الردود' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'title', label: 'عنوان النموذج', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'description', label: 'وصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'formId', label: 'معرّف النموذج', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['get', 'responses'] }, help: 'الجزء اللي بين /d/ و /edit.' },
 { key: 'pageSize', label: 'أقصى عدد ردود', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'responses' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'نموذج: ' + (p.title || '') : (p && p.formId) || 'Forms'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('عنوان النموذج مطلوب');
 var info = { title: title, documentTitle: title };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) info.description = desc;
 var res = await httpCall(ctx, { url: API, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
 body: JSON.stringify({ info: info }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google Forms'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Forms', res, body, secrets, HINTS);
 return ok({ created: true, formId: (body && body.formId) || null, title: title,
 responderUri: (body && body.responderUri) || null,
 editUri: (body && body.formId) ? 'https://docs.google.com/forms/d/' + body.formId + '/edit' : null,
 keyMasked: maskSecret(token) });
 }

 var id = template(p.formId, scope).trim();
 if (!id) return fail('معرّف النموذج مطلوب');

 if (mode === 'responses') {
 var rres = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id) + '/responses?pageSize=' +
 Math.min(100, Math.max(1, num(p.pageSize, 20))), method: 'GET', headers: auth, timeoutMs: 30000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Google Forms'));
 var rbody = parseJson(rres.text).value;
 if (!rres.ok) return apiError('Forms', rres, rbody, secrets, HINTS);
 var list = (rbody && rbody.responses) || [];
 return ok({ formId: id, count: list.length, responses: list.map(function (r) {
 var answers = {};
 var src = r.answers || {};
 Object.keys(src).forEach(function (qid) {
 var a = src[qid] || {};
 var v = a.textAnswers && a.textAnswers.answers;
 answers[qid] = v ? v.map(function (x) { return x.value; }).join(', ') : (a.fileUploadAnswers ? 'ملف' : '');
 });
 return { responseId: r.responseId, submitted: r.lastSubmittedTime || r.createTime || '', answers: answers };
 }) });
 }

 var gres = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id), method: 'GET', headers: auth, timeoutMs: 30000 });
 if (gres.error) return fail(netError(scrub(gres.error, secrets), 'Google Forms'));
 var gbody = parseJson(gres.text).value;
 if (!gres.ok) return apiError('Forms', gres, gbody, secrets, HINTS);
 var items = (gbody && gbody.items) || [];
 return ok({ formId: id, title: (gbody && gbody.info && gbody.info.title) || '',
 description: (gbody && gbody.info && gbody.info.description) || '',
 responderUri: (gbody && gbody.responderUri) || null,
 questions: items.map(function (it) { return { itemId: it.itemId, title: it.title || '', description: it.description || '' }; }) });
 }
};

export default node;
