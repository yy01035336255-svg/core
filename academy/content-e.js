/* محتوى الأكاديمية — الجزء ٥ من ٥: وكلاء الذكاء الاصطناعي + المشاريع العملية */
/* مسار ٩ — بناء وكلاء الذكاء الاصطناعي */
window.ACADEMY_PATHS.push({
  id: "agt",
  icon: "🧠",
  title: "بناء وكلاء الذكاء الاصطناعي",
  desc: "الوكيل = نموذج + أدوات + حلقة. هنا تتعلم تبني وكيل بياخد قرار، ينفّذ أداة، ويراجع النتيجة.",
  lessons: [
    {
      id: "agt-1",
      title: "الوكيل إيه؟ وإيه الفرق عن الشات؟",
      mins: 7,
      body: [
        "الشات بيرد بنص وخلاص. الوكيل بيقدر يعمل حاجة: يقرا ملف، يحسب، يبعت طلب، ويكرر لحد ما المهمة تخلص.",
        "أي وكيل = نموذج (بيقرر) + أدوات (دوال ينفّذها) + حلقة (يكرر: فكر → نفّذ → شوف النتيجة).",
        "أهم مبدأ: الوكيل بيشتغل على خطوات، فلازم يكون فيه حد أقصى للخطوات ووقف واضح، وإلا هيلف على نفسه."
      ],
      code: {
        lang: "python",
        text: `# وكيل بسيط جدًا: بيقرر من كلمات المهمة، وبينفّذ أداة
def tool_calc(expression):
    return eval(expression)   # مثال تعليمي فقط

def tool_echo(text):
    return "قول: " + text

def agent(task, max_steps=3):
    for step in range(1, max_steps + 1):
        if "احسب" in task:
            return tool_calc(task.replace("احسب", "").strip())
        if "قول" in task:
            return tool_echo(task.replace("قول", "").strip())
        return "مش عارف أعمل إيه في: " + task

print(agent("احسب 2 + 3 * 4"))   # 14
print(agent("قول أهلاً"))        # قول: أهلاً`
      },
      exercise: "زوّد أداة تالتة (مثلاً تحوّل النص لحروف كبيرة) وخلّي الوكيل يستخدمها.",
      solution: "الوكيل بياخد قرار «أنهي أداة» بنفسه؛ الشات بيرد نص بس. بنسجّل الأداة الجديدة في جدول الأدوات وبنوصفها للوكيل.",
      solCode: `TOOLS = {
    "time": lambda: "12:00",
    "calc": lambda expr: str(eval(expr)),
    "upper": lambda text: text.upper(),        # الأداة الجديدة
}

def agent(step):
    name = step["tool"]
    if name not in TOOLS:
        return "الأداة مش متاحة"
    return TOOLS[name](**step.get("args", {}))

print(agent({"tool": "upper", "args": {"text": "أكاديمية"}}))`,
      quiz: [
        { q: "إيه الفرق الأساسي بين الوكيل والشات؟", options: ["الوكيل بينفّذ أدوات ويكرر الخطوات", "الوكيل أسرع", "الوكيل بيشتغل أوفلاين"], answer: 0, why: "الوكيل بياخد قرارات وينفّذ أفعال مش بس يرد." },
        { q: "ليه بنحط حد أقصى للخطوات؟", options: ["عشان ما يلفّش للأبد", "عشان الكود يبقى أقصر", "عشان التكلفة صفر"], answer: 0, why: "من غير حد، أي حلقة غلط بتاكل وقت وتكلفة." }
      ]
    },
    {
      id: "agt-2",
      title: "الأدوات (Tools) وتعريفها",
      mins: 8,
      body: [
        "الأداة دالة عادية ليها اسم واضح ومدخلات محددة ووصف — النموذج بيختار الأداة من الوصف.",
        "كل أداة لازم تتحقق من مدخلاتها وترجّع نتيجة أو رسالة خطأ مفهومة، مش ترمي استثناء صامت.",
        "أفضل تصميم: أدوات صغيرة كل واحدة بتعمل حاجة واحدة، مش أداة عملاقة بتعمل كل حاجة."
      ],
      code: {
        lang: "python",
        text: `TOOLS = {}

def tool(name, description):
    def register(fn):
        TOOLS[name] = {"fn": fn, "description": description}
        return fn
    return register

@tool("add", "يجمع رقمين ويرجّع الناتج")
def add(a, b):
    return a + b

@tool("upper", "يحوّل النص لحروف كبيرة")
def upper(text):
    if not isinstance(text, str):
        raise ValueError("المدخل لازم يكون نص")
    return text.upper()

print(list(TOOLS.keys()))          # ['add', 'upper']
print(TOOLS["add"]["description"]) # يجمع رقمين ويرجّع الناتج
print(TOOLS["upper"]["fn"]("hi"))  # HI`
      },
      exercise: "سجّل أداة اسمها words بتعدّ كلمات نص، وجرّبها.",
      solution: "كل أداة ليها اسم ووصف ومدخلات واضحة، والوكيل بيختار من الجدول ده بس.",
      solCode: `TOOLS = {
    "words": {
        "desc": "بتعد كلمات نص",
        "run": lambda text: len(text.split()),
    }
}

print(TOOLS["words"]["run"]("أنا بتعلم بناء الوكلاء"))   # 4`,
      quiz: [
        { q: "النموذج بيختار الأداة على أساس إيه؟", options: ["الوصف والاسم", "طول الكود", "ترتيب التعريف"], answer: 0, why: "الوصف الواضح بيساعد النموذج يختار صح." },
        { q: "ليه الأدوات الصغيرة أفضل؟", options: ["أسهل في الاختبار والتركيب", "أسرع في الكتابة", "بتاخد مساحة أقل"], answer: 0, why: "كل أداة بتعمل حاجة واحدة بوضوح." }
      ]
    },
    {
      id: "agt-3",
      title: "الـ prompt المنظم",
      mins: 8,
      body: [
        "الوكيل محتاج تعليمات واضحة: مين هو، إيه المطلوب، إيه الأدوات المتاحة، وإيه شكل الرد المطلوب.",
        "بنفصل دايمًا بين رسالة النظام (system: القواعد) ورسالة المستخدم (user: المهمة الحالية).",
        "لو عايز رد منظم، اطلب JSON بحدد المفاتيح، وتحقق من الشكل بعد الرد."
      ],
      code: {
        lang: "python",
        text: `SYSTEM = """أنت وكيل تنفيذ مهام.
قواعدك:
1) لو المهمة محتاجة حساب، استخدم أداة add.
2) لو محتاج توضيح، اسأل سؤال واحد بس.
3) ردك لازم يكون JSON فيه: action و args و why.
"""

task = "اجمع 12 و 30"

prompt = SYSTEM + "\\nالمهمة: " + task
print(prompt)
# ... قواعدك ...
# المهمة: اجمع 12 و 30

import json
reply = '{"action": "add", "args": [12, 30], "why": "المهمة فيها جمع رقمين"}'
data = json.loads(reply)
print(data["action"], data["args"])   # add [12, 30]`
      },
      exercise: "عدّل رسالة النظام تمنع الوكيل من أي فعل خارج الأدوات المتاحة، وجرّب prompt جديد.",
      solution: "رسالة النظام بتحدد الحدود: مفيش أدوات غير المسجلة، ومفيش تخمين لو النتيجة مش موجودة.",
      solCode: `SYSTEM = """
انت وكيل بيساعد في المهام.
- استخدم الأدوات المسجلة بس: time, calc, upper.
- لو الأداة المطلوبة مش موجودة، قول «مش متاحة» وما تخترعش نتيجة.
- ما تنفذش أي فعل خارج الأدوات.
"""

print(SYSTEM)`,
      quiz: [
        { q: "رسالة النظام (system) بتحدد إيه؟", options: ["القواعد والسلوك العام", "المهمة الحالية بس", "اسم المستخدم"], answer: 0, why: "الsystem هو الإطار الثابت، والمهمة بتتغير." },
        { q: "ليه نطلب JSON في الرد؟", options: ["عشان نتعامل معاه بكود بسهولة", "عشان يبان أحلى", "عشان أسرع"], answer: 0, why: "الشكل المنظم بيقلل الأخطاء وقت التنفيذ." }
      ]
    },
    {
      id: "agt-4",
      title: "حلقة الوكيل",
      mins: 9,
      body: [
        "الحلقة: خد المهمة → اطلب من النموذج قرار → نفّذ الأداة → رجّع النتيجة للنموذج → كرر لحد ما يقرر إنه خلص.",
        "لازم يكون فيه: حد أقصى للخطوات، سجل لكل خطوة، وحالة توقف واضحة (done أو error).",
        "السجل مهم جدًا للتشخيص: بتشوف الوكيل فكر إيه ونفّذ إيه بالترتيب."
      ],
      code: {
        lang: "python",
        text: `def model(state):
    """نموذج وهمي: بيقرر الخطوة الجاية من الحالة."""
    if state["step"] == 0:
        return {"action": "read", "args": ["notes.txt"]}
    if state["step"] == 1:
        return {"action": "count", "args": [state["last"]]}
    return {"action": "done", "args": [state["last"]]}

def run_agent(task, tools, max_steps=5):
    state = {"step": 0, "last": None, "log": []}
    while state["step"] < max_steps:
        decision = model(state)
        name = decision["action"]
        if name == "done":
            return {"result": decision["args"][0], "log": state["log"]}
        result = tools[name](*decision["args"])
        state["log"].append((name, result))
        state["last"] = result
        state["step"] += 1
    return {"result": None, "log": state["log"], "error": "تجاوز الحد"}

tools = {
    "read": lambda path: "سطر أول\\nسطر تاني",
    "count": lambda text: len(text.splitlines()),
}

print(run_agent("عدّ السطور", tools))
# {'result': 2, 'log': [('read', 'سطر أول\\nسطر تاني'), ('count', 2)]}`
      },
      exercise: "زوّد أداة تالتة في الحلقة، وشوف السجل بيسجلها إزاي.",
      solution: "الحلقة بتكرر: الوكيل يختار أداة ← تنفذ ← النتيجة ترجع للسياق ← يكمل، وكل خطوة بتتسجل.",
      solCode: `def run_loop(plan, tools):
    log = []
    for step in plan:
        result = tools[step["tool"]](**step.get("args", {}))
        log.append(f"{step['tool']} -> {result}")
    return log

tools = {
    "time": lambda: "12:00",
    "calc": lambda expr: str(eval(expr)),
    "upper": lambda text: text.upper(),
}

plan = [
    {"tool": "time"},
    {"tool": "calc", "args": {"expr": "2*21"}},
    {"tool": "upper", "args": {"text": "done"}},
]
print("\\n".join(run_loop(plan, tools)))`,
      quiz: [
        { q: "ترتيب الحلقة الصح إيه؟", options: ["قرار → تنفيذ → نتيجة → تكرار", "تنفيذ → قرار", "تنفيذ كل الأدوات مع بعض"], answer: 0, why: "كل خطوة بتبني على نتيجة اللي قبلها." },
        { q: "ليه السجل مهم؟", options: ["عشان تعرف الوكيل عمل إيه وتصلّح الأخطاء", "عشان يطول", "مش مهم"], answer: 0, why: "بدون سجل، التشخيص بيبقى تخمين." }
      ]
    },
    {
      id: "agt-5",
      title: "الذاكرة والسياق",
      mins: 8,
      body: [
        "النموذج مش بيفتكر تلقائيًا. كل مرة بتبعت له السياق اللي محتاجه: المهمة، نتائج الخطوات السابقة، وملخص طويل المدى.",
        "السياق محدود الحجم، فمتحطش كل حاجة: حط المهم والملخص، وسيب التفاصيل في ملف أو قاعدة بيانات.",
        "الملخص (summary) هو اللي بيخلي المحادثة الطويلة تفضل مفيدة من غير ما تتجاوز الحد."
      ],
      code: {
        lang: "python",
        text: `MAX_ITEMS = 5

class Memory:
    def __init__(self):
        self.items = []
        self.summary = ""

    def add(self, text):
        self.items.append(text)
        if len(self.items) > MAX_ITEMS:
            old = self.items[:-MAX_ITEMS]
            self.summary += " | " + "، ".join(old)
            self.items = self.items[-MAX_ITEMS:]

    def context(self):
        parts = []
        if self.summary:
            parts.append("ملخص: " + self.summary)
        parts.append("آخر خطوات: " + " / ".join(self.items))
        return "\\n".join(parts)

m = Memory()
for i in range(1, 9):
    m.add("خطوة " + str(i))

print(m.context())
# ملخص:  | خطوة 1 | خطوة 2 | خطوة 3
# آخر خطوات: خطوة 4 / خطوة 5 / خطوة 6 / خطوة 7 / خطوة 8`
      },
      exercise: "خلّي الملخص يتقصّر بعد حد معين، وجرّب تضيف 20 خطوة.",
      solution: "الذاكرة لازم تتقصّر: بنحتفظ بآخر N خطوات + ملخص قصير، فالتوكنز متزيدش مع طول الجلسة.",
      solCode: `def trim(history, limit=5):
    if len(history) <= limit:
        return history
    old = history[:-limit]
    summary = f"[ملخص {len(old)} خطوة سابقة]"
    return [summary] + history[-limit:]

history = [f"خطوة {i}" for i in range(1, 21)]
print(len(trim(history)))      # 6
print(trim(history)[0])        # [ملخص 15 خطوة سابقة]`,
      quiz: [
        { q: "النموذج بيفتكر المحادثة لوحده؟", options: ["لأ، لازم تبعت له السياق", "أيوه دايمًا", "أيوه لو دفع"], answer: 0, why: "كل طلب بيبقى مستقل إلا لو بعتله التاريخ." },
        { q: "الملخص بيفيد إيه؟", options: ["بيحافظ على السياق المهم في مساحة أقل", "بيبطّئ الرد", "بيحذف البيانات"], answer: 0, why: "بيقلل حجم السياق وبيحافظ على الجوهر." }
      ]
    },
    {
      id: "agt-6",
      title: "التخطيط وتقسيم المهام",
      mins: 8,
      body: [
        "المهمة الكبيرة بتتقسم لخطوات صغيرة قابلة للتحقق. الوكيل الشاطر بيعمل خطة الأول وبعدين ينفّذها.",
        "كل خطوة ليها: هدف واضح، أداة، ومعيار نجاح. لو خطوة فشلت، تعيدها أو تغيّر الطريقة.",
        "الخطة لازم تكون قابلة للتعديل: لو معلومة جديدة ظهرت، حدّث الخطة بدل ما تكمل غلط."
      ],
      code: {
        lang: "python",
        text: `def make_plan(goal):
    if "تقرير" in goal:
        return [
            {"step": 1, "do": "اقرا البيانات", "tool": "read"},
            {"step": 2, "do": "احسب الإجمالي", "tool": "sum"},
            {"step": 3, "do": "اكتب التقرير", "tool": "write"},
        ]
    return [{"step": 1, "do": "اسأل المستخدم توضيح", "tool": "ask"}]

def run(plan, tools):
    results = []
    for item in plan:
        fn = tools.get(item["tool"])
        if not fn:
            return {"ok": False, "failed_at": item, "results": results}
        results.append({"step": item["step"], "out": fn(item["do"])})
    return {"ok": True, "results": results}

tools = {
    "read": lambda x: "3 صفوف",
    "sum": lambda x: 1200,
    "write": lambda x: "تقرير جاهز",
}

print(run(make_plan("اعمل تقرير مبيعات"), tools))`
      },
      exercise: "ضيف خطوة رابعة للخطة (مراجعة) وأداة ليها، وشوف التنفيذ.",
      solution: "الخطة بقت ٤ خطوات، وكل خطوة ليها أداة مسؤولة — والمراجعة آخر خطوة قبل التسليم.",
      solCode: `plan = [
    {"step": "جمع البيانات", "tool": "fetch"},
    {"step": "تحليل", "tool": "calc"},
    {"step": "كتابة", "tool": "draft"},
    {"step": "مراجعة", "tool": "review"},   # الخطوة الجديدة
]

for p in plan:
    print(f"{p['step']} ← {p['tool']}")`,
      quiz: [
        { q: "ليه بنعمل خطة قبل التنفيذ؟", options: ["عشان كل خطوة تبقى واضحة وقابلة للتحقق", "عشان الكود أطول", "عشان التكلفة"], answer: 0, why: "التخطيط بيقلل الأخطاء وبيخلي الفشل محدود." },
        { q: "لو خطوة فشلت تعمل إيه؟", options: ["تعيدها أو تغيّر الطريقة وتحدّث الخطة", "تكمل عادي", "توقف كل حاجة للأبد"], answer: 0, why: "الوكيل الجيد بيعالج الفشل ويكمّل بخطة معدّلة." }
      ]
    },
    {
      id: "agt-7",
      title: "التحقق من المخرجات",
      mins: 8,
      body: [
        "النموذج ممكن يرجّع JSON ناقص أو أداة مش موجودة أو مدخلات بنوع غلط. لازم تتحقق قبل التنفيذ.",
        "التحقق: المفاتيح المطلوبة موجودة؟ القيم من النوع الصح؟ الأداة مسجّلة؟ الأرقام في المدى المسموح؟",
        "لو التحقق فشل، رجّع الخطأ للنموذج عشان يصحح — مش تنفّذ حاجة مش متأكد منها."
      ],
      code: {
        lang: "python",
        text: `TOOLS = {"add": lambda a, b: a + b, "upper": lambda s: s.upper()}

def validate(decision):
    if not isinstance(decision, dict):
        return "الرد مش كائن"
    for key in ("action", "args"):
        if key not in decision:
            return "ناقص المفتاح: " + key
    if decision["action"] not in TOOLS:
        return "أداة غير معروفة: " + str(decision["action"])
    if not isinstance(decision["args"], list):
        return "args لازم تكون قايمة"
    return None

good = {"action": "add", "args": [2, 3]}
bad = {"action": "delete_all", "args": []}

print(validate(good))   # None
print(validate(bad))    # أداة غير معروفة: delete_all
print(TOOLS[good["action"]](*good["args"]))   # 5`
      },
      exercise: "ضيف تحقق إن args عددها صح لكل أداة، وجرّب رد فيه أرجومنت ناقص.",
      solution: "التحقق قبل التنفيذ: بنفحص عدد ونوع الأرجومنتات، ولو ناقص بنرجّع خطأ واضح بدل ما ننفذ غلط.",
      solCode: `SCHEMA = {
    "calc": ["expr"],
    "upper": ["text"],
}

def validate(name, args):
    need = SCHEMA.get(name)
    if not need:
        return "أداة غير معروفة"
    missing = [k for k in need if k not in args]
    if missing:
        return "أرجومنت ناقص: " + ", ".join(missing)
    return None

print(validate("calc", {}))          # أرجومنت ناقص: expr
print(validate("calc", {"expr": "1+1"}))   # None`,
      quiz: [
        { q: "لو التحقق فشل، تعمل إيه؟", options: ["ترجّع الخطأ للنموذج للتصحيح", "تنفّذ برضه", "تحذف المهمة"], answer: 0, why: "التنفيذ بدون تحقق خطر." },
        { q: "ليه نتحقق من اسم الأداة؟", options: ["عشان نمنع تنفيذ أداة مش موجودة أو غير مسموحة", "عشان السرعة", "عشان الشكل"], answer: 0, why: "قايمة الأدوات المسموحة هي حدود الوكيل." }
      ]
    },
    {
      id: "agt-8",
      title: "الأمان وحدود الوكيل",
      mins: 9,
      body: [
        "الوكيل اللي بينفّذ أفعال محتاج حدود: إيه المسموح، وإيه اللي محتاج موافقة بشرية.",
        "أفعال حساسة (دفع، إرسال رسالة، حذف) لازم تتوقف لحد ما حد يوافق. الأفعال القابلة للرجوع بتتنفذ مباشرة.",
        "كمان: متديش الوكيل مفاتيح كلها، وسجّل كل فعل، وخلي فيه حد أقصى للتكلفة والخطوات."
      ],
      code: {
        lang: "python",
        text: `DANGEROUS = {"pay", "delete", "send_email"}
MAX_COST = 5

def execute(action, args, approve, spent=[0]):
    if spent[0] >= MAX_COST:
        return {"ok": False, "reason": "تجاوز حد التكلفة"}
    if action in DANGEROUS and not approve(action, args):
        return {"ok": False, "reason": "محتاج موافقة بشرية"}
    spent[0] += 1
    return {"ok": True, "action": action, "args": args}

print(execute("read", ["file"], lambda a, b: False))     # ok True
print(execute("pay", [100], lambda a, b: False))         # محتاج موافقة
print(execute("pay", [100], lambda a, b: True))          # ok True`
      },
      exercise: "زوّد أداة خطرة جديدة، وجرّب تنفيذها بدون موافقة.",
      solution: "الأداة الخطرة بتتطلب موافقة صريحة؛ من غيرها الوكيل بيرفض التنفيذ ويسجل المحاولة.",
      solCode: `def dangerous_delete(path, approved=False):
    if not approved:
        return "مرفوض: الأداة دي محتاجة موافقة المستخدم"
    return f"تم حذف {path}"

print(dangerous_delete("/tmp/data"))                 # مرفوض
print(dangerous_delete("/tmp/data", approved=True))  # تم`,
      quiz: [
        { q: "أي فعل لازم موافقة بشرية؟", options: ["الدفع والحذف والإرسال باسم المستخدم", "قراءة ملف", "حساب مجموع"], answer: 0, why: "الأفعال اللي مش سهلة الرجوع بتحتاج موافقة." },
        { q: "ليه بنحط حد تكلفة؟", options: ["عشان الوكيل ما يستهلكش ميزانية بالغلط", "عشان السرعة", "عشان الشكل"], answer: 0, why: "الحلقات الغلط بتاكل توكنز وفلوس." }
      ]
    },
    {
      id: "agt-9",
      title: "التكلفة والسرعة",
      mins: 7,
      body: [
        "كل طلب للنموذج بيكلف توكنز: كل كلمة في السياق والرد بتتعد. السياق الطويل = تكلفة أعلى وأبطأ.",
        "طرق التوفير: ابعت المهم بس، لخّص القديم، خزّن نتائج الأدوات بره السياق، واستخدم موديل أصغر للمهام البسيطة.",
        "قِس دايمًا: عدد الطلبات، متوسط التوكنز، والزمن. اللي مش مقيس مش هيتحسّن."
      ],
      code: {
        lang: "python",
        text: `def tokens(text):
    # تقدير تقريبي: الكلمة ≈ توكن، والعربي حوالي كلمة لكل توكن
    return len(text.split())

system = "أنت وكيل تنفيذ مهام. استخدم الأدوات المتاحة فقط."
history = ["المستخدم: اعمل تقرير", "الوكيل: اقرا الملف", "الملف: 300 صف"]

total = tokens(system) + sum(tokens(h) for h in history)
print("توكنز السياق:", total)   # توكنز السياق: 17

# لو السياق كبر، لخّصه
summary = "المستخدم طلب تقرير، الملف فيه 300 صف"
print("بعد التلخيص:", tokens(system) + tokens(summary))   # 15`
      },
      exercise: "احسب توكنز سياق فيه 10 خطوات، وبعدين لخّصهم في سطر وقارن.",
      solution: "التوكنز بتزيد مع كل خطوة في السياق؛ الملخص بيحل المشكلة لأنه بيستبدل خطوات كتير بسطر واحد.",
      solCode: `def tokens(text):
    return len(text.split())

steps = [f"الخطوة رقم {i} نفذت أداة calc وطلعت نتيجة {i * 7}" for i in range(1, 11)]

full = " ".join(steps)
short = f"تم تنفيذ {len(steps)} خطوات حسابية."

print("قبل:", tokens(full))
print("بعد:", tokens(short))`,
      quiz: [
        { q: "إيه اللي بيكبّر التكلفة؟", options: ["طول السياق والردود", "لون الواجهة", "اسم الأداة"], answer: 0, why: "التوكنز بتتحسب على المدخلات والمخرجات." },
        { q: "إمتى نستخدم موديل أصغر؟", options: ["في المهام البسيطة المتكررة", "في كل حاجة", "أبدًا"], answer: 0, why: "المهام البسيطة مش محتاجة أغلى موديل." }
      ]
    },
    {
      id: "agt-10",
      title: "مشروع: وكيل يجاوب من ملف",
      mins: 10,
      body: [
        "هنبني وكيل صغير بيقرا ملف نصي، بيدور على الكلمات المهمة في السؤال، ويرجّع أحسن سطر مطابق.",
        "ده أبسط شكل من «الجاوب من مستنداتك» (RAG): بحث في المحتوى + رد من النتيجة، من غير أي مكتبة.",
        "بعد ما يشتغل، جرّب تحط ملف أسئلة وأجوبة حقيقي، وزوّد درجة تشابه أحسن."
      ],
      code: {
        lang: "python",
        text: `DOC = """سياسة الاسترجاع: خلال 14 يوم من الشراء.
الشحن: 3 أيام عمل داخل المدينة.
الدفع: كاش أو تحويل بنكي.
الضمان: سنة على الأجهزة.
"""

def search(question, doc):
    words = [w for w in question.replace("؟", "").split() if len(w) > 2]
    best_line, best_score = "", 0
    for line in doc.strip().splitlines():
        score = sum(1 for w in words if w in line)
        if score > best_score:
            best_line, best_score = line, score
    return best_line if best_score else "مش لاقي إجابة في المستند"

print(search("الشحن كام يوم؟", DOC))       # الشحن: 3 أيام عمل داخل المدينة.
print(search("الضمان قد إيه؟", DOC))       # الضمان: سنة على الأجهزة.
print(search("الراتب كام؟", DOC))          # مش لاقي إجابة في المستند`
      },
      exercise: "ضيف 3 أسطر جديدة للمستند، وجرّب 5 أسئلة، وشوف إمتى بيرجع «مش لاقي».",
      solution: "الوكيل بيرجع «مش لاقي» لما مفيش سطر فيه كلمات السؤال؛ مع ٣ أسطر جديدة، أسئلة جديدة بقت بتلاقي إجابة.",
      solCode: `doc = [
    "الأكاديمية فيها ١٠ مسارات.",
    "مسار أساسيات البرمجة بيبدأ بجافاسكريبت.",
    "الشهادة بتفتح بعد كل الدروس والاختبارات.",
    "الموقع شغال أوفلاين بعد أول زيارة.",
    "التطبيق متاح كـAPK للأندرويد.",
    "سطح المكتب بينزل لويندوز ولينكس وماك.",
]

def ask(q):
    words = set(q.split())
    hits = [line for line in doc if words & set(line.split())]
    return hits[0] if hits else "مش لاقي"

print(ask("الشهادة بتفتح امتى"))
print(ask("فيه تطبيق أندرويد"))`,
      quiz: [
        { q: "الوكيل ده بيعتمد على إيه في البحث؟", options: ["تطابق كلمات السؤال مع أسطر المستند", "فهم كامل للمعنى", "الإنترنت"], answer: 0, why: "ده بحث بسيط بالكلمات، مش نموذج لغوي." },
        { q: "ليه بيرجع «مش لاقي إجابة»؟", options: ["عشان ما يخترعش إجابة", "عشان الملف كبير", "عشان البطء"], answer: 0, why: "الأفضل يقول مش عارف بدل معلومة غلط." }
      ]
    }
  ]
});
/* مسار ١٠ — المشاريع العملية */
window.ACADEMY_PATHS.push({
  id: "prj",
  icon: "🚀",
  title: "المشاريع العملية",
  desc: "٧ مشاريع صغيرة كاملة من الفكرة للنشر — كل مشروع بيكمّل اللي قبله في بناء مهاراتك.",
  lessons: [
    {
      id: "prj-1",
      title: "اختار المشروع وقسّمه",
      mins: 7,
      body: [
        "أفضل مشروع هو اللي بتحتاجه انت. عايز تتبع مصاريفك؟ اعمل تطبيق مصاريف. عايز تعرض شغلك؟ اعمل صفحة.",
        "قسّم المشروع لـ MVP: أصغر نسخة شغالة بتعمل الفايدة الأساسية، من غير أي رفاهية.",
        "اكتب 3 حاجات بس للنسخة الأولى، وحدد «خلصت» إمتى — قبل ما تفتح المحرر."
      ],
      code: {
        lang: "python",
        text: `project = {
    "name": "تطبيق مصاريفي",
    "why": "أعرف فلوسي رايحة فين كل شهر",
    "mvp": [
        "أضيف مصروف (اسم + مبلغ)",
        "أشوف الإجمالي",
        "أمسح آخر مصروف",
    ],
    "later": ["تصنيفات", "رسوم بيانية", "تصدير CSV"],
    "done_when": "أقدر أسجل 5 مصاريف وأشوف الإجمالي صح",
}

print(project["name"])
for i, item in enumerate(project["mvp"], start=1):
    print(i, "-", item)
print("خلصت لما:", project["done_when"])`
      },
      exercise: "اكتب خطة مشروعك انت: الاسم، ليه، 3 حاجات MVP، ومعيار الإنجاز.",
      solution: "الخطة بتحدد المشكلة والمستخدم وأصغر نسخة تنفع (MVP) وإزاي تعرف إنك خلصت.",
      solCode: `الاسم: متتبع مصاريف بسيط
ليه: أعرف فلوسي رايحة فين من غير إكسل
MVP: ١) إضافة مصروف  ٢) قايمة مصاريف  ٣) إجمالي الشهر
معيار الإنجاز: أسجل ١٠ مصاريف وأشوف الإجمالي صح على الموبايل`,
      quiz: [
        { q: "MVP معناه إيه؟", options: ["أصغر نسخة شغالة بتعمل الفايدة الأساسية", "أكبر نسخة كاملة", "نسخة تجريبية بدون كود"], answer: 0, why: "الهدف توصل لحاجة شغالة بسرعة وتطوّرها." },
        { q: "ليه بنحدد «خلصت إمتى»؟", options: ["عشان المشروع ما يفضلش مفتوح للأبد", "عشان الكود يبقى أطول", "عشان السرعة"], answer: 0, why: "معيار واضح بيخليك تعرف تقف وتراجع." }
      ]
    },
    {
      id: "prj-2",
      title: "مشروع ١: آلة حاسبة",
      mins: 9,
      body: [
        "هنبني آلة حاسبة بسيطة في صفحة واحدة: أرقام وعمليات ونتيجة.",
        "الفكرة التقنية: زراير بتضيف للشاشة، و eval بحساب آمن نسبيًا — وفي الحقيقي بنكتب محلّل بسيط بدل eval.",
        "جرّب تقسم على صفر، وتشوف إزاي الكود بيتعامل مع الحالة دي."
      ],
      code: {
        lang: "html",
        text: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>آلة حاسبة</title>
  <style>
    body { font-family: Tahoma, sans-serif; display: grid; place-items: center; min-height: 100vh; background: #f6f5f2; }
    .calc { background: #fff; border: 1px solid #e6e3dd; border-radius: 16px; padding: 16px; width: 280px; }
    #screen { width: 100%; font-size: 24px; padding: 12px; text-align: left; direction: ltr;
              border: 1px solid #e6e3dd; border-radius: 10px; margin-bottom: 10px; box-sizing: border-box; }
    .keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    button { padding: 14px 0; font-size: 18px; border: 0; border-radius: 10px; background: #e7f1ef; color: #0f6b5c; }
    .op { background: #0f6b5c; color: #fff; }
  </style>
</head>
<body>
  <div class="calc">
    <input id="screen" value="" readonly>
    <div class="keys">
      <button data-k="7">7</button><button data-k="8">8</button><button data-k="9">9</button><button class="op" data-k="/">÷</button>
      <button data-k="4">4</button><button data-k="5">5</button><button data-k="6">6</button><button class="op" data-k="*">×</button>
      <button data-k="1">1</button><button data-k="2">2</button><button data-k="3">3</button><button class="op" data-k="-">−</button>
      <button data-k="0">0</button><button data-k=".">.</button><button class="op" data-k="=">=</button><button class="op" data-k="+">+</button>
      <button data-k="C" style="grid-column: span 4">مسح</button>
    </div>
  </div>

  <script>
    const screen = document.getElementById("screen");

    document.querySelectorAll("[data-k]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.k;
        if (key === "C") { screen.value = ""; return; }
        if (key === "=") {
          try {
            screen.value = String(eval(screen.value));
          } catch (e) {
            screen.value = "خطأ";
          }
          return;
        }
        screen.value += key;
      });
    });
  </script>
</body>
</html>`
      },
      exercise: "ضيف زر لمسح آخر رقم (backspace)، وجرّب قسمة على صفر.",
      solution: "بنمسح آخر رقم من النص، وبنمنع القسمة على صفر برسالة بدل Infinity.",
      solCode: `function backspace(display) {
  return display.length > 1 ? display.slice(0, -1) : "0";
}

function divide(a, b) {
  if (Number(b) === 0) return "مش بنقسم على صفر";
  return String(a / b);
}

console.log(backspace("123"));   // 12
console.log(divide(10, 0));      // مش بنقسم على صفر`,
      quiz: [
        { q: "ليه eval محتاج حذر؟", options: ["لأنه بينفّذ أي كود يتحط فيه", "لأنه بطيء", "لأنه مش بيدعم الأرقام"], answer: 0, why: "لو المدخل من مستخدم، ممكن يتنفذ كود خطر." },
        { q: "زر C بيعمل إيه في المثال؟", options: ["بيمسح الشاشة", "بينسخ النتيجة", "بيقفل الصفحة"], answer: 0, why: "بيصفّر قيمة الشاشة." }
      ]
    },
    {
      id: "prj-3",
      title: "مشروع ٢: قايمة مهام بتخزين",
      mins: 10,
      body: [
        "قايمة مهام كاملة: إضافة، تعليم كخلصت، حذف، والتخزين في localStorage عشان تفضل بعد القفل.",
        "التصميم: البيانات في مصفوفة، وكل تعديل بينادي save ثم render — نمط بسيط وقوي.",
        "ده المشروع اللي هتستخدمه فعليًا كل يوم، فخليه سريع وبسيط."
      ],
      code: {
        lang: "html",
        text: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>المهام</title>
  <style>
    body { font-family: Tahoma, sans-serif; background: #f6f5f2; margin: 0; padding: 16px; }
    .row { display: flex; gap: 8px; margin-bottom: 12px; }
    input { flex: 1; padding: 12px; border: 1px solid #e6e3dd; border-radius: 10px; font-size: 16px; }
    button { padding: 12px 16px; border: 0; border-radius: 10px; background: #0f6b5c; color: #fff; font-size: 16px; }
    li { background: #fff; border: 1px solid #e6e3dd; border-radius: 10px; padding: 12px;
         margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
    li.done span { text-decoration: line-through; color: #999; }
    .del { background: #fdeceb; color: #a3271f; }
  </style>
</head>
<body>
  <h1>المهام</h1>
  <div class="row">
    <input id="title" placeholder="مهمة جديدة">
    <button id="add" type="button">ضيف</button>
  </div>
  <ul id="list" style="padding:0;list-style:none"></ul>

  <script>
    const KEY = "tasks.v1";
    const list = document.getElementById("list");
    const input = document.getElementById("title");

    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
    const save = (t) => localStorage.setItem(KEY, JSON.stringify(t));

    function render() {
      list.innerHTML = "";
      load().forEach((task) => {
        const li = document.createElement("li");
        if (task.done) li.className = "done";
        const span = document.createElement("span");
        span.textContent = task.title;
        span.addEventListener("click", () => toggle(task.id));
        const del = document.createElement("button");
        del.className = "del";
        del.textContent = "حذف";
        del.addEventListener("click", () => remove(task.id));
        li.append(span, del);
        list.appendChild(li);
      });
    }

    function toggle(id) {
      save(load().map((t) => t.id === id ? { ...t, done: !t.done } : t));
      render();
    }
    function remove(id) {
      save(load().filter((t) => t.id !== id));
      render();
    }

    document.getElementById("add").addEventListener("click", () => {
      const title = input.value.trim();
      if (!title) return;
      save(load().concat({ id: Date.now(), title, done: false }));
      input.value = "";
      render();
    });

    render();
  </script>
</body>
</html>`
      },
      exercise: "ضيف عدّاد «فاضل كام مهمة» فوق القايمة، ويتحدث مع كل تعديل.",
      solution: "بنحسب الفاضل = الطول − عدد المخلصين، وبنعيد الحساب في كل إضافة أو حذف أو تعليم.",
      solCode: `function render() {
  const left = tasks.filter((t) => !t.done).length;
  document.getElementById("left").textContent = \`فاضل \${left} مهمة\`;
  document.getElementById("list").innerHTML = tasks
    .map((t) => \`<li>\${t.done ? "✓ " : ""}\${t.title}</li>\`)
    .join("");
}`,
      quiz: [
        { q: "ليه بنعمل render بعد كل تعديل؟", options: ["عشان الشاشة تطابق البيانات", "عشان الكود يبقى أطول", "عشان الكاش"], answer: 0, why: "الواجهة لازم تعكس الحالة الحالية." },
        { q: "Date.now() مستخدم هنا ليه؟", options: ["لتوليد معرف فريد لكل مهمة", "لحساب الوقت", "للترتيب"], answer: 0, why: "معرف فريد بيميز المهمة في التعديل والحذف." }
      ]
    },
    {
      id: "prj-4",
      title: "مشروع ٣: مولّد كلمات سر",
      mins: 8,
      body: [
        "أداة صغيرة بتولّد كلمة سر قوية بطول تختاره، باستخدام secrets (المخصص للأمان) مش random العادي.",
        "بنشيل الحروف المتشابهة (l و 1 و O و 0) عشان الكلمة تبقى سهلة القراءة وصعبة التخمين.",
        "بعد التوليد، احفظها في مدير كلمات — مش في ملف نصي على الجهاز."
      ],
      code: {
        lang: "python",
        text: `import secrets
import string

def make_password(length=16, symbols=True):
    alphabet = string.ascii_letters + string.digits
    if symbols:
        alphabet += "!@#$%^&*"
    # شيل الحروف المتشابهة
    for ch in "l1IO0":
        alphabet = alphabet.replace(ch, "")
    return "".join(secrets.choice(alphabet) for _ in range(length))

print(len(make_password()))        # 16
print(len(make_password(24)))      # 24
p = make_password(20)
print(any(c.isdigit() for c in p)) # True (غالبًا)`
      },
      exercise: "زوّد خيار «بدون رموز» عشان كلمات السر اللي بعض المواقع بترفضها.",
      solution: "بنشيل الرموز من مجموعة الحروف، وبنجبر طول كلمة السر يبقى مناسب.",
      solCode: `const LETTERS = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const WITH_SYMBOLS = LETTERS + "!@#$%^&*";

function generate(len = 14, symbols = true) {
  const pool = symbols ? WITH_SYMBOLS : LETTERS;
  let out = "";
  for (let i = 0; i < len; i++) {
    out += pool[Math.floor(Math.random() * pool.length)];
  }
  return out;
}

console.log(generate(14, false));   // بدون رموز`,
      quiz: [
        { q: "ليه secrets مش random؟", options: ["لأنه مخصص للاستخدام الأمني", "لأنه أسرع", "لأنه بيطلع أرقام بس"], answer: 0, why: "random مش آمن تشفيريًا؛ secrets مصمم للأمان." },
        { q: "ليه بنشيل l و 1 و O و 0؟", options: ["عشان اللبس وقت الكتابة", "عشان الكلمة تبقى أقصر", "عشان السرعة"], answer: 0, why: "الحروف المتشابهة بتخلي النسخ اليدوي غلط." }
      ]
    },
    {
      id: "prj-5",
      title: "مشروع ٤: تقرير من ملف CSV",
      mins: 9,
      body: [
        "سكربت بياخد ملف CSV مبيعات ويطلع تقرير: الإجمالي، أعلى منتج، ومتوسط الطلب.",
        "ده أول سكربت «شغل حقيقي»: بتشغّله كل شهر وبيوفر عليك ساعة على إكسل.",
        "خلّي المدخل من سطر الأوامر (sys.argv) عشان تقدر تشغّله على أي ملف."
      ],
      code: {
        lang: "python",
        text: `import csv
import sys

def build_report(path):
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    if not rows:
        return "الملف فاضي"

    total = 0
    by_product = {}
    for r in rows:
        amount = float(r["qty"]) * float(r["price"])
        total += amount
        by_product[r["product"]] = by_product.get(r["product"], 0) + amount

    top = max(by_product.items(), key=lambda kv: kv[1])
    avg = total / len(rows)

    return (
        "تقرير المبيعات\\n"
        "- عدد الصفوف: " + str(len(rows)) + "\\n"
        "- الإجمالي: " + str(round(total, 1)) + "\\n"
        "- متوسط الصف: " + str(round(avg, 1)) + "\\n"
        "- أعلى منتج: " + top[0] + " بـ " + str(round(top[1], 1))
    )

# الاستخدام: python report.py sales.csv
if len(sys.argv) > 1:
    print(build_report(sys.argv[1]))
else:
    print("اكتب مسار الملف: python report.py sales.csv")`
      },
      exercise: "اعمل ملف CSV تجريبي وشغّل السكربت عليه، وتأكد من الأرقام بإيدك.",
      solution: "السكربت بيقرا الصفوف ويجمع ويقسم، وبنراجع الأرقام بإيدك قبل ما تعتمد التقرير.",
      solCode: `import csv

total = 0
count = 0
with open("sales.csv", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        total += float(row["amount"])
        count += 1

print(f"عدد الطلبات: {count}")
print(f"الإجمالي: {total}")
print(f"المتوسط: {total / count:.2f}")`,
      quiz: [
        { q: "sys.argv بتحتوي إيه؟", options: ["وسائط سطر الأوامر", "ملفات المشروع", "متغيرات البيئة"], answer: 0, why: "argv[0] اسم السكربت، والباقي الوسائط." },
        { q: "ليه بنستخدم DictReader؟", options: ["عشان نوصل للأعمدة بالاسم", "عشان أسرع", "عشان يقرا الصور"], answer: 0, why: "كل صف بيبقى قاموس بمفاتيح = أسماء الأعمدة." }
      ]
    },
    {
      id: "prj-6",
      title: "مشروع ٥: صفحة هبوط",
      mins: 9,
      body: [
        "صفحة هبوط بتبيع فكرة واحدة: عنوان واضح، فايدة، دليل، وزر واحد للفعل.",
        "قاعدة: زائر واحد، هدف واحد، زر واحد. أي حاجة تانية بتشتت.",
        "خلّيها سريعة: صور خفيفة، خط واحد، وبدون مكتبات ضخمة.",
        "اختبر الصفحة على الموبايل الأول: ٩٠٪ من الزوار هيشوفوها من التليفون، ولو الزر صغير أو بعيد عن الإيد، كل مجهودك يضيع."
      ],
      code: {
        lang: "html",
        text: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>مستر يوسف — أدوات بالعربي</title>
  <style>
    body { margin: 0; font-family: Tahoma, sans-serif; background: #f6f5f2; color: #1c1c1e; line-height: 1.9; }
    .wrap { max-width: 720px; margin: 0 auto; padding: 48px 20px; }
    h1 { font-size: clamp(26px, 6vw, 40px); margin: 0 0 12px; }
    .lead { color: #6b6b70; font-size: 18px; margin-bottom: 24px; }
    .cta { display: inline-block; background: #0f6b5c; color: #fff; text-decoration: none;
           padding: 14px 26px; border-radius: 12px; font-weight: 700; }
    .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin-top: 32px; }
    .card { background: #fff; border: 1px solid #e6e3dd; border-radius: 14px; padding: 16px; }
    footer { color: #6b6b70; font-size: 13px; padding: 24px 0; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>أدوات بسيطة تشتغل من موبايلك</h1>
    <p class="lead">أكاديمية ولوحة تحكم بالعربي: تتعلم، تبني، وتنشر — من غير تعقيد.</p>
    <a class="cta" href="#start">ابدأ دلوقتي</a>

    <div class="grid">
      <div class="card"><strong>مسارات تعليمية</strong><br>خطوة بخطوة بالعربي</div>
      <div class="card"><strong>مشاريع عملية</strong><br>كل درس بمشروع</div>
      <div class="card"><strong>من الموبايل</strong><br>شغال على أي شاشة</div>
    </div>

    <footer>© 2026 مستر يوسف</footer>
  </div>
</body>
</html>`
      },
      exercise: "غيّر العنوان والزر لخدمة عندك انت، وخلّي كل الكلام عن فايدة واحدة.",
      solution: "فايدة واحدة بس في العنوان، وزرار واحد بيفعلها — كل الزيادة بتشتت.",
      solCode: `<section class="hero">
  <h1>سجّل مصاريفك في ١٠ ثواني</h1>
  <p>بدون حساب ولا تحميل — يفتح من المتصفح ويحفظ على جهازك.</p>
  <a class="btn" href="#/app">ابدأ مجانًا</a>
</section>`,
      quiz: [
        { q: "قاعدة صفحة الهبوط؟", options: ["هدف واحد وزر واحد", "أكبر عدد أزرار", "أكبر عدد صور"], answer: 0, why: "التشتيت بيقلل التحويل." },
        { q: "ليه بنقلل الصور والمكتبات؟", options: ["عشان الصفحة تفتح بسرعة على الموبايل", "عشان الشكل", "مفيش سبب"], answer: 0, why: "السرعة بتأثر على التجربة والتحويل." }
      ]
    },
    {
      id: "prj-7",
      title: "مشروع ٦: بيانات من ملف JSON",
      mins: 9,
      body: [
        "مشروع بلا سيرفر: صفحة بتقرا ملف JSON وتعمل منه جدول بحث — نمط مفيد جدًا للمحتوى الثابت.",
        "fetch('data.json') بترجّع الملف، وبنبني الصفوف بكود، وفيه مربع بحث بيفلتر فورًا.",
        "ده أساس أي كتالوج صغير: منتجات، دروس، أسئلة شائعة."
      ],
      code: {
        lang: "javascript",
        text: `// data.json
// [{"name":"شاشة","price":3000},{"name":"كيبورد","price":500}]

async function loadItems() {
  const res = await fetch("data.json");
  if (!res.ok) throw new Error("مش قادر أقرا الملف");
  return res.json();
}

function render(items, term) {
  const list = document.getElementById("list");
  const filtered = items.filter((item) => item.name.includes(term));
  list.innerHTML = "";
  filtered.forEach((item) => {
    const row = document.createElement("div");
    row.className = "row";
    row.textContent = item.name + " — " + item.price + " جنيه";
    list.appendChild(row);
  });
}

async function main() {
  try {
    const items = await loadItems();
    const search = document.getElementById("search");
    render(items, "");
    search.addEventListener("input", () => render(items, search.value.trim()));
  } catch (e) {
    document.getElementById("list").textContent = e.message;
  }
}

main();`
      },
      exercise: "اعمل data.json فيه 5 عناصر، وصفحة فيها مربع بحث، وجرّب البحث بالعربي.",
      solution: "بنحمّل الـJSON مرة، وكل كتابة في مربع البحث بتفلتر بالعنوان — البحث بالعربي شغال عادي.",
      solCode: `const res = await fetch("data.json");
const items = await res.json();

document.getElementById("q").addEventListener("input", (e) => {
  const q = e.target.value.trim();
  const found = items.filter((it) => it.title.includes(q));
  document.getElementById("out").innerHTML = found.map((it) => \`<li>\${it.title}</li>\`).join("");
});`,
      quiz: [
        { q: "fetch بيشتغل على file:// من غير سيرفر؟", options: ["غالبًا لأ، محتاج سيرفر أو GitHub Pages", "أيوه دايمًا", "على الآيفون بس"], answer: 0, why: "قيود الأمان بتمنع قراءة الملفات المحلية." },
        { q: "ليه نفلتر في المتصفح بدل السيرفر؟", options: ["أسرع لبيانات صغيرة ومفيش تكلفة سيرفر", "أأمن دايمًا", "أسهل في الكتابة"], answer: 0, why: "مع بيانات صغيرة، الفلترة المحلية كافية وسريعة." }
      ]
    },
    {
      id: "prj-8",
      title: "مشروع ٧: سكربت أتمتة ملفات",
      mins: 9,
      body: [
        "سكربت بيرتّب فولدر: بينقل كل صورة لمجلد صور، وكل PDF لمجلد مستندات — مرة واحدة وكل مرة تحتاجه.",
        "بنستخدم pathlib و shutil، وبنطبع تقرير بكل حركة عشان تعرف حصل إيه.",
        "درب عليه في فولدر تجريبي الأول، ومتشتغلش على فولدر فيه ملفات مهمة من غير نسخة احتياطية."
      ],
      code: {
        lang: "python",
        text: `from pathlib import Path
import shutil

RULES = {
    ".jpg": "صور",
    ".png": "صور",
    ".pdf": "مستندات",
    ".csv": "بيانات",
}

def organize(folder):
    base = Path(folder)
    moved = []
    for file in base.iterdir():
        if not file.is_file():
            continue
        target_name = RULES.get(file.suffix.lower())
        if not target_name:
            continue
        target_dir = base / target_name
        target_dir.mkdir(exist_ok=True)
        shutil.move(str(file), str(target_dir / file.name))
        moved.append((file.name, target_name))
    return moved

# مثال تجريبي:
import os
os.makedirs("demo", exist_ok=True)
Path("demo/photo.jpg").write_text("x")
Path("demo/report.pdf").write_text("x")

print(organize("demo"))   # [('photo.jpg', 'صور'), ('report.pdf', 'مستندات')]
print(sorted(p.name for p in Path("demo").iterdir()))   # ['صور', 'مستندات']`
      },
      exercise: "زوّد قاعدة لملفات .txt تنقلها لمجلد «ملاحظات»، وجرّب على فولدر تجريبي.",
      solution: "بنضيف قاعدة .txt لمجلد «ملاحظات»، والترتيب مهم: القاعدة الأخص تتكتب الأول.",
      solCode: `import shutil, os

RULES = [
    (".txt", "ملاحظات"),
    (".jpg", "صور"),
    (".pdf", "مستندات"),
]

os.makedirs("ملاحظات", exist_ok=True)

for name in os.listdir("inbox"):
    for ext, folder in RULES:
        if name.endswith(ext):
            os.makedirs(folder, exist_ok=True)
            shutil.move(os.path.join("inbox", name), os.path.join(folder, name))
            break`,
      quiz: [
        { q: "ليه نجرب على فولدر تجريبي الأول؟", options: ["عشان ما نضيّعش ملفات مهمة بالغلط", "عشان أسرع", "عشان المساحة"], answer: 0, why: "أي سكربت بيتعامل مع الملفات محتاج تجربة آمنة." },
        { q: "suffix.lower() بتفيد إيه؟", options: ["بتوحّد حالة الامتداد (.JPG و.jpg)", "بتحذف الامتداد", "بتغيّر الملف"], answer: 0, why: "الامتدادات ممكن تيجي بحالات مختلفة." }
      ]
    },
    {
      id: "prj-9",
      title: "اختبار المشروع قبل النشر",
      mins: 8,
      body: [
        "قبل ما تقول «خلصت»، اختبر: الحالة العادية، الحالة الفاضية، والمدخلات الغلط.",
        "اكتب قايمة اختبارات صغيرة (3-7 حالات) وجرّبها بإيدك أو بكود — التكرار بيكشف الأخطاء.",
        "أي خطأ لقيته، اكتبه واصلحه وأعيد الاختبار. ده اللي بيفرق بين مشروع تجريبي ومشروع شغال."
      ],
      code: {
        lang: "python",
        text: `def add_task(tasks, title):
    if not title or not title.strip():
        raise ValueError("العنوان فاضي")
    return tasks + [{"title": title.strip(), "done": False}]

cases = [
    ("مهمة عادية", "مذاكرة", 1),
    ("عنوان بمسافات", "   تمرين  ", 1),
    ("عنوان فاضي", "", 0),
    ("مسافات بس", "   ", 0),
]

passed = 0
for name, title, expected in cases:
    try:
        result = add_task([], title)
        got = len(result)
    except ValueError:
        got = 0
    ok = got == expected
    passed += 1 if ok else 0
    print(("✓" if ok else "✗"), name)

print("نجح", passed, "من", len(cases))   # نجح 4 من 4`
      },
      exercise: "اكتب 3 حالات اختبار لدالة عندك في مشروعك، وشوف هتعدّي ولا لأ.",
      solution: "ثلاث حالات: مدخل عادي، مدخل حدّي، ومدخل غلط — لو التلاتة عدّوا يبقى الدالة جاهزة.",
      solCode: `function area(w, h) {
  if (w <= 0 || h <= 0) throw new Error("أبعاد غير صالحة");
  return w * h;
}

const cases = [
  { name: "عادي", run: () => area(2, 3), expect: 6 },
  { name: "حدّي", run: () => area(1, 1), expect: 1 },
  { name: "غلط", run: () => { try { area(0, 5); return "ما رماش"; } catch (e) { return "رمى"; } }, expect: "رمى" },
];

for (const c of cases) {
  const got = c.run();
  console.log(got === c.expect ? "PASS" : "FAIL", c.name, got);
}`,
      quiz: [
        { q: "إيه أهم حالة اختبار بتتنسى؟", options: ["المدخل الفاضي أو الغلط", "الحالة العادية", "أكبر بيانات"], answer: 0, why: "المدخلات الغلط هي اللي بتكسر التطبيق." },
        { q: "ليه نعيد الاختبار بعد كل تعديل؟", options: ["عشان التأكد إن التعديل ما كسرش حاجة قديمة", "عشان الوقت", "مش لازم"], answer: 0, why: "التعديل ممكن يكسر وظيفة كانت شغالة." }
      ]
    },
    {
      id: "prj-10",
      title: "النشر والعرض",
      mins: 8,
      body: [
        "المشروع اللي محدش شايفه مش موجود. انشره على GitHub Pages وخد لينك.",
        "اكتب وصف قصير: المشكلة، الحل، والتقنية — ده اللي بتقوله لأي حد يسألك.",
        "بعد النشر: راقب الأخطاء، وحدّث بانتظام، وسجّل كل إصدار برقم عشان تعرف ترجع لو احتجت."
      ],
      code: {
        lang: "bash",
        text: `# ١) جهّز الملفات
#    index.html · style.css · app.js · README.md

# ٢) ارفع على GitHub
git init
git add .
git commit -m "نسخة أولى شغالة"
git branch -M main
git remote add origin https://github.com/USERNAME/REPO.git
git push -u origin main

# ٣) Settings → Pages → Branch: main / (root) → Save

# ٤) اللينك النهائي
#    https://USERNAME.github.io/REPO/`
      },
      exercise: "انشر مشروع من المشاريع اللي بنيتها، وابعت اللينك لحد يجرّبه ويديك رأيه.",
      solution: "بننشر على GitHub Pages وبنبعت اللينك لحد يجربه على موبايله — رأي مستخدم واحد بيساوي عشر تعديلات.",
      solCode: `git add .
git commit -m "نسخة جاهزة للعرض"
git push

# Settings ← Pages ← main / root
# اللينك: https://USER.github.io/REPO/
# ابعت اللينك لحد + اسأله: عرفت تعمل إيه من غير شرح؟`,
      quiz: [
        { q: "إيه أول حاجة تقولها في وصف المشروع؟", options: ["المشكلة اللي بيحلها", "عدد الملفات", "اسم المكتبة"], answer: 0, why: "القيمة بتوصل أسرع من التقنية." },
        { q: "ليه رقم إصدار لكل نشر؟", options: ["عشان تعرف أي نسخة شغالة وترجع لو احتجت", "عشان الشكل", "مش مهم"], answer: 0, why: "الإصدارات بتنظّم التحديث والرجوع." }
      ]
    }
  ]
});
