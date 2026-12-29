/* محتوى الأكاديمية — الجزء ٢ من ٥: بناء صفحات الويب + أساسيات الذكاء الاصطناعي */
/* مسار ٣ — بناء صفحات الويب */
window.ACADEMY_PATHS.push({
  "id": "web",
  "icon": "🌐",
  "title": "بناء صفحات الويب",
  "desc": "HTML وCSS وجافاسكريبت، وبعدها تنشر صفحتك على لينك حقيقي بـ GitHub Pages.",
  "lessons": [
    {
      "id": "web-1",
      "title": "أول صفحة HTML",
      "mins": 6,
      "body": [
        "أي صفحة ويب مبنية من HTML: عناصر بتوصف المحتوى. h1 عنوان رئيسي، p فقرة، img صورة، a لينك.",
        "وسم html بـ dir=\"rtl\" بيخلي اتجاه الصفحة من اليمين للشمال، و lang=\"ar\" بيقول للمتصفح إن المحتوى عربي.",
        "احفظ الملف باسم index.html وافتحه في المتصفح — مفيش حاجة تانية مطلوبة."
      ],
      "code": {
        "lang": "html",
        "text": "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <title>صفحتي</title>\n</head>\n<body>\n  <h1>أهلاً بيك</h1>\n  <p>دي أول صفحة ليا.</p>\n  <a href=\"https://example.com\">لينك تجربة</a>\n</body>\n</html>"
      },
      "exercise": "زوّد في الصفحة صورة بـ img وليها alt، وعنوان تاني h2.",
      "solution": "الوسم img بياخد src للمسار و alt للنص البديل اللي بيتقرأ لو الصورة مش ظهرت، وh2 عنوان فرعي تحت h1.",
      "solCode": "<h2>مشاريعي</h2>\n<img src=\"assets/cover.jpg\" alt=\"غلاف أكاديمية مستر يوسف\" width=\"320\">",
      "quiz": [
        {
          "q": "إيه وظيفة dir=\"rtl\"؟",
          "options": [
            "بتخلي الصفحة من اليمين للشمال",
            "بتغيّر لون الصفحة",
            "بتسرّع التحميل"
          ],
          "answer": 0,
          "why": "dir بتحدد اتجاه النص والعناصر؛ rtl مناسب للعربي."
        },
        {
          "q": "العنوان الرئيسي بيتكتب بأنهي وسم؟",
          "options": [
            "p",
            "h1",
            "div"
          ],
          "answer": 1,
          "why": "h1 هو العنوان الرئيسي، وp للفقرات."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<h1>صفحتي</h1>\n<p>أهلاً بيك في أول صفحة ليا.</p>\n",
        "dom": [
          "h2",
          "img"
        ],
        "attr": [
          {
            "sel": "img",
            "name": "alt"
          }
        ]
      }
    },
    {
      "id": "web-2",
      "title": "التنسيق بـ CSS",
      "mins": 7,
      "body": [
        "CSS بتتحكم في الشكل: الألوان، المسافات، الحدود، والخطوط. بتكتبها جوه style في الصفحة أو في ملف .css منفصل.",
        "المحدد (selector) بيقول الشكل بيتطبق على إيه: body لكل الصفحة، .card لأي عنصر فيه class=\"card\".",
        "من أهم الخصائص: padding للمسافة الداخلية، margin للخارجية، border-radius لتدوير الأطراف."
      ],
      "code": {
        "lang": "html",
        "text": "<style>\n  body {\n    font-family: Tahoma, sans-serif;\n    background: #f6f5f2;\n    color: #1c1c1e;\n  }\n  .card {\n    background: #ffffff;\n    border: 1px solid #e6e3dd;\n    border-radius: 14px;\n    padding: 16px;\n    margin: 12px 0;\n  }\n</style>\n\n<div class=\"card\">كارت متنسّق بـ CSS</div>"
      },
      "exercise": "اعمل class اسمه title فيه حجم خط أكبر ولون أخضر، وطبّقه على عنوان في صفحتك.",
      "solution": "بنكتب كلاس بـ. قبل الاسم، وبنربطه بالعنصر بـclass في الـHTML.",
      "solCode": "<style>\n  .title { font-size: 2rem; color: #1E7A3C; }\n</style>\n<h1 class=\"title\">أكاديمية مستر يوسف</h1>",
      "quiz": [
        {
          "q": ".card في CSS معناها إيه؟",
          "options": [
            "عنصر اسمه card",
            "أي عنصر عليه class=\"card\"",
            "أي عنصر id=\"card\""
          ],
          "answer": 1,
          "why": "النقطة قبل الاسم بتستهدف الـ class. الـ id بيتكتب بـ #."
        },
        {
          "q": "إيه الفرق بين padding و margin؟",
          "options": [
            "padding مسافة جوه العنصر، وmargin مسافة برّه",
            "العكس",
            "مفيش فرق"
          ],
          "answer": 0,
          "why": "padding بين المحتوى والحد، وmargin بين العنصر واللي حواليه."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<h1>أكاديمية مستر يوسف</h1>\n<p>اتعلم برمجة من الصفر.</p>\n",
        "dom": [
          "h1.title",
          "style"
        ]
      }
    },
    {
      "id": "web-3",
      "title": "النماذج (Forms)",
      "mins": 7,
      "body": [
        "الفورم بيجمع بيانات من المستخدم. كل حقل ليه label مربوط بـ for = id الحقل، وده مهم للموبايل وللوصولية.",
        "input للأسطر القصيرة، textarea للنصوص الطويلة، button type=\"submit\" للإرسال.",
        "خاصية required بتمنع الإرسال لو الحقل فاضي، و type=\"tel\" بيفتح لوحة أرقام على الموبايل."
      ],
      "code": {
        "lang": "html",
        "text": "<form>\n  <label for=\"name\">الاسم</label>\n  <input id=\"name\" name=\"name\" type=\"text\" required>\n\n  <label for=\"phone\">الموبايل</label>\n  <input id=\"phone\" name=\"phone\" type=\"tel\">\n\n  <label for=\"msg\">رسالتك</label>\n  <textarea id=\"msg\" name=\"msg\" rows=\"3\"></textarea>\n\n  <button type=\"submit\">ابعت</button>\n</form>"
      },
      "exercise": "اعمل فورم فيه اسم وإيميل وزر إرسال، وخلي الإيميل من نوع email و required.",
      "solution": "كل حقل ليه label مربوط بـfor/id، و type=email بيخلي المتصفح يتحقق من الشكل، و required بيمنع الإرسال لو فاضي.",
      "solCode": "<form>\n  <label for=\"name\">الاسم</label>\n  <input id=\"name\" name=\"name\" type=\"text\" required>\n\n  <label for=\"email\">الإيميل</label>\n  <input id=\"email\" name=\"email\" type=\"email\" required>\n\n  <button type=\"submit\">إرسال</button>\n</form>",
      "quiz": [
        {
          "q": "إيه وظيفة required؟",
          "options": [
            "بتخلي الحقل إجباري قبل الإرسال",
            "بتخلي الحقل مخفي",
            "بتلوّن الحقل"
          ],
          "answer": 0,
          "why": "المتصفح بيرفض إرسال الفورم لو الحقل المطلوب فاضي."
        },
        {
          "q": "لربط label بحقل إيه الصح؟",
          "options": [
            "for = id الحقل",
            "name = name الحقل",
            "href = id الحقل"
          ],
          "answer": 0,
          "why": "label for لازم يطابق id الحقل."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<form>\n  <label for=\"name\">الاسم</label>\n  <input id=\"name\" name=\"name\" type=\"text\">\n\n  <button type=\"submit\">إرسال</button>\n</form>\n",
        "dom": [
          "form",
          "#name",
          "input[type=email][required]",
          "button[type=submit]"
        ]
      }
    },
    {
      "id": "web-4",
      "title": "جافاسكريبت في الصفحة",
      "mins": 8,
      "body": [
        "جافاسكريبت بتخلي الصفحة تتفاعل. getElementById بترجّع العنصر اللي ليه نفس id.",
        "addEventListener بتخليك تنفّذ كود لما يحصل حدث معين زي click.",
        "استخدم textContent لتغيير النص — أأمن وأسرع من innerHTML لما يكون المحتوى نص عادي."
      ],
      "code": {
        "lang": "html",
        "text": "<button id=\"btn\">اضغط هنا</button>\n<p id=\"out\"></p>\n\n<script>\n  const btn = document.getElementById(\"btn\");\n  const out = document.getElementById(\"out\");\n\n  btn.addEventListener(\"click\", () => {\n    out.textContent = \"أهلاً! الزر اشتغل.\";\n  });\n</script>"
      },
      "exercise": "زوّد عدّاد: كل ضغطة على الزر تزوّد رقم وتطبعه في out.",
      "solution": "بنحتفظ بالرقم في متغير بره الدالة، وكل ضغطة بتزوّده واحد وتكتبه في العنصر out.",
      "solCode": "<button id=\"btn\">اضغط</button>\n<p id=\"out\">0</p>\n\n<script>\n  let count = 0;\n  const out = document.getElementById(\"out\");\n  document.getElementById(\"btn\").addEventListener(\"click\", () => {\n    count++;\n    out.textContent = count;\n  });\n</script>",
      "quiz": [
        {
          "q": "إيه وظيفة addEventListener؟",
          "options": [
            "بتنفّذ كود لما يحصل حدث",
            "بتضيف ستايل",
            "بتعمل ملف جديد"
          ],
          "answer": 0,
          "why": "بتربط دالة بحدث زي click أو input."
        },
        {
          "q": "لو العنصر مش موجود، getElementById بترجّع إيه؟",
          "options": [
            "null",
            "undefined",
            "خطأ"
          ],
          "answer": 0,
          "why": "بترجّع null، وأي قراءة خاصية بعدها بتطلع TypeError."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<button id=\"btn\">اضغط</button>\n<p id=\"out\">0</p>\n\n<script>\n  const out = document.getElementById(\"out\");\n  document.getElementById(\"btn\").addEventListener(\"click\", () => {\n    // زوّد العدّاد واكتبه في out\n  });\n</script>\n",
        "act": [
          {
            "sel": "#btn",
            "click": true
          }
        ],
        "dom": [
          "#out"
        ],
        "text": [
          "1"
        ]
      }
    },
    {
      "id": "web-5",
      "title": "النشر على GitHub Pages",
      "mins": 8,
      "body": [
        "GitHub Pages بيستضيف صفحتك مجانًا على لينك جاهز. الخطوات: اعمل ريبو، ارفع الملفات، فعّل Pages.",
        "الأوامر دي بتترفع من جهازك بالترمنال. استبدل USERNAME و REPO باسمك واسم الريبو.",
        "بعد التفعيل استنى دقيقة تقريبًا، واللينك بيبقى بالشكل: https://USERNAME.github.io/REPO/"
      ],
      "code": {
        "lang": "bash",
        "text": "# ١) اعمل ريبو جديد فاضي على GitHub\n# ٢) من جوّه فولدر المشروع:\n\ngit init\ngit add .\ngit commit -m \"أول صفحة\"\ngit branch -M main\ngit remote add origin https://github.com/USERNAME/REPO.git\ngit push -u origin main\n\n# ٣) من الريبو: Settings → Pages\n#    اختار Branch: main و Folder: / (root) ثم Save\n# ٤) اللينك: https://USERNAME.github.io/REPO/"
      },
      "exercise": "انشر صفحتك على GitHub Pages وافتح اللينك من الموبايل، وتأكد إن العربي ظاهر صح.",
      "solution": "بنعمل ريبو، نرفع الملفات، ونشغّل Pages من Settings ← Pages على فرع main، وبعد دقيقة بنفتح اللينك من الموبايل.",
      "solCode": "git init\ngit add .\ngit commit -m \"أول صفحة\"\ngit branch -M main\ngit remote add origin https://github.com/USER/REPO.git\ngit push -u origin main\n# بعدين: Settings ← Pages ← Deploy from a branch ← main / root\n# اللينك: https://USER.github.io/REPO/",
      "quiz": [
        {
          "q": "ملف الصفحة الرئيسية لازم اسمه إيه؟",
          "options": [
            "home.html",
            "index.html",
            "main.html"
          ],
          "answer": 1,
          "why": "السيرفر بيدوّر على index.html ويعرضها كصفحة رئيسية."
        },
        {
          "q": "فين بتفعّل GitHub Pages؟",
          "options": [
            "من Settings → Pages",
            "من Issues",
            "من Actions"
          ],
          "answer": 0,
          "why": "الإعدادات → Pages، وتختار الفرع والمجلد."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 4,
        "need": [
          "git init",
          "git add",
          "git commit",
          "git push"
        ]
      }
    },
    {
      "id": "web-6",
      "title": "التصميم المتجاوب (Responsive)",
      "mins": 9,
      "body": [
        "الصفحة لازم تبقى مقروءة على الموبايل زي الكمبيوتر. الأساس: وسم viewport في الهيد.",
        "Flexbox بيرتّب العناصر في صف أو عمود بمرونة، و grid بيقسّم الصفحة أعمدة — وده الأسهل للكروت.",
        "media query بتغيّر التنسيق حسب عرض الشاشة، و repeat(auto-fit, minmax(240px, 1fr)) بتخلي الكروت تتظبط لوحدها."
      ],
      "code": {
        "lang": "html",
        "text": "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n\n<style>\n  .cards {\n    display: grid;\n    gap: 12px;\n    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));\n  }\n  .card {\n    background: #fff;\n    border: 1px solid #e6e3dd;\n    border-radius: 14px;\n    padding: 16px;\n  }\n  @media (max-width: 430px) {\n    .card { padding: 12px; font-size: 14px; }\n  }\n</style>\n\n<div class=\"cards\">\n  <div class=\"card\">كارت ١</div>\n  <div class=\"card\">كارت ٢</div>\n  <div class=\"card\">كارت ٣</div>\n</div>"
      },
      "exercise": "اعمل شبكة 3 كروت، وصغّر الشاشة في المتصفح وشوف الكروت بتنزل تحت بعض لوحدها.",
      "solution": "grid مع repeat(auto-fit, minmax(220px, 1fr)) بيخلي الكروت تنزل تحت بعض لوحدها لما الشاشة تضيق.",
      "solCode": "<div class=\"cards\">\n  <div class=\"card\">١</div>\n  <div class=\"card\">٢</div>\n  <div class=\"card\">٣</div>\n</div>\n\n<style>\n  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }\n  .card { border: 1px solid #ddd; border-radius: 12px; padding: 16px; }\n</style>",
      "quiz": [
        {
          "q": "وسم viewport بيفيد في إيه؟",
          "options": [
            "بيخلي الصفحة تتناسب مع عرض شاشة الموبايل",
            "بيغيّر لون الصفحة",
            "بيحمّل الصور أسرع"
          ],
          "answer": 0,
          "why": "من غيره الموبايل بيصغّر الصفحة كأنها صفحة كمبيوتر."
        },
        {
          "q": "auto-fit في grid بتعمل إيه؟",
          "options": [
            "بتظبط عدد الأعمدة حسب المساحة المتاحة",
            "بتخفي العناصر الزيادة",
            "بتحوّل الشبكة لجدول"
          ],
          "answer": 0,
          "why": "بتكرر الأعمدة بعدد ما يدخل في العرض المتاح."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<div class=\"cards\">\n  <div class=\"card\">١</div>\n</div>\n\n<style>\n  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }\n  .card { border: 1px solid #ddd; border-radius: 12px; padding: 16px; }\n</style>\n",
        "dom": [
          ".cards",
          ".card"
        ],
        "count": [
          {
            "sel": ".card",
            "n": 3
          }
        ]
      }
    },
    {
      "id": "web-7",
      "title": "الوصولية (Accessibility)",
      "mins": 7,
      "body": [
        "الوصولية معناها إن أي حد يقدر يستخدم صفحتك: قارئ الشاشة، الكيبورد، وشاشة صغيرة، وشخص عنده ضعف نظر.",
        "alt للصور بيوصفها لو مش ظاهرة، والعناوين h1 ثم h2 بترتيب بتخلي التنقل مفهوم.",
        "التباين اللوني مهم: نص رمادي فاتح على أبيض صعب يتقرا. وكل زرار لازم يبان إنه زرار."
      ],
      "code": {
        "lang": "html",
        "text": "<img src=\"logo.png\" alt=\"شعار مستر يوسف\" width=\"64\" height=\"64\">\n\n<nav aria-label=\"الأقسام\">\n  <a href=\"#lessons\">الدروس</a>\n  <a href=\"#contact\">تواصل</a>\n</nav>\n\n<button type=\"button\" aria-label=\"إغلاق القائمة\">✕</button>\n\n<label for=\"search\">دوّر على درس</label>\n<input id=\"search\" type=\"search\" placeholder=\"اكتب كلمة\">"
      },
      "exercise": "خد صفحتك وزوّد alt لكل صورة، وتأكد إنك تقدر توصل لكل اللينكات بالـ Tab.",
      "solution": "كل صورة ليها alt بيوصفها، واللينكات عناصر <a> حقيقية فبتتاخد بالـTab بالترتيب.",
      "solCode": "<img src=\"logo.png\" alt=\"شعار الأكاديمية\">\n<a href=\"#/p/js\">أساسيات البرمجة</a>\n<a href=\"#/p/py\">بايثون</a>\n<!-- جرّب: دوس Tab ورا بعض وشوف الفوكس بيمشي على اللينكات -->",
      "quiz": [
        {
          "q": "إيه فايدة alt في الصور؟",
          "options": [
            "بيوصف الصورة لقارئ الشاشة ولو الصورة مش ظاهرة",
            "بيحمّل الصورة أسرع",
            "بيكبّر الصورة"
          ],
          "answer": 0,
          "why": "alt نص بديل بيوصف محتوى الصورة."
        },
        {
          "q": "ليه الترتيب h1 ثم h2 مهم؟",
          "options": [
            "بيسهّل التنقل بقارئ الشاشة وبيوضح هيكل الصفحة",
            "بيكبّر الخط تلقائيًا",
            "مهم لمحركات البحث بس"
          ],
          "answer": 0,
          "why": "الهيكل المنطقي للعناوين بيساعد قارئات الشاشة والزوار."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<img src=\"logo.png\">\n<a href=\"#/p/js\">أساسيات البرمجة</a>\n",
        "dom": [
          "img[alt]",
          "a[href]"
        ]
      }
    },
    {
      "id": "web-8",
      "title": "التخزين في المتصفح (localStorage)",
      "mins": 8,
      "body": [
        "localStorage بيحفظ بيانات نصية على جهاز الزائر وبتفضل بعد ما يقفل الصفحة — مناسب للإعدادات والتقدّم.",
        "القيمة لازم تكون نص، فبنستخدم JSON.stringify للحفظ و JSON.parse للقراءة.",
        "مينفعش تحفظ فيه أسرار أو كلمات سر، لأنه مقروء من أي كود على نفس الموقع."
      ],
      "code": {
        "lang": "javascript",
        "text": "const KEY = \"demo.settings.v1\";\n\nfunction save(data) {\n  localStorage.setItem(KEY, JSON.stringify(data));\n}\n\nfunction load() {\n  try {\n    return JSON.parse(localStorage.getItem(KEY)) || { theme: \"light\", count: 0 };\n  } catch (e) {\n    return { theme: \"light\", count: 0 };\n  }\n}\n\nconst state = load();\nstate.count += 1;\nsave(state);\n\nconsole.log(localStorage.getItem(KEY));   // {\"theme\":\"light\",\"count\":1}\nlocalStorage.removeItem(KEY);             // مسح"
      },
      "exercise": "اعمل عدّاد زيارات بيحفظ رقمه في localStorage ويطبع «زرت الصفحة X مرة».",
      "solution": "بنقرا العدد من localStorage، نزوّده، نكتبه، ونحفظه تاني — كده الرقم بيفضل بعد ما تقفل الصفحة.",
      "solCode": "<script>\n  const key = \"visits\";\n  const n = Number(localStorage.getItem(key) || 0) + 1;\n  localStorage.setItem(key, n);\n  document.body.insertAdjacentHTML(\"beforeend\", `<p>زرت الصفحة ${n} مرة</p>`);\n</script>",
      "quiz": [
        {
          "q": "localStorage بيحفظ أي نوع؟",
          "options": [
            "نصوص بس",
            "أي كائن مباشرة",
            "ملفات"
          ],
          "answer": 0,
          "why": "بيحفظ نص، فبنحوّل الكائنات بـ JSON."
        },
        {
          "q": "ينفع نحفظ كلمة سر في localStorage؟",
          "options": [
            "أيوه عادي",
            "لأ، لأن أي كود على الموقع يقدر يقراها",
            "أيوه لو مشفرة بـ base64"
          ],
          "answer": 1,
          "why": "المتصفح مش مكان آمن للأسرار؛ base64 مش تشفير."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "localstorage.getitem",
          "localstorage.setitem",
          "مرة"
        ]
      }
    },
    {
      "id": "web-9",
      "title": "جلب البيانات من API",
      "mins": 9,
      "body": [
        "الـ API واجهة بترجّع بيانات في الغالب بصيغة JSON. بتحصل عليها بـ fetch من جافاسكريبت.",
        "الطلب ممكن ياخد وقت، فبتستخدم await، وبتشوف response.ok قبل ما تقرا JSON.",
        "دايمًا حط try/catch واعرض للمستخدم رسالة واضحة لو الشبكة وقعت — بدل صفحة فاضية."
      ],
      "code": {
        "lang": "javascript",
        "text": "async function getUser(id) {\n  const url = \"https://jsonplaceholder.typicode.com/users/\" + id;\n  const response = await fetch(url);\n\n  if (!response.ok) {\n    throw new Error(\"الطلب فشل: \" + response.status);\n  }\n\n  const user = await response.json();\n  return { name: user.name, email: user.email };\n}\n\nasync function main() {\n  try {\n    const user = await getUser(1);\n    console.log(user.name);     // Leanne Graham\n  } catch (e) {\n    console.log(\"مش قادر أجيب البيانات: \" + e.message);\n  }\n}\n\nmain();"
      },
      "exercise": "استدعي API بترجّع قايمة عناصر، واطبع عددها وأول عنصر.",
      "solution": "fetch بيرجّع Promise، وبنحوّل الرد لـJSON وبعدين نطبع الطول وأول عنصر.",
      "solCode": "async function load() {\n  const res = await fetch(\"https://jsonplaceholder.typicode.com/posts\");\n  const items = await res.json();\n  console.log(\"العدد: \" + items.length);\n  console.log(\"أول عنصر: \" + items[0].title);\n}\nload();",
      "quiz": [
        {
          "q": "response.json() بترجّع إيه؟",
          "options": [
            "Promise بنتيجة JSON",
            "نص عادي",
            "رقم الحالة"
          ],
          "answer": 0,
          "why": "لازم await، لأن قراءة الجسم عملية غير متزامنة."
        },
        {
          "q": "لو السيرفر رجع 500، إيه الصح؟",
          "options": [
            "نتأكد من response.ok ونتعامل مع الخطأ",
            "نكمل عادي",
            "نعيد المحاولة للأبد"
          ],
          "answer": 0,
          "why": "500 خطأ سيرفر، فلازم تتعامل معاه وتعرض رسالة."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 2,
        "need": [
          "fetch(",
          "await",
          "json()"
        ]
      }
    },
    {
      "id": "web-10",
      "title": "تحديث الموقع وإدارة النسخ",
      "mins": 8,
      "body": [
        "لما تعدّل ملفات الموقع، المتصفح ممكن يفضل معاه نسخة قديمة من الكاش. الحل: رقم إصدار في اللينك زي style.css?v=2.",
        "Git هو اللي بيحفظ تاريخ التغييرات: commit لكل تعديل مفهوم، ورسالة تقول عملت إيه.",
        "قبل أي تعديل كبير: اعمل commit، وبعد ما تتأكد إن كل حاجة شغالة، ارفع بـ push."
      ],
      "code": {
        "lang": "bash",
        "text": "git status                 # إيه اللي اتغير\ngit add .\ngit commit -m \"أكاديمية: ١٠ مسارات و١٠٠ درس\"\ngit push\n\n# لو عايز تشوف تاريخ التغييرات\ngit log --oneline -5\n\n# ولو عايز ترجع لنسخة قديمة مؤقتًا\ngit checkout <commit> -- index.html"
      },
      "exercise": "عدّل لون في style.css، ارفعه بـ commit وpush، وحدّث الصفحة بـ Ctrl+F5 وشوف التغيير.",
      "solution": "بنعدّل الملف، نعمل commit وpush، وبعد النشر بنعمل تحديث قوي Ctrl+F5 (أو Shift+Reload) عشان الكاش.",
      "solCode": "git add style.css\ngit commit -m \"غيّر لون الخلفية\"\ngit push\n# بعد النشر: Ctrl + F5 (أو Cmd + Shift + R على الماك)",
      "quiz": [
        {
          "q": "ليه بنضيف ?v= في لينك الـ CSS؟",
          "options": [
            "عشان المتصفح يجيب النسخة الجديدة بدل الكاش",
            "عشان الملف يبقى أصغر",
            "عشان يشتغل على الموبايل"
          ],
          "answer": 0,
          "why": "تغيير الرقم بيجبر المتصفح يحمّل الملف من جديد."
        },
        {
          "q": "commit بيعمل إيه؟",
          "options": [
            "بيحفظ التغييرات في تاريخ المشروع",
            "بيرفع الملفات على النت",
            "بيمسح الملفات"
          ],
          "answer": 0,
          "why": "commit حفظ محلي؛ push هو اللي بيرفع للسيرفر."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 3,
        "need": [
          "git add",
          "git commit",
          "git push"
        ]
      }
    }
  ]
});
/* مسار ٤ — أساسيات الذكاء الاصطناعي */
window.ACADEMY_PATHS.push({
  "id": "ai",
  "icon": "🤖",
  "title": "أساسيات الذكاء الاصطناعي",
  "desc": "من فكرة «إيه هو الذكاء الاصطناعي» لحد أول نموذج تعلّم آلي وشبكة عصبية وفهم النماذج اللغوية.",
  "lessons": [
    {
      "id": "ai-1",
      "title": "الذكاء الاصطناعي إيه هو؟",
      "mins": 6,
      "body": [
        "الذكاء الاصطناعي برامج بتعمل مهام كانت محتاجة ذكاء بشري: تصنيف، توقع، ترجمة، توليد نص وصورة.",
        "أي نظام تعلّم آلي فيه تلاتة: بيانات (أمثلة)، نموذج (معادلة فيها أرقام قابلة للتعديل)، وتدريب (تعديل الأرقام لحد ما التوقع يبقى قريب من الصح).",
        "أشهر نوعين: تعلّم مُوجّه (بيانات فيها الإجابة الصح) وتعلّم غير مُوجّه (بيانات من غير إجابات، الهدف اكتشاف أنماط)."
      ],
      "code": {
        "lang": "python",
        "text": "# قاعدة قرار بسيطة — أبسط صورة من «نموذج»\ndef decide(score):\n    return \"ناجح\" if score >= 50 else \"راسب\"\n\nprint(decide(72))   # ناجح\nprint(decide(40))   # راسب"
      },
      "exercise": "غيّر الحد الفاصل من 50 لـ 60 وشوف مين بيتغير حكمه — ده معنى «إعداد النموذج».",
      "solution": "الحد الفاصل (threshold) هو إعداد النموذج: لما ترفعه لـ60، حالات كتير كانت «نعم» بقت «لا» — نفس البيانات، حكم مختلف.",
      "solCode": "def decide(score, threshold=60):\n    return \"ناجح\" if score >= threshold else \"راسب\"\n\nfor s in [45, 55, 65, 75]:\n    print(s, decide(s))",
      "quiz": [
        {
          "q": "التدريب في التعلّم الآلي معناه إيه؟",
          "options": [
            "كتابة الكود يدوي لكل حالة",
            "تعديل أرقام النموذج عشان توقعه يقرب من الصح",
            "جمع البيانات بس"
          ],
          "answer": 1,
          "why": "التدريب هو ضبط أرقام النموذج على البيانات عشان يقل الخطأ."
        },
        {
          "q": "التعلّم المُوجّه بيحتاج إيه؟",
          "options": [
            "بيانات فيها الإجابة الصح",
            "بيانات من غير إجابات",
            "مفيش بيانات"
          ],
          "answer": 0,
          "why": "المُوجّه = أمثلة ومعاها الإجابة الصح."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def decide(score, threshold=50):\n    return \"ناجح\" if score >= threshold else \"راسب\"\n\nfor s in [45, 55, 65, 75]:\n    print(s, decide(s))\n",
        "assert": "decide(55) == \"راسب\" and decide(60) == \"ناجح\" and decide(65) == \"ناجح\""
      }
    },
    {
      "id": "ai-2",
      "title": "البيانات والميزات",
      "mins": 7,
      "body": [
        "البيانات الخام مش كفاية؛ لازم نطلع منها ميزات (features) يعتمد عليها النموذج، زي السن أو السعر أو عدد مرات الشراء.",
        "أول حاجة بتعملها مع أي بيانات: تشوف توزيعها. المتوسط والمدى والقيم الشاذة بيقولوا لك كتير عن جودة البيانات.",
        "بايثون فيها كل ده جاهز: sum و len و max و min و sorted."
      ],
      "code": {
        "lang": "python",
        "text": "ages = [19, 22, 25, 30]\n\nprint(sum(ages) / len(ages))    # 24.0  المتوسط\nprint(max(ages) - min(ages))    # 11    المدى\nprint(sorted(ages))             # [19, 22, 25, 30]"
      },
      "exercise": "اعمل قايمة أسعار ٥ منتجات، واطبع أرخص سعر وأغلى سعر والفرق بينهم.",
      "solution": "min وmax وlen بيدونا الأرخص والأغلى والفرق في سطر واحد.",
      "solCode": "prices = [25, 10, 120, 60, 45]\n\nprint(\"الأرخص:\", min(prices))\nprint(\"الأغلى:\", max(prices))\nprint(\"الفرق:\", max(prices) - min(prices))",
      "quiz": [
        {
          "q": "الميزة (feature) إيه؟",
          "options": [
            "عمود بيانات بيدخل في حساب التوقع",
            "اسم النموذج",
            "النتيجة النهائية"
          ],
          "answer": 0,
          "why": "الميزات هي المدخلات اللي النموذج بيبني عليها توقعه."
        },
        {
          "q": "المدى (range) بيتحسب إزاي؟",
          "options": [
            "أكبر قيمة − أصغر قيمة",
            "المجموع ÷ العدد",
            "أكبر قيمة + أصغر قيمة"
          ],
          "answer": 0,
          "why": "المدى بيقيس التشتت."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "prices = [25, 10, 120, 60, 45]\n\n",
        "lines": [
          "(?<!\\d)10(?!\\d)",
          "(?<!\\d)120(?!\\d)",
          "(?<!\\d)110(?!\\d)"
        ]
      }
    },
    {
      "id": "ai-3",
      "title": "أول نموذج تعلّم آلي",
      "mins": 9,
      "body": [
        "أبسط نموذج تعلّم آلي هو الانحدار الخطي: بندوّر على خط مستقيم y = a×x + b بيمشي أقرب ما يمكن على النقط.",
        "طريقة أقل مجموع مربعات بتحسب a و b مباشرة من البيانات — من غير أي مكتبة خارجية.",
        "بعد ما تلاقي a و b، تقدر تتوقع قيمة جديدة: تحط x في المعادلة وتطلع y."
      ],
      "code": {
        "lang": "python",
        "text": "xs = [1, 2, 3, 4]\nys = [2, 4, 6, 8]\n\nn = len(xs)\nmean_x = sum(xs) / n\nmean_y = sum(ys) / n\n\nnum = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))\nden = sum((x - mean_x) ** 2 for x in xs)\n\na = num / den\nb = mean_y - a * mean_x\n\nprint(a, b)          # 2.0 0.0\nprint(a * 5 + b)     # 10.0  توقع لقيمة 5"
      },
      "exercise": "غيّر ys لـ [3, 5, 7, 9] وشغّل الكود. هتلاقي b اتغير — ليه؟",
      "solution": "لأن b هو نقطة البداية (التقاطع) — لما الأرقام كلها زادت، النموذج لاقى إن b لازم يزيد عشان يفضل ماشي مع البيانات.",
      "solCode": "xs = [1, 2, 3, 4]\nys = [3, 5, 7, 9]        # كانت [2, 4, 6, 8]\n\n# النموذج البسيط: y = w * x + b\nw = (ys[-1] - ys[0]) / (xs[-1] - xs[0])\nb = ys[0] - w * xs[0]\nprint(\"w =\", w, \"b =\", b)   # w = 2.0 , b = 1.0",
      "quiz": [
        {
          "q": "الانحدار الخطي بيدوّر على إيه؟",
          "options": [
            "خط مستقيم أقرب ما يمكن للنقط",
            "دايرة حوالين النقط",
            "شجرة قرارات"
          ],
          "answer": 0,
          "why": "بيقدّر معادلة خط y = a×x + b بأقل خطأ."
        },
        {
          "q": "لو a = 2 و b = 1، توقع x = 3 يساوي إيه؟",
          "options": [
            "5",
            "6",
            "7"
          ],
          "answer": 2,
          "why": "y = 2×3 + 1 = 7."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "xs = [1, 2, 3, 4]\nys = [2, 4, 6, 8]\n\n# النموذج البسيط: y = w * x + b\nw = (ys[-1] - ys[0]) / (xs[-1] - xs[0])\nb = ys[0] - w * xs[0]\nprint(\"w =\", w, \"b =\", b)\n",
        "assert": "w == 2.0 and b == 1.0"
      }
    },
    {
      "id": "ai-4",
      "title": "الشبكات العصبية",
      "mins": 9,
      "body": [
        "الخلية العصبية الصناعية بتعمل حاجتين: بتجمع (كل مدخل × وزن) وتضيف انحياز bias، وبعدها بتطبّق دالة تنشيط.",
        "دالة التنشيط زي ReLU بتحوّل أي قيمة سالبة لصفر وبتسيب الموجب زي ما هو — وده اللي بيخلي الشبكة تتعلم علاقات غير خطية.",
        "الشبكة العصبية = طبقات من الخلايا دي، والتدريب بيعدّل الأوزان والانحيازات عشان الخطأ يقل."
      ],
      "code": {
        "lang": "python",
        "text": "def relu(x):\n    return max(0, x)\n\ndef neuron(inputs, weights, bias):\n    total = sum(i * w for i, w in zip(inputs, weights)) + bias\n    return relu(total)\n\nprint(neuron([2, 1], [1, 1], -1))       # 2\nprint(neuron([1, 2], [0.5, -1], 0.5))   # 0"
      },
      "exercise": "جرّب أوزان [2, 2] وانحياز -3 مع مدخلات [1, 1]، واحسب الناتج بإيدك قبل ما تشغّل.",
      "solution": "الناتج = 2×1 + 2×1 + (-3) = 1. الوزن بيضرب كل مدخل، والانحياز بيتجمع في الآخر.",
      "solCode": "inputs = [1, 1]\nweights = [2, 2]\nbias = -3\n\ntotal = sum(i * w for i, w in zip(inputs, weights)) + bias\nprint(total)   # 1",
      "quiz": [
        {
          "q": "ReLU بتعمل إيه؟",
          "options": [
            "بتحوّل السالب لصفر",
            "بترجّع دايمًا صفر",
            "بتضرب في 2"
          ],
          "answer": 0,
          "why": "ReLU(x) = max(0, x)."
        },
        {
          "q": "الأوزان بتتغير إمتى؟",
          "options": [
            "أثناء التدريب",
            "مبتتغيرش أبدًا",
            "لما المستخدم يفتح الصفحة"
          ],
          "answer": 0,
          "why": "التدريب هو ضبط الأوزان والانحيازات لتقليل الخطأ."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "inputs = [1, 1]\nweights = [3, -1]\nbias = 2\n\ntotal = sum(i * w for i, w in zip(inputs, weights)) + bias\nprint(total)\n",
        "assert": "total == 1"
      }
    },
    {
      "id": "ai-5",
      "title": "النماذج اللغوية والـ prompt",
      "mins": 8,
      "body": [
        "النموذج اللغوي (زي ChatGPT) بيتدرّب على نصوص ضخمة ويتعلم يتوقع الكلمة اللي بعدها، ومن ده بيقدر يجاوب ويكتب.",
        "الـ prompt هو تعليماتك للنموذج. أوضح وأدق = نتيجة أحسن. حدد الدور، المطلوب، والشكل اللي عايزه.",
        "النموذج ممكن يخترع معلومة بثقة (hallucination)، فالمخرجات المهمة لازم تتحقق منها، ولو محتاج بيانات منظمة اطلب JSON."
      ],
      "code": {
        "lang": "python",
        "text": "import json\n\nprompt = \"\"\"أنت مساعد بيشرح ببساطة.\nاشرح الفرق بين المتغير والثابت في سطرين.\"\"\"\n\n# ده مثال لرد منظم راجع من النموذج\nreply = '{\"title\": \"المتغير والثابت\", \"lines\": 2}'\ndata = json.loads(reply)\n\nprint(data[\"title\"])   # المتغير والثابت\nprint(data[\"lines\"])   # 2"
      },
      "exercise": "اكتب prompt بيطلب من النموذج يرجّع JSON فيه title و steps (٣ خطوات) لموضوع تختاره.",
      "solution": "الـprompt المنظم بيحدد الشكل المطلوب بالمفاتيح وبيمنع أي كلام بره الـJSON.",
      "solCode": "prompt = \"\"\"\nرجّع JSON فقط بدون أي شرح، بالمفاتيح دي بالظبط:\n{\n  \"title\": \"عنوان قصير\",\n  \"steps\": [\"خطوة ١\", \"خطوة ٢\", \"خطوة ٣\"]\n}\nالموضوع: إزاي أذاكر ساعة كل يوم.\n\"\"\"",
      "quiz": [
        {
          "q": "إيه أهم حاجة في الـ prompt؟",
          "options": [
            "الوضوح وتحديد المطلوب والشكل",
            "الطول بس",
            "إنه يكون بالإنجليزي"
          ],
          "answer": 0,
          "why": "كل ما التعليمات تبقى واضحة، النتيجة تبقى أقرب للمطلوب."
        },
        {
          "q": "ليه بنتحقق من إجابات النموذج؟",
          "options": [
            "لأنه ممكن يخترع معلومة بثقة",
            "لأنه بيبطأ",
            "لأنه مش بيعرف عربي"
          ],
          "answer": 0,
          "why": "الهلوسة واردة، فالتحقق ضروري في أي حاجة مهمة."
        }
      ],
      "check": {
        "lang": "python",
        "assert": "isinstance(prompt, str) and 'json' in prompt.lower() and 'title' in prompt and 'steps' in prompt"
      }
    },
    {
      "id": "ai-6",
      "title": "التجميع: تعلّم غير مُوجّه",
      "mins": 9,
      "body": [
        "لما ميكونش عندنا إجابات صح، ممكن نخلّي البرنامج يلاقي مجموعات متشابهة لوحده — ده التجميع (clustering).",
        "خوارزمية k-means بتعمل كده: تختار k مراكز، تنسب كل نقطة لأقرب مركز، تحدّث المراكز، وتكرر لحد ما تستقر.",
        "بنستخدم المسافة بين الأرقام كمقياس للتشابه. في البيانات الحقيقية لازم نطبّع القيم الأول عشان عمود كبير ما يسيطرش."
      ],
      "code": {
        "lang": "python",
        "text": "points = [1, 2, 3, 10, 11, 12]\nk = 2\ncenters = [1, 10]\n\nfor step in range(5):\n    groups = [[], []]\n    for p in points:\n        near = 0 if abs(p - centers[0]) <= abs(p - centers[1]) else 1\n        groups[near].append(p)\n    new_centers = [sum(g) / len(g) if g else centers[i] for i, g in enumerate(groups)]\n    if new_centers == centers:\n        break\n    centers = new_centers\n\nprint([round(c, 1) for c in centers])   # [2.0, 11.0]\nprint(groups)                            # [[1, 2, 3], [10, 11, 12]]"
      },
      "exercise": "غيّر k لـ 3 بمراكز [1, 6, 11] وشوف المجموعات بتتقسم إزاي.",
      "solution": "كل نقطة بتتحسب على أقرب مركز: القيم الصغيرة لـ1، الوسطانية لـ6، الكبيرة لـ11.",
      "solCode": "points = [1, 2, 3, 8, 9, 12, 13]\ncenters = [1, 6, 11]\n\ngroups = {c: [] for c in centers}\nfor p in points:\n    nearest = min(centers, key=lambda c: abs(c - p))\n    groups[nearest].append(p)\n\nprint(groups)",
      "quiz": [
        {
          "q": "k-means بتعمل إيه؟",
          "options": [
            "بتقسم البيانات لمجموعات متشابهة",
            "بتتوقع سعر",
            "بتترجم نص"
          ],
          "answer": 0,
          "why": "التجميع بيلاقي مجموعات من غير إجابات مسبقة."
        },
        {
          "q": "ليه بنطبّع القيم قبل التجميع؟",
          "options": [
            "عشان ما عمودش يسيطر على المسافة",
            "عشان البيانات تبقى أصغر",
            "عشان الألوان"
          ],
          "answer": 0,
          "why": "اختلاف المقاييس بيخلي عمود واحد يغلب الباقي."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "points = [1, 2, 3, 8, 9, 12, 13]\ncenters = [1, 13]\n\ngroups = {c: [] for c in centers}\nfor p in points:\n    nearest = min(centers, key=lambda c: abs(c - p))\n    groups[nearest].append(p)\n\nprint(groups)\n",
        "assert": "groups.get(1) == [1, 2, 3] and groups.get(6) == [8] and groups.get(11) == [9, 12, 13]"
      }
    },
    {
      "id": "ai-7",
      "title": "تقييم النموذج",
      "mins": 9,
      "body": [
        "النموذج اللي بيحفظ البيانات مش نافع. عشان كده بنقيس دقته على بيانات ما شافهاش وقت التدريب.",
        "التقسيم الشائع: 80% تدريب و20% اختبار. الدقة = عدد التوقعات الصح ÷ العدد الكلي.",
        "لو الدقة عالية على التدريب وواطية على الاختبار، ده «حفظ» (overfitting) وعلاجه بيانات أكتر أو نموذج أبسط."
      ],
      "code": {
        "lang": "python",
        "text": "# مصنّف بسيط: لو الرقم أكبر من الحد يبقى \"كبير\"\ndef predict(x, threshold=5):\n    return \"كبير\" if x > threshold else \"صغير\"\n\ntest = [(3, \"صغير\"), (8, \"كبير\"), (5, \"كبير\"), (9, \"كبير\")]\n\ncorrect = 0\nfor x, expected in test:\n    if predict(x) == expected:\n        correct += 1\n\naccuracy = correct / len(test)\nprint(f\"الدقة: {accuracy * 100}%\")   # الدقة: 75.0%\n# الحالة (5, \"كبير\") غلط، لأن الشرط x > 5 بيرجع \"صغير\""
      },
      "exercise": "جرّب threshold = 4 وشوف الدقة بتزيد ولا تقل، واشرح ليه.",
      "solution": "لما ترفع الـthreshold لـ4، النموذج بيبقى أصرم فبيقول «نعم» أقل — الدقة ممكن تطلع، لكن الاستدعاء (recall) بيقل. القرار بيعتمد على إيه الأهم عندك.",
      "solCode": "def evaluate(scores, labels, threshold):\n    preds = [s >= threshold for s in scores]\n    correct = sum(p == l for p, l in zip(preds, labels))\n    return correct / len(labels)\n\nscores = [2, 5, 3, 8, 6]\nlabels = [False, True, False, True, True]\n\nfor t in [3, 4]:\n    print(\"threshold\", t, \"دقة\", round(evaluate(scores, labels, t), 2))",
      "quiz": [
        {
          "q": "ليه بنختبر على بيانات مش من التدريب؟",
          "options": [
            "عشان نعرف النموذج بيتصرّف مع حاجة جديدة",
            "عشان نوفر وقت",
            "عشان البيانات تبقى أصغر"
          ],
          "answer": 0,
          "why": "الاختبار على بيانات جديدة هو المقياس الحقيقي."
        },
        {
          "q": "overfitting معناه إيه؟",
          "options": [
            "النموذج حفظ التدريب وبيغلط في الجديد",
            "النموذج بطيء",
            "البيانات ناقصة"
          ],
          "answer": 0,
          "why": "دقة عالية على التدريب وواطية على الاختبار."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def evaluate(scores, labels, threshold):\n    preds = [s >= threshold for s in scores]\n    correct = sum(p == l for p, l in zip(preds, labels))\n    return correct / len(labels)\n\nscores = [2, 5, 3, 8, 6]\nlabels = [False, True, False, True, True]\n\nfor t in [3]:\n    print(\"threshold\", t, \"دقة\", round(evaluate(scores, labels, t), 2))\n",
        "lines": [
          "(?<!\\d)3(?!\\d).*0\\.8",
          "(?<!\\d)4(?!\\d).*1\\.0"
        ]
      }
    },
    {
      "id": "ai-8",
      "title": "الأخلاقيات والتحيّز والخصوصية",
      "mins": 8,
      "body": [
        "النموذج بيتعلم من بيانات فيها تحيّزات بشرية، فممكن يكررها — زي إنه يرفض ناس من منطقة معينة.",
        "الخصوصية: متحطش بيانات شخصية في خدمة خارجية من غير إذن، ومتستخدمش بيانات حد في تدريب من غير موافقة.",
        "المسؤولية: أي قرار مؤثر (شغل، فلوس، صحة) لازم يبقى فيه مراجعة بشرية، والنموذج مساعد مش حاكم."
      ],
      "code": {
        "lang": "python",
        "text": "# فحص تحيّز بسيط: هل القرار بيتغير حسب مجموعة الشخص؟\ndef approve(age, group):\n    return age >= 18 and group == \"A\"   # قاعدة متحيّزة عن قصد كمثال\n\npeople = [(20, \"A\"), (20, \"B\"), (25, \"B\"), (17, \"A\")]\n\nfor age, group in people:\n    print(age, group, \"→\", approve(age, group))\n\n# النتيجة: المجموعة B مرفوضة دايمًا — ده تحيّز لازم يتصلّح"
      },
      "exercise": "عدّل الدالة عشان تشيل شرط المجموعة، وقارن النتائج.",
      "solution": "لما نشيل شرط المجموعة، النموذج بيبقى أعدل ظاهريًا لكن ممكن يبقى أضعف — الأهم إنك تقيس النتيجة لكل مجموعة لوحدها قبل ما تقرر.",
      "solCode": "def approve(income, group=None):\n    # قبل: كانت بترفض مجموعة معينة\n    return income >= 5000\n\ndata = [(6000, \"أ\"), (6000, \"ب\"), (3000, \"أ\"), (9000, \"ب\")]\nfor income, group in data:\n    print(group, income, approve(income, group))\n\nfor g in [\"أ\", \"ب\"]:\n    rows = [x for x in data if x[1] == g]\n    rate = sum(approve(i, g) for i, _ in rows) / len(rows)\n    print(\"نسبة الموافقة لمجموعة\", g, round(rate, 2))",
      "quiz": [
        {
          "q": "التحيّز في النموذج بييجي منين؟",
          "options": [
            "من البيانات اللي اتدرب عليها",
            "من سرعة الإنترنت",
            "من لون الشاشة"
          ],
          "answer": 0,
          "why": "النموذج بيعكس أنماط البيانات، ولو البيانات متحيّزة النتيجة متحيّزة."
        },
        {
          "q": "قرار مؤثر زي التوظيف محتاج إيه؟",
          "options": [
            "مراجعة بشرية",
            "إنه يبقى آلي بالكامل",
            "إنه يبقى سري"
          ],
          "answer": 0,
          "why": "المسؤولية البشرية ضرورية في القرارات المؤثرة."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def approve(income, group=None):\n    if group == \"ب\":\n        return False\n    return income >= 5000\n\ndata = [(6000, \"أ\"), (6000, \"ب\"), (3000, \"أ\"), (9000, \"ب\")]\nfor income, group in data:\n    print(group, income, approve(income, group))\n\nfor g in [\"أ\", \"ب\"]:\n    rows = [x for x in data if x[1] == g]\n    rate = sum(approve(i, g) for i, _ in rows) / len(rows)\n    print(\"نسبة الموافقة لمجموعة\", g, round(rate, 2))\n",
        "assert": "approve(6000, \"أ\") == True and approve(6000, \"ب\") == True and approve(3000, \"أ\") == False and approve(3000, \"ب\") == False"
      }
    },
    {
      "id": "ai-9",
      "title": "الرؤية الحاسوبية والصوت",
      "mins": 8,
      "body": [
        "الكمبيوتر بيشوف الصورة كأرقام: كل بكسل عنده 3 قيم (أحمر، أخضر، أزرق) من 0 لـ 255.",
        "الشبكات الالتفافية (CNN) بتتعلم تكتشف الحدود والأشكال والملامح، وعليها بتتبني التطبيقات زي التعرف على الوجه.",
        "الصوت بيتحول لتمثيل رقمي (waveform أو spectrogram) والنموذج بيتعلم منه — نفس الفكرة: أرقام داخلة، قرار خارج."
      ],
      "code": {
        "lang": "python",
        "text": "# صورة صغيرة 3×3 بالأبيض والأسود (0 أسود، 255 أبيض)\nimage = [\n    [0, 0, 0],\n    [0, 255, 0],\n    [0, 0, 0],\n]\n\nrows = len(image)\ncols = len(image[0])\nbright = sum(sum(row) for row in image) / 255\nprint(\"أبعاد الصورة:\", rows, \"×\", cols)   # 3 × 3\nprint(\"بكسلات مضيئة:\", int(bright))        # 1\n\n# متوسط الإضاءة = 28.3 لو عايز تقيس سطوع الصورة\ntotal = sum(sum(row) for row in image)\nprint(\"متوسط الإضاءة:\", round(total / (rows * cols), 1))   # 28.3"
      },
      "exercise": "اعمل صورة 3×3 فيها خط أفقي أبيض، واطبع عدد البكسلات المضيئة.",
      "solution": "الصورة مصفوفة: كل عنصر بكسل. 255 أبيض و0 أسود، فعدد القيم 255 = عدد البكسلات المضيئة.",
      "solCode": "image = [\n    [255, 255, 255],\n    [0, 0, 0],\n    [0, 0, 0],\n]\n\nbright = sum(1 for row in image for px in row if px > 200)\nprint(\"بكسلات مضيئة:\", bright)   # 3",
      "quiz": [
        {
          "q": "الصورة عند الكمبيوتر إيه؟",
          "options": [
            "أرقام لكل بكسل",
            "نص وصفي",
            "ملف صوت"
          ],
          "answer": 0,
          "why": "الصورة مصفوفة أرقام، والشبكة بتتعلم منها."
        },
        {
          "q": "CNN متخصصة في إيه؟",
          "options": [
            "الصور",
            "الجداول بس",
            "النصوص بس"
          ],
          "answer": 0,
          "why": "الشبكات الالتفافية بتكتشف ملامح الصور."
        }
      ],
      "check": {
        "lang": "python",
        "assert": "len(image) == 3 and all(len(r) == 3 for r in image) and bright == 3"
      }
    },
    {
      "id": "ai-10",
      "title": "مشروع: مصنّف نصوص بسيط",
      "mins": 10,
      "body": [
        "هنبني مصنّف بسيط بيعرف إذا كانت الرسالة «شغل» ولا «شخصي» بناءً على كلمات مفتاحية — من غير أي مكتبة.",
        "الطريقة اسمها bag of words: بنقسم النص لكلمات، ونعدّ كلمات كل فئة، وبعدها نصنّف الجديد بالأكثر تشابهًا.",
        "ده أبسط شكل من التعلّم المُوجّه: عندنا أمثلة ومعاها الفئة الصح، والنموذج بيتعلم منها."
      ],
      "code": {
        "lang": "python",
        "text": "training = [\n    (\"اجتماع الشغل بكره\", \"شغل\"),\n    (\"فاتورة العميل\", \"شغل\"),\n    (\"مكالمة مع المدير\", \"شغل\"),\n    (\"عشاء مع صحابي\", \"شخصي\"),\n    (\"عيد ميلاد أخويا\", \"شخصي\"),\n]\n\ndef words(text):\n    return text.split()\n\ndef predict(text):\n    scores = {\"شغل\": 0, \"شخصي\": 0}\n    for sample, label in training:\n        for w in words(text):\n            if w in words(sample):\n                scores[label] += 1\n    return max(scores, key=scores.get)\n\nprint(predict(\"اجتماع مع المدير\"))   # شغل\nprint(predict(\"عيد ميلاد صحابي\"))    # شخصي"
      },
      "exercise": "ضيف مثالين جداد لكل فئة، وجرّب جمل جديدة وشوف التصنيف صح ولا لأ.",
      "solution": "بنزوّد أمثلة لكل فئة، والتصنيف بيقارن كلمات الجملة الجديدة بأمثلة كل فئة ويختار الأعلى تطابق.",
      "solCode": "samples = {\n    \"رياضة\": [\"مباراة كرة النهاردة\", \"اللاعب سجل هدف\", \"الدوري بدأ\",\n              \"المنتخب فاز امبارح\", \"هدف في الشوط التاني\"],\n    \"تقنية\": [\"نزل تحديث جديد\", \"الموبايل بطاريته ضعيفة\", \"برمجة تطبيق\",\n              \"لابتوب جديد بكارت شاشة\", \"تطبيق ذكاء اصطناعي\"],\n    \"طبخ\": [\"وصفة كيك سهلة\", \"المطبخ فيه أكل\", \"طريقة عمل شوربة\",\n            \"وصفة مكرونة بالصلصة\", \"حلويات رمضان\"],\n}\n\ndef classify(text):\n    words = set(text.split())\n    best, score = None, 0\n    for label, rows in samples.items():\n        hits = sum(len(words & set(r.split())) for r in rows)\n        if hits > score:\n            best, score = label, hits\n    return best or \"مش لاقي\"\n\nprint(classify(\"وصفة مكرونة بالصلصة\"))   # طبخ\nprint(classify(\"هدف في المباراة\"))        # رياضة",
      "quiz": [
        {
          "q": "bag of words معناه إيه؟",
          "options": [
            "تمثيل النص بعدّ كلماته من غير ترتيب",
            "حفظ النص كامل",
            "ترجمة النص"
          ],
          "answer": 0,
          "why": "بنهمل الترتيب ونعتمد على وجود الكلمات."
        },
        {
          "q": "ليه محتاجين أمثلة متنوعة؟",
          "options": [
            "عشان النموذج يتعلم كلمات أكتر لكل فئة",
            "عشان الكود يبقى أطول",
            "عشان يشتغل أوفلاين"
          ],
          "answer": 0,
          "why": "الأمثلة هي اللي بتحدد جودة التصنيف."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "samples = {\n    \"رياضة\": [\"مباراة كرة النهاردة\", \"اللاعب سجل هدف\", \"الدوري بدأ\"],\n    \"تقنية\": [\"نزل تحديث جديد\", \"الموبايل بطاريته ضعيفة\", \"برمجة تطبيق\"],\n    \"طبخ\": [\"وصفة كيك سهلة\", \"المطبخ فيه أكل\", \"طريقة عمل شوربة\"],\n}\n\ndef classify(text):\n    words = set(text.split())\n    best, score = None, 0\n    for label, rows in samples.items():\n        hits = sum(len(words & set(r.split())) for r in rows)\n        if hits > score:\n            best, score = label, hits\n    return best or \"مش لاقي\"\n\nprint(classify(\"هدف في المباراة\"))\n",
        "assert": "len(samples) == 3 and all(len(v) >= 5 for v in samples.values()) and isinstance(classify('هدف في المباراة'), str)"
      }
    }
  ]
});
