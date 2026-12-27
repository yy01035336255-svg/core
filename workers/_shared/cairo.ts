// توقيت القاهرة من غير مكتبات: بنحوّل بين UTC ووقت القاهرة بـIntl
// (بيتعامل مع التوقيت الصيفي المصري لوحده).

const TZ = "Africa/Cairo";
const FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface Parts { y: number; mo: number; d: number; h: number; mi: number; wd: number }

export function cairoParts(at: Date | number): Parts {
  const date = typeof at === "number" ? new Date(at) : at;
  const parts = FMT.formatToParts(date);
  const get = (type: string) => (parts.find((p) => p.type === type) || { value: "" }).value;
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    y: Number(get("year")),
    mo: Number(get("month")),
    d: Number(get("day")),
    h: Number(hour),
    mi: Number(get("minute")),
    wd: Math.max(0, WEEKDAYS.indexOf(get("weekday"))),
  };
}

/** فرق القاهرة عن UTC بالدقايق في لحظة معينة */
function offsetMinutes(ts: number): number {
  const p = cairoParts(ts);
  const asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  return Math.round((asUTC - Math.floor(ts / 60000) * 60000) / 60000);
}

/** وقت القاهرة (سنة/شهر/يوم/ساعة/دقيقة) → لحظة UTC */
export function cairoToUtc(y: number, mo: number, d: number, h: number, mi: number): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMinutes(guess) * 60000;
  const second = guess - offsetMinutes(first) * 60000;
  return second;
}

export function dayInCairo(at: Date | number = Date.now()): string {
  const p = cairoParts(at);
  return p.y + "-" + String(p.mo).padStart(2, "0") + "-" + String(p.d).padStart(2, "0");
}

/** الميعاد الجاي لجدولة: كل ساعة/يوم/أسبوع على الساعة المحددة بتوقيت القاهرة */
export function nextRun(fromMs: number, every: string, atTime: string, weekday?: number): string {
  const match = String(atTime || "09:00").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const h = match ? Number(match[1]) : 9;
  const mi = match ? Number(match[2]) : 0;
  const p = cairoParts(fromMs);

  if (every === "hourly") {
    const base = cairoToUtc(p.y, p.mo, p.d, p.h, mi);
    const candidate = base > fromMs ? base : base + 3600_000;
    return new Date(candidate).toISOString();
  }

  if (every === "weekly") {
    const target = typeof weekday === "number" && weekday >= 0 && weekday <= 6 ? weekday : p.wd;
    for (let step = 0; step <= 8; step++) {
      const day = new Date(Date.UTC(p.y, p.mo - 1, p.d + step));
      const dp = cairoParts(cairoToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 12, 0));
      if (dp.wd !== target) continue;
      const candidate = cairoToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, mi);
      if (candidate > fromMs) return new Date(candidate).toISOString();
    }
    return new Date(fromMs + 7 * 86400_000).toISOString();
  }

  const today = cairoToUtc(p.y, p.mo, p.d, h, mi);
  if (today > fromMs) return new Date(today).toISOString();
  const tomorrow = new Date(Date.UTC(p.y, p.mo - 1, p.d + 1));
  return new Date(cairoToUtc(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), h, mi)).toISOString();
}
