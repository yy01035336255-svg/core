# CONTRACT — واجهة البيانات وشاشات الصيدلية

كل ملفات الصيدلية تلتزم بالواجهة دي بالحرف.

## ملكية الملفات

| الملف | الجزء المسؤول |
|---|---|
| `index.html`, `app.css`, `js/app.js`, `CONTRACT.md` | الهيكل والتنقل |
| `js/store.js` | تخزين البيانات ومخزون الصيدلية |
| `js/sales.js` | شاشة الكاشير والبيع وإلغاء الفاتورة |
| `js/reports.js` | التقارير والتنبيهات وExcel |

`js/app.js` **بينادي عليهم بس مش بيعرّفهم**. لا يعرّف `PH.store` ولا `PH.sales` ولا `PH.reports` إلا كبديل مؤقت (fallback) يُستخدم فقط لو الملف صاحبه لسه مش موجود، ويُلغى تلقائيًا بمجرد تحميل الملف الأصلي.

## واجهة البيانات

```js
PH.store = {
  init(), listItems(), saveItem(item), deleteItem(id), adjustStock(id, delta),
  listSuppliers(), saveSupplier(s), deleteSupplier(id),
  addSale(sale), voidSale(id), listSales(fromISO, toISO), onItems(cb)
}
item  = {id,name,barcode,buyPrice,sellPrice,qty,minQty,expiry,supplierId,unit}
sale  = {id,at,lines:[{itemId,name,qty,price}],total,paid,change,voided?,voidedAt?}
collections: pharmacy_items, pharmacy_suppliers, pharmacy_sales
```

### تفاصيل ملزمة

- `item`: `buyPrice` و`sellPrice` أرقام، `qty` و`minQty` أرقام، `expiry` نص `YYYY-MM-DD` أو `''`، `supplierId` معرّف مورد أو `''`، `unit` نص.
- `sale`: `at` نص ISO، `lines[]` كل سطر `{itemId,name,qty,price}`، و`total` و`paid` و`change` أرقام. `addSale` في مخزن Firestore يحفظ الفاتورة فقط؛ شاشة الكاشير تخصم الكميات باستدعاء `adjustStock(id, -qty)` لكل صنف قبل حفظها. بديل `app.js` المحلي (`__fallback`) بيخصم داخل `addSale` نفسه، لذلك شاشة الكاشير ما تكرر الخصم هناك.
- `voidSale(id)`: معاملة Firestore واحدة تسترجع كميات بنود الفاتورة وتعلّمها `voided: true` مع `voidedAt` بنص ISO. ترفض الفاتورة المفقودة أو الملغاة أو غير الصالحة، وما تسمحش بإرجاع الكمية مرتين. `listSales` تحتفظ بالفواتير الملغاة للتدقيق؛ التقارير والتصدير يستبعدوها.
- `adjustStock(id, delta)`: موجب يزيد، سالب ينقص.
- `onItems(cb)`: تسجيل مستمع يتنادى عند تغيّر الأصناف. يرجع دالة إلغاء اشتراك إن أمكن.
- كل الدوال يجوز أن ترجع قيمة أو Promise. `app.js` بيتعامل مع الحالتين (`Promise.resolve`).
- `listSales(fromISO, toISO)` بنطاق تاريخي شامل الطرفين، ويمرّر نص فاضي لأي طرف مفتوح.

## واجهات الشاشات

```js
PH.sales   = { mount(container), render(container) } // mount الواجهة، وrender متوافق مع app.js
PH.reports = { render(container) }                  // شاشة التقارير
```

- `render(container)` بترسم الشاشة داخل العنصر الممرر (عنصر `<main>`)، وما تعملش أي تنقل أو تغيير في الهاش.
- الشاشتان تستخدمان `PH.store` فقط، وما تعرّفش بيانات خاصة بهما.

## اصطلاحات الواجهة

- عربي RTL، بلا إيموجي، أيقونات SVG خطية من `<symbol>` في `index.html`.
- الألوان: خلفية فاتحة، أصفر للتمييز، أسود للنص والأزرار الأساسية.
- كلاسات جاهزة: `.card`, `.btn`, `.btn.primary`, `.btn.ghost`, `.field`, `.table-wrap`, `.pill.ok/.warn/.danger`, `.grid.k4`, `.page-head`, `.search`, `.empty`.
- أدوات مشتركة من `app.js`: `PH.ui.money(v)`, `PH.ui.date(iso)`, `PH.ui.esc(s)`, `PH.ui.toast(msg, kind)`, `PH.ui.modal(html)`, `PH.ui.closeModal()`, `PH.ui.icon(name)`.
