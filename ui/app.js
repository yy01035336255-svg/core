document.getElementById("demo-open").addEventListener("click", function () { CoreUI.modal.open("demo-modal"); });
  document.getElementById("modal-save").addEventListener("click", function () {
    CoreUI.modal.close("demo-modal");
    CoreUI.toast("اتحفظ", "ok");
  });
  document.getElementById("demo-save").addEventListener("click", function () { CoreUI.toast("اتحفظ", "ok"); });
  document.getElementById("demo-confirm").addEventListener("click", function () {
    CoreUI.modal.confirm({ title: "حذف الصنف", body: "مش هينفع ترجّعه بعد كده.", ok: "احذف", danger: true })
      .then(function (yes) { CoreUI.toast(yes ? "اتحذف" : "اتلغى", yes ? "bad" : ""); });
  });
  document.getElementById("demo-toast").addEventListener("click", function () { CoreUI.toast("ده تنبيه تجريبي"); });

if (window.CoreShell) CoreShell.mount({ name: "المكوّنات", logo: "../shared/logo.svg", hub: "../hub/" });
