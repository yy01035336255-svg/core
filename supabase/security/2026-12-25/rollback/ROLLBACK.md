# الرجوع السريع

الملفات دي هي **الكود القديم بالحرف** زي ما كان منشور قبل تصليح ٢٥/١٢/٢٠٢٦.
النسخ المنشورة دلوقتي: readlink v2 · jobs v2 · forms v2 (كلها ACTIVE).

## طريقة الرجوع (دقيقة واحدة)
1. من الـdashboard: Edge Functions → الدالة → Deploy a new version → الصق محتوى `<name>.orig.ts` → Deploy.
2. أو بالأمر:
```
supabase functions deploy readlink --project-ref jbmhwoxrvcokvsaerlla --no-verify-jwt
```
(والصق الملف القديم في مجلد `supabase/functions/readlink/index.ts` الأول)

## اللي اتصحح (عشان لو رجعت تعرف إيه اللي بيرجع)
- readlink: منع العناوين الداخلية + تحويلات يدوي + سقف ١ ميجا.
- jobs: نفس المنع على `runJob` و`enqueue`.
- forms: حد ٣٠ رد/دقيقة للفورم (429).
