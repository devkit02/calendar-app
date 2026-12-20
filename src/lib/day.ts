// What a day shows: all-day items and timed blocks, series occurrences included, and how blocks
// that overlap share the width of the column.

import { virtualItem, type Item, type Model } from './model';
import { occursOn } from './rrule';
import { addDays, daysBetween, toMin } from './time';

export interface Block {
  item: Item;
  /** Minutes from the day's midnight. */
  start: number;
  end: number;
  /** The block began the day before and goes on past midnight into this day. */
  fromPrev: boolean;
  /** The block goes on past midnight into the next day. */
  toNext: boolean;
  col: number;
  cols: number;
}

export interface DayEntries {
  allDay: Item[];
  blocks: Block[];
}

/** How long a block is drawn at least, in minutes: a moment (start = end) still needs room for its title. */
export const MIN_SPAN = 20;

/** Items of a date with series occurrences: rows of the date, plus occurrences that have no row. */
export function itemsOn(m: Model, date: string): Item[] {
  const out = (m.byDate.get(date) ?? []).slice();
  for (const s of m.series) {
    if (!s.rule || !occursOn(s.rule, s.from, s.until, date)) continue;
    if (m.overrides.has(`${s.id}|${date}`)) continue;
    out.push(virtualItem(s, date));
  }
  return out;
}

function crossesMidnight(i: Item): boolean {
  return !!i.start && !!i.end && i.end < i.start;
}

export function dayEntries(m: Model, date: string): DayEntries {
  const allDay: Item[] = [];
  const raw: Omit<Block, 'col' | 'cols'>[] = [];
  for (const i of itemsOn(m, date)) {
    if (i.status === 'cancelled') continue;
    if (!i.start) {
      allDay.push(i);
      continue;
    }
    const s = toMin(i.start);
    const crosses = crossesMidnight(i);
    const e = !i.end ? s : crosses ? 1440 : toMin(i.end);
    raw.push({ item: i, start: s, end: e, fromPrev: false, toNext: crosses && i.end !== '00:00' });
  }
  // The tail of yesterday's blocks that end after midnight.
  for (const i of itemsOn(m, addDays(date, -1))) {
    if (i.status === 'cancelled' || !crossesMidnight(i) || i.end === '00:00') continue;
    raw.push({ item: i, start: 0, end: toMin(i.end), fromPrev: true, toNext: false });
  }
  for (const i of m.spanning) {
    const d = daysBetween(i.date, date);
    if (d > 0 && d < i.days && i.status !== 'cancelled') allDay.push(i);
  }
  return { allDay, blocks: layout(raw) };
}

/** Blocks that overlap stand side by side: each gets a column in its group of overlapping blocks. */
function layout(raw: Omit<Block, 'col' | 'cols'>[]): Block[] {
  const sorted = raw
    .map((b) => ({ ...b, col: 0, cols: 1 }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Block[] = [];
  let group: Block[] = [];
  let colEnds: number[] = [];
  let groupEnd = -1;
  const close = () => {
    for (const b of group) b.cols = colEnds.length;
    out.push(...group);
    group = [];
    colEnds = [];
  };
  for (const b of sorted) {
    const end = Math.max(b.end, b.start + MIN_SPAN);
    if (b.start >= groupEnd && group.length) close();
    let col = colEnds.findIndex((e) => e <= b.start);
    if (col < 0) {
      col = colEnds.length;
      colEnds.push(end);
    } else colEnds[col] = end;
    b.col = col;
    group.push(b);
    groupEnd = Math.max(groupEnd, end);
  }
  if (group.length) close();
  return out;
}
