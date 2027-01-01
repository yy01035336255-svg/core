# الأمان — منصة مستر يوسف (core)

آخر مراجعة: ٢٨ ديسمبر ٢٠٢٦ · المراجعة دي اتعملت على الريبو `yy01035336255-svg/core` واللينك الحي.

## ١) الملخص في ٥ سطور

- المشكلة الأساسية مش في كود اللوحة، هي في **الأصل الواحد**: كل الصفحات (اللوحة، الأكاديمية، المواقع المنشورة، الاستوديو) على نفس الدومين `yy01035336255-svg.github.io`، والتخزين المحلي مشترك بينها. أي صفحة على الأصل ده تقدر تقرا أي حاجة في `localStorage` وقت ما المالك فاتحها.
- اللي كان مكشوف فعليًا: **لستة مفاتيح الموديلات نص صريح** في `core.keys.v1` (كانت بتعدّي من فلتر الأسرار في `assets/app.js` لأن الفلتر كان بيمسك `core.key.` ومش بيمسك `core.keys.`).
- اتقفل ده النهاردة: المفاتيح بقت **مشفّرة** (AES-GCM ٢٥٦) بمفتاح مشتق من رمز بيكتبه المالك، ومفيش أي نسخة نص صريح على القرص.
- لسه مكشوف ومحتاج قرار: **توكن جلسة Firebase** في `localStorage` — أي صفحة على نفس الأصل تقدر تقراها، والتوكن بيفتح Firestore كله (واللي فيه نسخة من المفاتيح في `settings.data.keys`).
- الحل الجذري: **أصل منفصل** للوحة (Cloudflare Pages) و**أصل تاني** للأكاديمية والمواقع المنشورة، + headers حقيقية. الخطة كاملة في القسم ٥.

## ٢) اللي اتغيّر في الكود

