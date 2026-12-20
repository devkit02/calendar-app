// What the user does, turned into actions on rows. The rules of plan and fact are in the data README,
// section «План и факт»: a block added after its start is a fact outside the plan, a time change on the
// block's day or later keeps the planned time in `plan`, a move to a later day counts in `moved`.

import type { Row } from './csv';
import { dayEntries } from './day';
import { itemRow, newId, seriesRow, type Item, type Model, type Series, type Status } from './model';
import type { Change } from './ops';
import { describeRule, ruleText, type Rule } from './rrule';
import { app } from './store.svelte';
import { addDays, deviceTz, instant, toMin, wallClock } from './time';

export interface Slot {
  date: string;
  start: string;
  end: string;
  days?: number;
}

/** Whether a moment in a zone has come. */
function started(date: string, time: string, tz: string): boolean {
  return instant(date, time, tz || deviceTz()) <= app.now;
}

function todayIn(tz: string): string {
  return wallClock(app.now, tz || deviceTz()).date;
}

/** «Обед» 2026-12-21 13:30–14:30 */
export function describe(i: { title: string; date: string; start: string; end: string }): string {
  const when = !i.date ? 'без даты' : i.start ? `${i.date} ${i.start}–${i.end}` : i.date;
  return `«${i.title}» ${when}`;
}

/** The change for an item: an edit of its row, or a new row for an occurrence shown from its series. */
function changeOf(m: Model, i: Item, changes: Row, taken: Set<string>): Change {
  if (!i.virtual) return { t: 'item', kind: 'edit', id: i.id, changes };
  const id = newId(m, taken);
  taken.add(id);
  return { t: 'item', kind: 'add', row: { ...itemRow(i), id, ...changes } };
}

/** The new time of an item, with what it means for the plan. */
export function retimeChanges(i: Item, slot: Slot): Row {
  const ch: Row = { date: slot.date, start: slot.start, end: slot.end, days: slot.days && slot.days > 1 ? String(slot.days) : '' };
  if (!slot.date) {
    ch.tz = '';
    ch.start = ch.end = ch.days = '';
  } else if (!i.tz) ch.tz = deviceTz();
  const tz = ch.tz || i.tz;
  if (i.status === 'done') {
    // A fact corrected on its day or later: the plan is the time before the first correction.
    if (slot.date === i.date && i.start && slot.start && !i.plan && (slot.start !== i.start || slot.end !== i.end)) ch.plan = `${i.start}-${i.end}`;
    return ch;
  }
  if (slot.date !== i.date) {
    if (i.date && (!slot.date || slot.date > i.date)) ch.moved = String(i.moved + 1);
    // The plan is now the new day.
    ch.plan = '';
    // Put from a list into time that has already begun: a fact outside the plan.
    if (!i.date && slot.date && slot.start && started(slot.date, slot.start, tz)) {
      ch.status = 'done';
      ch.plan = 'none';
    }
  } else if (i.start && slot.start && (slot.start !== i.start || slot.end !== i.end) && !i.plan && todayIn(tz) >= i.date) {
    ch.plan = `${i.start}-${i.end}`;
  }
  return ch;
}

export function moveItem(i: Item, slot: Slot): void {
  if (i.work) return;
  const m = app.model;
  if (slot.date === i.date && slot.start === i.start && slot.end === i.end && (slot.days ?? 1) === i.days) return;
  const ch = retimeChanges(i, slot);
  const target = describe({ ...i, ...slot }).replace(/^«.*?» /, '');
  app.enqueue({
    message: !i.date
      ? `В календарь: «${i.title}» ${target}`
      : !slot.date
        ? `В список: ${describe(i)}`
        : slot.date === i.date
          ? `Время: ${describe(i)} → ${target.slice(11) || 'весь день'}`
          : `Перенос: ${describe(i)} → ${target}`,
    changes: [changeOf(m, i, ch, new Set())],
  });
}

const STATUS_VERB: Record<Status, string> = { done: 'Сделано', skipped: 'Не было', cancelled: 'Убрано', '': 'Снова в плане' };

