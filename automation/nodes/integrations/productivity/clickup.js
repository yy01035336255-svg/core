/* الأتمتة — ClickUp: مهمة جديدة، مهام قائمة، تعليق. توكن clickupToken.
 ملاحظة: ClickUp مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.clickup.com/api/v2';
var HINTS = { 401: 'توكن ClickUp غلط أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على المكان ده.', 404: 'القائمة أو المهمة مش موجودة.' };

var node = {
 id: 'clickup',
 group: 'إنتاجية',
 name: 'ClickUp',
 icon: '⚡',
 color: '#7b68ee',
 description: 'ينشئ مهمة، يقرأ مهام قائمة، أو يعلّق (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'مهمة جديدة' }, { value: 'list', label: 'مهام قائمة' }, { value: 'comment', label: 'تعليق' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'clickupToken' },
 { key: 'listId', label: 'معرّف القائمة', type: 'text', required: true, default: '', showIf: { field: 'mode', in: ['create', 'list'] } },
 { key: 'name', label: 'عنوان المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'description', label: 'تفاصيل', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'status', label: 'الحالة', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' }, placeholder: 'to do' },
 { key: 'taskId', label: 'معرّف المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'مهمة: ' + (p.name || '') : 'ClickUp'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'clickupToken';
 var token = pick(secrets, [keyName, 'clickupToken']);
 if (!token) return fail('توكن ClickUp مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var listId = template(p.listId, scope).trim();
 var name = template(p.name, scope).trim();
 if (!listId) return fail('معرّف القائمة مطلوب');
 if (!name) return fail('عنوان المهمة مطلوب');
 var payload = { name: name };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) payload.description = desc;
 var st = template(p.status || '', scope).trim();
 if (st) payload.status = st;
 var res = await httpCall(ctx, { url: API + '/list/' + encodeURIComponent(listId) + '/task', method: 'POST',
 headers: headers, body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'ClickUp'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('ClickUp', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, name: (body && body.name) || name, url: (body && body.url) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'comment') {
 var taskId = template(p.taskId, scope).trim();
 var text = template(p.comment, scope);
 if (!taskId) return fail('معرّف المهمة مطلوب');
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: API + '/task/' + encodeURIComponent(taskId) + '/comment', method: 'POST',
 headers: headers, body: JSON.stringify({ comment_text: text, notify_all: false }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'ClickUp'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('ClickUp', cres, cbody, secrets, HINTS);
 return ok({ commented: true, taskId: taskId, id: (cbody && cbody.id) || null, keyMasked: maskSecret(token) });
 }

 var lid = template(p.listId, scope).trim();
 if (!lid) return fail('معرّف القائمة مطلوب');
 var lres = await httpCall(ctx, { url: API + '/list/' + encodeURIComponent(lid) + '/task?page=0', method: 'GET',
 headers: { Authorization: token }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'ClickUp'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('ClickUp', lres, lbody, secrets, HINTS);
 var tasks = ((lbody && lbody.tasks) || []).slice(0, Math.max(1, num(p.limit, 20)));
 return ok({ count: tasks.length, tasks: tasks.map(function (t) {
 return { id: t.id, name: t.name, status: (t.status && t.status.status) || '', url: t.url || null,
 due: t.due_date || null, assignees: (t.assignees || []).map(function (a) { return a.username; }) };
 }) });
 }
};

export default node;
