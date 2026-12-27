# نشر الـWorker

الـWorker اسمه `core` على حساب Cloudflare `fbef67374209ddafdb601eae75c3da2a`،
وعنوانه `https://core.yy01035336255.workers.dev`.

## الطريقة (بدون wrangler)
1. ابنِ ملف واحد:

```
npx --yes esbuild@0.24.0 workers/core/index.ts --bundle --format=esm \
  --platform=neutral --target=es2022 --outfile=workers/dist/core.js
```

2. ارفع:

```
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/core" \
  -H "Authorization: Bearer $CF_TOKEN" \
  -F 'metadata={"main_module":"core.js","compatibility_date":"2026-12-01","keep_bindings":["secret_text"]};type=application/json' \
  -F "core.js=@workers/dist/core.js;type=application/javascript+module"
```

3. **الـcron — خطوة إجبارية بعد كل رفع.** الرفع بيقطع ربط الـtrigger، فلازم يتعاد ضبطه:

```
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/core/schedules" \
  -H "Authorization: Bearer $CF_TOKEN" -H 'Content-Type: application/json' --data '[]'
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/core/schedules" \
  -H "Authorization: Bearer $CF_TOKEN" -H 'Content-Type: application/json' \
  --data '[{"cron":"* * * * *"}]'
```

من غيره: طابور المهام مش بيتنفّذ، والجدولة مش بتشتغل، والإشعارات مش بتتبعت.

4. الـbindings (أسرار، مرة واحدة — أو لو اتغيرت):

```
PUT /accounts/$ACCOUNT/workers/scripts/core/secrets
{"name":"FIREBASE_PROJECT_ID","text":"youssef-core","type":"secret_text"}
{"name":"OWNER_EMAIL","text":"yy01035336255@gmail.com","type":"secret_text"}
{"name":"OWNER_APP_UID","text":"<uid سوبابيز القديم للمالك>","type":"secret_text"}
{"name":"WORKER_UID","text":"<uid حساب الخدمة>","type":"secret_text"}
{"name":"WORKER_EMAIL","text":"<إيميل حساب الخدمة>","type":"secret_text"}
{"name":"FIREBASE_API_KEY","text":"<مفتاح Identity Toolkit>","type":"secret_text"}
{"name":"WORKER_PASSWORD","text":"<كلمة سر حساب الخدمة>","type":"secret_text"}
{"name":"PUSH_TRIGGER_KEY","text":"<سر نداء /push الداخلي>","type":"secret_text"}
{"name":"VAPID_PUBLIC_KEY","text":"<المفتاح العام>","type":"secret_text"}
{"name":"VAPID_PRIVATE_JWK","text":"<المفتاح الخاص (JWK)>","type":"secret_text"}
{"name":"VAPID_SUBJECT","text":"mailto:<إيميل>","type":"secret_text"}
```

## المسارات — كلها منفّذة
`a11y` · `readlink` · `jobs` · `forms` · `board` · `schedules` · `smalldb` ·
`mini-api` · `site` · `push` · `cf_publish`

- `jobs` / `schedules` / `board` / `smalldb` / `cf_publish`: بجلسة صاحبها بس.
- `forms` و`site` و`mini-api`: فيهم قراءة/رد عام، والكتابة بجلسة صاحبها.
- `push`: الاشتراك عام، والإرسال بمفتاح `x-push-key` أو من الـcron.
- `daily-digest` اتشال — التقرير اليومي بيجي من GitHub Action (`daily-report.yml`).

## قواعد ثابتة لأي دالة تتنقل
- التحقق من التوكن **جوه الدالة** (مش بالاعتماد على أي بوابة).
- فحص IP **بعد** الـDNS (`resolvesPublic` في `_shared/net.ts`).
- `redirect: "manual"` + حد ٣ تحويلات + سقف ١ ميجا.
- `fail-closed` في `push`.
- منع `..` في `site`، والملكية بتتحقق من المستند نفسه.
- حد معدل على كل مسار (`_shared/ratelimit.ts`)، ومفيش أي مفتاح بيرجع في أي رد.
