/* الأتمتة — تكامل Amazon Seller (SP-API): طلبات / مخزون / بيانات صنف
 التوكنات من ctx.secrets وعمرها ما تظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

var HOSTS = { na: 'https://sellingpartnerapi-na.amazon.com', eu: 'https://sellingpartnerapi-eu.amazon.com', fe: 'https://sellingpartnerapi-fe.amazon.com' };
var MARKET = { na: 'ATVPDKIKX0DER', eu: 'A1F83G8C2ARO7P', fe: 'A1VC38T7YXB528' };

function spHint(status, body) {
 var errs = (body && body.errors) || [];
 var code = errs[0] && errs[0].code || '';
 var map = {
 Unauthorized: 'التوكن مرفوض — راجع Client ID والسر و Refresh Token في إعدادات المنصة.',
 InvalidInput: 'بيانات الطلب غير صحيحة — راجع معرّف السوق (marketplaceId).',
 AccessDenied: 'التطبيق مش معاه صلاحية على العملية دي في SP-API.',
 QuotaExceeded: 'تجاوزت حد الطلبات المسموح لـ SP-API — استنى شوية.',
 InvalidSignature: 'التوقيع غلط — راجع الإعدادات.'
 };
 if (map[code]) return map[code];
 if (status === 401 || status === 403) return 'أمازون رفضت التوكن أو الصلاحية — راجع مفاتيح SP-API في إعدادات المنصة.';
 if (status === 429) return 'تجاوزت حد الطلبات — استنى شوية.';
 if (errs[0] && errs[0].message) return 'أمازون: ' + errs[0].message;
 return null;
}

function netError(msg, secrets) {
 var m = scrub(msg, secrets);
 if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
 return 'مش قادر أوصل لأمازون من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return m;
}

async function lwaToken(ctx, id, secret, refresh, timeoutMs) {
 var res = await httpCall(ctx, { url: 'https://api.amazon.com/auth/o2/token', method: 'POST', timeoutMs: timeoutMs,
 headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
 body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh)
 + '&client_id=' + encodeURIComponent(id) + '&client_secret=' + encodeURIComponent(secret) });
 if (res.error) return { error: netError(res.error, { spapiRefreshToken: refresh }) };
 var body = parseJson(res.text).value;
 if (!res.ok || !body || !body.access_token) {
 return { error: scrub('أمازون رفضت تسجيل الدخول: ' + ((body && (spHint(res.status, body) || body.error_description)) || ('HTTP ' + res.status)), { spapiRefreshToken: refresh }) };
 }
 return { token: body.access_token };
}

var node = {
 id: 'amazon-seller',
 group: 'بيانات',
 name: 'Amazon Seller — طلبات ومخزون',
 icon: '📦',
 color: '#ff9900',
 description: 'يقرأ الطلبات والمخزون وبيانات الصنف من حساب Amazon Seller عبر SP-API.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'mode', label: 'العملية', type: 'select', required: true, default: 'orders',
 options: [
 { value: 'orders', label: 'قراءة الطلبات' },
 { value: 'inventory', label: 'قراءة المخزون (FBA)' },
 { value: 'item', label: 'بيانات صنف (ASIN)' }
 ] },
 { key: 'region', label: 'المنطقة', type: 'select', required: true, default: 'na',
 options: [{ value: 'na', label: 'أمريكا الشمالية' }, { value: 'eu', label: 'أوروبا' }, { value: 'fe', label: 'الشرق الأقصى' }] },
 { key: 'marketplaceId', label: 'معرّف السوق', type: 'text', required: false, default: '',
 help: 'سيبه فاضي لاستخدام الافتراضي بتاع المنطقة.' },
 { key: 'clientKey', label: 'اسم مفتاح Client ID', type: 'text', required: false, default: 'spapiClientId' },
 { key: 'secretKey', label: 'اسم مفتاح السر', type: 'text', required: false, default: 'spapiClientSecret' },
 { key: 'refreshKey', label: 'اسم مفتاح Refresh Token', type: 'text', required: false, default: 'spapiRefreshToken' },
 { key: 'createdAfter', label: 'الطلبات من تاريخ', type: 'text', required: false, default: '',
 placeholder: '2026-01-01T00:00:00Z', showIf: { field: 'mode', equals: 'orders' } },
 { key: 'asin', label: 'كود الصنف (ASIN)', type: 'text', required: true, default: '', showIf: { field: 'mode', equals: 'item' } },
 { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
 ],

 subtitle: function (p) {
 if (!p) return 'Amazon Seller';
 if (p.mode === 'inventory') return 'المخزون';
 if (p.mode === 'item') return 'صنف ' + (p.asin || '');
 return 'الطلبات';
 },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = (ctx && ctx.secrets) || {};
 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var idKey = p.clientKey || 'spapiClientId';
 var secKey = p.secretKey || 'spapiClientSecret';
 var refKey = p.refreshKey || 'spapiRefreshToken';
 var clientId = secrets[idKey] || '';
 var clientSecret = secrets[secKey] || '';
 var refresh = secrets[refKey] || '';
 if (!clientId || !clientSecret || !refresh) {
 return fail('مفاتيح أمازون ناقصة — ضيف Client ID والسر و Refresh Token من إعدادات المنصة (اسم المفتاح: ' + idKey + ' و ' + secKey + ' و ' + refKey + ')');
 }
 var timeoutMs = Number(p.timeoutMs) || 30000;
 var region = HOSTS[p.region] ? p.region : 'na';
 var host = HOSTS[region];
 var market = template(p.marketplaceId, scope).trim() || MARKET[region];

 var tok = await lwaToken(ctx, clientId, clientSecret, refresh, timeoutMs);
 if (tok.error) return fail(tok.error);
 var headers = { 'x-amz-access-token': tok.token, Accept: 'application/json' };

 var mode = p.mode || 'orders';
 var url;
 if (mode === 'orders') {
 url = host + '/orders/v0/orders?MarketplaceIds=' + encodeURIComponent(market) + '&MaxResultsPerPage=100';
 var after = template(p.createdAfter, scope).trim();
 if (after) url += '&CreatedAfter=' + encodeURIComponent(after);
 } else if (mode === 'inventory') {
 url = host + '/fba/inventory/v1/summaries?details=true&granularityType=Marketplace&granularityId=' + encodeURIComponent(market)
 + '&marketplaceIds=' + encodeURIComponent(market);
 } else if (mode === 'item') {
 var asin = template(p.asin, scope).trim();
 if (!asin) return fail('ASIN مطلوب');
 url = host + '/catalog/2022-04-01/items?marketplaceIds=' + encodeURIComponent(market)
 + '&identifiers=' + encodeURIComponent(asin) + '&identifiersType=ASIN&includedData=summaries';
 } else return fail('عملية غير معروفة: ' + mode);

 var res = await httpCall(ctx, { url: url, method: 'GET', headers: headers, timeoutMs: timeoutMs });
 if (res.error) return fail(netError(res.error, secrets));
 var data = parseJson(res.text).value;
 if (!res.ok) {
 return fail(scrub('أمازون رفضت الطلب: ' + (spHint(res.status, data) || ('HTTP ' + res.status)), secrets), { status: res.status });
 }

 if (mode === 'orders') {
 var orders = (data && data.payload && data.payload.Orders) || [];
 return ok({ count: orders.length, orders: orders.map(function (o) {
 return { id: o.AmazonOrderId, status: o.OrderStatus || null, total: (o.OrderTotal && o.OrderTotal.Amount) || null,
 currency: (o.OrderTotal && o.OrderTotal.CurrencyCode) || null, channel: o.SalesChannel || null,
 purchasedAt: o.PurchaseDate || null, items: (o.NumberOfItemsShipped != null ? o.NumberOfItemsShipped : null) };
 }), marketplace: market, region: region, keyMasked: maskSecret(clientId) });
 }
 if (mode === 'inventory') {
 var inv = (data && data.payload && data.payload.inventorySummaries) || [];
 return ok({ count: inv.length, items: inv.map(function (x) {
 return { asin: x.asin || null, fnSku: x.fnSku || null, sku: x.sellerSku || null,
 total: x.totalQuantity != null ? x.totalQuantity : null,
 available: (x.inventoryDetails && x.inventoryDetails.fulfillableQuantity != null) ? x.inventoryDetails.fulfillableQuantity : null };
 }), marketplace: market, region: region, keyMasked: maskSecret(clientId) });
 }
 var items = (data && data.items) || [];
 var first = items[0] || {};
 var summary = (first.summaries && first.summaries[0]) || {};
 return ok({ count: items.length, asin: first.asin || template(p.asin, scope).trim(),
 title: (summary.itemName) || null, brand: (summary.brand) || null,
 marketplace: market, region: region, keyMasked: maskSecret(clientId) });
 }
};

export default node;
