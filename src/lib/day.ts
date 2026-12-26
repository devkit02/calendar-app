// What a day shows: all-day items and timed blocks, series occurrences included, and how blocks that overlap are
// laid out in the column.

import { itemKey, virtualItem, type Item, type Model } from './model';
import { occursOn } from './rrule';
import { addDays, daysBetween, toMin } from './time';

export interface Span {
  item: Item;
  /** Minutes from the day's midnight. */
  start: number;
  end: number;
  /** The block began the day before and goes on past midnight into this day. */
  fromPrev: boolean;
  /** The block goes on past midnight into the next day. */
  toNext: boolean;
}

/** A block with its place among the blocks it overlaps; see layout. */
export interface Block extends Span {
  /** How many blocks it lies on top of, nested: each level is indented from the left. */
  depth: number;
  /** Its step among blocks that start together: step k of n covers the column from k/n to the right edge. */
  slot: number;
  slots: number;
  /** The first later step that covers this block's title and time: the text keeps to the part before it. */
  cover: number;
}

export interface DayEntries {
  allDay: Item[];
  blocks: Span[];
}

/** How long a block is drawn at least, in minutes: a moment (start = end) still needs room for its title. As long as
 *  the shortest block put on the grid, so a 15-minute block takes exactly its time and touches the next one. */
export const MIN_SPAN = 15;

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

/** An item as its open card has it (ItemCard): the day shows it in its new place before it is saved. item is null when
 *  the card takes its date away. */
export interface Preview {
  key: string;
  item: Item | null;
}

/** preview: an item being edited, drawn as the card has it instead of as it is saved. */
export function dayEntries(m: Model, date: string, preview?: Preview | null): DayEntries {
  const allDay: Item[] = [];
  const blocks: Span[] = [];
  const p = preview?.item?.date && preview.item.status !== 'cancelled' ? preview.item : null;
  const isIt = (i: Item) => !!preview && itemKey(i) === preview.key;
  const yesterday = addDays(date, -1);
  /** The item starts on this date: a chip for its first day, or a block. */
  const first = (i: Item) => {
    if (!i.start) {
      allDay.push(i);
      return;
    }
    const s = toMin(i.start);
    const crosses = crossesMidnight(i);
    const e = !i.end ? s : crosses ? 1440 : toMin(i.end);
    blocks.push({ item: i, start: s, end: e, fromPrev: false, toNext: crosses && i.end !== '00:00' });
  };
  const hasTail = (i: Item) => crossesMidnight(i) && i.end !== '00:00';
  const tail = (i: Item) => blocks.push({ item: i, start: 0, end: toMin(i.end), fromPrev: true, toNext: false });
  // The edited item keeps its place among the others while it stays on its day.
  let placed = false;
  let placedTail = false;
  for (const i of itemsOn(m, date)) {
    if (isIt(i)) {
      if (p?.date === date) first(p);
      placed = true;
      continue;
    }
    if (i.status !== 'cancelled') first(i);
  }
  // The tail of yesterday's blocks that end after midnight.
  for (const i of itemsOn(m, yesterday)) {
    if (isIt(i)) {
      if (p?.date === yesterday && hasTail(p)) tail(p);
      placedTail = true;
      continue;
    }
    if (i.status !== 'cancelled' && hasTail(i)) tail(i);
  }
  for (const i of m.spanning) {
    const d = daysBetween(i.date, date);
    if (d > 0 && d < i.days && i.status !== 'cancelled' && !isIt(i)) allDay.push(i);
  }
  if (p) {
    if (!placed && p.date === date) first(p);
    if (!placedTail && p.date === yesterday && hasTail(p)) tail(p);
    const d = daysBetween(p.date, date);
    if (!p.start && d > 0 && d < p.days) allDay.push(p);
  }
  return { allDay, blocks };
}

/** How long a new block is, in minutes: a tap on free time, an all-day or undated item put into time. */
export const NEW_MIN = 15;

/** The height of a block's title and time, in px: a block nests on top of another only below it. */
export const HEADER_PX = 34;

/**
 * Overlapping blocks lie on top of each other, so a long block keeps the whole width and each block shows its title and
 * time:
 * - a block that starts below the title and time of the blocks under it nests on top of them, indented from the left
 *   by its depth;
 * - blocks that start closer together than that step: the longest lies at the bottom with the whole width, each next
 *   one covers the column from its step to the right edge, and the text of the ones below keeps to the uncovered part.
 *   A block uses the room a shorter one leaves once that one is over.
 * headerMin is HEADER_PX in minutes at the column's scale. A one-line block is its own title: its title ends with it.
 */
export function layout(spans: Span[], headerMin: number): Block[] {
  interface Group {
    depth: number;
    members: Block[];
  }
  const endOf = (b: Span) => Math.max(b.end, b.start + MIN_SPAN);
  const overlap = (a: Span, b: Span) => a.start < endOf(b) && b.start < endOf(a);
  const headOf = (b: Span) => Math.min(headerMin, endOf(b) - b.start);
  const placed: { b: Block; g: Group }[] = [];
  const groups: Group[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const b: Block = { ...span, depth: 0, slot: 0, slots: 1, cover: 1 };
    const under = placed.filter((p) => overlap(p.b, b));
    // The block under it that started last: if this one starts within its title, they step; otherwise it nests.
    let last: (typeof placed)[number] | undefined;
    for (const p of under) if (!last || p.b.start >= last.b.start) last = p;
    let g: Group;
    if (last && b.start - last.b.start < headOf(last.b)) g = last.g;
    else {
      g = { depth: under.length ? Math.max(...under.map((p) => p.g.depth)) + 1 : 0, members: [] };
      groups.push(g);
    }
    g.members.push(b);
    placed.push({ b, g });
  }
  for (const g of groups) {
    // Longer blocks lie lower; blocks that don't overlap share a step.
    const steps: Block[][] = [];
    const bySize = [...g.members].sort((a, b) => endOf(b) - b.start - (endOf(a) - a.start) || a.start - b.start);
    for (const b of bySize) {
      let k = steps.findIndex((step) => step.every((o) => !overlap(o, b)));
      if (k < 0) k = steps.push([]) - 1;
      steps[k].push(b);
      b.slot = k;
      b.depth = g.depth;
    }
    for (const b of g.members) {
      b.slots = steps.length;
      const covering = g.members.filter((o) => o.slot > b.slot && o.start < b.start + headOf(b) && b.start < endOf(o));
      b.cover = Math.min(steps.length, ...covering.map((o) => o.slot));
    }
  }
  return placed.map((p) => p.b);
}

/** Minutes of a date under blocks, by category. A minute under several blocks counts once, for the block drawn on
 *  top: the one that starts later. */
export function dayMix(m: Model, date: string): Map<string, number> {
  const owner: (string | undefined)[] = new Array(1440);
  const spans = dayEntries(m, date).blocks.slice().sort((a, b) => a.start - b.start || b.end - a.end);
  for (const s of spans) for (let t = Math.max(0, s.start); t < Math.min(1440, s.end); t++) owner[t] = s.item.category;
  const out = new Map<string, number>();
  for (const c of owner) if (c !== undefined) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}
