/* الأتمتة — YouTube: إضافة فيديو لقائمة تشغيل
 بيضيف فيديو لقائمة تشغيل على قناتك. التوكن من ctx.secrets (googleToken)
 بصلاحية youtube.force-ssl. المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function ytError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var reasons = (e.errors && e.errors[0] && e.errors[0].reason) || '';
 var hint = '';
 if (res.status === 401) hint = ' — توكن Google انتهى، جدّده.';
 else if (reasons === 'playlistNotFound') hint = ' — قائمة التشغيل مش موجودة أو مش بتاعتك.';
 else if (reasons === 'quotaExceeded' || reasons === 'dailyLimitExceeded') hint = ' — خلصت حصة YouTube API لليوم.';
 else if (reasons === 'videoAlreadyInPlaylist') hint = ' — الفيديو موجود في القائمة بالفعل.';
 else if (reasons === 'forbidden') hint = ' — التوكن مش معاه صلاحية youtube.force-ssl.';
 return fail(scrub('يوتيوب رفض الإضافة: ' + msg + hint, secrets), { status: res.status, reason: reasons || null });
}

var node = {
 id: 'youtube-playlist',
 group: 'سوشيال ميديا',
 name: 'يوتيوب — قائمة تشغيل',
 icon: '📃',
 color: '#c4302b',
 description: 'بيضيف فيديو لقائمة تشغيل على قناتك في يوتيوب.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
 help: 'توكن Google بصلاحية youtube.force-ssl.' },
 { key: 'playlistId', label: 'معرّف قائمة التشغيل', type: 'text', required: true, default: '',
 help: 'من رابط القائمة: list=PL...' },
 { key: 'videoId', label: 'معرّف الفيديو', type: 'text', required: true, default: '' },
 { key: 'position', label: 'الترتيب', type: 'number', required: false, default: 0,
 help: '0 = أول القائمة.' }
 ],

 subtitle: function (p) { return 'فيديو → قائمة ' + (p && p.playlistId ? p.playlistId : ''); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = secrets[keyName] || secrets.googleToken || '';
 if (!token) return fail('توكن Google مش مضبوط — ضيفه من إعدادات المنصة (اسم المفتاح: ' + keyName + ')');
 if (!p.playlistId) return fail('معرّف قائمة التشغيل مطلوب');
 if (!p.videoId) return fail('معرّف الفيديو مطلوب');

 var snippet = {
 playlistId: String(p.playlistId),
 resourceId: { kind: 'youtube#video', videoId: String(p.videoId) }
 };
 var pos = Number(p.position);
 if (!isNaN(pos) && pos > 0) snippet.position = Math.floor(pos);

 var res = await httpCall(ctx, {
 url: 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet',
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify({ snippet: snippet }), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return ytError(res, body, secrets);

 return ok({
 added: true, playlistId: String(p.playlistId), videoId: String(p.videoId),
 itemId: (body && body.id) || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
