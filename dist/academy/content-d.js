/* محتوى الأكاديمية — الجزء ٤ من ٥: قواعد البيانات + الأمن السيبراني */
/* مسار ٧ — قواعد البيانات */
window.ACADEMY_PATHS.push({
  id: "db",
  icon: "🗄️",
  title: "قواعد البيانات",
  desc: "تخزين منظم للبيانات: جداول، استعلامات، علاقات، فهارس، ومعاملات — بلغة SQL (متوافقة مع SQLite).",
  lessons: [
    {
      id: "db-1",
      title: "يعني إيه قاعدة بيانات؟",
      mins: 6,
      body: [
        "قاعدة البيانات مكان منظم لتخزين البيانات بشكل تقدر تسأله أسئلة بسرعة: مين أعلى عميل؟ كام طلب الشهر ده؟",
        "الجدول زي شيت إكسل: أعمدة ليها أنواع ثابتة، وصفوف هي السجلات. كل جدول ليه مفتاح أساسي (id) بيميز كل صف.",
        "SQL هي اللغة اللي بتتكلم بيها مع القاعدة: إنشاء، إدخال، تعديل، استعلام."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price REAL NOT NULL
);

INSERT INTO products (name, price) VALUES ('شاشة', 3000);
INSERT INTO products (name, price) VALUES ('كيبورد', 500);

SELECT id, name, price FROM products;
-- 1 | شاشة   | 3000.0
-- 2 | كيبورد | 500.0`
      },
      exercise: "اعمل جدول clients فيه id و name و phone، وضيف عميلين.",
      solution: "الجدول بيتعمل مرة واحدة، والأعمدة ليها أنواع، والـid هو المفتاح الأساسي.",
      solCode: `CREATE TABLE clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT
);

INSERT INTO clients (name, phone) VALUES ('يوسف', '01000000000');
INSERT INTO clients (name, phone) VALUES ('منى', '01111111111');

SELECT * FROM clients;`,
      quiz: [
        { q: "المفتاح الأساسي (PRIMARY KEY) بيعمل إيه؟", options: ["بيميز كل صف بشكل فريد", "بيشفّر البيانات", "بيسرّع الطباعة"], answer: 0, why: "مفيش صفين بنفس المفتاح الأساسي." },
        { q: "NOT NULL معناها إيه؟", options: ["العمود لازم تكون له قيمة", "العمود اختياري", "العمود رقم"], answer: 0, why: "بتمنع إدخال صف من غير قيمة في العمود ده." }
      ]
    },
    {
      id: "db-2",
      title: "إنشاء جدول وأنواع البيانات",
      mins: 7,
      body: [
        "كل عمود ليه نوع: INTEGER للأرقام الصحيحة، REAL للأعداد العشرية، TEXT للنصوص، BLOB للبيانات الثنائية.",
        "ممكن تحط قيود: NOT NULL، UNIQUE (مفيش تكرار)، DEFAULT (قيمة افتراضية)، و CHECK لشرط.",
        "في Postgres الأنواع شبهها بس فيه SERIAL و UUID و TIMESTAMPTZ — الفكرة واحدة."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  age INTEGER CHECK (age >= 0),
  active INTEGER NOT NULL DEFAULT 1
);

INSERT INTO users (email, name, age) VALUES ('a@x.com', 'يوسف', 19);
INSERT INTO users (email, name, age) VALUES ('b@x.com', 'منى', 22);

SELECT * FROM users;
-- 1 | a@x.com | يوسف | 19 | 1
-- 2 | b@x.com | منى  | 22 | 1

-- ده هيفشل لأن الإيميل مكرر:
-- INSERT INTO users (email, name) VALUES ('a@x.com', 'تاني');`
      },
      exercise: "اعمل جدول orders فيه id و user_id و total و created_at، وخلي total أكبر من صفر بـ CHECK.",
      solution: "created_at بياخد الوقت الحالي تلقائيًا، وCHECK بيمنع أي قيمة صفر أو سالبة في total.",
      solCode: `CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  total REAL NOT NULL CHECK (total > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`,
      quiz: [
        { q: "UNIQUE بتعمل إيه؟", options: ["بتمنع تكرار القيمة في العمود", "بتخلي العمود إجباري", "بترتّب الجدول"], answer: 0, why: "أي محاولة إدخال قيمة مكررة بترفض." },
        { q: "DEFAULT بيحدد إيه؟", options: ["قيمة تُستخدم لو المستخدم مبعتهاش", "نوع العمود", "اسم الجدول"], answer: 0, why: "قيمة افتراضية وقت الإدخال." }
      ]
    },
    {
      id: "db-3",
      title: "إدخال وتعديل وحذف",
      mins: 7,
      body: [
        "INSERT بيضيف صفوف، UPDATE بيعدّل صفوف موجودة، DELETE بيشيل صفوف.",
        "أهم قاعدة: UPDATE و DELETE لازم يكون معاهم WHERE، وإلا هيأثروا على كل الجدول.",
        "قبل أي تعديل خطير: جرّب SELECT بنفس الشرط الأول عشان تشوف الصفوف اللي هتتأثر."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT, done INTEGER DEFAULT 0);
INSERT INTO tasks (title) VALUES ('مذاكرة'), ('تمرين'), ('مراجعة');

UPDATE tasks SET done = 1 WHERE title = 'مذاكرة';
DELETE FROM tasks WHERE title = 'تمرين';

SELECT id, title, done FROM tasks;
-- 1 | مذاكرة | 1
-- 3 | مراجعة | 0

-- شوف الأول قبل ما تمسح:
SELECT * FROM tasks WHERE done = 1;`
      },
      exercise: "ضيف 4 مهام، علّم واحدة خلصت، وامسح واحدة، وتأكد بالاستعلام.",
      solution: "بنضيف بـINSERT، نعدّل بـUPDATE مع WHERE، ونمسح بـDELETE مع WHERE، ونتأكد بـSELECT.",
      solCode: `INSERT INTO tasks (title, done) VALUES ('مذاكرة', 0), ('تمرين', 0), ('مراجعة', 0), ('قراءة', 0);
UPDATE tasks SET done = 1 WHERE title = 'مذاكرة';
DELETE FROM tasks WHERE title = 'قراءة';
SELECT * FROM tasks;`,
      quiz: [
        { q: "UPDATE من غير WHERE بيعمل إيه؟", options: ["بيعدّل كل الصفوف", "مش بيعمل حاجة", "بيمسح الجدول"], answer: 0, why: "من غير شرط، التعديل بيسري على الجدول كله." },
        { q: "إيه الأأمن قبل DELETE؟", options: ["تشغّل SELECT بنفس الشرط الأول", "تعمل نسخة احتياطية بس", "تستخدم DROP"], answer: 0, why: "كده تتأكد من الصفوف اللي هتتأثر بالظبط." }
      ]
    },
    {
      id: "db-4",
      title: "الاستعلام: SELECT و WHERE",
      mins: 8,
      body: [
        "SELECT بيختار أعمدة، WHERE بيحدد صفوف، ORDER BY بيرتّب، و LIMIT بيحدد العدد.",
        "عوامل المقارنة: = و <> و > و < و >= و <=، و LIKE للبحث في النصوص (بـ % كبديل).",
        "IN و BETWEEN و IS NULL بيسهّلوا الشروط المركّبة."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price REAL, cat TEXT);
INSERT INTO products (name, price, cat) VALUES
  ('شاشة', 3000, 'كمبيوتر'),
  ('كيبورد', 500, 'كمبيوتر'),
  ('شاحن', 150, 'موبايل'),
  ('جراب', 80, 'موبايل');

SELECT name, price FROM products
WHERE cat = 'موبايل' AND price > 100
ORDER BY price DESC;

-- شاحن | 150.0

SELECT name FROM products WHERE name LIKE 'ش%';
-- شاشة
-- شاحن`
      },
      exercise: "اطبع المنتجات اللي سعرها بين 100 و 1000، مرتبة من الأرخص للأغلى.",
      solution: "BETWEEN بيحدد المدى، وORDER BY ASC بيرتب من الأرخص للأغلى.",
      solCode: `SELECT name, price
FROM products
WHERE price BETWEEN 100 AND 1000
ORDER BY price ASC;`,
      quiz: [
        { q: "ORDER BY price DESC بيرتّب إزاي؟", options: ["من الأغلى للأرخص", "من الأرخص للأغلى", "أبجدي"], answer: 0, why: "DESC تنازلي، ASC تصاعدي (الافتراضي)." },
        { q: "LIKE 'ش%' بيدور على إيه؟", options: ["أي نص يبدأ بحرف الشين", "أي نص فيه شين", "النص اللي بينتهي بشين"], answer: 0, why: "% بعد الحرف معناها أي حاجة بعده." }
      ]
    },
    {
      id: "db-5",
      title: "التجميع: COUNT و SUM و GROUP BY",
      mins: 8,
      body: [
        "دوال التجميع بتحوّل صفوف كتير لرقم واحد: COUNT عدد، SUM مجموع، AVG متوسط، MAX و MIN.",
        "GROUP BY بيقسّم الصفوف لمجموعات، وكل مجموعة بتطلع سطر واحد.",
        "HAVING بيفلتر المجموعات بعد التجميع (مش زي WHERE اللي بيفلتر قبل التجميع)."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE orders (id INTEGER PRIMARY KEY, city TEXT, total REAL);
INSERT INTO orders (city, total) VALUES
  ('الجيزة', 300), ('القاهرة', 550), ('الجيزة', 200), ('أسوان', 150);

SELECT COUNT(*) AS orders_count, SUM(total) AS revenue FROM orders;
-- 4 | 1200.0

SELECT city, SUM(total) AS total, COUNT(*) AS n
FROM orders
GROUP BY city
ORDER BY total DESC;
-- القاهرة | 550.0 | 1
-- الجيزة  | 500.0 | 2
-- أسوان   | 150.0 | 1

SELECT city, SUM(total) AS total FROM orders GROUP BY city HAVING total > 300;`
      },
      exercise: "احسب عدد الطلبات ومتوسط قيمتها لكل مدينة، واطبع المدن اللي مجموعها أكبر من 400.",
      solution: "GROUP BY بتجمع الصفوف لكل مدينة، وHAVING بتفلتر على نتيجة التجميع (مش على الصفوف).",
      solCode: `SELECT city,
       COUNT(*) AS orders_count,
       AVG(total) AS avg_total,
       SUM(total) AS sum_total
FROM orders
GROUP BY city
HAVING SUM(total) > 400;`,
      quiz: [
        { q: "الفرق بين WHERE و HAVING؟", options: ["WHERE قبل التجميع، وHAVING بعده", "مفيش فرق", "HAVING للترتيب"], answer: 0, why: "WHERE بيفلتر الصفوف، HAVING بيفلتر نتائج المجموعات." },
        { q: "COUNT(*) بترجّع إيه؟", options: ["عدد الصفوف", "مجموع القيم", "أكبر قيمة"], answer: 0, why: "بتعدّ الصفوف في المجموعة." }
      ]
    },
    {
      id: "db-6",
      title: "المفاتيح والعلاقات",
      mins: 8,
      body: [
        "العلاقة بين جدولين بتتحقق بمفتاح أجنبي (FOREIGN KEY): عمود في الجدول التاني بيشاور على المفتاح الأساسي.",
        "ده بيمنع بيانات يتيمة: مينفعش تضيف طلب لعميل مش موجود.",
        "أنواع العلاقات: واحد لواحد، واحد لكثير (عميل → طلبات)، وكثير لكثير (بتتحل بجدول وسيط)."
      ],
      code: {
        lang: "sql",
        text: `PRAGMA foreign_keys = ON;

CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  total REAL NOT NULL
);

INSERT INTO clients (name) VALUES ('يوسف'), ('منى');
INSERT INTO orders (client_id, total) VALUES (1, 300), (1, 200), (2, 500);

SELECT clients.name, SUM(orders.total) AS total
FROM clients JOIN orders ON orders.client_id = clients.id
GROUP BY clients.id;

-- يوسف | 500.0
-- منى  | 500.0

-- ده هيفشل: عميل مش موجود
-- INSERT INTO orders (client_id, total) VALUES (99, 100);`
      },
      exercise: "اعمل جدولين: فئات ومنتجات، واربط كل منتج بفئة، وجرّب تضيف منتج لفئة مش موجودة.",
      solution: "المفتاح الأجنبي بيمنع إضافة منتج لفئة مش موجودة، وبيرمي خطأ FOREIGN KEY constraint failed.",
      solCode: `CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id)
);

