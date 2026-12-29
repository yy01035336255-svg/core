/* ============================================================
   أيقونات الأكاديمية — SVG مرسومة، صفر إيموجي
   ------------------------------------------------------------
   كل أيقونة نفس المقاس (24×24)، نفس سماكة الخط (1.8)، نفس الزوايا
   المدوّرة، وفيها لمسة لون فاتحة عشان تبان مرسومة مش رموز.
   الاستخدام: window.ACADEMY_ICON("trophy") بيرجّع HTML للسVG.
   و window.ACADEMY_ICONIFY(html) بيحوّل أي إيموجي قديم لأيقونة مرسومة.
   ============================================================ */
(function (root) {
  "use strict";

  var C = { gold: "#F5B301", goldSoft: "#FFE9A8", navy: "#1B2233", blue: "#2F6FED", blueSoft: "#DCE8FF",
            green: "#2E9E5B", greenSoft: "#DDF3E4", red: "#D8483C", redSoft: "#FBE0DC",
            violet: "#7A5AF8", violetSoft: "#EAE3FF", sky: "#0FA3B1", skySoft: "#D8F3F5" };

  function svg(body, extra) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" ' + (extra || "") + ">" + body + "</svg>";
  }
  function st(d) { return '<path d="' + d + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'; }

  var I = {};

  I.home = svg('<path d="M4 10.6 12 4l8 6.6V19a1.4 1.4 0 0 1-1.4 1.4h-3.2v-5.2H8.6v5.2H5.4A1.4 1.4 0 0 1 4 19z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/>');
  I.grid = svg('<rect x="4" y="4" width="7" height="7" rx="2" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><rect x="13" y="4" width="7" height="7" rx="2" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8"/><rect x="4" y="13" width="7" height="7" rx="2" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.8"/><rect x="13" y="13" width="7" height="7" rx="2" fill="' + C.violetSoft + '" stroke="' + C.violet + '" stroke-width="1.8"/>');
  I.star = svg('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.6 9.7l5.8-.8z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/>');
  I.user = svg('<circle cx="12" cy="8.6" r="3.6" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M4.8 20c.6-3.6 3.6-5.6 7.2-5.6s6.6 2 7.2 5.6" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.trophy = svg('<path d="M8 4h8v4.2a4 4 0 0 1-8 0z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 5.4H5.2a2.8 2.8 0 0 0 2.8 4M16 5.4h2.8a2.8 2.8 0 0 1-2.8 4" stroke="' + C.gold + '" stroke-width="1.8" stroke-linecap="round"/><path d="M12 12.6V16m-3 4h6" stroke="' + C.navy + '" stroke-width="1.8" stroke-linecap="round"/><path d="M9.4 20h5.2l-.6-2.2H10z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.4" stroke-linejoin="round"/>');
  I.play = svg('<rect x="3.4" y="5" width="17.2" height="14" rx="4" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M10.2 9.4 15 12l-4.8 2.6z" fill="' + C.blue + '"/>');
  I.books = svg('<path d="M4 6.4c2.6-1.2 5.2-1.2 7.4.4v11c-2.2-1.6-4.8-1.6-7.4-.4z" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 6.4c-2.6-1.2-5.2-1.2-7.4.4v11c2.2-1.6 4.8-1.6 7.4-.4z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/>');
  I.key = svg('<circle cx="8.4" cy="8.4" r="3.6" fill="' + C.violetSoft + '" stroke="' + C.violet + '" stroke-width="1.8"/><path d="M11 11l8 8m-2.4-2.4 1.8-1.8m-4.2 0 1.6-1.6" stroke="' + C.violet + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.bell = svg('<path d="M7 10a5 5 0 0 1 10 0c0 3 .8 4.4 1.6 5.2H5.4C6.2 14.4 7 13 7 10z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 18.4a2.2 2.2 0 0 0 4 0" stroke="' + C.gold + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.gear = svg('<circle cx="12" cy="12" r="3.2" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M12 3.6v2m0 12.8v2M3.6 12h2m12.8 0h2M6 6l1.4 1.4m9.2 9.2L18 18M18 6l-1.4 1.4M7.4 16.6 6 18" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.headset = svg('<path d="M5.6 14v-2a6.4 6.4 0 0 1 12.8 0v2" stroke="' + C.sky + '" stroke-width="1.8" stroke-linecap="round"/><rect x="3.4" y="13.4" width="3.6" height="6" rx="1.8" fill="' + C.skySoft + '" stroke="' + C.sky + '" stroke-width="1.8"/><rect x="17" y="13.4" width="3.6" height="6" rx="1.8" fill="' + C.skySoft + '" stroke="' + C.sky + '" stroke-width="1.8"/><path d="M18.8 19.4c0 1.4-1.6 2.2-3.4 2.2" stroke="' + C.sky + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.info = svg('<circle cx="12" cy="12" r="8.4" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M12 11v5.2" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="8" r="1.1" fill="' + C.blue + '"/>');
  I.logout = svg('<path d="M14 5.4H7.4A1.4 1.4 0 0 0 6 6.8v10.4a1.4 1.4 0 0 0 1.4 1.4H14" stroke="' + C.red + '" stroke-width="1.8" stroke-linecap="round"/><path d="M12.6 12h7.2m-2.6-2.6L20 12l-2.8 2.6" stroke="' + C.red + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');
  I.check = svg('<circle cx="12" cy="12" r="8.6" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.6"/><path d="M8.4 12.2l2.6 2.6 4.6-5" stroke="' + C.green + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
  I.chart = svg('<rect x="4" y="12" width="3.6" height="8" rx="1.4" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.6"/><rect x="10.2" y="7" width="3.6" height="13" rx="1.4" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.6"/><rect x="16.4" y="10" width="3.6" height="10" rx="1.4" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.6"/>');
  I.pin = svg('<path d="M12 20s6-5.2 6-9.4A6 6 0 0 0 6 10.6C6 14.8 12 20 12 20z" fill="' + C.redSoft + '" stroke="' + C.red + '" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10.4" r="2.2" fill="#fff" stroke="' + C.red + '" stroke-width="1.6"/>');
  I.medal = svg('<circle cx="12" cy="14.6" r="4.4" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8"/><path d="M9.2 10.4 7 4h10l-2.2 6.4" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');
  I.crown = svg('<path d="M4.6 17.4 3.4 8l4.6 3L12 5.6 16 11l4.6-3-1.2 9.4z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 20h14" stroke="' + C.gold + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.search = svg('<circle cx="11" cy="11" r="5.6" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M15.4 15.4 20 20" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.trash = svg('<path d="M5.6 7.4h12.8M9.4 7.4V5.2h5.2v2.2M7.2 7.4l.8 11.4h8l.8-11.4" stroke="' + C.red + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');
  I.download = svg('<path d="M12 4.6v9.2m-3.4-3.2L12 14l3.4-3.4" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 16.4v1.8a1.4 1.4 0 0 0 1.4 1.4h10a1.4 1.4 0 0 0 1.4-1.4v-1.8" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.upload = svg('<path d="M12 14V4.8m-3.4 3.2L12 4.8l3.4 3.2" stroke="' + C.green + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 16.4v1.8a1.4 1.4 0 0 0 1.4 1.4h10a1.4 1.4 0 0 0 1.4-1.4v-1.8" stroke="' + C.green + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.back = svg(st("M14.4 6 8.4 12l6 6"));
  I.next = svg(st("M9.6 6l6 6-6 6"));
  I.robot = svg('<rect x="4.6" y="7.4" width="14.8" height="11.2" rx="4" fill="' + C.violetSoft + '" stroke="' + C.violet + '" stroke-width="1.8"/><circle cx="9.4" cy="12.6" r="1.4" fill="' + C.violet + '"/><circle cx="14.6" cy="12.6" r="1.4" fill="' + C.violet + '"/><path d="M12 7.4V4.8m-2 14.2h4" stroke="' + C.violet + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.puzzle = svg('<path d="M10 4.6a1.8 1.8 0 0 1 3.6 0c0 .8-.4 1.2-.4 1.8h3.2a1 1 0 0 1 1 1v3.2c.6 0 1-.4 1.8-.4a1.8 1.8 0 0 1 0 3.6c-.8 0-1.2-.4-1.8-.4v3.2a1 1 0 0 1-1 1h-3.2c0-.6.4-1 .4-1.8a1.8 1.8 0 0 0-3.6 0c0 .8.4 1.2.4 1.8H7.2a1 1 0 0 1-1-1v-3.2c-.6 0-1 .4-1.8.4a1.8 1.8 0 0 1 0-3.6c.8 0 1.2.4 1.8.4V7.4a1 1 0 0 1 1-1h3.2c0-.6-.4-1-.4-1.8z" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.6" stroke-linejoin="round"/>');
  I.laptop = svg('<rect x="4.6" y="6" width="14.8" height="9.6" rx="2" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8"/><path d="M3 18.4h18" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.code = svg('<path d="M9 8.4 5.4 12 9 15.6m6-7.2L18.6 12 15 15.6" stroke="' + C.navy + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>');
  I.sparkle = svg('<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M18.4 15.6l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.2" stroke-linejoin="round"/>');

  I.heart = svg('<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z" fill="' + C.redSoft + '" stroke="' + C.red + '" stroke-width="1.8" stroke-linejoin="round"/>');
  I.close = svg('<circle cx="12" cy="12" r="8.4" fill="' + C.redSoft + '" stroke="' + C.red + '" stroke-width="1.8"/><path d="M9.2 9.2l5.6 5.6m0-5.6-5.6 5.6" stroke="' + C.red + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.cap = svg('<path d="M3.4 9.6 12 5.4l8.6 4.2L12 13.8z" fill="' + C.goldSoft + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 11.6v4.2c0 1.4 2.2 2.6 5 2.6s5-1.2 5-2.6v-4.2" stroke="' + C.gold + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.book = svg('<path d="M5.6 5.6h9.2a2.4 2.4 0 0 1 2.4 2.4v10.4H8a2.4 2.4 0 0 1-2.4-2.4z" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 15.6h9.2" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.pen = svg('<path d="M15.6 4.8l3.6 3.6L9 18.6l-4.4.8.8-4.4z" fill="' + C.violetSoft + '" stroke="' + C.violet + '" stroke-width="1.8" stroke-linejoin="round"/>');
  I.brain = svg('<path d="M9.4 5.4a2.6 2.6 0 0 0-2.6 2.6 2.8 2.8 0 0 0-1.2 4.6 2.8 2.8 0 0 0 2.2 4.4 2.6 2.6 0 0 0 4.2-1V7.8a2.6 2.6 0 0 0-2.6-2.4z" fill="' + C.violetSoft + '" stroke="' + C.violet + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.6 5.4a2.6 2.6 0 0 1 2.6 2.6 2.8 2.8 0 0 1 1.2 4.6 2.8 2.8 0 0 1-2.2 4.4 2.6 2.6 0 0 1-4.2-1" stroke="' + C.violet + '" stroke-width="1.6" stroke-linejoin="round"/>');
  I.fire = svg('<path d="M12 3.6c3 3.4 5.4 5.8 5.4 9a5.4 5.4 0 0 1-10.8 0c0-1.8.8-3.2 2-4.4.2 1.4.8 2.2 1.8 2.6.6-2.6.4-4.6 1.6-7.2z" fill="' + C.redSoft + '" stroke="' + C.red + '" stroke-width="1.6" stroke-linejoin="round"/>');
  I.clipboard = svg('<rect x="5.6" y="5" width="12.8" height="15" rx="2.4" fill="' + C.skySoft + '" stroke="' + C.sky + '" stroke-width="1.8"/><path d="M9.4 4.4h5.2v2.4H9.4z" fill="#fff" stroke="' + C.sky + '" stroke-width="1.6"/><path d="M9 11h6M9 14.4h6" stroke="' + C.sky + '" stroke-width="1.8" stroke-linecap="round"/>');
  I.flask = svg('<path d="M9.4 4.6h5.2v4.2l3.4 8.2a2 2 0 0 1-1.8 2.8H7.8A2 2 0 0 1 6 17l3.4-8.2z" fill="' + C.greenSoft + '" stroke="' + C.green + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.2 14.6h7.6" stroke="' + C.green + '" stroke-width="1.8"/>');
  I.refresh = svg('<path d="M19 12a7 7 0 1 1-2.2-5.1" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round"/><path d="M19.4 4.6v4.2h-4.2" stroke="' + C.blue + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');
  I.camera = svg('<rect x="4" y="7.4" width="16" height="11" rx="3" fill="' + C.skySoft + '" stroke="' + C.sky + '" stroke-width="1.8"/><circle cx="12" cy="12.8" r="3.2" fill="#fff" stroke="' + C.sky + '" stroke-width="1.8"/><path d="M9.4 7.4 10.6 5h2.8l1.2 2.4" stroke="' + C.sky + '" stroke-width="1.8" stroke-linejoin="round"/>');

  var MAP = {
    "🏠": "home", "📚": "books", "⭐": "star", "🌟": "star", "👤": "user", "🏆": "trophy", "🥇": "medal",
    "🏅": "medal", "▶": "play", "▶️": "play", "🔑": "key", "🔔": "bell", "⚙": "gear", "⚙️": "gear",
    "🎧": "headset", "ℹ": "info", "ℹ️": "info", "🚪": "logout", "✓": "check", "✅": "check",
    "📊": "chart", "📌": "pin", "💻": "laptop", "🤖": "robot", "🧩": "puzzle", "🔍": "search",
    "🗑": "trash", "🗑️": "trash", "⬇": "download", "⬇️": "download", "⬆": "upload", "⬆️": "upload",
    "👑": "crown", "👏": "sparkle", "❌": "close", "🎓": "cap", "📘": "book", "✍": "pen", "🧠": "brain", "🔥": "fire", "📝": "clipboard", "🧪": "flask", "🔄": "refresh", "📷": "camera", "←": "back", "→": "next", "‹": "back", "›": "next"
  };

  function icon(name, extra) {
    if (!name) return "";
    if (I[name]) return I[name].replace("<svg ", "<svg " + (extra ? extra + " " : ""));
    if (MAP[name] && I[MAP[name]]) return icon(MAP[name], extra);
    return ""; /* مش معروف = مفيش رسم، ومفيش نص غريب */
  }

  /* بيحوّل أي إيموجي قديم في نص HTML لأيقونة مرسومة */
  var KEYS = Object.keys(MAP).sort(function (a, b) { return b.length - a.length; });
  function iconify(html) {
    if (typeof html !== "string" || !html) return html;
    var out = html;
    for (var i = 0; i < KEYS.length; i++) {
      var k = KEYS[i];
      var svgHtml = I[MAP[k]];
      if (!svgHtml) continue; /* مدخل فاضي أو مش معروف: مانرسمش حاجة خالص */
      if (out.indexOf(k) === -1) continue;
      out = out.split(k).join('<span class="ic-wrap">' + svgHtml + "</span>");
    }
    return out;
  }

  root.ACADEMY_ICON = icon;
  root.ACADEMY_ICONS = I;
  root.ACADEMY_ICONIFY = iconify;
})(typeof window !== "undefined" ? window : this);
