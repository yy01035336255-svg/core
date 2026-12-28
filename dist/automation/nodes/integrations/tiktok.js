/* الأتمتة — تكامل TikTok (رفع فيديو)
 Content Posting API + توكن من ctx.secrets (افتراضيًا tiktokToken).
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

function tkError(res, body, secrets) {
 var e = (body && body.error) || {};
 var code = e.code || '';
 var msg = e.message || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 if (code === 'access_token_invalid' || res.status === 401) hint = ' — التوكن غلط أو انتهى، جدّده.';
 else if (code === 'scope_not_authorized' || res.status === 403) hint = ' — التوكن ناقصه صلاحية video.publish.';
 else if (code === 'url_ownership_unverified') hint = ' — الدومين بتاع رابط الفيديو مش متحقق في تطبيق TikTok (URL properties).';
 else if (code === 'rate_limit_exceeded' || res.status === 429) hint = ' — تجاوزت حد الرفع، استنى شوية.';
 else if (/spam_risk|unaudited/i.test(code + msg)) hint = ' — الحساب لسه مش متحقق من TikTok، النشر ممكن يبقى خاص لحد المراجعة.';
 return fail(scrub('تيك توك رفض الطلب: ' + (code ? code + ': ' : '') + msg + hint, secrets), { status: res.status, code: code || null });
}

var node = {
 id: 'tiktok',
 group: 'سوشيال ميديا',
 name: 'تيك توك',
 icon: '🎵',
 color: '#fe2c55',
 description: 'يرفع فيديو على تيك توك من رابط مباشر.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'tiktokToken',
 help: 'توكن المستخدم من TikTok Login Kit بصلاحية video.publish.' },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/video.mp4', help: 'MP4 مباشر. الدومين لازم يكون متحقق في تطبيق TikTok.' },
 { key: 'title', label: 'الكابشن', type: 'code', required: true, default: '{{input}}', help: 'الحد 2200 حرف.' },
 { key: 'privacy', label: 'الخصوصية', type: 'select', required: true, default: 'SELF_ONLY',
 options: [
 { value: 'SELF_ONLY', label: 'أنا فقط (الأأمن للتجربة)' },
 { value: 'PUBLIC_TO_EVERYONE', label: 'الكل' },
 { value: 'MUTUAL_FOLLOW_FRIENDS', label: 'المتابعين المتبادلين' }
 ] },
 { key: 'disableComment', label: 'إيقاف التعليقات', type: 'boolean', required: false, default: false },
 { key: 'disableDuet', label: 'إيقاف الدويت', type: 'boolean', required: false, default: false },
 { key: 'disableStitch', label: 'إيقاف الستيتش', type: 'boolean', required: false, default: false }
 ],

 subtitle: function (p) { return 'فيديو → ' + (p && p.privacy ? p.privacy : 'تيك توك'); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'tiktokToken';
 var token = secrets[keyName] || secrets.tiktokToken || '';
 if (!token) return fail('توكن تيك توك مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var videoUrl = template(p.videoUrl, scope).trim();
 if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) return fail('رابط الفيديو مطلوب ولازم يبدأ بـ http');
 var title = template(p.title || '', scope);
 if (String(title).length > 2200) return fail('الكابشن أطول من 2200 حرف — قصّره');

 var payload = {
 post_info: {
 title: title,
 privacy_level: p.privacy || 'SELF_ONLY',
 disable_comment: !!p.disableComment,
 disable_duet: !!p.disableDuet,
 disable_stitch: !!p.disableStitch
 },
 source_info: { source: 'PULL_FROM_URL', video_url: videoUrl }
 };

 var res = await httpCall(ctx, { url: 'https://open.tiktokapis.com/v2/post/publish/video/init/', method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
 body: JSON.stringify(payload), timeoutMs: 30000 });
 if (res.error) {
 var err = scrub(res.error, secrets);
 if (/failed to fetch|networkerror|load failed/i.test(err)) {
 err = 'تيك توك مش بتسمح بالاتصال من المتصفح (CORS) — شغّل العقدة عن طريق بروكسي المحرك.';
 }
 return fail(err);
 }
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error && body.error.code && body.error.code !== 'ok')) return tkError(res, body, secrets);

 var publishId = (body && body.data && body.data.publish_id) || null;
 return ok({ uploaded: true, publishId: publishId, privacy: payload.post_info.privacy_level,
 videoUrl: videoUrl, note: 'تيك توك بيعالج الفيديو بعد الرفع — الحالة بتظهر في TikTok inbox.',
 keyMasked: maskSecret(token) });
 }
};

export default node;
