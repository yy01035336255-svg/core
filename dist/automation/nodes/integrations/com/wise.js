/* الأتمتة — تكامل Wise: حسابات / أرصدة / تسعير تحويل / تحويلات
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.transferwise.com';

function wiseHint(status, body) {
 var msg = (body && (body.error || body.message || (body.errors && body.errors[0] && body.errors[0].message))) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن Wise غلط أو انتهى — اعمل توكن جديد من Wise > Settings > API tokens.';
 if (status === 403) return 'التوكن مش معاه الصلاحية دي (محتاج transfers:read/write).';
 if (status === 404) return 'المورد مش موجود — راجع معرّف الحساب أو التحويل.';
 if (status === 422) return 'Wise رفض البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات Wise — استنى شوية.';
 return msg ? ('Wise: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Wise من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'wise',
 group: 'بيانات',
 name: 'Wise — تحويلات دولية',
 icon: '💸',
 color: '#9fe870',
 description: 'يقرأ الحسابات والأرصدة، ويعمل تسعير تحويل ويقرأ التحويلات من Wise.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'wiseToken' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'profiles',
 options: [
 { value: 'profiles', label: 'قراءة الحسابات' },
 { value: 'balances', label: 'قراءة الأرصدة' },
 { value: 'quote', label: 'تسعير تحويل' },
 { value: 'transfers', label: 'قراءة التحويلات' }
 ] },
 { key: 'profileId', label: 'معرّف الحساب (profile)', type: 'text', required: true, default: '',
 showIf: { field: 'mode', in: ['balances', 'quote', 'transfers'] }, help: 'من عملية «قراءة الحسابات».' },
 { key: 'sourceCurrency', label: 'عملة المصدر', type: 'text', required: true, default: 'USD', showIf: { field: 'mode', equals: 'quote' } },
 { key: 'targetCurrency', label: 'عملة الهدف', type: 'text', required: true, default: 'EGP', showIf: { field: 'mode', equals: 'quote' } },
 { key: 'sourceAmount', label: 'المبلغ', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'quote' } },
 { key: 'limit', label: 'أقصى عدد نتائج', type: 'number', required: false, default: 20, showIf: { field: 'mode', equals: 'transfers' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 25000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Wise';
 if (p.mode === 'quote') return (p.sourceCurrency || 'USD') + ' → ' + (p.targetCurrency || 'EGP');
 if (p.mode === 'balances') return 'الأرصدة';
 if (p.mode === 'transfers') return 'التحويلات';
 return 'الحسابات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'wiseToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Wise مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var mode = p.mode || 'profiles';
 var url = API, method = 'GET', body;
 if (mode === 'profiles') url += '/v1/profiles';
 else if (mode === 'balances') {
 var pid = template(p.profileId, scope).trim();
 if (!pid) return fail('معرّف الحساب (profile) مطلوب');
 url += '/v4/profiles/' + encodeURIComponent(pid) + '/balances?types=STANDARD';
 } else if (mode === 'quote') {
 var src = (template(p.sourceCurrency, scope).trim() || 'USD').toUpperCase();
 var tgt = (template(p.targetCurrency, scope).trim() || 'EGP').toUpperCase();
 var amt = Number(template(p.sourceAmount, scope));
 if (!isFinite(amt) || amt <= 0) return fail('المبلغ لازم يكون أكبر من صفر');
 var pid2 = template(p.profileId, scope).trim();
 url += '/v3/quotes';
 method = 'POST';
 body = JSON.stringify({ sourceCurrency: src, targetCurrency: tgt, sourceAmount: amt,
 targetAccount: undefined, profile: pid2 ? Number(pid2) || pid2 : undefined });
 } else if (mode === 'transfers') {
 var pid3 = template(p.profileId, scope).trim();
 if (!pid3) return fail('معرّف الحساب (profile) مطلوب');
 url += '/v1/transfers?profile=' + encodeURIComponent(pid3) + '&limit=' + Math.min(Math.max(Number(p.limit) || 20, 1), 100);
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 25000, body: body,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Wise رفض الطلب: ' + (wiseHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'profiles') {
 var list = Array.isArray(data) ? data : [];
 return ok({ count: list.length, profiles: list.map(function (x) {
 return { id: x.id, type: x.type || null, name: (x.details && (x.details.name || x.details.firstName)) || null,
 currency: (x.details && x.details.primaryCurrency) || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'balances') {
 var bal = Array.isArray(data) ? data : [];
 return ok({ count: bal.length, balances: bal.map(function (b) {
 return { id: b.id, currency: b.currency || null, amount: (b.amount && b.amount.value != null) ? b.amount.value : null,
 available: (b.amount && b.amount.value != null) ? b.amount.value : null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'quote') {
 return ok({ id: data.id || null, sourceCurrency: data.sourceCurrency || null, targetCurrency: data.targetCurrency || null,
 sourceAmount: data.sourceAmount != null ? data.sourceAmount : null,
 targetAmount: data.targetAmount != null ? data.targetAmount : null,
 rate: data.rate != null ? data.rate : null, fee: (data.fee && data.fee.total) || null,
 rateType: data.rateType || null, createdTime: data.createdTime || null, keyMasked: maskSecret(token) });
 }
 var transfers = Array.isArray(data) ? data : [];
 return ok({ count: transfers.length, transfers: transfers.map(function (t) {
 return { id: t.id, status: t.status || null, sourceCurrency: t.sourceCurrency || null,
 targetCurrency: t.targetCurrency || null, sourceValue: t.sourceValue != null ? t.sourceValue : null,
 targetValue: t.targetValue != null ? t.targetValue : null, reference: t.reference || null,
 created: t.created || null };
 }), keyMasked: maskSecret(token) });
 }
};

export default node;
