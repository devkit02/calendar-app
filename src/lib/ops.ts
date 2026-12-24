// The queue keeps not copies of files but actions on rows by id. Before sending, an action
// is applied to the fresh version of the files, so other edits (by hand, by an AI, on another device)
// are not overwritten. Applying again is safe: adding an id that exists, or deleting a missing row, changes nothing.
//
// One action is one thing the user did: a block moved, a day marked as planned. It may touch several rows,
// and several actions in a row go to GitHub as one commit (see store.svelte.ts).

import { insertLine, removeRange, replaceRange, rowLine, type Row } from './csv';
import {
  CATEGORIES_PATH,
  CATEGORY_COLUMNS,
  ITEM_COLUMNS,
  SERIES_COLUMNS,
  SERIES_PATH,
  UNDATED_PATH,
  itemPath,
  itemPaths,
  table,
  type Files,
} from './model';

export type Change =
  | { t: 'item'; kind: 'add'; row: Row }
  | { t: 'item'; kind: 'edit'; id: string; changes: Row }
  | { t: 'item'; kind: 'delete'; id: string }
  | { t: 'series'; kind: 'add'; row: Row }
  | { t: 'series'; kind: 'edit'; id: string; changes: Row }
  | { t: 'category'; kind: 'add'; row: Row }
  | { t: 'category'; kind: 'edit'; id: string; changes: Row }
  /** The rows of categories.csv in this order of ids; a row not named (added elsewhere meanwhile) keeps its place
   *  after them. */
  | { t: 'category'; kind: 'order'; ids: string[] };

export interface Op {
  opId: string;
  createdAt: number;
  /** What the user did, for the commit message. */
  message: string;
  changes: Change[];
}

export type NewOp = Omit<Op, 'opId' | 'createdAt'>;

export type ApplyResult =
  | { status: 'ok'; files: Files; changed: string[]; skipped: string[] }
  | { status: 'noop' }
  | { status: 'conflict'; reason: string };

interface Found {
  path: string;
  start: number;
  end: number;
  values: Row;
}

function findItem(files: Files, id: string): Found | null {
  for (const path of itemPaths(files)) {
    for (const r of table(path, files[path]).rows) {
      if (r.values.id === id) return { path, start: r.start, end: r.end, values: r.values };
    }
  }
  return null;
}

function findOverride(files: Files, series: string, occurrence: string): Found | null {
  for (const path of itemPaths(files)) {
    for (const r of table(path, files[path]).rows) {
      if (r.values.series === series && r.values.occurrence === occurrence)
        return { path, start: r.start, end: r.end, values: r.values };
    }
  }
  return null;
}

function headerOf(path: string, text: string, fallback: string[]): string[] {
  const h = text ? table(path, text).header : [];
  return h.length ? h : fallback;
}

/** The order inside a year file: by date, all-day items first, then by start and end. */
function sortKey(r: Row): string {
  return `${r.date} ${r.start ? '1' + r.start + (r.end ?? '') : '0'}`;
}

/** Insert an item: into a year file after the last row not later than it, into the undated list at the end. */
function insertItem(text: string, path: string, row: Row): string {
  if (!text) text = ITEM_COLUMNS.join(',') + '\n';
  const t = table(path, text);
  const line = rowLine(headerOf(path, text, ITEM_COLUMNS), row);
  if (path === UNDATED_PATH) return insertLine(text, text.length, line);
  const key = sortKey(row);
  let offset = t.bodyStart;
  for (let i = t.rows.length - 1; i >= 0; i--) {
    if (sortKey(t.rows[i].values) <= key) {
      offset = t.rows[i].end;
      break;
    }
  }
  return insertLine(text, offset, line);
}