INSERT INTO categories (name) VALUES ('إلكترونيات');
INSERT INTO products (name, category_id) VALUES ('سماعة', 1);
INSERT INTO products (name, category_id) VALUES ('وهمي', 99);   -- هيفشل`,
      quiz: [
        { q: "المفتاح الأجنبي بيمنع إيه؟", options: ["إدخال صف بيشاور على صف مش موجود", "تكرار الأسماء", "الترتيب"], answer: 0, why: "بيضمن سلامة العلاقة بين الجدولين." },
        { q: "علاقة كثير لكثير بتتحل إزاي؟", options: ["بجدول وسيط فيه مفتاحين", "بعمود نص فيه أرقام", "مبتتحلش"], answer: 0, why: "جدول ربط بين الطرفين." }
      ]
    },
    {
      id: "db-7",
      title: "الربط (JOIN)",
      mins: 9,
      body: [
        "JOIN بيجمع صفوف من جدولين حسب شرط الربط. INNER JOIN بيرجّع المطابق بس، LEFT JOIN بيرجّع كل صفوف الشمال حتى لو مفيش مطابقة.",
        "LEFT JOIN مفيد لما تحب تلاقي العملاء اللي ملهمش طلبات (القيمة بتطلع NULL).",
        "دايمًا حدد الأعمدة بالجدول (clients.name) عشان ما يحصلش لبس."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE orders (id INTEGER PRIMARY KEY, client_id INTEGER, total REAL);

INSERT INTO clients (name) VALUES ('يوسف'), ('منى'), ('علي');
INSERT INTO orders (client_id, total) VALUES (1, 300), (2, 500);

-- كل العملاء ومعاهم مجموع طلباتهم (حتى اللي ملهوش طلبات)
SELECT clients.name, COALESCE(SUM(orders.total), 0) AS total
FROM clients
LEFT JOIN orders ON orders.client_id = clients.id
GROUP BY clients.id
ORDER BY total DESC;

-- منى  | 500.0
-- يوسف | 300.0
-- علي  | 0`
      },
      exercise: "استخدم LEFT JOIN عشان تلاقي العملاء اللي معملوش ولا طلب.",
      solution: "LEFT JOIN بيرجّع كل العملاء حتى اللي مفيش لهم طلبات، وبنفلتر بـIS NULL.",
      solCode: `SELECT c.name
FROM clients c
LEFT JOIN orders o ON o.user_id = c.id
WHERE o.id IS NULL;`,
      quiz: [
        { q: "LEFT JOIN بيرجّع إيه؟", options: ["كل صفوف الجدول الشمال حتى بدون مطابقة", "المطابق بس", "كل الجدولين بترتيب"], answer: 0, why: "غير المطابق بيطلع بأعمدة NULL من اليمين." },
        { q: "COALESCE(SUM(x), 0) بتفيد إيه؟", options: ["بتحوّل NULL لصفر", "بتحذف الصف", "بترتّب النتيجة"], answer: 0, why: "مجموع صفوف فاضية بيطلع NULL، وCOALESCE بترجّع 0." }
      ]
    },
    {
      id: "db-8",
      title: "الفهارس والأداء",
      mins: 8,
      body: [
        "الفهرس (INDEX) بيخلي البحث في عمود أسرع بكتير، زي فهرس الكتاب. بس بياخد مساحة وبيبطّئ الإدخال شوية.",
        "افهرس الأعمدة اللي بتستخدمها في WHERE و JOIN و ORDER BY، مش كل عمود.",
        "EXPLAIN QUERY PLAN بيقولك القاعدة هتنفّذ الاستعلام إزاي — لو لقيت SCAN على جدول كبير، فكّر في فهرس."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, city TEXT);
INSERT INTO users (email, city) VALUES
  ('a@x.com', 'الجيزة'), ('b@x.com', 'القاهرة');

CREATE INDEX idx_users_email ON users(email);

EXPLAIN QUERY PLAN SELECT * FROM users WHERE email = 'a@x.com';
-- SEARCH users USING INDEX idx_users_email (email=?)

-- الفهرسة بتمنع التكرار لو UNIQUE
CREATE UNIQUE INDEX idx_users_email_unique ON users(email);`
      },
      exercise: "اعمل فهرس على عمود المدينة، وقارن خطة التنفيذ قبل وبعد بـ EXPLAIN QUERY PLAN.",
      solution: "الفهرس بيخلي البحث على المدينة أسرع، وEXPLAIN QUERY PLAN بيوضح الفرق: من SCAN كامل لـSEARCH بالفهرس.",
      solCode: `EXPLAIN QUERY PLAN SELECT * FROM clients WHERE city = 'القاهرة';
CREATE INDEX idx_clients_city ON clients(city);
EXPLAIN QUERY PLAN SELECT * FROM clients WHERE city = 'القاهرة';`,
      quiz: [
        { q: "الفهرس بيسرّع إيه؟", options: ["البحث في العمود", "الإدخال", "المساحة"], answer: 0, why: "بيقلل عدد الصفوف اللي القاعدة بتقراها." },
        { q: "ليه مش بنفهرس كل الأعمدة؟", options: ["بياخد مساحة وبيبطّئ الكتابة", "ممنوع في SQL", "بيغيّر البيانات"], answer: 0, why: "كل فهرس لازم يتحدّث مع كل إدخال أو تعديل." }
      ]
    },
    {
      id: "db-9",
      title: "المعاملات (Transactions)",
      mins: 8,
      body: [
        "المعاملة مجموعة أوامر بتتنفذ كلها أو مفيش ولا واحد. مثال: تحويل فلوس = خصم من حساب وإضافة للتاني.",
        "BEGIN بيفتح المعاملة، COMMIT بيحفظ، ROLLBACK بيرجع كل حاجة زي ما كانت.",
        "ده اللي بيمنع حالة «اتخصم ومحدش استلم» لو حصل خطأ في النص."
      ],
      code: {
        lang: "sql",
        text: `CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT, balance REAL);
