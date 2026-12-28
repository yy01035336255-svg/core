/* الأتمتة — YouTube: تعليق
 بيعلّق على فيديو يوتيوب أو يرد على تعليق موجود.
 التوكن من ctx.secrets (googleToken) ولازم يكون معاه youtube.force-ssl.
 المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../../_util.js';

function ytError(res, body, secrets) {
 var e = (body && body.error) || {};
 var msg = e.message || String(scrub(res.text || '', secrets)).slice(0, 200) || ('HTTP ' + res.status);
 var reasons = (e.errors && e.errors[0] && e.errors[0].reason) || '';
 var hint = '';
 if (res.status === 401) hint = ' — توكن Google انتهى، جدّده.';
 else if (reasons === 'commentsDisabled') hint = ' — صاحب الفيديو قافل التعليقات.';
 else if (reasons === 'quotaExceeded' || reasons === 'dailyLimitExceeded') hint = ' — خلصت حصة YouTube API لليوم.';
 else if (reasons === 'forbidden') hint = ' — التوكن مش معاه صلاحية youtube.force-ssl.';
 else if (res.status === 404) hint = ' — الفيديو أو التعليق مش موجود.';
 return fail(scrub('يوتيوب رفض التعليق: ' + msg + hint, secrets), { status: res.status, reason: reasons || null });
}

var node = {
 id: 'youtube-comment',
 group: 'سوشيال ميديا',
 name: 'يوتيوب — تعليق',
 icon: '💬',
 color: '#ff0000',
 description: 'بيعلّق على فيديو يوتيوب أو يرد على تعليق موجود.',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
 help: 'توكن Google بصلاحية youtube.force-ssl.' },
 { key: 'mode', label: 'النوع', type: 'select', required: true, default: 'comment',
 options: [
 { value: 'comment', label: 'تعليق جديد' },
 { value: 'reply', label: 'رد على تعليق' }
 ] },
 { key: 'videoId', label: 'معرّف الفيديو', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'comment' }, help: 'الكود اللي بعد watch?v=' },
 { key: 'parentId', label: 'معرّف التعليق الأب', type: 'text', required: true, default: '',
 showIf: { field: 'mode', equals: 'reply' } },
 { key: 'text', label: 'نص التعليق', type: 'code', required: true, default: '{{input}}' }
 ],

 subtitle: function (p) { return (p && p.mode === 'reply' ? 'رد' : 'تعليق') + ' → يوتيوب'; },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = secrets[keyName] || secrets.googleToken || '';
 if (!token) return fail('توكن Google مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var text = String(template(p.text, scope) || '');
 if (!text.trim()) return fail('نص التعليق فاضي');
 if (text.length > 10000) return fail('التعليق أطول من ١٠٠٠٠ حرف');

 var url, payload;
 if (p.mode === 'reply') {
 if (!p.parentId) return fail('معرّف التعليق الأب مطلوب');
 url = 'https://www.googleapis.com/youtube/v3/comments?part=snippet';
 payload = { snippet: { parentId: String(p.parentId), textOriginal: text } };
 } else {
 if (!p.videoId) return fail('معرّف الفيديو مطلوب');
 url = 'https://www.googleapis.com/youtube/v3/commentThreads?part=snippet';
 payload = { snippet: { videoId: String(p.videoId), topLevelComment: { snippet: { textOriginal: text } } } };
 }

 var res = await httpCall(ctx, {
 url: url, method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
 body: JSON.stringify(payload), timeoutMs: 30000
 });
 if (res.error) return fail(scrub(res.error, secrets));
 var body = parseJson(res.text).value;
 if (!res.ok || (body && body.error)) return ytError(res, body, secrets);

 var id = (body && body.id) || (body && body.snippet && body.snippet.topLevelComment && body.snippet.topLevelComment.id) || null;
 return ok({
 commented: true, mode: p.mode || 'comment', commentId: id,
 videoId: p.videoId || null, parentId: p.parentId || null,
 keyMasked: maskSecret(token)
 });
 }
};

export default node;