| الملف | التغيير |
| --- | --- |
| `assets/vault.js` (جديد) | خزنة المفاتيح: PBKDF2-SHA256 (٣١٠ ألف لفة) + AES-GCM ٢٥٦ + ملح عشوائي. الرمز نفسه مش بيتخزن في أي مكان. مفتاح الجلسة في `sessionStorage` (للتاب الحالي بس) عشان ميسألش كل تحديث، وقفل تلقائي بعد ٣٠ دقيقة سكون. |
| `assets/app.js` | فلتر الأسرار بقى بيمسك `core.keys.v1` و`core.keys.pending.v1` كمان، فمستحيل يتكتبوا نص صريح في `localStorage`. |
| `assets/keys.js` | المفتاح المعلّق بقى بيمر على نفس المخزن بدل `localStorage` المباشر (٤ سطور). |
| `index.html` | سياسة محتوى (CSP): `default-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, وسكربتات من أصول محددة بس (jsdelivr, sheetjs, google). |
| `build/scripts.txt` | `assets/vault.js` اتضاف في الباندل بعد `app.js` وقبل `keys.js`. |
| `tests/vault.mjs` (جديد) | ٧ فحوصات: التشفير الأول، مسح النص الصريح، الفتح بمفتاح التاب، رفض الرمز الغلط، رفض الكتابة والخزنة مقفولة، الرمز الصح، وإعادة التشفير بعد أي تعديل. |

### إزاي بيشتغل من ناحية المستخدم

1. أول مرة بعد التحديث: شاشة بتطلب منه يعمل **رمز للخزنة** (٦ حروف/أرقام على الأقل). المفاتيح القديمة بتتشفّر وبتتمسح نسختها النصية.
2. بعد كده: الرمز بيتطلب مرة واحدة في أول كل تاب/فتحة للتطبيق، وبيفضل مفتوح للتاب ده.
3. زر «🔒 اقفل الخزنة» بيقفلها على طول، ولو قفلها بنفسه المفاتيح مش هتشتغل لحد ما يفتحها.
4. لو نسي الرمز: المفاتيح اللي في الخزنة مش هتفتح (ده مقصود)، لكن المفاتيح بتترجع من حسابه على السيرفر (`settings.data.keys`) لما يسجّل دخول، فيلزمه يعمل رمز جديد.

## ٣) اللي لسه مكشوف (بالترتيب حسب الخطورة)

### أ) توكن جلسة Firebase في `localStorage` — خطر عالي

- `core.auth.session` فيه توكن + refresh token. أي صفحة على نفس الأصل تقدر تقراها وتستخدمها كأنها المالك.
- قواعد Firestore بتسمح للمالك بس، فالتوكن = كل بيانات اللوحة.
- الخزنة الجديدة بتحمي المفاتيح على الجهاز، لكنها **مش** بتحمي من سرقة التوكن.

### ب) نسخة المفاتيح على السيرفر نص صريح — خطر متوسط

- `settings.data.keys` في Firestore فيها مفاتيح المزوّدين نص صريح (عشان اللوحة ترجّعها على جهاز تاني). يعني سرقة التوكن = المفاتيح.
- الحل المقترح: تشفير `settings.data.keys` بنفس رمز الخزنة قبل الرفع. الخطوة دي بتخلي سرقة التوكن متساوية مع ملف مشفّر.

### ج) CSP مش صارمة على `script-src` — خطر متوسط

- `'unsafe-inline'` و`'unsafe-eval'` لازمين دلوقتي: أدوات الإيجنت والاستوديو بتستخدم `new Function`، ومعاينات المواقع بتتحقن بـ`srcdoc` (وبتاخد سياسة الصفحة الأم)، وفيه ٣ أزرار بـ`onclick` جوه قوالب جاهزة.
- يعني CSP الحالية بتمنع **تحميل سكربت من أصل غريب** وتمنع حقن `base`/`object`، لكنها مش بتمنع `<script>` مضمّن محقون.
- الطريق للصارم: تحويل المعاينات من `srcdoc` لـ`blob:` + شيل الـ٣ `onclick` + إبقاء `'unsafe-eval'` لوحده. شغل متوسط، مش دلوقتي.

### د) GitHub Pages مش بيدعم headers — خطر متوسط

- مفيش `Content-Security-Policy` كـheader، ولا `X-Frame-Options`/`frame-ancestors`، ولا `Referrer-Policy`. الـmeta بتغطي جزء بس.
- كمان: كل ريبوهات الحساب على نفس الأصل، فأي صفحة منشورة بتشارك التخزين مع اللوحة.

### هـ) مسارات الـworker اللي بترجع 501

- `core.yy01035336255.workers.dev` فيه ١٠ مسارات معلنة بترجع 501 (ناقصة تنفيذ، مش ثغرة). محتاجة جلسة عمل لوحدها.

### و) ‏403 على أصل الـworker — أثر قياس، اتشال (٢٩ ديسمبر ٢٠٢٦)

اتقال إن الدخول من أصل الـworker (`core.yy01035336255.workers.dev`) بيرجع 403 لأن مفتاح Firebase متقيّد بـHTTP referrers على `github.io` بس. **ده مش صحيح.** القياس على متصفح حقيقي من أصل الـworker رجّع 400 `INVALID_LOGIN_CREDENTIALS` (المفتاح اتقبل) من `signInWithPassword` و`securetoken` و`accounts:lookup` و`signUp`، و`createAuthUri` رجّع 200.

الـ403 كان **أثر أداة القياس**: طلب `curl` من غير `Referer`. المفتاح مقيّد بالـreferrer فعلاً، بس القائمة فيها الأصلين:

| الطلب | النتيجة |
|---|---|
| من غير `Referer` | **403 ACCESS_DENIED** |
| `Referer: https://yy01035336255-svg.github.io/` | 400 (مقبول) |
| `Referer: https://core.yy01035336255.workers.dev/` | 400 (مقبول) |
| `Referer: https://example.com/` | 403 |

**يعني:** أي بروكسي على السيرفر من غير `Referer` هيفشل بالـ403 نفسه. لو اتعمل بروكسي يوم من الأيام، لازم يبعت `Referer` بنفسه.

## ٤) قواعد Firestore

