/* الأتمتة — Google Tasks: إنشاء مهمة، قراءة مهام، إنهاء مهمة. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://tasks.googleapis.com/tasks/v1/users/@me/lists/';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على Tasks.', 404: 'قائمة المهام أو المهمة مش موجودة.' };

var node = {
 id: 'tasks',
 group: 'إنتاجية',
 name: 'Google Tasks',
 icon: '✅',
 color: '#1a73e8',
 description: 'يضيف مهمة، يقرأ مهامك، أو يعلّم مهمة كمنتهية.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'مهمة جديدة' }, { value: 'list', label: 'قراءة المهام' }, { value: 'done', label: 'إنهاء مهمة' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'taskList', label: 'قائمة المهام', type: 'text', required: false, default: '@default', help: '@default أو معرّف القائمة.' },
 { key: 'title', label: 'عنوان المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'notes', label: 'تفاصيل', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'due', label: 'تاريخ الاستحقاق', type: 'text', required: false, default: '',
 showIf: { field: 'mode', equals: 'create' }, placeholder: '2026-12-30' },
 { key: 'showCompleted', label: 'يعرض المنتهية', type: 'boolean', required: false, default: false, showIf: { field: 'mode', equals: 'list' } },
 { key: 'maxResults', label: 'أقصى عدد', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'list' } },
 { key: 'taskId', label: 'معرّف المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'done' } }
 ],

 subtitle: function (p) {
 var m = { create: 'مهمة: ', list: 'قراءة مهام', done: 'إنهاء مهمة' };
 return (m[(p && p.mode) || 'create'] || 'Tasks') + ((p && p.mode === 'create') ? (p.title || '') : '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var list = encodeURIComponent(template(p.taskList || '@default', scope).trim() || '@default');
 var auth = { Authorization: 'Bearer ' + token };
 var jsonH = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('عنوان المهمة مطلوب');
 var payload = { title: title };
 var notes = template(p.notes || '', scope);
 if (String(notes).trim()) payload.notes = notes;
 var due = template(p.due || '', scope).trim();
 if (due) payload.due = /T/.test(due) ? due : due + 'T00:00:00.000Z';
 var res = await httpCall(ctx, { url: API + list + '/tasks', method: 'POST', headers: jsonH, body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google Tasks'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Tasks', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, title: title, due: (body && body.due) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'done') {
 var tid = template(p.taskId, scope).trim();
 if (!tid) return fail('معرّف المهمة مطلوب');
 var dres = await httpCall(ctx, { url: API + list + '/tasks/' + encodeURIComponent(tid), method: 'PATCH', headers: jsonH,
 body: JSON.stringify({ status: 'completed' }), timeoutMs: 30000 });
 if (dres.error) return fail(netError(scrub(dres.error, secrets), 'Google Tasks'));
 var dbody = parseJson(dres.text).value;
 if (!dres.ok) return apiError('Tasks', dres, dbody, secrets, HINTS);
 return ok({ completed: true, id: tid, title: (dbody && dbody.title) || '', keyMasked: maskSecret(token) });
 }

 var url = API + list + '/tasks?showCompleted=' + (p.showCompleted ? 'true' : 'false') +
 '&maxResults=' + Math.min(100, Math.max(1, num(p.maxResults, 20)));
 var lres = await httpCall(ctx, { url: url, method: 'GET', headers: auth, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Google Tasks'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Tasks', lres, lbody, secrets, HINTS);
 var items = (lbody && lbody.items) || [];
 return ok({ count: items.length, tasks: items.map(function (t) {
 return { id: t.id, title: t.title || '', notes: t.notes || '', due: t.due || null, status: t.status || '', completed: t.completed || null };
 }) });
 }
};

export default node;
