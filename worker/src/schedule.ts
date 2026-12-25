// Which reminders go off soon. The data is read from GitHub at a commit, and only the records that can remind in the
// months ahead are parsed: the whole history would not fit the free plan's 10 ms of CPU. Such a record mentions one
// of the months (as its date, as the day of the occurrence it moved, or in its text) and has a reminder or belongs to
// a series that has one; of the series, only those with reminders are kept. The model is then built from these
// records alone, with the same code as the app.

import { itemsOn } from '../../src/lib/day';
import { parseCsv } from '../../src/lib/csv';
import { buildModel, itemKey, itemPath, SERIES_PATH, type Files } from '../../src/lib/model';
import { MAX_LEAD_DAYS, notifyText, remindAt, reminders } from '../../src/lib/remind';
import { addDays } from '../../src/lib/time';

export interface Reminder {
  /** When it goes off, ms. */
  at: number;
  /** One notification per item and reminder: a repeat replaces it. */
  tag: string;
  title: string;
  body: string;
  /** The day and the item to open on a tap. */
  date: string;
  key: string;
}

export interface Plan {
  sha: string;
  /** The span it covers, ms. */
  from: number;
  to: number;
  list: Reminder[];
}

/** How far ahead a plan reaches; a new one is made before it runs out, or at once when the data changes. */
export const HORIZON = 26 * 3600_000;

export class GitHubError extends Error {
  constructor(readonly status: number) {
    super(`GitHub ${status}`);
  }
}

export class Repo {
  constructor(
    private readonly repo: string,
    private readonly token: string,
    private readonly api = 'https://api.github.com',
  ) {}

  private get(path: string, accept: string): Promise<Response> {
    return fetch(`${this.api}/repos/${this.repo}${path}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: accept, 'User-Agent': 'calendar-push', 'X-GitHub-Api-Version': '2022-11-28' },
    });
  }

  async head(): Promise<string> {
    const res = await this.get('/commits/main', 'application/vnd.github.sha');
    if (!res.ok) throw new GitHubError(res.status);
    return (await res.text()).trim();
  }

  /** A file at a commit; '' when it isn't there. */
  async file(path: string, sha: string): Promise<string> {
    const res = await this.get(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${sha}`, 'application/vnd.github.raw');
    if (res.status === 404) return '';
    if (!res.ok) throw new GitHubError(res.status);
    return res.text();
  }
}

/** The records of a CSV text that keep() accepts, the header always: a pass that keeps a quoted line break inside its
 *  record. */
export function grepRecords(text: string, keep: (rec: string) => boolean): string {
  const parts: string[] = [];
  const n = text.length;
  let i = 0;
  let q = text.indexOf('"');
  while (i < n) {
    let j = i;
    let quoted = false;
    for (;;) {
      const nl = text.indexOf('\n', j);
      const end = nl < 0 ? n : nl;
      while (q >= 0 && q < end) {
        quoted = !quoted;
        q = text.indexOf('"', q + 1);
      }
      j = end;
      if (!quoted || nl < 0) break;
      j = end + 1;
    }
    const rec = text.slice(i, j);
    if (!parts.length || keep(rec)) parts.push(rec);
    i = j + 1;
  }
  return parts.join('\n') + '\n';
}

/** The fields of a record: split at commas when it has no quotes, else by the CSV parser. */
function fields(rec: string): string[] {
  return rec.includes('"') ? (parseCsv(rec)[0]?.fields ?? []) : rec.replace(/\r$/, '').split(',');
}

/** A line that starts a record: an id, a comma, a date or nothing, a comma. A line of a note spread over lines doesn't
 *  look like one. */
