/* طبقة البيانات. للربط الحقيقي: عرّف window.AcademyBackend قبل هذا الملف بنفس الدوال (انظر README).
   بدونه تعمل الصفحة بوضع محلي على الجهاز فقط. */
window.API = window.AcademyBackend || (() => {
  const KEY = 'academy_account';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = p => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...p })); } catch { throw new Error('تعذر الحفظ على الجهاز (المساحة ممتلئة أو التخزين ممنوع)'); } };
  return {
    local: true, links: {},
    async getUser() { const d = read(); return d.out ? null : { name: d.name || 'مستخدم جديد', avatar: d.avatar || '', prefs: d.prefs || {} }; },
    async updateProfile({ name, avatar, prefs }) { write(JSON.parse(JSON.stringify({ name, avatar, prefs }))); }, // المستوى غير مقبول هنا
    async getNotifications() { return []; },
    async logout() { write({ out: true }); },
    async login() { write({ out: false }); }
  };
})();