INSERT INTO accounts (name, balance) VALUES ('يوسف', 1000), ('منى', 500);

BEGIN;
UPDATE accounts SET balance = balance - 200 WHERE id = 1;
UPDATE accounts SET balance = balance + 200 WHERE id = 2;
COMMIT;

SELECT * FROM accounts;
-- 1 | يوسف | 800.0
-- 2 | منى  | 700.0

-- ولو حصل خطأ:
BEGIN;
UPDATE accounts SET balance = balance - 1000 WHERE id = 1;
ROLLBACK;
SELECT balance FROM accounts WHERE id = 1;   -- 800.0 زي ما هي`
      },
      exercise: "اعمل معاملة تحوّل 100 من حساب لتاني، وبعدها جرّب ROLLBACK وشوف الأرصدة رجعت.",
      solution: "المعاملة بتخلي العمليتين يا ينجحوا كلهم يا مفيش حاجة تحصل؛ ROLLBACK بيرجع الأرصدة زي ما كانت.",
      solCode: `BEGIN TRANSACTION;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
ROLLBACK;   -- جرّبها مرة، وبعدين COMMIT بدالها

SELECT id, balance FROM accounts;`,
      quiz: [
        { q: "ROLLBACK بيعمل إيه؟", options: ["بيرجع التغييرات اللي في المعاملة", "بيحفظ التغييرات", "بيمسح الجدول"], answer: 0, why: "بيلغي كل ما عملته المعاملة." },
        { q: "ليه المعاملة مهمة في التحويلات؟", options: ["عشان الطرفين يتأثروا مع بعض أو مفيش", "عشان أسرع", "عشان النسخ الاحتياطي"], answer: 0, why: "بتمنع نص عملية يتحفظ ونصها لأ." }
      ]
    },
    {
      id: "db-10",
      title: "الأمان: SQL Injection",
      mins: 9,
      body: [
        "لو بنيت استعلام بدمج نص المستخدم مباشرة، حد يقدر يحقن أوامر SQL — ده أخطر خطأ في تطبيقات الويب.",
        "الحل: الاستعلامات المُعاملة (parameterized queries)، اللي بتفصل الكود عن البيانات.",
        "كمان: أقل صلاحيات ممكنة للمستخدم، وتشفير الاتصال، ونسخ احتياطي منتظم."
      ],
      code: {
        lang: "python",
        text: `import sqlite3

