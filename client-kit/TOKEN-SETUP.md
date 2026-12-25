# تشغيل وكيل المشاريع — الخطوات اللي هتتعمل أول ما التوكن يوصل

الملف ده مكتوب **قبل** ما التوكن يوصل، عشان التشغيل يبقى ٥ دقايق مش ساعة.
كل اللي محتاج قيمة سرية بيتحط من **إعدادات الريبو**، مش في الكود.

## ١. المطلوب إضافته (Settings → Secrets and variables → Actions)

### Secrets
| الاسم | القيمة | من فين |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | التوكن اللي في الـvault | Cloudflare → My Profile → API Tokens (صلاحية **Pages : Edit**) |
| `SUPABASE_URL` | `https://jbmhwoxrvcokvsaerlla.supabase.co` | ثابت |
| `SUPABASE_SERVICE_ROLE_KEY` | مفتاح service_role | Supabase → Project Settings → API → `service_role` |
| `OWNER_UID` | معرّف حسابك في Supabase (uuid) | Supabase → Authentication → Users → المستخدم بتاعك → User UID |

### Variables
| الاسم | القيمة |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | معرّف الحساب — من Cloudflare → Workers & Pages → في يمين الصفحة **Account ID** |

> الـworkflow بيقبل `OWNER_UID` من الـsecrets أو من الـvariables (`secrets.OWNER_UID || vars.OWNER_UID`)، فحطه في المكان اللي يريحك.

## ٢. أول تشغيل تجريبي (يدوي)
1. Actions → **client-agent** → **Run workflow** → Run.
2. المتوقع في اللوج:
   - `قرأت الطلبات` بعدد الطلبات الجديدة (أو ٠ لو مفيش)
   - لكل طلب: `built` → `check 9/9` → `publish` → `https://<slug>.pages.dev`
   - ملف `client-sites.zip` في الأرتيفاكتس.
3. من غير أي طلب، التشغيل لازم يخلص بنجاح من غير نشر — ده الاختبار الأول.

## ٣. التأكد بعد التشغيل
- صف جديد في `client_runs` بحالة `done` أو `failed` وسبب واضح.
- صف الطلب في `client_requests` اتغيّر لـ`done` + فيه `url`.
- الرابط بيفتح ويعرض اسم العميل.

## ٤. لو فشل
| اللوج | السبب | الحل |
|---|---|---|
| `cloudflare_token_missing` | السر مش متسطب | ضيف `CLOUDFLARE_API_TOKEN` |
| `401 / 10000 authentication error` | التوكن مش عنده صلاحية Pages | اعمل توكن جديد بصلاحية **Pages : Edit** على الحساب الصح |
| `owner_uid_missing` | `OWNER_UID` فاضي | ضيفه (secret أو variable) |
| `check failed` | فحص التسليم رفض | الـZIP مش هينشر — شوف الفحص اللي فشل في اللوج |

## ٥. المبدأ
مفيش نشر من غير فحص ناجح · مفيش تشغيل من غير سطر في السجل · التوكن في الأسرار بس · كل مشروع على أصل (origin) مستقل.
