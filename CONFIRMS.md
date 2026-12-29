# confirm() — جرد المواضع الباقية

`window.confirm` بتاع المتصفح شغال على الموبايل عادي، بس بيتقفل لوحده في الأتوميشن
وممكن ميظهرش في تطبيق الأندرويد الملفوف (Capacitor). ده جرد بسيط، مش أولوية دلوقتي.

## اتصلح

- `pharmacy/js/app.js` — حذف صنف، حذف مورد → بقوا دايلوج جوه الشاشة (`askConfirm`).
- `assets/agent.js` — دايلوج تأكيد التنفيذ أصلاً HTML جوه اللوحة (`confirmAction`)،
  و`window.confirm` فيه fallback لو الصفحة مفيهاش body.

## لسه فيه confirm() — ١٦ موضع في ١١ ملف

| الملف | عدد | إيه اللي بيتأكد |
| --- | --- | --- |
| `commands/app.js` | 4 | إلغاء أمر، حذف أمر، حذف أمر وسجله، إلغاء مفتاح |
| `assets/app.js` | 2 | فتح الـAPI للعام، مسح الذاكرة كلها |
| `assets/filemanager.js` | 2 | مسح ملف، مسح كل الملفات |
| `editor/js/app.js` | 2 | حذف ملف، حذف مشروع نهائي |
| `assets/backuprestore.js` | 1 | استبدال الأجزاء من نسخة |
| `assets/editor.js` | 1 | مسح المستند الحالي |
| `assets/path.js` | 1 | قفل اللينك |
| `assets/sheets.js` | 1 | مسح كل الخلايا |
| `assets/slides.js` | 1 | بدء عرض جديد |
| `assets/timetrack.js` | 1 | مسح كل الجلسات |
| `assets/workspace.js` | 1 | مسح مشروع بكل مهامه |

## لما نرجع لهم

الدايلوج الجاهز في `pharmacy/js/app.js` اسمه `askConfirm(message, okLabel)` وبيرجّع
Promise<boolean>. ينفع يتنقل لملف مشترك واحد (`assets/confirm.js`) ويستبدل كل واحد
من اللي فوق بنداء واحد: `if (!(await askConfirm("..."))) return;`
