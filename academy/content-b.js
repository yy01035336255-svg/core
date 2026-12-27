/* محتوى الأكاديمية — الجزء ٢ من ٥: بناء صفحات الويب + أساسيات الذكاء الاصطناعي */
/* مسار ٣ — بناء صفحات الويب */
window.ACADEMY_PATHS.push({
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
      solution: "الوسم img بياخد src للمسار و alt للنص البديل اللي بيتقرأ لو الصورة مش ظهرت، وh2 عنوان فرعي تحت h1.",
      solCode: `<h2>مشاريعي</h2>
<img src="assets/cover.jpg" alt="غلاف أكاديمية مستر يوسف" width="320">`,
      quiz: [
        { q: "إيه وظيفة dir=\"rtl\"؟", options: ["بتخلي الصفحة من اليمين للشمال", "بتغيّر لون الصفحة", "بتسرّع التحميل"], answer: 0, why: "dir بتحدد اتجاه النص والعناصر؛ rtl مناسب للعربي." },
        { q: "العنوان الرئيسي بيتكتب بأنهي وسم؟", options: ["p", "h1", "div"], answer: 1, why: "h1 هو العنوان الرئيسي، وp للفقرات." }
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
      solution: "بنكتب كلاس بـ. قبل الاسم، وبنربطه بالعنصر بـclass في الـHTML.",
      solCode: `<style>
  .title { font-size: 2rem; color: #1E7A3C; }
</style>
<h1 class="title">أكاديمية مستر يوسف</h1>`,
      quiz: [
        { q: ".card في CSS معناها إيه؟", options: ["عنصر اسمه card", "أي عنصر عليه class=\"card\"", "أي عنصر id=\"card\""], answer: 1, why: "النقطة قبل الاسم بتستهدف الـ class. الـ id بيتكتب بـ #." },
        { q: "إيه الفرق بين padding و margin؟", options: ["padding مسافة جوه العنصر، وmargin مسافة برّه", "العكس", "مفيش فرق"], answer: 0, why: "padding بين المحتوى والحد، وmargin بين العنصر واللي حواليه." }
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
      solution: "كل حقل ليه label مربوط بـfor/id، و type=email بيخلي المتصفح يتحقق من الشكل، و required بيمنع الإرسال لو فاضي.",
      solCode: `<form>
  <label for="name">الاسم</label>
  <input id="name" name="name" type="text" required>

  <label for="email">الإيميل</label>
  <input id="email" name="email" type="email" required>

  <button type="submit">إرسال</button>
</form>`,
      quiz: [
        { q: "إيه وظيفة required؟", options: ["بتخلي الحقل إجباري قبل الإرسال", "بتخلي الحقل مخفي", "بتلوّن الحقل"], answer: 0, why: "المتصفح بيرفض إرسال الفورم لو الحقل المطلوب فاضي." },
        { q: "لربط label بحقل إيه الصح؟", options: ["for = id الحقل", "name = name الحقل", "href = id الحقل"], answer: 0, why: "label for لازم يطابق id الحقل." }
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
      solution: "بنحتفظ بالرقم في متغير بره الدالة، وكل ضغطة بتزوّده واحد وتكتبه في العنصر out.",
      solCode: `<button id="btn">اضغط</button>
<p id="out">0</p>

<script>
  let count = 0;
  const out = document.getElementById("out");
  document.getElementById("btn").addEventListener("click", () => {
    count++;
    out.textContent = count;
  });
</script>`,
      quiz: [
        { q: "إيه وظيفة addEventListener؟", options: ["بتنفّذ كود لما يحصل حدث", "بتضيف ستايل", "بتعمل ملف جديد"], answer: 0, why: "بتربط دالة بحدث زي click أو input." },
        { q: "لو العنصر مش موجود، getElementById بترجّع إيه؟", options: ["null", "undefined", "خطأ"], answer: 0, why: "بترجّع null، وأي قراءة خاصية بعدها بتطلع TypeError." }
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
      solution: "بنعمل ريبو، نرفع الملفات، ونشغّل Pages من Settings ← Pages على فرع main، وبعد دقيقة بنفتح اللينك من الموبايل.",
      solCode: `git init
git add .
git commit -m "أول صفحة"
git branch -M main
git remote add origin https://github.com/USER/REPO.git
git push -u origin main
# بعدين: Settings ← Pages ← Deploy from a branch ← main / root
# اللينك: https://USER.github.io/REPO/`,
      quiz: [
        { q: "ملف الصفحة الرئيسية لازم اسمه إيه؟", options: ["home.html", "index.html", "main.html"], answer: 1, why: "السيرفر بيدوّر على index.html ويعرضها كصفحة رئيسية." },
        { q: "فين بتفعّل GitHub Pages؟", options: ["من Settings → Pages", "من Issues", "من Actions"], answer: 0, why: "الإعدادات → Pages، وتختار الفرع والمجلد." }
      ]
    },
    {
      id: "web-6",
      title: "التصميم المتجاوب (Responsive)",
      mins: 9,
      body: [
        "الصفحة لازم تبقى مقروءة على الموبايل زي الكمبيوتر. الأساس: وسم viewport في الهيد.",
        "Flexbox بيرتّب العناصر في صف أو عمود بمرونة، و grid بيقسّم الصفحة أعمدة — وده الأسهل للكروت.",
        "media query بتغيّر التنسيق حسب عرض الشاشة، و repeat(auto-fit, minmax(240px, 1fr)) بتخلي الكروت تتظبط لوحدها."
      ],
      code: {
        lang: "html",
        text: `<meta name="viewport" content="width=device-width, initial-scale=1">

<style>
  .cards {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  }
  .card {
    background: #fff;
    border: 1px solid #e6e3dd;
    border-radius: 14px;
    padding: 16px;
  }
  @media (max-width: 430px) {
    .card { padding: 12px; font-size: 14px; }
  }
</style>

<div class="cards">
  <div class="card">كارت ١</div>
  <div class="card">كارت ٢</div>
  <div class="card">كارت ٣</div>
</div>`
      },
      exercise: "اعمل شبكة 3 كروت، وصغّر الشاشة في المتصفح وشوف الكروت بتنزل تحت بعض لوحدها.",
      solution: "grid مع repeat(auto-fit, minmax(220px, 1fr)) بيخلي الكروت تنزل تحت بعض لوحدها لما الشاشة تضيق.",
      solCode: `<div class="cards">
  <div class="card">١</div>
  <div class="card">٢</div>
  <div class="card">٣</div>
</div>

<style>
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
  .card { border: 1px solid #ddd; border-radius: 12px; padding: 16px; }
</style>`,
      quiz: [
        { q: "وسم viewport بيفيد في إيه؟", options: ["بيخلي الصفحة تتناسب مع عرض شاشة الموبايل", "بيغيّر لون الصفحة", "بيحمّل الصور أسرع"], answer: 0, why: "من غيره الموبايل بيصغّر الصفحة كأنها صفحة كمبيوتر." },
        { q: "auto-fit في grid بتعمل إيه؟", options: ["بتظبط عدد الأعمدة حسب المساحة المتاحة", "بتخفي العناصر الزيادة", "بتحوّل الشبكة لجدول"], answer: 0, why: "بتكرر الأعمدة بعدد ما يدخل في العرض المتاح." }
      ]
    },
    {
      id: "web-7",
      title: "الوصولية (Accessibility)",
      mins: 7,
      body: [
        "الوصولية معناها إن أي حد يقدر يستخدم صفحتك: قارئ الشاشة، الكيبورد، وشاشة صغيرة، وشخص عنده ضعف نظر.",
        "alt للصور بيوصفها لو مش ظاهرة، والعناوين h1 ثم h2 بترتيب بتخلي التنقل مفهوم.",
        "التباين اللوني مهم: نص رمادي فاتح على أبيض صعب يتقرا. وكل زرار لازم يبان إنه زرار."
      ],
      code: {
        lang: "html",
        text: `<img src="logo.png" alt="شعار مستر يوسف" width="64" height="64">

<nav aria-label="الأقسام">
  <a href="#lessons">الدروس</a>
  <a href="#contact">تواصل</a>
</nav>

<button type="button" aria-label="إغلاق القائمة">✕</button>

<label for="search">دوّر على درس</label>
<input id="search" type="search" placeholder="اكتب كلمة">`
      },
      exercise: "خد صفحتك وزوّد alt لكل صورة، وتأكد إنك تقدر توصل لكل اللينكات بالـ Tab.",
      solution: "كل صورة ليها alt بيوصفها، واللينكات عناصر <a> حقيقية فبتتاخد بالـTab بالترتيب.",
      solCode: `<img src="logo.png" alt="شعار الأكاديمية">
<a href="#/p/js">أساسيات البرمجة</a>
<a href="#/p/py">بايثون</a>
<!-- جرّب: دوس Tab ورا بعض وشوف الفوكس بيمشي على اللينكات -->`,
      quiz: [
        { q: "إيه فايدة alt في الصور؟", options: ["بيوصف الصورة لقارئ الشاشة ولو الصورة مش ظاهرة", "بيحمّل الصورة أسرع", "بيكبّر الصورة"], answer: 0, why: "alt نص بديل بيوصف محتوى الصورة." },
        { q: "ليه الترتيب h1 ثم h2 مهم؟", options: ["بيسهّل التنقل بقارئ الشاشة وبيوضح هيكل الصفحة", "بيكبّر الخط تلقائيًا", "مهم لمحركات البحث بس"], answer: 0, why: "الهيكل المنطقي للعناوين بيساعد قارئات الشاشة والزوار." }
      ]
    },
    {
      id: "web-8",
      title: "التخزين في المتصفح (localStorage)",
      mins: 8,
      body: [
        "localStorage بيحفظ بيانات نصية على جهاز الزائر وبتفضل بعد ما يقفل الصفحة — مناسب للإعدادات والتقدّم.",
        "القيمة لازم تكون نص، فبنستخدم JSON.stringify للحفظ و JSON.parse للقراءة.",
        "مينفعش تحفظ فيه أسرار أو كلمات سر، لأنه مقروء من أي كود على نفس الموقع."
      ],
      code: {
        lang: "javascript",
        text: `const KEY = "demo.settings.v1";

function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || { theme: "light", count: 0 };
  } catch (e) {
    return { theme: "light", count: 0 };
  }
}

const state = load();
state.count += 1;
save(state);

console.log(localStorage.getItem(KEY));   // {"theme":"light","count":1}
localStorage.removeItem(KEY);             // مسح`
      },
      exercise: "اعمل عدّاد زيارات بيحفظ رقمه في localStorage ويطبع «زرت الصفحة X مرة».",
      solution: "بنقرا العدد من localStorage، نزوّده، نكتبه، ونحفظه تاني — كده الرقم بيفضل بعد ما تقفل الصفحة.",
      solCode: `<script>
  const key = "visits";
  const n = Number(localStorage.getItem(key) || 0) + 1;
  localStorage.setItem(key, n);
  document.body.insertAdjacentHTML("beforeend", \`<p>زرت الصفحة \${n} مرة</p>\`);
</script>`,
      quiz: [
        { q: "localStorage بيحفظ أي نوع؟", options: ["نصوص بس", "أي كائن مباشرة", "ملفات"], answer: 0, why: "بيحفظ نص، فبنحوّل الكائنات بـ JSON." },
        { q: "ينفع نحفظ كلمة سر في localStorage؟", options: ["أيوه عادي", "لأ، لأن أي كود على الموقع يقدر يقراها", "أيوه لو مشفرة بـ base64"], answer: 1, why: "المتصفح مش مكان آمن للأسرار؛ base64 مش تشفير." }
      ]
    },
    {
      id: "web-9",
      title: "جلب البيانات من API",
      mins: 9,
      body: [
        "الـ API واجهة بترجّع بيانات في الغالب بصيغة JSON. بتحصل عليها بـ fetch من جافاسكريبت.",
        "الطلب ممكن ياخد وقت، فبتستخدم await، وبتشوف response.ok قبل ما تقرا JSON.",
        "دايمًا حط try/catch واعرض للمستخدم رسالة واضحة لو الشبكة وقعت — بدل صفحة فاضية."
      ],
      code: {
        lang: "javascript",
        text: `async function getUser(id) {
  const url = "https://jsonplaceholder.typicode.com/users/" + id;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("الطلب فشل: " + response.status);
  }

  const user = await response.json();
  return { name: user.name, email: user.email };
}

async function main() {
  try {
    const user = await getUser(1);
    console.log(user.name);     // Leanne Graham
  } catch (e) {
    console.log("مش قادر أجيب البيانات: " + e.message);
  }
}

main();`
      },
      exercise: "استدعي API بترجّع قايمة عناصر، واطبع عددها وأول عنصر.",
      solution: "fetch بيرجّع Promise، وبنحوّل الرد لـJSON وبعدين نطبع الطول وأول عنصر.",
      solCode: `async function load() {
  const res = await fetch("https://jsonplaceholder.typicode.com/posts");
  const items = await res.json();
  console.log("العدد: " + items.length);
  console.log("أول عنصر: " + items[0].title);
}
load();`,
      quiz: [
        { q: "response.json() بترجّع إيه؟", options: ["Promise بنتيجة JSON", "نص عادي", "رقم الحالة"], answer: 0, why: "لازم await، لأن قراءة الجسم عملية غير متزامنة." },
        { q: "لو السيرفر رجع 500، إيه الصح؟", options: ["نتأكد من response.ok ونتعامل مع الخطأ", "نكمل عادي", "نعيد المحاولة للأبد"], answer: 0, why: "500 خطأ سيرفر، فلازم تتعامل معاه وتعرض رسالة." }
      ]
    },
    {
      id: "web-10",
      title: "تحديث الموقع وإدارة النسخ",
      mins: 8,
      body: [
        "لما تعدّل ملفات الموقع، المتصفح ممكن يفضل معاه نسخة قديمة من الكاش. الحل: رقم إصدار في اللينك زي style.css?v=2.",
        "Git هو اللي بيحفظ تاريخ التغييرات: commit لكل تعديل مفهوم، ورسالة تقول عملت إيه.",
        "قبل أي تعديل كبير: اعمل commit، وبعد ما تتأكد إن كل حاجة شغالة، ارفع بـ push."
      ],
      code: {
        lang: "bash",
        text: `git status                 # إيه اللي اتغير
git add .
git commit -m "أكاديمية: ١٠ مسارات و١٠٠ درس"
git push

# لو عايز تشوف تاريخ التغييرات
git log --oneline -5

# ولو عايز ترجع لنسخة قديمة مؤقتًا
git checkout <commit> -- index.html`
      },
      exercise: "عدّل لون في style.css، ارفعه بـ commit وpush، وحدّث الصفحة بـ Ctrl+F5 وشوف التغيير.",
      solution: "بنعدّل الملف، نعمل commit وpush، وبعد النشر بنعمل تحديث قوي Ctrl+F5 (أو Shift+Reload) عشان الكاش.",
      solCode: `git add style.css
git commit -m "غيّر لون الخلفية"
git push
# بعد النشر: Ctrl + F5 (أو Cmd + Shift + R على الماك)`,
      quiz: [
        { q: "ليه بنضيف ?v= في لينك الـ CSS؟", options: ["عشان المتصفح يجيب النسخة الجديدة بدل الكاش", "عشان الملف يبقى أصغر", "عشان يشتغل على الموبايل"], answer: 0, why: "تغيير الرقم بيجبر المتصفح يحمّل الملف من جديد." },
        { q: "commit بيعمل إيه؟", options: ["بيحفظ التغييرات في تاريخ المشروع", "بيرفع الملفات على النت", "بيمسح الملفات"], answer: 0, why: "commit حفظ محلي؛ push هو اللي بيرفع للسيرفر." }
      ]
    }
  ]
});
/* مسار ٤ — أساسيات الذكاء الاصطناعي */
window.ACADEMY_PATHS.push({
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
      exercise: "غيّر الحد الفاصل من 50 لـ 60 وشوف مين بيتغير حكمه — ده معنى «إعداد النموذج».",
      solution: "الحد الفاصل (threshold) هو إعداد النموذج: لما ترفعه لـ60، حالات كتير كانت «نعم» بقت «لا» — نفس البيانات، حكم مختلف.",
      solCode: `def decide(score, threshold=60):
    return "ناجح" if score >= threshold else "راسب"

for s in [45, 55, 65, 75]:
    print(s, decide(s))`,
      quiz: [
        { q: "التدريب في التعلّم الآلي معناه إيه؟", options: ["كتابة الكود يدوي لكل حالة", "تعديل أرقام النموذج عشان توقعه يقرب من الصح", "جمع البيانات بس"], answer: 1, why: "التدريب هو ضبط أرقام النموذج على البيانات عشان يقل الخطأ." },
        { q: "التعلّم المُوجّه بيحتاج إيه؟", options: ["بيانات فيها الإجابة الصح", "بيانات من غير إجابات", "مفيش بيانات"], answer: 0, why: "المُوجّه = أمثلة ومعاها الإجابة الصح." }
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
      solution: "min وmax وlen بيدونا الأرخص والأغلى والفرق في سطر واحد.",
      solCode: `prices = [25, 10, 120, 60, 45]

print("الأرخص:", min(prices))
print("الأغلى:", max(prices))
print("الفرق:", max(prices) - min(prices))`,
      quiz: [
        { q: "الميزة (feature) إيه؟", options: ["عمود بيانات بيدخل في حساب التوقع", "اسم النموذج", "النتيجة النهائية"], answer: 0, why: "الميزات هي المدخلات اللي النموذج بيبني عليها توقعه." },
        { q: "المدى (range) بيتحسب إزاي؟", options: ["أكبر قيمة − أصغر قيمة", "المجموع ÷ العدد", "أكبر قيمة + أصغر قيمة"], answer: 0, why: "المدى بيقيس التشتت." }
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
      exercise: "غيّر ys لـ [3, 5, 7, 9] وشغّل الكود. هتلاقي b اتغير — ليه؟",
      solution: "لأن b هو نقطة البداية (التقاطع) — لما الأرقام كلها زادت، النموذج لاقى إن b لازم يزيد عشان يفضل ماشي مع البيانات.",
      solCode: `xs = [1, 2, 3, 4]
ys = [3, 5, 7, 9]        # كانت [2, 4, 6, 8]

# النموذج البسيط: y = w * x + b
w = (ys[-1] - ys[0]) / (xs[-1] - xs[0])
b = ys[0] - w * xs[0]
print("w =", w, "b =", b)   # w = 2.0 , b = 1.0`,
      quiz: [
        { q: "الانحدار الخطي بيدوّر على إيه؟", options: ["خط مستقيم أقرب ما يمكن للنقط", "دايرة حوالين النقط", "شجرة قرارات"], answer: 0, why: "بيقدّر معادلة خط y = a×x + b بأقل خطأ." },
        { q: "لو a = 2 و b = 1، توقع x = 3 يساوي إيه؟", options: ["5", "6", "7"], answer: 2, why: "y = 2×3 + 1 = 7." }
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
      solution: "الناتج = 2×1 + 2×1 + (-3) = 1. الوزن بيضرب كل مدخل، والانحياز بيتجمع في الآخر.",
      solCode: `inputs = [1, 1]
weights = [2, 2]
bias = -3

total = sum(i * w for i, w in zip(inputs, weights)) + bias
print(total)   # 1`,
      quiz: [
        { q: "ReLU بتعمل إيه؟", options: ["بتحوّل السالب لصفر", "بترجّع دايمًا صفر", "بتضرب في 2"], answer: 0, why: "ReLU(x) = max(0, x)." },
        { q: "الأوزان بتتغير إمتى؟", options: ["أثناء التدريب", "مبتتغيرش أبدًا", "لما المستخدم يفتح الصفحة"], answer: 0, why: "التدريب هو ضبط الأوزان والانحيازات لتقليل الخطأ." }
      ]
    },
    {
      id: "ai-5",
      title: "النماذج اللغوية والـ prompt",
      mins: 8,
      body: [
        "النموذج اللغوي (زي ChatGPT) بيتدرّب على نصوص ضخمة ويتعلم يتوقع الكلمة اللي بعدها، ومن ده بيقدر يجاوب ويكتب.",
        "الـ prompt هو تعليماتك للنموذج. أوضح وأدق = نتيجة أحسن. حدد الدور، المطلوب، والشكل اللي عايزه.",
        "النموذج ممكن يخترع معلومة بثقة (hallucination)، فالمخرجات المهمة لازم تتحقق منها، ولو محتاج بيانات منظمة اطلب JSON."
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
      exercise: "اكتب prompt بيطلب من النموذج يرجّع JSON فيه title و steps (٣ خطوات) لموضوع تختاره.",
      solution: "الـprompt المنظم بيحدد الشكل المطلوب بالمفاتيح وبيمنع أي كلام بره الـJSON.",
      solCode: `prompt = """
رجّع JSON فقط بدون أي شرح، بالمفاتيح دي بالظبط:
{
  "title": "عنوان قصير",
  "steps": ["خطوة ١", "خطوة ٢", "خطوة ٣"]
}
الموضوع: إزاي أذاكر ساعة كل يوم.
"""`,
      quiz: [
        { q: "إيه أهم حاجة في الـ prompt؟", options: ["الوضوح وتحديد المطلوب والشكل", "الطول بس", "إنه يكون بالإنجليزي"], answer: 0, why: "كل ما التعليمات تبقى واضحة، النتيجة تبقى أقرب للمطلوب." },
        { q: "ليه بنتحقق من إجابات النموذج؟", options: ["لأنه ممكن يخترع معلومة بثقة", "لأنه بيبطأ", "لأنه مش بيعرف عربي"], answer: 0, why: "الهلوسة واردة، فالتحقق ضروري في أي حاجة مهمة." }
      ]
    },
    {
      id: "ai-6",
      title: "التجميع: تعلّم غير مُوجّه",
      mins: 9,
      body: [
        "لما ميكونش عندنا إجابات صح، ممكن نخلّي البرنامج يلاقي مجموعات متشابهة لوحده — ده التجميع (clustering).",
        "خوارزمية k-means بتعمل كده: تختار k مراكز، تنسب كل نقطة لأقرب مركز، تحدّث المراكز، وتكرر لحد ما تستقر.",
        "بنستخدم المسافة بين الأرقام كمقياس للتشابه. في البيانات الحقيقية لازم نطبّع القيم الأول عشان عمود كبير ما يسيطرش."
      ],
      code: {
        lang: "python",
        text: `points = [1, 2, 3, 10, 11, 12]
k = 2
centers = [1, 10]

for step in range(5):
    groups = [[], []]
    for p in points:
        near = 0 if abs(p - centers[0]) <= abs(p - centers[1]) else 1
        groups[near].append(p)
    new_centers = [sum(g) / len(g) if g else centers[i] for i, g in enumerate(groups)]
    if new_centers == centers:
        break
    centers = new_centers

print([round(c, 1) for c in centers])   # [2.0, 11.0]
print(groups)                            # [[1, 2, 3], [10, 11, 12]]`
      },
      exercise: "غيّر k لـ 3 بمراكز [1, 6, 11] وشوف المجموعات بتتقسم إزاي.",
      solution: "كل نقطة بتتحسب على أقرب مركز: القيم الصغيرة لـ1، الوسطانية لـ6، الكبيرة لـ11.",
      solCode: `points = [1, 2, 3, 8, 9, 12, 13]
centers = [1, 6, 11]

groups = {c: [] for c in centers}
for p in points:
    nearest = min(centers, key=lambda c: abs(c - p))
    groups[nearest].append(p)

print(groups)`,
      quiz: [
        { q: "k-means بتعمل إيه؟", options: ["بتقسم البيانات لمجموعات متشابهة", "بتتوقع سعر", "بتترجم نص"], answer: 0, why: "التجميع بيلاقي مجموعات من غير إجابات مسبقة." },
        { q: "ليه بنطبّع القيم قبل التجميع؟", options: ["عشان ما عمودش يسيطر على المسافة", "عشان البيانات تبقى أصغر", "عشان الألوان"], answer: 0, why: "اختلاف المقاييس بيخلي عمود واحد يغلب الباقي." }
      ]
    },
    {
      id: "ai-7",
      title: "تقييم النموذج",
      mins: 9,
      body: [
        "النموذج اللي بيحفظ البيانات مش نافع. عشان كده بنقيس دقته على بيانات ما شافهاش وقت التدريب.",
        "التقسيم الشائع: 80% تدريب و20% اختبار. الدقة = عدد التوقعات الصح ÷ العدد الكلي.",
        "لو الدقة عالية على التدريب وواطية على الاختبار، ده «حفظ» (overfitting) وعلاجه بيانات أكتر أو نموذج أبسط."
      ],
      code: {
        lang: "python",
        text: `# مصنّف بسيط: لو الرقم أكبر من الحد يبقى "كبير"
def predict(x, threshold=5):
    return "كبير" if x > threshold else "صغير"

test = [(3, "صغير"), (8, "كبير"), (5, "كبير"), (9, "كبير")]

correct = 0
for x, expected in test:
    if predict(x) == expected:
        correct += 1

accuracy = correct / len(test)
print(f"الدقة: {accuracy * 100}%")   # الدقة: 75.0%
# الحالة (5, "كبير") غلط، لأن الشرط x > 5 بيرجع "صغير"`
      },
      exercise: "جرّب threshold = 4 وشوف الدقة بتزيد ولا تقل، واشرح ليه.",
      solution: "لما ترفع الـthreshold لـ4، النموذج بيبقى أصرم فبيقول «نعم» أقل — الدقة ممكن تطلع، لكن الاستدعاء (recall) بيقل. القرار بيعتمد على إيه الأهم عندك.",
      solCode: `def evaluate(scores, labels, threshold):
    preds = [s >= threshold for s in scores]
    correct = sum(p == l for p, l in zip(preds, labels))
    return correct / len(labels)

scores = [2, 5, 3, 8, 6]
labels = [False, True, False, True, True]

for t in [3, 4]:
    print("threshold", t, "دقة", round(evaluate(scores, labels, t), 2))`,
      quiz: [
        { q: "ليه بنختبر على بيانات مش من التدريب؟", options: ["عشان نعرف النموذج بيتصرّف مع حاجة جديدة", "عشان نوفر وقت", "عشان البيانات تبقى أصغر"], answer: 0, why: "الاختبار على بيانات جديدة هو المقياس الحقيقي." },
        { q: "overfitting معناه إيه؟", options: ["النموذج حفظ التدريب وبيغلط في الجديد", "النموذج بطيء", "البيانات ناقصة"], answer: 0, why: "دقة عالية على التدريب وواطية على الاختبار." }
      ]
    },
    {
      id: "ai-8",
      title: "الأخلاقيات والتحيّز والخصوصية",
      mins: 8,
      body: [
        "النموذج بيتعلم من بيانات فيها تحيّزات بشرية، فممكن يكررها — زي إنه يرفض ناس من منطقة معينة.",
        "الخصوصية: متحطش بيانات شخصية في خدمة خارجية من غير إذن، ومتستخدمش بيانات حد في تدريب من غير موافقة.",
        "المسؤولية: أي قرار مؤثر (شغل، فلوس، صحة) لازم يبقى فيه مراجعة بشرية، والنموذج مساعد مش حاكم."
      ],
      code: {
        lang: "python",
        text: `# فحص تحيّز بسيط: هل القرار بيتغير حسب مجموعة الشخص؟
def approve(age, group):
    return age >= 18 and group == "A"   # قاعدة متحيّزة عن قصد كمثال

people = [(20, "A"), (20, "B"), (25, "B"), (17, "A")]

for age, group in people:
    print(age, group, "→", approve(age, group))

# النتيجة: المجموعة B مرفوضة دايمًا — ده تحيّز لازم يتصلّح`
      },
      exercise: "عدّل الدالة عشان تشيل شرط المجموعة، وقارن النتائج.",
      solution: "لما نشيل شرط المجموعة، النموذج بيبقى أعدل ظاهريًا لكن ممكن يبقى أضعف — الأهم إنك تقيس النتيجة لكل مجموعة لوحدها قبل ما تقرر.",
      solCode: `def approve(income, group=None):
    # قبل: كانت بترفض مجموعة معينة
    return income >= 5000

data = [(6000, "أ"), (6000, "ب"), (3000, "أ"), (9000, "ب")]
for income, group in data:
    print(group, income, approve(income, group))

for g in ["أ", "ب"]:
    rows = [x for x in data if x[1] == g]
    rate = sum(approve(i, g) for i, _ in rows) / len(rows)
    print("نسبة الموافقة لمجموعة", g, round(rate, 2))`,
      quiz: [
        { q: "التحيّز في النموذج بييجي منين؟", options: ["من البيانات اللي اتدرب عليها", "من سرعة الإنترنت", "من لون الشاشة"], answer: 0, why: "النموذج بيعكس أنماط البيانات، ولو البيانات متحيّزة النتيجة متحيّزة." },
        { q: "قرار مؤثر زي التوظيف محتاج إيه؟", options: ["مراجعة بشرية", "إنه يبقى آلي بالكامل", "إنه يبقى سري"], answer: 0, why: "المسؤولية البشرية ضرورية في القرارات المؤثرة." }
      ]
    },
    {
      id: "ai-9",
      title: "الرؤية الحاسوبية والصوت",
      mins: 8,
      body: [
        "الكمبيوتر بيشوف الصورة كأرقام: كل بكسل عنده 3 قيم (أحمر، أخضر، أزرق) من 0 لـ 255.",
        "الشبكات الالتفافية (CNN) بتتعلم تكتشف الحدود والأشكال والملامح، وعليها بتتبني التطبيقات زي التعرف على الوجه.",
        "الصوت بيتحول لتمثيل رقمي (waveform أو spectrogram) والنموذج بيتعلم منه — نفس الفكرة: أرقام داخلة، قرار خارج."
      ],
      code: {
        lang: "python",
        text: `# صورة صغيرة 3×3 بالأبيض والأسود (0 أسود، 255 أبيض)
image = [
    [0, 0, 0],
    [0, 255, 0],
    [0, 0, 0],
]

rows = len(image)
cols = len(image[0])
bright = sum(sum(row) for row in image) / 255
print("أبعاد الصورة:", rows, "×", cols)   # 3 × 3
print("بكسلات مضيئة:", int(bright))        # 1

# متوسط الإضاءة = 28.3 لو عايز تقيس سطوع الصورة
total = sum(sum(row) for row in image)
print("متوسط الإضاءة:", round(total / (rows * cols), 1))   # 28.3`
      },
      exercise: "اعمل صورة 3×3 فيها خط أفقي أبيض، واطبع عدد البكسلات المضيئة.",
      solution: "الصورة مصفوفة: كل عنصر بكسل. 255 أبيض و0 أسود، فعدد القيم 255 = عدد البكسلات المضيئة.",
      solCode: `image = [
    [255, 255, 255],
    [0, 0, 0],
    [0, 0, 0],
]

bright = sum(1 for row in image for px in row if px > 200)
print("بكسلات مضيئة:", bright)   # 3`,
      quiz: [
        { q: "الصورة عند الكمبيوتر إيه؟", options: ["أرقام لكل بكسل", "نص وصفي", "ملف صوت"], answer: 0, why: "الصورة مصفوفة أرقام، والشبكة بتتعلم منها." },
        { q: "CNN متخصصة في إيه؟", options: ["الصور", "الجداول بس", "النصوص بس"], answer: 0, why: "الشبكات الالتفافية بتكتشف ملامح الصور." }
      ]
    },
    {
      id: "ai-10",
      title: "مشروع: مصنّف نصوص بسيط",
      mins: 10,
      body: [
        "هنبني مصنّف بسيط بيعرف إذا كانت الرسالة «شغل» ولا «شخصي» بناءً على كلمات مفتاحية — من غير أي مكتبة.",
        "الطريقة اسمها bag of words: بنقسم النص لكلمات، ونعدّ كلمات كل فئة، وبعدها نصنّف الجديد بالأكثر تشابهًا.",
        "ده أبسط شكل من التعلّم المُوجّه: عندنا أمثلة ومعاها الفئة الصح، والنموذج بيتعلم منها."
      ],
      code: {
        lang: "python",
        text: `training = [
    ("اجتماع الشغل بكره", "شغل"),
    ("فاتورة العميل", "شغل"),
    ("مكالمة مع المدير", "شغل"),
    ("عشاء مع صحابي", "شخصي"),
    ("عيد ميلاد أخويا", "شخصي"),
]

def words(text):
    return text.split()

def predict(text):
    scores = {"شغل": 0, "شخصي": 0}
    for sample, label in training:
        for w in words(text):
            if w in words(sample):
                scores[label] += 1
    return max(scores, key=scores.get)

print(predict("اجتماع مع المدير"))   # شغل
print(predict("عيد ميلاد صحابي"))    # شخصي`
      },
      exercise: "ضيف مثالين جداد لكل فئة، وجرّب جمل جديدة وشوف التصنيف صح ولا لأ.",
      solution: "بنزوّد أمثلة لكل فئة، والتصنيف بيقارن كلمات الجملة الجديدة بأمثلة كل فئة ويختار الأعلى تطابق.",
      solCode: `samples = {
    "رياضة": ["مباراة كرة النهاردة", "اللاعب سجل هدف", "الدوري بدأ"],
    "تقنية": ["نزل تحديث جديد", "الموبايل بطاريته ضعيفة", "برمجة تطبيق"],
    "طبخ": ["وصفة كيك سهلة", "المطبخ فيه أكل", "طريقة عمل شوربة"],
}

def classify(text):
    words = set(text.split())
    best, score = None, 0
    for label, rows in samples.items():
        hits = sum(len(words & set(r.split())) for r in rows)
        if hits > score:
            best, score = label, hits
    return best or "مش لاقي"

print(classify("هدف في المباراة"))`,
      quiz: [
        { q: "bag of words معناه إيه؟", options: ["تمثيل النص بعدّ كلماته من غير ترتيب", "حفظ النص كامل", "ترجمة النص"], answer: 0, why: "بنهمل الترتيب ونعتمد على وجود الكلمات." },
        { q: "ليه محتاجين أمثلة متنوعة؟", options: ["عشان النموذج يتعلم كلمات أكتر لكل فئة", "عشان الكود يبقى أطول", "عشان يشتغل أوفلاين"], answer: 0, why: "الأمثلة هي اللي بتحدد جودة التصنيف." }
      ]
    }
  ]
});