export function setStatus(i: Item, status: Status): void {
  if (i.work) return;
  const m = app.model;
  const ch: Row = { status };
  // A list item ticked off: done today.
  if (!i.date && status === 'done') {
    ch.date = app.today;
    ch.tz = deviceTz();
  }
  app.enqueue({ message: `${STATUS_VERB[status]}: ${describe(i)}`, changes: [changeOf(m, i, ch, new Set())] });
}

/** Unmarked blocks of a day that are over: what «Остальное — как в плане» marks. */
export function unmarkedBlocks(m: Model, date: string): Item[] {
  return dayEntries(m, date)
    .blocks.filter((b) => !b.fromPrev && !b.item.work && b.item.status === '' && hasEnded(b.item, app.now))
    .map((b) => b.item);
}

export function restAsPlanned(date: string): number {
  const m = app.model;
  const items = unmarkedBlocks(m, date);
  if (!items.length) return 0;
  const taken = new Set<string>();
  app.enqueue({
    message: `Как в плане: ${date}, блоков: ${items.length}`,
    changes: items.map((i) => changeOf(m, i, { status: 'done' }, taken)),
  });
  return items.length;
}

/** Delete a row that should not have been there at all. An occurrence of a series is removed with `cancelled`. */
export function deleteItem(i: Item): void {
  if (i.work) return;
  const m = app.model;
  if (i.series) {
    app.enqueue({ message: `Убрано: ${describe(i)}`, changes: [changeOf(m, i, { status: 'cancelled' }, new Set())] });
    return;
  }
  const kids = m.children.get(i.id) ?? [];
  app.enqueue({
    message: `Удаление: ${describe(i)}`,
    // Sub-items stay, without the project.
    changes: [{ t: 'item', kind: 'delete', id: i.id }, ...kids.map((k): Change => ({ t: 'item', kind: 'edit', id: k.id, changes: { parent: '' } }))],
  });
}

export function addToList(title: string, category: string, parent = ''): void {
  const m = app.model;
  const row = itemRow({
    id: newId(m), date: '', start: '', end: '', days: 1, tz: '', title: title.trim(), category, status: '', plan: '', moved: 0,
    at: '', deadline: '', remind: '', parent, series: '', occurrence: '', note: '',
  });
  app.enqueue({ message: `В список: «${row.title}»`, changes: [{ t: 'item', kind: 'add', row }] });
}

// ——— The item sheet ———

export interface Draft {
  title: string;
  category: string;
  date: string;
  allDay: boolean;
  start: string;
  end: string;
  days: number;
  status: Status;
  at: string;
  deadline: string;
  remind: string;
  note: string;
  parent: string;
  /** The repeat rule: null — not repeated. */
  rule: Rule | null;
  until: string;
}

export function draftOf(m: Model, i: Item): Draft {
  const s = i.series ? m.seriesById.get(i.series) : undefined;
  return {
    title: i.title,
    category: i.category,
    date: i.date,
    allDay: !i.start,
    start: i.start,
    end: i.end,
    days: i.days,
    status: i.status,
    at: i.at,
    deadline: i.deadline,
    remind: i.remind,
    note: i.note,
    parent: i.parent,
    rule: s?.rule ? { ...s.rule, byday: [...s.rule.byday] } : null,
    until: s?.until ?? '',
  };
}

function slotOf(d: Draft): Slot {
  if (!d.date) return { date: '', start: '', end: '' };
  if (d.allDay) return { date: d.date, start: '', end: '', days: d.days };
  return { date: d.date, start: d.start, end: d.end || d.start };
}

/** Fields of a row that are not about time. */
function plainChanges(i: Item, d: Draft): Row {
  const ch: Row = {};
  const fields = ['title', 'category', 'at', 'deadline', 'remind', 'note', 'parent'] as const;
  for (const f of fields) if (d[f] !== i[f]) ch[f] = f === 'title' ? d.title.trim() : d[f];
  if (d.allDay && ch.at !== undefined) ch.at = '';
  return ch;
}

