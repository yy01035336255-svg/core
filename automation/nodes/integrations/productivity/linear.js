/* الأتمتة — Linear: issue جديد، قائمة issues، تعليق. توكن linearToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.linear.app/graphql';

var node = {
 id: 'linear',
 group: 'إنتاجية',
 name: 'Linear',
 icon: '📐',
 color: '#5e6ad2',
 description: 'ينشئ issue، يقرأ issues الفريق، أو يعلّق على issue.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'issue جديد' }, { value: 'list', label: 'issues الفريق' }, { value: 'comment', label: 'تعليق' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'linearToken' },
 { key: 'teamId', label: 'معرّف الفريق', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['create', 'list'] }, help: 'من Settings → Teams، أو من رابط الفريق.' },
 { key: 'title', label: 'عنوان الـ issue', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'issueId', label: 'معرّف الـ issue', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'issue: ' + (p.title || '') : 'Linear'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'linearToken';
 var token = pick(secrets, [keyName, 'linearToken']);
 if (!token) return fail('توكن Linear مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var headers = { Authorization: token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'create';
 var query, variables;

 if (mode === 'create') {
 var team = template(p.teamId, scope).trim();
 var title = template(p.title, scope).trim();
 if (!team) return fail('معرّف الفريق مطلوب');
 if (!title) return fail('عنوان الـ issue مطلوب');
 query = 'mutation IssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier title url } } }';
 var input = { teamId: team, title: title };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) input.description = desc;
 variables = { input: input };
 } else if (mode === 'comment') {
 var issueId = template(p.issueId, scope).trim();
 var text = template(p.comment, scope);
 if (!issueId) return fail('معرّف الـ issue مطلوب');
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 query = 'mutation CommentCreate($input: CommentCreateInput!) { commentCreate(input: $input) { success comment { id url } } }';
 variables = { input: { issueId: issueId, body: text } };
 } else {
 var teamId = template(p.teamId, scope).trim();
 if (!teamId) return fail('معرّف الفريق مطلوب');
 query = 'query Issues($teamId: String!, $first: Int!) { issues(filter: { team: { id: { eq: $teamId } } }, first: $first) { nodes { id identifier title url state { name } } } }';
 variables = { teamId: teamId, first: Math.min(50, Math.max(1, num(p.limit, 10))) };
 }

 var res = await httpCall(ctx, { url: API, method: 'POST', headers: headers,
 body: JSON.stringify({ query: query, variables: variables }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Linear'));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.errors)) {
 var msg = (body && body.errors && body.errors[0] && body.errors[0].message) || '';
 return apiError('Linear', res, msg ? { message: msg } : body, secrets,
 { 401: 'التوكن غلط أو انتهى — راجع مفتاح Linear.' });
 }

 var data = (body && body.data) || {};
 if (mode === 'create') {
 var issue = (data.issueCreate && data.issueCreate.issue) || {};
 return ok({ created: true, id: issue.id || null, identifier: issue.identifier || null,
 title: issue.title || '', url: issue.url || null, keyMasked: maskSecret(token) });
 }
 if (mode === 'comment') {
 var c = (data.commentCreate && data.commentCreate.comment) || {};
 return ok({ commented: true, id: c.id || null, url: c.url || null, keyMasked: maskSecret(token) });
 }
 var nodes = (data.issues && data.issues.nodes) || [];
 return ok({ count: nodes.length, issues: nodes.map(function (i) {
 return { id: i.id, identifier: i.identifier, title: i.title, state: (i.state && i.state.name) || '', url: i.url };
 }) });
 }
};

export default node;
