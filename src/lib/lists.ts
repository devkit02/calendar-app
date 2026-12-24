// What the lists of the Tasks screen hold. Smart lists gather items from every category by time: today, the
// next seven days, what is over and not sorted out yet, the repeats, what is done. A category's own list holds
// what has no date, what is planned, its repeats and what is done. A tag's list holds what is not done yet, its
// repeats and what is done by month, with what the tag took: hours, days, hours by category.

import { blockMinutes, hasEnded } from './actions';
import { dayEntries } from './day';
import { INBOX, WORK_CALENDAR, type Item, type Model, type Series } from './model';
import { addDays, fmtHours, fmtMonthYear } from './time';
import type { IconName } from '../components/Icon.svelte';

export type SmartId = 'inbox' | 'today' | 'week' | 'review' | 'repeats' | 'done';

/** A list on the screen: a smart one, a category or a tag. */
export type ListRef = { smart: SmartId } | { cat: string } | { tag: string };

export const SMART: { id: SmartId; name: string; icon: IconName }[] = [
  { id: 'inbox', name: 'Инбокс', icon: 'inbox' },
  { id: 'today', name: 'Сегодня', icon: 'sun' },
  { id: 'week', name: '7 дней', icon: 'week' },
  { id: 'review', name: 'Разобрать', icon: 'history' },
  { id: 'repeats', name: 'Повторы', icon: 'repeat' },
  { id: 'done', name: 'Сделано', icon: 'done' },
];

/** How far back what is over is still sorted out: older is history nobody marked. */
export const REVIEW_DAYS = 60;

export interface Section {
  key: string;
  title: string;
  items: Item[];
  /** Folded until opened: what is done. */
  folded?: boolean;
  /** The repeats of the list, instead of items. */
  series?: Series[];
  /** The day of a section of the seven days or of «Разобрать». */
  date?: string;
}

const byTime = (a: Item, b: Item) => (a.start || '').localeCompare(b.start || '') || a.title.localeCompare(b.title);
const byWhen = (a: Item, b: Item) => (a.date + a.start).localeCompare(b.date + b.start);
const byWhenDesc = (a: Item, b: Item) => (b.date + b.start).localeCompare(a.date + a.start);

/** The last day of an item: an all-day item can last several. */
const lastDay = (i: Item) => (i.days > 1 ? addDays(i.date, i.days - 1) : i.date);

/** A day as a list: all-day items first, then the blocks by time. Not the tails of yesterday's blocks. */
export function dayItems(m: Model, date: string): Item[] {
  const e = dayEntries(m, date);
  return [...e.allDay.slice().sort(byTime), ...e.blocks.filter((b) => !b.fromPrev).map((b) => b.item).sort(byTime)];
}

/** Over and not marked: blocks whose time has ended, all-day tasks whose last day has passed, deadlines missed.
 *  Not meetings of the work calendar, not all-day occurrences of repeats (birthdays). By day, the latest first. */
export function reviewDays(m: Model, today: string, now: number, category?: string): { date: string; items: Item[] }[] {
  const days = new Map<string, Item[]>();
  const seen = new Set<Item>();
  const add = (date: string, i: Item) => {
    if (seen.has(i) || (category && i.category !== category)) return;
    seen.add(i);
    const l = days.get(date);
    if (l) l.push(i);
    else days.set(date, [i]);
  };
  for (let n = 0; n <= REVIEW_DAYS; n++) {
    const d = addDays(today, -n);
    const e = dayEntries(m, d);
    for (const b of e.blocks) {
      if (!b.fromPrev && !b.item.work && b.item.status === '' && hasEnded(b.item, now)) add(d, b.item);
    }
    for (const i of e.allDay) {
      if (i.date === d && !i.work && !i.series && i.status === '' && lastDay(i) < today) add(d, i);
    }
  }
  const from = addDays(today, -REVIEW_DAYS);
  for (const i of [...m.undated, ...m.dated]) {
    if (i.status === '' && i.deadline && i.deadline < today && i.deadline >= from) add(i.deadline, i);
  }
  return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, items]) => ({ date, items: items.sort(byTime) }));
}

