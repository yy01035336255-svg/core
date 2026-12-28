/* مخزن بيانات الصيدلية على Firestore، من غير لمس مجموعات المنصة الأخرى. */
(function (root) {
  "use strict";

  var SDK_VERSION = "10.12.2";
  var SDK_BASE = "https://www.gstatic.com/firebasejs/" + SDK_VERSION + "/";
  var COLLECTIONS = {
    items: "pharmacy_items",
    suppliers: "pharmacy_suppliers",
    sales: "pharmacy_sales"
  };
  var context = null;
  var initializing = null;

  function cleanValue(value) {
    if (value === undefined) return undefined;
    if (Array.isArray(value)) {
      return value.map(function (entry) {
        return entry === undefined ? null : cleanValue(entry);
      });
    }
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      var copy = {};
      Object.keys(value).forEach(function (key) {
        if (value[key] !== undefined) copy[key] = cleanValue(value[key]);
      });
      return copy;
    }
    return value;
  }

  function docData(snapshot) {
    return Object.assign({}, snapshot.data() || {}, { id: snapshot.id });
  }

  function requiredId(value, label) {
    var id = String(value == null ? "" : value).trim();
    if (!id) throw new Error("لازم يكون للصنف معرّف.");
    if (id.indexOf("/") !== -1) throw new Error("المعرّف مينفعش يحتوي على /.");
    return id;
  }

  function newId() {
    var cryptoObject = root.crypto;
    if (cryptoObject && typeof cryptoObject.randomUUID === "function") return cryptoObject.randomUUID();
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  async function createContext() {
    var appModule = await import(SDK_BASE + "firebase-app.js");
    var authModule = await import(SDK_BASE + "firebase-auth.js");
    var firestoreModule = await import(SDK_BASE + "firebase-firestore.js");
    var config = (root.YC_CONFIG || {}).firebase;
    if (!config) throw new Error("إعداد Firebase مش موجود في الصفحة.");

    /* بنستخدم نفس التطبيق والـAuth المشتركين في لوحة التحكم. */
    var apps = appModule.getApps();
    var app = apps.length ? apps[0] : appModule.initializeApp(config);
    var auth = authModule.getAuth(app);
    var platformSession = root.YC && typeof root.YC.session === "function"
      ? await root.YC.session()
      : null;
    if (!platformSession || !auth.currentUser) {
      throw new Error("سجّل دخولك على لوحة التحكم قبل فتح الصيدلية.");
    }

    return { db: firestoreModule.getFirestore(app), fs: firestoreModule, auth: auth };
  }

  function init() {
    if (context) return Promise.resolve(context);
    if (!initializing) {
      initializing = createContext().then(function (ready) {
        context = ready;
        return ready;
      }).catch(function (error) {
        initializing = null;
        throw error;
      });
    }
    return initializing;
  }

  function listCollection(collectionName) {
    return init().then(function (ready) {
      return ready.fs.getDocs(ready.fs.collection(ready.db, collectionName));
    }).then(function (snapshot) {
      return snapshot.docs.map(docData);
    });
  }

  function saveRecord(collectionName, record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      return Promise.reject(new Error("البيانات لازم تكون كائن."));
    }
    var id = requiredId(record.id || newId(), "السجل");
    var saved = Object.assign({}, cleanValue(record), { id: id });
    return init().then(function (ready) {
      var ref = ready.fs.doc(ready.db, collectionName, id);
      return ready.fs.setDoc(ref, saved).then(function () { return saved; });
    });
  }

  function deleteRecord(collectionName, id) {
    var safeId = requiredId(id, "السجل");
    return init().then(function (ready) {
      return ready.fs.deleteDoc(ready.fs.doc(ready.db, collectionName, safeId));
    });
  }

  function listSales(fromISO, toISO) {
    return init().then(function (ready) {
      var fs = ready.fs;
      var ref = fs.collection(ready.db, COLLECTIONS.sales);
      var filters = [];
      /* التواريخ محفوظة بصيغة ISO نصية، والحدّان شاملان. */
      if (fromISO) filters.push(fs.where("at", ">=", String(fromISO)));
      if (toISO) filters.push(fs.where("at", "<=", String(toISO)));
      if (filters.length) ref = fs.query.apply(null, [ref].concat(filters));
      return fs.getDocs(ref);
    }).then(function (snapshot) {
      return snapshot.docs.map(docData).sort(function (a, b) {
        return String(b.at || "").localeCompare(String(a.at || ""));
      });
    });
  }

  function onItems(callback) {
    if (typeof callback !== "function") throw new TypeError("onItems محتاجة دالة متابعة.");
    var cancelled = false;
    var stopListening = function () {};

    /* يمكن الإلغاء قبل اكتمال تهيئة Firebase. */
    init().then(function (ready) {
      if (cancelled) return;
      var stop = ready.fs.onSnapshot(ready.fs.collection(ready.db, COLLECTIONS.items), function (snapshot) {
        if (cancelled) return;
        callback(snapshot.docs.map(docData));
      }, function (error) {
        if (!cancelled) callback([], error);
      });
      if (cancelled) stop();
      else stopListening = stop;
    }).catch(function (error) {
      if (!cancelled) callback([], error);
    });

    return function () {
      cancelled = true;
      stopListening();
    };
  }

  function voidSale(id) {
    var safeSaleId = requiredId(id, "الفاتورة");
    return init().then(function (ready) {
      var fs = ready.fs;
      var saleRef = fs.doc(ready.db, COLLECTIONS.sales, safeSaleId);
      return fs.runTransaction(ready.db, async function (transaction) {
        var saleSnapshot = await transaction.get(saleRef);
        if (!saleSnapshot.exists()) throw new Error("الفاتورة مش موجودة.");

        var sale = docData(saleSnapshot);
        if (sale.voided === true) throw new Error("الفاتورة ملغاة بالفعل.");
        var lines = Array.isArray(sale.lines) ? sale.lines : [];
        if (!lines.length) throw new Error("الفاتورة مفيهاش أصناف لإرجاعها.");

        var restoreByItem = new Map();
        lines.forEach(function (line) {
          var itemId = requiredId(line && line.itemId, "الصنف");
          var qty = Number(line && line.qty);
          if (!Number.isFinite(qty) || qty <= 0) throw new Error("كمية الصنف في الفاتورة غير صالحة.");
          var combinedQty = (restoreByItem.get(itemId) || 0) + qty;
          if (!Number.isFinite(combinedQty)) throw new Error("إجمالي كمية الإرجاع غير صالح.");
          restoreByItem.set(itemId, combinedQty);
        });

        var itemUpdates = [];
        for (var entry of restoreByItem) {
          var itemId = entry[0];
          var restoreQty = entry[1];
          var itemRef = fs.doc(ready.db, COLLECTIONS.items, itemId);
          var itemSnapshot = await transaction.get(itemRef);
          if (!itemSnapshot.exists()) throw new Error("الصنف المرتبط بالفاتورة مش موجود.");
          var currentQty = Number((itemSnapshot.data() || {}).qty);
          if (!Number.isFinite(currentQty)) throw new Error("كمية الصنف في المخزون غير صالحة.");
          var restoredQty = currentQty + restoreQty;
          if (!Number.isFinite(restoredQty)) throw new Error("كمية المخزون بعد الإرجاع غير صالحة.");
          itemUpdates.push({ ref: itemRef, qty: restoredQty });
        }

        var voidedAt = new Date().toISOString();
        itemUpdates.forEach(function (update) {
          transaction.update(update.ref, { qty: update.qty });
        });
        transaction.update(saleRef, { voided: true, voidedAt: voidedAt });
        return Object.assign({}, sale, { voided: true, voidedAt: voidedAt });
      });
    });
  }

  var store = {
    init: init,
    listItems: function () { return listCollection(COLLECTIONS.items); },
    saveItem: function (item) { return saveRecord(COLLECTIONS.items, item); },
    deleteItem: function (id) { return deleteRecord(COLLECTIONS.items, id); },
    adjustStock: function (id, delta) {
      var safeId = requiredId(id, "الصنف");
      var amount = Number(delta);
      if (!Number.isFinite(amount)) return Promise.reject(new Error("تغيير المخزون لازم يكون رقم."));
      return init().then(function (ready) {
        var fs = ready.fs;
        var ref = fs.doc(ready.db, COLLECTIONS.items, safeId);
        /* المعاملة تمنع التحديثات المتزامنة من إسقاط خصم مخزون. */
        return fs.runTransaction(ready.db, async function (transaction) {
          var snapshot = await transaction.get(ref);
          if (!snapshot.exists()) throw new Error("الصنف مش موجود.");
          var current = Number((snapshot.data() || {}).qty) || 0;
          var next = current + amount;
          if (next < 0) throw new Error("المخزون مش كفاية.");
          transaction.update(ref, { qty: next });
          return next;
        });
      });
    },
    listSuppliers: function () { return listCollection(COLLECTIONS.suppliers); },
    saveSupplier: function (supplier) { return saveRecord(COLLECTIONS.suppliers, supplier); },
    deleteSupplier: function (id) { return deleteRecord(COLLECTIONS.suppliers, id); },
    addSale: function (sale) {
      if (!sale || typeof sale !== "object" || Array.isArray(sale)) {
        return Promise.reject(new Error("بيانات البيع لازم تكون كائن."));
      }
      var saleWithId = Object.assign({}, sale, { id: sale.id || newId() });
      return saveRecord(COLLECTIONS.sales, saleWithId);
    },
    voidSale: voidSale,
    listSales: listSales,
    onItems: onItems
  };

  root.PH = root.PH || {};
  root.PH.store = store;
})(typeof window !== "undefined" ? window : globalThis);
