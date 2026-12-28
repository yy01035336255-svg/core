/* الأتمتة — GitLab: issue، تعليق، قراءة issues. توكن gitlabToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var HINTS = { 401: 'توكن GitLab غلط أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية على المشروع.', 404: 'المشروع أو الـ issue مش موجود.' };

var node = {
 id: 'gitlab',
 group: 'إنتاجية',
 name: 'GitLab',
 icon: '🦊',
 color: '#fc6d26',
 description: 'يعمل issue، يعلّق، أو يقرأ issues في مشروع GitLab.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'issue',
 options: [{ value: 'issue', label: 'issue جديد' }, { value: 'comment', label: 'تعليق' }, { value: 'list', label: 'قراءة issues' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'gitlabToken' },
 { key: 'baseUrl', label: 'السيرفر', type: 'text', required: false, default: 'https://gitlab.com' },
 { key: 'project', label: 'المشروع', type: 'text', required: true, default: '', placeholder: 'user/repo أو 123456' },
 { key: 'title', label: 'العنوان', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'issue' } },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '{{input}}', showIf: { field: 'mode', equals: 'issue' } },
 { key: 'iid', label: 'رقم الـ issue', type: 'number', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'comment', label: 'نص التعليق', type: 'code', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && (p.title || p.project)) || 'GitLab'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'gitlabToken';
 var token = pick(secrets, [keyName, 'gitlabToken']);
 if (!token) return fail('توكن GitLab مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var host = template(p.baseUrl || 'https://gitlab.com', scope).trim().replace(/\/+$/, '');
 var project = template(p.project, scope).trim();
 if (!project) return fail('المشروع مطلوب');
 var base = host + '/api/v4/projects/' + encodeURIComponent(project);
 var headers = { 'PRIVATE-TOKEN': token, 'Content-Type': 'application/json' };
 var mode = p.mode || 'issue';

 if (mode === 'issue') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('العنوان مطلوب');
 var res = await httpCall(ctx, { url: base + '/issues', method: 'POST', headers: headers,
 body: JSON.stringify({ title: title, description: template(p.description || '', scope) }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'GitLab'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('GitLab', res, body, secrets, HINTS);
 return ok({ created: true, iid: (body && body.iid) || null, title: title, url: (body && body.web_url) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'comment') {
 var iid = num(p.iid, 0);
 if (!iid) return fail('رقم الـ issue مطلوب');
 var text = template(p.comment, scope);
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: base + '/issues/' + iid + '/notes', method: 'POST', headers: headers,
 body: JSON.stringify({ body: text }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'GitLab'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('GitLab', cres, cbody, secrets, HINTS);
 return ok({ commented: true, iid: iid, id: (cbody && cbody.id) || null, keyMasked: maskSecret(token) });
 }

 var lres = await httpCall(ctx, { url: base + '/issues?state=opened&per_page=' + Math.min(50, Math.max(1, num(p.limit, 10))),
 method: 'GET', headers: { 'PRIVATE-TOKEN': token }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'GitLab'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('GitLab', lres, lbody, secrets, HINTS);
 var list = Array.isArray(lbody) ? lbody : [];
 return ok({ count: list.length, issues: list.map(function (i) {
 return { iid: i.iid, title: i.title, state: i.state, author: (i.author && i.author.name) || '', url: i.web_url };
 }) });
 }
};

export default node;
