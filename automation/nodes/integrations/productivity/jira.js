/* الأتمتة — Jira: issue جديد، بحث JQL، تعليق. محتاج atlassianEmail وatlassianToken.
 ملاحظة: Atlassian مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { adf, netError, apiError, pick, num } from '../_lib.js';

var HINTS = { 401: 'إيميل أتلاسيان أو التوكن غلط — راجعهم في إعدادات اللوحة.', 403: 'الحساب مش معاه صلاحية على المشروع.', 404: 'المشروع أو الـ issue مش موجود.' };

function baseUrl(site) {
 var s = String(site || '').trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
 return s;
}

var node = {
 id: 'jira',
 group: 'إنتاجية',
 name: 'Jira',
 icon: '🧩',
 color: '#0052cc',
 description: 'يعمل issue، يبحث بـ JQL، أو يعلّق على issue (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'create',
 options: [{ value: 'create', label: 'issue جديد' }, { value: 'search', label: 'بحث JQL' }, { value: 'comment', label: 'تعليق' }] },
 { key: 'site', label: 'الموقع', type: 'text', required: true, default: '', placeholder: 'myteam.atlassian.net' },
 { key: 'emailName', label: 'اسم مفتاح الإيميل', type: 'text', required: false, default: 'atlassianEmail' },
 { key: 'tokenName', label: 'اسم مفتاح التوكن', type: 'text', required: false, default: 'atlassianToken' },
 { key: 'projectKey', label: 'مفتاح المشروع', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' }, placeholder: 'ABC' },
 { key: 'summary', label: 'العنوان', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'issueType', label: 'النوع', type: 'text', required: false, default: 'Task', showIf: { field: 'mode', equals: 'create' } },
 { key: 'jql', label: 'استعلام JQL', type: 'text', required: true, default: 'project = ABC ORDER BY created DESC',
 showIf: { field: 'mode', equals: 'search' } },
 { key: 'maxResults', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'search' } },
 { key: 'issueKey', label: 'مفتاح الـ issue', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'comment' }, placeholder: 'ABC-123' },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'issue: ' + (p.summary || '') : (p && p.jql) || 'Jira'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var email = pick(secrets, [p.emailName || 'atlassianEmail', 'atlassianEmail', 'jiraEmail']);
 var token = pick(secrets, [p.tokenName || 'atlassianToken', 'atlassianToken', 'jiraToken']);
 if (!email || !token) return fail('مفاتيح أتلاسيان ناقصة — ضيف atlassianEmail وatlassianToken من إعدادات اللوحة');
 var site = baseUrl(template(p.site, { input: ctx.input, vars: ctx.vars || {}, params: p }));
 if (!/^https:\/\/[^/]+/.test(site)) return fail('موقع Jira مطلوب زي myteam.atlassian.net');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var basic = btoa(email + ':' + token);
 var headers = { Authorization: 'Basic ' + basic, 'Content-Type': 'application/json', Accept: 'application/json' };
 var mode = p.mode || 'create';

 if (mode === 'create') {
 var key = template(p.projectKey, scope).trim();
 var summary = template(p.summary, scope).trim();
 if (!key) return fail('مفتاح المشروع مطلوب');
 if (!summary) return fail('العنوان مطلوب');
 var fields = { project: { key: key }, summary: summary, issuetype: { name: template(p.issueType || 'Task', scope).trim() || 'Task' } };
 var desc = template(p.description || '', scope);
 if (String(desc).trim()) fields.description = adf(desc);
 var res = await httpCall(ctx, { url: site + '/rest/api/3/issue', method: 'POST', headers: headers,
 body: JSON.stringify({ fields: fields }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Jira'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Jira', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, key: (body && body.key) || null,
 url: body && body.key ? site + '/browse/' + body.key : null, keyMasked: maskSecret(token) });
 }

 if (mode === 'comment') {
 var issueKey = template(p.issueKey, scope).trim();
 var text = template(p.comment, scope);
 if (!issueKey) return fail('مفتاح الـ issue مطلوب');
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: site + '/rest/api/3/issue/' + encodeURIComponent(issueKey) + '/comment', method: 'POST',
 headers: headers, body: JSON.stringify({ body: adf(text) }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'Jira'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('Jira', cres, cbody, secrets, HINTS);
 return ok({ commented: true, issueKey: issueKey, id: (cbody && cbody.id) || null, keyMasked: maskSecret(token) });
 }

 var jql = template(p.jql, scope).trim();
 if (!jql) return fail('اكتب استعلام JQL');
 var sres = await httpCall(ctx, { url: site + '/rest/api/3/search?jql=' + encodeURIComponent(jql) +
 '&maxResults=' + Math.min(50, Math.max(1, num(p.maxResults, 10))) + '&fields=summary,status,assignee,created',
 method: 'GET', headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' }, timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Jira'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('Jira', sres, sbody, secrets, HINTS);
 var issues = (sbody && sbody.issues) || [];
 return ok({ count: issues.length, total: (sbody && sbody.total) || issues.length, issues: issues.map(function (i) {
 var f = i.fields || {};
 return { key: i.key, summary: f.summary || '', status: (f.status && f.status.name) || '',
 assignee: (f.assignee && f.assignee.displayName) || '', created: f.created || '',
 url: site + '/browse/' + i.key };
 }) });
 }
};

export default node;
