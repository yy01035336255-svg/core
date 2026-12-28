/* الأتمتة — Asana: مهمة جديدة، مهام مشروع، تعليق. توكن asanaToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://app.asana.com/api/1.0';
var HINTS = { 401: 'توكن Asana غلط أو انتهى — جدّده من إعدادات اللوحة.', 403: 'التوكن مش معاه صلاحية على المشروع.', 404: 'المشروع أو المهمة مش موجودة.' };

var node = {
 id: 'asana',
 group: 'إنتاجية',
 name: 'Asana',
 icon: '🟣',
 color: '#f06a6a',
 description: 'ينشئ مهمة، يقرأ مهام مشروع، أو يعلّق على مهمة.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'مهمة جديدة' }, { value: 'list', label: 'مهام مشروع' }, { value: 'comment', label: 'تعليق' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'asanaToken' },
 { key: 'projectId', label: 'معرّف المشروع', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['create', 'list'] } },
 { key: 'name', label: 'عنوان المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'notes', label: 'تفاصيل', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'dueOn', label: 'تاريخ الاستحقاق', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' }, placeholder: '2026-12-30' },
 { key: 'assignee', label: 'المسؤول (gid)', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'taskId', label: 'معرّف المهمة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'مهمة: ' + (p.name || '') : 'Asana'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'asanaToken';
 var token = pick(secrets, [keyName, 'asanaToken']);
 if (!token) return fail('توكن Asana مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var project = template(p.projectId, scope).trim();
 var name = template(p.name, scope).trim();
 if (!project) return fail('معرّف المشروع مطلوب');
 if (!name) return fail('عنوان المهمة مطلوب');
 var data = { name: name, projects: [project] };
 var notes = template(p.notes || '', scope);
 if (String(notes).trim()) data.notes = notes;
 var due = template(p.dueOn || '', scope).trim();
 if (due) data.due_on = due;
 var assignee = template(p.assignee || '', scope).trim();
 if (assignee) data.assignee = assignee;
 var res = await httpCall(ctx, { url: API + '/tasks', method: 'POST', headers: headers,
 body: JSON.stringify({ data: data }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Asana'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Asana', res, body, secrets, HINTS);
 var t = (body && body.data) || {};
 return ok({ created: true, id: t.gid || null, name: t.name || name, url: t.permalink_url || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'comment') {
 var taskId = template(p.taskId, scope).trim();
 var text = template(p.comment, scope);
 if (!taskId) return fail('معرّف المهمة مطلوب');
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: API + '/tasks/' + encodeURIComponent(taskId) + '/stories', method: 'POST',
 headers: headers, body: JSON.stringify({ data: { text: text } }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'Asana'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('Asana', cres, cbody, secrets, HINTS);
 return ok({ commented: true, taskId: taskId, id: (cbody && cbody.data && cbody.data.gid) || null, keyMasked: maskSecret(token) });
 }

 var proj = template(p.projectId, scope).trim();
 if (!proj) return fail('معرّف المشروع مطلوب');
 var lres = await httpCall(ctx, { url: API + '/tasks?project=' + encodeURIComponent(proj) + '&limit=' +
 Math.min(100, Math.max(1, num(p.limit, 20))) + '&opt_fields=name,completed,due_on,assignee.name,permalink_url',
 method: 'GET', headers: { Authorization: 'Bearer ' + token }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Asana'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Asana', lres, lbody, secrets, HINTS);
 var list = (lbody && lbody.data) || [];
 return ok({ count: list.length, tasks: list.map(function (t) {
 return { id: t.gid, name: t.name, done: !!t.completed, due: t.due_on || null,
 assignee: (t.assignee && t.assignee.name) || '', url: t.permalink_url || null };
 }) });
 }
};

export default node;
