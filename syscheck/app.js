/* الفحص كله في المتصفح: استعلامات DNS عامة (dns.google) + قاعدة البورتات والثغرات المنشورة (internetdb.shodan.io).
   مفيش سيرفر بتاعنا، ومفيش أي بيانات العميل بتطلع من الجهاز. */
(function () {
  "use strict";
  var BRAND_KEY = "syscheck.brand.v1";
  var REPORT_KEY = "syscheck.report.v1";
  var LEADS_KEY = "syscheck.leads.v1";
  var VERSION = "2.0";
  var SEV = { critical: "حرجة", high: "عالية", medium: "متوسطة", low: "منخفضة", info: "معلومة" };
  var ORDER = ["critical", "high", "medium", "low", "info"];
  var GRADE = [[90, "ممتاز"], [75, "جيد"], [60, "مقبول"], [40, "ضعيف"], [0, "خطر"]];
  var PORTS = {
    21: "FTP", 23: "Telnet", 25: "SMTP", 110: "POP3", 111: "rpcbind", 135: "MSRPC", 139: "NetBIOS",
    143: "IMAP", 445: "SMB", 512: "rexec", 513: "rlogin", 514: "rsh", 873: "rsync", 2049: "NFS",
    2375: "Docker API", 3306: "MySQL", 3389: "RDP", 5432: "PostgreSQL", 5900: "VNC", 5984: "CouchDB",
    6379: "Redis", 6443: "Kubernetes API", 7001: "WebLogic", 9042: "Cassandra", 9200: "Elasticsearch",
    9300: "Elasticsearch", 11211: "Memcached", 15672: "RabbitMQ", 27017: "MongoDB"
  };
  var W = { dns: 12, privateIp: 5, spf: 10, spfPolicy: 8, dmarc: 10, dmarcPolicy: 12, mx: 4,
    caa: 4, dnssec: 4, ports: 22, vulns: 18, surface: 6, eol: 8 };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function plusDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
  function read(key, fallback) { try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
  function grade(score) { if (score == null) return "—"; for (var i = 0; i < GRADE.length; i++) { if (score >= GRADE[i][0]) return GRADE[i][1]; } return "—"; }

  /* ---------- الشبكة ---------- */
  function fetchJson(url, ms) {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, ms) : 0;
    return fetch(url, { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (r.status === 404) return { http: 404 };
        if (!r.ok) return { http: r.status };
        return r.json();
      })
      .catch(function () { if (timer) clearTimeout(timer); return { net: true }; });
  }
  function doh(name, type, dnssec) {
    var url = "https://dns.google/resolve?name=" + encodeURIComponent(name) + "&type=" + encodeURIComponent(type) + (dnssec ? "&do=1" : "");
    function parse(d) {
      if (!d || d.net) return { state: "net" };
      if (d.http) return { state: "http", code: d.http };
      return {
        state: "ok",
        status: typeof d.Status === "number" ? d.Status : 0,
        answers: (d.Answer || []).map(function (a) { return String(a.data == null ? "" : a.data); }),
        ad: d.AD === true
      };
    }
    function once() { return fetchJson(url, 9000).then(parse); }
    return once().then(function (r) { return r.state === "ok" ? r : once(); });
  }
  function normalize(input) {
    var h = String(input || "").trim().toLowerCase();
    h = h.replace(/^[a-z]+:\/\//, "").replace(/^[^@/]*@/, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
    return h;
  }
  function isIpv4(h) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) && h.split(".").every(function (p) { return +p >= 0 && +p <= 255; }); }
  function isDomain(h) { return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h); }
  function isPrivate(ip) {
    var p = ip.split(".").map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] >= 224) return true;
    return false;
  }

  /* ---------- بناء الفحوصات ---------- */
  function dnsChecks(host, r) {
    var out = [];
    var a = r[0], mx = r[1], txt = r[2], dmarc = r[3], caa = r[4], ns = r[5];
    var netDown = [a, mx, txt, dmarc, caa, ns].every(function (x) { return x.state !== "ok"; });
    if (netDown) {
      ["dns", "spf", "dmarc", "mx", "caa", "dnssec"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: "استعلامات DNS مش راجعة من الشبكة" });
      });
      return { checks: out, ip: "" };
    }
    var nx = a.state === "ok" && a.status === 3;
    var hasNs = ns.state === "ok" && ns.answers.length > 0;
    var ip = (a.state === "ok" ? a.answers.filter(isIpv4)[0] : "") || "";
    if (nx || (a.state === "ok" && !ip && !hasNs)) {
      out.push({ key: "dns", weight: W.dns, status: "fail", severity: "critical",
        title: nx ? "الدومين مش موجود في DNS" : "الدومين مش متسجل أو مش مربوط بأي سيرفر",
        evidence: "استعلام A على " + host + " رجع " + (nx ? "NXDOMAIN (الدومين مش مسجّل أو منتهي)." : "فاضي، ومفيش سجلات NS كمان."),
        impact: "الموقع مش هيفتح لأي حد، وأي فحص تاني مالوش معنى من غير دومين شغال.",
        fix: ["اتأكد إن الدومين متسجل ومش منتهي", "اربط الدومين بالاستضافة وأضف سجل A أو CNAME", "استنى انتشار DNS (من دقايق لساعات) وجرّب الفحص تاني"],
        refs: ["DNS · RFC 1035"] });
      ["spf", "dmarc", "mx", "caa", "dnssec"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: "الدومين مش بيرد، فالفحص مش ممكن" });
      });
      return { checks: out, ip: "" };
    }
    if (!ip) {
      out.push({ key: "dns", weight: W.dns, status: "fail", severity: "high",
        title: "مفيش سجل A للدومين",
        evidence: "الدومين ليه سجلات NS (" + ns.answers.join(", ") + ") بس مفيش سجل A بيرجّع عنوان IPv4.",
        impact: "المتصفحات مش هتوصل للموقع بالعنوان الأساسي.",
        fix: ["أضف سجل A للآيبي الصح عند مزوّد الدومين", "لو بتستخدم CDN، اتأكد إن السجل اتحوّل صح"],
        refs: ["DNS A record"] });
    } else {
      out.push({ key: "dns", weight: W.dns, status: "pass",
        evidence: "سجل A بيرجّع: " + ip + (ns.answers.length ? " · السيرفرات المسؤولة: " + ns.answers.slice(0, 3).join(", ") : "") });
    }

    if (ip) {
      if (isPrivate(ip)) {
        out.push({ key: "privateIp", weight: W.privateIp, status: "fail", severity: "high",
          title: "الدومين مربوط بعنوان داخلي (private IP)",
          evidence: "سجل A بيرجّع " + ip + "، وده عنوان من شبكة داخلية مش منشور على الإنترنت.",
          impact: "الزوار من برّه مش هيوصلوا، والخدمة الداخلية بقت مكشوفة بالاسم.",
          fix: ["غيّر سجل A للعنوان العام (public IP)", "لو الخدمة داخلية، شيلها من DNS العام"],
          refs: ["RFC 1918"] });
      } else {
        out.push({ key: "privateIp", weight: W.privateIp, status: "pass", evidence: "العنوان " + ip + " عنوان عام صالح للنشر." });
      }
    }

    if (txt.state === "ok") {
      var recs = txt.answers.filter(function (t) { return /^v=spf1(\s|$)/i.test(t.trim()); });
      if (!recs.length) {
        out.push({ key: "spf", weight: W.spf, status: "fail", severity: "high",
          title: "مفيش SPF · أي حد يقدر يزوّر بريد باسم الدومين",
          evidence: "سجلات TXT على " + host + " مفيش فيها v=spf1" + (txt.answers.length ? " (الم وجود: " + txt.answers.slice(0, 3).join(" | ") + ")" : " (مفيش سجلات TXT خالص)."),
          impact: "انتحال بريد (spoofing) باسمك، ورسايلك الحقيقية تروح سبام عند العملاء.",
          fix: ["أضف سجل TXT فيه: v=spf1 include:<مزوّد البريد> -all", "ابدأ بـ ~all أسبوع للاختبار وبعدين -all", "راجع كل المصادر اللي بتبعت بريد باسمك"],
          refs: ["SPF · RFC 7208", "CWE-290"] });
      } else if (recs.length > 1) {
        out.push({ key: "spf", weight: W.spf, status: "fail", severity: "high",
          title: "أكتر من سجل SPF · الإعداد غلط",
          evidence: recs.length + " سجلات SPF: " + recs.join(" | "),
          impact: "وجود أكتر من سجل SPF بيلغي التحقق (permerror) عند المستقبِل، فالبريد بيتهزق أو يترفض.",
          fix: ["دمج كل السجلات في سجل واحد", "شيل السجلات القديمة من DNS"],
          refs: ["SPF · RFC 7208 §3.2"] });
      } else {
        var rec = recs[0];
        out.push({ key: "spf", weight: W.spf, status: "pass", evidence: "سجل SPF: " + rec });
        var m = rec.match(/([+\-~?]?)\ball\b/i);
        var q = m ? (m[1] || "+") : "";
        if (!m) {
          out.push({ key: "spfPolicy", weight: W.spfPolicy, status: "warn", severity: "medium",
            title: "سجل SPF من غير all · مفيش سياسة واضحة",
            evidence: "السجل " + rec + " مش فيه all في الآخر.",
            impact: "المستقبِل مش عارف يعمل إيه مع المرسل المنتحل، والنتيجة الافتراضية إنه يقبل (neutral).",
            fix: ["زوّد -all في آخر السجل", "اختبر بـ ~all الأول لو مش متأكد من كل المصادر"],
            refs: ["SPF · RFC 7208"] });
        } else if (q === "+" || q === "?") {
          out.push({ key: "spfPolicy", weight: W.spfPolicy, status: "fail", severity: "high",
            title: "سياسة SPF مفتوحة · أي سيرفر يقدر يبعت باسمك",
            evidence: "السجل " + rec + " فيه " + q + "all، ومعناها إن أي سيرفر على الإنترنت يعدّي.",
            impact: "الحماية من انتحال البريد صفر: المنتحل بيعدّي التحقق بنجاح.",
            fix: ["غيّر " + q + "all لـ -all", "لو محتاج تدرّج، استخدم ~all أسبوع وبعدين -all"],
            refs: ["SPF · RFC 7208", "CWE-290"] });
        } else if (q === "~") {
          out.push({ key: "spfPolicy", weight: W.spfPolicy, status: "warn", severity: "low",
            title: "SPF بـ ~all · تحذير مش رفض",
            evidence: "السجل " + rec + " بيقول ~all (softfail).",
            impact: "المرسل المنتحل بيتعلّم عليه كأنه مشبوه، بس مش بيترفض.",
            fix: ["بعد ما تتأكد إن كل المصادر مسجّلة، حوّل ~all لـ -all"],
            refs: ["SPF · RFC 7208"] });
        } else {
          out.push({ key: "spfPolicy", weight: W.spfPolicy, status: "pass", evidence: "السياسة -all: المصادر غير المسجّلة بتترفض." });
        }
      }
    } else {
      out.push({ key: "spf", status: "skip", reason: "استعلام TXT مش راجع" });
    }

    if (dmarc.state === "ok") {
      var dm = dmarc.answers.filter(function (t) { return /^v=DMARC1/i.test(t.trim()); });
      if (!dm.length) {
        out.push({ key: "dmarc", weight: W.dmarc, status: "fail", severity: "high",
          title: "مفيش DMARC · مفيش سياسة تمنع انتحال بريدك",
          evidence: "استعلام TXT على _dmarc." + host + " رجع فاضي.",
          impact: "حتى لو SPF موجود، من غير DMARC مفيش تعليمات للمستقبِل يرفض أو يعزل الرسالة المنتحلة.",
          fix: ["أضف TXT على _dmarc: v=DMARC1; p=none; rua=mailto:<بريدك>", "راقب التقارير أسبوعين، وبعدين p=quarantine ثم p=reject"],
          refs: ["DMARC · RFC 7489"] });
      } else {
        out.push({ key: "dmarc", weight: W.dmarc, status: "pass", evidence: "سجل DMARC: " + dm[0] });
        var pm = dm[0].match(/\bp\s*=\s*(none|quarantine|reject)/i);
        var pol = pm ? pm[1].toLowerCase() : "";
        if (!pol) {
          out.push({ key: "dmarcPolicy", weight: W.dmarcPolicy, status: "fail", severity: "high",
            title: "سجل DMARC من غير p= · السياسة مش محددة",
            evidence: dm[0],
            impact: "من غير p=، السلوك الافتراضي هو p=none، يعني مراقبة بس ومفيش حماية.",
            fix: ["حدّد السياسة صريح: p=quarantine أو p=reject"],
            refs: ["DMARC · RFC 7489 §6.3"] });
        } else if (pol === "none") {
          out.push({ key: "dmarcPolicy", weight: W.dmarcPolicy, status: "warn", severity: "medium",
            title: "DMARC على p=none · مراقبة بس ومفيش حماية",
            evidence: dm[0],
            impact: "السجل موجود شكليًا لكنه مش بيمنع أي رسالة منتحلة. دي أشهر نقطة الناس بتفتكرها حماية وهي مش كده.",
            fix: ["راقب تقارير rua لمدة أسبوعين", "غيّر لـ p=quarantine وبعدها p=reject"],
            refs: ["DMARC · RFC 7489"] });
        } else if (pol === "quarantine") {
          out.push({ key: "dmarcPolicy", weight: W.dmarcPolicy, status: "warn", severity: "low",
            title: "DMARC على p=quarantine · عزل مش رفض",
            evidence: dm[0],
            impact: "الرسائل المنتحلة بتتحط في السبام بدل ما تترفض.",
            fix: ["لما التقارير تبقى نضيفة، ارفعها لـ p=reject"],
            refs: ["DMARC · RFC 7489"] });
        } else {
          out.push({ key: "dmarcPolicy", weight: W.dmarcPolicy, status: "pass", evidence: "السياسة p=reject: الرسائل المنتحلة بتترفض." });
        }
      }
    } else {
      out.push({ key: "dmarc", status: "skip", reason: "استعلام _dmarc مش راجع" });
    }

    if (mx.state === "ok") {
      var usesMail = (txt.state === "ok" && txt.answers.some(function (t) { return /^v=spf1/i.test(t.trim()); }));
      if (!mx.answers.length) {
        out.push({ key: "mx", weight: W.mx, status: usesMail ? "warn" : "pass", severity: "medium",
          title: "مفيش سجلات بريد (MX)",
          evidence: "استعلام MX على " + host + " رجع فاضي.",
          impact: usesMail ? "عندك SPF (يعني بتبعت بريد باسم الدومين) بس مش بتستقبل عليه. ده إعداد ناقص." : "مش هتقدر تستقبل بريد على الدومين ده، وده عادي لو الدومين مش للبريد.",
          fix: usesMail ? ["أضف سجلات MX من مزوّد البريد اللي بتستخدمه"] : ["لو محتاج بريد على الدومين، أضف MX من مزوّد البريد"],
          refs: ["DNS MX"] });
      } else {
        out.push({ key: "mx", weight: W.mx, status: "pass", evidence: "سجلات MX: " + mx.answers.slice(0, 3).join(", ") });
      }
    } else {
      out.push({ key: "mx", status: "skip", reason: "استعلام MX مش راجع" });
    }

    if (caa.state === "ok") {
      if (!caa.answers.length) {
        out.push({ key: "caa", weight: W.caa, status: "warn", severity: "low",
          title: "مفيش CAA · أي جهة إصدار شهادات تقدر تصدر شهادة لدومينك",
          evidence: "استعلام CAA على " + host + " رجع فاضي.",
          impact: "لو حد قدر يثبت ملكية الدومين لدقيقة، يقدر يطلع شهادة SSL باسمك.",
          fix: ["أضف سجل CAA يحدد جهات الإصدار المسموحة، مثال: 0 issue \"letsencrypt.org\""],
          refs: ["CAA · RFC 8659"] });
      } else {
        out.push({ key: "caa", weight: W.caa, status: "pass", evidence: "سجل CAA: " + caa.answers.slice(0, 3).join(" | ") });
      }
    } else {
      out.push({ key: "caa", status: "skip", reason: "استعلام CAA مش راجع" });
    }

    if (a.state === "ok") {
      if (a.ad) {
        out.push({ key: "dnssec", weight: W.dnssec, status: "pass", evidence: "الرد موقّع ومتحقَّق منه بـ DNSSEC." });
      } else {
        out.push({ key: "dnssec", weight: W.dnssec, status: "warn", severity: "low",
          title: "DNSSEC مش مفعّل",
          evidence: "رد DNS مش موقّع (AD = false) على " + host + ".",
          impact: "مفيش حماية من تسميم ذاكرة DNS (cache poisoning). الخطر عمليًا منخفض لكنه إضافة رخيصة.",
          fix: ["فعّل DNSSEC من مزوّد الدومين", "اتأكد إن السجلات (DS) اتحطت عند المسجّل"],
          refs: ["DNSSEC · RFC 4033"] });
      }
    } else {
      out.push({ key: "dnssec", status: "skip", reason: "استعلام DNS مش راجع" });
    }
    return { checks: out, ip: ip };
  }

  function ipChecks(ip, db) {
    var out = [];
    if (!db || db.net) {
      ["ports", "vulns", "surface", "eol"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: "قاعدة البيانات المنشورة مش راجعة من الشبكة" });
      });
      return out;
    }
    if (db.http === 404) {
      ["ports", "vulns", "surface", "eol"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: "مفيش بيانات فحص منشورة للآيبي " + ip + " (السيرفر مش متفحوص أو محجوب)" });
      });
      return out;
    }
    if (db.http) {
      ["ports", "vulns", "surface", "eol"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: "قاعدة البيانات ردت بخطأ " + db.http });
      });
      return out;
    }
    var ports = (db.ports || []).map(Number).sort(function (x, y) { return x - y; });
    var vulns = db.vulns || [];
    var tags = db.tags || [];
    var hosts = db.hostnames || [];
    var edge = tags.indexOf("cdn") !== -1 || tags.indexOf("cloud") !== -1;
    if (edge) {
      var why = "الآيبي " + ip + " تابع لشبكة توصيل (CDN): البورتات والثغرات المسجلة دي بتاعة الحافة، مش سيرفرك الأصلي، فمش محسوبة في الدرجة." +
        (ports.length ? "\nالبورتات المسجلة على الحافة: " + ports.join(", ") : "");
      ["ports", "vulns", "surface", "eol"].forEach(function (k) {
        out.push({ key: k, status: "skip", reason: why });
      });
      return out;
    }
    var risky = ports.filter(function (p) { return PORTS[p]; });
    var extra = "";
    if (hosts.length) extra = "\nأسماء مرتبطة بالآيبي: " + hosts.slice(0, 5).join(", ");
    if (edge) extra += "\nالآيبي تابع لشبكة توصيل/CDN، فالبورتات دي بتاعة الحافة مش السيرفر الأصلي.";

    if (!ports.length) {
      out.push({ key: "ports", weight: W.ports, status: "pass",
        evidence: "قاعدة البيانات المنشورة مفيهاش أي بورت مفتوح مسجّل على " + ip + "." + extra });
      out.push({ key: "surface", weight: W.surface, status: "pass", evidence: "مفيش بورتات مفتوحة مسجّلة، فسطح الهجوم الخارجي صغير." });
    } else if (risky.length) {
      out.push({ key: "ports", weight: W.ports, status: "fail", severity: "critical",
        title: "بورتات حساسة مفتوحة على الإنترنت",
        evidence: "على " + ip + " مفتوح: " + risky.map(function (p) { return p + " (" + PORTS[p] + ")"; }).join(", ") + "\nكل البورتات المسجلة: " + ports.join(", ") + extra,
        impact: "قواعد بيانات أو إدارة سيرفر مكشوفة على الإنترنت = أخطر باب لدخول غير مصرح، وكثير منها بيشتغل من غير كلمة سر.",
        fix: ["اقفل البورتات دي من الجدار الناري فورًا", "افتح الوصول على عناوين معروفة بس أو من خلال VPN", "غيّر كلمات السر وتأكد إن فيه نسخة احتياطية سليمة"],
        refs: ["CWE-284", "CIS Control 4"] });
      out.push({ key: "surface", weight: W.surface, status: ports.length > 8 ? "warn" : "pass", severity: "medium",
        title: "سطح هجوم واسع",
        impact: "كل بورت زيادة = احتمال خطأ إعداد واحد يفتح الباب، وصعب تتابع تحديثاتها كلها.",
        evidence: ports.length + " بورت مفتوح: " + ports.join(", "),
        fix: ["اعمل جرد بالخدمات المحتاجة بس", "اقفل الباقي من الجدار الناري"],
        refs: ["CWE-284"] });
    } else {
      out.push({ key: "ports", weight: W.ports, status: "pass",
        evidence: "مفيش بورتات حساسة. المفتوح: " + ports.join(", ") + extra });
      out.push({ key: "surface", weight: W.surface, status: ports.length > 8 ? "warn" : "pass", severity: "medium",
        title: "سطح هجوم واسع",
        impact: "كل بورت زيادة = احتمال خطأ إعداد واحد يفتح الباب.",
        evidence: ports.length + " بورت مفتوح: " + ports.join(", "),
        fix: ["اعمل جرد بالخدمات المحتاجة بس", "اقفل الباقي من الجدار الناري"],
        refs: ["CWE-284"] });
    }

    if (vulns.length) {
      out.push({ key: "vulns", weight: W.vulns, status: "fail", severity: "high",
        title: "ثغرات معروفة مسجلة على الآيبي",
        evidence: vulns.length + " ثغرة: " + vulns.slice(0, 8).join(", ") + (vulns.length > 8 ? " و" + (vulns.length - 8) + " غيرها" : ""),
        impact: "خدمة قديمة فيها ثغرة معروفة = استغلال جاهز ومتاح على النت.",
        fix: ["حدّث الخدمات اللي عليها الثغرات", "شيل أي خدمة مش مستخدمة", "راجع الثغرة على NVD وOSV قبل ما تقرر"],
        refs: ["CWE-1104"] });
    } else {
      out.push({ key: "vulns", weight: W.vulns, status: "pass", evidence: "مفيش ثغرات مسجلة على الآيبي في القاعدة المنشورة." });
    }

    var eol = tags.filter(function (t) { return /^eol-/.test(t); });
    if (eol.length) {
      out.push({ key: "eol", weight: W.eol, status: "fail", severity: "medium",
        title: "نظام تشغيل انتهى دعمه",
        evidence: "القاعدة مصنّفة الآيبي: " + eol.join(", "),
        impact: "نظام مش بياخد تحديثات أمان، فأي ثغرة جديدة بتفضل مفتوحة.",
        fix: ["خطّط للترقية لنظام مدعوم", "اعزل السيرفر وحدّد الوصول ليه"],
        refs: ["CWE-1104"] });
    } else {
      out.push({ key: "eol", weight: W.eol, status: "pass", evidence: "مفيش تصنيف نظام منتهي الدعم على الآيبي." });
    }
    return out;
  }

  /* ---------- تشغيل الفحص ---------- */
  var SHORT = { dns: "وجود الدومين", privateIp: "عنوان عام", spf: "سجل SPF", spfPolicy: "سياسة SPF",
    dmarc: "سجل DMARC", dmarcPolicy: "سياسة DMARC", mx: "بريد MX", caa: "سجل CAA", dnssec: "DNSSEC",
    ports: "البورتات", vulns: "الثغرات المسجلة", surface: "سطح الهجوم", eol: "دعم النظام" };
  var FALLBACK = { surface: "سطح هجوم واسع" };

  function scan(target, customer) {
    var host = normalize(target);
    var isIp = isIpv4(host);
    var t0 = Date.now();
    var dnsP = isIp ? Promise.resolve(null) : Promise.all([
      doh(host, "A", true), doh(host, "MX"), doh(host, "TXT"), doh("_dmarc." + host, "TXT"), doh(host, "CAA"), doh(host, "NS")
    ]);
    return dnsP.then(function (r) {
      var checks = [], ip = isIp ? host : "";
      if (isIp) {
        ["dns", "spf", "spfPolicy", "dmarc", "dmarcPolicy", "mx", "caa", "dnssec"].forEach(function (k) {
          checks.push({ key: k, status: "skip", reason: "المدخل عنوان IP، فحوصات الدومين مش منطبقة" });
        });
        checks.push(isPrivate(host)
          ? { key: "privateIp", weight: W.privateIp, status: "fail", severity: "high", title: "العنوان داخلي (private IP)",
              evidence: "المدخل " + host + " عنوان من شبكة داخلية مش منشور على الإنترنت.",
              impact: "مش ممكن حد يوصله من برّه، ولو ده عنوان سيرفر داخلي فهو مش المفروض يتحسب كواجهة عامة.",
              fix: ["استخدم العنوان العام للسيرفر"], refs: ["RFC 1918"] }
          : { key: "privateIp", weight: W.privateIp, status: "pass", evidence: "العنوان " + host + " عنوان عام صالح للنشر." });
      } else {
        var d = dnsChecks(host, r);
        checks = d.checks;
        ip = d.ip;
      }
      if (!ip) return { checks: checks, ip: "" };
      return fetchJson("https://internetdb.shodan.io/" + encodeURIComponent(ip), 9000).then(function (db) {
        return { checks: checks.concat(ipChecks(ip, db)), ip: ip };
      });
    }).then(function (res) {
      return buildReport(host, customer, res.checks, res.ip, Date.now() - t0);
    });
  }

  function scoreOf(checks) {
    var earned = 0, avail = 0;
    checks.forEach(function (c) {
      if (c.status === "skip") return;
      var w = c.weight || 0;
      avail += w;
      if (c.status === "pass") earned += w;
      else if (c.status === "warn") earned += w * 0.5;
    });
    if (avail < 25) return null;
    return Math.round(earned * 100 / avail);
  }

  function buildReport(host, customer, checks, ip, ms) {
    var counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    var problems = checks.filter(function (c) { return c.status === "fail" || c.status === "warn"; })
      .map(function (c) {
        return { id: "F-" + c.key.toUpperCase(), title: c.title || FALLBACK[c.key] || "ملاحظة",
          severity: c.severity || "medium", cwe: (c.refs && c.refs.length ? c.refs[c.refs.length - 1] : ""),
          evidence: c.evidence || "", impact: c.impact || "", fix: c.fix || [], refs: c.refs || [],
          key: c.key, status: c.status };
      })
      .sort(function (a, b) {
        var d = ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity);
        if (d) return d;
        return (a.status === "fail" ? 0 : 1) - (b.status === "fail" ? 0 : 1);
      });
    problems.forEach(function (f) { counts[f.severity] = (counts[f.severity] || 0) + 1; });

    var score = ip ? scoreOf(checks) : null;
    var done = checks.filter(function (c) { return c.status !== "skip"; });
    var skipped = checks.filter(function (c) { return c.status === "skip"; });
    var passed = done.filter(function (c) { return c.status === "pass"; });
    var fixed = function (f) { return (f.fix && f.fix[0]) || f.title; };
    var urgent = problems.filter(function (f) { return f.severity === "critical" || f.severity === "high"; });
    var middling = problems.filter(function (f) { return f.severity === "medium" || f.severity === "low"; });

    var plan7 = urgent.map(fixed);
    if (!plan7.length) plan7 = ["مفيش حاجة عاجلة دلوقتي: راجع الملاحظات المتوسطة تحت وأقفلها في وقتك"];
    var plan30 = middling.map(fixed);
    if (skipped.length) plan30.push("افحص النقط اللي مش متاحة (" + skipped.map(function (c) { return SHORT[c.key] || c.key; }).join("، ") + ") لما تتاح بياناتها");
    if (!plan30.length) plan30 = ["مراجعة البورتات المفتوحة وقفل غير المستخدم", "تثبيت إعداد البريد (SPF/DMARC) ومنع الانتحال"];
    var plan90 = ["فحص دوري كل 3 شهور ومقارنة النتيجة بالنهارده",
      "تنبيه عند أي تغيير في سجلات DNS أو فتح بورت جديد",
      "مراجعة صلاحيات الوصول والنسخ الاحتياطي"];

    var summary = [];
    if (!ip) {
      summary.push("الفحص وقف عند أول خطوة: " + host + " مش بيرجّع عنوان IP، فمفيش فحص أمني ممكن يتعمل عليه.");
      summary.push("أول حاجة تتظبط هي إن الدومين يشتغل ويرجّع عنوان، وبعدها الفحص هيكمل لوحده.");
    } else if (score == null) {
      summary.push("الفحص مكمّلش: البيانات اللي رجعت مش كفاية لحساب درجة على " + host + " (اتفحص " + done.length + " فحص من " + checks.length + "). جرّب تاني بعد شوية.");
    } else {
      summary.push("اتفحص " + done.length + " فحص من " + checks.length + " على " + host + "، والنتيجة " + score + " من 100 (تقييم: " + grade(score) + ").");
      summary.push(passed.length + " فحص عدّى، و" + problems.length + " محتاج مراجعة" + (skipped.length ? "، و" + skipped.length + " مش متاح ومش محسوب في الدرجة" : "") + ".");
      if (counts.critical) summary.push("فيه " + counts.critical + " مشكلة حرجة لازم تتصلح قبل أي حاجة تانية: " + problems.filter(function (f) { return f.severity === "critical"; }).map(function (f) { return f.title; }).join(" · ") + ".");
      else if (counts.high) summary.push("مفيش مشاكل حرجة، بس فيه " + counts.high + " مشكلة عالية الأولوية: " + problems.filter(function (f) { return f.severity === "high"; }).map(function (f) { return f.title; }).join(" · ") + ".");
      else summary.push("مفيش مشاكل حرجة أو عالية.");
      summary.push("الخطة تحت مرتبة: 7 أيام للأساسيات، 30 يوم للتحسين، 90 يوم للمتابعة الدورية.");
    }

    return {
      customer: customer || "عميل", target: host, ip: ip, date: today(), version: VERSION,
      report_id: "SC-" + today().replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
      valid_until: plusDays(30), score: score, grade: score == null ? (ip ? "بيانات مش كافية" : "الدومين مش بيرد") : grade(score), counts: counts,
      summary: summary, findings: problems, plan7: plan7, plan30: plan30, plan90: plan90,
      checks: checks, passed: passed, skipped: skipped, done: done.length, total: checks.length,
      seconds: Math.max(1, Math.round(ms / 1000)), brand: brand,
      scope: [
        "فحص سلبي (passive) للمعلومات المنشورة عن الهدف: سجلات DNS، البورتات المعروفة، والثغرات المسجلة على الآيبي.",
        "مفيش أي محاولة اختراق أو تعطيل أو وصول لبيانات، ومفيش أي طلب على سيرفرات الهدف.",
        "الفحص اتعمل بموافقة صاحب الهدف، والنتائج بتوصف الحالة وقت الفحص فقط.",
        "الدرجة محسوبة من الفحوصات اللي اشتغلت فعلًا؛ أي فحص مش متاح مش محسوب لا لصالح الهدف ولا ضده."
      ]
    };
  }

  /* ---------- العرض ---------- */
  var current = null;
  function bar(key, n, total) {
    var pct = total ? Math.round(n * 100 / total) : 0;
    var color = { critical: "#a51c1c", high: "#b4440b", medium: "#8a6200", low: "#6f6858", info: "#5c5a52" }[key];
    return '<div class="bar"><span style="width:46px">' + SEV[key] + '</span><span class="track"><span class="fill" style="width:' + pct + '%;background:' + color + '"></span></span><b>' + n + '</b></div>';
  }
  function chip(c) {
    var cls = c.status === "pass" ? "ok" : c.status === "warn" ? "warn" : c.status === "fail" ? "fail" : "skip";
    var word = c.status === "pass" ? "عدّى" : c.status === "warn" ? "ملاحظة" : c.status === "fail" ? "فشل" : "مش متاح";
    return '<span class="chip ' + cls + '">' + esc(SHORT[c.key] || c.key) + " · " + word + "</span>";
  }
  function render(report) {
    current = report;
    var total = ORDER.reduce(function (s, k) { return s + (report.counts[k] || 0); }, 0);
    $("r-score").textContent = report.score == null ? "—" : report.score;
    $("r-grade").textContent = report.score == null ? (report.grade || "الفحص مكتملش") : "تقييم: " + grade(report.score);
    $("r-bars").innerHTML = ORDER.map(function (k) { return bar(k, report.counts[k] || 0, total); }).join("");
    $("r-cov").innerHTML = report.checks.map(chip).join("");
    $("r-summary").textContent = report.summary.join(" ");
    $("r-findings").innerHTML = report.findings.length
      ? '<h2 style="font-size:15px;margin:18px 0 2px">الملاحظات (' + report.findings.length + ')</h2>' + report.findings.map(function (f, i) {
          return '<div class="finding ' + esc(f.severity) + '"><div class="fhead"><b>' + (i + 1) + ". " + esc(f.title) + '</b><span class="sev ' + esc(f.severity) + '">' + (SEV[f.severity] || "") + '</span></div>' +
            (f.evidence ? '<div class="kv"><b>الدليل:</b><div class="ev" dir="auto">' + esc(f.evidence) + '</div></div>' : "") +
            (f.impact ? '<div class="kv"><b>الأثر:</b> ' + esc(f.impact) + '</div>' : "") +
            (f.fix && f.fix.length ? '<div class="kv"><b>الإصلاح:</b><ol class="steps">' + f.fix.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol></div>" : "") +
            (f.refs && f.refs.length ? '<div class="kv"><b>مراجع:</b> <span dir="ltr">' + f.refs.map(esc).join(" · ") + "</span></div>" : "") +
            "</div>";
        }).join("")
      : '<p class="hint" style="margin-top:16px">مفيش ملاحظات في الفحوصات اللي اشتغلت.</p>';

    var passedHtml = report.passed.length
      ? '<details' + (report.findings.length ? "" : " open") + '><summary>فحوصات عدّت (' + report.passed.length + ')</summary><ul class="plain">' +
        report.passed.map(function (c) { return '<li><span class="k">' + esc(SHORT[c.key] || c.key) + ':</span><span class="v">' + esc(c.evidence || "تمام") + "</span></li>"; }).join("") +
        "</ul></details>"
      : "";
    var skipHtml = report.skipped.length
      ? '<details><summary>فحوصات مش متاحة (' + report.skipped.length + ')</summary><ul class="plain">' +
        report.skipped.map(function (c) { return '<li><span class="k">' + esc(SHORT[c.key] || c.key) + ':</span><span class="v">' + esc(c.reason || "مش متاح") + "</span></li>"; }).join("") +
        "</ul><p>النقط دي مش محسوبة في الدرجة. معناها إن المصدر مالوش بيانات، مش إن الهدف سليم فيها.</p></details>"
      : "";
    $("r-passed").innerHTML = passedHtml + skipHtml;

    $("result").hidden = false;
    write(REPORT_KEY, report);
    var leads = read(LEADS_KEY, []);
    leads.unshift({ at: new Date().toISOString(), customer: report.customer, target: report.target, score: report.score, report_id: report.report_id });
    write(LEADS_KEY, leads.slice(0, 30));
    paintLeads();
    $("result").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function paintLeads() {
    var leads = read(LEADS_KEY, []);
    if (!leads.length) { $("leads-card").hidden = true; return; }
    $("leads-card").hidden = false;
    $("leads").innerHTML = '<ul class="plain">' + leads.slice(0, 8).map(function (l) {
      return "<li><span>" + esc(l.customer) + " · " + esc(l.target) + " · " + (l.score == null ? "—" : l.score) + "/100 · " + esc((l.at || "").slice(0, 10)) + ' · <span dir="ltr">' + esc(l.report_id || "") + "</span></span></li>";
    }).join("") + "</ul>";
  }

  /* ---------- بيانات النشاط ---------- */
  var brand = read(BRAND_KEY, {});
  function paintBrand() {
    $("brand-name").textContent = brand.name || "افحص نظامي";
    $("b-name").value = brand.name || "";
    $("b-phone").value = brand.phone || "";
    $("b-email").value = brand.email || "";
    $("b-price").value = brand.price || "";
  }
  $("open-brand").addEventListener("click", function () {
    var open = $("brand-card").hidden;
    $("brand-card").hidden = !open;
    this.setAttribute("aria-expanded", open ? "true" : "false");
  });
  $("save-brand").addEventListener("click", function () {
    brand = { name: $("b-name").value.trim(), phone: $("b-phone").value.trim(), email: $("b-email").value.trim(), price: $("b-price").value.trim() };
    write(BRAND_KEY, brand);
    paintBrand();
    $("brand-msg").textContent = write(BRAND_KEY, brand) ? "اتحفظ على جهازك." : "المتصفح مش سامح بالتخزين، فمش هيتحفظ حاجة.";
  });

  /* ---------- الفحص من الفورم ---------- */
  $("form").addEventListener("submit", function (event) {
    event.preventDefault();
    var customer = $("f-customer").value.trim();
    var target = normalize($("f-target").value);
    if (!customer) { $("msg").textContent = "اكتب اسم العميل."; $("f-customer").focus(); return; }
    if (!target) { $("msg").textContent = "اكتب الدومين."; $("f-target").focus(); return; }
    if (!isIpv4(target) && !isDomain(target)) { $("msg").textContent = "اكتب الدومين صح، مثال: example.com، أو عنوان IP."; $("f-target").focus(); return; }
    if (!$("f-consent").checked) { $("msg").textContent = "لازم تأكد إن الموقع بتاعك أو عندك إذن بفحصه."; $("f-consent").focus(); return; }
    $("run").disabled = true;
    $("msg").textContent = "بستعلم عن سجلات " + target + "…";
    scan(target, customer).then(function (report) {
      render(report);
      $("run").disabled = false;
      $("msg").textContent = "خلص في " + report.seconds + " ثانية · " + (report.score == null ? "الفحص مكتملش" : report.score + "/100");
    }).catch(function (error) {
      $("run").disabled = false;
      $("msg").textContent = "الفحص وقع: " + (error && error.message ? error.message : error) + " · جرّب تاني.";
    });
  });

  /* ---------- PDF والتقرير الكامل ---------- */
  function fileName(report) {
    var who = String(report.customer || "client").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "client";
    return "syscheck-" + who + "-" + report.date + ".pdf";
  }
  function frameDoc() { try { return $("frame").contentDocument; } catch (e) { return null; } }
  /* القالب بيتحمّل نسبيًا: بيشتغل على github.io، وبيفشل على أصل الـworker.
     بدل ما يفشل بصمت، بنقول للمستخدم إيه اللي حصل ونقفل الأزرار اللي محتاجاه. */
  function frameFailed() {
    var warn = $("frame-warn");
    if (warn) warn.hidden = false;
    ["pdf", "print"].forEach(function (id) { var b = $(id); if (b) { b.disabled = true; b.title = "قالب التقرير مش متحمّل"; } });
  }
  try {
    $("frame").addEventListener("error", frameFailed);
    setTimeout(function () {
      var d = frameDoc();
      if (!d || !d.querySelector(".page")) frameFailed();
    }, 4000);
  } catch (e) {}
  function prepFrame(report) { try { $("frame").contentWindow.renderReport(report); } catch (e) {} }
  function downloadPdf() {
    if (!current) return;
    var msg = $("pdf-msg"), btn = $("pdf");
    var Ctor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!window.html2canvas || !Ctor) { msg.textContent = "مكتبة الـPDF مش محمّلة · استخدم «اطبع» واختار «حفظ كـ PDF»."; return; }
    btn.disabled = true;
    msg.textContent = "بجهّز الـPDF…";
    prepFrame(current);
    setTimeout(function () {
      var doc = frameDoc();
      var pages = doc ? doc.querySelectorAll(".page") : [];
      if (!pages.length) { btn.disabled = false; msg.textContent = "التقرير لسه بيتحمّل · جرّب تاني بعد ثانية، أو استخدم «اطبع»."; return; }
      var pdf = new Ctor({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
      var chain = Promise.resolve();
      Array.prototype.forEach.call(pages, function (page, index) {
        chain = chain.then(function () {
          return window.html2canvas(page, { scale: 2, backgroundColor: "#ffffff", logging: false, useCORS: false, windowWidth: Math.max(page.scrollWidth, 794) })
            .then(function (canvas) {
              if (index) pdf.addPage();
              var w = 210, h = canvas.height * 210 / canvas.width;
              if (h > 297) { h = 297; w = canvas.width * 297 / canvas.height; }
              pdf.addImage(canvas.toDataURL("image/jpeg", 0.85), "JPEG", (210 - w) / 2, 0, w, h, undefined, "FAST");
            });
        });
      });
      chain.then(function () {
        pdf.save(fileName(current));
        btn.disabled = false;
        msg.textContent = "الملف اتنزل: " + fileName(current);
      }).catch(function (e) {
        btn.disabled = false;
        msg.textContent = "مش قادر أعمل الـPDF: " + (e && e.message ? e.message : e) + " · استخدم «اطبع».";
      });
    }, 400);
  }
  function shareLink(report) {
    var slim = { customer: report.customer, target: report.target, date: report.date, score: report.score, counts: report.counts,
      summary: report.summary, findings: report.findings, plan7: report.plan7, plan30: report.plan30, plan90: report.plan90,
      scope: report.scope, brand: report.brand, report_id: report.report_id, valid_until: report.valid_until, version: report.version };
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(slim)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return new URL("../reports/syscheck/view.html#r=" + b64, location.href).href;
  }
  $("pdf").addEventListener("click", downloadPdf);
  $("print").addEventListener("click", function () {
    if (!current) return;
    prepFrame(current);
    setTimeout(function () {
      var doc = frameDoc();
      if (doc && doc.querySelector(".page")) { try { $("frame").contentWindow.focus(); $("frame").contentWindow.print(); } catch (e) {} }
      else $("pdf-msg").textContent = "التقرير لسه بيتحمّل · جرّب تاني بعد ثانية.";
    }, 400);
  });
  $("full").addEventListener("click", function () { if (current) window.open(shareLink(current), "_blank"); });
  $("copy").addEventListener("click", function () {
    if (!current) return;
    var link = shareLink(current);
    var done = function () { $("pdf-msg").textContent = "اتنسخ · ابعته للعميل يفتحه من أي جهاز."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { $("pdf-msg").textContent = link; });
    else $("pdf-msg").textContent = link;
  });
  $("wa").addEventListener("click", function () {
    if (!current) return;
    var phone = $("f-phone").value.replace(/[^\d]/g, "");
    var text = "تقرير أمان " + current.target + ": " + (current.score == null ? "الفحص مكتملش" : current.score + "/100") + " · " + current.findings.length + " ملاحظة. تقرير رقم " + current.report_id;
    window.open((phone ? "https://wa.me/" + phone : "https://wa.me/") + "?text=" + encodeURIComponent(text), "_blank");
  });

  paintBrand();
  paintLeads();
  var saved = read(REPORT_KEY, null);
  if (saved) { current = saved; }
})();
