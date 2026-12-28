/* الأتمتة — تكامل Redis عبر Upstash REST
 المفتاح من ctx.secrets وعمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function redisHint(status, body) {
 var msg = (body && (body.error || body.message)) || '';
 if (typeof msg === 'object') { try { msg = msg.message || JSON.stringify(msg); } catch (e) { msg = ''; } }
 if (status === 401) return 'توكن Redis غلط أو انتهى — راجع المفتاح في إعدادات المنصة.';
 if (status === 404) return 'رابط Redis غلط — لازم يكون https://<name>.upstash.io.';
 if (status === 429) return 'تجاوزت حد طلبات Upstash — استنى شوية.';
 return msg ? ('Redis: ' + String(msg).slice(0, 200)) : null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لـ Redis من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

var node = {
 id: 'redis',
 group: 'بيانات',
 name: 'Redis — كاش وقوائم',
 icon: '⚡',
 color: '#dc382d',
 description: 'يقرأ ويكتب مفاتيح وقوائم وهاشات في Redis (Upstash REST).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'url', label: 'رابط Redis', type: 'text', required: true, default: '',
 placeholder: 'https://xxx.upstash.io' },
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'redisToken' },
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'get',
 options: [
 { value: 'get', label: 'قراءة مفتاح' },
 { value: 'set', label: 'كتابة مفتاح' },
 { value: 'del', label: 'حذف مفتاح' },
 { value: 'incr', label: 'زيادة عدّاد' },
 { value: 'expire', label: 'تحديد صلاحية' },
 { value: 'ttl', label: 'المتبقي من الصلاحية' },
 { value: 'lpush', label: 'إضافة لقائمة' },
 { value: 'lrange', label: 'قراءة قائمة' },
 { value: 'hset', label: 'كتابة في هاش' },
 { value: 'hgetall', label: 'قراءة هاش' },
 { value: 'publish', label: 'نشر رسالة' }
 ] },
 { key: 'key', label: 'المفتاح', type: 'text', required: true, default: '', help: 'تقدر تستخدم {{input.id}}.' },
 { key: 'value', label: 'القيمة', type: 'code', required: false, default: '',
 showIf: { field: 'mode', in: ['set', 'lpush', 'hset', 'publish'] }, help: 'في الهاش: صفوف key=value.' },
 { key: 'ttlSeconds', label: 'الصلاحية (ثواني)', type: 'number', required: false, default: 0,
 showIf: { field: 'mode', in: ['set', 'expire'] }, help: 'صفر = بدون صلاحية.' },
 { key: 'start', label: 'من', type: 'number', required: false, default: 0, showIf: { field: 'mode', equals: 'lrange' } },
 { key: 'stop', label: 'إلى', type: 'number', required: false, default: -1, showIf: { field: 'mode', equals: 'lrange' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Redis';
 return String(p.mode || '').toUpperCase() + ' ' + (p.key || '');
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var keyName = p.keyName || 'redisToken';
 var token = secrets[keyName] || '';
 if (!token) return fail('توكن Redis مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 var base = template(p.url, scope).trim().replace(/\/+$/, '');
 if (!/^https?:\/\//i.test(base)) return fail('رابط Redis غلط — لازم يبدأ بـ https://');

 var k = template(p.key, scope).trim();
 if (!k) return fail('المفتاح مطلوب');
 var mode = p.mode || 'get';
 var v = template(p.value, scope);
 var ttl = Number(p.ttlSeconds) || 0;
 var cmd = [];

 if (mode === 'get') cmd = ['GET', k];
 else if (mode === 'set') {
 if (!String(v).trim()) return fail('القيمة فاضية');
 cmd = ttl > 0 ? ['SET', k, v, 'EX', String(ttl)] : ['SET', k, v];
 } else if (mode === 'del') cmd = ['DEL', k];
 else if (mode === 'incr') cmd = ['INCR', k];
 else if (mode === 'expire') {
 if (ttl <= 0) return fail('الصلاحية لازم تكون أكبر من صفر');
 cmd = ['EXPIRE', k, String(ttl)];
 } else if (mode === 'ttl') cmd = ['TTL', k];
 else if (mode === 'lpush') {
 if (!String(v).trim()) return fail('القيمة فاضية');
 cmd = ['LPUSH', k, v];
 } else if (mode === 'lrange') cmd = ['LRANGE', k, String(Number(p.start) || 0), String(p.stop == null ? -1 : Number(p.stop))];
 else if (mode === 'hset') {
 var rows = String(v || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
 if (!rows.length) return fail('اكتب صفوف الهاش بالشكل field=value');
 var args = ['HSET', k];
 rows.forEach(function (line) {
 var i = line.indexOf('=');
 if (i < 0) return;
 args.push(line.slice(0, i).trim(), line.slice(i + 1).trim());
 });
 if (args.length < 4) return fail('اكتب صفوف الهاش بالشكل field=value');
 cmd = args;
 } else if (mode === 'hgetall') cmd = ['HGETALL', k];
 else if (mode === 'publish') {
 if (!String(v).trim()) return fail('الرسالة فاضية');
 cmd = ['PUBLISH', k, v];
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: base, method: 'POST', timeoutMs: Number(p.timeoutMs) || 20000,
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok || (data && data.error)) {
 return fail(scrub('Redis رفض الأمر: ' + (redisHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 var result = data && data.result;
 if (mode === 'hgetall' && Array.isArray(result)) {
 var obj = {};
 for (var i = 0; i < result.length; i += 2) obj[result[i]] = result[i + 1];
 result = obj;
 }
 return ok({ command: cmd[0], key: k, result: result === undefined ? null : result, keyMasked: maskSecret(token) });
 }
};

export default node;
