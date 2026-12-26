// The data model built from the CSV files of the data repository. The format is described in its README.
// Category names and colours come only from the data; the code knows just the two special ids.
// Tags are words in the `tags` column, space-separated: they cut across categories, e.g. a trip.
// Meetings of the work calendar come from work/YYYY.csv: a script in Google writes them, the app only shows them.

import { readTable, type Row, type Table } from './csv';
import { parseRule, type Rule } from './rrule';

export type Files = Record<string, string>;

export const CATEGORIES_PATH = 'categories.csv';
export const SERIES_PATH = 'series.csv';
export const UNDATED_PATH = 'items/undated.csv';
export const INBOX = 'inbox';
export const WORK_CALENDAR = 'work-calendar';
/** «Купить»: stands under the inbox in the Tasks lists. */
export const BUY = 'buy';

export const ITEM_COLUMNS = [
  'id', 'date', 'start', 'end', 'days', 'tz', 'title', 'category', 'tags', 'status', 'at', 'deadline', 'remind', 'parent', 'series', 'occurrence', 'note',
];
export const SERIES_COLUMNS = ['id', 'title', 'category', 'tags', 'start', 'end', 'tz', 'rule', 'from', 'until', 'remind', 'note'];
export const CATEGORY_COLUMNS = ['id', 'name', 'color', 'group', 'status'];

export function isWorkPath(path: string): boolean {
  return /^work\/\d{4}\.csv$/.test(path);
}

export function isItemPath(path: string): boolean {
  return /^items\/(\d{4}|undated)\.csv$/.test(path);
}

export function isDataPath(path: string): boolean {
  return path === CATEGORIES_PATH || path === SERIES_PATH || isItemPath(path) || isWorkPath(path);
}

export function itemPath(date: string): string {
  return date ? `items/${date.slice(0, 4)}.csv` : UNDATED_PATH;
}

/** Empty: not yet, or not marked; done: I confirmed it was; cancelled: an occurrence of a series removed. */
export type Status = '' | 'done' | 'cancelled';

/** My answer to a meeting of the work calendar: accepted (or mine), maybe, not answered yet. */
export type WorkAnswer = 'accepted' | 'maybe' | 'invited';

export interface Item {
  id: string;
  date: string;
  start: string;
  end: string;
  /** How many days an all-day item lasts: 1 when the column is empty. */
  days: number;
  tz: string;
  title: string;
  category: string;
  /** Tags without «#», in the order they were added. */
  tags: string[];
  status: Status;
  at: string;
  deadline: string;
  remind: string;
  parent: string;
  series: string;
  occurrence: string;
  note: string;
  /** A series occurrence that has no row yet: it is shown from the rule. Its id is empty. */
  virtual?: boolean;
  /** A meeting of the work calendar: read-only. Its id is made up from the file and the row. */
  work?: WorkAnswer;
}

export interface Series {
  id: string;
  title: string;
  category: string;
  tags: string[];
  start: string;
  end: string;
  tz: string;
  rule: Rule | null;
  ruleText: string;
  from: string;
  until: string;
  remind: string;
  note: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  group: string;
  archived: boolean;
  index: number;
}

/** A line of the list of categories: a category without a group, or a group as a folder of its categories. */
export type CatEntry = { cat: Category } | { group: string; cats: Category[] };

/** Categories as the lists show them, in the order of categories.csv: one without a group stands on its own,
 *  a group stands where its first category is. */
export function categoryTree(cats: Category[]): CatEntry[] {
  const out: CatEntry[] = [];
  const groups = new Map<string, Category[]>();
  for (const c of cats) {
    if (!c.group) {
      out.push({ cat: c });
      continue;
    }
    const g = groups.get(c.group);
    if (g) g.push(c);
    else {
      const list = [c];
      groups.set(c.group, list);
      out.push({ group: c.group, cats: list });
    }
  }
  return out;
}

export interface Model {
  categories: Category[];
  catById: Map<string, Category>;
  series: Series[];
  seriesById: Map<string, Series>;
  /** Items with a date, in file order. */
  dated: Item[];
  /** Meetings of the work calendar, by date. They are in byDate and spanning too, but not in dated or byId. */
  work: Item[];
  /** Items without a date, in list order. */
  undated: Item[];
  byId: Map<string, Item>;
  /** Items by their date. */
  byDate: Map<string, Item[]>;
  /** All-day items longer than a day. */
  spanning: Item[];
  /** Rows of series occurrences, by `series|occurrence`. */
  overrides: Map<string, Item>;
  /** Sub-items by their project's id. */
  children: Map<string, Item[]>;
  /** Items (with and without a date) and series by tag. */
  tagged: Map<string, { items: Item[]; series: Series[] }>;
}

