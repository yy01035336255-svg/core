var ITEMS = [
  { id: "rice", name: "رز مصري ١ كيلو", price: 38 },
  { id: "oil", name: "زيت عافية ١ لتر", price: 92 },
  { id: "sugar", name: "سكر ١ كيلو", price: 34 },
  { id: "tea", name: "شاي العروسة ٢٥٠ جم", price: 48 }
];
var picked = {};
var list = document.getElementById("list");
ITEMS.forEach(function (item) {
  var row = document.createElement("div");
  row.className = "item";
  row.innerHTML = "<span><b>" + item.name + "</b><small>" + item.price + " جنيه</small></span>";
  var btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "ضيف";
  btn.addEventListener("click", function () {
    picked[item.id] = !picked[item.id];
    btn.classList.toggle("on", picked[item.id]);
    btn.textContent = picked[item.id] ? "اتضاف" : "ضيف";
    total();
  });
  row.appendChild(btn);
  list.appendChild(row);
});
function total() {
  var sum = 0;
  ITEMS.forEach(function (item) { if (picked[item.id]) sum += item.price; });
  document.getElementById("total").textContent = sum;
  return sum;
}
document.getElementById("order").addEventListener("click", function () {
  var sum = total();
  document.getElementById("note").textContent = sum
    ? "الطلب جاهز — " + sum + " جنيه. (ده موقع تجريبي، مفيش دفع)"
    : "اختار حاجة الأول";
});
