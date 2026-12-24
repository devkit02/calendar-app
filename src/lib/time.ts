// Dates are strings 2026-12-21, times 09:30, as in the data. Date arithmetic goes through UTC,
// so a daylight saving change can't shift a day. Times are wall-clock times of the row's time zone;
// a moment is needed only to compare with "now" (see instant).

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function utc(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function addDays(s: string, days: number): string {
  return fromUtc(utc(s) + days * 86_400_000);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** 0 is Monday, 6 is Sunday. */
export function weekday(s: string): number {
  return (new Date(utc(s)).getUTCDay() + 6) % 7;
}

export function mondayOf(s: string): string {
  return addDays(s, -weekday(s));
}

export function addMonths(s: string, n: number): string {
  const [y, m] = s.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}-01`;
}

export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function fromMin(n: number): string {
  const v = ((Math.round(n) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(v / 60))}:${pad2(v % 60)}`;
}

export function isDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function isTime(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** A time as it is typed: «9» → 09:00, «930» → 09:30, «21.15», «21 15», «9:3» → 09:30. Null when it is no time. */
export function parseTime(s: string): string | null {
  const t = s.trim().replace(/[.,\-\s]+/g, ':');
  let h: number;
  let m: number;
  const parts = t.match(/^(\d{1,2}):(\d{1,2})$/);
  if (parts) {
    h = Number(parts[1]);
    m = Number(parts[2].length === 1 ? parts[2] + '0' : parts[2]);
  } else if (/^\d{1,4}$/.test(t)) {
    h = Number(t.length <= 2 ? t : t.slice(0, t.length - 2));
    m = t.length <= 2 ? 0 : Number(t.slice(-2));
  } else return null;
  return h < 24 && m < 60 ? `${pad2(h)}:${pad2(m)}` : null;
}

export function deviceTz(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Bratislava';
}

const partFmts = new Map<string, Intl.DateTimeFormat>();

function partsFmt(tz: string): Intl.DateTimeFormat {
  let f = partFmts.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      // An unknown zone in the data: read it as the device's.
      f = partsFmt(deviceTz());
    }
    partFmts.set(tz, f);
  }
  return f;
}

/** Wall-clock date and time in a zone at a moment. */
export function wallClock(ms: number, tz: string): { date: string; time: string; min: number } {
  const p: Record<string, string> = {};
  for (const x of partsFmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  const time = `${p.hour}:${p.minute}`;
  return { date: `${p.year}-${p.month}-${p.day}`, time, min: toMin(time) };
}

function offset(ms: number, tz: string): number {
  const w = wallClock(ms, tz);
  const [h, m] = w.time.split(':').map(Number);
  const asUtc = utc(w.date) + (h * 60 + m) * 60_000;
  return asUtc - Math.floor(ms / 60_000) * 60_000;
}

/** The moment a wall-clock date and time in a zone stands for. */
export function instant(date: string, time: string, tz: string): number {
  const guess = utc(date) + toMin(time) * 60_000;
  const first = guess - offset(guess, tz);
  // Around a clock change the offset at the result can differ from the one at the guess.
  return guess - offset(first, tz);
}

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const dayMonth = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayMonthYear = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// With the day, so the month is in the right case: «11 июл.», «1 мая», not «11 июль».
const dayMonthShort = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const WEEKDAYS_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

/** «21 декабря», with the year when it is not this one. */
export function fmtDay(s: string, today: string): string {
  return (s.slice(0, 4) === today.slice(0, 4) ? dayMonth : dayMonthYear).format(new Date(utc(s)));
}

/** «пн, 21 декабря». */
export function fmtWeekdayDay(s: string, today: string): string {
  return `${WEEKDAYS[weekday(s)]}, ${fmtDay(s, today)}`;
}

/** «Сегодня», «Завтра», «Вчера» or «пн, 21 декабря». */
export function fmtRelDay(s: string, today: string): string {
  const d = daysBetween(today, s);
  if (d === 0) return 'Сегодня';
  if (d === 1) return 'Завтра';
  if (d === -1) return 'Вчера';
  return fmtWeekdayDay(s, today);
}

export function fmtMonthYear(s: string): string {
  const t = monthYear.format(new Date(utc(s)));
  return t.charAt(0).toUpperCase() + t.slice(1).replace(/ г\.$/, '');
}

/** «21 дек.» */
export function fmtShort(s: string): string {
  return dayMonthShort.format(new Date(utc(s)));
}

/** «7 ч 30 мин», «45 мин». */
export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

/** Hours in a total: «45 мин», «1,5 ч», «61 ч». */
export function fmtHours(min: number): string {
  if (min < 60) return `${Math.round(min)} мин`;
  const h = min / 60;
  return h < 10 ? `${String(Math.round(h * 10) / 10).replace('.', ',')} ч` : `${Math.round(h)} ч`;
}

/** The word for a count: plural(5, ['день', 'дня', 'дней']) → «дней». */
export function plural(n: number, forms: [string, string, string]): string {
  const a = n % 100;
  const b = n % 10;
  if (a >= 11 && a <= 14) return forms[2];
  return b === 1 ? forms[0] : b >= 2 && b <= 4 ? forms[1] : forms[2];
}

/** ISO week number: the week with the year's first Thursday is the first. */
export function isoWeek(s: string): number {
  const thursday = addDays(mondayOf(s), 3);
  const jan1 = thursday.slice(0, 4) + '-01-01';
  return Math.floor(daysBetween(jan1, thursday) / 7) + 1;
}
