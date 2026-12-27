/* الأتمتة — تكامل YouTube (رفع فيديو)
 رفع resumable من رابط مباشر، بتوكن Google من ctx.secrets (افتراضيًا googleToken)
 بصلاحية youtube.upload. المفتاح عمره ما يظهر في أي ناتج. مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var INIT_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

function headerOf(headers, name) {
 if (!headers) return null;
 try {
 if (typeof headers.get === 'function') return headers.get(name);
 var keys = Object.keys(headers);
 for (var i = 0; i < keys.length; i++) {
 if (String(keys[i]).toLowerCase() === String(name).toLowerCase()) return headers[keys[i]];
 }
 } catch (e) { return null; }
 return null;
}

function ytError(res, body, secrets, stage) {
 var e = (body && body.error) || {};
 var msg = e.message || String(res.text || '').slice(0, 200) || ('HTTP ' + res.status);
 var hint = '';
 var reason = (e.errors && e.errors[0] && e.errors[0].reason) || '';
 if (res.status === 401) hint = ' — توكن Google غلط أو انتهى، جدّده من إعدادات اللوحة.';
 else if (res.status === 403 && /quota/i.test(reason + msg)) hint = ' — خلصت حصة يوتيوب اليومية، جرّب بكرة.';
 else if (res.status === 403) hint = ' — التوكن ناقصه صلاحية youtube.upload.';
 else if (/uploadLimitExceeded/i.test(reason)) hint = ' — الحساب وصل حد الرفع اليومي.';
 else if (res.status === 400 && stage === 'init') hint = ' — راجع العنوان والوصف وإعدادات الخصوصية.';
 return fail(scrub('يوتيوب رفض الطلب: ' + msg + hint, secrets), { status: res.status, stage: stage || null });
}

var node = {
 id: 'youtube',
 group: 'سوشيال ميديا',
 name: 'يوتيوب',
 icon: '▶️',
 color: '#ff0000',
 description: 'يرفع فيديو على يوتيوب من رابط مباشر (Google OAuth).',
 inputs: 1,
 outputs: [{ id: 'main', label: 'تم' }],
 requiresKey: true,
 fields: [
 { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'googleToken',
 help: 'نفس توكن Google بتاع الشيت والـ Gmail — بس لازم يكون معاه صلاحية youtube.upload.' },
 { key: 'videoUrl', label: 'رابط الفيديو', type: 'text', required: true, default: '',
 placeholder: 'https://example.com/video.mp4', help: 'MP4 مباشر، والرابط لازم يسمح بالتحميل من المتصفح.' },
 { key: 'title', label: 'عنوان الفيديو', type: 'text', required: true, default: '', help: 'الحد 100 حرف.' },
 { key: 'description', label: 'الوصف', type: 'code', required: false, default: '' },
 { key: 'tags', label: 'تاجات', type: 'text', required: false, default: '',
 placeholder: 'برمجة, ذكاء اصطناعي', help: 'مفصولة بفواصل.' },
 { key: 'privacy', label: 'الخصوصية', type: 'select', required: true, default: 'unlisted',
 options: [{ value: 'unlisted', label: 'غير مدرج (الأأمن للتجربة)' }, { value: 'public', label: 'عام' }, { value: 'private', label: 'خاص' }] },
 { key: 'categoryId', label: 'التصنيف', type: 'select', required: false, default: '28',
 options: [
 { value: '28', label: 'علوم وتكنولوجيا' },
 { value: '27', label: 'تعليم' },
 { value: '22', label: 'أشخاص ومدونات' },
 { value: '24', label: 'ترفيه' },
 { value: '20', label: 'ألعاب' }
 ] },
 { key: 'madeForKids', label: 'محتوى للأطفال', type: 'boolean', required: false, default: false }
 ],

 subtitle: function (p) { return String((p && p.title) || 'رفع فيديو').slice(0, 40); },

 async execute(ctx) {
 var p = (ctx && ctx.params) || {};
 var secrets = ctx.secrets || {};
 var keyName = p.keyName || 'googleToken';
 var token = secrets[keyName] || secrets.googleToken || '';
 if (!token) return fail('مفتاح Google مش مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: ' + keyName + ')');

 var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
 var videoUrl = template(p.videoUrl, scope).trim();
 if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) return fail('رابط الفيديو مطلوب ولازم يبدأ بـ http');
 var title = template(p.title, scope).trim();
 if (!title) return fail('عنوان الفيديو مطلوب');
 if (title.length > 100) return fail('العنوان أطول من 100 حرف — قصّره');
 var description = template(p.description || '', scope);
 var tags = template(p.tags || '', scope).split(',').map(function (t) { return t.trim(); }).filter(Boolean).slice(0, 30);

 var doFetch = (ctx && typeof ctx.http === 'function') ? ctx.http : (typeof fetch === 'function' ? fetch : null);
 if (!doFetch) return fail('طلب الشبكة غير متاح في بيئة التشغيل');

 var meta = {
 snippet: { title: title, description: description, categoryId: p.categoryId || '28' },
 status: { privacyStatus: p.privacy || 'unlisted', selfDeclaredMadeForKids: !!p.madeForKids }
 };
 if (tags.length) meta.snippet.tags = tags;

 var initRes = await httpCall(ctx, { url: INIT_URL, method: 'POST',
 headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8',
 'X-Upload-Content-Type': 'video/*' },
 body: JSON.stringify(meta), timeoutMs: 30000 });
 if (initRes.error) return fail(scrub(initRes.error, secrets));
 var initBody = parseJson(initRes.text).value;
 if (!initRes.ok) return ytError(initRes, initBody, secrets, 'init');

 var location = headerOf(initRes.headers, 'location');
 if (!location) return fail('يوتيوب ماردّش برابط الرفع — جرّب تاني');

 /* تحميل الفيديو من رابطه */
 var blob;
 try {
 var vres = await doFetch(videoUrl);
 if (!vres.ok) return fail('تحميل الفيديو فشل: HTTP ' + vres.status + ' — راجع الرابط');
 blob = await vres.blob();
 } catch (e) {
 return fail('مش قادر أحمّل الفيديو من الرابط — لازم رابط مباشر وبيسمح بالتحميل من المتصفح (CORS)');
 }
 if (!blob || !blob.size) return fail('الملف فاضي أو مش فيديو');

 var upRes = await httpCall(ctx, { url: location, method: 'PUT',
 headers: { 'Content-Type': blob.type || 'video/*' }, body: blob, timeoutMs: 900000 });
 if (upRes.error) return fail(scrub(upRes.error, secrets));
 var upBody = parseJson(upRes.text).value;
 if (!upRes.ok) return ytError(upRes, upBody, secrets, 'upload');

 var id = (upBody && upBody.id) || null;
 return ok({ uploaded: true, videoId: id, title: title,
 url: id ? 'https://youtu.be/' + id : null, privacy: meta.status.privacyStatus,
 bytes: blob.size, keyMasked: maskSecret(token) });
 }
};

export default node;