function editItem(files: Files, found: Found, changes: Row): Files {
  const merged: Row = { ...found.values, ...changes, id: found.values.id };
  const header = headerOf(found.path, files[found.path], ITEM_COLUMNS);
  const newPath = itemPath(merged.date);
  const moved = newPath !== found.path || (newPath !== UNDATED_PATH && sortKey(merged) !== sortKey(found.values));
  if (!moved) {
    return { ...files, [found.path]: replaceRange(files[found.path], found.start, found.end, rowLine(header, merged)) };
  }
  const out = { ...files, [found.path]: removeRange(files[found.path], found.start, found.end) };
  out[newPath] = insertItem(out[newPath] ?? '', newPath, merged);
  return out;
}

function applyChange(files: Files, c: Change): Files | string {
  if (c.t === 'item') {
    if (c.kind === 'add') {
      if (findItem(files, c.row.id)) return files;
      // An occurrence already has a row (made on another device): the change goes into it.
      if (c.row.series && c.row.occurrence) {
        const same = findOverride(files, c.row.series, c.row.occurrence);
        if (same) {
          const { id: _, ...rest } = c.row;
          return editItem(files, same, rest);
        }
      }
      const path = itemPath(c.row.date);
      return { ...files, [path]: insertItem(files[path] ?? '', path, c.row) };
    }
    const found = findItem(files, c.id);
    if (c.kind === 'delete') {
      if (!found) return files;
      return { ...files, [found.path]: removeRange(files[found.path], found.start, found.end) };
    }
    if (!found) return 'запись уже удалена в репозитории';
    return editItem(files, found, c.changes);
  }

  const path = c.t === 'series' ? SERIES_PATH : CATEGORIES_PATH;
  const columns = c.t === 'series' ? SERIES_COLUMNS : CATEGORY_COLUMNS;
  let text = files[path] || columns.join(',') + '\n';
  const t = table(path, text);
  const header = headerOf(path, text, columns);
  if (c.kind === 'order') {
    const rank = new Map(c.ids.map((id, k) => [id, k]));
    const rows = [...t.rows].sort((a, b) => (rank.get(a.values.id) ?? 1e9) - (rank.get(b.values.id) ?? 1e9));
    const body = rows.map((r) => text.slice(r.start, r.end).replace(/\n?$/, '\n')).join('');
    return { ...files, [path]: text.slice(0, t.bodyStart) + body };
  }
  if (c.kind === 'add') {
    if (t.rows.some((r) => r.values.id === c.row.id)) return files;
    // A new category goes after the last active one, before the archived ones.
    let offset = text.length;
    if (c.t === 'category') {
      const lastActive = [...t.rows].reverse().find((r) => r.values.status !== 'archived');
      offset = lastActive ? lastActive.end : t.bodyStart;
    }
    text = insertLine(text, offset, rowLine(header, c.row));
    return { ...files, [path]: text };
  }
  const row = t.rows.find((r) => r.values.id === c.id);
  if (!row) return c.t === 'series' ? 'повтор уже удалён в репозитории' : 'категория уже удалена в репозитории';
  const merged = { ...row.values, ...c.changes, id: c.id };
  return { ...files, [path]: replaceRange(text, row.start, row.end, rowLine(header, merged)) };
}

export function applyOp(files: Files, op: Op): ApplyResult {
  let cur = files;
  const skipped: string[] = [];
  for (const c of op.changes) {
    const r = applyChange(cur, c);
    if (typeof r === 'string') skipped.push(r);
    else cur = r;
  }
  const changed = Object.keys(cur).filter((p) => cur[p] !== files[p]);
  if (!changed.length) return skipped.length ? { status: 'conflict', reason: skipped[0] } : { status: 'noop' };
  return { status: 'ok', files: cur, changed, skipped };
}

/** Apply the queue to a snapshot for display. Conflicting and empty actions are skipped. */
export function applyAll(files: Files, ops: Op[]): Files {
  let cur = files;
  for (const op of ops) {
    const r = applyOp(cur, op);
    if (r.status === 'ok') cur = r.files;
  }
  return cur;
}