**الحالة الحالية (في الريبو):** مالك بس، بالـuid وبالإيميل، والحذف ممنوع. اتأكدت من السيرفر إن أي طلب من غير توكن بيترجع `403 PERMISSION_DENIED` (قراءة وكتابة).

**قرار ٢٨ ديسمبر ٢٠٢٦: تأجيل النشر — مش تنفيذ.** مفيش نسخة جديدة هتتنشر دلوقتي، والنسخة المصححة تحت جاهزة لو اتنشرت يوم من الأيام.

**بديل اتنفّذ بدل تعديل القواعد:** حارس `email_verified` في الكود — `workers/core/index.ts` بيرفض أي كتابة (POST/PUT/PATCH/DELETE) من توكن إيميله مش متحقَّق، ويرجّع 403 `email_not_verified`. القراءة عادي، وصاحب المنصة بالـuid مستثنى (الـuid مش بيتزوّر). الحارس ده بيغطي أي كتابة عن طريق الـworker؛ الكتابة المباشرة من المتصفح على Firestore لسه بتتحكم بيها القواعد.

**ليه اتأجل:**

1. **مش قادرين ننشر بالاعتماد اللي عندنا.** الـworker مش service account: بيدخل بإيميل وباسورد (`WORKER_EMAIL` + `WORKER_PASSWORD` مع `FIREBASE_API_KEY`) وبياخد Firebase ID token. وFirestore Rules API بيطلب Google OAuth2 access token — الـID token مش مقبول عنده. طلب قراءة من غير توكن رجع `403 PERMISSION_DENIED`.
2. **الـuid `239d4a93-00e1-4363-b561-aac117eab53d` مجهول المصدر** — مش معروف هو بتاع حساب يوسف ولا حساب `runner2` (الـworker). النشر ممكن يقفل الدخول على يوسف، أو يقفل الـworker (ومعاه a11y والطابور والجوبز والـrate limit).
3. **الخطر اللي القواعد بتحاول تقفله نظري مش عملي:** `runner2@core-agent.local` و`yy01035336255-svg@users.noreply.github.com` حسابين موجودين بالفعل، ومحدش يقدر يسجّل بإيميل مستخدم.

**الخيارات لو اتنشرت يوم من الأيام:**

1. **يوسف يفتح Firebase console بنفسه** — بيفتح من موبايل كمان، مش لازم لابتوب. أرخص طريقة ومش محتاجة سر جديد.
2. **Service account key** بصلاحية Firebase Rules Admin — بيشتغل بالـAPI، بس ده سر دايم جديد جوه الـworker، ولو اتسرب حد ينشر قواعد على المشروع.
3. **Firebase CLI** بجلسة جوجل بتاعته: `firebase deploy --only firestore:rules --project youssef-core` — محتاج تسجيل دخول جوجل على جهاز.

