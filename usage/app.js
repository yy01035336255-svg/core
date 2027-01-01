function fmt(n){ return (Number(n)||0).toLocaleString("en-US"); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];}); }
  function when(ts){ try { return new Date(ts).toLocaleString("ar-EG",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit"}); } catch(e){ return ""; } }

  /* الميزانية المحفوظة: من CoreUsage لو متحمّل، وإلا من الجهاز، وإلا الافتراضي */
  function budgetValue(){
    try {
      if (window.CoreUsage && typeof window.CoreUsage.getBudget === "function") return window.CoreUsage.getBudget();
      var n = Number(localStorage.getItem("core.usage.budget"));
      return isFinite(n) && n > 0 ? n : 800000;
    } catch(e){ return 800000; }
  }

  function stats(){
    if (window.CoreUsage && window.CoreUsage.stats) return window.CoreUsage.stats();
    // fallback: اقرأ المخزن مباشرة لو app.js مش محمّل
    var data = null;
    try { var raw = localStorage.getItem("core.usage.v1"); data = raw ? JSON.parse(raw) : null; if (typeof data === "string") data = JSON.parse(data); } catch(e){}
    if (!data || !data.days) return { today:{providers:{},req:0,tin:0,tout:0,total:0,est:0}, month:{providers:{},req:0,tin:0,tout:0,total:0,est:0}, all:{providers:{},req:0,tin:0,tout:0,total:0,est:0}, budget:budgetValue(), remaining:budgetValue(), usedPct:0, calls:[], agents:[] };
    return { today:null, month:null, all:null, budget:budgetValue(), remaining:0, usedPct:0, calls:data.calls||[], agents:[], raw:data };
  }

  function sumRaw(days, filter){
    var out={providers:{},req:0,tin:0,tout:0,est:0};
    Object.keys(days).forEach(function(d){
      if (filter && !filter(d)) return;
      Object.keys(days[d]||{}).forEach(function(p){
        var b=days[d][p]||{};
        if(!out.providers[p]) out.providers[p]={req:0,tin:0,tout:0,est:0};
        out.providers[p].req+=b.req||0; out.providers[p].tin+=b.tin||0; out.providers[p].tout+=b.tout||0; out.providers[p].est+=b.est||0;
        out.req+=b.req||0; out.tin+=b.tin||0; out.tout+=b.tout||0; out.est+=b.est||0;
      });
    });
    out.total=out.tin+out.tout;
    return out;
  }

  function agentsFrom(calls){
    var map={};
    (calls||[]).forEach(function(c){
      var a=c.agent||"غير معروف";
      if(!map[a]) map[a]={agent:a,req:0,ok:0,fail:0,tin:0,tout:0,est:0};
      var t=map[a]; t.req++; t.tin+=c.tin||0; t.tout+=c.tout||0; if(c.est)t.est++;
      if(c.ok===false)t.fail++; else t.ok++;
    });
    return Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){return b.req-a.req;});
  }

  function render(){
    var s = stats();
    var data = s.raw;
    var today = new Date(); var y=today.getFullYear();
    var mm=String(today.getMonth()+1); if(mm.length<2)mm="0"+mm;
    var dd=String(today.getDate()); if(dd.length<2)dd="0"+dd;
    var dayKey=y+"-"+mm+"-"+dd;

    if (data) {
      s.today = sumRaw(data.days, function(d){return d===dayKey;});
      s.month = sumRaw(data.days, function(d){return d.slice(0,7)===dayKey.slice(0,7);});
      s.all = sumRaw(data.days);
      s.calls = (data.calls||[]).slice(-40).reverse();
      s.agents = agentsFrom(data.calls||[]);
      s.remaining = Math.max(0, (s.budget||800000) - s.all.total);
      s.usedPct = s.budget ? Math.min(100, Math.round(s.all.total*100/s.budget)) : 0;
    }

    if (!window.__srvTiles) document.getElementById("t-today").textContent = fmt(s.today.total);
    if (!window.__srvTiles) document.getElementById("t-today-sub").textContent = "توكن · " + fmt(s.today.req) + " طلب" + (s.today.est ? (" · " + fmt(s.today.est) + " تقديري") : "");
    if (!window.__srvTiles) document.getElementById("t-month").textContent = fmt(s.month.total);
    if (!window.__srvTiles) document.getElementById("t-month-sub").textContent = "توكن · " + fmt(s.month.req) + " طلب";
    if (!window.__srvTiles) document.getElementById("t-all").textContent = fmt(s.all.total);
    var nowD = new Date();
    var todayKey = nowD.getFullYear() + "-" + String(nowD.getMonth() + 1).padStart(2, "0") + "-" + String(nowD.getDate()).padStart(2, "0");
    var monthKey = todayKey.slice(0, 7);
    var rawData = {};
    try { rawData = JSON.parse(localStorage.getItem("core.usage.v1") || "{}") || {}; } catch (e) { rawData = {}; }
    var rawDays = rawData.days || {};
    var realToday = 0, realMonth = 0, estTokens = 0;
    Object.keys(rawDays || {}).forEach(function (day) {
      Object.keys(rawDays[day] || {}).forEach(function (key) {
        var b = rawDays[day][key] || {};
        var real = (b.rtin === undefined && b.rout === undefined) ? (b.est ? 0 : ((b.tin || 0) + (b.tout || 0))) : ((b.rtin || 0) + (b.rout || 0));
        if (day === todayKey) realToday += real;
        if (day.slice(0, 7) === monthKey) realMonth += real;
        if (b.est) estTokens += ((b.tin || 0) + (b.tout || 0));
      });
    });
    var estNote = estTokens ? ("منها " + fmt(estTokens) + " توكن من نداءات من غير عدّاد (مش محسوبة في الأعمدة)") : "";
    // الأرقام الكبيرة فوق: حقيقية بس
    var tToday = document.getElementById("t-today"), tMonth = document.getElementById("t-month"), tAll = document.getElementById("t-all");
    if (!window.__srvTiles && tToday) tToday.textContent = fmt(realToday);
    if (!window.__srvTiles && tMonth) tMonth.textContent = fmt(realMonth);
    if (!window.__srvTiles && tAll) tAll.textContent = fmt(realMonth);
    if (!window.__srvTiles) document.getElementById("t-all-sub").textContent = "من " + fmt(s.budget) + " · الباقي " + fmt(s.remaining) + (estNote ? " · " + estNote : "");
    document.getElementById("bar").style.width = (s.usedPct||0) + "%";
    document.getElementById("budget").value = s.budget || 800000;

    var PROVS = [
      { id: "groq", label: "مجاني · Groq", key: "core.key.groq" },
      { id: "google", label: "مجاني · Google AI Studio", key: "core.key.google" },
      { id: "deepseek", label: "DeepSeek (بمفتاحك)", key: "core.key.deepseek" },
      { id: "anthropic", label: "Claude (بمفتاحك)", key: "core.key.anthropic" },
      { id: "openrouter_free", label: "مجاني · OpenRouter Free", key: "core.key.openrouter_free" },
      { id: "openrouter", label: "مدفوع · OpenRouter", key: "core.key.openrouter_paid" }
    ];
    var FREELIMITS = [
      { id: "groq", label: "مجاني · Groq", key: "https://console.groq.com/keys",
        src: "https://console.groq.com/docs/rate-limits",
        doc: "gpt-oss-120b و gpt-oss-20b و qwen3.8-27b: ١٠ طلب/دقيقة · ١٠٠ طلب/يوم · ٨ آلاف توكن/دقيقة · ٢٠٠ ألف توكن/يوم (الحدود الأساسية المعلنة في التوثيق)",
        rpd: 100, tpd: 200000 },
      { id: "google", label: "مجاني · Google AI Studio", key: "https://aistudio.google.com/apikey",
        src: "https://ai.google.dev/gemini-api/docs/rate-limits",
        doc: "الحدود لكل موديل ولكل مشروع (RPM · TPM · RPD) وبتتصفّر نص الليل بتوقيت المحيط الهادي. الرقم بالظبط لحسابك بيظهر في لوحة AI Studio.",
        rpd: null, tpd: null },
      { id: "openrouter_free", label: "مجاني · OpenRouter Free", key: "https://openrouter.ai/keys",
        src: "https://openrouter.ai/docs/api-reference/limits",
        doc: "موديلات :free — ٢٠ طلب/دقيقة، و٥٠ طلب/يوم لو مشتريت أقل من ١٠ كريدت (١٠٠٠ طلب/يوم لو ١٠ كريدت أو أكتر)",
        rpd: 50, tpd: null },
      { id: "deepseek", label: "DeepSeek", key: "https://platform.deepseek.com/api_keys",
        src: "https://api-docs.deepseek.com/quick_start/pricing",
        doc: "بمفتاحك ومدفوع حسب الاستخدام — الأسعار على صفحة التسعير، ومفيش حد يومي معلن للتوكنز.",
        rpd: null, tpd: null },
      { id: "anthropic", label: "Claude", key: "https://console.anthropic.com/settings/keys",
        src: "https://docs.anthropic.com/en/api/rate-limits",
        doc: "بمفتاحك — الحدود بتتحدد حسب الخطة والاستخدام وبتظهر في التوثيق/الحساب، ومفيش خطة مجانية معلنة.",
        rpd: null, tpd: null }
    ];
    var docLimit = function (id) {
      var hit = FREELIMITS.filter(function (x) { return x.id === id; })[0];
      return hit || null;
    };
    var caps = {};
    try { caps = JSON.parse(localStorage.getItem("core.usage.provcaps.v1") || "{}") || {}; } catch (e) { caps = {}; }
    var raw = {};
    try { raw = JSON.parse(localStorage.getItem("core.usage.v1") || "{}") || {}; } catch (e) { raw = {}; }
    var list = PROVS.map(function (p) {
      var t = { req: 0, real: 0, noNumbers: 0 }, m = { req: 0, real: 0, noNumbers: 0 };
      Object.keys(raw.days || {}).forEach(function (day) {
        var bucketDay = raw.days[day] || {};
        Object.keys(bucketDay).forEach(function (key) {
          // السجل بيحفظ اسم المزوّد زي ما ظهر للمستخدم — فبنطابقه بالمعرّف أو بالاسم
          var match = key === p.id || key === p.label || p.label.indexOf(key) !== -1 || key.indexOf(p.id) !== -1;
          if (!match) return;
          var b = bucketDay[key] || {};
          // الصفوف القديمة مفيهاش فصل rtin/rout: بنعتبرها حقيقية بس لو مفيش أي نداء تقديري
          var real = (b.rtin === undefined && b.rout === undefined)
            ? (b.est ? 0 : ((b.tin || 0) + (b.tout || 0)))
            : ((b.rtin || 0) + (b.rout || 0));
          var noNum = b.est || 0;
          if (day === todayKey) { t.req += b.req || 0; t.real += real; t.noNumbers += noNum; }
          if (day.slice(0, 7) === monthKey) { m.req += b.req || 0; m.real += real; m.noNumbers += noNum; }
        });
      });
      var connected = false;
      try { connected = !!localStorage.getItem(p.key); } catch (e) {}
      var dl = docLimit(p.id);
      var cap = Number(caps[p.id]) || (dl && dl.tpd ? dl.tpd : 0);
      return { id: p.id, label: p.label, connected: connected, today: t, month: m, cap: cap,
        remaining: cap ? Math.max(0, cap - m.real) : null,
        pct: cap ? Math.min(100, Math.round(m.real * 100 / cap)) : null };
    });
    document.getElementById("providers").innerHTML = list.length ? ('<table><thead><tr><th>المزوّد</th><th>الحالة</th><th>النهاردة (حقيقي)</th><th>الشهر (حقيقي)</th><th>حد المزوّد</th><th>المتبقي</th><th>النسبة</th></tr></thead><tbody>' +
      list.map(function(p){
        var conn = p.connected ? '<span class="ok">مربوط</span>' : '<span class="bad">مش مربوط</span>';
        var today = p.today.real ? fmt(p.today.real) : (p.today.noNumbers ? '<span class="sub">مش متاح</span>' : '—');
        var month = p.month.real ? fmt(p.month.real) : (p.month.noNumbers ? '<span class="sub">مش متاح</span>' : '—');
        var noNum = p.month.noNumbers ? ' <span class="tag est">' + fmt(p.month.noNumbers) + ' نداء بدون أرقام</span>' : '';
        var rem = p.remaining === null ? '<span class="sub">مفيش حد</span>' : fmt(p.remaining);
        var pct = p.pct === null ? '—' : (fmt(p.pct) + '٪');
        return '<tr><td>' + esc(p.label) + noNum + '</td><td>' + conn + '</td><td>' + today + '</td><td>' + month +
          '</td><td><input class="cap" data-id="' + esc(p.id) + '" type="number" min="0" step="1000" value="' + (p.cap || '') + '" placeholder="حد"></td><td>' + rem + '</td><td>' + pct + '</td></tr>';
      }).join("") + '</tbody></table>') : '<div class="empty">مفيش مزوّدين معرّفين.</div>';

    var flHost = document.getElementById("freelimits");
    if (flHost) {
      flHost.innerHTML = '<table><thead><tr><th>المزوّد</th><th>الحد المجاني الموثّق</th><th>فاضل النهاردة</th><th>مفتاح مجاني</th><th>المصدر</th></tr></thead><tbody>' +
        FREELIMITS.map(function (f) {
          var todayReq = 0, todayReal = 0;
          Object.keys(rawDays[todayKey] || {}).forEach(function (k) {
            var b = rawDays[todayKey][k] || {};
            var match = k === f.id || k === f.label || f.label.indexOf(k) !== -1 || k.indexOf(f.id) !== -1;
            if (!match) return;
            todayReq += b.req || 0;
            todayReal += (b.rtin === undefined && b.rout === undefined) ? (b.est ? 0 : ((b.tin || 0) + (b.tout || 0))) : ((b.rtin || 0) + (b.rout || 0));
          });
          var left = [];
          if (f.rpd) left.push(fmt(Math.max(0, f.rpd - todayReq)) + " طلب");
          if (f.tpd) left.push(fmt(Math.max(0, f.tpd - todayReal)) + " توكن");
          var leftTxt = left.length ? left.join(" · ") : '<span class="sub">الحد الرقمي مش معلن — شوف لوحة المزوّد</span>';
          return '<tr><td>' + esc(f.label) + '</td><td class="sub">' + esc(f.doc) + '</td><td>' + leftTxt + '</td>' +
            '<td><a href="' + esc(f.key) + '" target="_blank" rel="noopener">مفتاح مجاني</a></td>' +
            '<td><a href="' + esc(f.src) + '" target="_blank" rel="noopener">التوثيق</a></td></tr>';
        }).join("") + '</tbody></table>';
    }

    [].slice.call(document.querySelectorAll("#providers input.cap")).forEach(function(inp){
      inp.addEventListener("change", function(){
        var id = inp.getAttribute("data-id");
        var cur = {};
        try { cur = JSON.parse(localStorage.getItem("core.usage.provcaps.v1") || "{}") || {}; } catch (e) { cur = {}; }
        cur[id] = Number(inp.value) || 0;
        try { localStorage.setItem("core.usage.provcaps.v1", JSON.stringify(cur)); } catch (e) {}
        if (window.CoreUsage && window.CoreUsage.setProviderCap) window.CoreUsage.setProviderCap(id, Number(inp.value) || 0);
        render();
      });
    });

    var ag = s.agents || [];
    document.getElementById("agents").innerHTML = ag.length ? ('<table><thead><tr><th>الوكيل / المهمة</th><th>طلبات</th><th>نجح</th><th>فشل</th><th>توكن</th><th>تقديري</th></tr></thead><tbody>' +
      ag.map(function(a){
        return '<tr><td>'+esc(a.agent)+'</td><td>'+fmt(a.req)+'</td><td class="ok">'+fmt(a.ok)+'</td><td class="bad">'+fmt(a.fail)+'</td><td>'+fmt(a.tin+a.tout)+'</td><td>'+(a.est?('<span class="tag est">'+fmt(a.est)+'</span>'):'—')+'</td></tr>';
      }).join("") + '</tbody></table>') : '<div class="empty">مفيش نداءات لسه.</div>';

    var cs = s.calls || [];
    document.getElementById("calls").innerHTML = cs.length ? ('<table><thead><tr><th>الوقت</th><th>الوكيل</th><th>المهمة</th><th>المزوّد</th><th>داخلة</th><th>خارجة</th><th>النتيجة</th></tr></thead><tbody>' +
      cs.map(function(c){
        return '<tr><td>'+when(c.at)+'</td><td>'+esc(c.agent||"—")+'</td><td>'+esc(String(c.task||"").slice(0,70))+'</td><td>'+esc(c.provider||"")+(c.model?(' · '+esc(String(c.model).slice(0,22))):'')+'</td><td>'+fmt(c.tin)+(c.est?' <span class="tag est">تقديري</span>':'')+'</td><td>'+fmt(c.tout)+'</td><td>'+(c.ok===false?('<span class="bad">فشل</span> <span class="sub">'+esc(c.err||"")+'</span>'):'<span class="ok">نجح</span>')+'</td></tr>';
      }).join("") + '</tbody></table>') : '<div class="empty">مفيش نداءات لسه — أول ما أي وكيل يكلّم مزوّد، السطر هيظهر هنا.</div>';
  }

  function agentLog(){
    var raw=null;
    try { raw = localStorage.getItem("agent.log.v1"); } catch(e){ return []; }
    if(!raw) return [];
    try { var v=JSON.parse(raw); if(typeof v==="string") v=JSON.parse(v); return Array.isArray(v)?v:[]; } catch(e){ return []; }
  }

  function renderAgentLog(){
    var list = agentLog().slice(-25).reverse();
    var box = document.getElementById("agentlog");
    if(!box) return;
    if(!list.length){ box.innerHTML = '<div class="empty">مفيش أوامر مسجّلة.</div>'; return; }
    box.innerHTML = '<table><thead><tr><th>الوقت</th><th>الأمر</th><th>الأداة</th><th>النتيجة</th><th>المدة</th></tr></thead><tbody>' +
      list.map(function(e){
        var t=""; try { t = new Date(e.at).toLocaleTimeString("ar-EG",{hour:"2-digit",minute:"2-digit"}); } catch(x){}
        var ok = e.ok === true;
        return '<tr><td>'+t+'</td><td>'+esc(String(e.text||"").slice(0,60))+'</td><td dir="ltr">'+esc(e.skill||"—")+'</td><td>'+(ok?'<span class="ok">نجح</span>':'<span class="bad">فشل</span>')+'</td><td>'+fmt(e.ms||0)+' مللي</td></tr>';
      }).join("") + '</tbody></table>';
  }

  document.getElementById("save-budget").addEventListener("click", function(){
    var v = Number(document.getElementById("budget").value) || 800000;
    var note = document.getElementById("budget-note");
    if (window.CoreUsage && typeof window.CoreUsage.setBudget === "function") {
      note.textContent = "بيتحفظ…";
      window.CoreUsage.setBudget(v).then(function(r){
        var saved = r && r.value ? r.value : v;
        note.textContent = (r && r.saved === "server")
          ? ("اتحفظ على السيرفر: " + fmt(saved) + " — بيرجع زي ما هو بعد أي تحديث للصفحة.")
          : ("اتحفظ على الجهاز بس (" + fmt(saved) + ") — السيرفر مش متاح دلوقتي، وهيتزامن أول ما يرجع.");
        render();
      });
      return;
    }
    try { localStorage.setItem("core.usage.budget", String(v)); } catch(e){}
    note.textContent = "اتحفظ على الجهاز: " + fmt(v);
    render();
  });
  document.getElementById("refresh").addEventListener("click", function(){ render(); renderAgentLog(); });
  render();
  renderAgentLog();
  /* الميزانية المحفوظة على السيرفر ترجع تظهر بعد الريفريش */
  if (window.CoreUsage && typeof window.CoreUsage.syncBudget === "function") {
    window.CoreUsage.syncBudget().then(function(){ render(); });
  }
  setInterval(render, 15000);

/* ---------- استهلاك فايربيس: قراءات وكتابات من عدّاد السيرفر ----------
   العدّاد في ذاكرة الـWorker وبيتصفّر كل ساعة، ولكل isolate على حدة.
   النداء نفسه مش بيكلّف أي قراءة فايربيس. */
(function () {
  var WORKER_API = "https://core.yy01035336255.workers.dev";
  var box = document.getElementById("fs-usage");
  var note = document.getElementById("fs-note");
  var btn = document.getElementById("fs-refresh");
  if (!box) return;

  function fesc(v){ return String(v == null ? "" : v).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }
  function fnum(n){ return (Number(n) || 0).toLocaleString("en-US"); }

  function ftoken(){
    try {
      var s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (s && s.token) return String(s.token);
    } catch (e) {}
    return "";
  }

  function fshow(html, text){
    box.innerHTML = html;
    if (note) note.textContent = text;
  }

  function frender(data){
    var rows = (data.rows || []).slice(0, 8);
    var totals = data.totals || { reads: 0, writes: 0 };
    var started = "";
    try { started = new Date(data.hourStartedAt).toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit" }); } catch (e) {}
    var head = '<table><thead><tr><th>المصدر</th><th>قراءات</th><th>كتابات</th></tr></thead><tbody>';
    var body = rows.length
      ? rows.map(function (r) {
          return '<tr><td dir="ltr">' + fesc(r.route) + '</td><td>' + fnum(r.reads) + '</td><td>' + fnum(r.writes) + '</td></tr>';
        }).join("")
      : '<tr><td colspan="3">مفيش قراءات في الساعة دي لحد دلوقتي.</td></tr>';
    var foot = '</tbody><tfoot><tr><td><strong>الإجمالي</strong></td><td><strong>' + fnum(totals.reads) + '</strong></td><td><strong>' + fnum(totals.writes) + '</strong></td></tr></tfoot></table>';
    var dailyHtml = "";
    var dailyNote = "";
    var d = data && data.daily;
    if (d && d.rows) {
      var drows = d.rows.slice(0, 15);
      var dbody = drows.length
        ? drows.map(function (r) {
            return '<tr><td dir="ltr">' + fesc(r.route) + '</td><td>' + fnum(r.reads) + '</td><td>' + fnum(r.writes) + '</td></tr>';
          }).join("")
        : '<tr><td colspan="3">مفيش بيانات مسجّلة لليوم ده لسه.</td></tr>';
      dailyHtml = '<h3 style="margin:18px 0 6px">اليوم الكامل (' + fesc(d.day) + ')</h3>' +
        '<table><thead><tr><th>المسار</th><th>قراءات</th><th>كتابات</th></tr></thead><tbody>' + dbody + '</tbody>' +
        '<tfoot><tr><td><strong>الإجمالي</strong></td><td><strong>' + fnum((d.totals || {}).reads || 0) + '</strong></td><td><strong>' + fnum((d.totals || {}).writes || 0) + '</strong></td></tr></tfoot></table>';
      dailyNote = d.source === "firestore"
        ? " · عدّاد اليوم محفوظ في فايربيس، فبيجمع كل نسخ التشغيل."
        : " · عدّاد اليوم مش متاح من فايربيس دلوقتي — اللي فوق من ذاكرة النسخة دي بس.";
    }
    fshow(head + body + foot + dailyHtml,
      "الساعة بدأت " + (started || "—") + " · لكل نسخة تشغيل على حدة، فالمجموع ممكن يطلع أقل من الحقيقة." + dailyNote);
  }

  /* الأرقام من السيرفر بتحكم الكروت التلاتة. لو مش مقروءة بنكتب «مش مقروء» مش صفر. */
  /* مفيش استخدام لسه = حالة تالتة غير «مش مقروء» */
  function emptyTiles(why){
    window.__srvTiles = true;
    ["t-today","t-month","t-all"].forEach(function(id){ var el=document.getElementById(id); if(el) el.textContent="مفيش استخدام"; });
    var sub=document.getElementById("t-today-sub"); if(sub) sub.textContent=why || "مفيش استخدام لسه النهاردة";
    var sub2=document.getElementById("t-month-sub"); if(sub2) sub2.textContent=why || "مفيش استخدام لسه الشهر ده";
    var sub3=document.getElementById("t-all-sub"); if(sub3) sub3.textContent="لسه مفيش أي استخدام مسجّل";
  }
  function unreadable(why){
    window.__srvTiles = true;
    ["t-today","t-month","t-all"].forEach(function(id){ var el=document.getElementById(id); if(el) el.textContent="مش مقروء"; });
    var sub=document.getElementById("t-today-sub"); if(sub) sub.textContent=why;
    var sub2=document.getElementById("t-month-sub"); if(sub2) sub2.textContent=why;
    var sub3=document.getElementById("t-all-sub"); if(sub3) sub3.textContent="سجّل دخول عشان الأرقام تتحسب من السيرفر";
  }
  function setTiles(t){
    if(!t) return false;
    window.__srvTiles = true;
    var total=(Number(t.tin)||0)+(Number(t.tout)||0);
    var el=document.getElementById("t-today"); if(el) el.textContent=fmt(total);
    var sub=document.getElementById("t-today-sub"); if(sub) sub.textContent="توكن · "+fmt(t.req)+" طلب";
    return true;
  }
  async function ftokens(){
    try{
      var res = await fetch(WORKER_API + "/api/usage/tokens", { headers: { "Authorization": "Bearer " + ftoken() }, cache: "no-store" });
      if(!res.ok) return null;
      return await res.json();
    }catch(e){ return null; }
  }
  async function fload(){
    if (note) note.textContent = "بيتحمّل…";
    if (!ftoken()) { fshow('<div class="empty">محتاج تسجيل دخول عشان تشوف الأرقام.</div>', ""); unreadable("سجّل دخول عشان تشوف الأرقام"); return; }
    try {
      var res = await fetch(WORKER_API + "/api/usage/reads", { headers: { "Authorization": "Bearer " + ftoken() }, cache: "no-store" });
      if (res.status === 401) { fshow('<div class="empty">الجلسة انتهت — سجّل دخول تاني.</div>', ""); unreadable("الجلسة انتهت — سجّل دخول تاني"); return; }
      if (res.status === 403) { fshow('<div class="empty">الأرقام دي للمالك بس.</div>', ""); unreadable("الأرقام دي للمالك بس"); return; }
      if (res.status === 404) { fshow('<div class="empty">العدّاد لسه مش مرفوع على السيرفر.</div>', ""); return; }
      if (!res.ok) { fshow('<div class="empty">السيرفر رجّع ' + res.status + '.</div>', ""); return; }
      var readsData = await res.json();
      var daily = (readsData && readsData.daily) || null;
      if (daily && daily.source === "empty") {
        fshow('<div class="empty">مفيش استخدام لسه النهاردة — عدّاد فايربيس فاضي.</div>', "مفيش استخدام لسه");
      } else if (daily && daily.source === "error") {
        fshow('<div class="empty">مش مقروء — ' + fesc(daily.reason || "قراءة فايربيس فشلت") + '</div>', "مش مقروء");
      } else {
        frender(readsData);
      }
      var tok = await ftokens();
      if (tok && tok.source === "firestore") {
        if (tok.today) setTiles(tok.today); else emptyTiles("مفيش استخدام لسه النهاردة");
        if (tok.month_sum) { var m=document.getElementById("t-month"); if(m) m.textContent=fmt((Number(tok.month_sum.tin)||0)+(Number(tok.month_sum.tout)||0)); var ms=document.getElementById("t-month-sub"); if(ms) ms.textContent="توكن · "+fmt(tok.month_sum.req)+" طلب"; }
        if (tok.all) { var a=document.getElementById("t-all"); if(a) a.textContent=fmt((Number(tok.all.tin)||0)+(Number(tok.all.tout)||0)); var as=document.getElementById("t-all-sub"); if(as) as.textContent="توكن من إجمالي "+fmt(budgetValue()); }
        if (note) note.textContent = "عدّاد التوكنز: من فايربيس";
      } else if (tok && tok.source === "empty") {
        emptyTiles("مفيش استخدام لسه النهاردة");
        if (note) note.textContent = "مفيش استخدام مسجّل لسه";
      } else {
        unreadable("مش مقروء — " + ((tok && tok.reason) || "السيرفر مرجّعش أرقام"));
        if (note) note.textContent = "مش مقروء — " + ((tok && tok.reason) || "قراءة فاشلة");
      }
    } catch (e) {
      fshow('<div class="empty">مش قادر أوصل للسيرفر — اتأكد من الإنترنت وجرّب تاني.</div>', "");
    }
  }

  if (btn) btn.addEventListener("click", fload);
  fload();
})();
