// Reminders: the remind column, a list split by «;» (the data README, «Напоминания»).
// A timed item says how long before the start: 0m at the start, 15m, 2h, 1d, 1h30m. An all-day item says at what time
// and how many days before: 09:00 on its day, 7d 09:00 a week before. The moment is counted in the item's zone.
// The app and the push server (worker/) share this file: the card offers and shows what the server sends.

import type { Item } from './model';
import { addDays, daysBetween, fmtDuration, fmtWeekdayDay, instant, isTime, plural, wallClock } from './time';

/** The longest lead the server looks ahead for, days. */
export const MAX_LEAD_DAYS = 31;

export const TIMED_PRESETS = ['0m', '5m', '15m', '30m', '1h', '1d'];
export const ALLDAY_PRESETS = ['09:00', '1d 09:00', '2d 09:00', '7d 09:00'];

export function reminders(remind: string): string[] {
  return [...new Set(remind.split(';').map((s) => s.trim()).filter(Boolean))];
}

/** Minutes before the start, from «1h30m»; null when it isn't a lead. */
export function leadMinutes(v: string): number | null {
  const m = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?$/.exec(v);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** Days before and the time, from «7d 09:00»; null when it isn't an all-day reminder. */
export function dayLead(v: string): { days: number; time: string } | null {
  const m = /^(?:(\d+)d\s+)?(\d{1,2}:\d{2})$/.exec(v);
  if (!m) return null;
  const time = m[2].padStart(5, '0');
  return isTime(time) ? { days: Number(m[1] ?? 0), time } : null;
}

/** A lead as the data writes it: 90 → «1h30m», 1440 → «1d». */
/** Reminders from the closest to the item to the earliest: «за 15 мин», «за 1 ч», «за 1 день». */
export function sortRemind(list: string[]): string[] {
  const rank = (v: string) => {
    const lead = leadMinutes(v);
    if (lead !== null) return lead;
    const d = dayLead(v);
    return d ? d.days * 1440 + 1440 - (Number(d.time.slice(0, 2)) * 60 + Number(d.time.slice(3))) : Infinity;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function leadText(min: number): string {
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return min === 0 ? '0m' : `${d ? `${d}d` : ''}${h ? `${h}h` : ''}${m ? `${m}m` : ''}`;
}

function days(n: number): string {
  return `${n} ${plural(n, ['день', 'дня', 'дней'])}`;
}

function leadWords(min: number): string {
  return min % 1440 === 0 ? days(min / 1440) : fmtDuration(min);
}

function clock(time: string): string {
  return time.replace(/^0(\d)/, '$1');
}

/** «За 15 мин», «В момент начала», «За 7 дней, 9:00». */
export function remindLabel(v: string, allDay: boolean): string {
  if (allDay) {
    const d = dayLead(v);
    if (!d) return v;
    if (d.days === 0) return `В тот же день, ${clock(d.time)}`;
    if (d.days === 1) return `Накануне, ${clock(d.time)}`;
    return `${d.days === 7 ? 'За неделю' : `За ${days(d.days)}`}, ${clock(d.time)}`;
  }
  const min = leadMinutes(v);
  if (min === null) return v;
  return min === 0 ? 'В момент начала' : `За ${leadWords(min)}`;
}

/** The reminders of an item in a few words: «За 15 мин, за 1 день»; '' when there are none. */
export function remindSummary(remind: string, allDay: boolean): string {
  const list = reminders(remind).filter((v) => (allDay ? dayLead(v) : leadMinutes(v) !== null));
  return list.map((v, k) => (k ? remindLabel(v, allDay).replace(/^./, (c) => c.toLowerCase()) : remindLabel(v, allDay))).join(', ');
}

/** The reminders of an item that becomes all-day or timed: «1d» ↔ «1d 09:00», «0m» ↔ «09:00». */
export function convertRemind(remind: string, toAllDay: boolean): string {
  const out = reminders(remind).map((v) => {
    if (toAllDay) {
      const min = leadMinutes(v);
      return min === null ? v : `${Math.ceil(min / 1440) ? `${Math.ceil(min / 1440)}d ` : ''}09:00`;
    }
    const d = dayLead(v);
    return d ? leadText(d.days * 1440) : v;
  });
  return [...new Set(out)].join(';');
}

/** The moment a reminder goes off, ms; null for one that doesn't fit the item. */
export function remindAt(i: Item, v: string): number | null {
  if (!i.date) return null;
  const tz = i.tz || 'Europe/Bratislava';
  if (!i.start) {
    const d = dayLead(v);
    return d && d.days <= MAX_LEAD_DAYS ? instant(addDays(i.date, -d.days), d.time, tz) : null;
  }
  const min = leadMinutes(v);
  return min !== null && min <= MAX_LEAD_DAYS * 1440 ? instant(i.date, i.start, tz) - min * 60_000 : null;
}

/** What the notification says: the title, and when it is — «15:00–16:15 · через 15 мин», «завтра · 9:30–10:00»,
 *  «через 7 дней · пн, 21 июня». */
export function notifyText(i: Item, at: number): { title: string; body: string } {
  const tz = i.tz || 'Europe/Bratislava';
  const now = wallClock(at, tz);
  const daysAway = daysBetween(now.date, i.date);
  const when = daysAway === 0 ? 'сегодня' : daysAway === 1 ? 'завтра' : fmtWeekdayDay(i.date, now.date);
  if (!i.start) {
    const body = daysAway <= 1 ? when : `через ${days(daysAway)} · ${when}`;
    return { title: i.title, body };
  }
  const time = i.end && i.end !== i.start ? `${i.start}–${i.end}` : i.start;
  const left = Math.round((instant(i.date, i.start, tz) - at) / 60_000);
  if (daysAway === 0) return { title: i.title, body: `${time} · ${left <= 0 ? 'сейчас' : `через ${fmtDuration(left)}`}` };
  return { title: i.title, body: `${when} · ${time}` };
}