**النسخة المصححة المقترحة:** التغيير الوحيد عن المنشور = شيل شرط الإيميلين من `owner()` ونسيب الـuid بس. `a11y_devices` سايبينها زي ما هي (read/create/update للمالك) — منع الكتابة فيها بيكسر تسجيل الأجهزة، لأن الـworker خاضع للقواعد زي أي مستخدم مش بيتخطاها.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function owner() {
      return request.auth != null && request.auth.uid == '239d4a93-00e1-4363-b561-aac117eab53d';
    }
    match /a11y_commands/{id} { allow read, create, update: if owner(); allow delete: if false; }
    match /a11y_devices/{id}  { allow read, create, update: if owner(); allow delete: if false; }
    match /{document=**} {
      allow read, create, update: if owner();
      allow delete: if false;
    }
  }
}
```

**الرجوع لو اتنشرت:** كل ruleset في Firebase محفوظ وثابت، والـrelease بيشاور على ruleset id — فالرجوع = ترجّع الـrelease للـid القديم. لازم يتسجل `rulesetName` الحالي من `GET /v1/projects/youssef-core/releases/cloud.firestore` قبل أي نشر، وإلا مفيش طريق رجوع سريع.

### ز) `anon execute` على دوال a11y في سوبابيز — مفتوح بشكل مقصود (٢٩ ديسمبر ٢٠٢٦)

`anon execute` على الـ٨ دوال في سوبابيز **مقصود إنه مفتوح**. السبب: `apk/a11y` 2.1 لسه بينادي `rest/v1/rpc/a11y_*`، وأي جهاز متثبّت عليه هيتقفل لو اتسحب. السحب يبقى آمن بعد ما نسخة مبنية من الكود الجديد (`e626084`) تتثبت على جهاز وتستقبل أمر واحد.

## ٥) خطة الأصل المنفصل (Cloudflare Pages)

الهدف: اللوحة تبقى على أصل لوحدها، والأكاديمية والمواقع المنشورة على أصل تاني، فمفيش صفحة منشورة تقدر تلمس تخزين اللوحة.

**الخطوات (مرة واحدة، من حساب مستر يوسف على Cloudflare):**

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. اختيار ريبو `yy01035336255-svg/core` (تفويض GitHub مرة واحدة).
3. إعدادات البناء: Build command = `node build/build.mjs && node build/pack.mjs`، Output directory = `dist`، Node version = 20.
4. بعد أول نشر: اللوحة تبقى على `https://core-XXXX.pages.dev` — أصل مختلف تمامًا عن `github.io`.
5. ملف `_headers` في جذر `dist` (يتضاف في `build/pack.mjs`) بيدي headers حقيقية:

```
/*
  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdn.sheetjs.com https://accounts.google.com https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; connect-src 'self' https: wss:
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), microphone=(self), camera=()
  X-Content-Type-Options: nosniff
  Strict-Transport-Security: max-age=31536000; includeSubDomains
```

6. **الأكاديمية**: مشروع Pages تاني (`academy`) من نفس الريبو بمجلد `academy/` كناتج نشر → أصل مختلف عن اللوحة.
7. **المواقع المنشورة** (`core/sites/*`): تتنشر على مشروع Pages التالت (`sites`)، وأي نشر من «ابدأ مشروع» يروح هناك بدل `github.io`. ده اللي بيقفل أخطر باب: صفحة مولّدة بكود مش مفهوم مش هتشارك أصل اللوحة.
8. بعد ما اللوحة تستقر على Pages، نضيف `firebase.json` → `authDomain` للدومين الجديد في إعدادات Firebase Auth (Authorized domains).
9. GitHub Pages يفضل شغال كخطة بديلة لحد ما نتأكد من كل حاجة.

**بديل:** Netlify بنفس الفكرة (بيدعم `_headers` و`netlify.toml`)، لو Cloudflare فيه مشكلة.

## ٦) اللي محتاج قرار المستخدم

1. **رمز الخزنة**: يتعمل مرة واحدة، وبيتطلب في أول كل تاب. بديله إننا نسيب المفاتيح نص صريح (الوضع القديم).
2. **نقل اللوحة على Cloudflare Pages**: بياخد ١٠ دقايق من حسابه، وبيدي أصل منفصل + headers حقيقية. من غيره، توكن الجلسة يفضل مكشوف لأي صفحة على نفس الدومين.
3. **تشفير المفاتيح على السيرفر** (`settings.data.keys`) بنفس رمز الخزنة: بيقفل أثر سرقة التوكن، بس معناه إن أي جهاز جديد محتاج الرمز عشان يجيب المفاتيح. **الحالة (٢٩ ديسمبر):** المسار الجديد مقفول — `/api/settings/keys` بيرفض أي كتابة غير مشفّرة وبيرجّع ciphertext بس، والترحيل بيستبدل أي نسخة نصية أول ما اللوحة تفتح بالخزنة. **ده البند الوحيد اللي محتاج جلسته:** التأكد إن النسخة النصية القديمة في `settings/owner` اتمسحت فعلًا مش ممكن من غير جلسته، ومتحاولش تقراها.
4. **قواعد Firestore**: **متأجلة** (قرار ٢٨ ديسمبر). مش قادرين ننشرها بالاعتماد الحالي، والـuid اللي في القاعدة مجهول، والخطر نظري. التفاصيل والخيارات في القسم ٤.

