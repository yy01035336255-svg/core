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
  -F 'metadata={"main_module":"core.js","compatibility_date":"2026-12-01"};type=application/json' \
  -F "core.js=@workers/dist/core.js;type=application/javascript+module"
```

3. الـbindings (أسرار، مرة واحدة — أو لو اتغيرت):

```
PUT /accounts/$ACCOUNT/workers/scripts/core/secrets
{"name":"FIREBASE_PROJECT_ID","text":"youssef-core","type":"secret_text"}
{"name":"OWNER_EMAIL","text":"yy01035336255@gmail.com","type":"secret_text"}
{"name":"WORKER_UID","text":"<uid حساب الخدمة>","type":"secret_text"}
{"name":"WORKER_EMAIL","text":"<إيميل حساب الخدمة>","type":"secret_text"}
{"name":"FIREBASE_API_KEY","text":"<مفتاح Identity Toolkit>","type":"secret_text"}
{"name":"WORKER_PASSWORD","text":"<كلمة سر حساب الخدمة>","type":"secret_text"}
```

## المسارات
`/readlink` شغال · الباقي (`jobs` · `forms` · `board` · `schedules` · `smalldb` · `mini-api` ·
`site` · `push` · `daily-digest` · `cf_publish`) بيرجّع `501 not_migrated_yet` لحد ما يتنقل.

## قواعد ثابتة لأي دالة تتنقل
- التحقق من التوكن **جوه الدالة** (مش بالاعتماد على أي بوابة).
- فحص IP **بعد** الـDNS (`resolvesPublic` في `readlink` — انقلها لمكان مشترك لو اتكررت).
- `redirect: "manual"` + حد ٣ تحويلات + سقف ١ ميجا.
- `fail-closed` في `push`.
- منع `..` في `site`.
