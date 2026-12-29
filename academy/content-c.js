/* محتوى الأكاديمية — الجزء ٣ من ٥: تحليل البيانات + تطبيقات الموبايل */
/* مسار ٥ — تحليل البيانات */
window.ACADEMY_PATHS.push({
  "id": "data",
  "icon": "📊",
  "title": "تحليل البيانات",
  "desc": "تقرا جدول، تنظّفه، تحسب منه أرقام مفيدة، وتطلع تقرير يفهمه أي حد — ببايثون من غير مكتبات خارجية.",
  "lessons": [
    {
      "id": "data-1",
      "title": "البيانات الجدولية و CSV",
      "mins": 7,
      "body": [
        "أي جدول = صفوف (سجلات) وأعمدة (خصائص). ملف CSV هو نفس الجدول كنص، أول سطر فيه أسماء الأعمدة.",
        "بايثون بتقرا CSV بوحدة csv: DictReader بترجّع كل صف كقاموس بمفاتيح = أسماء الأعمدة.",
        "أول خطوة في أي تحليل: تعرف عدد الصفوف والأعمدة، وتشوف أول كام صف بعينك."
      ],
      "code": {
        "lang": "python",
        "text": "import csv\n\nwith open(\"sales.csv\", \"w\", newline=\"\", encoding=\"utf-8\") as f:\n    w = csv.writer(f)\n    w.writerow([\"product\", \"qty\", \"price\"])\n    w.writerow([\"شاشة\", 2, 3000])\n    w.writerow([\"كيبورد\", 5, 500])\n    w.writerow([\"ماوس\", 3, 200])\n\nwith open(\"sales.csv\", newline=\"\", encoding=\"utf-8\") as f:\n    rows = list(csv.DictReader(f))\n\nprint(\"عدد الصفوف:\", len(rows))        # 3\nprint(\"الأعمدة:\", list(rows[0].keys()))  # ['product', 'qty', 'price']\nprint(rows[0])                          # {'product': 'شاشة', 'qty': '2', 'price': '3000'}"
      },
      "exercise": "اعمل ملف CSV فيه 5 منتجات، واقراه واطبع عدد الصفوف وأسماء الأعمدة.",
      "solution": "csv.reader بيرجّع كل صف كقايمة، وأول صف هو أسماء الأعمدة.",
      "solCode": "import csv\n\nwith open(\"products.csv\", \"w\", newline=\"\", encoding=\"utf-8\") as f:\n    w = csv.writer(f)\n    w.writerow([\"name\", \"price\"])\n    for i in range(1, 6):\n        w.writerow([\"منتج \" + str(i), i * 10])\n\nwith open(\"products.csv\", encoding=\"utf-8\") as f:\n    rows = list(csv.reader(f))\n\nprint(\"عدد الصفوف (بدون العناوين):\", len(rows) - 1)\nprint(\"الأعمدة:\", rows[0])",
      "quiz": [
        {
          "q": "أول سطر في ملف CSV بيمثل إيه؟",
          "options": [
            "أسماء الأعمدة",
            "أول صف بيانات",
            "عدد الصفوف"
          ],
          "answer": 0,
          "why": "السطر الأول هو رأس الجدول (header)."
        },
        {
          "q": "قيم CSV بترجع من الملف بأي نوع؟",
          "options": [
            "نصوص دايمًا",
            "أرقام دايمًا",
            "حسب الملف"
          ],
          "answer": 0,
          "why": "كل حاجة بترجع نص، وانت اللي بتحوّل بـ int أو float."
        }
      ],
      "check": {
        "lang": "python",
        "lines": [
          "(?<!\\d)5(?!\\d)",
          "name"
        ],
        "assert": "True"
      }
    },
    {
      "id": "data-2",
      "title": "تنظيف البيانات",
      "mins": 8,
      "body": [
        "البيانات الحقيقية فيها فراغات وصفوف مكررة وقيم غلط. التنظيف بياخد وقت أكتر من التحليل نفسه.",
        "الخطوات الأساسية: شيل المسافات، حوّل الأرقام من نص لرقم، اتعامل مع القيم الناقصة، وشيل التكرار.",
        "القرار المهم: القيمة الناقصة تتشال ولا تتعوض بالمتوسط؟ ده بيعتمد على معنى العمود."
      ],
      "code": {
        "lang": "python",
        "text": "raw = [\n    {\"name\": \" شاشة \", \"price\": \"3000\"},\n    {\"name\": \"كيبورد\", \"price\": \"\"},\n    {\"name\": \"شاشة\", \"price\": \"3000\"},\n    {\"name\": \"ماوس\", \"price\": \"200\"},\n]\n\nclean = []\nseen = set()\nfor row in raw:\n    name = row[\"name\"].strip()\n    if not name or name in seen:\n        continue                 # فاضي أو مكرر\n    if row[\"price\"].strip() == \"\":\n        continue                 # سعر ناقص — بنستبعده\n    seen.add(name)\n    clean.append({\"name\": name, \"price\": int(row[\"price\"])})\n\nprint(len(clean))   # 2\nprint(clean)        # [{'name': 'شاشة', 'price': 3000}, {'name': 'ماوس', 'price': 200}]"
      },
      "exercise": "زوّد صف سعره \" 450 \" (بمسافات) وتأكد إن التحويل بيشتغل بعد strip.",
      "solution": "strip() بتشيل المسافات من الطرفين قبل float، فالسعر « 450 » بيتحول صح.",
      "solCode": "raw = [\"100\", \" 450 \", \"300\"]\n\nprices = [float(x.strip()) for x in raw]\nprint(prices)          # [100.0, 450.0, 300.0]\nprint(sum(prices))     # 850.0",
      "quiz": [
        {
          "q": "ليه بنشيل الصفوف المكررة؟",
          "options": [
            "عشان ما تحسبش مرتين في النتيجة",
            "عشان الملف يبقى أصغر",
            "عشان الألوان"
          ],
          "answer": 0,
          "why": "التكرار بيضخّم الأرقام ويخرّب أي متوسط أو مجموع."
        },
        {
          "q": "int(\" 450 \") بتشتغل؟",
          "options": [
            "أيوه، بايثون بتتجاهل المسافات",
            "لأ، لازم strip الأول",
            "بترجع None"
          ],
          "answer": 0,
          "why": "int بتتجاهل المسافات حول النص الرقمي."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "raw = [\"100\", \"300\"]\n\nprices = [float(x.strip()) for x in raw]\nprint(prices)\nprint(sum(prices))\n",
        "assert": "450.0 in prices and sum(prices) == 850.0"
      }
    },
    {
      "id": "data-3",
      "title": "الإحصاء الوصفي",
      "mins": 8,
      "body": [
        "قبل أي تحليل، بتوصف البيانات بأرقام: المتوسط، الوسيط، أصغر وأكبر قيمة، والانحراف المعياري.",
        "المتوسط بيتأثر بالقيم الشاذة، والوسيط (القيمة اللي في النص) أقل تأثرًا — فبيبقى أصدق لو فيه قيم متطرفة.",
        "وحدة statistics في بايثون بتحسب كل ده في سطر."
      ],
      "code": {
        "lang": "python",
        "text": "import statistics\n\nprices = [100, 120, 110, 130, 5000]\n\nprint(statistics.mean(prices))     # 1092\nprint(statistics.median(prices))   # 120\nprint(min(prices), max(prices))    # 100 5000\nprint(round(statistics.pstdev(prices), 1))   # 1954.0"
      },
      "exercise": "احسب المتوسط والوسيط لقايمة درجات فيها درجة شاذة 0، وقارن الفرق بينهم.",
      "solution": "المتوسط بيتأثر بالدرجة الشاذة وبيقل، والوسيط (الرقم اللي في النص) بيفضل ثابت تقريبًا.",
      "solCode": "import statistics as st\n\ngrades = [80, 90, 70, 85, 0]\nprint(\"المتوسط:\", st.mean(grades))    # 65\nprint(\"الوسيط:\", st.median(grades))   # 80",
      "quiz": [
        {
          "q": "إمتى الوسيط أصدق من المتوسط؟",
          "options": [
            "لما يكون فيه قيم شاذة",
            "لما البيانات قليلة",
            "دايمًا"
          ],
          "answer": 0,
          "why": "القيم الشاذة بتسحب المتوسط بعيد، والوسيط بيتأثرش بنفس الدرجة."
        },
        {
          "q": "الانحراف المعياري بيقيس إيه؟",
          "options": [
            "تشتت القيم حول المتوسط",
            "عدد الصفوف",
            "أكبر قيمة"
          ],
          "answer": 0,
          "why": "كل ما يكبر، القيم بتبقى متباعدة أكتر عن المتوسط."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "import statistics as st\n\ngrades = [80, 90, 70, 85]\nprint(\"المتوسط:\", st.mean(grades))\nprint(\"الوسيط:\", st.median(grades))\n",
        "lines": [
          "(?<!\\d)65(?!\\d)",
          "(?<!\\d)80(?!\\d)"
        ]
      }
    },
    {
      "id": "data-4",
      "title": "التجميع (Group By)",
      "mins": 8,
      "body": [
        "أغلب الأسئلة الحقيقية بتبدأ بـ «لكل ... قد إيه؟» — لكل شهر المبيعات، لكل عميل الطلبات.",
        "التجميع بيتعمل بقاموس: المفتاح هو المجموعة، والقيمة مجموع أو عدد.",
        "بعد التجميع بترتّب النتيجة عشان تشوف الأكبر والأصغر."
      ],
      "code": {
        "lang": "python",
        "text": "orders = [\n    {\"city\": \"الجيزة\", \"total\": 300},\n    {\"city\": \"القاهرة\", \"total\": 550},\n    {\"city\": \"الجيزة\", \"total\": 200},\n    {\"city\": \"أسوان\", \"total\": 150},\n]\n\nby_city = {}\nfor o in orders:\n    by_city[o[\"city\"]] = by_city.get(o[\"city\"], 0) + o[\"total\"]\n\nfor city, total in sorted(by_city.items(), key=lambda kv: -kv[1]):\n    print(city, total)\n# القاهرة 550\n# الجيزة 500\n# أسوان 150"
      },
      "exercise": "اجمع الطلبات حسب المدينة واطبع المدينة اللي عليها أعلى إجمالي.",
      "solution": "بنستخدم dict لتجميع الإجمالي لكل مدينة، وبعدين نختار الأعلى بـmax.",
      "solCode": "orders = [\n    {\"city\": \"القاهرة\", \"total\": 120},\n    {\"city\": \"الجيزة\", \"total\": 80},\n    {\"city\": \"القاهرة\", \"total\": 60},\n]\n\ntotals = {}\nfor o in orders:\n    totals[o[\"city\"]] = totals.get(o[\"city\"], 0) + o[\"total\"]\n\ntop = max(totals, key=totals.get)\nprint(totals)\nprint(\"أعلى إجمالي:\", top, totals[top])",
      "quiz": [
        {
          "q": "التجميع بيرجّع إيه؟",
          "options": [
            "قيمة واحدة لكل مجموعة",
            "صف واحد لكل صف",
            "قايمة أعمدة"
          ],
          "answer": 0,
          "why": "بنلخّص صفوف كتير في سطر واحد لكل مجموعة."
        },
        {
          "q": "key=lambda kv: -kv[1] بتعمل إيه في الترتيب؟",
          "options": [
            "بترتّب تنازلي بالقيمة",
            "بترتّب أبجدي",
            "بتحذف المفاتيح"
          ],
          "answer": 0,
          "why": "السالب بيقلب الترتيب التصاعدي لتنازلي."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "orders = [\n    {\"city\": \"القاهرة\", \"total\": 120},\n    {\"city\": \"الجيزة\", \"total\": 80},\n    {\"city\": \"القاهرة\", \"total\": 60},\n]\n",
        "assert": "'القاهرة' in __out and '180' in __out"
      }
    },
    {
      "id": "data-5",
      "title": "رسم بياني بالنص",
      "mins": 7,
      "body": [
        "الرسم البياني بيوصّل الفكرة أسرع من الأرقام. في الترمنال بنقدر نرسم بـ نجوم أو مربعات.",
        "الهيستوجرام بيقسّم القيم لفئات ويحسب عدد القيم في كل فئة.",
        "لو محتاج رسم حقيقي في صفحة ويب، استخدم canvas أو مكتبة رسم — لكن الفكرة نفسها: بيانات ثم شكل."
      ],
      "code": {
        "lang": "python",
        "text": "values = [3, 7, 7, 9, 12, 12, 12, 15]\n\nbuckets = {\"1-5\": 0, \"6-10\": 0, \"11-15\": 0}\nfor v in values:\n    if v <= 5:\n        buckets[\"1-5\"] += 1\n    elif v <= 10:\n        buckets[\"6-10\"] += 1\n    else:\n        buckets[\"11-15\"] += 1\n\nfor label, count in buckets.items():\n    print(label, \"█\" * count)\n# 1-5 █\n# 6-10 ███\n# 11-15 ████"
      },
      "exercise": "اعمل هيستوجرام لأعمار [15, 18, 18, 22, 25, 25, 25, 30] بثلاث فئات.",
      "solution": "بنقسّم الأعمار لثلاث فئات، وكل # بتزود مع كل شخص في الفئة.",
      "solCode": "ages = [15, 18, 18, 22, 25, 25, 25, 30]\nbuckets = {\"أقل من 20\": 0, \"20-24\": 0, \"25+\": 0}\n\nfor a in ages:\n    if a < 20:\n        buckets[\"أقل من 20\"] += 1\n    elif a < 25:\n        buckets[\"20-24\"] += 1\n    else:\n        buckets[\"25+\"] += 1\n\nfor label, n in buckets.items():\n    print(f\"{label:12} {'#' * n} ({n})\")",
      "quiz": [
        {
          "q": "الهيستوجرام بيوضح إيه؟",
          "options": [
            "توزيع القيم على فئات",
            "المتوسط بس",
            "أسماء الأعمدة"
          ],
          "answer": 0,
          "why": "بين عدد القيم في كل مدى."
        },
        {
          "q": "ليه الرسم مفيد قبل الجدول؟",
          "options": [
            "بيوضح الشكل العام والتشتت بسرعة",
            "بيقلل حجم الملف",
            "بيحسّن الأرقام"
          ],
          "answer": 0,
          "why": "العين بتلقط النمط أسرع من قراءة صفوف."
        }
      ],
      "check": {
        "lang": "python",
        "lines": [
          "\\(3\\)",
          "\\(1\\)",
          "\\(4\\)"
        ]
      }
    },
    {
      "id": "data-6",
      "title": "التواريخ والسلاسل الزمنية",
      "mins": 8,
      "body": [
        "التاريخ في CSV بييجي كنص، ولازم يتحول لكائن تاريخ عشان تقدر تجمّع بالشهر أو تحسب الفرق.",
        "datetime.strptime بتحوّل نص لصيغة معروفة، و strftime بترجّعها نص بصيغة تانية.",
        "أشهر تجميع زمني: مجموع لكل شهر — بتحوّل التاريخ لـ (سنة، شهر) وتجمّع عليه."
      ],
      "code": {
        "lang": "python",
        "text": "from datetime import datetime\n\nrows = [\n    {\"date\": \"2026-01-05\", \"total\": 100},\n    {\"date\": \"2026-01-20\", \"total\": 150},\n    {\"date\": \"2026-02-02\", \"total\": 300},\n]\n\nby_month = {}\nfor row in rows:\n    d = datetime.strptime(row[\"date\"], \"%Y-%m-%d\")\n    key = d.strftime(\"%Y-%m\")\n    by_month[key] = by_month.get(key, 0) + row[\"total\"]\n\nprint(by_month)          # {'2026-01': 250, '2026-02': 300}\n\nstart = datetime.strptime(\"2026-01-01\", \"%Y-%m-%d\")\nend = datetime.strptime(\"2026-03-01\", \"%Y-%m-%d\")\nprint((end - start).days)   # 59"
      },
      "exercise": "احسب مجموع مبيعات كل شهر لـ 6 صفوف على 3 شهور.",
      "solution": "بناخد أول 7 حروف من التاريخ (سنة-شهر) ونجمع عليها.",
      "solCode": "rows = [\n    (\"2026-01-05\", 100), (\"2026-01-20\", 50),\n    (\"2026-02-02\", 200), (\"2026-02-15\", 25),\n    (\"2026-03-01\", 75), (\"2026-03-09\", 125),\n]\n\nmonthly = {}\nfor date, amount in rows:\n    m = date[:7]\n    monthly[m] = monthly.get(m, 0) + amount\n\nprint(monthly)",
      "quiz": [
        {
          "q": "strptime بتعمل إيه؟",
          "options": [
            "بتحوّل نص لتاريخ",
            "بتحوّل تاريخ لنص",
            "بتحسب الفرق"
          ],
          "answer": 0,
          "why": "parse = من نص لكائن؛ strftime العكس."
        },
        {
          "q": "ليه بنجمّع بالشهر مش بالتاريخ الكامل؟",
          "options": [
            "عشان نشوف الاتجاه على مدى أوسع",
            "عشان الأرقام أصغر",
            "لأن التواريخ غلط"
          ],
          "answer": 0,
          "why": "التجميع الشهري بيوضح الاتجاه بدل تفاصيل يوم بيوم."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "rows = [\n    (\"2026-01-05\", 100), (\"2026-01-20\", 50),\n    (\"2026-02-02\", 200), (\"2026-02-15\", 25),\n    (\"2026-03-01\", 75), (\"2026-03-09\", 125),\n]\n",
        "assert": "monthly['2026-01'] == 150 and monthly['2026-02'] == 225 and monthly['2026-03'] == 200"
      }
    },
    {
      "id": "data-7",
      "title": "الربط بين جدولين (Join)",
      "mins": 8,
      "body": [
        "البيانات غالبًا متفرقة: جدول طلبات فيه city_id، وجدول مدن فيه id واسم المدينة. الربط بيجمعهم بمفتاح مشترك.",
        "أبسط طريقة في بايثون: قاموس من الجدول الصغير (id → اسم)، وبعدها تمر على الجدول الكبير وتضيف الاسم.",
        "لو مفتاح مش موجود في الجدول التاني، لازم تقرر: تستبعد الصف ولا تحط «غير معروف»."
      ],
      "code": {
        "lang": "python",
        "text": "cities = [\n    {\"id\": 1, \"name\": \"الجيزة\"},\n    {\"id\": 2, \"name\": \"القاهرة\"},\n]\n\norders = [\n    {\"city_id\": 1, \"total\": 300},\n    {\"city_id\": 2, \"total\": 500},\n    {\"city_id\": 9, \"total\": 100},\n]\n\nlookup = {c[\"id\"]: c[\"name\"] for c in cities}\njoined = []\nfor o in orders:\n    joined.append({\"city\": lookup.get(o[\"city_id\"], \"غير معروف\"), \"total\": o[\"total\"]})\n\nprint(joined)\n# [{'city': 'الجيزة', 'total': 300}, {'city': 'القاهرة', 'total': 500}, {'city': 'غير معروف', 'total': 100}]"
      },
      "exercise": "اربط جدول منتجات بجدول فئات، واطبع اسم الفئة جنب كل منتج.",
      "solution": "بنعمل قاموس للفئات بالـid، وبنطبع اسم الفئة جنب كل منتج.",
      "solCode": "categories = {1: \"إلكترونيات\", 2: \"كتب\"}\nproducts = [\n    {\"name\": \"سماعة\", \"cat\": 1},\n    {\"name\": \"كشكول\", \"cat\": 2},\n]\n\nfor p in products:\n    print(p[\"name\"], \"-\", categories.get(p[\"cat\"], \"بدون فئة\"))",
      "quiz": [
        {
          "q": "الربط بيحتاج إيه؟",
          "options": [
            "مفتاح مشترك بين الجدولين",
            "نفس عدد الصفوف",
            "نفس الأعمدة"
          ],
          "answer": 0,
          "why": "المفتاح (زي id) هو اللي بيربط الصفوف."
        },
        {
          "q": "get(key, \"غير معروف\") بتفيد إيه؟",
          "options": [
            "بتمنع خطأ لو المفتاح مش موجود",
            "بتحذف الصف",
            "بترتّب النتيجة"
          ],
          "answer": 0,
          "why": "بترجّع القيمة الافتراضية بدل KeyError."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "categories = {1: \"إلكترونيات\", 2: \"كتب\"}\nproducts = [\n    {\"name\": \"سماعة\", \"cat\": 1},\n    {\"name\": \"كشكول\", \"cat\": 2},\n]\n",
        "lines": [
          "سماعة.*إلكترونيات",
          "كشكول.*كتب"
        ]
      }
    },
    {
      "id": "data-8",
      "title": "القيم الشاذة",
      "mins": 8,
      "body": [
        "القيمة الشاذة قيمة بعيدة جدًا عن الباقي: سعر 5000 وسط أسعار 100-130. ممكن تكون خطأ إدخال أو حالة حقيقية مهمة.",
        "طريقة بسيطة للكشف: أي قيمة أبعد من 1.5 × المدى الربيعي، أو أبعد من المتوسط ± 2 انحراف معياري.",
        "القرار مش آلي: لازم تسأل ليه القيمة دي موجودة قبل ما تشيلها."
      ],
      "code": {
        "lang": "python",
        "text": "import statistics\n\nvalues = [100, 110, 120, 130, 140, 5000]\nmean = statistics.mean(values)\nsd = statistics.pstdev(values)\n\noutliers = [v for v in values if abs(v - mean) > 2 * sd]\nprint(\"المتوسط:\", round(mean, 1))     # 933.3\nprint(\"الشاذة:\", outliers)             # [5000]\n\nclean = [v for v in values if abs(v - mean) <= 2 * sd]\nprint(\"المتوسط بعد التنظيف:\", round(statistics.mean(clean), 1))   # 120"
      },
      "exercise": "جرّب القاعدة على قايمة فيها قيمتين شاذتين، وشوف هل الاتنين اتكشفوا.",
      "solution": "القاعدة بتحسب المسافة عن المتوسط؛ لو أكبر من الحد بتعتبرها شاذة. جرّب قيمتين شاذتين وشوف الاتنين بيتكشفوا.",
      "solCode": "import statistics as st\n\nvalues = [10, 12, 11, 13, 12, 100, 2]\nmean = st.mean(values)\nlimit = 2 * st.stdev(values)\n\noutliers = [v for v in values if abs(v - mean) > limit]\nprint(\"المتوسط:\", round(mean, 1))\nprint(\"الشواذ:\", outliers)",
      "quiz": [
        {
          "q": "القيمة الشاذة لازم تتشال على طول؟",
          "options": [
            "لأ، لازم نتحقق من سببها الأول",
            "أيوه دايمًا",
            "لو كانت كبيرة بس"
          ],
          "answer": 0,
          "why": "ممكن تكون قيمة حقيقية مهمة أو خطأ إدخال — لازم تتحقق."
        },
        {
          "q": "القاعدة الشائعة للكشف إيه؟",
          "options": [
            "أبعد من المتوسط ± 2 انحراف معياري",
            "أكبر من 100",
            "أي رقم فردي"
          ],
          "answer": 0,
          "why": "دي قاعدة إحصائية شائعة (وكذلك 1.5 × المدى الربيعي)."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "import statistics as st\n\nvalues = [10, 12, 11, 13, 12, 100]\nmean = st.mean(values)\nlimit = 2 * st.stdev(values)\n\noutliers = [v for v in values if abs(v - mean) > limit]\nprint(\"المتوسط:\", round(mean, 1))\nprint(\"الشواذ:\", outliers)\n",
        "assert": "len(values) == 7 and 100 in outliers and 2 in values"
      }
    },
    {
      "id": "data-9",
      "title": "تقرير مقروء",
      "mins": 7,
      "body": [
        "التحليل من غير تقرير مش بيوصل لحد. التقرير الجيد: الأرقام المهمة أولًا، وبعدها التفاصيل، وبعدها توصية.",
        "اكتب بلغة بسيطة: «إجمالي المبيعات 1150 جنيه، أعلى مدينة القاهرة» أفضل من جدول طويل.",
        "خلي التقرير يتولد بكود عشان يتكرر كل شهر من غير شغل يدوي."
      ],
      "code": {
        "lang": "python",
        "text": "orders = [\n    {\"city\": \"الجيزة\", \"total\": 300},\n    {\"city\": \"القاهرة\", \"total\": 500},\n    {\"city\": \"أسوان\", \"total\": 150},\n]\n\ntotal = sum(o[\"total\"] for o in orders)\ntop = max(orders, key=lambda o: o[\"total\"])\n\nreport = f\"\"\"تقرير المبيعات\n- إجمالي المبيعات: {total} جنيه\n- عدد الطلبات: {len(orders)}\n- أعلى مدينة: {top['city']} بـ {top['total']} جنيه\n\"\"\"\nprint(report)\n# تقرير المبيعات\n# - إجمالي المبيعات: 950 جنيه\n# - عدد الطلبات: 3\n# - أعلى مدينة: القاهرة بـ 500 جنيه"
      },
      "exercise": "زوّد في التقرير سطر «متوسط الطلب» محسوب بالكود.",
      "solution": "بنحسب المتوسط بالكود (مجموع الطلبات ÷ عددهم) ونضيفه كسطر في التقرير.",
      "solCode": "orders = [120, 80, 60, 240]\ntotal = sum(orders)\navg = total / len(orders)\n\nreport = []\nreport.append(f\"عدد الطلبات: {len(orders)}\")\nreport.append(f\"إجمالي المبيعات: {total}\")\nreport.append(f\"متوسط الطلب: {avg:.1f}\")\n\nprint(\"\\n\".join(report))",
      "quiz": [
        {
          "q": "أهم حاجة في التقرير؟",
          "options": [
            "الأرقام المهمة والخلاصة في الأول",
            "طول التقرير",
            "عدد الجداول"
          ],
          "answer": 0,
          "why": "القارئ لازم يفهم النتيجة في أول سطرين."
        },
        {
          "q": "ليه نولّد التقرير بكود؟",
          "options": [
            "عشان يتكرر بسرعة من غير أخطاء يدوية",
            "عشان يبان احترافي",
            "عشان الملف يبقى PDF"
          ],
          "answer": 0,
          "why": "الأتمتة بتوفر وقت وتمنع أخطاء النسخ."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "orders = [120, 80, 60, 240]\ntotal = sum(orders)\n\nreport = []\nreport.append(f\"عدد الطلبات: {len(orders)}\")\nreport.append(f\"إجمالي المبيعات: {total}\")\n\nprint(\"\\n\".join(report))\n",
        "lines": [
          "عدد الطلبات",
          "إجمالي المبيعات",
          "متوسط الطلب.*(?<!\\d)125"
        ]
      }
    },
    {
      "id": "data-10",
      "title": "مشروع: تحليل مبيعات كامل",
      "mins": 10,
      "body": [
        "هنجمع كل حاجة: نقرا من قايمة، نظّف، نجمع بالشهر، نطلع أعلى منتج، ونكتب تقرير.",
        "ركّز إن كل خطوة دالة صغيرة — كده لو حصل خطأ تعرف مكانه بالظبط.",
        "جرّبه، وبعدها استبدل البيانات بملف CSV حقيقي عندك.",
        "نصيحة عملية: ابدأ بملف فيه ٢٠ صف بس، اتأكد إن الأرقام صح، وبعدها كبّر الملف — أسرع بكتير من إنك تصلّح غلط على ١٠ آلاف صف."
      ],
      "code": {
        "lang": "python",
        "text": "sales = [\n    {\"product\": \"شاشة\", \"month\": \"2026-01\", \"qty\": 2, \"price\": 3000},\n    {\"product\": \"كيبورد\", \"month\": \"2026-01\", \"qty\": 5, \"price\": 500},\n    {\"product\": \"شاشة\", \"month\": \"2026-02\", \"qty\": 1, \"price\": 3000},\n    {\"product\": \"ماوس\", \"month\": \"2026-02\", \"qty\": 3, \"price\": 200},\n]\n\ndef revenue(rows):\n    return sum(r[\"qty\"] * r[\"price\"] for r in rows)\n\ndef by_month(rows):\n    result = {}\n    for r in rows:\n        result[r[\"month\"]] = result.get(r[\"month\"], 0) + r[\"qty\"] * r[\"price\"]\n    return result\n\ndef top_product(rows):\n    totals = {}\n    for r in rows:\n        totals[r[\"product\"]] = totals.get(r[\"product\"], 0) + r[\"qty\"] * r[\"price\"]\n    return max(totals.items(), key=lambda kv: kv[1])\n\nprint(\"الإجمالي:\", revenue(sales))          # الإجمالي: 12100\nprint(\"بالشهر:\", by_month(sales))           # {'2026-01': 8500, '2026-02': 3600}\nprint(\"الأعلى:\", top_product(sales))        # ('شاشة', 9000)"
      },
      "exercise": "زوّد دالة best_month بترجّع الشهر الأعلى مبيعًا، واطبعه في التقرير.",
      "solution": "best_month بتجمع المبيعات لكل شهر وترجّع المفتاح الأعلى، وبعدين بنطبعه في التقرير.",
      "solCode": "sales = [\n    {\"month\": \"يناير\", \"total\": 500},\n    {\"month\": \"فبراير\", \"total\": 900},\n    {\"month\": \"مارس\", \"total\": 700},\n]\n\ndef best_month(rows):\n    totals = {}\n    for r in rows:\n        totals[r[\"month\"]] = totals.get(r[\"month\"], 0) + r[\"total\"]\n    return max(totals, key=totals.get)\n\nprint(\"أفضل شهر:\", best_month(sales))",
      "quiz": [
        {
          "q": "ليه بنقسم التحليل لدوال صغيرة؟",
          "options": [
            "عشان كل جزء يتختبر ويتصلّح لوحده",
            "عشان الكود يبقى أطول",
            "عشان السرعة"
          ],
          "answer": 0,
          "why": "التقسيم بيسهّل الاختبار والصيانة."
        },
        {
          "q": "الإيراد بيتحسب إزاي؟",
          "options": [
            "الكمية × السعر",
            "السعر بس",
            "الكمية + السعر"
          ],
          "answer": 0,
          "why": "الإيراد = مجموع (كمية × سعر) لكل صف."
        }
      ],
      "check": {
        "lang": "python",
        "assert": "best_month([{'month': 'أ', 'total': 1}, {'month': 'ب', 'total': 5}]) == 'ب' and ('فبراير' in __out)"
      }
    }
  ]
});
/* مسار ٦ — تطبيقات الموبايل */
window.ACADEMY_PATHS.push({
  "id": "mob",
  "icon": "📱",
  "title": "تطبيقات الموبايل",
  "desc": "من صفحة ويب لتطبيق على شاشة الموبايل: PWA، تشغيل أوفلاين، تصميم للمس، وتحميل APK.",
  "lessons": [
    {
      "id": "mob-1",
      "title": "إزاي الموبايل بيشغّل تطبيق؟",
      "mins": 6,
      "body": [
        "فيه تلات طرق توصل بيهم لمستخدم الموبايل: صفحة ويب في المتصفح، تطبيق ويب مثبّت (PWA)، أو APK أصلي.",
        "الـ PWA هو موقع + شوية ملفات إضافية (manifest و service worker) بتخلي الموبايل يعرضه كتطبيق بأيقونة وشاشة كاملة.",
        "الـ APK ملف تثبيت أندرويد؛ ممكن تعمل واحد من صفحتك بـ WebToApk من غير ما تتعلم Java."
      ],
      "code": {
        "lang": "html",
        "text": "<!-- أي صفحة ويب لازم يكون فيها السطر ده عشان تتظبط على الموبايل -->\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n<meta name=\"theme-color\" content=\"#0f6b5c\">\n<meta name=\"mobile-web-app-capable\" content=\"yes\">\n<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">"
      },
      "exercise": "افتح أي موقع من موبايلك، وقارن بينه وبين تطبيق مثبت من ناحية شريط العنوان.",
      "solution": "الفرق الأساسي إن التطبيق المثبت ملهوش شريط عنوان ولا أزرار متصفح، وبيفتح على طول في نافذته — الصفحة في المتصفح بتفضل جوه إطار المتصفح.",
      "solCode": "<!-- المقارنة -->\n<!-- ١) افتح موقع من سفاري/كروم الموبايل: فيه شريط عنوان فوق وأزرار تحت -->\n<!-- ٢) افتح تطبيق مثبت (واتساب مثلًا): مفيش شريط عنوان خالص -->\n<!-- لو عايز صفحتك تبقى كده: manifest + service worker + (اختياري) APK -->",
      "quiz": [
        {
          "q": "الـ PWA إيه؟",
          "options": [
            "موقع بيشتغل كتطبيق مثبت",
            "لغة برمجة",
            "نوع من الأندرويد"
          ],
          "answer": 0,
          "why": "موقع + manifest + service worker = تجربة تطبيق."
        },
        {
          "q": "viewport meta بيعمل إيه؟",
          "options": [
            "بيخلي الصفحة تتناسب مع عرض الشاشة",
            "بيفتح الكاميرا",
            "بيحمّل التطبيق"
          ],
          "answer": 0,
          "why": "من غيره الموبايل بيصغّر الصفحة كأنها كمبيوتر."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "شريط",
          "تطبيق"
        ]
      }
    },
    {
      "id": "mob-2",
      "title": "ملف المانيفست (manifest)",
      "mins": 7,
      "body": [
        "manifest.webmanifest ملف JSON بيقول للموبايل اسم التطبيق وأيقوناته ولونه وشاشة البداية.",
        "لازم تربطه في الهيد: link rel=\"manifest\" href=\"manifest.webmanifest\".",
        "الأيقونات مقاساتها 192 و512 بكسل، و display: standalone بيشيل شريط المتصفح."
      ],
      "code": {
        "lang": "json",
        "text": "{\n  \"name\": \"قايمة المهام — مستر يوسف\",\n  \"short_name\": \"المهام\",\n  \"lang\": \"ar\",\n  \"dir\": \"rtl\",\n  \"start_url\": \"./\",\n  \"scope\": \"./\",\n  \"display\": \"standalone\",\n  \"background_color\": \"#f6f5f2\",\n  \"theme_color\": \"#0f6b5c\",\n  \"icons\": [\n    { \"src\": \"icon-192.png\", \"sizes\": \"192x192\", \"type\": \"image/png\" },\n    { \"src\": \"icon-512.png\", \"sizes\": \"512x512\", \"type\": \"image/png\" }\n  ]\n}"
      },
      "exercise": "اعمل مانيفست لصفحتك باسم وأيقونة، واربطه في الهيد، وشوف زرار «إضافة للشاشة الرئيسية».",
      "solution": "المانيفست ملف JSON بيتقرا من هيد الصفحة، فيه اسم وأيقونة ولون، وبعدها المتصفح بيعرض «إضافة للشاشة الرئيسية».",
      "solCode": "<link rel=\"manifest\" href=\"manifest.webmanifest\">\n\n<!-- manifest.webmanifest -->\n{\n  \"name\": \"أكاديمية مستر يوسف\",\n  \"short_name\": \"الأكاديمية\",\n  \"start_url\": \"./\",\n  \"display\": \"standalone\",\n  \"background_color\": \"#FDFBF2\",\n  \"theme_color\": \"#111111\",\n  \"icons\": [\n    { \"src\": \"assets/icons/icon-192.png\", \"sizes\": \"192x192\", \"type\": \"image/png\" },\n    { \"src\": \"assets/icons/icon-512.png\", \"sizes\": \"512x512\", \"type\": \"image/png\" }\n  ]\n}",
      "quiz": [
        {
          "q": "display: standalone بيعمل إيه؟",
          "options": [
            "بيشيل شريط المتصفح ويبان تطبيق",
            "بيخلي الشاشة سودة",
            "بيمنع التمرير"
          ],
          "answer": 0,
          "why": "بيخلي التطبيق يفتح في نافذة كاملة زي التطبيقات الأصلية."
        },
        {
          "q": "start_url بتحدد إيه؟",
          "options": [
            "الصفحة اللي بتفتح أول ما تدوس الأيقونة",
            "اسم التطبيق",
            "لون الأيقونة"
          ],
          "answer": 0,
          "why": "هي نقطة البداية للتطبيق المثبت."
        }
      ],
      "check": {
        "lang": "json",
        "keys": [
          "name",
          "short_name",
          "start_url",
          "display",
          "icons"
        ]
      }
    },
    {
      "id": "mob-3",
      "title": "Service Worker والتشغيل أوفلاين",
      "mins": 9,
      "body": [
        "الـ service worker سكريبت بيشتغل في الخلفية وبيخزّن الملفات في الكاش، فالصفحة تفتح حتى بدون نت.",
        "نمط بسيط: جرّب الشبكة الأول، ولو فشلت رجّع من الكاش — كده المستخدم دايمًا شايف أحدث نسخة لما يكون فيه نت.",
        "لازم تسجّله من الصفحة بـ navigator.serviceWorker.register، والملف نفسه لازم يكون على نفس الأصل (origin)."
      ],
      "code": {
        "lang": "javascript",
        "text": "// sw.js\nvar CACHE = \"app-v1\";\n\nself.addEventListener(\"install\", function () {\n  self.skipWaiting();\n});\n\nself.addEventListener(\"activate\", function (event) {\n  event.waitUntil(self.clients.claim());\n});\n\nself.addEventListener(\"fetch\", function (event) {\n  if (event.request.method !== \"GET\") return;\n  event.respondWith(\n    fetch(event.request).then(function (res) {\n      var copy = res.clone();\n      caches.open(CACHE).then(function (c) { c.put(event.request, copy); });\n      return res;\n    }).catch(function () {\n      return caches.match(event.request);\n    })\n  );\n});\n\n// في الصفحة:\n// navigator.serviceWorker.register(\"./sw.js\")"
      },
      "exercise": "سجّل service worker في صفحتك، افتحها مرة، وبعدها افصل النت وحدّث الصفحة.",
      "solution": "التسجيل بيتم مرة واحدة، وبعد أول فتح الملفات بتتحفظ في الكاش، فالصفحة بتفتح من غير نت.",
      "solCode": "<script>\n  if (\"serviceWorker\" in navigator) {\n    navigator.serviceWorker.register(\"sw.js\");\n  }\n</script>\n\n<!-- sw.js -->\n<!-- self.addEventListener(\"install\", (e) => { ... caches.open(CACHE).then(c => c.addAll(FILES)) }) -->",
      "quiz": [
        {
          "q": "الـ service worker بيشتغل فين؟",
          "options": [
            "في الخلفية من غير ما تفتح الصفحة",
            "في السيرفر بس",
            "في الكاميرا"
          ],
          "answer": 0,
          "why": "بيشتغل كطبقة بين الصفحة والشبكة."
        },
        {
          "q": "ليه بنجرّب الشبكة الأول؟",
          "options": [
            "عشان المستخدم يشوف أحدث نسخة",
            "عشان الكاش يبقى أصغر",
            "عشان السرعة بس"
          ],
          "answer": 0,
          "why": "الشبكة أولًا بتمنع عرض محتوى قديم."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "serviceworker.register",
          "sw.js"
        ]
      }
    },
    {
      "id": "mob-4",
      "title": "التصميم للمس",
      "mins": 7,
      "body": [
        "الإصبع مش زي الماوس: مساحة اللمس لازم 44 بكسل على الأقل، والمسافة بين الأزرار 8 بكسل.",
        "مناطق آمنة: على الآيفون فيه شريط تحت، استخدم env(safe-area-inset-bottom) عشان الأزرار ما تتغطاش.",
        "الخط على الموبايل 16 بكسل على الأقل، ويفضّل ما تكتبش جمل طويلة في سطر واحد."
      ],
      "code": {
        "lang": "html",
        "text": "<style>\n  .btn {\n    min-height: 44px;\n    min-width: 44px;\n    font-size: 16px;\n    border-radius: 12px;\n    border: 0;\n    background: #0f6b5c;\n    color: #fff;\n    padding: 12px 18px;\n  }\n  .bar {\n    position: fixed;\n    inset-inline: 0;\n    bottom: 0;\n    padding: 10px 12px calc(10px + env(safe-area-inset-bottom));\n    background: #fff;\n    border-top: 1px solid #e6e3dd;\n  }\n</style>\n\n<button class=\"btn\" type=\"button\">ابدأ</button>\n<div class=\"bar\">شريط سفلي آمن على الآيفون</div>"
      },
      "exercise": "اعمل زرارين جنب بعض بارتفاع 44 بكسل على الأقل، وجرّبهم بإصبعك على موبايلك.",
      "solution": "أصغر مساحة مريحة للإصبع 44×44 بكسل، وبنخلي المسافة بينهم 8 بكسل على الأقل.",
      "solCode": "<style>\n  .actions { display: flex; gap: 8px; }\n  .actions button { min-height: 44px; min-width: 44px; padding: 10px 16px; font-size: 1rem; }\n</style>\n\n<div class=\"actions\">\n  <button>حفظ</button>\n  <button>إلغاء</button>\n</div>",
      "quiz": [
        {
          "q": "أقل مساحة لمس مناسبة إيه؟",
          "options": [
            "44 بكسل",
            "10 بكسل",
            "100 بكسل"
          ],
          "answer": 0,
          "why": "أقل من كده الإصبع بيغلط في الزرار اللي جنبه."
        },
        {
          "q": "safe-area-inset-bottom بتفيد إيه؟",
          "options": [
            "بتمنع تغطية المحتوى بشريط الآيفون السفلي",
            "بتغيّر لون الشاشة",
            "بتسرّع التحميل"
          ],
          "answer": 0,
          "why": "بتحط مساحة أمان تحت."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<style>\n  .actions { display: flex; gap: 8px; }\n</style>\n\n<div class=\"actions\">\n  <button>حفظ</button>\n  <button>إلغاء</button>\n</div>\n",
        "dom": [
          ".actions button"
        ],
        "count": [
          {
            "sel": ".actions button",
            "n": 2
          }
        ],
        "css": [
          {
            "sel": ".actions button",
            "prop": "minHeight",
            "min": 44
          }
        ]
      }
    },
    {
      "id": "mob-5",
      "title": "الإشعارات والاهتزاز",
      "mins": 7,
      "body": [
        "المتصفح بيقدر يهزّ الموبايل بـ navigator.vibrate([200, 100, 200]) — مفيد للتأكيد أو التنبيه.",
        "الإشعارات محتاجة إذن المستخدم: Notification.requestPermission() وبعدها new Notification.",
        "الإشعارات مش مضمونة على كل المتصفحات، فخليها إضافة مش أساس؛ الأساس يبقى داخل الصفحة."
      ],
      "code": {
        "lang": "javascript",
        "text": "function buzz() {\n  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);\n}\n\nasync function notify(title, body) {\n  if (!(\"Notification\" in window)) return \"الإشعارات مش مدعومة\";\n  let permission = Notification.permission;\n  if (permission === \"default\") {\n    permission = await Notification.requestPermission();\n  }\n  if (permission !== \"granted\") return \"المستخدم رفض الإشعارات\";\n  new Notification(title, { body: body });\n  return \"اتبعت\";\n}\n\nbuzz();\nnotify(\"مستر يوسف\", \"المهمة خلصت\").then((r) => console.log(r));"
      },
      "exercise": "ضيف زرار بيهز الموبايل لما تدوس عليه، وجرّبه من موبايلك.",
      "solution": "navigator.vibrate موجود في أندرويد؛ بننده عليه بمصفوفة ميلي ثانية. لو مش مدعوم، الزرار بيفضل شغال عادي.",
      "solCode": "<button id=\"buzz\">هزّ الموبايل</button>\n\n<script>\n  document.getElementById(\"buzz\").addEventListener(\"click\", () => {\n    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);\n    else alert(\"الجهاز ده مش بيدعم الاهتزاز من المتصفح\");\n  });\n</script>",
      "quiz": [
        {
          "q": "vibrate محتاجة إذن؟",
          "options": [
            "لأ، بتشتغل على طول",
            "أيوه زي الكاميرا",
            "بس على الآيفون"
          ],
          "answer": 0,
          "why": "الاهتزاز مش محتاج إذن، لكن بعض المتصفحات بتتجاهله."
        },
        {
          "q": "لو المستخدم رفض الإشعارات، تعمل إيه؟",
          "options": [
            "تعتمد على تنبيه جوه الصفحة",
            "تعيد الطلب كل ثانية",
            "تقفل التطبيق"
          ],
          "answer": 0,
          "why": "إعادة الطلب بإصرار بتبوّظ التجربة وبتقفل الإذن."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "navigator.vibrate",
          "click"
        ]
      }
    },
    {
      "id": "mob-6",
      "title": "الكاميرا والملفات",
      "mins": 7,
      "body": [
        "input type=\"file\" بيفتح ملفات الجهاز، و capture=\"environment\" بيفتح الكاميرا الخلفية مباشرة على الموبايل.",
        "الملف المختار بيتقرا بـ FileReader أو بـ URL.createObjectURL لعرض صورة.",
        "متنساش تتحقق من نوع الملف وحجمه قبل ما ترفعه، عشان ما ترفعش ملف ضخم بالغلط."
      ],
      "code": {
        "lang": "html",
        "text": "<label for=\"photo\">صوّر حاجة</label>\n<input id=\"photo\" type=\"file\" accept=\"image/*\" capture=\"environment\">\n<img id=\"preview\" alt=\"معاينة الصورة\" style=\"max-width:100%;border-radius:12px\">\n\n<script>\n  const input = document.getElementById(\"photo\");\n  const preview = document.getElementById(\"preview\");\n\n  input.addEventListener(\"change\", () => {\n    const file = input.files && input.files[0];\n    if (!file) return;\n    if (!file.type.startsWith(\"image/\")) {\n      alert(\"اختار صورة بس\");\n      return;\n    }\n    if (file.size > 5 * 1024 * 1024) {\n      alert(\"الصورة أكبر من 5 ميجا\");\n      return;\n    }\n    preview.src = URL.createObjectURL(file);\n  });\n</script>"
      },
      "exercise": "خد صورة من كاميرا موبايلك واعرضها في الصفحة، وارفض أي ملف مش صورة.",
      "solution": "input type=file مع accept=image/* وcapture بيفتح الكاميرا، وبنرفض أي ملف مش صورة قبل ما نعرضه.",
      "solCode": "<input id=\"cam\" type=\"file\" accept=\"image/*\" capture=\"environment\">\n<img id=\"preview\" alt=\"الصورة اللي اتاخدت\" width=\"240\">\n\n<script>\n  document.getElementById(\"cam\").addEventListener(\"change\", (e) => {\n    const file = e.target.files[0];\n    if (!file || !file.type.startsWith(\"image/\")) {\n      alert(\"الملف ده مش صورة\");\n      return;\n    }\n    document.getElementById(\"preview\").src = URL.createObjectURL(file);\n  });\n</script>",
      "quiz": [
        {
          "q": "capture=\"environment\" بيفتح إيه؟",
          "options": [
            "الكاميرا الخلفية",
            "الملفات بس",
            "الإشعارات"
          ],
          "answer": 0,
          "why": "بيوجّه المتصفح يفتح الكاميرا مباشرة."
        },
        {
          "q": "ليه بنتحقق من حجم الملف؟",
          "options": [
            "عشان ما نرفعش ملف ضخم يعلّق التطبيق",
            "عشان الاسم",
            "عشان اللون"
          ],
          "answer": 0,
          "why": "الملفات الكبيرة بتاكل ذاكرة ووقت رفع."
        }
      ],
      "check": {
        "lang": "html",
        "dom": [
          "input[type=file]",
          "#preview"
        ],
        "attr": [
          {
            "sel": "input[type=file]",
            "name": "accept"
          }
        ]
      }
    },
    {
      "id": "mob-7",
      "title": "التخزين على الموبايل",
      "mins": 8,
      "body": [
        "localStorage بيحفظ نصوص صغيرة (لحد حوالي 5 ميجا) وبتفضل بعد قفل التطبيق — مناسب للإعدادات والتقدّم.",
        "IndexedDB للبيانات الكبيرة (صور، قوايم طويلة) وبيشتغل بـ JavaScript، لكن كوده أطول.",
        "قاعدة: خزّن نسخة على السيرفر لو البيانات مهمة؛ التخزين المحلي ممكن يتمسح لو المستخدم نضّف بيانات المتصفح."
      ],
      "code": {
        "lang": "javascript",
        "text": "const KEY = \"tasks.v1\";\n\nfunction save(tasks) {\n  localStorage.setItem(KEY, JSON.stringify(tasks));\n}\n\nfunction load() {\n  try {\n    const raw = localStorage.getItem(KEY);\n    return raw ? JSON.parse(raw) : [];\n  } catch (e) {\n    return [];\n  }\n}\n\nconst tasks = load();\ntasks.push({ id: Date.now(), title: \"مراجعة الدرس\", done: false });\nsave(tasks);\n\nconsole.log(load().length);   // 1\nconsole.log(JSON.stringify(load()[0].title));   // \"مراجعة الدرس\""
      },
      "exercise": "اعمل حفظ واسترجاع لقايمة مهام، وأضف مهمة، واقفل الصفحة وارجع لها.",
      "solution": "بنحفظ القايمة كـJSON في localStorage، وبنقراها أول ما الصفحة تفتح — كده المهام بتفضل بعد القفل.",
      "solCode": "<script>\n  const KEY = \"tasks\";\n  const list = JSON.parse(localStorage.getItem(KEY) || \"[]\");\n\n  function save() { localStorage.setItem(KEY, JSON.stringify(list)); }\n\n  function render() {\n    document.getElementById(\"out\").innerHTML = list.map((t) => `<li>${t}</li>`).join(\"\");\n  }\n\n  document.getElementById(\"add\").addEventListener(\"click\", () => {\n    const v = document.getElementById(\"t\").value.trim();\n    if (!v) return;\n    list.push(v); save(); render();\n  });\n\n  render();\n</script>",
      "quiz": [
        {
          "q": "localStorage بيتسح إمتى؟",
          "options": [
            "لو المستخدم نضّف بيانات المتصفح",
            "كل مرة يقفل التطبيق",
            "بعد ساعة"
          ],
          "answer": 0,
          "why": "البيانات بتفضل لحد ما تتمسح يدويًا أو من إعدادات المتصفح."
        },
        {
          "q": "إمتى نستخدم IndexedDB؟",
          "options": [
            "لما البيانات تبقى كبيرة أو معقدة",
            "لما نحتاج نصوص صغيرة",
            "لما نحتاج إشعارات"
          ],
          "answer": 0,
          "why": "بيتحمل بيانات أكبر بكثير من localStorage."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 3,
        "need": [
          "localstorage.getitem",
          "json.parse",
          "json.stringify"
        ]
      }
    },
    {
      "id": "mob-8",
      "title": "من صفحة لـ APK",
      "mins": 8,
      "body": [
        "WebToApk بياخد رابط صفحتك أو ملف HTML وبيطلع ملف APK بتثبته على أندرويد.",
        "لازم الصفحة تكون منشورة على لينك https (زي GitHub Pages)، والأفضل تكون PWA كاملة عشان تفتح أوفلاين.",
        "بعد التثبيت: التطبيق بيفتح صفحتك جوه WebView — أي تعديل في الصفحة بيظهر من غير ما تعيد تثبيت."
      ],
      "code": {
        "lang": "bash",
        "text": "# ١) انشر الصفحة (GitHub Pages) وخد اللينك:\n#    https://USERNAME.github.io/REPO/\n\n# ٢) افتح WebToApk (من جوجل بلاي أو الويب)\n# ٣) الصق اللينك، اكتب اسم التطبيق، اختار الأيقونة واللون\n# ٤) اعمل APK ونزّله، وبعدها ثبّته (لازم تسمح بالتثبيت من مصدر غير معروف)\n\n# ٥) جرّب: افتح التطبيق، اقفل النت، وشوف بيشتغل ولا لأ"
      },
      "exercise": "اعمل APK لصفحة من صفحاتك، وثبّته، وافتحه من غير نت.",
      "solution": "بنلف الموقع بـCapacitor ونبني APK من نفس الملفات، والـservice worker بيخلي التطبيق يفتح أوفلاين.",
      "solCode": "npm i @capacitor/core @capacitor/cli\nnpx cap init \"الأكاديمية\" com.example.academy --web-dir=.\nnpx cap add android\nnpx cap sync\ncd android && ./gradlew assembleDebug\n# الملف: android/app/build/outputs/apk/debug/app-debug.apk",
      "quiz": [
        {
          "q": "الـ APK من WebToApk بيعرض إيه؟",
          "options": [
            "صفحتك جوه WebView",
            "نسخة من الصفحة جوه الملف",
            "تطبيق مستقل بلغة Java"
          ],
          "answer": 0,
          "why": "بيغلّف صفحتك في متصفح مدمج."
        },
        {
          "q": "لازم الصفحة تكون على أي بروتوكول؟",
          "options": [
            "https",
            "ftp",
            "file بس"
          ],
          "answer": 0,
          "why": "الـ https مطلوب للـ PWA وللـ service worker."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 3,
        "need": [
          "npm i",
          "npx cap",
          "gradlew"
        ]
      }
    },
    {
      "id": "mob-9",
      "title": "التحديث وإصدارات التطبيق",
      "mins": 7,
      "body": [
        "لما تعدّل صفحتك، الـ service worker القديم ممكن يفضل يخدم نسخة قديمة. الحل: غيّر اسم الكاش مع كل إصدار.",
        "حط رقم إصدار في الصفحة (زي v1.2) عشان تعرف أي نسخة شغالة عند المستخدم.",
        "لو التطبيق مثبت كـ APK بيحمّل من اللينك، تحديث الصفحة = تحديث التطبيق من غير إعادة تثبيت."
      ],
      "code": {
        "lang": "javascript",
        "text": "var VERSION = \"v1.2\";\nvar CACHE = \"app-\" + VERSION;   // اسم الكاش بيتغير مع كل إصدار\n\nself.addEventListener(\"activate\", function (event) {\n  event.waitUntil(\n    caches.keys().then(function (keys) {\n      return Promise.all(\n        keys.filter(function (k) { return k !== CACHE; })\n            .map(function (k) { return caches.delete(k); })\n      );\n    })\n  );\n});\n\n// في الصفحة: اعرض رقم الإصدار للمستخدم\ndocument.addEventListener(\"DOMContentLoaded\", function () {\n  var el = document.getElementById(\"ver\");\n  if (el) el.textContent = VERSION;\n});"
      },
      "exercise": "غيّر رقم الإصدار وارفع التحديث، وتأكد إن المستخدم بيشوف النسخة الجديدة بعد ما يحدّث.",
      "solution": "بنغيّر versionCode وversionName (أو رقم النسخة في الـmanifest)، والمستخدم بيشوف التحديث لما ينزّل النسخة الجديدة — والـSW لازم يتغير اسم الكاش.",
      "solCode": "// android/app/build.gradle\n// versionCode 3        ← بيزيد كل إصدار\n// versionName \"1.2.0\"\n\n// sw.js\n// var CACHE = \"academy-v3.3\";   ← غيّر الاسم مع كل نشر",
      "quiz": [
        {
          "q": "ليه بنغيّر اسم الكاش مع كل إصدار؟",
          "options": [
            "عشان نمسح القديم ونجيب الجديد",
            "عشان الملف يبقى أصغر",
            "عشان الأيقونة"
          ],
          "answer": 0,
          "why": "الاسم الجديد بيخلي المتصفح يعتبر الملفات جديدة."
        },
        {
          "q": "لو التطبيق APK بيحمّل صفحة من النت، التحديث بيتم إزاي؟",
          "options": [
            "بتحدّث الصفحة على السيرفر",
            "بإعادة تثبيت APK كل مرة",
            "مش بيتم"
          ],
          "answer": 0,
          "why": "الـ WebView بيعرض الصفحة الحالية على اللينك."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "versioncode",
          "versionname"
        ]
      }
    },
    {
      "id": "mob-10",
      "title": "مشروع: تطبيق مهام أوفلاين",
      "mins": 10,
      "body": [
        "هنجمع كل حاجة: صفحة RTL، تصميم للمس، حفظ في localStorage، وmanifest عشان تتحول لتطبيق.",
        "الملفات: index.html و app.js و style.css و manifest.webmanifest — وسكريبت service worker لو عايز أوفلاين كامل.",
        "جرّب على موبايلك: ضيف مهام، اقفل التطبيق، وارجع — لازم تلقى المهام زي ما هي."
      ],
      "code": {
        "lang": "html",
        "text": "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n  <meta name=\"theme-color\" content=\"#0f6b5c\">\n  <link rel=\"manifest\" href=\"manifest.webmanifest\">\n  <title>المهام</title>\n</head>\n<body>\n  <h1>المهام</h1>\n  <input id=\"title\" placeholder=\"مهمة جديدة\" aria-label=\"مهمة جديدة\">\n  <button id=\"add\" type=\"button\">ضيف</button>\n  <ul id=\"list\"></ul>\n\n  <script>\n    const KEY = \"tasks.v1\";\n    const list = document.getElementById(\"list\");\n    const input = document.getElementById(\"title\");\n\n    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };\n    const save = (t) => localStorage.setItem(KEY, JSON.stringify(t));\n\n    function render() {\n      const tasks = load();\n      list.innerHTML = \"\";\n      tasks.forEach((task) => {\n        const li = document.createElement(\"li\");\n        li.textContent = task.title;\n        li.style.padding = \"12px\";\n        if (task.done) li.style.textDecoration = \"line-through\";\n        li.addEventListener(\"click\", () => {\n          const all = load().map((t) => t.id === task.id ? { ...t, done: !t.done } : t);\n          save(all);\n          render();\n        });\n        list.appendChild(li);\n      });\n    }\n\n    document.getElementById(\"add\").addEventListener(\"click\", () => {\n      const title = input.value.trim();\n      if (!title) return;\n      save(load().concat({ id: Date.now(), title: title, done: false }));\n      input.value = \"\";\n      render();\n    });\n\n    render();\n  </script>\n</body>\n</html>"
      },
      "exercise": "ضيف زرار حذف لكل مهمة، وارفع التطبيق وثبّته على موبايلك.",
      "solution": "كل مهمة ليها id، وزرار الحذف بيفلتر القايمة ويحفظها من جديد.",
      "solCode": "<ul id=\"list\"></ul>\n\n<script>\n  let tasks = [\n    { id: 1, title: \"مذاكرة\" },\n    { id: 2, title: \"تمرين\" },\n  ];\n\n  function save() {\n    localStorage.setItem(\"tasks\", JSON.stringify(tasks));\n  }\n\n  function render() {\n    document.getElementById(\"list\").innerHTML = tasks\n      .map((t) => `<li>${t.title} <button class=\"del\" data-del=\"${t.id}\">حذف</button></li>`)\n      .join(\"\");\n  }\n\n  function removeTask(id) {\n    tasks = tasks.filter((t) => t.id !== id);\n    save();\n    render();\n  }\n\n  document.getElementById(\"list\").addEventListener(\"click\", (e) => {\n    const btn = e.target.closest(\".del\");\n    if (btn) removeTask(Number(btn.dataset.del));\n  });\n\n  render();\n</script>",
      "quiz": [
        {
          "q": "ليه بنعمل render بعد كل تعديل؟",
          "options": [
            "عشان الشاشة تعكس البيانات الجديدة",
            "عشان الكود يبقى أطول",
            "عشان الكاش"
          ],
          "answer": 0,
          "why": "البيانات اتغيرت، فلازم نعيد رسم القايمة."
        },
        {
          "q": "الملف اللي بيخلي الموقع يبقى تطبيق اسمه إيه؟",
          "options": [
            "manifest.webmanifest",
            "index.html",
            "style.css"
          ],
          "answer": 0,
          "why": "المانيفست هو تعريف التطبيق للموبايل."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<ul id=\"list\"></ul>\n\n<script>\n  const tasks = [\n    { id: 1, title: \"مذاكرة\" },\n    { id: 2, title: \"تمرين\" },\n  ];\n\n  function save() {\n    localStorage.setItem(\"tasks\", JSON.stringify(tasks));\n  }\n\n  function render() {\n    document.getElementById(\"list\").innerHTML = tasks\n      .map((t) => `<li>${t.title} <button class=\"del\" data-del=\"${t.id}\">حذف</button></li>`)\n      .join(\"\");\n  }\n\n  render();\n</script>\n",
        "act": [
          {
            "sel": ".del[data-del='1']",
            "click": true
          }
        ],
        "dom": [
          "#list"
        ],
        "text": [
          "تمرين"
        ],
        "not": [
          "مذاكرة"
        ]
      }
    }
  ]
});
