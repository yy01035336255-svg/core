/* الأتمتة — Monday.com: item جديد أو قراءة items البورد. توكن mondayToken.
 ملاحظة: Monday مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { pairs, netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.monday.com/v2';

var node = {
 id: 'monday',
 group: 'إنتاجية',
 name: 'Monday.com',
 icon: '🗓️',
 color: '#ff3d57',
 description: 'يضيف item على بورد أو يقرأ items (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'item جديد' }, { value: 'list', label: 'items البورد' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'mondayToken' },
 { key: 'boardId', label: 'معرّف البورد', type: 'text', required: true, default: '', help: 'من رابط البورد (أرقام).' },
 { key: 'group', label: 'المجموعة (اختياري)', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'itemName', label: 'اسم الـ item', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'columns', label: 'أعمدة وقيم', type: 'keyvalue', required: false, default: '', showIf: { field: 'mode', equals: 'create' },
 help: 'معرّف العمود = القيمة (مثال status=Done).' },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'item: ' + (p.itemName || '') : 'Monday'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'mondayToken';
 var token = pick(secrets, [keyName, 'mondayToken']);
 if (!token) return fail('توكن Monday مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var board = template(p.boardId, scope).trim();
 if (!board) return fail('معرّف البورد مطلوب');
 var headers = { Authorization: token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'create';
 var query, variables;

 if (mode === 'create') {
 var name = template(p.itemName, scope).trim();
 if (!name) return fail('اسم الـ item مطلوب');
 var cols = {};
 pairs(p.columns).forEach(function (row) { cols[row.key] = template(String(row.value == null ? '' : row.value), scope); });
 query = 'mutation Create($board: ID!, $group: String, $name: String!, $cols: JSON) { create_item(board_id: $board, group_id: $group, item_name: $name, column_values: $cols) { id name } }';
 variables = { board: board, group: template(p.group || '', scope).trim() || null, name: name,
 cols: Object.keys(cols).length ? JSON.stringify(cols) : null };
 } else {
 query = 'query Items($board: [ID!], $limit: Int!) { boards(ids: $board) { id name items_page(limit: $limit) { items { id name } } } }';
 variables = { board: [board], limit: Math.min(50, Math.max(1, num(p.limit, 10))) };
 }

 var res = await httpCall(ctx, { url: API, method: 'POST', headers: headers,
 body: JSON.stringify({ query: query, variables: variables }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Monday'));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.errors)) {
 var msg = (body && body.errors && body.errors[0] && body.errors[0].message) || '';
 return apiError('Monday', res, msg ? { message: msg } : body, secrets,
 { 401: 'التوكن غلط أو انتهى — راجع مفتاح Monday.' });
 }

 var data = (body && body.data) || {};
 if (mode === 'create') {
 var item = data.create_item || {};
 return ok({ created: true, id: item.id || null, name: item.name || '', boardId: board, keyMasked: maskSecret(token) });
 }
 var b = (data.boards && data.boards[0]) || {};
 var items = (b.items_page && b.items_page.items) || [];
 return ok({ boardId: board, boardName: b.name || '', count: items.length,
 items: items.map(function (i) { return { id: i.id, name: i.name }; }) });
 }
};

export default node;
