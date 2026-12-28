/* ============================================================
   عقود الربط — كل جزء في المحرر بيتكلم مع التاني من هنا وبس.
   ------------------------------------------------------------
   الهدف: الواجهة (app.js) متعرفش حاجة عن مكان التنفيذ ولا عن
   نوع المحرر. أي بديل جديد (سطح مكتب / موبايل / محرر تاني /
   مشغّل تاني) بيتظبط طالما بيمشي على نفس العقد.

   1) Editor API  — editor.api === EDITOR_API
      mount(host, opts)  يحط المحرر جوه عنصر
      setDoc(text)       يغيّر النص من غير ما يبلّغ onChange
      getDoc()           النص الحالي
      setLanguage(lang)  يغيّر لغة التلوين
      focus()            يركز
      setReadOnly(bool)
      onChange(cb)       cb(text) مع أي تعديل من المستخدم
      onCursor(cb)       cb({line, col})
      ready()            Promise بيتحل لما المحرر يبقى جاهز
      destroy()

   2) Runner API  — runner.api === RUNNER_API
      id, label
      canRun(project) -> bool
      run({ files, host, net, noHtml }) -> { runner }
      stop(note?)
      onEvent(cb)  cb(type, payload)
        type: "start" | "ready" | "log" {kind,text} | "status" {text,bad} | "done"
      handleMessage(ev)  للرسائل الجاية من بيئة التشغيل

   3) Store API  — store.api === STORE_API
      load() -> { projects, current, prefs }
      save({ projects, current, prefs }) -> bool
      clear()

   4) API عامة للمنصة (window.MryEditor) — عشان أي أداة تانية
      في core تفتح مشروع في المحرر من غير ما تعرف تفاصيله.
   ============================================================ */

export const EDITOR_API = "mry.editor/1";
export const RUNNER_API = "mry.runner/1";
export const STORE_API = "mry.store/1";

export const VERSION = "2.1.1";

export function assertApi(obj, name, expected) {
  if (!obj || obj.api !== expected) {
    throw new Error("عقد " + name + " مش مطابق: متوقع " + expected);
  }
  return obj;
}
