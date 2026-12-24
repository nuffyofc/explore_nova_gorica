/** Small reader for the part of OpenStreetMap's opening_hours format used in places.json. Later rules win. */
export type Span = [number, number]; // minutes from midnight; end may pass 1440
export type Status = { open: boolean; until?: number; next?: { inDays: number; at: number } };

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A calendar day, held as UTC midnight so arithmetic never meets a clock change. */
export const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);

function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return day(y, Math.floor(n / 31), (n % 31) + 1);
}

const FIXED = ['1-1', '1-2', '2-8', '4-27', '5-1', '5-2', '6-25', '8-15', '10-31', '11-1', '12-25', '12-26'];
const isEaster = (d: Date) => +easter(d.getUTCFullYear()) === +d;
/** Slovenian public holidays. */
export function isHoliday(d: Date) {
  const e = easter(d.getUTCFullYear());
  return FIXED.includes(`${d.getUTCMonth() + 1}-${d.getUTCDate()}`) || [0, 1, 49].some((n) => +addDays(e, n) === +d);
}

const inRange = (v: number, a: number, b: number) => (a <= b ? v >= a && v <= b : v >= a || v <= b);
const mins = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

/** Opening spans that start on this day, or null when no rule mentions the day. */
export function spansOn(hours: string, d: Date): Span[] | null {
  let out: Span[] | null = null;
  const holiday = isHoliday(d);
  let holidayRule = false;
  for (const raw of hours.split(';')) {
    let rule = raw.trim(), match = true, isPH = false;
    if (rule === '24/7') { out = [[0, 1440]]; continue; }
    let m: RegExpMatchArray | null;
    if ((m = rule.match(/^easter\s+/))) { match = isEaster(d); isPH = true; rule = rule.slice(m[0].length); }
    else if ((m = rule.match(/^([A-Z][a-z]{2}) (\d{1,2})\s+/)) && MONTHS.includes(m[1])) {
      match = MONTHS[d.getUTCMonth()] === m[1] && d.getUTCDate() === +m[2]; isPH = true; rule = rule.slice(m[0].length);
    } else if ((m = rule.match(/^([A-Z][a-z]{2})-([A-Z][a-z]{2})\s+/)) && MONTHS.includes(m[1])) {
      match = inRange(d.getUTCMonth(), MONTHS.indexOf(m[1]), MONTHS.indexOf(m[2])); rule = rule.slice(m[0].length);
    }
    if ((m = rule.match(/^((?:PH|Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:PH|Mo|Tu|We|Th|Fr|Sa|Su))*)\s+/))) {
      let hit = false;
      for (const part of m[1].split(',')) {
        if (part === 'PH') { if (holiday) { hit = true; isPH = true; } continue; }
        const [a, b = a] = part.split('-');
        if (inRange(d.getUTCDay(), DAYS.indexOf(a), DAYS.indexOf(b))) hit = true;
      }
      match &&= hit;
      rule = rule.slice(m[0].length);
    }
    if (!match || (holidayRule && !isPH)) continue; // an ordinary weekday rule never overrides a holiday rule
    if (isPH) holidayRule = true;
    if (rule === 'off') { out = []; continue; }
    out = rule.split(',').map((t) => {
      const [a, b] = t.split('-').map(mins);
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error(`Cannot read hours: ${raw}`);
      return [a, b <= a ? b + 1440 : b] as Span;
    });
  }
  return out;
}

/** Day and minute in Nova Gorica, whatever the visitor's own time zone. */
export function localNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Ljubljana', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(now).map((x) => [x.type, +x.value]));
  return { date: day(p.year, p.month, p.day), minute: p.hour * 60 + p.minute };
}

export function status(hours: string, now = new Date()): Status {
  const { date, minute } = localNow(now);
  if (hours.trim() === '24/7') return { open: true };
  for (const [a, b] of spansOn(hours, addDays(date, -1)) ?? []) if (b > 1440 && minute < b - 1440 && a < b) return { open: true, until: b - 1440 };
  for (const [a, b] of spansOn(hours, date) ?? []) if (minute >= a && minute < b) return { open: true, until: b % 1440 };
  for (let i = 0; i < 8; i++)
    for (const [a] of (spansOn(hours, addDays(date, i)) ?? []).sort((p, q) => p[0] - q[0]))
      if (i > 0 || a > minute) return { open: false, next: { inDays: i, at: a } };
  return { open: false };
}

export const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
