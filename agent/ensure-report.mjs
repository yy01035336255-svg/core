// ضمان التقرير اليومي: لو تقرير النهاردة (بتوقيت القاهرة) لسه مش موجود،
// بيشغّل daily-report بنفسه. بيشتغل من agent-run (كل ١٠ دقايق) عشان جدولة
// daily-report نفسها بتتأخر عند جيت هاب.
//
// الاستخدام: node agent/ensure-report.mjs [--dry-run]

const REPO = process.env.GH_REPO || 'yy01035336255-svg/core';
const TOKEN = process.env.AGENT_PAT || process.env.GH_TOKEN || '';
const DRY = process.argv.includes('--dry-run');
const API = 'https://api.github.com';

function cairoDate(d = new Date()) {
  // التاريخ بتوقيت القاهرة بصيغة YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function cairoHour(d = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      hour12: false,
    }).format(d)
  );
}

async function gh(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  return res;
}

async function latestReportAt() {
  const res = await gh(`/repos/${REPO}/contents/reports/daily/latest.json?ref=main`);
  if (!res.ok) return null;
  const j = await res.json();
  const txt = Buffer.from(j.content || '', 'base64').toString('utf8');
  try {
    return JSON.parse(txt).at || null;
  } catch {
    return null;
  }
}

async function main() {
  const now = new Date();
  const today = cairoDate(now);
  const hour = cairoHour(now);
  const at = await latestReportAt();

  if (!at) {
    console.log('مفيش تقرير سابق — هشغّل واحد.');
  } else {
    const atDate = cairoDate(new Date(at));
    console.log(`آخر تقرير: ${at} (بتوقيت القاهرة ${atDate}) · النهاردة ${today}`);
    if (atDate === today) {
      console.log('تقرير النهاردة موجود — مفيش حاجة.');
      return;
    }
  }

  // بين نص الليل و١٢:١٥ سيب الجدولة الأصلية تاخد فرصتها الأول
  if (hour === 0 && now.getUTCMinutes() < 15) {
    console.log('دلوقتي أول ربع ساعة بعد نص الليل — بستنى الجدولة الأصلية.');
    return;
  }

  if (DRY) {
    console.log('[تجربة] كنت هشغّل daily-report دلوقتي.');
    return;
  }

  const res = await gh(`/repos/${REPO}/actions/workflows/daily-report.yml/dispatches`, {
    method: 'POST',
    body: JSON.stringify({ ref: 'main' }),
  });
  console.log(res.ok ? `شغّلت daily-report (${res.status}).` : `فشل التشغيل (${res.status}).`);
}

main()
  .catch((e) => console.log('خطأ في ضمان التقرير: ' + (e && e.message)))
  .finally(() => process.exit(0));