const tableCache = new Map<string, { text: string; table: Table }>();

/** Parse a file with memoization: the same text is not parsed twice. */
export function table(path: string, text: string): Table {
  const hit = tableCache.get(path);
  if (hit && hit.text === text) return hit.table;
  const t = readTable(text);
  tableCache.set(path, { text, table: t });
  return t;
}

export function itemPaths(files: Files): string[] {
  return Object.keys(files).filter(isItemPath).sort();
}

const STATUSES = new Set(['', 'done', 'cancelled']);

/** A tag as it is stored: lower case, no «#», a hyphen between words; letters, digits, hyphens. «#Отпуск Кельхайм» → «отпуск-кельхайм». */
export function normTag(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parseTags(s: string | undefined): string[] {
  return [...new Set((s ?? '').split(/\s+/).map(normTag).filter(Boolean))];
}

export function tagsText(tags: string[]): string {
  return tags.join(' ');
}

export function toItem(r: Row): Item {
  return {
    id: r.id ?? '',
    date: r.date ?? '',
    start: r.start ?? '',
    end: r.end ?? '',
    days: Math.max(1, Number(r.days) || 1),
    tz: r.tz ?? '',
    title: r.title ?? '',
    category: r.category || INBOX,
    tags: parseTags(r.tags),
    status: (STATUSES.has(r.status) ? r.status : '') as Status,
    at: r.at ?? '',
    deadline: r.deadline ?? '',
    remind: r.remind ?? '',
    parent: r.parent ?? '',
    series: r.series ?? '',
    occurrence: r.occurrence ?? '',
    note: r.note ?? '',
  };
}

export function itemRow(i: Item): Row {
  return {
    id: i.id,
    date: i.date,
    start: i.start,
    end: i.end,
    days: i.date && !i.start && i.days > 1 ? String(i.days) : '',
    tz: i.tz,
    title: i.title,
    category: i.category,
    tags: tagsText(i.tags),
    status: i.status,
    at: i.at,
    deadline: i.deadline,
    remind: i.remind,
    parent: i.parent,
    series: i.series,
    occurrence: i.occurrence,
    note: i.note,
  };
}

export function seriesRow(s: Series): Row {
  return {
    id: s.id,
    title: s.title,
    category: s.category,
    tags: tagsText(s.tags),
    start: s.start,
    end: s.end,
    tz: s.tz,
    rule: s.ruleText,
    from: s.from,
    until: s.until,
    remind: s.remind,
    note: s.note,
  };
}

const itemsCache = new Map<string, { text: string; items: Item[] }>();

function fileItems(path: string, text: string): Item[] {
  const hit = itemsCache.get(path);
  if (hit && hit.text === text) return hit.items;
  const items = table(path, text).rows.map((r) => toItem(r.values));
  itemsCache.set(path, { text, items });
  return items;
}

const workCache = new Map<string, { text: string; items: Item[] }>();

function workItems(path: string, text: string): Item[] {
  const hit = workCache.get(path);
  if (hit && hit.text === text) return hit.items;
  const year = path.slice(5, 9);
  const items = table(path, text).rows.map(({ values: r }, n): Item => ({
    id: `w${year}-${n}`,
    date: r.date ?? '',
    start: r.start ?? '',
    end: r.end ?? '',
    days: Math.max(1, Number(r.days) || 1),
    tz: r.tz ?? '',
    title: r.title || 'Без названия',
    category: WORK_CALENDAR,
    tags: [],
    status: '',
    at: '',
    deadline: '',
    remind: '',
    parent: '',
    series: '',
    occurrence: '',
    note: '',
    work: r.status === 'maybe' || r.status === 'invited' ? r.status : 'accepted',
  }));
  workCache.set(path, { text, items });
  return items;
}

/** A series occurrence shown from the rule, before it has a row of its own. */
export function virtualItem(s: Series, date: string): Item {
  return {
    id: '',
    date,
    start: s.start,
    end: s.end,
    days: 1,
    tz: s.tz,
    title: s.title,
    category: s.category,
    tags: [...s.tags],
    status: '',
    at: '',
    deadline: '',
    remind: s.remind,
    parent: '',
    series: s.id,
    occurrence: date,
    note: s.note,
    virtual: true,
  };
}

/** A key that tells items apart, virtual occurrences included. */
export function itemKey(i: Item): string {
  return i.virtual ? `v:${i.series}:${i.occurrence}` : i.id;
}

export function buildModel(files: Files): Model {
  const categories: Category[] = [];
  if (files[CATEGORIES_PATH]) {
    table(CATEGORIES_PATH, files[CATEGORIES_PATH]).rows.forEach(({ values: r }, index) => {
      if (!r.id) return;
      categories.push({
        id: r.id,
        name: r.name || r.id,
        color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#9E9E9E',
        group: r.group ?? '',
        archived: r.status === 'archived',
        index,
      });
    });
  }
  const catById = new Map(categories.map((c) => [c.id, c]));

  const series: Series[] = [];
  if (files[SERIES_PATH]) {
    for (const { values: r } of table(SERIES_PATH, files[SERIES_PATH]).rows) {
      if (!r.id) continue;
      series.push({
        id: r.id,
        title: r.title ?? '',
        category: r.category || INBOX,
        tags: parseTags(r.tags),
        start: r.start ?? '',
        end: r.end ?? '',
        tz: r.tz ?? '',
        rule: parseRule(r.rule ?? ''),
        ruleText: r.rule ?? '',
        from: r.from ?? '',
        until: r.until ?? '',
        remind: r.remind ?? '',
        note: r.note ?? '',
      });
    }
  }
  const seriesById = new Map(series.map((s) => [s.id, s]));

  const dated: Item[] = [];
  let undated: Item[] = [];
  for (const path of itemPaths(files)) {
    const items = fileItems(path, files[path]);
    if (path === UNDATED_PATH) undated = items;
    else for (const i of items) dated.push(i);
  }

  const work: Item[] = [];
  for (const path of Object.keys(files).filter(isWorkPath).sort()) {
    for (const i of workItems(path, files[path])) if (i.date) work.push(i);
  }

  const byId = new Map<string, Item>();
  const byDate = new Map<string, Item[]>();
  const spanning: Item[] = [];
  const overrides = new Map<string, Item>();
  const children = new Map<string, Item[]>();
  const index = (i: Item) => {
    byId.set(i.id, i);
    if (i.series && i.occurrence) overrides.set(`${i.series}|${i.occurrence}`, i);
    if (i.parent) {
      const list = children.get(i.parent);
      if (list) list.push(i);
      else children.set(i.parent, [i]);
    }
  };
  for (const i of dated) {
    index(i);
    const list = byDate.get(i.date);
    if (list) list.push(i);
    else byDate.set(i.date, [i]);
    if (!i.start && i.days > 1) spanning.push(i);
  }
  for (const i of undated) index(i);
  for (const i of work) {
    const list = byDate.get(i.date);
    if (list) list.push(i);
    else byDate.set(i.date, [i]);
    if (!i.start && i.days > 1) spanning.push(i);
  }

  const tagged = new Map<string, { items: Item[]; series: Series[] }>();
  const slot = (t: string) => {
    let e = tagged.get(t);
    if (!e) tagged.set(t, (e = { items: [], series: [] }));
    return e;
  };
  for (const i of dated) for (const t of i.tags) slot(t).items.push(i);
  for (const i of undated) for (const t of i.tags) slot(t).items.push(i);
  for (const s of series) for (const t of s.tags) slot(t).series.push(s);

  return { categories, catById, series, seriesById, dated, work, undated, byId, byDate, spanning, overrides, children, tagged };
}

/** The colour of a category, grey for one missing from categories.csv. */
export function colorOf(m: Model, category: string): string {
  return m.catById.get(category)?.color ?? '#9E9E9E';
}

export function categoryName(m: Model, category: string): string {
  return m.catById.get(category)?.name ?? category;
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

/** A new random id of 8 characters a-z2-7 that no item or series has. */
export function newId(m: Model, taken: Set<string> = new Set()): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const id = Array.from(bytes, (b) => ID_ALPHABET[b & 31]).join('');
    if (!m.byId.has(id) && !m.seriesById.has(id) && !taken.has(id)) return id;
  }
}