export function reviewCount(m: Model, today: string, now: number): number {
  return reviewDays(m, today, now).reduce((n, d) => n + d.items.length, 0);
}

/** Items with a deadline on the day that are not on the day themselves. */
function dueOn(m: Model, date: string, shown: Item[]): Item[] {
  return [...m.undated, ...m.dated].filter((i) => i.deadline === date && i.status === '' && !shown.includes(i));
}

/** Repeats still going, or ones ended in the last month. */
function activeSeries(m: Model, today: string, category?: string): Series[] {
  return m.series
    .filter((s) => (!category || s.category === category) && (!s.until || s.until >= today))
    .sort((a, b) => (a.start || '99').localeCompare(b.start || '99') || a.title.localeCompare(b.title));
}

function doneItems(m: Model, category?: string): Item[] {
  return m.dated.filter((i) => i.status === 'done' && (!category || i.category === category)).sort(byWhenDesc);
}

export function sections(m: Model, list: ListRef, today: string, now: number): Section[] {
  if ('tag' in list) return tagSections(m, list.tag);
  if ('cat' in list) return categorySections(m, list.cat, today, now);
  switch (list.smart) {
    case 'inbox':
      return categorySections(m, INBOX, today, now);
    case 'today': {
      const all = dayItems(m, today);
      const due = dueOn(m, today, all);
      return [
        { key: 'due', title: 'Срок сегодня', items: due },
        { key: 'open', title: '', items: all.filter((i) => i.status === '') },
        { key: 'done', title: 'Сделано', items: all.filter((i) => i.status === 'done'), folded: true },
      ];
    }
    case 'week':
      return Array.from({ length: 7 }, (_, n) => {
        const date = addDays(today, n);
        const all = dayItems(m, date);
        return { key: date, title: '', date, items: [...dueOn(m, date, all), ...all.filter((i) => i.status === '')] };
      });
    case 'review':
      return reviewDays(m, today, now).map((d) => ({ key: d.date, title: '', date: d.date, items: d.items }));
    case 'repeats': {
      const out: Section[] = [];
      for (const c of m.categories) {
        const series = activeSeries(m, today, c.id);
        if (series.length) out.push({ key: c.id, title: c.name, items: [], series });
      }
      return out;
    }
    case 'done': {
      const by = new Map<string, Item[]>();
      for (const i of doneItems(m)) {
        const l = by.get(i.date);
        if (l) l.push(i);
        else by.set(i.date, [i]);
      }
      return [...by.entries()].map(([date, items]) => ({ key: date, title: '', date, items: items.sort(byTime) }));
    }
  }
}

function categorySections(m: Model, id: string, today: string, now: number): Section[] {
  if (id === WORK_CALENDAR) {
    return [
      { key: 'ahead', title: 'Впереди', items: m.work.filter((i) => i.date >= today).sort(byWhen) },
      { key: 'past', title: 'Прошли', items: m.work.filter((i) => i.date < today && i.work === 'accepted').sort(byWhenDesc), folded: true },
    ];
  }
  const review = reviewDays(m, today, now, id).flatMap((d) => d.items);
  return [
    { key: 'review', title: 'Не разобрано', items: review },
    { key: 'undated', title: 'Без даты', items: m.undated.filter((i) => i.category === id && i.status === '') },
    {
      key: 'planned',
      title: 'Запланировано',
      items: m.dated.filter((i) => i.category === id && i.status === '' && !i.series && lastDay(i) >= today && !review.includes(i)).sort(byWhen),
    },
    { key: 'repeats', title: 'Повторы', items: [], series: activeSeries(m, today, id) },
    { key: 'done', title: 'Сделано', items: doneItems(m, id), folded: true },
  ];
}

/** Open tasks of a category: without a date, and planned ones that are not repeats. */
export function openCount(m: Model, id: string, today: string): number {
  let n = 0;
  for (const i of m.undated) if (i.category === id && i.status === '') n++;
  for (const i of m.dated) if (i.category === id && i.status === '' && !i.series && lastDay(i) >= today) n++;
  return n;
}

