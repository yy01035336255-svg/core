/* ============================================================
   المخزن — العقد: STORE_API
   نسخة الويب بتحفظ في localStorage. أي نسخة تانية (سطح مكتب /
   موبايل) بتعمل نفس الدالة بمخزن تاني، والواجهة متفرقش معاها.
   ============================================================ */
import { STORE_API } from "./api.js";

export function createLocalStore(key) {
  const KEY = key || "mry.editor.v1";

  return {
    api: STORE_API,
    id: "local",

    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.projects) || !data.projects.length) return null;
        return {
          projects: data.projects.filter((p) => p && p.id && Array.isArray(p.files)),
          current: data.current,
          prefs: {
            autoRun: data.autoRun !== false,
            device: data.device === "phone" ? "phone" : "full",
            net: data.net === true,
            engine: data.engine || "auto"
          }
        };
      } catch (e) {
        return null;
      }
    },

    save(state) {
      try {
        localStorage.setItem(KEY, JSON.stringify({
          v: 2,
          projects: state.projects,
          current: state.current,
          autoRun: state.prefs.autoRun,
          device: state.prefs.device,
          net: state.prefs.net,
          engine: state.prefs.engine
        }));
        return true;
      } catch (e) {
        return false;
      }
    },

    clear() {
      try { localStorage.removeItem(KEY); return true; } catch (e) { return false; }
    }
  };
}