function timeChanged(i: Item, d: Draft): boolean {
  const s = slotOf(d);
  return s.date !== i.date || s.start !== i.start || s.end !== i.end || (s.days ?? 1) !== i.days;
}

/** Template fields of a series a draft changes. */
function templateChanges(s: Series, d: Draft): Row {
  const ch: Row = {};
  const start = d.allDay ? '' : d.start;
  const end = d.allDay ? '' : d.end || d.start;
  const t: Row = { title: d.title.trim(), category: d.category, start, end, remind: d.remind, note: d.note };
  for (const [k, v] of Object.entries(t)) if (v !== (s as unknown as Row)[k]) ch[k] = v;
  return ch;
}

function ruleChanged(s: Series, d: Draft): boolean {
  return (d.rule ? ruleText(d.rule) : '') !== s.ruleText || d.until !== s.until;
}

/** A draft of a series occurrence changes the series itself: then the user picks «только этот» or «этот и следующие». */
export function needsScope(m: Model, i: Item, d: Draft): boolean {
  const s = i.series ? m.seriesById.get(i.series) : undefined;
  if (!s || ruleChanged(s, d)) return false;
  const tc = templateChanges(s, d);
  // An occurrence that differs from the series already: compare with the occurrence, not the template.
  return Object.keys(tc).some((k) => {
    const cur = k === 'title' ? i.title : k === 'category' ? i.category : k === 'start' ? i.start : k === 'end' ? i.end : k === 'remind' ? i.remind : i.note;
    return tc[k] !== cur;
  });
}

export function createFromDraft(d: Draft): void {
  const m = app.model;
  const tz = deviceTz();
  const slot = slotOf(d);
  if (d.rule && !slot.date) slot.date = app.today;
  if (d.rule) {
    const id = newId(m);
    const row: Row = {
      id, title: d.title.trim(), category: d.category, start: slot.start, end: slot.end, tz,
      rule: ruleText(d.rule), from: slot.date, until: d.until, remind: d.remind, note: d.note,
    };
    const changes: Change[] = [{ t: 'series', kind: 'add', row }];
    if (d.status) {
      const first = itemRow({ ...toFields(d, slot, tz), id: newId(m, new Set([id])), series: id, occurrence: slot.date, status: d.status });
      changes.push({ t: 'item', kind: 'add', row: first });
    }
    app.enqueue({ message: `Новый повтор: «${row.title}», ${describeRule(d.rule, slot.date).toLowerCase()}`, changes });
    return;
  }
  const item = toFields(d, slot, slot.date ? tz : '');
  item.id = newId(m);
  // Added after its start: a fact outside the plan.
  if (slot.date && slot.start && started(slot.date, slot.start, tz) && d.status !== 'skipped') {
    item.status = 'done';
    item.plan = 'none';
  }
  app.enqueue({ message: `Новое: ${describe(item)}`, changes: [{ t: 'item', kind: 'add', row: itemRow(item) }] });
}

function toFields(d: Draft, slot: Slot, tz: string): Item {
  return {
    id: '', date: slot.date, start: slot.start, end: slot.end, days: slot.days ?? 1, tz, title: d.title.trim(), category: d.category,
    status: d.status, plan: '', moved: 0, at: d.allDay ? '' : d.at, deadline: d.deadline, remind: d.remind,
    parent: d.parent, series: '', occurrence: '', note: d.note,
  };
}