conn = sqlite3.connect(":memory:")
conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password TEXT)")
conn.execute("INSERT INTO users (email, password) VALUES ('a@x.com', 'hash1'), ('b@x.com', 'hash2')")
conn.commit()

user_input = "' OR 1=1 --"

# ❌ خطر: دمج مباشر
bad = "SELECT * FROM users WHERE email = '" + user_input + "'"
print("استعلام خطير:", bad)
print("نتيجة:", len(conn.execute(bad).fetchall()), "صف")   # 2 صف — كل الصفوف!

# ✅ الصح: استعلام مُعامل
rows = conn.execute("SELECT * FROM users WHERE email = ?", (user_input,)).fetchall()
print("نتيجة آمنة:", len(rows), "صف")   # 0 صف`
      },
      exercise: "اكتب استعلام بيدور على إيميل باستخدام ? بدل الدمج، وجرّب تدخل نص فيه علامة اقتباس.",
      solution: "الـ? بيمنع الدمج، فالنص اللي فيه علامة اقتباس بيتعامل كقيمة عادية مش كود.",
      solCode: `SELECT * FROM users WHERE email = ?;
-- القيمة بتمرر لوحدها في الكود:
-- db.get(sql, [userInput])`,
      quiz: [
        { q: "أفضل حماية من SQL Injection؟", options: ["استعلامات مُعاملة (?)", "تصغير حجم النص", "تشفير اسم المستخدم"], answer: 0, why: "الفصل بين الكود والبيانات بيمنع تفسير المدخل كأمر." },
        { q: "المدخل \"' OR 1=1 --\" بيعمل إيه لو اتدمج؟", options: ["بيخلي الشرط صحيح لكل الصفوف", "بيمسح الجدول", "بيبطّئ الاستعلام"], answer: 0, why: "ده مثال كلاسيكي بيسرّب كل الصفوف." }
      ]
    }
  ]
});
/* مسار ٨ — الأمن السيبراني والهاكر الأخلاقي */
window.ACADEMY_PATHS.push({
  id: "sec",
  icon: "🛡️",
  title: "الأمن السيبراني",
  desc: "تحمي نفسك ومشروعك: كلمات سر قوية، تشفير وتجزئة، تصيّد، أمان الويب، واختبار أخلاقي بموافقة.",
  lessons: [
    {
      id: "sec-1",
      title: "التفكير الأمني",
      mins: 7,
      body: [
        "الأمن مش برنامج بتثبّته، ده تفكير: إيه اللي ممكن يضرني؟ مين يقدر يوصله؟ وإيه اللي يحصل لو حصل؟",
        "أي نظام بيتقاس بتلات حاجات: السرية (محدش يشوف)، السلامة (محدش يعدّل)، والإتاحة (شغال لما أحتاجه).",
        "سطح الهجوم = كل نقطة ممكن حد يدخل منها: لينك، فورم، حساب، ملف، حتى موظف بيجاوب على تليفون."
      ],
      code: {
        lang: "python",
        text: `# جدول بسيط لتقييم المخاطر: احتمال × تأثير
risks = [
    {"name": "كلمة سر ضعيفة", "chance": 3, "impact": 3},
    {"name": "نسخة احتياطية قديمة", "chance": 2, "impact": 2},
    {"name": "لينك تصيّد", "chance": 3, "impact": 2},
]

for r in risks:
    r["score"] = r["chance"] * r["impact"]

for r in sorted(risks, key=lambda x: -x["score"]):
    print(r["name"], "→", r["score"])
# كلمة سر ضعيفة → 9
# لينك تصيّد → 6
# نسخة احتياطية قديمة → 4`
      },
      exercise: "اعمل جدول مخاطر لموقعك: 4 نقاط ضعف، وقيّم كل واحدة من 1 لـ 3 في الاحتمال والتأثير.",
      solution: "جدول مخاطر بسيط: كل نقطة ضعف ليها احتمال (1-3) وتأثير (1-3)، والضرب بيرتب أولوياتك.",
      solCode: `| # | نقطة الضعف | الاحتمال | التأثير | الدرجة | الأولوية |
|---|------------|----------|---------|--------|----------|
| 1 | كلمة سر ضعيفة | 3 | 3 | 9 | عالية |
| 2 | مفيش HTTPS | 2 | 3 | 6 | متوسطة |
| 3 | أسرار في المستودع | 2 | 3 | 6 | متوسطة |
| 4 | مفيش نسخة احتياطية | 1 | 3 | 3 | منخفضة |`,
      quiz: [
        { q: "الإتاحة (Availability) معناها إيه؟", options: ["الخدمة شغالة لما أحتاجها", "البيانات مشفرة", "المستخدم مسجّل"], answer: 0, why: "جزء من ثالوث CIA: سرية، سلامة، إتاحة." },
        { q: "سطح الهجوم إيه؟", options: ["كل نقطة ممكن حد يدخل منها", "عدد المستخدمين", "حجم السيرفر"], answer: 0, why: "كل ما يقل، كل ما يبقى أسهل تأمينه." }
      ]
    },
    {
      id: "sec-2",
      title: "كلمات السر والتخزين الآمن",
      mins: 8,
      body: [
        "كلمة السر القوية طويلة (12 حرف+) ومش كلمة من القاموس، ومختلفة لكل موقع، وبتتحفظ في مدير كلمات.",
        "مينفعش تخزّن كلمة السر كنص. بتخزّن تجزئتها (hash) مع ملح (salt) عشوائي لكل مستخدم.",
        "الملح بيمنع جداول التجزئة الجاهزة، وبطء الخوارزمية (زي bcrypt) بيمنع التخمين السريع."
      ],
      code: {
        lang: "python",
        text: `import hashlib
import secrets

def hash_password(password):
    salt = secrets.token_hex(16)          # ملح عشوائي لكل مستخدم
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt), 200000
    ).hex()
    return salt + "$" + digest

def verify(password, stored):
    salt, digest = stored.split("$")
    check = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt), 200000
    ).hex()
    return secrets.compare_digest(check, digest)

stored = hash_password("MyStrongPass123")
print(verify("MyStrongPass123", stored))   # True
print(verify("wrong", stored))             # False`
      },
      exercise: "جرّب تخزّن نفس كلمة السر مرتين وشوف إن التجزئة مختلفة (بسبب الملح).",
      solution: "التجزئة بنفس كلمة السر بتطلع مختلفة لأن كل مرة بيتضاف «ملح» عشوائي — ده بيمنع جداول التجزئة الجاهزة.",
      solCode: `import hashlib, os

def hash_password(pw, salt=None):
    salt = salt or os.urandom(16)
    return salt.hex() + "$" + hashlib.sha256(salt + pw.encode()).hexdigest()

print(hash_password("123456"))
print(hash_password("123456"))   # مختلفين مع إن كلمة السر واحدة`,
      quiz: [
        { q: "ليه بنضيف ملح (salt) للتجزئة؟", options: ["عشان كل مستخدم يطلع تجزئة مختلفة", "عشان التجزئة تبقى أقصر", "عشان السرعة"], answer: 0, why: "الملح بيمنع مقارنة التجزئات الجاهزة." },
        { q: "ينفع نخزّن كلمة السر نفسها في القاعدة؟", options: ["لأ، نخزّن تجزئة + ملح", "أيوه لو مشفرة بالاسم", "أيوه لو الجدول صغير"], answer: 0, why: "لو القاعدة اتسرّبت، كلمات السر بتتكشف فورًا." }
      ]
    },
    {
      id: "sec-3",
      title: "التجزئة والتشفير",
      mins: 8,
      body: [
        "التجزئة (hash) اتجاه واحد: من النص لسلسلة ثابتة الطول، ومينفعش ترجع النص. تستخدم للتحقق من السلامة وكلمات السر.",
        "التشفير اتجاهين بمفتاح: بتشفر وبترجع تفك. تستخدم لحماية بيانات محتاجة تتقرا (رسالة، ملف).",
        "HMAC بيجمع التجزئة مع مفتاح سري، عشان تتأكد إن الرسالة ما اتغيرتش ومصدرها معروف."
      ],
      code: {
        lang: "python",
        text: `import hashlib
import hmac

print(hashlib.sha256("مرحبا".encode()).hexdigest()[:16])
# أول 16 حرف من التجزئة — نفس النص دايمًا نفس التجزئة

secret = b"my-secret-key"
message = b"transfer:100"
signature = hmac.new(secret, message, hashlib.sha256).hexdigest()
print(len(signature))   # 64

# التحقق من إن الرسالة ما اتغيرتش
print(hmac.compare_digest(
    signature,
    hmac.new(secret, b"transfer:100", hashlib.sha256).hexdigest()
))   # True

print(hmac.compare_digest(
    signature,
    hmac.new(secret, b"transfer:900", hashlib.sha256).hexdigest()
))   # False`
      },
      exercise: "اعمل HMAC لرسالة، غيّر حرف واحد فيها، وتأكد إن التحقق بيرفض.",
      solution: "HMAC بيعتمد على المفتاح + الرسالة، وأي تغيير حرف واحد بيخلي التوقيع مختلف تمامًا فبيرفض.",
      solCode: `import hmac, hashlib

key = b"secret-key"
msg = b"transfer 100"
sig = hmac.new(key, msg, hashlib.sha256).hexdigest()

tampered = b"transfer 900"
print(hmac.compare_digest(sig, hmac.new(key, tampered, hashlib.sha256).hexdigest()))  # False`,
      quiz: [
        { q: "التجزئة ينفع ترجع منها النص الأصلي؟", options: ["لأ، اتجاه واحد", "أيوه بالمفتاح", "أيوه لو قصيرة"], answer: 0, why: "الهاش دالة اتجاه واحد." },
        { q: "HMAC بيفيد في إيه؟", options: ["التأكد إن الرسالة ما اتعدلتش ومصدرها معروف", "ضغط الملفات", "تسريع الشبكة"], answer: 0, why: "تجزئة بمفتاح سري بتمنع التلاعب." }
      ]
    },
    {
      id: "sec-4",
      title: "التصيّد والهندسة الاجتماعية",
      mins: 7,
      body: [
        "أغلب الاختراقات بتبدأ برسالة: «حسابك هيتقفل، ادخل من اللينك ده». الهدف ياخد كلمة السر أو كود التحقق.",
        "علامات الخطر: دومين غريب، استعجال، طلب كود، أخطاء لغوية، ومرفق غريب.",
        "القاعدة الذهبية: ادخل الموقع بنفسك من المتصفح، ومتستخدمش لينك جاي في رسالة. والكود اللي بيوصلك متقولوش لحد."
      ],
      code: {
        lang: "python",
        text: `from urllib.parse import urlparse

def looks_phishy(url):
    host = urlparse(url).netloc.lower()
    # الدومين الحقيقي هو آخر جزئين
    parts = host.split(".")
    real = ".".join(parts[-2:]) if len(parts) >= 2 else host
    trusted = {"google.com", "github.com", "supabase.co"}
    return real not in trusted

print(looks_phishy("https://accounts.google.com/login"))      # False
print(looks_phishy("https://google.com.secure-login.ru/x"))   # True
print(looks_phishy("https://github.com"))                     # False`
      },
      exercise: "خد 5 لينكات من رسايل عندك، واطبع الدومين الحقيقي لكل واحد بالفانكشن دي.",
      solution: "بناخد الدومين بس من اللينك — ده اللي بيحدد مين صاحب الموقع فعلًا، مش شكل اللينك.",
      solCode: `from urllib.parse import urlparse

links = [
    "https://github.com/yy01035336255-svg/core",
    "https://github.com.evil-site.com/login",
    "http://paypal-secure.example.net/verify",
]

for l in links:
    print(urlparse(l).netloc, "->", urlparse(l).hostname)`,
      quiz: [
        { q: "إيه أخطر علامة في رسالة؟", options: ["طلب كود تحقق أو كلمة سر", "وجود صورة", "طول الرسالة"], answer: 0, why: "مفيش جهة شرعية بتطلب كود التحقق منك." },
        { q: "لو اللينك شكله زي google.com.secure-login.ru؟", options: ["الدومين الحقيقي secure-login.ru — تصيّد", "الدومين google.com", "آمن"], answer: 0, why: "الدومين الحقيقي هو آخر جزئين قبل المسار." }
      ]
    },
    {
      id: "sec-5",
      title: "أمان الويب: XSS و CSRF و HTTPS",
      mins: 9,
      body: [
        "XSS: كود جافاسكريبت بيتحط في الصفحة عن طريق مدخل مستخدم، وبيشتغل في متصفح حد تاني. الحماية: textContent بدل innerHTML، وتهريب المخرجات.",
        "CSRF: موقع تاني بيخلي متصفح المستخدم يبعت طلب باسمه وانت مسجّل دخول. الحماية: CSRF token و SameSite cookies.",
        "HTTPS بيمنع التنصّت على البيانات في الطريق، و HSTS بيجبر المتصفح يستخدمه دايمًا."
      ],
      code: {
        lang: "javascript",
        text: `// ❌ خطر: مدخل المستخدم كـ HTML
// element.innerHTML = userInput;   // <img src=x onerror=alert(1)>

// ✅ آمن: كنص عادي
const element = document.getElementById("out");
const userInput = "<img src=x onerror=alert(1)>";
element.textContent = userInput;   // بتظهر كنص ومش بتتنفذ

// ✅ لو محتاج تعرض HTML، نضّفه الأول أو استخدم مكتبة تعقيم
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

console.log(escapeHtml("<b>hi</b>"));   // &lt;b&gt;hi&lt;/b&gt;`
      },
      exercise: "خد فورم بيعرض اسم المستخدم، وغيّره من innerHTML لـ textContent، وجرّب تدخل وسم HTML.",
      solution: "textContent بيعرض النص زي ما هو؛ innerHTML بينفذ أي وسم جواه — وده مدخل XSS.",
      solCode: `<input id="name" placeholder="اسمك">
<p id="out"></p>

<script>
  document.getElementById("name").addEventListener("input", (e) => {
    document.getElementById("out").textContent = e.target.value;   // آمن
    // document.getElementById("out").innerHTML = e.target.value;  // خطر
  });
</script>`,
      quiz: [
        { q: "XSS بيحصل بسبب إيه؟", options: ["عرض مدخل المستخدم كـ HTML من غير تعقيم", "استخدام HTTPS", "ضغط الصور"], answer: 0, why: "الكود بيتنفذ في متصفح الزائر." },
        { q: "أفضل حماية من XSS في العرض؟", options: ["textContent أو تعقيم المخرجات", "إخفاء العنصر", "تعطيل الجافاسكريبت"], answer: 0, why: "الفصل بين النص والكود بيمنع التنفيذ." }
      ]
    },
    {
      id: "sec-6",
      title: "الأسرار وصلاحيات الملفات",
      mins: 8,
      body: [
        "المفتاح أو كلمة السر ما تتكتبش في الكود ولا تترفع على GitHub. تحطها في متغيرات بيئة أو إعدادات محلية.",
        "أضف ملف .env لـ .gitignore قبل أول commit، ولو رفعت مفتاح بالغلط اعتبره محروق وغيّره فورًا.",
        "صلاحيات الملفات على لينكس: chmod 600 للملفات السرية (المالك بس يقرا ويكتب)."
      ],
      code: {
        lang: "bash",
        text: `# .gitignore قبل أي رفع
echo ".env" >> .gitignore
echo "*.key" >> .gitignore

# صلاحيات آمنة للملف السري
chmod 600 .env
ls -l .env
# -rw------- 1 user user  ... .env

# في السكربت: اقرا من البيئة مش من الكود
# python:
#   import os
#   key = os.environ["API_KEY"]`
      },
      exercise: "اعمل ملف .env، ضيفه لـ .gitignore، واضبط صلاحياته 600، وتأكد بـ git status إنه مش هيترفع.",
      solution: "الملف بيتضاف لـ.gitignore قبل أول commit، والصلاحيات 600 يعني المقروء والكاتب بس (انت).",
      solCode: `touch .env
echo ".env" >> .gitignore
chmod 600 .env
git status --short          # لازم .env ميبانش خالص`,
      quiz: [
        { q: "لو رفعت مفتاح على GitHub بالغلط، تعمل إيه؟", options: ["تغيّره فورًا لأنه بقى مكشوف", "تمسح الكوميت بس", "متقلقش"], answer: 0, why: "النسخ والمحفوظات ممكن تحتفظ بيه، فالتغيير هو الحل الوحيد." },
        { q: "chmod 600 معناها إيه؟", options: ["المالك بس يقرا ويكتب", "الكل يقرا", "الملف للقراءة فقط"], answer: 0, why: "6 = قراءة وكتابة للمالك، وصفر للباقي." }
      ]
    },
    {
      id: "sec-7",
      title: "الشبكات والمنافذ",
      mins: 8,
      body: [
        "كل خدمة على الجهاز بتسمع على منفذ (port): 80 و443 للويب، 22 لـ SSH، 5432 لـ Postgres.",
        "المنفذ المفتوح على الإنترنت = باب. قفل اللي مش محتاجه، وخلي الباقي ورا جدار حماية.",
        "أدوات الفحص زي nmap بتقولك المنافذ المفتوحة — بس استخدمها على أجهزة تملكها أو بإذن مكتوب."
      ],
      code: {
        lang: "bash",
        text: `# على لينكس/ماك: المنافذ اللي بتسمع
ss -tulpn 2>/dev/null || netstat -an | head -20

# على ويندوز (PowerShell):
# Get-NetTCPConnection -State Listen | Select-Object LocalPort

# المنافذ الشائعة:
# 22 SSH · 80 HTTP · 443 HTTPS · 5432 PostgreSQL · 3306 MySQL`
      },
      exercise: "اعرف المنافذ المفتوحة على جهازك، ودوّر على أي خدمة مش محتاجها وقفلها.",
      solution: "بنشوف المنافذ اللي بتسمع، وأي خدمة مش محتاجها بنقفلها.",
      solCode: `# لينكس / ماك
ss -tulpn | grep LISTEN
# ويندوز
netstat -ano | findstr LISTENING

# قفل خدمة مش محتاجها (مثال)
sudo systemctl stop cups`,
      quiz: [
        { q: "المنفذ 443 بيستخدم في إيه؟", options: ["HTTPS", "SSH", "قواعد البيانات"], answer: 0, why: "443 هو المنفذ الافتراضي للويب المشفر." },
        { q: "إمتى ينفع تفحص شبكة بـ nmap؟", options: ["على أجهزتك أو بإذن مكتوب", "على أي شبكة", "على شبكة الجيران"], answer: 0, why: "الفحص بدون إذن مخالف للقانون والأخلاق." }
      ]
    },
    {
      id: "sec-8",
      title: "الهاكر الأخلاقي: المنهجية",
      mins: 9,
      body: [
        "الاختبار الأخلاقي = اختبار اختراق بإذن مكتوب وبحدود واضحة (أي أنظمة، أي وقت، وإيه المسموح).",
        "المنهجية: جمع معلومات → فحص → استغلال ضعف مسموح → توثيق → إصلاح → إعادة اختبار.",
        "القاعدة: متعملش أي حاجة على نظام مش بتاعك من غير إذن. الاختبار بدون إذن اسمه اختراق، مش أمن."
      ],
      code: {
        lang: "python",
        text: `# نموذج تقرير ضعف — الشكل اللي أي فريق أمن بيقبله
finding = {
    "title": "منفذ إدارة مفتوح على الإنترنت",
    "severity": "عالية",
    "where": "server-1:8080",
    "how": "المنفذ متاح من أي IP بدون قيد",
    "impact": "أي حد يقدر يوصل لواجهة الإدارة ويجرّب يدخل",
    "fix": "قصر الوصول على IPs محددة أو VPN + كلمة سر قوية",
    "verify": "أعيد الفحص بعد الإصلاح واتأكد إن المنفذ مقفول",
}

for k, v in finding.items():
    print(k + ":", v)`
      },
      exercise: "اكتب تقرير ضعف لموقعك بنفس الشكل: عنوان، خطورة، مكان، طريقة الاكتشاف، التأثير، الحل.",
      solution: "تقرير الضعف لازم يوصف المكان والتأثير والحل بشكل تقدر أي حد تاني ينفذه منه.",
      solCode: `العنوان: عرض غير آمن للاسم في صفحة البروفايل (XSS)
الخطورة: عالية (تنفيذ كود في متصفح المستخدم)
المكان: profile.html — السطر اللي بيستخدم innerHTML
طريقة الاكتشاف: كتبت <img src=x onerror=alert(1)> في خانة الاسم
التأثير: ممكن يسرق الجلسة أو يعمل أفعال باسم المستخدم
الحل: استخدام textContent بدل innerHTML + تنقية أي HTML مسموح`,
      quiz: [
        { q: "أول شرط في الاختبار الأخلاقي؟", options: ["إذن مكتوب وحدود واضحة", "استخدام أدوات مدفوعة", "السرعة"], answer: 0, why: "من غير إذن، الاختبار جريمة مش خدمة." },
        { q: "آخر خطوة في المنهجية؟", options: ["إعادة الاختبار بعد الإصلاح", "الاستغلال", "كتابة التقرير"], answer: 0, why: "لازم تتأكد إن الإصلاح شغال فعلًا." }
      ]
    },
    {
      id: "sec-9",
      title: "السجلات والمراقبة",
      mins: 7,
      body: [
        "السجل (log) هو اللي بيحكيلك إيه اللي حصل: مين دخل، إمتى، ومنين. من غيره مش هتعرف إن حصل اختراق.",
        "سجّل الأحداث المهمة: تسجيل دخول فاشل، تغيير كلمة سر، حذف بيانات، أخطاء السيرفر.",
        "متسجّلش كلمات السر ولا المفاتيح ولا بيانات بطاقات في السجل — السجل نفسه بيتقرا من ناس كتير."
      ],
      code: {
        lang: "python",
        text: `import json
from datetime import datetime

def log_event(level, event, **details):
    entry = {
        "at": datetime.now().isoformat(timespec="seconds"),
        "level": level,
        "event": event,
    }
    entry.update(details)
    line = json.dumps(entry, ensure_ascii=False)
    with open("app.log", "a", encoding="utf-8") as f:
        f.write(line + "\\n")
    return line

print(log_event("info", "login_ok", user="يوسف", ip="10.0.0.5"))
print(log_event("warn", "login_failed", user="يوسف", tries=3))
print(log_event("error", "db_timeout", ms=3200))`
      },
      exercise: "ضيف تسجيل لدخول ناجح وفاشل في أي سكربت، واقرا الملف واطبع عدد المحاولات الفاشلة.",
      solution: "بنكتب سطر لكل محاولة بالتاريخ والنتيجة، وبنعد الفاشلة بقراءة الملف.",
      solCode: `from datetime import datetime

def log(ok, user):
    with open("auth.log", "a", encoding="utf-8") as f:
        f.write(f"{datetime.now().isoformat()} {user} {'OK' if ok else 'FAIL'}\\n")

log(True, "youssef")
log(False, "youssef")
log(False, "admin")

fails = sum(1 for line in open("auth.log", encoding="utf-8") if "FAIL" in line)
print("محاولات فاشلة:", fails)`,
      quiz: [
        { q: "إيه اللي مينفعش يتكتب في السجل؟", options: ["كلمات السر والمفاتيح", "اسم المستخدم", "وقت الحدث"], answer: 0, why: "السجل بيتقرا من فريق واسع، فالأسرار ما تتحطش فيه." },
        { q: "ليه نسجّل المحاولات الفاشلة؟", options: ["عشان نكتشف محاولات التخمين", "عشان الملف يبقى أكبر", "مفيش سبب"], answer: 0, why: "محاولات فاشلة كتير = احتمال هجوم." }
      ]
    },
    {
      id: "sec-10",
      title: "الاستجابة للحوادث وقايمة أمانك",
      mins: 8,
      body: [
        "لو حسّيت إن حسابك اتسرّب: غيّر كلمة السر فورًا، اخرج من كل الأجهزة، وفعّل التحقق بخطوتين.",
        "راجع الأنشطة: رسايل اتبعتت؟ مفاتيح اتغيرت؟ ملفات اتحذفت؟ وبلّغ الخدمة لو محتاج.",
        "قايمة أمان شخصية: مدير كلمات، 2FA على الإيميل وGitHub، نسخ احتياطية، تحديثات، ومراجعة الأجهزة المسجّلة كل شهر."
      ],
      code: {
        lang: "python",
        text: `checklist = [
    "مدير كلمات + كلمة سر مختلفة لكل موقع",
    "تحقق بخطوتين على الإيميل وGitHub",
    "نسخة احتياطية أسبوعية (خارج الجهاز)",
    "تحديث النظام والمتصفح",
    "مراجعة الأجهزة والجلسات المسجّلة",
    "مراجعة صلاحيات التطبيقات المتصلة",
]

done = {1, 2, 4}   # اللي خلصته فعلًا

for i, item in enumerate(checklist, start=1):
    mark = "✓" if i in done else "✗"
    print(mark, item)

missing = [item for i, item in enumerate(checklist, start=1) if i not in done]
print("ناقص:", len(missing), "بند")`
      },
      exercise: "اعمل القايمة لنفسك، وعلّم اللي خلصته، وخلّص بند واحد النهاردة.",
      solution: "قايمة أمان شخصية: بنود محددة وتاريخ، وكل بند ليه حالة — والنهاردة بنخلّص واحد بس.",
      solCode: `| البند | الحالة | التاريخ |
|-------|--------|---------|
| مدير كلمات سر | ✅ | 2026-12-27 |
| تحقق بخطوتين على الإيميل | ✅ | 2026-12-27 |
| تحقق بخطوتين على جوجل | ⬜ | — |
| نسخة احتياطية أسبوعية | ⬜ | — |
| مراجعة الأجهزة المتصلة | ⬜ | — |`,
      quiz: [
        { q: "أول خطوة لو حسابك اتسرّب؟", options: ["تغيير كلمة السر والخروج من كل الأجهزة", "تجاهل الموضوع", "حذف الحساب"], answer: 0, why: "لازم تقطع وصول المهاجم فورًا." },
        { q: "التحقق بخطوتين بيفيد إيه؟", options: ["بيمنع الدخول بكلمة السر لوحدها", "بيسرّع الدخول", "بيخفي الحساب"], answer: 0, why: "محتاج كود إضافي، فكلمة السر المسروقة مش كفاية." }
      ]
    }
  ]
});