const RECORD_START = /[^,"\r\n]+,(?:\d{4}-\d\d-\d\d)?,/y;

/** The record that starts at a line start, through the lines its quotes span; null when the line doesn't start one. */
function recordAt(text: string, start: number): string | null {
  RECORD_START.lastIndex = start;
  if (!RECORD_START.test(text)) return null;
  let end = start;
  let quotes = 0;
  for (;;) {
    let nl = text.indexOf('\n', end);
    if (nl < 0) nl = text.length;
    for (let q = text.indexOf('"', end); q >= 0 && q < nl; q = text.indexOf('"', q + 1)) quotes++;
    end = nl;
    if (quotes % 2 === 0 || nl >= text.length) break;
    end = nl + 1;
  }
  return text.slice(start, end);
}

/** The records of a CSV text that mention one of the months (`,2026-12-`) and that keep() accepts, the header first.
 *  Only the places that mention a month are looked at, with indexOf: a pass over the whole text, record by record or
 *  with a regular expression, costs milliseconds. */
export function grepMonths(text: string, months: string[], keep: (rec: string) => boolean): string {
  const starts = new Set<number>();
  for (const m of months) {
    const needle = `,${m}-`;
    for (let k = text.indexOf(needle); k >= 0; k = text.indexOf(needle, k + needle.length)) starts.add(text.lastIndexOf('\n', k) + 1);
  }
  starts.delete(0);
  const parts = [text.slice(0, text.indexOf('\n') + 1 || text.length).replace(/\r?\n?$/, '\n')];
  for (const start of [...starts].sort((a, b) => a - b)) {
    const rec = recordAt(text, start);
    if (rec !== null && keep(rec)) parts.push(rec + '\n');
  }
  return parts.join('');
}

function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The reminders that go off from now till now + HORIZON. */
export async function makePlan(repo: Repo, sha: string, now: number): Promise<Plan> {
  const to = now + HORIZON;
  // Items whose reminders can go off in the span: from a day before (zones) to the span's end plus the longest lead.
  const first = addDays(utcDate(now), -1);
  const last = addDays(utcDate(to), MAX_LEAD_DAYS + 1);
  const months = new Set<string>();
  const paths = new Set<string>();
  for (let d = first; d <= last; d = addDays(d, 1)) {
    months.add(d.slice(0, 7));
    paths.add(itemPath(d));
  }

  // Series with reminders, and the items that have one or belong to such a series.
  const seriesText = await repo.file(SERIES_PATH, sha);
  const sHead = fields(seriesText.slice(0, seriesText.indexOf('\n')));
  const sRemind = sHead.indexOf('remind');
  const withRemind = new Set<string>();
  const files: Files = {
    [SERIES_PATH]: grepRecords(seriesText, (rec) => {
      const f = fields(rec);
      if (!f[sRemind]) return false;
      withRemind.add(f[0]);
      return true;
    }),
  };
  for (const p of paths) {
    const text = await repo.file(p, sha);
    if (!text) continue;
    const head = fields(text.slice(0, text.indexOf('\n')));
    const [remind, series] = [head.indexOf('remind'), head.indexOf('series')];
    files[p] = grepMonths(text, [...months], (rec) => {
      const f = fields(rec);
      return !!f[remind] || withRemind.has(f[series]);
    });
  }
  const m = buildModel(files);
  const list: Reminder[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    for (const i of itemsOn(m, d)) {
      if (!i.remind || i.status) continue;
      for (const v of reminders(i.remind)) {
        const at = remindAt(i, v);
        if (at === null || at < now - 10 * 60_000 || at >= to) continue;
        const key = itemKey(i);
        list.push({ at, tag: `${key}|${v}`, ...notifyText(i, at), date: i.date, key });
      }
    }
  }
  list.sort((a, b) => a.at - b.at);
  return { sha, from: now, to, list };
}

/** Runs the code of a plan once over a tiny sample: a fresh instance then compiles it while it starts, and its first
 *  plan costs less of the CPU limit. */
export function warmUp(): void {
  const items =
    'id,date,start,end,days,tz,title,category,tags,status,at,deadline,remind,parent,series,occurrence,note\n' +
    'warm0001,2026-01-02,10:00,11:00,,Europe/Bratislava,"a, b",x,,,,,15m;1d,,,,"n\nn"\n' +
    'warm0002,2026-01-03,,,,Europe/Bratislava,a,x,,,,,7d 09:00,,,,\n';
  const series = 'id,title,category,tags,start,end,tz,rule,from,until,remind,note\nwarm0003,a,x,,,,Europe/Kyiv,FREQ=YEARLY,2026-01-01,,09:00,\n';
  const files: Files = {
    [SERIES_PATH]: grepRecords(series, (rec) => !!fields(rec)[10]),
    [itemPath('2026-01-01')]: grepMonths(items, ['2026-01'], (rec) => !!fields(rec)[12]),
  };
  const m = buildModel(files);
  for (const d of ['2026-01-01', '2026-01-02', '2026-01-03'])
    for (const i of itemsOn(m, d))
      for (const v of reminders(i.remind)) {
        const at = remindAt(i, v);
        if (at !== null) notifyText(i, at);
      }
}
