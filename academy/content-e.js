/* محتوى الأكاديمية — الجزء ٥ من ٥: وكلاء الذكاء الاصطناعي + المشاريع العملية */
/* مسار ٩ — بناء وكلاء الذكاء الاصطناعي */
window.ACADEMY_PATHS.push({
  "id": "agt",
  "icon": "🧠",
  "title": "بناء وكلاء الذكاء الاصطناعي",
  "desc": "الوكيل = نموذج + أدوات + حلقة. هنا تتعلم تبني وكيل بياخد قرار، ينفّذ أداة، ويراجع النتيجة.",
  "lessons": [
    {
      "id": "agt-1",
      "title": "الوكيل إيه؟ وإيه الفرق عن الشات؟",
      "mins": 7,
      "body": [
        "الشات بيرد بنص وخلاص. الوكيل بيقدر يعمل حاجة: يقرا ملف، يحسب، يبعت طلب، ويكرر لحد ما المهمة تخلص.",
        "أي وكيل = نموذج (بيقرر) + أدوات (دوال ينفّذها) + حلقة (يكرر: فكر → نفّذ → شوف النتيجة).",
        "أهم مبدأ: الوكيل بيشتغل على خطوات، فلازم يكون فيه حد أقصى للخطوات ووقف واضح، وإلا هيلف على نفسه."
      ],
      "code": {
        "lang": "python",
        "text": "# وكيل بسيط جدًا: بيقرر من كلمات المهمة، وبينفّذ أداة\ndef tool_calc(expression):\n    return eval(expression)   # مثال تعليمي فقط\n\ndef tool_echo(text):\n    return \"قول: \" + text\n\ndef agent(task, max_steps=3):\n    for step in range(1, max_steps + 1):\n        if \"احسب\" in task:\n            return tool_calc(task.replace(\"احسب\", \"\").strip())\n        if \"قول\" in task:\n            return tool_echo(task.replace(\"قول\", \"\").strip())\n        return \"مش عارف أعمل إيه في: \" + task\n\nprint(agent(\"احسب 2 + 3 * 4\"))   # 14\nprint(agent(\"قول أهلاً\"))        # قول: أهلاً"
      },
      "exercise": "زوّد أداة تالتة (مثلاً تحوّل النص لحروف كبيرة) وخلّي الوكيل يستخدمها.",
      "solution": "الوكيل بياخد قرار «أنهي أداة» بنفسه؛ الشات بيرد نص بس. بنسجّل الأداة الجديدة في جدول الأدوات وبنوصفها للوكيل.",
      "solCode": "TOOLS = {\n    \"time\": lambda: \"12:00\",\n    \"calc\": lambda expr: str(eval(expr)),\n    \"upper\": lambda text: text.upper(),        # الأداة الجديدة\n}\n\ndef agent(step):\n    name = step[\"tool\"]\n    if name not in TOOLS:\n        return \"الأداة مش متاحة\"\n    return TOOLS[name](**step.get(\"args\", {}))\n\nprint(agent({\"tool\": \"upper\", \"args\": {\"text\": \"أكاديمية\"}}))",
      "quiz": [
        {
          "q": "إيه الفرق الأساسي بين الوكيل والشات؟",
          "options": [
            "الوكيل بينفّذ أدوات ويكرر الخطوات",
            "الوكيل أسرع",
            "الوكيل بيشتغل أوفلاين"
          ],
          "answer": 0,
          "why": "الوكيل بياخد قرارات وينفّذ أفعال مش بس يرد."
        },
        {
          "q": "ليه بنحط حد أقصى للخطوات؟",
          "options": [
            "عشان ما يلفّش للأبد",
            "عشان الكود يبقى أقصر",
            "عشان التكلفة صفر"
          ],
          "answer": 0,
          "why": "من غير حد، أي حلقة غلط بتاكل وقت وتكلفة."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "TOOLS = {\n    \"time\": lambda: \"12:00\",\n    \"calc\": lambda expr: str(eval(expr)),\n}\n\ndef agent(step):\n    name = step[\"tool\"]\n    if name not in TOOLS:\n        return \"الأداة مش متاحة\"\n    return TOOLS[name](**step.get(\"args\", {}))\n\nprint(agent({\"tool\": \"time\"}))\n",
        "assert": "'upper' in TOOLS and agent({'tool': 'upper', 'args': {'text': 'abc'}}) == 'ABC'"
      }
    },
    {
      "id": "agt-2",
      "title": "الأدوات (Tools) وتعريفها",
      "mins": 8,
      "body": [
        "الأداة دالة عادية ليها اسم واضح ومدخلات محددة ووصف — النموذج بيختار الأداة من الوصف.",
        "كل أداة لازم تتحقق من مدخلاتها وترجّع نتيجة أو رسالة خطأ مفهومة، مش ترمي استثناء صامت.",
        "أفضل تصميم: أدوات صغيرة كل واحدة بتعمل حاجة واحدة، مش أداة عملاقة بتعمل كل حاجة."
      ],
      "code": {
        "lang": "python",
        "text": "TOOLS = {}\n\ndef tool(name, description):\n    def register(fn):\n        TOOLS[name] = {\"fn\": fn, \"description\": description}\n        return fn\n    return register\n\n@tool(\"add\", \"يجمع رقمين ويرجّع الناتج\")\ndef add(a, b):\n    return a + b\n\n@tool(\"upper\", \"يحوّل النص لحروف كبيرة\")\ndef upper(text):\n    if not isinstance(text, str):\n        raise ValueError(\"المدخل لازم يكون نص\")\n    return text.upper()\n\nprint(list(TOOLS.keys()))          # ['add', 'upper']\nprint(TOOLS[\"add\"][\"description\"]) # يجمع رقمين ويرجّع الناتج\nprint(TOOLS[\"upper\"][\"fn\"](\"hi\"))  # HI"
      },
      "exercise": "سجّل أداة اسمها words بتعدّ كلمات نص، وجرّبها.",
      "solution": "كل أداة ليها اسم ووصف ومدخلات واضحة، والوكيل بيختار من الجدول ده بس.",
      "solCode": "TOOLS = {\n    \"words\": {\n        \"desc\": \"بتعد كلمات نص\",\n        \"run\": lambda text: len(text.split()),\n    }\n}\n\nprint(TOOLS[\"words\"][\"run\"](\"أنا بتعلم بناء الوكلاء\"))   # 4",
      "quiz": [
        {
          "q": "النموذج بيختار الأداة على أساس إيه؟",
          "options": [
            "الوصف والاسم",
            "طول الكود",
            "ترتيب التعريف"
          ],
          "answer": 0,
          "why": "الوصف الواضح بيساعد النموذج يختار صح."
        },
        {
          "q": "ليه الأدوات الصغيرة أفضل؟",
          "options": [
            "أسهل في الاختبار والتركيب",
            "أسرع في الكتابة",
            "بتاخد مساحة أقل"
          ],
          "answer": 0,
          "why": "كل أداة بتعمل حاجة واحدة بوضوح."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "TOOLS = {}\n\n# سجّل أداة اسمها words هنا\n",
        "assert": "'words' in TOOLS and TOOLS['words']['run']('أنا بتعلم بناء الوكلاء') == 4 and isinstance(TOOLS['words'].get('desc'), str)"
      }
    },
    {
      "id": "agt-3",
      "title": "الـ prompt المنظم",
      "mins": 8,
      "body": [
        "الوكيل محتاج تعليمات واضحة: مين هو، إيه المطلوب، إيه الأدوات المتاحة، وإيه شكل الرد المطلوب.",
        "بنفصل دايمًا بين رسالة النظام (system: القواعد) ورسالة المستخدم (user: المهمة الحالية).",
        "لو عايز رد منظم، اطلب JSON بحدد المفاتيح، وتحقق من الشكل بعد الرد."
      ],
      "code": {
        "lang": "python",
        "text": "SYSTEM = \"\"\"أنت وكيل تنفيذ مهام.\nقواعدك:\n1) لو المهمة محتاجة حساب، استخدم أداة add.\n2) لو محتاج توضيح، اسأل سؤال واحد بس.\n3) ردك لازم يكون JSON فيه: action و args و why.\n\"\"\"\n\ntask = \"اجمع 12 و 30\"\n\nprompt = SYSTEM + \"\\nالمهمة: \" + task\nprint(prompt)\n# ... قواعدك ...\n# المهمة: اجمع 12 و 30\n\nimport json\nreply = '{\"action\": \"add\", \"args\": [12, 30], \"why\": \"المهمة فيها جمع رقمين\"}'\ndata = json.loads(reply)\nprint(data[\"action\"], data[\"args\"])   # add [12, 30]"
      },
      "exercise": "عدّل رسالة النظام تمنع الوكيل من أي فعل خارج الأدوات المتاحة، وجرّب prompt جديد.",
      "solution": "رسالة النظام بتحدد الحدود: مفيش أدوات غير المسجلة، ومفيش تخمين لو النتيجة مش موجودة.",
      "solCode": "SYSTEM = \"\"\"\nانت وكيل بيساعد في المهام.\n- استخدم الأدوات المسجلة بس: time, calc, upper.\n- لو الأداة المطلوبة مش موجودة، قول «مش متاحة» وما تخترعش نتيجة.\n- ما تنفذش أي فعل خارج الأدوات.\n\"\"\"\n\nprint(SYSTEM)",
      "quiz": [
        {
          "q": "رسالة النظام (system) بتحدد إيه؟",
          "options": [
            "القواعد والسلوك العام",
            "المهمة الحالية بس",
            "اسم المستخدم"
          ],
          "answer": 0,
          "why": "الsystem هو الإطار الثابت، والمهمة بتتغير."
        },
        {
          "q": "ليه نطلب JSON في الرد؟",
          "options": [
            "عشان نتعامل معاه بكود بسهولة",
            "عشان يبان أحلى",
            "عشان أسرع"
          ],
          "answer": 0,
          "why": "الشكل المنظم بيقلل الأخطاء وقت التنفيذ."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "SYSTEM = \"\"\"\nانت وكيل بيساعد في المهام.\n- استخدم الأدوات المسجلة بس: time, calc, upper.\n\"\"\"\n\nprint(SYSTEM)\n",
        "assert": "isinstance(SYSTEM, str) and 'الأدوات' in SYSTEM and 'مش متاحة' in SYSTEM"
      }
    },
    {
      "id": "agt-4",
      "title": "حلقة الوكيل",
      "mins": 9,
      "body": [
        "الحلقة: خد المهمة → اطلب من النموذج قرار → نفّذ الأداة → رجّع النتيجة للنموذج → كرر لحد ما يقرر إنه خلص.",
        "لازم يكون فيه: حد أقصى للخطوات، سجل لكل خطوة، وحالة توقف واضحة (done أو error).",
        "السجل مهم جدًا للتشخيص: بتشوف الوكيل فكر إيه ونفّذ إيه بالترتيب."
      ],
      "code": {
        "lang": "python",
        "text": "def model(state):\n    \"\"\"نموذج وهمي: بيقرر الخطوة الجاية من الحالة.\"\"\"\n    if state[\"step\"] == 0:\n        return {\"action\": \"read\", \"args\": [\"notes.txt\"]}\n    if state[\"step\"] == 1:\n        return {\"action\": \"count\", \"args\": [state[\"last\"]]}\n    return {\"action\": \"done\", \"args\": [state[\"last\"]]}\n\ndef run_agent(task, tools, max_steps=5):\n    state = {\"step\": 0, \"last\": None, \"log\": []}\n    while state[\"step\"] < max_steps:\n        decision = model(state)\n        name = decision[\"action\"]\n        if name == \"done\":\n            return {\"result\": decision[\"args\"][0], \"log\": state[\"log\"]}\n        result = tools[name](*decision[\"args\"])\n        state[\"log\"].append((name, result))\n        state[\"last\"] = result\n        state[\"step\"] += 1\n    return {\"result\": None, \"log\": state[\"log\"], \"error\": \"تجاوز الحد\"}\n\ntools = {\n    \"read\": lambda path: \"سطر أول\\nسطر تاني\",\n    \"count\": lambda text: len(text.splitlines()),\n}\n\nprint(run_agent(\"عدّ السطور\", tools))\n# {'result': 2, 'log': [('read', 'سطر أول\\nسطر تاني'), ('count', 2)]}"
      },
      "exercise": "زوّد أداة تالتة في الحلقة، وشوف السجل بيسجلها إزاي.",
      "solution": "الحلقة بتكرر: الوكيل يختار أداة ← تنفذ ← النتيجة ترجع للسياق ← يكمل، وكل خطوة بتتسجل.",
      "solCode": "def run_loop(plan, tools):\n    log = []\n    for step in plan:\n        result = tools[step[\"tool\"]](**step.get(\"args\", {}))\n        log.append(f\"{step['tool']} -> {result}\")\n    return log\n\ntools = {\n    \"time\": lambda: \"12:00\",\n    \"calc\": lambda expr: str(eval(expr)),\n    \"upper\": lambda text: text.upper(),\n}\n\nplan = [\n    {\"tool\": \"time\"},\n    {\"tool\": \"calc\", \"args\": {\"expr\": \"2*21\"}},\n    {\"tool\": \"upper\", \"args\": {\"text\": \"done\"}},\n]\nprint(\"\\n\".join(run_loop(plan, tools)))",
      "quiz": [
        {
          "q": "ترتيب الحلقة الصح إيه؟",
          "options": [
            "قرار → تنفيذ → نتيجة → تكرار",
            "تنفيذ → قرار",
            "تنفيذ كل الأدوات مع بعض"
          ],
          "answer": 0,
          "why": "كل خطوة بتبني على نتيجة اللي قبلها."
        },
        {
          "q": "ليه السجل مهم؟",
          "options": [
            "عشان تعرف الوكيل عمل إيه وتصلّح الأخطاء",
            "عشان يطول",
            "مش مهم"
          ],
          "answer": 0,
          "why": "بدون سجل، التشخيص بيبقى تخمين."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def run_loop(plan, tools):\n    log = []\n    for step in plan:\n        result = tools[step[\"tool\"]](**step.get(\"args\", {}))\n        log.append(f\"{step['tool']} -> {result}\")\n    return log\n\ntools = {\n    \"time\": lambda: \"12:00\",\n    \"calc\": lambda expr: str(eval(expr)),\n}\n\nplan = [\n    {\"tool\": \"time\"},\n    {\"tool\": \"calc\", \"args\": {\"expr\": \"2*21\"}},\n]\nprint(\"\\n\".join(run_loop(plan, tools)))\n",
        "assert": "'upper' in tools and run_loop([{'tool': 'upper', 'args': {'text': 'ok'}}], tools) == ['upper -> OK']"
      }
    },
    {
      "id": "agt-5",
      "title": "الذاكرة والسياق",
      "mins": 8,
      "body": [
        "النموذج مش بيفتكر تلقائيًا. كل مرة بتبعت له السياق اللي محتاجه: المهمة، نتائج الخطوات السابقة، وملخص طويل المدى.",
        "السياق محدود الحجم، فمتحطش كل حاجة: حط المهم والملخص، وسيب التفاصيل في ملف أو قاعدة بيانات.",
        "الملخص (summary) هو اللي بيخلي المحادثة الطويلة تفضل مفيدة من غير ما تتجاوز الحد."
      ],
      "code": {
        "lang": "python",
        "text": "MAX_ITEMS = 5\n\nclass Memory:\n    def __init__(self):\n        self.items = []\n        self.summary = \"\"\n\n    def add(self, text):\n        self.items.append(text)\n        if len(self.items) > MAX_ITEMS:\n            old = self.items[:-MAX_ITEMS]\n            self.summary += \" | \" + \"، \".join(old)\n            self.items = self.items[-MAX_ITEMS:]\n\n    def context(self):\n        parts = []\n        if self.summary:\n            parts.append(\"ملخص: \" + self.summary)\n        parts.append(\"آخر خطوات: \" + \" / \".join(self.items))\n        return \"\\n\".join(parts)\n\nm = Memory()\nfor i in range(1, 9):\n    m.add(\"خطوة \" + str(i))\n\nprint(m.context())\n# ملخص:  | خطوة 1 | خطوة 2 | خطوة 3\n# آخر خطوات: خطوة 4 / خطوة 5 / خطوة 6 / خطوة 7 / خطوة 8"
      },
      "exercise": "خلّي الملخص يتقصّر بعد حد معين، وجرّب تضيف 20 خطوة.",
      "solution": "الذاكرة لازم تتقصّر: بنحتفظ بآخر N خطوات + ملخص قصير، فالتوكنز متزيدش مع طول الجلسة.",
      "solCode": "def trim(history, limit=5):\n    if len(history) <= limit:\n        return history\n    old = history[:-limit]\n    summary = f\"[ملخص {len(old)} خطوة سابقة]\"\n    return [summary] + history[-limit:]\n\nhistory = [f\"خطوة {i}\" for i in range(1, 21)]\nprint(len(trim(history)))      # 6\nprint(trim(history)[0])        # [ملخص 15 خطوة سابقة]",
      "quiz": [
        {
          "q": "النموذج بيفتكر المحادثة لوحده؟",
          "options": [
            "لأ، لازم تبعت له السياق",
            "أيوه دايمًا",
            "أيوه لو دفع"
          ],
          "answer": 0,
          "why": "كل طلب بيبقى مستقل إلا لو بعتله التاريخ."
        },
        {
          "q": "الملخص بيفيد إيه؟",
          "options": [
            "بيحافظ على السياق المهم في مساحة أقل",
            "بيبطّئ الرد",
            "بيحذف البيانات"
          ],
          "answer": 0,
          "why": "بيقلل حجم السياق وبيحافظ على الجوهر."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def trim(history, limit=5):\n    return history\n\nhistory = [f\"خطوة {i}\" for i in range(1, 21)]\nprint(len(trim(history)))\nprint(trim(history)[0])\n",
        "assert": "len(trim([str(i) for i in range(20)])) == 6 and trim([str(i) for i in range(20)])[0].startswith('[ملخص')"
      }
    },
    {
      "id": "agt-6",
      "title": "التخطيط وتقسيم المهام",
      "mins": 8,
      "body": [
        "المهمة الكبيرة بتتقسم لخطوات صغيرة قابلة للتحقق. الوكيل الشاطر بيعمل خطة الأول وبعدين ينفّذها.",
        "كل خطوة ليها: هدف واضح، أداة، ومعيار نجاح. لو خطوة فشلت، تعيدها أو تغيّر الطريقة.",
        "الخطة لازم تكون قابلة للتعديل: لو معلومة جديدة ظهرت، حدّث الخطة بدل ما تكمل غلط."
      ],
      "code": {
        "lang": "python",
        "text": "def make_plan(goal):\n    if \"تقرير\" in goal:\n        return [\n            {\"step\": 1, \"do\": \"اقرا البيانات\", \"tool\": \"read\"},\n            {\"step\": 2, \"do\": \"احسب الإجمالي\", \"tool\": \"sum\"},\n            {\"step\": 3, \"do\": \"اكتب التقرير\", \"tool\": \"write\"},\n        ]\n    return [{\"step\": 1, \"do\": \"اسأل المستخدم توضيح\", \"tool\": \"ask\"}]\n\ndef run(plan, tools):\n    results = []\n    for item in plan:\n        fn = tools.get(item[\"tool\"])\n        if not fn:\n            return {\"ok\": False, \"failed_at\": item, \"results\": results}\n        results.append({\"step\": item[\"step\"], \"out\": fn(item[\"do\"])})\n    return {\"ok\": True, \"results\": results}\n\ntools = {\n    \"read\": lambda x: \"3 صفوف\",\n    \"sum\": lambda x: 1200,\n    \"write\": lambda x: \"تقرير جاهز\",\n}\n\nprint(run(make_plan(\"اعمل تقرير مبيعات\"), tools))"
      },
      "exercise": "ضيف خطوة رابعة للخطة (مراجعة) وأداة ليها، وشوف التنفيذ.",
      "solution": "الخطة بقت ٤ خطوات، وكل خطوة ليها أداة مسؤولة — والمراجعة آخر خطوة قبل التسليم.",
      "solCode": "plan = [\n    {\"step\": \"جمع البيانات\", \"tool\": \"fetch\"},\n    {\"step\": \"تحليل\", \"tool\": \"calc\"},\n    {\"step\": \"كتابة\", \"tool\": \"draft\"},\n    {\"step\": \"مراجعة\", \"tool\": \"review\"},   # الخطوة الجديدة\n]\n\nfor p in plan:\n    print(f\"{p['step']} ← {p['tool']}\")",
      "quiz": [
        {
          "q": "ليه بنعمل خطة قبل التنفيذ؟",
          "options": [
            "عشان كل خطوة تبقى واضحة وقابلة للتحقق",
            "عشان الكود أطول",
            "عشان التكلفة"
          ],
          "answer": 0,
          "why": "التخطيط بيقلل الأخطاء وبيخلي الفشل محدود."
        },
        {
          "q": "لو خطوة فشلت تعمل إيه؟",
          "options": [
            "تعيدها أو تغيّر الطريقة وتحدّث الخطة",
            "تكمل عادي",
            "توقف كل حاجة للأبد"
          ],
          "answer": 0,
          "why": "الوكيل الجيد بيعالج الفشل ويكمّل بخطة معدّلة."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "plan = [\n    {\"step\": \"جمع البيانات\", \"tool\": \"fetch\"},\n    {\"step\": \"تحليل\", \"tool\": \"calc\"},\n    {\"step\": \"كتابة\", \"tool\": \"draft\"},\n]\n\nfor p in plan:\n    print(f\"{p['step']} ← {p['tool']}\")\n",
        "assert": "len(plan) == 4 and ('مراجعة' in plan[-1]['step'] or 'review' in str(plan[-1]['tool']))"
      }
    },
    {
      "id": "agt-7",
      "title": "التحقق من المخرجات",
      "mins": 8,
      "body": [
        "النموذج ممكن يرجّع JSON ناقص أو أداة مش موجودة أو مدخلات بنوع غلط. لازم تتحقق قبل التنفيذ.",
        "التحقق: المفاتيح المطلوبة موجودة؟ القيم من النوع الصح؟ الأداة مسجّلة؟ الأرقام في المدى المسموح؟",
        "لو التحقق فشل، رجّع الخطأ للنموذج عشان يصحح — مش تنفّذ حاجة مش متأكد منها."
      ],
      "code": {
        "lang": "python",
        "text": "TOOLS = {\"add\": lambda a, b: a + b, \"upper\": lambda s: s.upper()}\n\ndef validate(decision):\n    if not isinstance(decision, dict):\n        return \"الرد مش كائن\"\n    for key in (\"action\", \"args\"):\n        if key not in decision:\n            return \"ناقص المفتاح: \" + key\n    if decision[\"action\"] not in TOOLS:\n        return \"أداة غير معروفة: \" + str(decision[\"action\"])\n    if not isinstance(decision[\"args\"], list):\n        return \"args لازم تكون قايمة\"\n    return None\n\ngood = {\"action\": \"add\", \"args\": [2, 3]}\nbad = {\"action\": \"delete_all\", \"args\": []}\n\nprint(validate(good))   # None\nprint(validate(bad))    # أداة غير معروفة: delete_all\nprint(TOOLS[good[\"action\"]](*good[\"args\"]))   # 5"
      },
      "exercise": "ضيف تحقق إن args عددها صح لكل أداة، وجرّب رد فيه أرجومنت ناقص.",
      "solution": "التحقق قبل التنفيذ: بنفحص عدد ونوع الأرجومنتات، ولو ناقص بنرجّع خطأ واضح بدل ما ننفذ غلط.",
      "solCode": "SCHEMA = {\n    \"calc\": [\"expr\"],\n    \"upper\": [\"text\"],\n}\n\ndef validate(name, args):\n    need = SCHEMA.get(name)\n    if not need:\n        return \"أداة غير معروفة\"\n    missing = [k for k in need if k not in args]\n    if missing:\n        return \"أرجومنت ناقص: \" + \", \".join(missing)\n    return None\n\nprint(validate(\"calc\", {}))          # أرجومنت ناقص: expr\nprint(validate(\"calc\", {\"expr\": \"1+1\"}))   # None",
      "quiz": [
        {
          "q": "لو التحقق فشل، تعمل إيه؟",
          "options": [
            "ترجّع الخطأ للنموذج للتصحيح",
            "تنفّذ برضه",
            "تحذف المهمة"
          ],
          "answer": 0,
          "why": "التنفيذ بدون تحقق خطر."
        },
        {
          "q": "ليه نتحقق من اسم الأداة؟",
          "options": [
            "عشان نمنع تنفيذ أداة مش موجودة أو غير مسموحة",
            "عشان السرعة",
            "عشان الشكل"
          ],
          "answer": 0,
          "why": "قايمة الأدوات المسموحة هي حدود الوكيل."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "SCHEMA = {\n    \"calc\": [\"expr\"],\n    \"upper\": [\"text\"],\n}\n\ndef validate(name, args):\n    if name not in SCHEMA:\n        return \"أداة غير معروفة\"\n    return None\n\nprint(validate(\"calc\", {}))\n",
        "assert": "validate('calc', {}) == 'أرجومنت ناقص: expr' and validate('calc', {'expr': '1+1'}) is None and validate('nope', {}) == 'أداة غير معروفة'"
      }
    },
    {
      "id": "agt-8",
      "title": "الأمان وحدود الوكيل",
      "mins": 9,
      "body": [
        "الوكيل اللي بينفّذ أفعال محتاج حدود: إيه المسموح، وإيه اللي محتاج موافقة بشرية.",
        "أفعال حساسة (دفع، إرسال رسالة، حذف) لازم تتوقف لحد ما حد يوافق. الأفعال القابلة للرجوع بتتنفذ مباشرة.",
        "كمان: متديش الوكيل مفاتيح كلها، وسجّل كل فعل، وخلي فيه حد أقصى للتكلفة والخطوات."
      ],
      "code": {
        "lang": "python",
        "text": "DANGEROUS = {\"pay\", \"delete\", \"send_email\"}\nMAX_COST = 5\n\ndef execute(action, args, approve, spent=[0]):\n    if spent[0] >= MAX_COST:\n        return {\"ok\": False, \"reason\": \"تجاوز حد التكلفة\"}\n    if action in DANGEROUS and not approve(action, args):\n        return {\"ok\": False, \"reason\": \"محتاج موافقة بشرية\"}\n    spent[0] += 1\n    return {\"ok\": True, \"action\": action, \"args\": args}\n\nprint(execute(\"read\", [\"file\"], lambda a, b: False))     # ok True\nprint(execute(\"pay\", [100], lambda a, b: False))         # محتاج موافقة\nprint(execute(\"pay\", [100], lambda a, b: True))          # ok True"
      },
      "exercise": "زوّد أداة خطرة جديدة، وجرّب تنفيذها بدون موافقة.",
      "solution": "الأداة الخطرة بتتطلب موافقة صريحة؛ من غيرها الوكيل بيرفض التنفيذ ويسجل المحاولة.",
      "solCode": "def dangerous_delete(path, approved=False):\n    if not approved:\n        return \"مرفوض: الأداة دي محتاجة موافقة المستخدم\"\n    return f\"تم حذف {path}\"\n\nprint(dangerous_delete(\"/tmp/data\"))                 # مرفوض\nprint(dangerous_delete(\"/tmp/data\", approved=True))  # تم",
      "quiz": [
        {
          "q": "أي فعل لازم موافقة بشرية؟",
          "options": [
            "الدفع والحذف والإرسال باسم المستخدم",
            "قراءة ملف",
            "حساب مجموع"
          ],
          "answer": 0,
          "why": "الأفعال اللي مش سهلة الرجوع بتحتاج موافقة."
        },
        {
          "q": "ليه بنحط حد تكلفة؟",
          "options": [
            "عشان الوكيل ما يستهلكش ميزانية بالغلط",
            "عشان السرعة",
            "عشان الشكل"
          ],
          "answer": 0,
          "why": "الحلقات الغلط بتاكل توكنز وفلوس."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def dangerous_delete(path, approved=False):\n    return f\"تم حذف {path}\"\n\nprint(dangerous_delete(\"/tmp/data\"))\n",
        "assert": "'مرفوض' in dangerous_delete('/tmp/x') and 'تم' in dangerous_delete('/tmp/x', approved=True)"
      }
    },
    {
      "id": "agt-9",
      "title": "التكلفة والسرعة",
      "mins": 7,
      "body": [
        "كل طلب للنموذج بيكلف توكنز: كل كلمة في السياق والرد بتتعد. السياق الطويل = تكلفة أعلى وأبطأ.",
        "طرق التوفير: ابعت المهم بس، لخّص القديم، خزّن نتائج الأدوات بره السياق، واستخدم موديل أصغر للمهام البسيطة.",
        "قِس دايمًا: عدد الطلبات، متوسط التوكنز، والزمن. اللي مش مقيس مش هيتحسّن."
      ],
      "code": {
        "lang": "python",
        "text": "def tokens(text):\n    # تقدير تقريبي: الكلمة ≈ توكن، والعربي حوالي كلمة لكل توكن\n    return len(text.split())\n\nsystem = \"أنت وكيل تنفيذ مهام. استخدم الأدوات المتاحة فقط.\"\nhistory = [\"المستخدم: اعمل تقرير\", \"الوكيل: اقرا الملف\", \"الملف: 300 صف\"]\n\ntotal = tokens(system) + sum(tokens(h) for h in history)\nprint(\"توكنز السياق:\", total)   # توكنز السياق: 17\n\n# لو السياق كبر، لخّصه\nsummary = \"المستخدم طلب تقرير، الملف فيه 300 صف\"\nprint(\"بعد التلخيص:\", tokens(system) + tokens(summary))   # 15"
      },
      "exercise": "احسب توكنز سياق فيه 10 خطوات، وبعدين لخّصهم في سطر وقارن.",
      "solution": "التوكنز بتزيد مع كل خطوة في السياق؛ الملخص بيحل المشكلة لأنه بيستبدل خطوات كتير بسطر واحد.",
      "solCode": "def tokens(text):\n    return len(text.split())\n\nsteps = [f\"الخطوة رقم {i} نفذت أداة calc وطلعت نتيجة {i * 7}\" for i in range(1, 11)]\n\nfull = \" \".join(steps)\nshort = f\"تم تنفيذ {len(steps)} خطوات حسابية.\"\n\nprint(\"قبل:\", tokens(full))\nprint(\"بعد:\", tokens(short))",
      "quiz": [
        {
          "q": "إيه اللي بيكبّر التكلفة؟",
          "options": [
            "طول السياق والردود",
            "لون الواجهة",
            "اسم الأداة"
          ],
          "answer": 0,
          "why": "التوكنز بتتحسب على المدخلات والمخرجات."
        },
        {
          "q": "إمتى نستخدم موديل أصغر؟",
          "options": [
            "في المهام البسيطة المتكررة",
            "في كل حاجة",
            "أبدًا"
          ],
          "answer": 0,
          "why": "المهام البسيطة مش محتاجة أغلى موديل."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "def tokens(text):\n    return len(text.split())\n\nsteps = [f\"الخطوة رقم {i} نفذت أداة calc وطلعت نتيجة {i * 7}\" for i in range(1, 11)]\n\nfull = \" \".join(steps)\n\nprint(\"قبل:\", tokens(full))\n",
        "assert": "'بعد' in __out and tokens(short) < tokens(full)"
      }
    },
    {
      "id": "agt-10",
      "title": "مشروع: وكيل يجاوب من ملف",
      "mins": 10,
      "body": [
        "هنبني وكيل صغير بيقرا ملف نصي، بيدور على الكلمات المهمة في السؤال، ويرجّع أحسن سطر مطابق.",
        "ده أبسط شكل من «الجاوب من مستنداتك» (RAG): بحث في المحتوى + رد من النتيجة، من غير أي مكتبة.",
        "بعد ما يشتغل، جرّب تحط ملف أسئلة وأجوبة حقيقي، وزوّد درجة تشابه أحسن."
      ],
      "code": {
        "lang": "python",
        "text": "DOC = \"\"\"سياسة الاسترجاع: خلال 14 يوم من الشراء.\nالشحن: 3 أيام عمل داخل المدينة.\nالدفع: كاش أو تحويل بنكي.\nالضمان: سنة على الأجهزة.\n\"\"\"\n\ndef search(question, doc):\n    words = [w for w in question.replace(\"؟\", \"\").split() if len(w) > 2]\n    best_line, best_score = \"\", 0\n    for line in doc.strip().splitlines():\n        score = sum(1 for w in words if w in line)\n        if score > best_score:\n            best_line, best_score = line, score\n    return best_line if best_score else \"مش لاقي إجابة في المستند\"\n\nprint(search(\"الشحن كام يوم؟\", DOC))       # الشحن: 3 أيام عمل داخل المدينة.\nprint(search(\"الضمان قد إيه؟\", DOC))       # الضمان: سنة على الأجهزة.\nprint(search(\"الراتب كام؟\", DOC))          # مش لاقي إجابة في المستند"
      },
      "exercise": "ضيف 3 أسطر جديدة للمستند، وجرّب 5 أسئلة، وشوف إمتى بيرجع «مش لاقي».",
      "solution": "الوكيل بيرجع «مش لاقي» لما مفيش سطر فيه كلمات السؤال؛ مع ٣ أسطر جديدة، أسئلة جديدة بقت بتلاقي إجابة.",
      "solCode": "doc = [\n    \"الأكاديمية فيها ١٠ مسارات.\",\n    \"مسار أساسيات البرمجة بيبدأ بجافاسكريبت.\",\n    \"الشهادة بتفتح بعد كل الدروس والاختبارات.\",\n    \"الموقع شغال أوفلاين بعد أول زيارة.\",\n    \"التطبيق متاح كـAPK للأندرويد.\",\n    \"سطح المكتب بينزل لويندوز ولينكس وماك.\",\n]\n\ndef ask(q):\n    words = set(q.split())\n    hits = [line for line in doc if words & set(line.split())]\n    return hits[0] if hits else \"مش لاقي\"\n\nprint(ask(\"الشهادة بتفتح امتى\"))\nprint(ask(\"فيه تطبيق أندرويد\"))",
      "quiz": [
        {
          "q": "الوكيل ده بيعتمد على إيه في البحث؟",
          "options": [
            "تطابق كلمات السؤال مع أسطر المستند",
            "فهم كامل للمعنى",
            "الإنترنت"
          ],
          "answer": 0,
          "why": "ده بحث بسيط بالكلمات، مش نموذج لغوي."
        },
        {
          "q": "ليه بيرجع «مش لاقي إجابة»؟",
          "options": [
            "عشان ما يخترعش إجابة",
            "عشان الملف كبير",
            "عشان البطء"
          ],
          "answer": 0,
          "why": "الأفضل يقول مش عارف بدل معلومة غلط."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "doc = [\n    \"الأكاديمية فيها ١٠ مسارات.\",\n    \"مسار أساسيات البرمجة بيبدأ بجافاسكريبت.\",\n    \"الموقع شغال أوفلاين بعد أول زيارة.\",\n]\n\ndef ask(q):\n    words = set(q.split())\n    hits = [line for line in doc if words & set(line.split())]\n    return hits[0] if hits else \"مش لاقي\"\n\nprint(ask(\"الشهادة بتفتح امتى\"))\nprint(ask(\"فيه تطبيق أندرويد\"))\n",
        "assert": "len(doc) >= 6 and ask('كلام مش موجود خالص') == 'مش لاقي' and ask('الشهادة بتفتح امتى') != 'مش لاقي'"
      }
    }
  ]
});
/* مسار ١٠ — المشاريع العملية */
window.ACADEMY_PATHS.push({
  "id": "prj",
  "icon": "🚀",
  "title": "المشاريع العملية",
  "desc": "٧ مشاريع صغيرة كاملة من الفكرة للنشر — كل مشروع بيكمّل اللي قبله في بناء مهاراتك.",
  "lessons": [
    {
      "id": "prj-1",
      "title": "اختار المشروع وقسّمه",
      "mins": 7,
      "body": [
        "أفضل مشروع هو اللي بتحتاجه انت. عايز تتبع مصاريفك؟ اعمل تطبيق مصاريف. عايز تعرض شغلك؟ اعمل صفحة.",
        "قسّم المشروع لـ MVP: أصغر نسخة شغالة بتعمل الفايدة الأساسية، من غير أي رفاهية.",
        "اكتب 3 حاجات بس للنسخة الأولى، وحدد «خلصت» إمتى — قبل ما تفتح المحرر."
      ],
      "code": {
        "lang": "python",
        "text": "project = {\n    \"name\": \"تطبيق مصاريفي\",\n    \"why\": \"أعرف فلوسي رايحة فين كل شهر\",\n    \"mvp\": [\n        \"أضيف مصروف (اسم + مبلغ)\",\n        \"أشوف الإجمالي\",\n        \"أمسح آخر مصروف\",\n    ],\n    \"later\": [\"تصنيفات\", \"رسوم بيانية\", \"تصدير CSV\"],\n    \"done_when\": \"أقدر أسجل 5 مصاريف وأشوف الإجمالي صح\",\n}\n\nprint(project[\"name\"])\nfor i, item in enumerate(project[\"mvp\"], start=1):\n    print(i, \"-\", item)\nprint(\"خلصت لما:\", project[\"done_when\"])"
      },
      "exercise": "اكتب خطة مشروعك انت: الاسم، ليه، 3 حاجات MVP، ومعيار الإنجاز.",
      "solution": "الخطة بتحدد المشكلة والمستخدم وأصغر نسخة تنفع (MVP) وإزاي تعرف إنك خلصت.",
      "solCode": "الاسم: متتبع مصاريف بسيط\nليه: أعرف فلوسي رايحة فين من غير إكسل\nMVP: ١) إضافة مصروف  ٢) قايمة مصاريف  ٣) إجمالي الشهر\nمعيار الإنجاز: أسجل ١٠ مصاريف وأشوف الإجمالي صح على الموبايل",
      "quiz": [
        {
          "q": "MVP معناه إيه؟",
          "options": [
            "أصغر نسخة شغالة بتعمل الفايدة الأساسية",
            "أكبر نسخة كاملة",
            "نسخة تجريبية بدون كود"
          ],
          "answer": 0,
          "why": "الهدف توصل لحاجة شغالة بسرعة وتطوّرها."
        },
        {
          "q": "ليه بنحدد «خلصت إمتى»؟",
          "options": [
            "عشان المشروع ما يفضلش مفتوح للأبد",
            "عشان الكود يبقى أطول",
            "عشان السرعة"
          ],
          "answer": 0,
          "why": "معيار واضح بيخليك تعرف تقف وتراجع."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 4,
        "need": [
          "الاسم",
          "ليه",
          "MVP",
          "معيار"
        ]
      }
    },
    {
      "id": "prj-2",
      "title": "مشروع ١: آلة حاسبة",
      "mins": 9,
      "body": [
        "هنبني آلة حاسبة بسيطة في صفحة واحدة: أرقام وعمليات ونتيجة.",
        "الفكرة التقنية: زراير بتضيف للشاشة، و eval بحساب آمن نسبيًا — وفي الحقيقي بنكتب محلّل بسيط بدل eval.",
        "جرّب تقسم على صفر، وتشوف إزاي الكود بيتعامل مع الحالة دي."
      ],
      "code": {
        "lang": "html",
        "text": "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>آلة حاسبة</title>\n  <style>\n    body { font-family: Tahoma, sans-serif; display: grid; place-items: center; min-height: 100vh; background: #f6f5f2; }\n    .calc { background: #fff; border: 1px solid #e6e3dd; border-radius: 16px; padding: 16px; width: 280px; }\n    #screen { width: 100%; font-size: 24px; padding: 12px; text-align: left; direction: ltr;\n              border: 1px solid #e6e3dd; border-radius: 10px; margin-bottom: 10px; box-sizing: border-box; }\n    .keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }\n    button { padding: 14px 0; font-size: 18px; border: 0; border-radius: 10px; background: #e7f1ef; color: #0f6b5c; }\n    .op { background: #0f6b5c; color: #fff; }\n  </style>\n</head>\n<body>\n  <div class=\"calc\">\n    <input id=\"screen\" value=\"\" readonly>\n    <div class=\"keys\">\n      <button data-k=\"7\">7</button><button data-k=\"8\">8</button><button data-k=\"9\">9</button><button class=\"op\" data-k=\"/\">÷</button>\n      <button data-k=\"4\">4</button><button data-k=\"5\">5</button><button data-k=\"6\">6</button><button class=\"op\" data-k=\"*\">×</button>\n      <button data-k=\"1\">1</button><button data-k=\"2\">2</button><button data-k=\"3\">3</button><button class=\"op\" data-k=\"-\">−</button>\n      <button data-k=\"0\">0</button><button data-k=\".\">.</button><button class=\"op\" data-k=\"=\">=</button><button class=\"op\" data-k=\"+\">+</button>\n      <button data-k=\"C\" style=\"grid-column: span 4\">مسح</button>\n    </div>\n  </div>\n\n  <script>\n    const screen = document.getElementById(\"screen\");\n\n    document.querySelectorAll(\"[data-k]\").forEach((btn) => {\n      btn.addEventListener(\"click\", () => {\n        const key = btn.dataset.k;\n        if (key === \"C\") { screen.value = \"\"; return; }\n        if (key === \"=\") {\n          try {\n            screen.value = String(eval(screen.value));\n          } catch (e) {\n            screen.value = \"خطأ\";\n          }\n          return;\n        }\n        screen.value += key;\n      });\n    });\n  </script>\n</body>\n</html>"
      },
      "exercise": "ضيف زر لمسح آخر رقم (backspace)، وجرّب قسمة على صفر.",
      "solution": "بنمسح آخر رقم من النص، وبنمنع القسمة على صفر برسالة بدل Infinity.",
      "solCode": "function backspace(display) {\n  return display.length > 1 ? display.slice(0, -1) : \"0\";\n}\n\nfunction divide(a, b) {\n  if (Number(b) === 0) return \"مش بنقسم على صفر\";\n  return String(a / b);\n}\n\nconsole.log(backspace(\"123\"));   // 12\nconsole.log(divide(10, 0));      // مش بنقسم على صفر",
      "quiz": [
        {
          "q": "ليه eval محتاج حذر؟",
          "options": [
            "لأنه بينفّذ أي كود يتحط فيه",
            "لأنه بطيء",
            "لأنه مش بيدعم الأرقام"
          ],
          "answer": 0,
          "why": "لو المدخل من مستخدم، ممكن يتنفذ كود خطر."
        },
        {
          "q": "زر C بيعمل إيه في المثال؟",
          "options": [
            "بيمسح الشاشة",
            "بينسخ النتيجة",
            "بيقفل الصفحة"
          ],
          "answer": 0,
          "why": "بيصفّر قيمة الشاشة."
        }
      ],
      "check": {
        "lang": "javascript",
        "starter": "function divide(a, b) {\n  return String(a / b);\n}\n\nconsole.log(divide(10, 2));\n",
        "assert": "backspace(\"123\") === \"12\" && backspace(\"5\") === \"0\" && divide(10, 0) === \"مش بنقسم على صفر\" && divide(10, 2) === \"5\""
      }
    },
    {
      "id": "prj-3",
      "title": "مشروع ٢: قايمة مهام بتخزين",
      "mins": 10,
      "body": [
        "قايمة مهام كاملة: إضافة، تعليم كخلصت، حذف، والتخزين في localStorage عشان تفضل بعد القفل.",
        "التصميم: البيانات في مصفوفة، وكل تعديل بينادي save ثم render — نمط بسيط وقوي.",
        "ده المشروع اللي هتستخدمه فعليًا كل يوم، فخليه سريع وبسيط."
      ],
      "code": {
        "lang": "html",
        "text": "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>المهام</title>\n  <style>\n    body { font-family: Tahoma, sans-serif; background: #f6f5f2; margin: 0; padding: 16px; }\n    .row { display: flex; gap: 8px; margin-bottom: 12px; }\n    input { flex: 1; padding: 12px; border: 1px solid #e6e3dd; border-radius: 10px; font-size: 16px; }\n    button { padding: 12px 16px; border: 0; border-radius: 10px; background: #0f6b5c; color: #fff; font-size: 16px; }\n    li { background: #fff; border: 1px solid #e6e3dd; border-radius: 10px; padding: 12px;\n         margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }\n    li.done span { text-decoration: line-through; color: #999; }\n    .del { background: #fdeceb; color: #a3271f; }\n  </style>\n</head>\n<body>\n  <h1>المهام</h1>\n  <div class=\"row\">\n    <input id=\"title\" placeholder=\"مهمة جديدة\">\n    <button id=\"add\" type=\"button\">ضيف</button>\n  </div>\n  <ul id=\"list\" style=\"padding:0;list-style:none\"></ul>\n\n  <script>\n    const KEY = \"tasks.v1\";\n    const list = document.getElementById(\"list\");\n    const input = document.getElementById(\"title\");\n\n    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };\n    const save = (t) => localStorage.setItem(KEY, JSON.stringify(t));\n\n    function render() {\n      list.innerHTML = \"\";\n      load().forEach((task) => {\n        const li = document.createElement(\"li\");\n        if (task.done) li.className = \"done\";\n        const span = document.createElement(\"span\");\n        span.textContent = task.title;\n        span.addEventListener(\"click\", () => toggle(task.id));\n        const del = document.createElement(\"button\");\n        del.className = \"del\";\n        del.textContent = \"حذف\";\n        del.addEventListener(\"click\", () => remove(task.id));\n        li.append(span, del);\n        list.appendChild(li);\n      });\n    }\n\n    function toggle(id) {\n      save(load().map((t) => t.id === id ? { ...t, done: !t.done } : t));\n      render();\n    }\n    function remove(id) {\n      save(load().filter((t) => t.id !== id));\n      render();\n    }\n\n    document.getElementById(\"add\").addEventListener(\"click\", () => {\n      const title = input.value.trim();\n      if (!title) return;\n      save(load().concat({ id: Date.now(), title, done: false }));\n      input.value = \"\";\n      render();\n    });\n\n    render();\n  </script>\n</body>\n</html>"
      },
      "exercise": "ضيف عدّاد «فاضل كام مهمة» فوق القايمة، ويتحدث مع كل تعديل.",
      "solution": "بنحسب الفاضل = الطول − عدد المخلصين، وبنعيد الحساب في كل إضافة أو حذف أو تعليم.",
      "solCode": "<p id=\"left\"></p>\n<ul id=\"list\"></ul>\n\n<script>\n  const tasks = [\n    { title: \"مذاكرة\", done: true },\n    { title: \"تمرين\", done: false },\n  ];\n\n  function render() {\n    const left = tasks.filter((t) => !t.done).length;\n    document.getElementById(\"left\").textContent = `فاضل ${left} مهمة`;\n    document.getElementById(\"list\").innerHTML = tasks\n      .map((t) => `<li>${t.done ? \"✓ \" : \"\"}${t.title}</li>`)\n      .join(\"\");\n  }\n\n  render();\n</script>",
      "quiz": [
        {
          "q": "ليه بنعمل render بعد كل تعديل؟",
          "options": [
            "عشان الشاشة تطابق البيانات",
            "عشان الكود يبقى أطول",
            "عشان الكاش"
          ],
          "answer": 0,
          "why": "الواجهة لازم تعكس الحالة الحالية."
        },
        {
          "q": "Date.now() مستخدم هنا ليه؟",
          "options": [
            "لتوليد معرف فريد لكل مهمة",
            "لحساب الوقت",
            "للترتيب"
          ],
          "answer": 0,
          "why": "معرف فريد بيميز المهمة في التعديل والحذف."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<p id=\"left\"></p>\n<ul id=\"list\"></ul>\n\n<script>\n  const tasks = [\n    { title: \"مذاكرة\", done: true },\n    { title: \"تمرين\", done: false },\n  ];\n\n  function render() {\n    document.getElementById(\"list\").innerHTML = tasks\n      .map((t) => `<li>${t.done ? \"✓ \" : \"\"}${t.title}</li>`)\n      .join(\"\");\n  }\n\n  render();\n</script>\n",
        "dom": [
          "#left",
          "#list"
        ],
        "text": [
          "فاضل 1 مهمة"
        ]
      }
    },
    {
      "id": "prj-4",
      "title": "مشروع ٣: مولّد كلمات سر",
      "mins": 8,
      "body": [
        "أداة صغيرة بتولّد كلمة سر قوية بطول تختاره، باستخدام secrets (المخصص للأمان) مش random العادي.",
        "بنشيل الحروف المتشابهة (l و 1 و O و 0) عشان الكلمة تبقى سهلة القراءة وصعبة التخمين.",
        "بعد التوليد، احفظها في مدير كلمات — مش في ملف نصي على الجهاز."
      ],
      "code": {
        "lang": "python",
        "text": "import secrets\nimport string\n\ndef make_password(length=16, symbols=True):\n    alphabet = string.ascii_letters + string.digits\n    if symbols:\n        alphabet += \"!@#$%^&*\"\n    # شيل الحروف المتشابهة\n    for ch in \"l1IO0\":\n        alphabet = alphabet.replace(ch, \"\")\n    return \"\".join(secrets.choice(alphabet) for _ in range(length))\n\nprint(len(make_password()))        # 16\nprint(len(make_password(24)))      # 24\np = make_password(20)\nprint(any(c.isdigit() for c in p)) # True (غالبًا)"
      },
      "exercise": "زوّد خيار «بدون رموز» عشان كلمات السر اللي بعض المواقع بترفضها.",
      "solution": "بنشيل الرموز من مجموعة الحروف، وبنجبر طول كلمة السر يبقى مناسب.",
      "solCode": "const LETTERS = \"abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789\";\nconst WITH_SYMBOLS = LETTERS + \"!@#$%^&*\";\n\nfunction generate(len = 14, symbols = true) {\n  const pool = symbols ? WITH_SYMBOLS : LETTERS;\n  let out = \"\";\n  for (let i = 0; i < len; i++) {\n    out += pool[Math.floor(Math.random() * pool.length)];\n  }\n  return out;\n}\n\nconsole.log(generate(14, false));   // بدون رموز",
      "quiz": [
        {
          "q": "ليه secrets مش random؟",
          "options": [
            "لأنه مخصص للاستخدام الأمني",
            "لأنه أسرع",
            "لأنه بيطلع أرقام بس"
          ],
          "answer": 0,
          "why": "random مش آمن تشفيريًا؛ secrets مصمم للأمان."
        },
        {
          "q": "ليه بنشيل l و 1 و O و 0؟",
          "options": [
            "عشان اللبس وقت الكتابة",
            "عشان الكلمة تبقى أقصر",
            "عشان السرعة"
          ],
          "answer": 0,
          "why": "الحروف المتشابهة بتخلي النسخ اليدوي غلط."
        }
      ],
      "check": {
        "lang": "javascript",
        "starter": "const LETTERS = \"abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789\";\nconst WITH_SYMBOLS = LETTERS + \"!@#$%^&*\";\n\nfunction generate(len = 14) {\n  const pool = WITH_SYMBOLS;\n  let out = \"\";\n  for (let i = 0; i < len; i++) {\n    out += pool[Math.floor(Math.random() * pool.length)];\n  }\n  return out;\n}\n\nconsole.log(generate(14));\n",
        "assert": "Array.from({length:20},()=>generate(14,true)).some((s)=>/[!@#$%^&*]/.test(s)) && Array.from({length:20},()=>generate(14,false)).every((s)=>!/[!@#$%^&*]/.test(s)) && generate(14,false).length === 14"
      }
    },
    {
      "id": "prj-5",
      "title": "مشروع ٤: تقرير من ملف CSV",
      "mins": 9,
      "body": [
        "سكربت بياخد ملف CSV مبيعات ويطلع تقرير: الإجمالي، أعلى منتج، ومتوسط الطلب.",
        "ده أول سكربت «شغل حقيقي»: بتشغّله كل شهر وبيوفر عليك ساعة على إكسل.",
        "خلّي المدخل من سطر الأوامر (sys.argv) عشان تقدر تشغّله على أي ملف."
      ],
      "code": {
        "lang": "python",
        "text": "import csv\nimport sys\n\ndef build_report(path):\n    with open(path, newline=\"\", encoding=\"utf-8\") as f:\n        rows = list(csv.DictReader(f))\n\n    if not rows:\n        return \"الملف فاضي\"\n\n    total = 0\n    by_product = {}\n    for r in rows:\n        amount = float(r[\"qty\"]) * float(r[\"price\"])\n        total += amount\n        by_product[r[\"product\"]] = by_product.get(r[\"product\"], 0) + amount\n\n    top = max(by_product.items(), key=lambda kv: kv[1])\n    avg = total / len(rows)\n\n    return (\n        \"تقرير المبيعات\\n\"\n        \"- عدد الصفوف: \" + str(len(rows)) + \"\\n\"\n        \"- الإجمالي: \" + str(round(total, 1)) + \"\\n\"\n        \"- متوسط الصف: \" + str(round(avg, 1)) + \"\\n\"\n        \"- أعلى منتج: \" + top[0] + \" بـ \" + str(round(top[1], 1))\n    )\n\n# الاستخدام: python report.py sales.csv\nif len(sys.argv) > 1:\n    print(build_report(sys.argv[1]))\nelse:\n    print(\"اكتب مسار الملف: python report.py sales.csv\")"
      },
      "exercise": "اعمل ملف CSV تجريبي وشغّل السكربت عليه، وتأكد من الأرقام بإيدك.",
      "solution": "السكربت بيقرا الصفوف ويجمع ويقسم، وبنراجع الأرقام بإيدك قبل ما تعتمد التقرير.",
      "solCode": "import csv\n\nrows = [[\"amount\"], [\"100\"], [\"250\"], [\"50\"]]\nwith open(\"sales.csv\", \"w\", newline=\"\", encoding=\"utf-8\") as f:\n    csv.writer(f).writerows(rows)\n\ntotal = 0\ncount = 0\nwith open(\"sales.csv\", encoding=\"utf-8\") as f:\n    for row in csv.DictReader(f):\n        total += float(row[\"amount\"])\n        count += 1\n\nprint(f\"عدد الطلبات: {count}\")\nprint(f\"الإجمالي: {total}\")\nprint(f\"المتوسط: {total / count:.2f}\")",
      "quiz": [
        {
          "q": "sys.argv بتحتوي إيه؟",
          "options": [
            "وسائط سطر الأوامر",
            "ملفات المشروع",
            "متغيرات البيئة"
          ],
          "answer": 0,
          "why": "argv[0] اسم السكربت، والباقي الوسائط."
        },
        {
          "q": "ليه بنستخدم DictReader؟",
          "options": [
            "عشان نوصل للأعمدة بالاسم",
            "عشان أسرع",
            "عشان يقرا الصور"
          ],
          "answer": 0,
          "why": "كل صف بيبقى قاموس بمفاتيح = أسماء الأعمدة."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "import csv\n\n# ١) اعمل ملف تجريبي\nrows = [[\"amount\"], [\"100\"], [\"250\"], [\"50\"]]\nwith open(\"sales.csv\", \"w\", newline=\"\", encoding=\"utf-8\") as f:\n    csv.writer(f).writerows(rows)\n\n# ٢) اقرا الملف واطبع التقرير\n",
        "lines": [
          "عدد الطلبات.*3",
          "الإجمالي.*400",
          "المتوسط.*133"
        ]
      }
    },
    {
      "id": "prj-6",
      "title": "مشروع ٥: صفحة هبوط",
      "mins": 9,
      "body": [
        "صفحة هبوط بتبيع فكرة واحدة: عنوان واضح، فايدة، دليل، وزر واحد للفعل.",
        "قاعدة: زائر واحد، هدف واحد، زر واحد. أي حاجة تانية بتشتت.",
        "خلّيها سريعة: صور خفيفة، خط واحد، وبدون مكتبات ضخمة.",
        "اختبر الصفحة على الموبايل الأول: ٩٠٪ من الزوار هيشوفوها من التليفون، ولو الزر صغير أو بعيد عن الإيد، كل مجهودك يضيع."
      ],
      "code": {
        "lang": "html",
        "text": "<!DOCTYPE html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>مستر يوسف — أدوات بالعربي</title>\n  <style>\n    body { margin: 0; font-family: Tahoma, sans-serif; background: #f6f5f2; color: #1c1c1e; line-height: 1.9; }\n    .wrap { max-width: 720px; margin: 0 auto; padding: 48px 20px; }\n    h1 { font-size: clamp(26px, 6vw, 40px); margin: 0 0 12px; }\n    .lead { color: #6b6b70; font-size: 18px; margin-bottom: 24px; }\n    .cta { display: inline-block; background: #0f6b5c; color: #fff; text-decoration: none;\n           padding: 14px 26px; border-radius: 12px; font-weight: 700; }\n    .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin-top: 32px; }\n    .card { background: #fff; border: 1px solid #e6e3dd; border-radius: 14px; padding: 16px; }\n    footer { color: #6b6b70; font-size: 13px; padding: 24px 0; }\n  </style>\n</head>\n<body>\n  <div class=\"wrap\">\n    <h1>أدوات بسيطة تشتغل من موبايلك</h1>\n    <p class=\"lead\">أكاديمية ولوحة تحكم بالعربي: تتعلم، تبني، وتنشر — من غير تعقيد.</p>\n    <a class=\"cta\" href=\"#start\">ابدأ دلوقتي</a>\n\n    <div class=\"grid\">\n      <div class=\"card\"><strong>مسارات تعليمية</strong><br>خطوة بخطوة بالعربي</div>\n      <div class=\"card\"><strong>مشاريع عملية</strong><br>كل درس بمشروع</div>\n      <div class=\"card\"><strong>من الموبايل</strong><br>شغال على أي شاشة</div>\n    </div>\n\n    <footer>© 2026 مستر يوسف</footer>\n  </div>\n</body>\n</html>"
      },
      "exercise": "غيّر العنوان والزر لخدمة عندك انت، وخلّي كل الكلام عن فايدة واحدة.",
      "solution": "فايدة واحدة بس في العنوان، وزرار واحد بيفعلها — كل الزيادة بتشتت.",
      "solCode": "<section class=\"hero\">\n  <h1>ورقك وحساباتك في مكان واحد</h1>\n  <p>مكتبة رقمية بسيطة تفتح من المتصفح وتحفظ شغلك على جهازك.</p>\n  <a class=\"btn\" href=\"#/app\">افتح المكتبة</a>\n</section>",
      "quiz": [
        {
          "q": "قاعدة صفحة الهبوط؟",
          "options": [
            "هدف واحد وزر واحد",
            "أكبر عدد أزرار",
            "أكبر عدد صور"
          ],
          "answer": 0,
          "why": "التشتيت بيقلل التحويل."
        },
        {
          "q": "ليه بنقلل الصور والمكتبات؟",
          "options": [
            "عشان الصفحة تفتح بسرعة على الموبايل",
            "عشان الشكل",
            "مفيش سبب"
          ],
          "answer": 0,
          "why": "السرعة بتأثر على التجربة والتحويل."
        }
      ],
      "check": {
        "lang": "html",
        "starter": "<section class=\"hero\">\n  <h1>سجّل مصاريفك في ١٠ ثواني</h1>\n  <p>بدون حساب ولا تحميل — يفتح من المتصفح ويحفظ على جهازك.</p>\n  <a class=\"btn\" href=\"#/app\">ابدأ مجانًا</a>\n</section>\n",
        "dom": [
          "h1",
          "a"
        ],
        "attr": [
          {
            "sel": "a",
            "name": "href"
          }
        ],
        "not": [
          "سجّل مصاريفك في ١٠ ثواني"
        ]
      }
    },
    {
      "id": "prj-7",
      "title": "مشروع ٦: بيانات من ملف JSON",
      "mins": 9,
      "body": [
        "مشروع بلا سيرفر: صفحة بتقرا ملف JSON وتعمل منه جدول بحث — نمط مفيد جدًا للمحتوى الثابت.",
        "fetch('data.json') بترجّع الملف، وبنبني الصفوف بكود، وفيه مربع بحث بيفلتر فورًا.",
        "ده أساس أي كتالوج صغير: منتجات، دروس، أسئلة شائعة."
      ],
      "code": {
        "lang": "javascript",
        "text": "// data.json\n// [{\"name\":\"شاشة\",\"price\":3000},{\"name\":\"كيبورد\",\"price\":500}]\n\nasync function loadItems() {\n  const res = await fetch(\"data.json\");\n  if (!res.ok) throw new Error(\"مش قادر أقرا الملف\");\n  return res.json();\n}\n\nfunction render(items, term) {\n  const list = document.getElementById(\"list\");\n  const filtered = items.filter((item) => item.name.includes(term));\n  list.innerHTML = \"\";\n  filtered.forEach((item) => {\n    const row = document.createElement(\"div\");\n    row.className = \"row\";\n    row.textContent = item.name + \" — \" + item.price + \" جنيه\";\n    list.appendChild(row);\n  });\n}\n\nasync function main() {\n  try {\n    const items = await loadItems();\n    const search = document.getElementById(\"search\");\n    render(items, \"\");\n    search.addEventListener(\"input\", () => render(items, search.value.trim()));\n  } catch (e) {\n    document.getElementById(\"list\").textContent = e.message;\n  }\n}\n\nmain();"
      },
      "exercise": "اعمل data.json فيه 5 عناصر، وصفحة فيها مربع بحث، وجرّب البحث بالعربي.",
      "solution": "بنحمّل الـJSON مرة، وكل كتابة في مربع البحث بتفلتر بالعنوان — البحث بالعربي شغال عادي.",
      "solCode": "const res = await fetch(\"data.json\");\nconst items = await res.json();\n\ndocument.getElementById(\"q\").addEventListener(\"input\", (e) => {\n  const q = e.target.value.trim();\n  const found = items.filter((it) => it.title.includes(q));\n  document.getElementById(\"out\").innerHTML = found.map((it) => `<li>${it.title}</li>`).join(\"\");\n});",
      "quiz": [
        {
          "q": "fetch بيشتغل على file:// من غير سيرفر؟",
          "options": [
            "غالبًا لأ، محتاج سيرفر أو GitHub Pages",
            "أيوه دايمًا",
            "على الآيفون بس"
          ],
          "answer": 0,
          "why": "قيود الأمان بتمنع قراءة الملفات المحلية."
        },
        {
          "q": "ليه نفلتر في المتصفح بدل السيرفر؟",
          "options": [
            "أسرع لبيانات صغيرة ومفيش تكلفة سيرفر",
            "أأمن دايمًا",
            "أسهل في الكتابة"
          ],
          "answer": 0,
          "why": "مع بيانات صغيرة، الفلترة المحلية كافية وسريعة."
        }
      ],
      "check": {
        "lang": "text",
        "minLines": 3,
        "need": [
          "filter",
          "includes",
          "addEventListener"
        ]
      }
    },
    {
      "id": "prj-8",
      "title": "مشروع ٧: سكربت أتمتة ملفات",
      "mins": 9,
      "body": [
        "سكربت بيرتّب فولدر: بينقل كل صورة لمجلد صور، وكل PDF لمجلد مستندات — مرة واحدة وكل مرة تحتاجه.",
        "بنستخدم pathlib و shutil، وبنطبع تقرير بكل حركة عشان تعرف حصل إيه.",
        "درب عليه في فولدر تجريبي الأول، ومتشتغلش على فولدر فيه ملفات مهمة من غير نسخة احتياطية."
      ],
      "code": {
        "lang": "python",
        "text": "from pathlib import Path\nimport shutil\n\nRULES = {\n    \".jpg\": \"صور\",\n    \".png\": \"صور\",\n    \".pdf\": \"مستندات\",\n    \".csv\": \"بيانات\",\n}\n\ndef organize(folder):\n    base = Path(folder)\n    moved = []\n    for file in base.iterdir():\n        if not file.is_file():\n            continue\n        target_name = RULES.get(file.suffix.lower())\n        if not target_name:\n            continue\n        target_dir = base / target_name\n        target_dir.mkdir(exist_ok=True)\n        shutil.move(str(file), str(target_dir / file.name))\n        moved.append((file.name, target_name))\n    return moved\n\n# مثال تجريبي:\nimport os\nos.makedirs(\"demo\", exist_ok=True)\nPath(\"demo/photo.jpg\").write_text(\"x\")\nPath(\"demo/report.pdf\").write_text(\"x\")\n\nprint(organize(\"demo\"))   # [('photo.jpg', 'صور'), ('report.pdf', 'مستندات')]\nprint(sorted(p.name for p in Path(\"demo\").iterdir()))   # ['صور', 'مستندات']"
      },
      "exercise": "زوّد قاعدة لملفات .txt تنقلها لمجلد «ملاحظات»، وجرّب على فولدر تجريبي.",
      "solution": "بنضيف قاعدة .txt لمجلد «ملاحظات»، والترتيب مهم: القاعدة الأخص تتكتب الأول.",
      "solCode": "import shutil, os\n\nRULES = [\n    (\".txt\", \"ملاحظات\"),\n    (\".jpg\", \"صور\"),\n    (\".pdf\", \"مستندات\"),\n]\n\nos.makedirs(\"ملاحظات\", exist_ok=True)\n\nfor name in os.listdir(\"inbox\"):\n    for ext, folder in RULES:\n        if name.endswith(ext):\n            os.makedirs(folder, exist_ok=True)\n            shutil.move(os.path.join(\"inbox\", name), os.path.join(folder, name))\n            break",
      "quiz": [
        {
          "q": "ليه نجرب على فولدر تجريبي الأول؟",
          "options": [
            "عشان ما نضيّعش ملفات مهمة بالغلط",
            "عشان أسرع",
            "عشان المساحة"
          ],
          "answer": 0,
          "why": "أي سكربت بيتعامل مع الملفات محتاج تجربة آمنة."
        },
        {
          "q": "suffix.lower() بتفيد إيه؟",
          "options": [
            "بتوحّد حالة الامتداد (.JPG و.jpg)",
            "بتحذف الامتداد",
            "بتغيّر الملف"
          ],
          "answer": 0,
          "why": "الامتدادات ممكن تيجي بحالات مختلفة."
        }
      ],
      "check": {
        "lang": "python",
        "starter": "import shutil, os\n\nRULES = [\n    (\".jpg\", \"صور\"),\n    (\".pdf\", \"مستندات\"),\n]\n\nfor name in os.listdir(\"inbox\"):\n    for ext, folder in RULES:\n        if name.endswith(ext):\n            os.makedirs(folder, exist_ok=True)\n            shutil.move(os.path.join(\"inbox\", name), os.path.join(folder, name))\n            break\n",
        "setup": "import os\nos.makedirs('inbox', exist_ok=True)\nfor n in ['a.txt', 'b.jpg', 'c.txt']:\n    open(os.path.join('inbox', n), 'w').write('x')\n",
        "assert": "sorted(__import__('os').listdir('ملاحظات')) == ['a.txt', 'c.txt'] and sorted(__import__('os').listdir('صور')) == ['b.jpg'] and __import__('os').listdir('inbox') == []"
      }
    },
    {
      "id": "prj-9",
      "title": "اختبار المشروع قبل النشر",
      "mins": 8,
      "body": [
        "قبل ما تقول «خلصت»، اختبر: الحالة العادية، الحالة الفاضية، والمدخلات الغلط.",
        "اكتب قايمة اختبارات صغيرة (3-7 حالات) وجرّبها بإيدك أو بكود — التكرار بيكشف الأخطاء.",
        "أي خطأ لقيته، اكتبه واصلحه وأعيد الاختبار. ده اللي بيفرق بين مشروع تجريبي ومشروع شغال."
      ],
      "code": {
        "lang": "python",
        "text": "def add_task(tasks, title):\n    if not title or not title.strip():\n        raise ValueError(\"العنوان فاضي\")\n    return tasks + [{\"title\": title.strip(), \"done\": False}]\n\ncases = [\n    (\"مهمة عادية\", \"مذاكرة\", 1),\n    (\"عنوان بمسافات\", \"   تمرين  \", 1),\n    (\"عنوان فاضي\", \"\", 0),\n    (\"مسافات بس\", \"   \", 0),\n]\n\npassed = 0\nfor name, title, expected in cases:\n    try:\n        result = add_task([], title)\n        got = len(result)\n    except ValueError:\n        got = 0\n    ok = got == expected\n    passed += 1 if ok else 0\n    print((\"✓\" if ok else \"✗\"), name)\n\nprint(\"نجح\", passed, \"من\", len(cases))   # نجح 4 من 4"
      },
      "exercise": "اكتب 3 حالات اختبار لدالة عندك في مشروعك، وشوف هتعدّي ولا لأ.",
      "solution": "ثلاث حالات: مدخل عادي، مدخل حدّي، ومدخل غلط — لو التلاتة عدّوا يبقى الدالة جاهزة.",
      "solCode": "function area(w, h) {\n  if (w <= 0 || h <= 0) throw new Error(\"أبعاد غير صالحة\");\n  return w * h;\n}\n\nconst cases = [\n  { name: \"عادي\", run: () => area(2, 3), expect: 6 },\n  { name: \"حدّي\", run: () => area(1, 1), expect: 1 },\n  { name: \"غلط\", run: () => { try { area(0, 5); return \"ما رماش\"; } catch (e) { return \"رمى\"; } }, expect: \"رمى\" },\n];\n\nfor (const c of cases) {\n  const got = c.run();\n  console.log(got === c.expect ? \"PASS\" : \"FAIL\", c.name, got);\n}",
      "quiz": [
        {
          "q": "إيه أهم حالة اختبار بتتنسى؟",
          "options": [
            "المدخل الفاضي أو الغلط",
            "الحالة العادية",
            "أكبر بيانات"
          ],
          "answer": 0,
          "why": "المدخلات الغلط هي اللي بتكسر التطبيق."
        },
        {
          "q": "ليه نعيد الاختبار بعد كل تعديل؟",
          "options": [
            "عشان التأكد إن التعديل ما كسرش حاجة قديمة",
            "عشان الوقت",
            "مش لازم"
          ],
          "answer": 0,
          "why": "التعديل ممكن يكسر وظيفة كانت شغالة."
        }
      ],
      "check": {
        "lang": "javascript",
        "starter": "function area(w, h) {\n  if (w <= 0 || h <= 0) throw new Error(\"أبعاد غير صالحة\");\n  return w * h;\n}\n\nconst cases = [];\n\nfor (const c of cases) {\n  const got = c.run();\n  console.log(got === c.expect ? \"PASS\" : \"FAIL\", c.name, got);\n}\n",
        "minLogs": 3,
        "contains": [
          "PASS عادي",
          "PASS حدّي",
          "PASS غلط"
        ]
      }
    },
    {
      "id": "prj-10",
      "title": "النشر والعرض",
      "mins": 8,
      "body": [
        "المشروع اللي محدش شايفه مش موجود. انشره على GitHub Pages وخد لينك.",
        "اكتب وصف قصير: المشكلة، الحل، والتقنية — ده اللي بتقوله لأي حد يسألك.",
        "بعد النشر: راقب الأخطاء، وحدّث بانتظام، وسجّل كل إصدار برقم عشان تعرف ترجع لو احتجت."
      ],
      "code": {
        "lang": "bash",
        "text": "# ١) جهّز الملفات\n#    index.html · style.css · app.js · README.md\n\n# ٢) ارفع على GitHub\ngit init\ngit add .\ngit commit -m \"نسخة أولى شغالة\"\ngit branch -M main\ngit remote add origin https://github.com/USERNAME/REPO.git\ngit push -u origin main\n\n# ٣) Settings → Pages → Branch: main / (root) → Save\n\n# ٤) اللينك النهائي\n#    https://USERNAME.github.io/REPO/"
      },
      "exercise": "انشر مشروع من المشاريع اللي بنيتها، وابعت اللينك لحد يجرّبه ويديك رأيه.",
      "solution": "بننشر على GitHub Pages وبنبعت اللينك لحد يجربه على موبايله — رأي مستخدم واحد بيساوي عشر تعديلات.",
      "solCode": "git add .\ngit commit -m \"نسخة جاهزة للعرض\"\ngit push\n\n# Settings ← Pages ← main / root\n# اللينك: https://USER.github.io/REPO/\n# ابعت اللينك لحد + اسأله: عرفت تعمل إيه من غير شرح؟",
      "quiz": [
        {
          "q": "إيه أول حاجة تقولها في وصف المشروع؟",
          "options": [
            "المشكلة اللي بيحلها",
            "عدد الملفات",
            "اسم المكتبة"
          ],
          "answer": 0,
          "why": "القيمة بتوصل أسرع من التقنية."
        },
        {
          "q": "ليه رقم إصدار لكل نشر؟",
          "options": [
            "عشان تعرف أي نسخة شغالة وترجع لو احتجت",
            "عشان الشكل",
            "مش مهم"
          ],
          "answer": 0,
          "why": "الإصدارات بتنظّم التحديث والرجوع."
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
