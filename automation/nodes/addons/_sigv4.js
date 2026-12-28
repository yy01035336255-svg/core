/* توقيع AWS SigV4 — بيستخدم WebCrypto (HMAC-SHA256) الموجود في المتصفح والـWorker.
   بيرجّع الهيدرز الجاهزة للطلب. مفيش أي مكتبة خارجية. */
async function hmac(keyBytes, msg) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return new Uint8Array(sig);
}
async function sha256Hex(msg) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function hex(bytes) { return [...bytes].map(b => b.toString(16).padStart(2, '0')).join(''); }

export async function signAwsV4(opts) {
  const { accessKeyId, secretAccessKey, region, service, method, host, path, query, payload, headers, sessionToken } = opts;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const body = payload == null ? '' : payload;
  const payloadHash = await sha256Hex(body);

  const h = Object.assign({ host: host, 'x-amz-date': amzDate }, headers || {});
  if (sessionToken) h['x-amz-security-token'] = sessionToken;
  const signedHeaderNames = Object.keys(h).map(k => k.toLowerCase()).sort();
  const lower = {};
  Object.keys(h).forEach(k => { lower[k.toLowerCase()] = String(h[k]).trim(); });
  const canonicalHeaders = signedHeaderNames.map(n => n + ':' + lower[n] + '\n').join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalQuery = (query || '').split('&').filter(Boolean)
    .map(pair => pair.split('=').map(s => encodeURIComponent(decodeURIComponent(s))).join('='))
    .sort().join('&');

  const canonicalRequest = [method, path, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = dateStamp + '/' + region + '/' + service + '/aws4_request';
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join('\n');

  const kDate = await hmac(new TextEncoder().encode('AWS4' + secretAccessKey), dateStamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, service);
  const kSigning = await hmac(kService, 'aws4_request');
  const signature = hex(await hmac(kSigning, stringToSign));

  const out = Object.assign({}, h, {
    authorization: 'AWS4-HMAC-SHA256 Credential=' + accessKeyId + '/' + scope +
      ', SignedHeaders=' + signedHeaders + ', Signature=' + signature
  });
  return out;
}
