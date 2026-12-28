/* الأتمتة — Google Slides: إنشاء عرض، إضافة سلايد بعنوان ونص. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick } from '../_lib.js';

var API = 'https://slides.googleapis.com/v1/presentations';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية على Slides.', 404: 'العرض مش موجود — راجع المعرّف.' };

var node = {
 id: 'slides',
 group: 'إنتاجية',
 name: 'Google Slides',
 icon: '📽️',
 color: '#f4b400',
 description: 'ينشئ عرض Google Slides أو يضيف سلايد بعنوان ونص.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'عرض جديد' }, { value: 'addSlide', label: 'إضافة سلايد' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'title', label: 'عنوان العرض', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'presentationId', label: 'معرّف العرض', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'addSlide' } },
 { key: 'slideTitle', label: 'عنوان السلايد', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'addSlide' } },
 { key: 'slideBody', label: 'نص السلايد', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'addSlide' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'addSlide' ? 'سلايد جديد' : 'عرض: ' + ((p && p.title) || '')); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };
 var jsonH = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' };

 if ((p.mode || 'create') === 'create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('عنوان العرض مطلوب');
 var res = await httpCall(ctx, { url: API, method: 'POST', headers: jsonH, body: JSON.stringify({ title: title }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google Slides'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Slides', res, body, secrets, HINTS);
 return ok({ created: true, presentationId: (body && body.presentationId) || null, title: title,
 url: body && body.presentationId ? 'https://docs.google.com/presentation/d/' + body.presentationId + '/edit' : null,
 keyMasked: maskSecret(token) });
 }

 var id = template(p.presentationId, scope).trim();
 if (!id) return fail('معرّف العرض مطلوب');

 var cr = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id) + ':batchUpdate', method: 'POST', headers: jsonH,
 body: JSON.stringify({ requests: [{ createSlide: { slideLayoutReference: { predefinedLayout: 'TITLE_AND_BODY' } } }] }), timeoutMs: 30000 });
 if (cr.error) return fail(netError(scrub(cr.error, secrets), 'Google Slides'));
 var crBody = parseJson(cr.text).value;
 if (!cr.ok) return apiError('Slides', cr, crBody, secrets, HINTS);
 var slideId = crBody && crBody.replies && crBody.replies[0] && crBody.replies[0].createSlide && crBody.replies[0].createSlide.objectId;
 if (!slideId) return fail('Slides ماردّش بمعرّف السلايد — جرّب تاني');

 /* نجيب العناصر النصية في السلايد الجديد */
 var presRes = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id), method: 'GET', headers: auth, timeoutMs: 30000 });
 var pres = parseJson(presRes.text).value || {};
 var slide = null;
 (pres.slides || []).forEach(function (s) { if (s.objectId === slideId) slide = s; });
 var titleId = null, bodyId = null;
 ((slide && slide.pageElements) || []).forEach(function (el) {
 var ph = el.shape && el.shape.placeholder;
 if (!ph) return;
 if (ph.type === 'TITLE' || ph.type === 'CENTERED_TITLE') titleId = el.objectId;
 else if (ph.type === 'BODY' || ph.type === 'SUBTITLE') bodyId = bodyId || el.objectId;
 });

 var slideTitle = template(p.slideTitle || '', scope);
 var slideBody = template(p.slideBody || '', scope);
 var requests = [];
 if (titleId && String(slideTitle).trim()) requests.push({ insertText: { objectId: titleId, text: slideTitle } });
 if (bodyId && String(slideBody).trim()) requests.push({ insertText: { objectId: bodyId, text: slideBody } });
 if (requests.length) {
 var ins = await httpCall(ctx, { url: API + '/' + encodeURIComponent(id) + ':batchUpdate', method: 'POST', headers: jsonH,
 body: JSON.stringify({ requests: requests }), timeoutMs: 30000 });
 if (!ins.ok) return apiError('Slides', ins, parseJson(ins.text).value, secrets, HINTS);
 }
 return ok({ added: true, presentationId: id, slideId: slideId, titleFilled: !!titleId, bodyFilled: !!bodyId,
 url: 'https://docs.google.com/presentation/d/' + id + '/edit', keyMasked: maskSecret(token) });
 }
};

export default node;
