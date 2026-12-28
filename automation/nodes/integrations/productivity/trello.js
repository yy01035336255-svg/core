/* الأتمتة — Trello: كارت جديد، كروت القائمة، نقل كارت. محتاج trelloKey وtrelloToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { formBody, netError, apiError, pick } from '../_lib.js';

var API = 'https://api.trello.com/1';
var HINTS = { 401: 'مفتاح Trello أو التوكن غلط — راجعهم في إعدادات المنصة.', 400: 'راجع معرّف القائمة والكارت.', 404: 'القائمة أو الكارت مش موجود.' };

var node = {
 id: 'trello',
 group: 'إنتاجية',
 name: 'Trello',
 icon: '📋',
 color: '#0079bf',
 description: 'يضيف كارت، يقرأ كروت قائمة، أو ينقل كارت.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'card',
 options: [{ value: 'card', label: 'كارت جديد' }, { value: 'cards', label: 'كروت قائمة' }, { value: 'move', label: 'نقل كارت' }] },
 { key: 'keyName', label: 'اسم مفتاح الـ API', type: 'text', required: false, default: 'trelloKey' },
 { key: 'tokenName', label: 'اسم مفتاح التوكن', type: 'text', required: false, default: 'trelloToken' },
 { key: 'listId', label: 'معرّف القائمة', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['card', 'cards'] }, help: 'من رابط اللوحة بعد /b/ أو من API.' },
 { key: 'name', label: 'اسم الكارت', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'card' } },
 { key: 'desc', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'card' } },
 { key: 'due', label: 'تاريخ الاستحقاق', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'card' }, placeholder: '2026-12-30' },
 { key: 'cardId', label: 'معرّف الكارت', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'move' } },
 { key: 'targetListId', label: 'القائمة الجديدة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'move' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'card' ? 'كارت: ' + (p.name || '') : (p && p.listId) || 'Trello'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var key = pick(secrets, [p.keyName || 'trelloKey', 'trelloKey']);
 var token = pick(secrets, [p.tokenName || 'trelloToken', 'trelloToken']);
 if (!key || !token) return fail('مفاتيح Trello ناقصة — ضيف trelloKey وtrelloToken من إعدادات المنصة');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var authQs = 'key=' + encodeURIComponent(key) + '&token=' + encodeURIComponent(token);
 var mode = p.mode || 'card';

 if (mode === 'card') {
 var listId = template(p.listId, scope).trim();
 var name = template(p.name, scope).trim();
 if (!listId) return fail('معرّف القائمة مطلوب');
 if (!name) return fail('اسم الكارت مطلوب');
 var qs = formBody({ idList: listId, name: name, desc: template(p.desc || '', scope), due: template(p.due || '', scope) });
 var res = await httpCall(ctx, { url: API + '/cards?' + qs + '&' + authQs, method: 'POST', timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Trello'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Trello', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, name: name,
 url: (body && body.shortUrl) || (body && body.url) || null, keyMasked: maskSecret(key) });
 }

 if (mode === 'move') {
 var cardId = template(p.cardId, scope).trim();
 var target = template(p.targetListId, scope).trim();
 if (!cardId || !target) return fail('معرّف الكارت والقائمة الجديدة مطلوبين');
 var mres = await httpCall(ctx, { url: API + '/cards/' + encodeURIComponent(cardId) + '?idList=' + encodeURIComponent(target) + '&' + authQs,
 method: 'PUT', timeoutMs: 30000 });
 if (mres.error) return fail(netError(scrub(mres.error, secrets), 'Trello'));
 var mbody = parseJson(mres.text).value;
 if (!mres.ok) return apiError('Trello', mres, mbody, secrets, HINTS);
 return ok({ moved: true, id: cardId, to: target, name: (mbody && mbody.name) || '', keyMasked: maskSecret(key) });
 }

 var lid = template(p.listId, scope).trim();
 if (!lid) return fail('معرّف القائمة مطلوب');
 var lres = await httpCall(ctx, { url: API + '/lists/' + encodeURIComponent(lid) + '/cards?' + authQs, method: 'GET', timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Trello'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Trello', lres, lbody, secrets, HINTS);
 var cards = Array.isArray(lbody) ? lbody : [];
 return ok({ count: cards.length, cards: cards.map(function (c) {
 return { id: c.id, name: c.name, desc: c.desc || '', due: c.due || null, closed: !!c.closed, url: c.shortUrl || null };
 }) });
 }
};

export default node;
