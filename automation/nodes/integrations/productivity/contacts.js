/* الأتمتة — جهات الاتصال (Google People API): إنشاء جهة اتصال أو بحث. توكن googleToken. */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';
import { netError, apiError, pick } from '../_lib.js';

var API = 'https://people.googleapis.com/v1';
var MASK = 'names,emailAddresses,phoneNumbers';
var HINTS = { 401: 'توكن Google مش صالح أو انتهى — جدّده من إعدادات المنصة.', 403: 'التوكن مش معاه صلاحية contacts.', 429: 'تجاوزت حد طلبات Google.' };

function nameOf(person) {
 var n = (person && person.names && person.names[0]) || {};
 return n.displayName || [n.givenName, n.familyName].filter(Boolean).join(' ');
}

var node = {
 id: 'contacts',
 group: 'إنتاجية',
 name: 'جهات الاتصال',
 icon: '👤',
 color: '#34a853',
 description: 'يضيف جهة اتصال في Google أو يبحث في جهات اتصالك.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'search',
 options: [{ value: 'search', label: 'بحث' }, { value: 'create', label: 'جهة اتصال جديدة' }] },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken' },
 { key: 'query', label: 'كلمة البحث', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'search' } },
 { key: 'givenName', label: 'الاسم الأول', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'familyName', label: 'اسم العائلة', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'email', label: 'الإيميل', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } },
 { key: 'phone', label: 'التليفون', type: 'text', required: false, default: '', showIf: { field: 'mode', equals: 'create' } }
 ],

 subtitle: function (p) { return (p && p.mode === 'create' ? 'إضافة: ' + (p.givenName || '') : 'بحث: ' + ((p && p.query) || '')); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = pick(secrets, [keyName, 'googleToken']);
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var auth = { Authorization: 'Bearer ' + token };

 if ((p.mode || 'search') === 'create') {
 var given = template(p.givenName, scope).trim();
 if (!given) return fail('الاسم الأول مطلوب');
 var payload = { names: [{ givenName: given }] };
 var fam = template(p.familyName || '', scope).trim();
 if (fam) payload.names[0].familyName = fam;
 var email = template(p.email || '', scope).trim();
 if (email) payload.emailAddresses = [{ value: email }];
 var phone = template(p.phone || '', scope).trim();
 if (phone) payload.phoneNumbers = [{ value: phone }];
 if (!email && !phone) return fail('ضيف إيميل أو تليفون على الأقل');

 var res = await httpCall(ctx, { url: API + '/people:createContact?personFields=' + encodeURIComponent(MASK), method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) return fail(netError(scrub(res.error, secrets), 'Google People'));
 var body = parseJson(res.text).value;
 if (!res.ok) return apiError('جهات الاتصال', res, body, secrets, HINTS);
 return ok({ created: true, resourceName: (body && body.resourceName) || null,
 name: nameOf(body) || given, email: email || null, phone: phone || null, keyMasked: maskSecret(token) });
 }

 var q = template(p.query, scope).trim();
 if (!q) return fail('اكتب كلمة البحث');
 var sres = await httpCall(ctx, { url: API + '/people:searchContacts?query=' + encodeURIComponent(q) +
 '&readMask=' + encodeURIComponent(MASK) + '&pageSize=10', method: 'GET', headers: auth, timeoutMs: 30000 });
 if (sres.error) return fail(netError(scrub(sres.error, secrets), 'Google People'));
 var sbody = parseJson(sres.text).value;
 if (!sres.ok) return apiError('جهات الاتصال', sres, sbody, secrets, HINTS);
 var results = (sbody && sbody.results) || [];
 return ok({ query: q, count: results.length, contacts: results.map(function (r) {
 var person = r.person || {};
 return {
 resourceName: person.resourceName || null,
 name: nameOf(person),
 email: ((person.emailAddresses || [])[0] || {}).value || '',
 phone: ((person.phoneNumbers || [])[0] || {}).value || ''
 };
 }) });
 }
};

export default node;
