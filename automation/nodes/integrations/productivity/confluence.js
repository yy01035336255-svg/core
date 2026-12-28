/* الأتمتة — Confluence: إنشاء صفحة، قراءة، بحث. محتاج atlassianEmail وatlassianToken.
 ملاحظة: Atlassian مش بتسمح بالاتصال من المتصفح — محتاجة بروكسي المحرك. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { escapeHtml, netError, apiError, pick, num } from '../_lib.js';

var HINTS = { 401: 'إيميل أتلاسيان أو التوكن غلط — راجعهم في إعدادات المنصة.', 403: 'الحساب مش معاه صلاحية على المساحة.', 404: 'الصفحة أو المساحة مش موجودة.' };

function toStorage(text) {
 return String(text || '').split('\n').map(function (line) {
 return line.trim() ? '<p>' + escapeHtml(line) + '</p>' : '';
 }).join('');
}

var node = {
 id: 'confluence',
 group: 'إنتاجية',
 name: 'Confluence',
 icon: '📚',
 color: '#1868db',
 description: 'ينشئ صفحة، يقرأ صفحة، أو يبحث في Confluence (محتاج بروكسي المحرك).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'page',
 options: [{ value: 'page', label: 'صفحة جديدة' }, { value: 'read', label: 'قراءة صفحة' }, { value: 'search', label: 'بحث' }] },
 { key: 'site', label: 'الموقع', type: 'text', required: true, default: '', placeholder: 'myteam.atlassian.net' },
 { key: 'emailName', label: 'اسم مفتاح الإيميل', type: 'text', required: false, default: 'atlassianEmail' },
 { key: 'tokenName', label: 'اسم مفتاح التوكن', type: 'text', required: false, default: 'atlassianToken' },
 { key: 'spaceKey', label: 'مفتاح المساحة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'page' }, placeholder: 'DEV' },
 { key: 'title', label: 'عنوان الصفحة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'page' } },
 { key: 'body', label: 'نص الصفحة', type: 'code', required: false, default: '{{input}}', showIf: { field: 'mode', equals: 'page' } },
 { key: 'pageId', label: 'معرّف الصفحة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'read' } },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'search' } },
 { key: 'limit', label: 'أقصى عدد', type: 'number', required: false, default: 10, showIf: { field: 'mode', equals: 'search' } }
 ],

 subtitle: function (p) { return (p && (p.title || p.query)) || 'Confluence'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var email = pick(secrets, [p.emailName || 'atlassianEmail', 'atlassianEmail']);
 var token = pick(secrets, [p.tokenName || 'atlassianToken', 'atlassianToken']);
 if (!email || !token) return fail('مفاتيح أتلاسيان ناقصة — ضيف atlassianEmail وatlassianToken من إعدادات المنصة');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var site = template(p.site, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(site)) site = 'https://' + site;
 var basic = btoa(email + ':' + token);
 var headers = { Authorization: 'Basic ' + basic, 'Content-Type': 'application/json', Accept: 'application/json' };
 var wiki = site + '/wiki/rest/api';
 var mode = p.mode || 'page';

 if (mode === 'page') {
 var space = template(p.spaceKey, scope).trim();
 var title = template(p.title, scope).trim();
 if (!space) return fail('مفتاح المساحة مطلوب');
 if (!title) return fail('عنوان الصفحة مطلوب');
 var res = await httpCall(ctx, { url: wiki + '/content', method: 'POST', headers: headers,
 body: JSON.stringify({ type: 'page', title: title, space: { key: space },
 body: { storage: { value: toStorage(template(p.body || '', scope)), representation: 'storage' } } }), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Confluence'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('Confluence', res, body, secrets, HINTS);
 return ok({ created: true, id: (body && body.id) || null, title: title,
 url: body && body._links && body._links.base ? body._links.base + (body._links.webui || '') : null, keyMasked: maskSecret(token) });
 }

 if (mode === 'read') {
 var pageId = template(p.pageId, scope).trim();
 if (!pageId) return fail('معرّف الصفحة مطلوب');
 var rres = await httpCall(ctx, { url: wiki + '/content/' + encodeURIComponent(pageId) + '?expand=body.storage,space,version',
 method: 'GET', headers: headers, timeoutMs: 30000 });
 if (rres.error) return fail(netError(scrub(rres.error, secrets), 'Confluence'));
 var rbody = parseJson(rres.text).value;
 if (!rres.ok) return apiError('Confluence', rres, rbody, secrets, HINTS);
 return ok({ id: pageId, title: (rbody && rbody.title) || '',
 space: (rbody && rbody.space && rbody.space.key) || '',
 html: (rbody && rbody.body && rbody.body.storage && rbody.body.storage.value) || '',
 version: (rbody && rbody.version && rbody.version.number) || null });
 }

 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var sres = await httpCall(ctx, { url: wiki + '/content?type=page&limit=' + Math.min(50, Math.max(1, num(p.limit, 10))) +
 '&title=' + encodeURIComponent(q), method: 'GET', headers: headers, timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Confluence'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('Confluence', sres, sbody, secrets, HINTS);
 var results = (sbody && sbody.results) || [];
 return ok({ query: q, count: results.length, pages: results.map(function (r) {
 return { id: r.id, title: r.title, space: (r.space && r.space.key) || '',
 url: r._links && r._links.base ? r._links.base + (r._links.webui || '') : null };
 }) });
 }
};

export default node;
