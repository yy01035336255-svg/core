/* الأتمتة — GitHub: issue، تعليق، Pull Request، قراءة issues. توكن githubToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick, num } from '../_lib.js';

var API = 'https://api.github.com';
var HINTS = { 401: 'توكن GitHub غلط أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية على الريبو.', 404: 'الريبو أو الـ issue مش موجود.', 422: 'راجع البيانات (ممكن عنوان مكرر أو فرع مش موجود).' };

var node = {
 id: 'github',
 group: 'إنتاجية',
 name: 'GitHub',
 icon: '🐙',
 color: 'var(--ink, #1c1c1c)',
 description: 'يعمل issue، يعلّق، يفتح Pull Request، أو يقرأ issues.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'issue',
 options: [{ value: 'issue', label: 'issue جديد' }, { value: 'comment', label: 'تعليق' },
 { value: 'pr', label: 'Pull Request' }, { value: 'list', label: 'قراءة issues' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'githubToken' },
 { key: 'owner', label: 'المالك', type: 'text', required: true, default: '', placeholder: 'your-username' },
 { key: 'repo', label: 'الريبو', type: 'text', required: true, default: '', placeholder: 'core' },
 { key: 'title', label: 'العنوان', type: 'text', required: true, default: '', showIf: { field: 'mode', in: ['issue', 'pr'] } },
 { key: 'body', label: 'النص', type: 'code', required: false, default: '{{input}}', showIf: { field: 'mode', in: ['issue', 'pr', 'comment'] } },
 { key: 'labels', label: 'لابلز', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'issue' }, help: 'مفصولة بفواصل.' },
 { key: 'number', label: 'رقم الـ issue', type: 'number', required: true, default: '', showIf: { field: 'mode', equals: 'comment' } },
 { key: 'head', label: 'الفرع المصدر', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'pr' } },
 { key: 'base', label: 'الفرع الهدف', type: 'text', required: false, default: 'main', showIf: { field: 'mode', equals: 'pr' } },
 { key: 'state', label: 'الحالة', type: 'select', required: false, default: 'open',
 options: [{ value: 'open', label: 'مفتوحة' }, { value: 'closed', label: 'مقفولة' }, { value: 'all', label: 'الكل' }],
 showIf: { field: 'mode', equals: 'list' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'list' } }
 ],

 subtitle: function (p) { return (p && (p.title || (p.owner ? p.owner + '/' + (p.repo || '') : ''))) || 'GitHub'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'githubToken';
 var token = pick(secrets, [keyName, 'githubToken']);
 if (!token) return fail('توكن GitHub مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var owner = template(p.owner, scope).trim();
 var repo = template(p.repo, scope).trim();
 if (!owner || !repo) return fail('المالك والريبو مطلوبين');
 var base = API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo);
 var headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
 var mode = p.mode || 'issue';

 if (mode === 'issue') {
 var title = template(p.title, scope).trim();
 if (!title) return fail('العنوان مطلوب');
 var payload = { title: title, body: template(p.body || '', scope) };
 var labels = template(p.labels || '', scope).split(',').map(function (l) { return l.trim(); }).filter(Boolean);
 if (labels.length) payload.labels = labels;
 var res = await httpCall(ctx, { url: base + '/issues', method: 'POST', headers: headers, body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'GitHub'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('GitHub', res, body, secrets, HINTS);
 return ok({ created: true, number: (body && body.number) || null, title: title, url: (body && body.html_url) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'comment') {
 var number = num(p.number, 0);
 if (!number) return fail('رقم الـ issue مطلوب');
 var text = template(p.body || '', scope);
 if (!String(text).trim()) return fail('نص التعليق فاضي');
 var cres = await httpCall(ctx, { url: base + '/issues/' + number + '/comments', method: 'POST', headers: headers,
 body: JSON.stringify({ body: text }), timeoutMs: 30000 });
 if (cres.error) return fail(netError(scrub(cres.error, secrets), 'GitHub'));
 var cbody = parseJson(cres.text).value;
 if (!cres.ok) return apiError('GitHub', cres, cbody, secrets, HINTS);
 return ok({ commented: true, number: number, id: (cbody && cbody.id) || null, url: (cbody && cbody.html_url) || null, keyMasked: maskSecret(token) });
 }

 if (mode === 'pr') {
 var ptitle = template(p.title, scope).trim();
 var head = template(p.head, scope).trim();
 if (!ptitle) return fail('عنوان الـ PR مطلوب');
 if (!head) return fail('الفرع المصدر مطلوب');
 var pres = await httpCall(ctx, { url: base + '/pulls', method: 'POST', headers: headers,
 body: JSON.stringify({ title: ptitle, head: head, base: template(p.base || 'main', scope).trim() || 'main',
 body: template(p.body || '', scope) }), timeoutMs: 30000 });
 if (pres.error) return fail(netError(scrub(pres.error, secrets), 'GitHub'));
 var pbody = parseJson(pres.text).value;
 if (!pres.ok) return apiError('GitHub', pres, pbody, secrets, HINTS);
 return ok({ created: true, number: (pbody && pbody.number) || null, url: (pbody && pbody.html_url) || null, keyMasked: maskSecret(token) });
 }

 var lres = await httpCall(ctx, { url: base + '/issues?state=' + encodeURIComponent(p.state || 'open') +
 '&per_page=' + Math.min(50, Math.max(1, num(p.limit, 10))), method: 'GET',
 headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }, timeoutMs: 30000 });
 if (lres.error) return fail(netError(scrub(lres.error, secrets), 'GitHub'));
 var lbody = parseJson(lres.text).value;
 if (!lres.ok) return apiError('GitHub', lres, lbody, secrets, HINTS);
 var list = Array.isArray(lbody) ? lbody : [];
 return ok({ count: list.length, issues: list.map(function (i) {
 return { number: i.number, title: i.title, state: i.state, user: (i.user && i.user.login) || '',
 url: i.html_url, pr: !!i.pull_request, updated: i.updated_at };
 }) });
 }
};

export default node;
