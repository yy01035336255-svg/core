/* الأتمتة — تكامل Payoneer: مستفيدين / أرصدة / دفعات
 التوكن من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var API = 'https://api.payoneer.com/v4/programs';

function pyHint(status, body) {
 var msg = (body && (body.message || body.error_description || body.error)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن Payoneer غلط أو انتهى — راجع بيانات الدخول لـ API في Payoneer.';
 if (status === 403) return 'الحساب مش مفعّل للـ API أو مش معاه الصلاحية دي.';
 if (status === 404) return 'المستفيد أو الدفعة مش موجودة — راجع المعرّف.';
 if (status === 422) return 'Payoneer رفض البيانات: ' + String(msg || '').slice(0, 200);
 if (status === 429) return 'تجاوزت حد طلبات Payoneer — استنى شوية.';
 return msg ? ('Payoneer: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Payoneer من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'payoneer',
 group: 'بيانات',
 name: 'Payoneer — دفعات',
 icon: '🌍',
 color: '#ff4800',
 description: 'يقرأ المستفيدين والأرصدة، ويعمل دفعة أو يتابع حالة دفعة على Payoneer.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'payoneerToken' },
 { key: 'programId', label: 'معرّف البرنامج (program_id)', type: 'text', required: true, default: '',
 help: 'رقم البرنامج من حساب Payoneer for Developers.' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'payees',
 options: [
 { value: 'payees', label: 'قراءة المستفيدين' },
 { value: 'balances', label: 'قراءة الأرصدة' },
 { value: 'payout', label: 'إنشاء دفعة' },
 { value: 'payout-status', label: 'حالة دفعة' }
 ] },
 { key: 'payeeId', label: 'معرّف المستفيد', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'payout' } },
 { key: 'amount', label: 'المبلغ', type: 'number', required: true, default: 0, showIf: { field: 'mode', equals: 'payout' } },
 { key: 'currency', label: 'العملة', type: 'text', required: true, default: 'USD', showIf: { field: 'mode', equals: 'payout' } },
 { key: 'description', label: 'وصف الدفعة', type: 'text', required: false, default: 'Payment', showIf: { field: 'mode', equals: 'payout' } },
 { key: 'payoutId', label: 'معرّف الدفعة', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'payout-status' } },
 { key: 'pageSize', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Payoneer';
 if (p.mode === 'payout') return 'دفعة ' + Number(p.amount || 0) + ' ' + (p.currency || 'USD');
 if (p.mode === 'payout-status') return 'حالة دفعة';
 if (p.mode === 'balances') return 'الأرصدة';
 return 'المستفيدين';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'payoneerToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Payoneer مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');
 var program = template(p.programId, scope).trim();
 if (!program) return fail('معرّف البرنامج (program_id) مطلوب');

 var mode = p.mode || 'payees';
 var base = API + '/' + encodeURIComponent(program);
 var url = base, method = 'GET', body;
 var size = Math.min(Math.max(Number(p.pageSize) || 20, 1), 100);

 if (mode === 'payees') url += '/payees?page_size=' + size;
 else if (mode === 'balances') url += '/balances';
 else if (mode === 'payout') {
 var payee = template(p.payeeId, scope).trim();
 var amount = Number(template(p.amount, scope));
 var cur = (template(p.currency, scope).trim() || 'USD').toUpperCase();
 if (!payee) return fail('معرّف المستفيد مطلوب');
 if (!isFinite(amount) || amount <= 0) return fail('المبلغ لازم يكون أكبر من صفر');
 url += '/payouts';
 method = 'POST';
 body = JSON.stringify({ program_id: Number(program) || program, payments: [{
 payee_id: payee, amount: amount, currency: cur,
 description: template(p.description, scope).trim() || 'Payment' }] });
 } else if (mode === 'payout-status') {
 var pid = template(p.payoutId, scope).trim();
 if (!pid) return fail('معرّف الدفعة مطلوب');
 url += '/payouts/' + encodeURIComponent(pid);
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: method, timeoutMs: Number(p.timeoutMs) || 30000, body: body,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' } });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('Payoneer رفض الطلب: ' + (pyHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'payees') {
 var list = (data && (data.payees || data.data)) || [];
 return ok({ count: list.length, payees: list.map(function (x) {
 return { id: x.payee_id || x.id, email: x.email || null, name: x.name || null,
 status: x.status || null, country: x.country || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'balances') {
 var bal = (data && (data.balances || data.data)) || [];
 return ok({ count: bal.length, balances: bal.map(function (b) {
 return { currency: b.currency || null, amount: b.amount != null ? b.amount : null, type: b.type || null };
 }), keyMasked: maskSecret(token) });
 }
 if (mode === 'payout') {
 var payment = (data && data.payments && data.payments[0]) || data || {};
 return ok({ payoutId: payment.payout_id || data.payout_id || null, status: payment.status || data.status || null,
 amount: payment.amount != null ? payment.amount : Number(template(p.amount, scope)),
 currency: payment.currency || template(p.currency, scope), payeeId: template(p.payeeId, scope),
 keyMasked: maskSecret(token) });
 }
 return ok({ payoutId: data.payout_id || template(p.payoutId, scope), status: data.status || null,
 amount: data.amount != null ? data.amount : null, currency: data.currency || null,
 createdAt: data.create_date || data.created || null, payments: (data.payments || []).length, keyMasked: maskSecret(token) });
 }
};

export default node;
