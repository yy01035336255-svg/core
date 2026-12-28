/* محتوى الأكاديمية — الجزء ١ من ٥: أساسيات البرمجة + بايثون */
window.ACADEMY_PATHS = [];
/* مسار ١ — أساسيات البرمجة (جافاسكريبت) */
window.ACADEMY_PATHS.push({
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
      solution: "عرّف المتغيرين بـ const، واطبع حاصل الضرب جوه console.log. الناتج لازم يطلع 150.",
      solCode: `const price = 50;
const qty = 3;

console.log(price * qty);   // 150`,
      check: { expect: ["150"], assert: "typeof price === \"number\" && typeof qty === \"number\" && price * qty === 150" },
      quiz: [
        { q: "إيه الفرق بين let و const؟", options: ["مفيش فرق خالص", "const مينفعش نغيّر قيمتها بعد التعريف", "let بتشتغل مع النصوص بس"], answer: 1, why: "const بتربط الاسم بقيمة ثابتة؛ لو حاولت تعيد التعيين هيطلع خطأ. let مسموح تغيير قيمتها." },
        { q: "typeof \"5\" بيرجّع إيه؟", options: ["number", "string", "boolean"], answer: 1, why: "الرقم بين علامات تنصيص يبقى نص string، مش رقم. لو عايزه رقم اكتب 5 من غير تنصيص." }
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
      solution: "غيّر قيمة score لـ 95 الأول: الكود هيطبع «ممتاز». بعدين رجّعها 40: هيطبع «محتاج تحسين». نفس الكود، القيمة بس اللي بتتغير — ده معنى الشرط.",
      solCode: `let score = 95;
if (score >= 90) console.log("ممتاز");
else if (score >= 70) console.log("جيد");
else console.log("محتاج تحسين");

score = 40;   // جرّب القيمة التانية بنفس الشرط
if (score >= 90) console.log("ممتاز");
else if (score >= 70) console.log("جيد");
else console.log("محتاج تحسين");`,
      check: { contains: ["ممتاز"], minLogs: 1 },
      quiz: [
        { q: "لو score = 70، الكود هيطبع إيه؟", options: ["ممتاز", "جيد", "محتاج تحسين"], answer: 1, why: "الشرط الأول score >= 90 مش متحقق، والتاني score >= 70 متحقق، فيطبع جيد." },
        { q: "ليه نفضّل === بدل == في المقارنة؟", options: ["أسرع في التنفيذ", "عشان == بتحوّل النوع تلقائيًا وممكن تدي نتيجة غلط", "مفيش فرق"], answer: 1, why: "== بتحوّل النوع قبل المقارنة، فـ \"5\" == 5 بتطلع true. === بتقارن النوع والقيمة مع بعض." }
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
      solution: "حلقة for من 2 لـ 10، وجوه الحلقة افحص n % 2 === 0 قبل ما تطبع — كده الأرقام الفردية بتتخطى.",
      solCode: `for (let n = 2; n <= 10; n++) {
  if (n % 2 === 0) console.log(n);
}`,
      check: { expect: ["2","4","6","8","10"] },
      quiz: [
        { q: "for (let i = 1; i <= 3; i++) هيلف كام مرة؟", options: ["مرتين", "٣ مرات", "٤ مرات"], answer: 1, why: "i بتاخد 1 و2 و3. لما توصل 4 الشرط يبقى false والحلقة تقف." },
        { q: "إيه اللي يحصل لو حلقة while شرطها ما بيتغيرش جواها؟", options: ["بتقف لوحدها", "بتلف للأبد (infinite loop)", "بتطلع خطأ فورًا"], answer: 1, why: "الشرط هيفضل true على طول، فلازم تغيّر المتغير اللي في الشرط جوه الحلقة." }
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
      solution: "الدالة بتاخد معاملين وبترجّع حاصل ضربهم بـ return، والطباعة بتحصل بره الدالة على ناتج area(4, 5).",
      solCode: `function area(width, height) {
  return width * height;
}

console.log(area(4, 5));   // 20`,
      check: { expect: ["20"], assert: "typeof area === \"function\" && area(4, 5) === 20" },
      quiz: [
        { q: "الدالة من غير return بترجّع إيه؟", options: ["0", "undefined", "خطأ"], answer: 1, why: "لو مفيش return، قيمة الدالة بتطلع undefined." },
        { q: "const double = (n) => n * 2; — double(5) بتساوي إيه؟", options: ["7", "10", "25"], answer: 1, why: "الـ arrow function بترجّع ناتج التعبير بعد => تلقائيًا، فـ 5 * 2 = 10." }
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
      exercise: "اعمل كائن product فيه name و price، وبعدين اطبع جملة فيها الاسم والسعر.",
      solution: "الكائن فيه خاصيتين، والطباعة بـ template literal عشان تحط القيم جوه الجملة.",
      solCode: `const product = { name: "كشكول", price: 25 };

console.log(\"المنتج \" + product.name + \" بسعر \" + product.price + \" جنيه\");`,
      check: { minLogs: 1, assert: "typeof product === \"object\" && product !== null && typeof product.name === \"string\" && typeof product.price === \"number\"" },
      quiz: [
        { q: "tasks[0] بيرجّع أول عنصر ولا تاني عنصر؟", options: ["أول عنصر", "تاني عنصر", "آخر عنصر"], answer: 0, why: "الفهرسة في جافاسكريبت بتبدأ من صفر." },
        { q: "لو user معرّف بـ const، ينفع نعدّل user.age؟", options: ["لأ، const بتمنع أي تعديل", "أيوه، لأن const بتمنع تغيير الاسم مش تعديل المحتوى", "أيوه، بس لو الكائن فاضي"], answer: 1, why: "const بتربط الاسم بقيمة؛ تعديل خاصية جوه الكائن مسموح، لكن user = {...} جديد ممنوع." }
      ]
    },
    {
      id: "js-6",
      title: "دوال المصفوفات: map و filter و reduce",
      mins: 8,
      body: [
        "بدل ما تكتب حلقة كل مرة، فيه دوال جاهزة: map بتحوّل كل عنصر، filter بتختار عناصر بشرط، reduce بتجمع القايمة في قيمة واحدة.",
        "التلاتة بيرجعوا نتيجة جديدة ومش بيغيّروا المصفوفة الأصلية — وده أأمن في الشغل الكبير.",
        "map و filter بيرجعوا مصفوفة، و reduce بترجع أي نوع انت تحدده."
      ],
      code: {
        lang: "javascript",
        text: `const prices = [100, 250, 40, 500];

const doubled = prices.map((p) => p * 2);
console.log(doubled);              // [200, 500, 80, 1000]

const cheap = prices.filter((p) => p < 100);
console.log(cheap);                // [40]

const total = prices.reduce((sum, p) => sum + p, 0);
console.log(total);                // 890

const names = ["علي", "منى"];
console.log(names.map((n) => "أهلاً " + n));   // [أهلاً علي, أهلاً منى]`
      },
      exercise: "من مصفوفة درجات [50, 90, 70, 40]، اطلب اللي نجحوا (>= 50) بـ filter، ومجموعهم بـ reduce.",
      solution: "filter بيرجّع مصفوفة اللي عدّوا الشرط، وreduce بيجمعهم في رقم واحد بادئ من 0.",
      solCode: `const grades = [50, 90, 70, 40];

const passed = grades.filter((g) => g >= 50);
const total = passed.reduce((sum, g) => sum + g, 0);

console.log(passed);   // [50, 90, 70]
console.log(total);    // 210`,
      check: { contains: ["50","90","70","210"] },
      quiz: [
        { q: "map بترجّع إيه؟", options: ["مصفوفة جديدة بنفس الطول", "عنصر واحد", "عدد صحيح"], answer: 0, why: "map بتحوّل كل عنصر وبترجّع مصفوفة جديدة بنفس عدد العناصر." },
        { q: "reduce(sum, p) => sum + p, 0) — الصفر ده إيه؟", options: ["قيمة البداية للمجمّع", "عدد العناصر", "شرط التوقف"], answer: 0, why: "التاني لـ reduce هو القيمة الابتدائية للمجمّع (initial value)." }
      ]
    },
    {
      id: "js-7",
      title: "النصوص ومعالجتها",
      mins: 7,
      body: [
        "النص string سلسلة حروف، وليه خصائص ودوال كتير: length للطول، toUpperCase و toLowerCase للحالة، و trim لمسح المسافات من الأطراف.",
        "slice بتاخد جزء، replace بتستبدل، split بتقسّم نص لمصفوفة، و includes بتدور على كلمة.",
        "template string بتكتبه بين علامتين backtick وبيخليك تحط متغيرات جواه بـ ${...} — أنضف من الجمع بـ +."
      ],
      code: {
        lang: "javascript",
        text: `const raw = "   يوسف علي   ";
const name = raw.trim();
console.log(name.length);            // 8

const email = "Youssef@Mail.COM";
console.log(email.toLowerCase());    // youssef@mail.com

const words = "برمجة، تصوير، قراءة".split("، ");
console.log(words.length);           // 3
console.log(words.includes("تصوير")); // true

const age = 19;
console.log("عندك " + age + " سنة");   // عندك 19 سنة
console.log(\`عندك \${age} سنة\`);        // عندك 19 سنة (template string)
console.log("برمجة".length);           // 5`
      },
      exercise: "خد نص فيه اسمك ومسافات حواليه، اطبعه بعد trim، واطبع أول 3 حروف منه بـ slice(0, 3).",
      solution: "trim بيشيل المسافات من الطرفين، وبعد trim بناخد أول 3 حروف بـ slice(0, 3).",
      solCode: `const raw = "   يوسف   ";
const clean = raw.trim();

console.log(clean);        // يوسف
console.log(clean.slice(0, 3));`,
      check: { minLogs: 2 },
      quiz: [
        { q: "trim() بتعمل إيه؟", options: ["بتمسح المسافات من أول وآخر النص", "بتمسح النص كله", "بتحوّل النص لرقم"], answer: 0, why: "trim بتشيل المسافات (والأسطر الجديدة) من الطرفين بس." },
        { q: "split(\"، \") بترجّع إيه؟", options: ["نص جديد", "مصفوفة أجزاء", "رقم"], answer: 1, why: "split بتقسّم النص عند الفاصل وبترجّع مصفوفة." }
      ]
    },
    {
      id: "js-8",
      title: "الأخطاء والتحقق (try / catch)",
      mins: 8,
      body: [
        "الكود ممكن يفشل: JSON غلط، قسمة على صفر، عنصر مش موجود. try/catch بيخليك تمسك الخطأ وتتعامل معاه بدل ما الصفحة تقف.",
        "throw بيرمي خطأ بنفسك لما البيانات تكون غير صالحة، و finally بيتنفذ في كل الحالات.",
        "قاعدة عملية: أي كود بيتعامل مع بيانات خارجية (مدخلات مستخدم، ملف، رد سيرفر) لازم يكون جوه try."
      ],
      code: {
        lang: "javascript",
        text: `function parseAge(text) {
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error("عمر غير صالح");
  }
  return n;
}

try {
  console.log(parseAge("19"));   // 19
  console.log(parseAge("abc"));  // هيرمي خطأ
} catch (error) {
  console.log("خطأ: " + error.message);   // خطأ: عمر غير صالح
} finally {
  console.log("خلصنا المحاولة");
}

try {
  JSON.parse("{ غلط }");
} catch (e) {
  console.log("JSON مش صالح");   // JSON مش صالح
}`
      },
      exercise: "اكتب دالة بتقسم رقمين، ولو المقام صفر ارمي خطأ برسالة واضحة، واستدعيها جوه try/catch.",
      solution: "الدالة بتفحص المقام الأول: لو صفر بترمي Error برسالة واضحة، والنداء جوه try/catch بيمسك الخطأ ويطبع رسالته.",
      solCode: `function divide(a, b) {
  if (b === 0) throw new Error("مش بنقسم على صفر");
  return a / b;
}

try {
  console.log(divide(10, 2));   // 5
  console.log(divide(10, 0));   // هيرمي خطأ
} catch (e) {
  console.log("خطأ: " + e.message);
}`,
      check: { minLogs: 1, assert: "typeof divide === \"function\"" },
      quiz: [
        { q: "finally بيتنفذ إمتى؟", options: ["لو حصل خطأ بس", "لو مفيش خطأ بس", "في كل الحالات"], answer: 2, why: "finally بيتنفذ دايمًا، سواء نجح try أو فشل." },
        { q: "throw بيوقف التنفيذ ولا بيكمّل؟", options: ["بيكمّل عادي", "بيوقف التنفيذ لحد أقرب catch", "بيمسح الملف"], answer: 1, why: "throw بيرمي الخطأ لأقرب try/catch، ولو مفيش، البرنامج بيقف." }
      ]
    },
    {
      id: "js-9",
      title: "الكود غير المتزامن (async / await)",
      mins: 9,
      body: [
        "في عمليات بتاخد وقت (طلب شبكة، قراءة ملف)، جافاسكريبت مش بتستنى: بتكمّل باقي الكود ولما النتيجة تجهز بترجعلها.",
        "Promise وعد بنتيجة مستقبلية، و async/await بيخليك تكتب الكود بشكل متسلسل مفهوم.",
        "fetch بيرجّع Promise؛ لازم await، وبعدها تتأكد من response.ok قبل ما تقرا JSON."
      ],
      code: {
        lang: "javascript",
        text: `function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadUser() {
  await wait(500);                 // تخيّل إن ده طلب شبكة
  return { name: "يوسف", age: 19 };
}

async function main() {
  try {
    const user = await loadUser();
    console.log("أهلاً " + user.name);   // أهلاً يوسف
  } catch (e) {
    console.log("فشل التحميل: " + e.message);
  }
}

main();`
      },
      exercise: "اكتب دالة async اسمها getPrice بترجع رقم بعد انتظار نص ثانية، واطبع الناتج جوه دالة main بـ await.",
      solution: "getPrice بترجّع Promise بيخلص بعد انتظار نص ثانية، وmain بتناديها بـ await جوه try/catch.",
      solCode: `function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getPrice() {
  await wait(500);
  return 199;
}

async function main() {
  const price = await getPrice();
  console.log("السعر: " + price);   // السعر: 199
}

main();`,
      check: { minLogs: 1, assert: "typeof getPrice === \"function\"" },
      quiz: [
        { q: "await بيستخدم جوه إيه؟", options: ["أي دالة عادية", "دالة معرّفة async", "جوه if بس"], answer: 1, why: "await بيشتغل جوه async function (أو top-level module)." },
        { q: "لو fetch رجع 404، response.ok بتساوي إيه؟", options: ["true", "false", "undefined"], answer: 1, why: "ok بتساوي true للرموز 200-299 بس، فأي خطأ بيبقى false ولازم تتعامل معاه." }
      ]
    },
    {
      id: "js-10",
      title: "مشروع صغير: مدير مهام في الذاكرة",
      mins: 10,
      body: [
        "هنجمع كل اللي اتعلمناه في برنامج صغير: نضيف مهمة، نعلّم عليها خلصت، ونشوف الفاضل.",
        "لاحظ تقسيم الكود: بيانات (مصفوفة) + دوال بتشتغل على البيانات + طباعة. ده أساس أي تطبيق.",
        "جرّبه في الـ console أو في ملف .js بـ node، وبعدها جرّب تضيف ميزة حذف مهمة."
      ],
      code: {
        lang: "javascript",
        text: `const tasks = [];

function addTask(title) {
  if (!title || !title.trim()) throw new Error("عنوان فاضي");
  tasks.push({ id: tasks.length + 1, title: title.trim(), done: false });
}

function complete(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) throw new Error("مهمة مش موجودة");
  task.done = true;
}

function report() {
  const done = tasks.filter((t) => t.done).length;
  return done + " خلصت من " + tasks.length;
}

addTask("مذاكرة");
addTask("تمرين");
complete(1);

console.log(tasks[0].title);   // مذاكرة
console.log(report());         // 1 خلصت من 2`
      },
      exercise: "زوّد دالة remove(id) بتحذف مهمة من المصفوفة، وطبّق عليها اختبار سريع.",
      solution: "remove بتدوّر على المهمة بالـid وتشيلها بـ filter، ولو مش موجودة بترمي خطأ. الاختبار السريع بيتأكد إن العدد نقص.",
      solCode: `function remove(id) {
  const i = tasks.findIndex((t) => t.id === id);
  if (i === -1) throw new Error("مهمة مش موجودة");
  tasks.splice(i, 1);
}

addTask("مذاكرة");
addTask("تمرين");
remove(1);
console.log(tasks.length);          // 1
console.log(tasks[0].title);        // تمرين`,
      check: { minLogs: 1, assert: "typeof remove === \"function\"" },
      quiz: [
        { q: "find بترجّع إيه لو مفيش عنصر مطابق؟", options: ["null", "undefined", "مصفوفة فاضية"], answer: 1, why: "find بترجّع undefined لما مفيش عنصر يحقق الشرط." },
        { q: "ليه بنتحقق من title قبل الإضافة؟", options: ["عشان البيانات تفضل نظيفة ونمنع أخطاء بعدين", "عشان الكود يبقى أطول", "مفيش سبب"], answer: 0, why: "التحقق من المدخلات بيمنع بيانات فاسدة بتظهر بعدين كأخطاء غامضة." }
      ]
    }
  ]
});
/* مسار ٢ — بايثون من الصفر */
window.ACADEMY_PATHS.push({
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
      solution: "بنستخدم print مرتين: كل print بتنزل سطر جديد لوحدها.",
      solCode: `print("يوسف")
print(19)`,
      quiz: [
        { q: "وظيفة print في بايثون إيه؟", options: ["بتقرأ من المستخدم", "بتطبع قيمة على الشاشة", "بتحفظ في ملف"], answer: 1, why: "print بتطبع؛ input هي اللي بتقرأ من المستخدم." },
        { q: "input بترجّع القيمة من أي نوع؟", options: ["نص string دايمًا", "رقم دايمًا", "حسب اللي المستخدم كتبه"], answer: 0, why: "input بترجّع نص دايمًا. لو محتاج رقم لازم تحوّله بـ int()." }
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
      solution: "المتغير اسم مربوط بقيمة، والـf-string بتحط القيمة جوه النص بين قوسين {}.",
      solCode: `price = 50
qty = 3
print(f"الإجمالي: {price * qty} جنيه")`,
      quiz: [
        { q: "type(12.5) بيرجّع إيه؟", options: ["int", "float", "str"], answer: 1, why: "أي رقم فيه فاصلة عشرية نوعه float." },
        { q: "لو كتبت age = \"19\" (بين تنصيص)، ينفع age + 1؟", options: ["أيوه عادي", "لأ، لأن age بقى نص مش رقم", "أيوه بس النتيجة 20.0"], answer: 1, why: "الجمع بين نص ورقم بيطلع TypeError. لازم تحوّل بـ int(age) الأول." }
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
      solution: "بنحوّل الإدخال لرقم بـint، وبعدين n % 2 — لو الباقي صفر يبقى زوجي.",
      solCode: `n = int(input("اكتب رقم: "))
if n % 2 == 0:
    print("زوجي")
else:
    print("فردي")`,
      quiz: [
        { q: "إيه اللي لازم بعد سطر if شرط: في بايثون؟", options: ["أقواس { }", "سطر جديد بمسافة بادئة", "كلمة then"], answer: 1, why: "بايثون بتعتمد على المسافة البادئة بدل الأقواس." },
        { q: "بديل && في بايثون إيه؟", options: ["and", "&&", "plus"], answer: 0, why: "بايثون بتستخدم and و or و not." }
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

count = 0
while count < 3:
    count += 1
print(count)          # 3`
      },
      exercise: "اكتب حلقة تطبع جدول ضرب 7 من 1 لـ 5.",
      solution: "range(1, 6) بيدي 1 لحد 5 (النهاية مش داخلة)، وبنضرب 7 في كل رقم.",
      solCode: `for i in range(1, 6):
    print(f"7 × {i} = {7 * i}")`,
      quiz: [
        { q: "range(1, 4) بيولّد إيه؟", options: ["1, 2, 3, 4", "1, 2, 3", "0, 1, 2, 3"], answer: 1, why: "النهاية في range مش داخلة." },
        { q: "total += n معناها إيه؟", options: ["total = n", "total = total + n", "total = n - total"], answer: 1, why: "+= بتضيف على القيمة القديمة وتخزن الناتج في نفس المتغير." }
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
      solution: "بنبدأ بأول رقم وبنقارن كل اللي بعده، ولو لقينا أكبر بنحدّث القيمة.",
      solCode: `def biggest(numbers):
    top = numbers[0]
    for n in numbers[1:]:
        if n > top:
            top = n
    return top

print(biggest([4, 9, 2, 7]))   # 9`,
      quiz: [
        { q: "average([80, 90, 70]) بتساوي إيه؟", options: ["80.0", "240", "70"], answer: 0, why: "المجموع 240 على عدد العناصر 3 = 80.0." },
        { q: "scores[-1] بيرجّع إيه؟", options: ["أول عنصر", "آخر عنصر", "خطأ"], answer: 1, why: "الفهرسة السالبة بتعد من الآخر." }
      ]
    },
    {
      id: "py-6",
      title: "القواميس والمجموعات",
      mins: 8,
      body: [
        "القاموس (dict) بيخزن بيانات في شكل مفتاح: قيمة، والوصول بيبقى بالمفتاح مش بالرقم — زي دفتر تليفونات.",
        "get بترجّع None (أو قيمة افتراضية) لو المفتاح مش موجود بدل ما ترمي خطأ.",
        "المجموعة (set) بتشيل التكرار تلقائيًا، ومفيدة لما تحب تعرف العناصر الفريدة."
      ],
      code: {
        lang: "python",
        text: `user = {"name": "يوسف", "age": 19}
print(user["name"])            # يوسف
print(user.get("city", "غير معروف"))   # غير معروف

user["city"] = "الجيزة"        # إضافة مفتاح جديد
print(user)                    # {'name': 'يوسف', 'age': 19, 'city': 'الجيزة'}

for key, value in user.items():
    print(key, "=", value)

numbers = [1, 2, 2, 3, 3, 3]
print(sorted(set(numbers)))    # [1, 2, 3]`
      },
      exercise: "اعمل قاموس لـ 3 منتجات وأسعارها، واطبع أغلى منتج باستخدام حلقة.",
      solution: "items() بتدينا المفتاح والسعر مع بعض، وبنحتفظ بالأغلى في متغيرين.",
      solCode: `prices = {"كشكول": 25, "قلم": 10, "شنطة": 120}

top_name, top_price = None, 0
for name, price in prices.items():
    if price > top_price:
        top_name, top_price = name, price

print(f"أغلى منتج: {top_name} بـ {top_price}")`,
      quiz: [
        { q: "user[\"phone\"] لو المفتاح مش موجود بيعمل إيه؟", options: ["بيرجّع None", "بيرمي KeyError", "بيرجّع صفر"], answer: 1, why: "الأقواس المربعة بترمي KeyError؛ استخدم get لو مش متأكد." },
        { q: "set بتفيد إيه؟", options: ["بتحفظ الترتيب", "بتشيل التكرار", "بتحفظ أزواج مفتاح/قيمة"], answer: 1, why: "المجموعة عناصرها فريدة، فأي تكرار بيتشال." }
      ]
    },
    {
      id: "py-7",
      title: "معالجة الأخطاء",
      mins: 8,
      body: [
        "try/except بتمسك الأخطاء بدل ما البرنامج يقف فجأة، وبتخليك تقول للمستخدم إيه اللي حصل.",
        "except Exception as e بتمسك أي خطأ وبتديك رسالته، لكن الأفضل تمسك نوع محدد زي ValueError.",
        "else بيتنفذ لو مفيش خطأ، و finally بيتنفذ في كل الحالات (مفيد لقفل ملف أو اتصال)."
      ],
      code: {
        lang: "python",
        text: `def to_number(text):
    try:
        return int(text)
    except ValueError:
        return None

print(to_number("19"))     # 19
print(to_number("abc"))    # None

try:
    result = 10 / 0
except ZeroDivisionError as error:
    print("مش بنقسم على صفر:", error)

try:
    with open("not-found.txt") as f:
        data = f.read()
except FileNotFoundError:
    print("الملف مش موجود")   # الملف مش موجود`
      },
      exercise: "اكتب دالة بتقرأ رقم من المستخدم وتقسم 100 عليه، وامسك حالتي النص الغلط والقسمة على صفر.",
      solution: "بنمسك الحالتين كل واحدة لوحدها: ValueError للنص اللي مش رقم، وZeroDivisionError للقسمة على صفر.",
      solCode: `def divide():
    text = input("اكتب رقم: ")
    try:
        n = float(text)
        print(100 / n)
    except ValueError:
        print("ده مش رقم")
    except ZeroDivisionError:
        print("مينفعش نقسم على صفر")

divide()`,
      quiz: [
        { q: "finally بيتنفذ إمتى؟", options: ["لو حصل خطأ بس", "في كل الحالات", "لو مفيش خطأ بس"], answer: 1, why: "finally بيتنفذ دايمًا — مناسب لتنظيف الموارد." },
        { q: "int(\"abc\") بيرمي أي خطأ؟", options: ["ValueError", "TypeError", "KeyError"], answer: 0, why: "القيمة مش قابلة للتحويل لرقم، فالنوع ValueError." }
      ]
    },
    {
      id: "py-8",
      title: "الملفات و CSV",
      mins: 9,
      body: [
        "open بتفتح ملف، و with بتقفل الملف تلقائيًا لما تخلص — استخدمها دايمًا.",
        "الوضع w بيكتب من الأول (بيمسح القديم)، و a بيضيف في الآخر، و r بيقرا.",
        "ملفات CSV أسهل طريقة تخزن جدول؛ وحدة csv في بايثون بتقرا وتكتب من غير وجع دماغ."
      ],
      code: {
        lang: "python",
        text: `import csv

rows = [
    {"name": "شاشة", "price": 3000},
    {"name": "كيبورد", "price": 500},
]

with open("products.csv", "w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=["name", "price"])
    writer.writeheader()
    writer.writerows(rows)

total = 0
with open("products.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        total += int(row["price"])

print(total)          # 3500`
      },
      exercise: "اكتب ملف أسعار فيه 3 صفوف، واقراه واطبع المتوسط.",
      solution: "بنكتب الملف الأول بـcsv.writer، وبعدين نقراه بـDictReader ونجمع ونقسم على العدد.",
      solCode: `import csv

rows = [["منتج", "سعر"], ["أ", "10"], ["ب", "20"], ["ج", "30"]]
with open("prices.csv", "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows(rows)

total, count = 0, 0
with open("prices.csv", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        total += float(row["سعر"])
        count += 1

print(f"المتوسط: {total / count}")`,
      quiz: [
        { q: "with open(...) بتعمل إيه زيادة؟", options: ["بتقفل الملف تلقائيًا", "بتضغط الملف", "بترفع الملف على النت"], answer: 0, why: "with بتضمن إغلاق الملف حتى لو حصل خطأ." },
        { q: "الوضع \"a\" معناه إيه؟", options: ["يقرا", "يكتب من الأول", "يضيف في الآخر"], answer: 2, why: "append بيضيف في نهاية الملف من غير ما يمسح اللي فيه." }
      ]
    },
    {
      id: "py-9",
      title: "الوحدات والمكتبات",
      mins: 7,
      body: [
        "الوحدة (module) ملف فيه كود جاهز بتستورده بـ import. بايثون فيها مكتبة قياسية كبيرة: math و random و datetime و json.",
        "المكتبات الخارجية بتتثبت بـ pip install، والأفضل تحطها في بيئة معزولة (venv) عشان متبوظش النظام.",
        "import json و json.dumps/loads بتحوّل بين البيانات البايثونية والنص JSON — أساس أي شغل APIs."
      ],
      code: {
        lang: "python",
        text: `import math
import random
import json

print(math.sqrt(16))          # 4.0
print(math.floor(3.7))        # 3

random.seed(1)
print(random.randint(1, 10))  # رقم ثابت مع نفس الـ seed

data = {"name": "يوسف", "skills": ["بايثون"]}
text = json.dumps(data, ensure_ascii=False)
print(text)                   # {"name": "يوسف", "skills": ["بايثون"]}
print(json.loads(text)["name"])  # يوسف`
      },
      exercise: "استورد random واطبع 3 أرقام عشوائية بين 1 و 50.",
      solution: "random.randint(1, 50) بيرجّع رقم صحيح في المدى، وحلقة range(3) بتكرر 3 مرات.",
      solCode: `import random

for _ in range(3):
    print(random.randint(1, 50))`,
      quiz: [
        { q: "json.dumps بتحوّل إيه؟", options: ["نص لقاموس", "قاموس لنص JSON", "ملف لصورة"], answer: 1, why: "dumps = dump string: من كائن بايثون لنص JSON. loads العكس." },
        { q: "ليه نستخدم venv؟", options: ["عشان مكتبات كل مشروع تبقى معزولة", "عشان الكود يبقى أسرع", "عشان ننشر على النت"], answer: 0, why: "البيئة المعزولة بتمنع تعارض إصدارات المكتبات بين المشاريع." }
      ]
    },
    {
      id: "py-10",
      title: "مشروع: برنامج مصاريف",
      mins: 10,
      body: [
        "هنجمع القوائم والقواميس والدوال والحلقات في برنامج بيضيف مصروف، بيجمع الإجمالي، وبيطبع تقرير بسيط.",
        "لاحظ إننا فصلنا البيانات (قايمة) عن المنطق (دوال) عن العرض (print) — التقسيم ده بيخلي أي إضافة سهلة.",
        "جرّبه وبعدين زوّد ميزة: حذف مصروف بالاسم، أو تصنيف (أكل/مواصلات) مع إجمالي لكل تصنيف."
      ],
      code: {
        lang: "python",
        text: `expenses = []

def add(title, amount, category="عام"):
    if amount <= 0:
        raise ValueError("المبلغ لازم يكون أكبر من صفر")
    expenses.append({"title": title, "amount": amount, "category": category})

def total():
    return sum(item["amount"] for item in expenses)

def by_category():
    result = {}
    for item in expenses:
        result[item["category"]] = result.get(item["category"], 0) + item["amount"]
    return result

add("عيش", 20, "أكل")
add("مواصلات", 15)
add("فراخ", 80, "أكل")

print("الإجمالي:", total())            # الإجمالي: 115
print("أكل:", by_category()["أكل"])    # أكل: 100`
      },
      exercise: "زوّد دالة print_report بتطبع كل مصروف في سطر، وبعدهم الإجمالي، وجرّبها.",
      solution: "print_report بتلف على كل مصروف وتطبعه، وبنجمع في نفس اللحظة، وفي الآخر نطبع الإجمالي.",
      solCode: `def print_report(expenses):
    total = 0
    for e in expenses:
        print(f"{e['name']}: {e['amount']}")
        total += e["amount"]
    print(f"الإجمالي: {total}")

print_report([
    {"name": "مواصلات", "amount": 30},
    {"name": "أكل", "amount": 75},
])`,
      quiz: [
        { q: "sum(item[\"amount\"] for item in expenses) بيعمل إيه؟", options: ["بيجمع مبالغ كل المصاريف", "بيعدّ المصاريف", "بيرتّب المصاريف"], answer: 0, why: "ده generator expression بيمر على العناصر ويجمع قيم amount." },
        { q: "dict.get(key, 0) هنا فايدتها إيه؟", options: ["بترجع صفر لو التصنيف لسه مش موجود", "بتحذف المفتاح", "بترتّب القاموس"], answer: 0, why: "بتمنع KeyError أول مرة يظهر تصنيف جديد." }
      ]
    }
  ]
});

/* بنك أسئلة الامتحان النهائي — مسار أساسيات البرمجة (١٢ سؤال، غير أسئلة الدروس) */
(function () {
  var p = null;
  for (var i = 0; i < window.ACADEMY_PATHS.length; i++) {
    if (window.ACADEMY_PATHS[i].id === "js") p = window.ACADEMY_PATHS[i];
  }
  if (!p) return;
  p.exam = [
    { q: "إيه الفرق الأساسي بين let و const؟",
      options: ["const مينفعش نعيد لها إسناد قيمة بعد التعريف", "let بتشتغل جوه الدوال بس", "const بتخزن أرقام بس", "مفيش فرق خالص"],
      correct: 0,
      why: "const بتربط الاسم بقيمة ثابتة؛ إعادة الإسناد بترمي TypeError. محتوى الكائن نفسه ممكن يتغير." },
    { q: "typeof null بيرجع إيه في جافاسكريبت؟",
      options: ["null", "object", "undefined", "boolean"],
      correct: 1,
      why: "ده سلوك تاريخي في اللغة: typeof null بيرجع \"object\"، عشان كده بنفحص null بـ === null." },
    { q: "ناتج \"5\" + 2 إيه؟",
      options: ["7", "52", "NaN", "خطأ"],
      correct: 1,
      why: "لو أحد الطرفين نص، الجمع بيبقى دمج نصي: \"5\" + 2 = \"52\". الحساب الحقيقي بـ Number(\"5\") + 2." },
    { q: "إيه اللي بترجعه [1, 2, 3].map(n => n * 2)؟",
      options: ["[2, 4, 6]", "6", "[1, 2, 3]", "undefined"],
      correct: 0,
      why: "map بترجّع مصفوفة جديدة بنفس الطول، كل عنصر فيها ناتج الدالة على العنصر الأصلي." },
    { q: "filter بترجّع إيه؟",
      options: ["أول عنصر بيعدّي الشرط", "عدد العناصر اللي عدّت الشرط", "مصفوفة بالعناصر اللي عدّت الشرط", "true أو false"],
      correct: 2,
      why: "filter بترجّع مصفوفة جديدة؛ لو مفيش ولا عنصر عدّى، بترجّع مصفوفة فاضية []." },
    { q: "reduce عشان تجمع مصفوفة أرقام محتاجة إيه؟",
      options: ["دالة تجميع وقيمة ابتدائية", "شرط مقارنة بس", "مصفوفة تانية", "حلقة for جواها"],
      correct: 0,
      why: "reduce(callback, initial) بتمر على العناصر وبتحدّث المجمّع، والقيمة الابتدائية بتمنع أخطاء المصفوفة الفاضية." },
    { q: "إيه الفرق بين == و === ؟",
      options: ["مفيش فرق", "=== بتقارن النوع والقيمة من غير تحويل", "== أسرع دايمًا", "=== بتشتغل مع النصوص بس"],
      correct: 1,
      why: "== بتحوّل النوعين قبل المقارنة (\"5\" == 5 بتطلع true)، أما === فبتقارن النوع والقيمة مع بعض." },
    { q: "try/catch بتمسك أي نوع من الأخطاء؟",
      options: ["أخطاء الكتابة قبل التشغيل", "الأخطاء اللي بتحصل وقت التنفيذ", "أخطاء الشبكة بس", "مفيش أخطاء بتمسكها"],
      correct: 1,
      why: "catch بتمسك الأخطاء اللي بتحصل وقت التشغيل (throw أو استدعاء دالة مش موجودة)؛ أخطاء الصياغة بتظهر قبل التنفيذ." },
    { q: "async/await بتتعامل مع إيه بالأساس؟",
      options: ["Promises", "المصفوفات", "ملفات CSS", "الحلقات بس"],
      correct: 0,
      why: "await بتوقف تنفيذ الدالة async لحد ما الـPromise تتحل، وبترجّع النتيجة أو بترمي الخطأ." },
    { q: "localStorage بتخزن القيم على شكل إيه؟",
      options: ["أرقام كما هي", "نصوص بس", "كائنات جاهزة", "ملفات"],
      correct: 1,
      why: "كل حاجة بتتخزن كنص؛ لو عايز كائن لازم JSON.stringify عند الحفظ وJSON.parse عند القراءة." },
    { q: "حلقة for (let i = 0; i < 3; i++) هتتنفذ كام مرة؟",
      options: ["2", "3", "4", "ما لا نهاية"],
      correct: 1,
      why: "القيم 0 و1 و2 — ثلاث مرات، ولما i تبقى 3 الشرط بيبقى false فالحلقة بتقف." },
    { q: "document.getElementById بترجع إيه لو العنصر مش موجود؟",
      options: ["undefined", "null", "خطأ", "عنصر فاضي"],
      correct: 1,
      why: "بترجّع null؛ لازم تفحص النتيجة قبل ما تستخدمها عشان ما تطلعش Cannot read properties of null." }
  ];
})();
