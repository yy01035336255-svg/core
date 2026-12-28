/* الأتمتة — Miro: ستيكي نوت، بورد جديد، قراءة عناصر البورد. توكن miroToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.miro.com/v2';
var HINTS = { 401: 'توكن Miro غلط أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على البورد.', 404: 'البورد مش موجود.' };

var node = {
 id: 'miro',
 group: 'إنتاجية',
 name: 'Miro',
 icon: '🧠',
 color: '#ffd02f',
 description: 'يضيف ستيكي نوت، يعمل بورد، أو يقرأ عناصر البورد.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'sticky',
 options: [{ value: 'sticky', label: 'ستيكي نوت' }, { value: 'board', label: 'بورد جديد' }, { value: 'items', label: 'عناصر البورد' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'miroToken' },
 { key: 'boardId', label: 'معرّف البورد', type: 'text', required: true, default: '', showIf: { field: 'mode', in: ['sticky', 'items'] } },
 { key: 'content', label: 'نص الستيكي', type: 'code', required: true, default: '{{input}}', showIf: { field: 'mode', equals: 'sticky' } },
 { key: 'color', label: 'اللون', type: 'select', required: false, default: 'light_yellow',
 options: [{ value: 'light_yellow', label: 'أصفر' }, { value: 'light_green', label: 'أخضر' },
 { value: 'light_blue', label: 'أزرق' }, { value: 'light_pink', label: 'وردي' }, { value: 'gray', label: 'رمادي' }],
 showIf: { field: 'mode', equals: 'sticky' } },
 { key: 'name', label: 'اسم البورد', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'board' } },
 { key: 'limit', label: 'أقصى عدد عناصر', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'items' } }
 ],

 subtitle: function (p) { return (p && (p.name || p.boardId)) || 'Miro'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'miroToken';
 var token = pick(secrets, [keyName, 'miroToken']);
 if (!token) return fail('توكن Miro مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' };
 var mode = p.mode || 'sticky';

 if (mode === 'board') {
 var name = template(p.name, scope).trim();
 if (!name) return fail('اسم البورد مطلوب');
 var res = await httpCall(ctx, { url: API + '/boards', method: 'POST', headers: headers,
 body: JSON.stringify({ name: name }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Miro'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Miro', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, name: name, url: (body && body.viewLink) || null, keyMasked: maskSecret(token) });
 }

 var board = template(p.boardId, scope).trim();
 if (!board) return fail('معرّف البورد مطلوب');

 if (mode === 'sticky') {
 var content = template(p.content, scope);
 if (!String(content).trim()) return fail('نص الستيكي فاضي');
 var sres = await httpCall(ctx, { url: API + '/boards/' + encodeURIComponent(board) + '/sticky_notes', method: 'POST', headers: headers,
 body: JSON.stringify({ data: { content: content }, style: { fillColor: p.color || 'light_yellow' } }), timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Miro'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('Miro', sres, sbody, secrets, HINTS);
 return ok({ created: true, id: (sbody && sbody.id) || null, boardId: board, content: content, keyMasked: maskSecret(token) });
 }

 var ires = await httpCall(ctx, { url: API + '/boards/' + encodeURIComponent(board) + '/items?limit=' + Math.min(50, Math.max(1, num(p.limit, 20))),
 method: 'GET', headers: headers, timeoutMs: 30000 });
 if (ires.error) return fail(netError(scrub(ires.error, secrets), 'Miro'));
 var ibody = parseJson(ires.text).value;
 if (!ires.ok) return apiError('Miro', ires, ibody, secrets, HINTS);
 var items = (ibody && ibody.data) || [];
 return ok({ boardId: board, count: items.length, items: items.map(function (it) {
 return { id: it.id, type: it.type, content: (it.data && it.data.content) || '' };
 }) });
 }
};

export default node;