export function saveDraft(i: Item, d: Draft, scope: 'one' | 'following'): void {
  const m = app.model;
  const s = i.series ? m.seriesById.get(i.series) : undefined;
  const taken = new Set<string>();

  // A plain item becomes a series.
  if (!s && d.rule) {
    const slot = slotOf(d);
    if (!slot.date) slot.date = i.date || app.today;
    const sid = newId(m);
    taken.add(sid);
    const tz = i.tz || deviceTz();
    const row: Row = {
      id: sid, title: d.title.trim(), category: d.category, start: slot.start, end: slot.end, tz,
      rule: ruleText(d.rule), from: slot.date, until: d.until, remind: d.remind, note: d.note,
    };
    const changes: Change[] = [{ t: 'series', kind: 'add', row }];
    // A row that is only a plan is replaced by the series; one with a history becomes its first occurrence.
    if (!i.status && !i.plan && !i.moved) changes.push({ t: 'item', kind: 'delete', id: i.id });
    else changes.push({ t: 'item', kind: 'edit', id: i.id, changes: { ...plainChanges(i, d), status: d.status, series: sid, occurrence: i.date } });
    app.enqueue({ message: `Повтор: «${row.title}», ${describeRule(d.rule, slot.date).toLowerCase()}`, changes });
    return;
  }

  const own: Row = { ...plainChanges(i, d) };
  if (timeChanged(i, d)) Object.assign(own, retimeChanges(i, slotOf(d)));
  if (d.status !== i.status) own.status = d.status;

  if (!s || (scope === 'one' && !ruleChanged(s, d))) {
    if (!Object.keys(own).length) return;
    app.enqueue({ message: `Правка: ${describe({ ...i, ...d, ...slotOf(d) })}`, changes: [changeOf(m, i, own, taken)] });
    return;
  }

  // «Этот и следующие»: the series changes from this occurrence on.
  const occ = i.occurrence;
  const tc = templateChanges(s, d);
  if (d.rule) tc.rule = ruleText(d.rule);
  tc.until = d.until;
  const changes: Change[] = [];
  let sid = s.id;
  if (occ <= s.from) {
    changes.push({ t: 'series', kind: 'edit', id: s.id, changes: tc });
  } else {
    sid = newId(m);
    taken.add(sid);
    changes.push({ t: 'series', kind: 'edit', id: s.id, changes: { until: addDays(occ, -1) } });
    changes.push({
      t: 'series',
      kind: 'add',
      row: { ...seriesRow(s), id: sid, from: occ, ...tc },
    });
    // Rows of the later occurrences follow the new series.
    for (const o of m.overrides.values()) {
      if (o.series === s.id && o.occurrence >= occ && o.id !== i.id) changes.push({ t: 'item', kind: 'edit', id: o.id, changes: { series: sid } });
    }
  }
  // This occurrence: the new template, plus what changed in it alone.
  const template = pick(tc, ['title', 'category', 'start', 'end', 'remind', 'note']);
  const specific: Row = pick(own, ['status', 'at', 'deadline', 'parent']);
  const slot = slotOf(d);
  if (slot.date !== occ) Object.assign(specific, retimeChanges(i, slot));
  if (!i.virtual) changes.push({ t: 'item', kind: 'edit', id: i.id, changes: { ...template, ...specific, series: sid } });
  else if (Object.keys(specific).length) changes.push(changeOf(m, { ...i, series: sid }, { ...template, ...specific }, taken));
  const what = d.rule ? describeRule(d.rule, occ <= s.from ? s.from : occ).toLowerCase() : '';
  app.enqueue({ message: `Повтор с ${occ}: «${d.title.trim()}»${what ? ', ' + what : ''}`, changes });
}

function pick(r: Row, keys: string[]): Row {
  const out: Row = {};
  for (const k of keys) if (r[k] !== undefined) out[k] = r[k];
  return out;
}

/** End a series: this occurrence is its last. */
export function endSeries(i: Item): void {
  const s = app.model.seriesById.get(i.series);
  if (!s) return;
  app.enqueue({ message: `Повтор закончен ${i.occurrence}: «${s.title}»`, changes: [{ t: 'series', kind: 'edit', id: s.id, changes: { until: i.occurrence } }] });
}

/** Whether a block's time is over. */
export function hasEnded(i: Item, now: number): boolean {
  if (!i.date || !i.start) return false;
  const end = instant(i.date, i.end || i.start, i.tz || deviceTz());
  return end + (i.end && i.end < i.start ? 86_400_000 : 0) <= now;
}

/** The length of a block in minutes; a block past midnight counts to its end on the next day. */
export function blockMinutes(start: string, end: string): number {
  if (!start || !end) return 0;
  const d = toMin(end) - toMin(start);
  return d < 0 ? d + 1440 : d;
}