export function smartCount(m: Model, id: SmartId, today: string, now: number): number {
  switch (id) {
    case 'inbox':
      return m.undated.filter((i) => i.category === INBOX && i.status === '').length;
    case 'today':
      return dayItems(m, today).filter((i) => i.status === '').length;
    case 'week': {
      let n = 0;
      for (let d = 0; d < 7; d++) n += dayItems(m, addDays(today, d)).filter((i) => i.status === '').length;
      return n;
    }
    case 'review':
      return reviewCount(m, today, now);
    case 'repeats':
      return activeSeries(m, today).length;
    default:
      return 0;
  }
}

/** Tasks an item can go into: open ones that are not repeats and are not in a task themselves. One level only. */
export function parentCandidates(m: Model, i: Item, today: string): Item[] {
  const from = addDays(today, -REVIEW_DAYS);
  return [...m.undated, ...m.dated.filter((x) => x.date >= from)]
    .filter((x) => x.status === '' && !x.series && !x.parent && x.id && x.id !== i.id && x.category !== WORK_CALENDAR)
    .sort((a, b) => Number(b.category === i.category) - Number(a.category === i.category) || Number(!!a.date) - Number(!!b.date));
}

/** Tags in use, the most used first. */
export function allTags(m: Model): { tag: string; n: number }[] {
  return [...m.tagged.entries()]
    .map(([tag, e]) => ({ tag, n: e.items.length + e.series.length }))
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}

/** Minutes of a done block; all-day items and moments count none. */
const doneMinutes = (i: Item) => (i.status === 'done' && i.start && i.end ? blockMinutes(i.start, i.end) : 0);

export interface TagStats {
  minutes: number;
  /** Days with anything done: an all-day item counts every day it lasts. */
  days: number;
  from: string;
  to: string;
  records: number;
  byCat: { id: string; minutes: number }[];
}

/** What a tag took, from what is done with it. Null while nothing is. */
export function tagStats(m: Model, tag: string): TagStats | null {
  const done = (m.tagged.get(tag)?.items ?? []).filter((i) => i.status === 'done' && i.date);
  if (!done.length) return null;
  const days = new Set<string>();
  const byCat = new Map<string, number>();
  let minutes = 0;
  for (const i of done) {
    for (let n = 0; n < (i.start ? 1 : i.days); n++) days.add(addDays(i.date, n));
    const min = doneMinutes(i);
    minutes += min;
    if (min) byCat.set(i.category, (byCat.get(i.category) ?? 0) + min);
  }
  const sorted = [...days].sort();
  return {
    minutes,
    days: days.size,
    from: sorted[0],
    to: sorted[sorted.length - 1],
    records: done.length,
    byCat: [...byCat.entries()].map(([id, min]) => ({ id, minutes: min })).sort((a, b) => b.minutes - a.minutes),
  };
}

/** How many months of what is done stay open at first: older ones fold. */
const OPEN_MONTHS = 3;

function tagSections(m: Model, tag: string): Section[] {
  const e = m.tagged.get(tag);
  const items = e?.items ?? [];
  const months = new Map<string, Item[]>();
  for (const i of items.filter((x) => x.status === 'done').sort(byWhenDesc)) {
    const key = i.date.slice(0, 7);
    const l = months.get(key);
    if (l) l.push(i);
    else months.set(key, [i]);
  }
  return [
    { key: 'open', title: 'Не сделано', items: items.filter((i) => i.status === '').sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || byWhen(a, b)) },
    { key: 'repeats', title: 'Повторы', items: [], series: e?.series ?? [] },
    ...[...months.entries()].map(([key, list], n): Section => {
      const min = list.reduce((s, i) => s + doneMinutes(i), 0);
      return { key, title: `${fmtMonthYear(key + '-01')}${min ? ' · ' + fmtHours(min) : ''}`, items: list, folded: n >= OPEN_MONTHS };
    }),
  ];
}
