/* الأتمتة — Todoist: مهمة جديدة، قراءة المهام، إنهاء مهمة. توكن todoistToken.
 ملاحظة: Todoist مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick } from '../_lib.js';

var API = 'https://api.todoist.com/rest/v2';
var HINTS = { 401: 'توكن Todoist غلط أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية.', 404: 'المهمة مش موجودة.' };

var node = {
 id: 'todoist',
 group: 'إنتاجية',
 name: 'Todoist',
 icon: '☑️',
 color: '#e44332',
 description: 'يضيف مهمة، يقرأ مهامك، أو ينهي مهمة (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'مهمة جديدة' }, { value: 'list', label: 'قراءة المهام' }, { value: 'done', label: 'إنهاء مهمة' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'todoistToken' },
 { key: 'content', label: 'نص المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'description', label: 'تفاصيل', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'dueString', label: 'الاستحقاق', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' },
 placeholder: 'بكرة / 2026-12-30 / every monday' },
 { key: 'projectId', label: 'معرّف المشروع', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'priority', label: 'الأولوية', type: 'select', required: false, default: '1',
 options: [{ value: '1', label: 'عادية' }, { value: '2', label: 'متوسطة' }, { value: '3', label: 'عالية' }, { value: '4', label: 'عاجل' }],
 showIf: { field: 'mode', equals: 'create' } },
 { key: 'taskId', label: 'معرّف المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'done' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'مهمة: ' + (p.content || '') : 'Todoist'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'todoistToken';
 var token = pick(secrets, [keyName, 'todoistToken']);
 if (!token) return fail('توكن Todoist مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var content = template(p.content, scope).trim();
 if (!content) return fail('نص المهمة مطلوب');
 var payload = { content: content, priority: Number(p.priority) || 1 };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) payload.description = desc;
 var due = template(p.dueString || '', scope).trim();
 if (due) payload.due_string = due;
 var proj = template(p.projectId || '', scope).trim();
 if (proj) payload.project_id = proj;
 var res = await httpCall(ctx, { url: API + '/tasks', method: 'POST', headers: headers,
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Todoist'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Todoist', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, content: (body && body.content) || content,
 url: (body && body.url) || null, due: (body && body.due && body.due.string) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'done') {
 var tid = template(p.taskId, scope).trim();
 if (!tid) return fail('معرّف المهمة مطلوب');
 var dres = await httpCall(ctx, { url: API + '/tasks/' + encodeURIComponent(tid) + '/close', method: 'POST',
 headers: { Authorization: 'Bearer ' + token }, timeoutMs: 30000 });
 if (dres.error) return fail(netError(scrub(dres.error, secrets), 'Todoist'));
 if (!dres.ok) return apiError('Todoist', dres, parseJson(dres.text).value, secrets, HINTS);
 return ok({ completed: true, id: tid, keyMasked: maskSecret(token) });
 }

 var lres = await httpCall(ctx, { url: API + '/tasks', method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Todoist'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Todoist', lres, lbody, secrets, HINTS);
 var list = Array.isArray(lbody) ? lbody : [];
 return ok({ count: list.length, tasks: list.slice(0, 50).map(function (t) {
 return { id: t.id, content: t.content, priority: t.priority, due: (t.due && t.due.string) || null,
 projectId: t.project_id || null, url: t.url || null };
 }) });
 }
};

export default node;
