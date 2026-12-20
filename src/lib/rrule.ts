// The part of RRULE the data README allows: FREQ, INTERVAL and, for WEEKLY, BYDAY.
// The day of the month (MONTHLY) and the day of the year (YEARLY) come from the series' first date.

import { daysBetween, mondayOf, weekday, WEEKDAYS } from './time';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface Rule {
  freq: Freq;
  interval: number;
  /** Weekdays, 0 is Monday. Empty: the weekday of the first date. */
  byday: number[];
}

const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export function parseRule(s: string): Rule | null {
  const kv: Record<string, string> = {};
  for (const part of s.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) kv[k.trim().toUpperCase()] = v.trim().toUpperCase();
  }
  const freq = kv.FREQ as Freq;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  const interval = Math.max(1, Number(kv.INTERVAL) || 1);
  const byday =
    freq === 'WEEKLY' && kv.BYDAY
      ? kv.BYDAY.split(',')
          .map((c) => DAY_CODES.indexOf(c))
          .filter((i) => i >= 0)
          .sort((a, b) => a - b)
      : [];
  return { freq, interval, byday };
}

export function ruleText(r: Rule): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === 'WEEKLY' && r.byday.length) parts.push('BYDAY=' + r.byday.map((d) => DAY_CODES[d]).join(','));
  return parts.join(';');
}

/** Whether the series has an occurrence on the date. */
export function occursOn(r: Rule, from: string, until: string, date: string): boolean {
  if (date < from || (until && date > until)) return false;
  switch (r.freq) {
    case 'DAILY':
      return daysBetween(from, date) % r.interval === 0;
    case 'WEEKLY': {
      const days = r.byday.length ? r.byday : [weekday(from)];
      if (!days.includes(weekday(date))) return false;
      return (daysBetween(mondayOf(from), mondayOf(date)) / 7) % r.interval === 0;
    }
    case 'MONTHLY': {
      if (date.slice(8) !== from.slice(8)) return false;
      const months = (Number(date.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(date.slice(5, 7)) - Number(from.slice(5, 7));
      return months % r.interval === 0;
    }
    case 'YEARLY':
      if (date.slice(5) !== from.slice(5)) return false;
      return (Number(date.slice(0, 4)) - Number(from.slice(0, 4))) % r.interval === 0;
  }
}

const monthGen = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function every(n: number, one: string, few: string, many: string, fem = false): string {
  if (n === 1) return (fem ? 'Каждую ' : 'Каждый ') + one;
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${m10 === 1 && m100 !== 11 ? (fem ? 'Каждую' : 'Каждый') : 'Каждые'} ${n} ${word}`;
}

/** «Каждый день», «Каждые 4 недели: сб», «Каждый месяц, 23-го», «Каждый год, 21 июня». */
export function describeRule(r: Rule, from: string): string {
  switch (r.freq) {
    case 'DAILY':
      return every(r.interval, 'день', 'дня', 'дней');
    case 'WEEKLY': {
      const days = r.byday.length ? r.byday : [weekday(from)];
      const list = days.length === 5 && days.join() === '0,1,2,3,4' ? 'будни' : days.map((d) => WEEKDAYS[d]).join(', ');
      return `${every(r.interval, 'неделю', 'недели', 'недель', true)}: ${list}`;
    }
    case 'MONTHLY':
      return `${every(r.interval, 'месяц', 'месяца', 'месяцев')}, ${Number(from.slice(8))}-го`;
    case 'YEARLY':
      return `${every(r.interval, 'год', 'года', 'лет')}, ${Number(from.slice(8))} ${monthGen[Number(from.slice(5, 7)) - 1]}`;
  }
}