## ٧) النشر وحارس `email_verified` (٢٩ ديسمبر ٢٠٢٦)

**النشر يدوي عن قصد.** الـWorker بيتنشر بإيد الوكيل من جهاز مش من GitHub، والسر `CLOUDFLARE_API_TOKEN` **مش متسجل في GitHub Secrets**. السبب: أي push على `workers/**` كان هيطلع لايف من غير مراجعة، والمنصة عليها فلوس وبيانات. وركفلو `deploy-worker` موجود كمرجع للبناء والفحص، وخطوة الرفع بتفشل عن قصد («سر CLOUDFLARE_API_TOKEN مش موجود»). لو احتاجنا نشر تلقائي يوم من الأيام، ده قرار مستخدم جديد مش تفصيلة تقنية.

**جدول مسارات الكتابة وحارس كل واحد** (الحارس اللي بيشتغل فعلاً، مش اللي في العنوان):

| المسار (كتابة) | الحارس الفعلي | السطر | متحقَّق إزاي |
|---|---|---|---|
| `/api/tokens/*` — POST: `member-add` · `member-remove` · `register` · `revoke` · `request` · `approve` · `deny` · `grant-revoke` · `rotate` · `projects` | حارس `email_verified` على الـcaller نفسه (`resolveCaller`)، بعد التحقق وقبل `ensureMember` | `workers/core/tokens.ts:708-724` | **لايف:** حساب فايربيز إيميله مش متحقَّق → **403 `email_not_verified`** |
| `/automation` (POST) | بوابة الجلسة: `user` من `whoami` = صاحب المنصة أو `WORKER_UID` | `workers/core/index.ts:371-386` + `520` | **لايف:** نفس الحساب → **401 `sign_in_required`** |
| `/api/permissions/connect` · `/api/permissions/keys/delete` | `if (!user) return 401` قبل `permissionsRoute` | `workers/core/index.ts:502-504` | **لايف:** **401** |
| `/api/search` · `/api/ask` | مفتاح الخدمة `ask_enabled` (503) + حد لكل IP. **مفيش فحص إيميل** لأن المسار عام ومفيهوش هوية أصلاً | `workers/core/ask.ts:644` | **لايف:** **503 `service_off`** |
| `/api/route` | نفس مفتاح الخدمة | `workers/core/route.ts:101` | **لايف:** **503** |
| `/readlink` | `if (!user) return 401` (مالك/حساب خدمة بس) | `workers/core/index.ts:363-368` | **لايف:** **401** من غير توكن |
| `/api/model/generate` | جلسة فايربيز أو توكن وصول `pk_…` على المسار ده بس | `workers/core/index.ts:250` | **لايف:** `POST /api/tokens/usage` بـ`pk_` = **200** |
| `/api/settings/keys` · `/jobs` · `/schedules` · `/board` · `/forms` · `/smalldb` · `/push` · `/site` · `/cf_publish` | بوابة الجلسة | `workers/core/index.ts:371-386` | الكود (كلهم بعد سطر 388) |

**ملاحظة لازم تتقرا صح:** الحارس العام في `index.ts:316-324` (اللي اتنقل فوق `/api/tokens` و`/api/search` و`/api/ask` و`/api/route` و`/readlink`) **مش بينطبق على أي حد** في الوضع الحالي، لأن `whoami` (`workers/_shared/auth.ts:87-101`) ما بيرجّعش `user` غير لصاحب المنصة (بإيميله **ومتحقَّق**) أو لـ`WORKER_UID` — والاتنين مستثنيين في الحارس نفسه. سبناه كطبقة دفاع تانية لو `whoami` اتوسّع يوم من الأيام. الحارس اللي بيشتغل بجد على مسار كتابة هو بتاع `/api/tokens`، والباقي محمي ببوابة الجلسة (401 قبل أي كتابة) أو بمفتاح الخدمة.
