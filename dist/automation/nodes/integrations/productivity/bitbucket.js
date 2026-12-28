/* الأتمتة — Bitbucket: issue، تعليق، قراءة issues. محتاج bitbucketUser وbitbucketAppPassword. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.bitbucket.org/2.0/repositories';
var HINTS = { 401: 'اسم المستخدم أو الـ app password غلط — راجعهم في إعدادات المنصة.', 403: 'الحساب مش معاه صلاحية على الريبو.', 404: 'الريبو أو الـ issue مش موجود.' };

var node = {
 id: 'bitbucket',
 group: 'إنتاجية',
 name: 'Bitbucket',
 icon: '🪣',
 color: '#0052cc',
 description: 'يعمل issue، يعلّق، أو يقرأ issues في ريبو Bitbucket.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'issue',
 options: [{ value: 'issue', label: 'issue جديد' }, { value: 'comment', label: 'تعليق' }, { value: 'list', label: 'قراءة issues' }] },
 { key: 'userName', label: 'اسم مفتاح المستخدم', type: 'text', required: false, default: 'bitbucketUser' },
 { key: 'passName', label: 'اسم مفتاح App Password', type: 'text', required: false, default: 'bitbucketAppPassword' },
 { key: 'workspace', label: 'الـ workspace', type: 'text', required: true, default: '' },
 { key: 'repo', label: 'الريبو', type: 'text', required: true, default: '' },
 { key: 'title', label: 'العنوان', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'issue' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '{{input}}', showIf: { field: 'mode', equals: 'issue' } },
 { key: 'issueId', label: 'رقم الـ issue', type: 'number', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && (p.workspace ? p.workspace + '/' + (p.repo || '') : '')) || 'Bitbucket'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var user = pick(secrets, [p.userName || 'bitbucketUser', 'bitbucketUser']);
 var pass = pick(secrets, [p.passName || 'bitbucketAppPassword', 'bitbucketAppPassword']);
 if (!user || !pass) return fail('مفاتيح Bitbucket ناقصة — ضيف bitbucketUser وbitbucketAppPassword من إعدادات المنصة');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var ws = template(p.workspace, scope).trim();
 var repo = template(p.repo, scope).trim();
 if (!ws || !repo) return fail('الـ workspace والريبو مطلوبين');
 var basic = btoa(user + ':' + pass);
 var headers = { Authorization: 'Basic ' + basic, 'Content-Type': 'application/json' };
 var base = API + '/' + encodeURIComponent(ws) + '/' + encodeURIComponent(repo) + '/issues';
 var mode = p.mode || 'issue';

 if (mode === 'issue') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('العنوان مطلوب');
 var res = await httpCall(ctx, { url: base, method: 'POST', headers: headers,
 body: JSON.stringify({ title: title, content: { raw: template(p.description || '', scope) } }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Bitbucket'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Bitbucket', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, title: title,
 url: (body && body.links && body.links.html && body.links.html.href) || null, keyMasked: maskSecret(pass) });
 }

 if (mode === 'comment') {
 var iid = num(p.issueId, 0);
 if (!iid) return fail('رقم الـ issue مطلوب');
 var text = template(p.comment, scope);
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: base + '/' + iid + '/comments', method: 'POST', headers: headers,
 body: JSON.stringify({ content: { raw: text } }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'Bitbucket'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('Bitbucket', cres, cbody, secrets, HINTS);
 return ok({ commented: true, issueId: iid, id: (cbody && cbody.id) || null, keyMasked: maskSecret(pass) });
 }

 var lres = await httpCall(ctx, { url: base + '?state=new&pagelen=' + Math.min(50, Math.max(1, num(p.limit, 10))),
 method: 'GET', headers: { Authorization: 'Basic ' + basic }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'Bitbucket'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('Bitbucket', lres, lbody, secrets, HINTS);
 var list = (lbody && lbody.values) || [];
 return ok({ count: list.length, issues: list.map(function (i) {
 return { id: i.id, title: i.title, state: i.state, reporter: (i.reporter && i.reporter.display_name) || '',
 url: (i.links && i.links.html && i.links.html.href) || null };
 }) });
 }
};

export default node;
