/* ============================================================
   أكاديمية مستر يوسف — المسارات، الدروس، الاختبارات، والتقدّم
   ------------------------------------------------------------
   • التخزين: localStorage بنفس أسلوب اللوحة (مفتاح واحد + JSON)
   • مفتاح التقدّم: academy.progress.v1
     { v:1, lessons:{ "js-1":{done:true,at:"ISO"} }, quiz:{ "js-1":{score:2,total:2,at:"ISO"} } }
   • المسارات (hash routing):  #/  ·  #/p/<pathId>  ·  #/l/<lessonId>
   ============================================================ */
(function () {
  "use strict";

  var STORE_KEY = "academy.progress.v1";
  var VERSION = "1.0";

  /* ======================== المحتوى ======================== */
  var DATA = {
    paths: [
      /* ---------------------- ١) أساسيات البرمجة ---------------------- */
      {
        id: "js",
        icon: "🧩",
        title: "أساسيات البرمجة",
        desc: "المتغيرات والشروط والحلقات والدوال والمصفوفات — بلغة جافاسكريبت، نفس اللغة اللي شغّالة في أي متصفح.",
        lessons: [
          {
            id: "js-1",
            title: "المتغيرات والأنواع",
            mins: 6,
            body: [
              "المتغير اسم بنحط جواه قيمة عشان نستخدمها بعدين. في جافاسكريبت بنعرّف المتغير بـ let لو القيمة ممكن تتغير، وبـ const لو مش هتتغير.",
              "كل قيمة ليها نوع: نص string (بين علامات تنصيص)، رقم number، منطقي boolean (true أو false)، وكمان null و undefined لما مفيش قيمة.",
              "بنطبع أي حاجة على الشاشة بـ console.log، وبنعرف نوع القيمة بـ typeof."
            ],
            code: {
              lang: "javascript",
              text: `const name = "يوسف";
let age = 19;
let learning = true;

console.log(name);              // يوسف
console.log(age + 1);           // 20
console.log(typeof learning);   // boolean`
            },
            exercise: "عرّف متغيرين: price بقيمة 50 و qty بقيمة 3، واطبع الإجمالي (price * qty) في الـ console.",
            quiz: [
              {
                q: "إيه الفرق بين let و const؟",
                options: ["مفيش فرق خالص", "const مينفعش نغيّر قيمتها بعد التعريف", "let بتشتغل مع النصوص بس"],
                answer: 1,
                why: "const بتربط الاسم بقيمة ثابتة؛ لو حاولت تعيد التعيين هيطلع خطأ. let مسموح تغيير قيمتها."
              },
              {
                q: "typeof \"5\" بيرجّع إيه؟",
                options: ["number", "string", "boolean"],
                answer: 1,
                why: "الرقم بين علامات تنصيص يبقى نص string، مش رقم. لو عايزه رقم اكتب 5 من غير تنصيص."
              }
            ]
          },
          {
            id: "js-2",
            title: "الشروط (if / else)",
            mins: 7,
            body: [
              "الشرط بيخلّي البرنامج يختار طريق حسب قيمة. بنكتب if (شرط) وبعده else if لحالة تانية، و else لأي حالة باقية.",
              "المقارنة بتتم بـ >= و <= و === (يساوي) و !== (لا يساوي). الأفضل تستخدم === بدل == عشان تمنع تحويلات غريبة بين الأنواع.",
              "الشرط جواه بيبقى true أو false بس؛ أي قيمة تانية بتتحول تلقائيًا."
            ],
            code: {
              lang: "javascript",
              text: `const score = 72;

if (score >= 90) {
  console.log("ممتاز");
} else if (score >= 70) {
  console.log("جيد");
} else {
  console.log("محتاج تحسين");
}
// النتيجة: جيد`
            },
            exercise: "غيّر قيمة score لـ 95 وشغّل الكود، وبعدها لـ 40. شوف النتيجة بتتغير إزاي.",
            quiz: [
              {
                q: "لو score = 70، الكود هيطبع إيه؟",
                options: ["ممتاز", "جيد", "محتاج تحسين"],
                answer: 1,
                why: "الشرط الأول score >= 90 مش متحقق، والتاني score >= 70 متحقق (70 أكبر من أو يساوي 70)، فيطبع جيد."
              },
              {
                q: "ليه نفضّل === بدل == في المقارنة؟",
                options: ["أسرع في التنفيذ", "عشان == بتحوّل النوع تلقائيًا وممكن تدي نتيجة غلط", "مفيش فرق"],
                answer: 1,
                why: "== بتحوّل النوع قبل المقارنة، فـ \"5\" == 5 بتطلع true. === بتقارن النوع والقيمة مع بعض."
              }
            ]
          },
          {
            id: "js-3",
            title: "الحلقات (for / while)",
            mins: 7,
            body: [
              "الحلقة بتكرر نفس الكود عدد مرات. for (let i = 1; i <= 3; i++) معناها: ابدأ من 1، كرر طول ما i أصغر من أو يساوي 3، وزوّد i واحد كل لفة.",
              "لو بتلف على عناصر مصفوفة، استخدم for...of لأنها أوضح وأأمن.",
              "while بتلف طول ما شرط متحقق. خد بالك: لو الشرط ما اتغيرش جوه الحلقة، هتفضل تلف للأبد."
            ],
            code: {
              lang: "javascript",
              text: `for (let i = 1; i <= 3; i++) {
  console.log(i);            // 1 ثم 2 ثم 3
}

const fruits = ["تفاح", "موز", "عنب"];
for (const fruit of fruits) {
  console.log(fruit);
}

let total = 0;
let n = 1;
while (n <= 5) {
  total += n;                // بنجمع 1+2+3+4+5
  n++;
}
console.log(total);          // 15`
            },
            exercise: "اكتب حلقة تطبع الأرقام الزوجية من 2 لـ 10 (استخدم شرط n % 2 === 0 جوه الحلقة).",
            quiz: [
              {
                q: "for (let i = 1; i <= 3; i++) هيلف كام مرة؟",
                options: ["مرتين", "٣ مرات", "٤ مرات"],
                answer: 1,
                why: "i بتاخد 1 و2 و3. لما توصل 4 الشرط i <= 3 يبقى false والحلقة تقف."
              },
              {
                q: "إيه اللي يحصل لو حلقة while شرطها ما بيتغيرش جواها؟",
                options: ["بتقف لوحدها", "بتلف للأبد (infinite loop)", "بتطلع خطأ فورًا"],
                answer: 1,
                why: "الشرط هيفضل true على طول، فالحلقة مش هتخلص. لازم تغيّر المتغير اللي في الشرط جوه الحلقة."
              }
            ]
          },
          {
            id: "js-4",
            title: "الدوال (Functions)",
            mins: 7,
            body: [
              "الدالة كتلة كود ليها اسم، بتاخد مدخلات (parameters) وبترجّع ناتج بـ return. فايدتها إنك تكتب المنطق مرة وتستخدمه كتير.",
              "في طريقتين شائعتين: function عادية، و arrow function بالشكل const f = (x) => ...",
              "أي كود بعد return في نفس الدالة مش بيتنفذ."
            ],
            code: {
              lang: "javascript",
              text: `function add(a, b) {
  return a + b;
}

const double = (n) => n * 2;

console.log(add(2, 3));    // 5
console.log(double(4));    // 8

function greet(name) {
  if (!name) return "أهلاً";   // خروج مبكر
  return "أهلاً " + name;
}
console.log(greet("يوسف"));   // أهلاً يوسف`
            },
            exercise: "اكتب دالة اسمها area بتاخد العرض والطول وترجّع المساحة، واطبع ناتجها لـ 4 × 5.",
            quiz: [
              {
                q: "الدالة من غير return بترجّع إيه؟",
                options: ["0", "undefined", "خطأ"],
                answer: 1,
                why: "لو مفيش return، قيمة الدالة بتطلع undefined."
              },
              {
                q: "const double = (n) => n * 2;  — double(5) بتساوي إيه؟",
                options: ["7", "10", "25"],
                answer: 1,
                why: "الـ arrow function بترجّع ناتج التعبير بعد => تلقائيًا، فـ 5 * 2 = 10."
              }
            ]
          },
          {
            id: "js-5",
            title: "المصفوفات والكائنات",
            mins: 8,
            body: [
              "المصفوفة (array) قايمة مرتبة من القيم، والوصول لعنصر بيبقى بالرقم بدءًا من صفر. push بتضيف في الآخر، و length بتقول العدد.",
              "الكائن (object) بيجمع بيانات في شكل اسم: قيمة، ومناسب لوصف حاجة زي مستخدم أو منتج.",
              "بنقدر نعدّل قيمة جوه كائن معرّف بـ const، لأن const بتمنع تغيير الاسم نفسه مش محتواه."
            ],
            code: {
              lang: "javascript",
              text: `const tasks = ["مذاكرة", "تمرين"];
tasks.push("مراجعة");
console.log(tasks.length);     // 3
console.log(tasks[0]);         // مذاكرة

const user = { name: "يوسف", age: 19 };
console.log(user.name);        // يوسف
user.age = 20;                 // تعديل قيمة داخل الكائن مسموح
console.log(user.age);         // 20`
            },
            exercise: "اعمل كائن product فيه name و price، وبعدين اطبع جملة فيها الاسم والسعر باستخدام + أو template string.",
            quiz: [
              {
                q: "tasks[0] بيرجّع أول عنصر ولا تاني عنصر؟",
                options: ["أول عنصر", "تاني عنصر", "آخر عنصر"],
                answer: 0,
                why: "الفهرسة في جافاسكريبت بتبدأ من صفر، فـ tasks[0] هو أول عنصر."
              },
              {
                q: "لو user معرّف بـ const، ينفع نعدّل user.age؟",
                options: ["لأ، const بتمنع أي تعديل", "أيوه، لأن const بتمنع تغيير الاسم مش تعديل المحتوى", "أيوه، بس لو الكائن فاضي"],
                answer: 1,
                why: "const بتربط الاسم بقيمة معينة؛ تعديل خاصية جوه الكائن مسموح، لكن user = {...} جديد ممنوع."
              }
            ]
          }
        ]
      },

      /* ---------------------- ٢) بايثون ---------------------- */
      {
        id: "py",
        icon: "🐍",
        title: "بايثون من الصفر",
        desc: "لغة سهلة وقوية، وهي اللغة الأساسية في الذكاء الاصطناعي وتحليل البيانات والأتمتة.",
        lessons: [
          {
            id: "py-1",
            title: "أول برنامج بايثون",
            mins: 6,
            body: [
              "بايثون بتتنفذ سطر بسطر. أول أمر هتكتبه هو print اللي بيطبع نص على الشاشة.",
              "input بيوقف البرنامج ويستنى منك تكتب حاجة في الترمنال، وبيرجّع اللي كتبته كنص.",
              "بتشغّل الملف من الترمنال بالأمر: python اسم_الملف.py (أو python3 على لينكس وماك)."
            ],
            code: {
              lang: "python",
              text: `print("أهلاً يا مستر يوسف")

name = input("اسمك إيه؟ ")
print("أهلاً " + name)`
            },
            exercise: "اكتب برنامج يطبع اسمك في سطر، وفي السطر اللي بعده يطبع عمرك.",
            quiz: [
              {
                q: "وظيفة print في بايثون إيه؟",
                options: ["بتقرأ من المستخدم", "بتطبع قيمة على الشاشة", "بتحفظ في ملف"],
                answer: 1,
                why: "print بتطبع؛ input هي اللي بتقرأ من المستخدم."
              },
              {
                q: "input بترجّع القيمة من أي نوع؟",
                options: ["نص string دايمًا", "رقم دايمًا", "حسب اللي المستخدم كتبه"],
                answer: 0,
                why: "input بترجّع نص دايمًا. لو محتاج رقم لازم تحوّله بـ int()."
              }
            ]
          },
          {
            id: "py-2",
            title: "المتغيرات والأنواع",
            mins: 6,
            body: [
              "في بايثون بتعرّف المتغير بمجرد الإسناد: name = \"يوسف\". مش لازم تكتب نوع المتغير، بايثون بتفهمه لوحدها.",
              "الأنواع الأساسية: str للنصوص، int للأعداد الصحيحة، float للأعداد العشرية، bool لـ True و False.",
              "f-string أسهل طريقة تدمج متغير جوه نص: اكتب f قبل النص وحط المتغير بين { }."
            ],
            code: {
              lang: "python",
              text: `name = "يوسف"        # نص str
age = 19              # عدد صحيح int
price = 12.5          # عدد عشري float
is_student = True     # منطقي bool

print(type(age))                  # <class 'int'>
print(f"{name} عنده {age} سنة")   # يوسف عنده 19 سنة
print(age + 1)                    # 20`
            },
            exercise: "عرّف متغيرين: سعر وكمية، واطبع الإجمالي بصيغة f-string فيها شرح بسيط.",
            quiz: [
              {
                q: "type(12.5) بيرجّع إيه؟",
                options: ["int", "float", "str"],
                answer: 1,
                why: "أي رقم فيه فاصلة عشرية نوعه float."
              },
              {
                q: "لو كتبت age = \"19\" (بين تنصيص)، ينفع age + 1؟",
                options: ["أيوه عادي", "لأ، لأن age بقى نص مش رقم", "أيوه بس النتيجة 20.0"],
                answer: 1,
                why: "الجمع بين نص ورقم بيطلع TypeError. لازم تحوّل بـ int(age) الأول."
              }
            ]
          },
          {
            id: "py-3",
            title: "الشروط في بايثون",
            mins: 7,
            body: [
              "الشروط في بايثون بتكتب if شرط: وبعدها elif و else، وبعد النقطتين لازم سطر جديد بمسافة بادئة (indentation) — المسافة جزء من اللغة.",
              "بايثون بتستخدم and و or و not بدل && و ||.",
              "المسافة البادئة الغلط من أشهر أسباب الخطأ IndentationError، فخليك دايمًا على 4 مسافات."
            ],
            code: {
              lang: "python",
              text: `score = 72

if score >= 90:
    print("ممتاز")
elif score >= 70:
    print("جيد")
else:
    print("محتاج تحسين")

# النتيجة: جيد

age = 19
if age >= 18 and score >= 50:
    print("مسموح")   # مسموح`
            },
            exercise: "اكتب برنامج ياخد رقم من المستخدم ويقول لو زوجي ولا فردي (استخدم % 2).",
            quiz: [
              {
                q: "إيه اللي لازم بعد سطر if شرط: في بايثون؟",
                options: ["أقواس { }", "سطر جديد بمسافة بادئة", "كلمة then"],
                answer: 1,
                why: "بايثون بتعتمد على المسافة البادئة بدل الأقواس."
              },
              {
                q: "بديل && في بايثون إيه؟",
                options: ["and", "&&", "plus"],
                answer: 0,
                why: "بايثون بتستخدم and و or و not."
              }
            ]
          },
          {
            id: "py-4",
            title: "الحلقات في بايثون",
            mins: 7,
            body: [
              "range(1, 4) بيولّد الأرقام 1 و2 و3 (النهاية مش داخلة). for i in range(1, 4) بيلف على كل رقم.",
              "لو بتلف على عناصر قايمة، اكتب for x in list مباشرة من غير range.",
              "range(5) من غير بداية بيبدأ من صفر ويقف قبل 5."
            ],
            code: {
              lang: "python",
              text: `for i in range(1, 4):
    print(i)          # 1 ثم 2 ثم 3

total = 0
for n in [10, 20, 30]:
    total += n
print(total)          # 60

# while بيلف طول ما الشرط متحقق
count = 0
while count < 3:
    count += 1
print(count)          # 3`
            },
            exercise: "اكتب حلقة تطبع جدول ضرب 7 من 1 لـ 5 (7 × 1 = 7 ... إلخ).",
            quiz: [
              {
                q: "range(1, 4) بيولّد إيه؟",
                options: ["1, 2, 3, 4", "1, 2, 3", "0, 1, 2, 3"],
                answer: 1,
                why: "النهاية في range مش داخلة، فبيولّد 1 و2 و3."
              },
              {
                q: "total += n معناها إيه؟",
                options: ["total = n", "total = total + n", "total = n - total"],
                answer: 1,
                why: "+= بتضيف على القيمة القديمة وتخزن الناتج في نفس المتغير."
              }
            ]
          },
          {
            id: "py-5",
            title: "الدوال والقوائم",
            mins: 8,
            body: [
              "الدالة بتتعرف بـ def، وبتاخد مدخلات بين قوسين، وبترجّع ناتج بـ return.",
              "القايمة (list) مرتبة وبتقبل التعديل. الفهرسة من صفر، و -1 معناها آخر عنصر.",
              "دوال جاهزة مفيدة: len للعدد، sum للجمع، sorted للترتيب، و append للإضافة."
            ],
            code: {
              lang: "python",
              text: `def average(numbers):
    return sum(numbers) / len(numbers)

scores = [80, 90, 70]
print(average(scores))     # 80.0
print(scores[0])           # 80
print(scores[-1])          # 70

scores.append(100)
print(len(scores))         # 4
print(max(scores))         # 100`
            },
            exercise: "اكتب دالة biggest بتاخد قايمة أرقام وترجّع أكبر رقم فيها من غير ما تستخدم max.",
            quiz: [
              {
                q: "average([80, 90, 70]) بتساوي إيه؟",
                options: ["80.0", "240", "70"],
                answer: 0,
                why: "المجموع 240 على عدد العناصر 3 = 80.0."
              },
              {
                q: "scores[-1] بيرجّع إيه؟",
                options: ["أول عنصر", "آخر عنصر", "خطأ"],
                answer: 1,
                why: "الفهرسة السالبة بتعد من الآخر، فـ -1 آخر عنصر."
              }
            ]
          }
        ]
      },

      /* ---------------------- ٣) بناء صفحات الويب ---------------------- */
      {
        id: "web",
        icon: "🌐",
        title: "بناء صفحات الويب",
        desc: "HTML وCSS وجافاسكريبت، وبعدها تنشر صفحتك على لينك حقيقي بـ GitHub Pages.",
        lessons: [
          {
            id: "web-1",
            title: "أول صفحة HTML",
            mins: 6,
            body: [
              "أي صفحة ويب مبنية من HTML: عناصر بتوصف المحتوى. h1 عنوان رئيسي، p فقرة، img صورة، a لينك.",
              "وسم html بـ dir=\"rtl\" بيخلي اتجاه الصفحة من اليمين للشمال، و lang=\"ar\" بيقول للمتصفح إن المحتوى عربي.",
              "احفظ الملف باسم index.html وافتحه في المتصفح — مفيش حاجة تانية مطلوبة."
            ],
            code: {
              lang: "html",
              text: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <title>صفحتي</title>
</head>
<body>
  <h1>أهلاً بيك</h1>
  <p>دي أول صفحة ليا.</p>
  <a href="https://example.com">لينك تجربة</a>
</body>
</html>`
            },
            exercise: "زوّد في الصفحة صورة بـ img وليها alt، وعنوان تاني h2.",
            quiz: [
              {
                q: "إيه وظيفة dir=\"rtl\"؟",
                options: ["بتخلي الصفحة من اليمين للشمال", "بتغيّر لون الصفحة", "بتسرّع التحميل"],
                answer: 0,
                why: "dir بتحدد اتجاه النص والعناصر؛ rtl مناسب للعربي."
              },
              {
                q: "العنوان الرئيسي بيتكتب بأنهي وسم؟",
                options: ["p", "h1", "div"],
                answer: 1,
                why: "h1 هو العنوان الرئيسي، وp للفقرات."
              }
            ]
          },
          {
            id: "web-2",
            title: "التنسيق بـ CSS",
            mins: 7,
            body: [
              "CSS بتتحكم في الشكل: الألوان، المسافات، الحدود، والخطوط. بتكتبها جوه style في الصفحة أو في ملف .css منفصل.",
              "المحدد (selector) بيقول الشكل بيتطبق على إيه: body لكل الصفحة، .card لأي عنصر فيه class=\"card\".",
              "من أهم الخصائص: padding للمسافة الداخلية، margin للخارجية، border-radius لتدوير الأطراف."
            ],
            code: {
              lang: "html",
              text: `<style>
  body {
    font-family: Tahoma, sans-serif;
    background: #f6f5f2;
    color: #1c1c1e;
  }
  .card {
    background: #ffffff;
    border: 1px solid #e6e3dd;
    border-radius: 14px;
    padding: 16px;
    margin: 12px 0;
  }
</style>

<div class="card">كارت متنسّق بـ CSS</div>`
            },
            exercise: "اعمل class اسمه title فيه حجم خط أكبر ولون أخضر، وطبّقه على عنوان في صفحتك.",
            quiz: [
              {
                q: ".card في CSS معناها إيه؟",
                options: ["عنصر اسمه card", "أي عنصر عليه class=\"card\"", "أي عنصر id=\"card\""],
                answer: 1,
                why: "النقطة قبل الاسم بتستهدف الـ class. الـ id بيتكتب بـ #."
              },
              {
                q: "إيه الفرق بين padding و margin؟",
                options: ["padding مسافة جوه العنصر، وmargin مسافة برّه", "العكس", "مفيش فرق"],
                answer: 0,
                why: "padding بين المحتوى والحد، وmargin بين العنصر واللي حواليه."
              }
            ]
          },
          {
            id: "web-3",
            title: "النماذج (Forms)",
            mins: 7,
            body: [
              "الفورم بيجمع بيانات من المستخدم. كل حقل ليه label مربوط بـ for = id الحقل، وده مهم للموبايل وللوصولية.",
              "input للأسطر القصيرة، textarea للنصوص الطويلة، button type=\"submit\" للإرسال.",
              "خاصية required بتمنع الإرسال لو الحقل فاضي، و type=\"tel\" بيفتح لوحة أرقام على الموبايل."
            ],
            code: {
              lang: "html",
              text: `<form>
  <label for="name">الاسم</label>
  <input id="name" name="name" type="text" required>

  <label for="phone">الموبايل</label>
  <input id="phone" name="phone" type="tel">

  <label for="msg">رسالتك</label>
  <textarea id="msg" name="msg" rows="3"></textarea>

  <button type="submit">ابعت</button>
</form>`
            },
            exercise: "اعمل فورم فيه اسم وإيميل وزر إرسال، وخلي الإيميل من نوع email و required.",
            quiz: [
              {
                q: "إيه وظيفة required؟",
                options: ["بتخلي الحقل إجباري قبل الإرسال", "بتخلي الحقل مخفي", "بتلوّن الحقل"],
                answer: 0,
                why: "المتصفح بيرفض إرسال الفورم لو الحقل المطلوب فاضي."
              },
              {
                q: "لربط label بحقل إيه الصح؟",
                options: ["for = id الحقل", "name = name الحقل", "href = id الحقل"],
                answer: 0,
                why: "label for لازم يطابق id الحقل عشان الضغط على النص يفعّل الحقل."
              }
            ]
          },
          {
            id: "web-4",
            title: "جافاسكريبت في الصفحة",
            mins: 8,
            body: [
              "جافاسكريبت بتخلي الصفحة تتفاعل. getElementById بترجّع العنصر اللي ليه نفس id.",
              "addEventListener بتخليك تنفّذ كود لما يحصل حدث معين زي click.",
              "استخدم textContent لتغيير النص — أأمن وأسرع من innerHTML لما يكون المحتوى نص عادي."
            ],
            code: {
              lang: "html",
              text: `<button id="btn">اضغط هنا</button>
<p id="out"></p>

<script>
  const btn = document.getElementById("btn");
  const out = document.getElementById("out");

  btn.addEventListener("click", () => {
    out.textContent = "أهلاً! الزر اشتغل.";
  });
</script>`
            },
            exercise: "زوّد عدّاد: كل ضغطة على الزر تزوّد رقم وتطبعه في out.",
            quiz: [
              {
                q: "إيه وظيفة addEventListener؟",
                options: ["بتنفّذ كود لما يحصل حدث", "بتضيف ستايل", "بتعمل ملف جديد"],
                answer: 0,
                why: "بتربط دالة بحدث زي click أو input."
              },
              {
                q: "لو العنصر مش موجود في الصفحة، getElementById بترجّع إيه؟",
                options: ["null", "undefined", "خطأ"],
                answer: 0,
                why: "بترجّع null، وأي محاولة تقرا خاصية منها بعدها بتطلع TypeError."
              }
            ]
          },
          {
            id: "web-5",
            title: "النشر على GitHub Pages",
            mins: 8,
            body: [
              "GitHub Pages بيستضيف صفحتك مجانًا على لينك جاهز. الخطوات: اعمل ريبو، ارفع الملفات، فعّل Pages.",
              "الأوامر دي بتترفع من جهازك بالترمنال. استبدل USERNAME و REPO باسمك واسم الريبو.",
              "بعد التفعيل استنى دقيقة تقريبًا، واللينك بيبقى بالشكل: https://USERNAME.github.io/REPO/"
            ],
            code: {
              lang: "bash",
              text: `# ١) اعمل ريبو جديد فاضي على GitHub
# ٢) من جوّه فولدر المشروع:

git init
git add .
git commit -m "أول صفحة"
git branch -M main
git remote add origin https://github.com/USERNAME/REPO.git
git push -u origin main

# ٣) من الريبو: Settings → Pages
#    اختار Branch: main و Folder: / (root) ثم Save
# ٤) اللينك: https://USERNAME.github.io/REPO/`
            },
            exercise: "انشر صفحتك على GitHub Pages وافتح اللينك من الموبايل، وتأكد إن العربي ظاهر صح.",
            quiz: [
              {
                q: "ملف الصفحة الرئيسية لازم اسمه إيه؟",
                options: ["home.html", "index.html", "main.html"],
                answer: 1,
                why: "السيرفر بيدوّر على index.html أول حاجة ويعرضها كصفحة رئيسية."
              },
              {
                q: "فين بتفعّل GitHub Pages؟",
                options: ["من Settings → Pages", "من Issues", "من Actions"],
                answer: 0,
                why: "الإعدادات → Pages، وتختار الفرع main والمجلد الجذر."
              }
            ]
          }
        ]
      },

      /* ---------------------- ٤) أساسيات الذكاء الاصطناعي ---------------------- */
      {
        id: "ai",
        icon: "🤖",
        title: "أساسيات الذكاء الاصطناعي",
        desc: "من فكرة «إيه هو الذكاء الاصطناعي» لحد أول نموذج تعلّم آلي وشبكة عصبية وفهم النماذج اللغوية.",
        lessons: [
          {
            id: "ai-1",
            title: "الذكاء الاصطناعي إيه هو؟",
            mins: 6,
            body: [
              "الذكاء الاصطناعي برامج بتعمل مهام كانت محتاجة ذكاء بشري: تصنيف، توقع، ترجمة، توليد نص وصورة.",
              "أي نظام تعلّم آلي فيه تلاتة: بيانات (أمثلة)، نموذج (معادلة فيها أرقام قابلة للتعديل)، وتدريب (تعديل الأرقام لحد ما التوقع يبقى قريب من الصح).",
              "أشهر نوعين: تعلّم مُوجّه (بيانات فيها الإجابة الصح) وتعلّم غير مُوجّه (بيانات من غير إجابات، الهدف اكتشاف أنماط)."
            ],
            code: {
              lang: "python",
              text: `# قاعدة قرار بسيطة — أبسط صورة من «نموذج»
def decide(score):
    return "ناجح" if score >= 50 else "راسب"

print(decide(72))   # ناجح
print(decide(40))   # راسب`
            },
            exercise: "غيّر الحد الفاصل من 50 لـ 60 وشوف قرايبك: مين بيتغير حكمه؟ ده معنى «إعداد النموذج».",
            quiz: [
              {
                q: "التدريب في التعلّم الآلي معناه إيه؟",
                options: ["كتابة الكود يدوي لكل حالة", "تعديل أرقام النموذج عشان توقعه يقرب من الصح", "جمع البيانات بس"],
                answer: 1,
                why: "التدريب هو عملية ضبط أرقام النموذج على البيانات عشان يقل الخطأ."
              },
              {
                q: "التعلّم المُوجّه بيحتاج إيه؟",
                options: ["بيانات فيها الإجابة الصح", "بيانات من غير إجابات", "مفيش بيانات"],
                answer: 0,
                why: "المُوجّه = عندنا أمثلة ومعاها الإجابة الصح، والنموذج بيتعلم منها."
              }
            ]
          },
          {
            id: "ai-2",
            title: "البيانات والميزات",
            mins: 7,
            body: [
              "البيانات الخام مش كفاية؛ لازم نطلع منها ميزات (features) يعتمد عليها النموذج، زي السن أو السعر أو عدد مرات الشراء.",
              "أول حاجة بتعملها مع أي بيانات: تشوف توزيعها. المتوسط والمدى والقيم الشاذة بيقولوا لك كتير عن جودة البيانات.",
              "بايثون فيها كل ده جاهز: sum و len و max و min و sorted."
            ],
            code: {
              lang: "python",
              text: `ages = [19, 22, 25, 30]

print(sum(ages) / len(ages))    # 24.0  المتوسط
print(max(ages) - min(ages))    # 11    المدى
print(sorted(ages))             # [19, 22, 25, 30]`
            },
            exercise: "اعمل قايمة أسعار ٥ منتجات، واطبع أرخص سعر وأغلى سعر والفرق بينهم.",
            quiz: [
              {
                q: "الميزة (feature) إيه؟",
                options: ["عمود بيانات بيدخل في حساب التوقع", "اسم النموذج", "النتيجة النهائية"],
                answer: 0,
                why: "الميزات هي المدخلات اللي النموذج بيبني عليها توقعه."
              },
              {
                q: "المدى (range) بيتحسب إزاي؟",
                options: ["أكبر قيمة − أصغر قيمة", "المجموع ÷ العدد", "أكبر قيمة + أصغر قيمة"],
                answer: 0,
                why: "المدى بيقيس التشتت: الفرق بين أكبر وأصغر قيمة."
              }
            ]
          },
          {
            id: "ai-3",
            title: "أول نموذج تعلّم آلي",
            mins: 9,
            body: [
              "أبسط نموذج تعلّم آلي هو الانحدار الخطي: بندوّر على خط مستقيم y = a×x + b بيمشي أقرب ما يمكن على النقط.",
              "طريقة أقل مجموع مربعات بتحسب a و b مباشرة من البيانات — من غير أي مكتبة خارجية.",
              "بعد ما تلاقي a و b، تقدر تتوقع قيمة جديدة: تحط x في المعادلة وتطلع y."
            ],
            code: {
              lang: "python",
              text: `xs = [1, 2, 3, 4]
ys = [2, 4, 6, 8]

n = len(xs)
mean_x = sum(xs) / n
mean_y = sum(ys) / n

num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
den = sum((x - mean_x) ** 2 for x in xs)

a = num / den
b = mean_y - a * mean_x

print(a, b)          # 2.0 0.0
print(a * 5 + b)     # 10.0  توقع لقيمة 5`
            },
            exercise: "غيّر ys لـ [3, 5, 7, 9] وشغّل الكود. هتلاقي b اتغير — ليه؟ (تلميح: الخط اتزحزح لفوق).",
            quiz: [
              {
                q: "الانحدار الخطي بيدوّر على إيه؟",
                options: ["خط مستقيم أقرب ما يمكن للنقط", "دايرة حوالين النقط", "شجرة قرارات"],
                answer: 0,
                why: "الانحدار الخطي بيقدّر معادلة خط y = a×x + b بأقل خطأ."
              },
              {
                q: "لو a = 2 و b = 1، توقع x = 3 يساوي إيه؟",
                options: ["5", "6", "7"],
                answer: 2,
                why: "y = 2×3 + 1 = 7."
              }
            ]
          },
          {
            id: "ai-4",
            title: "الشبكات العصبية",
            mins: 9,
            body: [
              "الخلية العصبية الصناعية بتعمل حاجتين: بتجمع (كل مدخل × وزن) وتضيف انحياز bias، وبعدها بتطبّق دالة تنشيط.",
              "دالة التنشيط زي ReLU بتحوّل أي قيمة سالبة لصفر وبتسيب الموجب زي ما هو — وده اللي بيخلي الشبكة تتعلم علاقات غير خطية.",
              "الشبكة العصبية = طبقات من الخلايا دي، والتدريب بيعدّل الأوزان والانحيازات عشان الخطأ يقل."
            ],
            code: {
              lang: "python",
              text: `def relu(x):
    return max(0, x)

def neuron(inputs, weights, bias):
    total = sum(i * w for i, w in zip(inputs, weights)) + bias
    return relu(total)

print(neuron([2, 1], [1, 1], -1))       # 2
print(neuron([1, 2], [0.5, -1], 0.5))   # 0`
            },
            exercise: "جرّب أوزان [2, 2] وانحياز -3 مع مدخلات [1, 1]، واحسب الناتج بإيدك قبل ما تشغّل.",
            quiz: [
              {
                q: "ReLU بتعمل إيه؟",
                options: ["بتحوّل السالب لصفر", "بترجّع دايمًا صفر", "بتضرب في 2"],
                answer: 0,
                why: "ReLU(x) = max(0, x)، يعني السالب يبقى صفر والموجب يفضل زي ما هو."
              },
              {
                q: "الأوزان (weights) بتتغير إمتى؟",
                options: ["أثناء التدريب", "مبتتغيرش أبدًا", "لما المستخدم يفتح الصفحة"],
                answer: 0,
                why: "التدريب هو ضبط الأوزان والانحيازات لتقليل الخطأ."
              }
            ]
          },
          {
            id: "ai-5",
            title: "النماذج اللغوية والـ prompt",
            mins: 8,
            body: [
              "النموذج اللغوي (زي ChatGPT) بيتدرّب على نصوص ضخمة ويتعلم يتوقع الكلمة اللي بعدها، ومن ده بيقدر يجاوب ويكتب.",
              "الـ prompt هو تعليماتك للنموذج. أوضح وأدق = نتيجة أحسن. حدد الدور، المطلوب، والشكل اللي عايزه.",
              "النموذج ممكن يخترع معلومة بثقة (hallucination)، فالمخرجات المهمة لازم تتحقق منها، ولو محتاج بيانات منظمة اطلب JSON واتعامل معاها بكود."
            ],
            code: {
              lang: "python",
              text: `import json

prompt = """أنت مساعد بيشرح ببساطة.
اشرح الفرق بين المتغير والثابت في سطرين."""

# ده مثال لرد منظم راجع من النموذج
reply = '{"title": "المتغير والثابت", "lines": 2}'
data = json.loads(reply)

print(data["title"])   # المتغير والثابت
print(data["lines"])   # 2`
            },
            exercise: "اكتب prompt بيطلب من النموذج يرجّع JSON فيه title و steps (٣ خطوات) لموضوع تختاره، وجرّبه في أي شات AI.",
            quiz: [
              {
                q: "إيه أهم حاجة في الـ prompt؟",
                options: ["الوضوح وتحديد المطلوب والشكل", "الطول بس", "إنه يكون بالإنجليزي"],
                answer: 0,
                why: "كل ما التعليمات تبقى واضحة ومحددة، النتيجة تبقى أقرب للمطلوب."
              },
              {
                q: "ليه بنتحقق من إجابات النموذج؟",
                options: ["لأنه ممكن يخترع معلومة بثقة", "لأنه بيبطأ", "لأنه مش بيعرف عربي"],
                answer: 0,
                why: "النماذج اللغوية ممكن تنتج معلومة غلط بصيغة واثقة، فالتحقق ضروري في أي حاجة مهمة."
              }
            ]
          }
        ]
      }
    ]
  };

  /* ======================== التقدّم ======================== */
  function emptyState() { return { v: 1, lessons: {}, quiz: {} }; }

  var state = load();

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return emptyState();
      var p = JSON.parse(raw);
      if (!p || typeof p !== "object") return emptyState();
      p.v = 1;
      p.lessons = p.lessons && typeof p.lessons === "object" ? p.lessons : {};
      p.quiz = p.quiz && typeof p.quiz === "object" ? p.quiz : {};
      return p;
    } catch (e) {
      return emptyState();
    }
  }

  function save() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function isDone(id) {
    return !!(state.lessons[id] && state.lessons[id].done);
  }

  function setDone(id, done) {
    if (done) {
      state.lessons[id] = { done: true, at: new Date().toISOString() };
    } else {
      delete state.lessons[id];
    }
    save();
  }

  /* ======================== أدوات ======================== */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pct(done, total) {
    return total ? Math.round((done / total) * 100) : 0;
  }

  function flat() {
    var out = [];
    DATA.paths.forEach(function (p) {
      p.lessons.forEach(function (l) { out.push({ path: p, lesson: l }); });
    });
    return out;
  }

  function findPath(id) {
    for (var i = 0; i < DATA.paths.length; i++) if (DATA.paths[i].id === id) return DATA.paths[i];
    return null;
  }

  function findLesson(id) {
    var all = flat();
    for (var i = 0; i < all.length; i++) if (all[i].lesson.id === id) return all[i];
    return null;
  }

  function stats(p) {
    var done = 0;
    p.lessons.forEach(function (l) { if (isDone(l.id)) done++; });
    return { done: done, total: p.lessons.length };
  }

  function overall() {
    var done = 0, total = 0;
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      done += s.done;
      total += s.total;
    });
    return { done: done, total: total };
  }

  function nextLesson() {
    var all = flat();
    for (var i = 0; i < all.length; i++) if (!isDone(all[i].lesson.id)) return all[i];
    return null;
  }

  var app = document.getElementById("app");

  /* ======================== الشاشة الرئيسية ======================== */
  function viewHome() {
    var o = overall();
    var nx = nextLesson();
    var html = "";

    html += '<section class="hero">';
    html += "<h1>أكاديمية مستر يوسف</h1>";
    html += '<p>مسارات بالعربي في البرمجة والذكاء الاصطناعي: شرح مختصر، مثال كود، تمرين، واختبار قصير في كل درس. تقدّمك بيتحفظ تلقائيًا.</p>';
    html += '<div class="overall">';
    html += '<div class="overall-top"><span>تقدّمك الكلي</span><strong>' + o.done + " من " + o.total + " درس</strong></div>";
    html += '<div class="bar"><i style="width:' + pct(o.done, o.total) + '%"></i></div>';
    if (nx) {
      html += '<a class="btn wide" href="#/l/' + esc(nx.lesson.id) + '">' + (o.done ? "كمّل من: " : "ابدأ من: ") + esc(nx.lesson.title) + "</a>";
    } else if (o.total) {
      html += '<p class="done-note">خلصت كل الدروس 👏 اختبر نفسك في أي درس تاني وقت ما تحب.</p>';
    }
    html += "</div></section>";

    html += '<div class="cards">';
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      html += '<a class="card" href="#/p/' + esc(p.id) + '">';
      html += '<div class="card-top"><span class="card-icon">' + p.icon + '</span><h2 class="card-title">' + esc(p.title) + "</h2></div>";
      html += '<p class="card-desc">' + esc(p.desc) + "</p>";
      html += '<div class="bar"><i style="width:' + pct(s.done, s.total) + '%"></i></div>';
      html += '<div class="card-meta"><span>' + s.total + " دروس</span><span>" + s.done + " مخلص</span></div>";
      html += "</a>";
    });
    html += "</div>";

    app.innerHTML = html;
  }

  /* ======================== شاشة المسار ======================== */
  function viewPath(p) {
    var s = stats(p);
    var html = "";

    html += '<section class="page-head">';
    html += '<a class="crumb" href="#/">← كل المسارات</a>';
    html += "<h1>" + p.icon + " " + esc(p.title) + "</h1>";
    html += "<p>" + esc(p.desc) + "</p>";
    html += '<div class="bar"><i style="width:' + pct(s.done, s.total) + '%"></i></div>';
    html += '<p class="done-note">' + s.done + " من " + s.total + " درس مخلص</p>";
    html += "</section>";

    html += '<ul class="lessons">';
    p.lessons.forEach(function (l, i) {
      var done = isDone(l.id);
      html += '<li><a class="lesson-row" href="#/l/' + esc(l.id) + '">';
      html += '<span class="num' + (done ? " done" : "") + '">' + (done ? "✓" : (i + 1)) + "</span>";
      html += '<span class="lesson-name">' + esc(l.title) + '<span class="lesson-sub">' + l.mins + " دقايق · " + l.quiz.length + " أسئلة</span></span>";
      html += done ? '<span class="tick">تم</span>' : '<span class="tick" style="color:#b9b3a8">›</span>';
      html += "</a></li>";
    });
    html += "</ul>";

    app.innerHTML = html;
  }

  /* ======================== شاشة الدرس ======================== */
  function viewLesson(p, l) {
    var all = flat();
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].lesson.id === l.id) idx = i;
    var prev = idx > 0 ? all[idx - 1].lesson : null;
    var next = idx < all.length - 1 ? all[idx + 1].lesson : null;
    var done = isDone(l.id);

    var html = '<article class="lesson">';
    html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
    html += "<h1>" + esc(l.title) + "</h1>";

    html += '<div class="block"><h2>📘 الشرح</h2>';
    l.body.forEach(function (t) { html += "<p>" + esc(t) + "</p>"; });
    html += "</div>";

    html += '<div class="block"><div class="code-head"><h2>💻 مثال كود</h2>';
    html += '<button class="copy" type="button" data-copy="' + esc(l.id) + '">نسخ</button></div>';
    html += '<div class="code-lang" style="margin-bottom:6px;display:inline-block">' + esc(l.code.lang) + "</div>";
    html += '<pre dir="ltr"><code id="code-' + esc(l.id) + '"></code></pre></div>';

    html += '<div class="block exercise"><h2>✍️ تمرين</h2><p>' + esc(l.exercise) + "</p></div>";

    html += '<section class="quiz"><h2>🧠 اختبار قصير</h2>';
    l.quiz.forEach(function (q, qi) {
      html += '<div class="q" data-q="' + qi + '">';
      html += '<p class="q-text">' + (qi + 1) + ". " + esc(q.q) + "</p>";
      html += '<div class="opts">';
      q.options.forEach(function (op, oi) {
        html += '<label class="opt"><input type="radio" name="q' + qi + '" value="' + oi + '"><span>' + esc(op) + "</span></label>";
      });
      html += "</div>";
      html += '<p class="why">' + esc(q.why) + "</p>";
      html += "</div>";
    });
    html += '<div class="quiz-actions"><button class="btn" id="check-btn" type="button">تحقق من الإجابة</button>';
    html += '<span class="score" id="score"></span></div>';
    html += "</section>";

    html += '<div class="lesson-nav">';
    html += prev ? '<a class="btn ghost" href="#/l/' + esc(prev.id) + '">السابق</a>' : "";
    html += '<button class="btn" id="done-btn" type="button">' + (done ? "✓ الدرس مخلص — إلغاء" : "خلصت الدرس") + "</button>";
    html += next ? '<a class="btn ghost" href="#/l/' + esc(next.id) + '">التالي</a>' : "";
    html += "</div>";
    html += '<p class="done-note" id="saved-note"></p>';
    html += "</article>";

    app.innerHTML = html;

    // الكود بيتحط كـ textContent عشان مفيش HTML يتنفذ
    var codeEl = document.getElementById("code-" + l.id);
    if (codeEl) codeEl.textContent = l.code.text;

    // نسخ الكود
    var copyBtn = app.querySelector("[data-copy]");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var txt = l.code.text;
        function ok() { copyBtn.textContent = "تم النسخ ✓"; setTimeout(function () { copyBtn.textContent = "نسخ"; }, 1600); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(ok, function () { fallbackCopy(txt); ok(); });
        } else { fallbackCopy(txt); ok(); }
      });
    }

    // التحقق من الاختبار
    var checkBtn = document.getElementById("check-btn");
    var scoreEl = document.getElementById("score");
    if (checkBtn) {
      checkBtn.addEventListener("click", function () {
        var score = 0;
        var answered = 0;
        l.quiz.forEach(function (q, qi) {
          var box = app.querySelector('.q[data-q="' + qi + '"]');
          var opts = box.querySelectorAll(".opt");
          var picked = box.querySelector('input[name="q' + qi + '"]:checked');
          for (var k = 0; k < opts.length; k++) opts[k].classList.remove("correct", "wrong");
          box.querySelector(".why").classList.add("show");
          if (picked) {
            answered++;
            var val = Number(picked.value);
            if (val === q.answer) { score++; opts[val].classList.add("correct"); }
            else { opts[val].classList.add("wrong"); opts[q.answer].classList.add("correct"); }
          } else {
            opts[q.answer].classList.add("correct");
          }
        });
        var total = l.quiz.length;
        state.quiz[l.id] = { score: score, total: total, at: new Date().toISOString() };
        save();
        scoreEl.textContent = score + " من " + total + (score === total ? " — تمام! ✓" : (answered < total ? " — فيه سؤال لسه من غير إجابة" : " — راجع الإجابة الصح بالأخضر"));
        scoreEl.className = "score " + (score === total ? "ok" : "bad");
      });
    }

    // خلصت الدرس
    var doneBtn = document.getElementById("done-btn");
    var note = document.getElementById("saved-note");
    if (doneBtn) {
      doneBtn.addEventListener("click", function () {
        var now = isDone(l.id);
        setDone(l.id, !now);
        doneBtn.textContent = !now ? "✓ الدرس مخلص — إلغاء" : "خلصت الدرس";
        note.textContent = !now ? "تم حفظ التقدّم على الجهاز ده." : "اتشال من المخلص.";
      });
    }
  }

  function fallbackCopy(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ======================== الراوتر ======================== */
  function render() {
    var hash = (location.hash || "").replace(/^#\/?/, "");
    var parts = hash.split("/").filter(Boolean);

    if (parts[0] === "p" && parts[1]) {
      var p = findPath(parts[1]);
      if (p) { viewPath(p); return; }
    }
    if (parts[0] === "l" && parts[1]) {
      var hit = findLesson(parts[1]);
      if (hit) { viewLesson(hit.path, hit.lesson); return; }
    }
    viewHome();
  }

  window.addEventListener("hashchange", function () {
    render();
    window.scrollTo(0, 0);
  });

  var resetBtn = document.getElementById("reset-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (!window.confirm("هتمسح كل التقدّم المحفوظ على الجهاز ده. متأكد؟")) return;
      state = emptyState();
      save();
      render();
    });
  }

  var badge = document.getElementById("ver-badge");
  if (badge) badge.textContent = "الأكاديمية · v" + VERSION;

  render();
})();
