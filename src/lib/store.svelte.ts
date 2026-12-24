// App state: the snapshot of the repository files, the queue of unsent actions and sync.
// The snapshot and the queue live in IndexedDB, settings and the token in localStorage. All only on this device.
//
// Actions are sent in batches: one commit for everything done in a row, once there have been QUIET_MS
// without new actions, but no later than MAX_WAIT_MS after the first of them; at once when the app goes to the
// background, or on the sync button. Marking a day's blocks one by one makes one commit, not ten. A deletion
// waits while its «Вернуть» is on screen (hold): taking it back then is only dropping it from the queue.
// The queue is kept on the device: what didn't go out before the app was closed goes on its next start.

import { openDB } from 'idb';
import * as gh from './github';
import { buildModel, isDataPath, type Files } from './model';
import { applyAll, applyOp, type NewOp, type Op } from './ops';
import { localDate } from './time';

export interface Settings {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export interface Snapshot {
  commit: string;
  tree: string;
  files: Record<string, { sha: string; text: string }>;
  /** Which set of files the app read when it downloaded the copy (DATA_FILES). */
  dataFiles?: number;
}

/** Goes up when the app starts reading new data files (isDataPath): then the copy is downloaded again. */
const DATA_FILES = 2;
/** How long after the last action the batch is sent. */
const QUIET_MS = 2_000;
/** Actions coming one after another without a pause still go out this long after the first of them. */
const MAX_WAIT_MS = 10_000;
/** How often an open app checks the repository for changes made elsewhere. */
const POLL_MS = 60_000;

export interface SyncError {
  kind: 'auth' | 'offline' | 'other';
  message: string;
}

const SETTINGS_KEY = 'calendar.settings';
// The repository is entered in settings: its name is not in the public code. The branch is always main.
const DEFAULT_SETTINGS: Settings = { token: '', owner: '', repo: '', branch: 'main' };

function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const db = openDB('calendar', 1, {
  upgrade(d) {
    d.createObjectStore('kv');
  },
});

async function idbGet<T>(key: string): Promise<T | undefined> {
  return (await db).get('kv', key);
}

async function idbSet(key: string, value: unknown): Promise<void> {
  await (await db).put('kv', $state.snapshot(value), key);
}

function texts(s: Snapshot | null): Files {
  const out: Files = {};
  if (s) for (const [p, f] of Object.entries(s.files)) out[p] = f.text;
  return out;
}

function describeError(e: unknown): SyncError {
  if (e instanceof gh.GitHubError) {
    if (e.status === 401) return { kind: 'auth', message: 'Токен не подходит или истёк. Введите новый в настройках.' };
    if (e.status === 403 && /rate limit/i.test(e.message))
      return { kind: 'other', message: 'GitHub временно ограничил запросы. Попробуйте позже.' };
    if (e.status === 403)
      return { kind: 'auth', message: 'Токену не хватает прав: нужен доступ Contents: Read and write к репозиторию с данными.' };
    if (e.status === 404)
      return { kind: 'auth', message: 'Репозиторий или ветка не найдены. Проверьте имя в настройках и доступ токена к репозиторию.' };
    return { kind: 'other', message: `GitHub ответил ${e.status}: ${e.message}` };
  }
  if (e instanceof gh.NetworkError) return { kind: 'offline', message: 'Нет связи с GitHub.' };
  return { kind: 'other', message: e instanceof Error ? e.message : String(e) };
}

/** The commit message of a batch: the action itself when there is one, else a count and the list. */
function batchMessage(ops: Op[]): string {
  if (ops.length === 1) return ops[0].message;
  const n = ops.length;
  const word = n % 10 === 1 && n % 100 !== 11 ? 'правка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'правки' : 'правок';
  return `${n} ${word} в календаре\n\n` + ops.map((o) => '- ' + o.message).join('\n');
}

class AppState {
  settings = $state<Settings>(loadSettings());
  snapshot = $state.raw<Snapshot | null>(null);
  outbox = $state.raw<Op[]>([]);
  ready = $state(false);
  syncing = $state(false);
  error = $state<SyncError | null>(null);
  notices = $state<string[]>([]);
  lastSync = $state<number | null>(Number(localStorage.getItem('calendar.lastSync')) || null);
  /** The current moment, updated every 30 seconds: the now line, what has already started. */
  now = $state(Date.now());
  today = $derived(localDate(new Date(this.now)));

  files = $derived(applyAll(texts(this.snapshot), this.outbox));
  model = $derived(buildModel(this.files));
  configured = $derived(!!(this.settings.token && this.settings.owner && this.settings.repo && this.settings.branch));

  private again = false;
  private lastAttempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Until when the batch waits: a deletion that can still be taken back. */
  private holdUntil = 0;

  async init(): Promise<void> {
    const [snap, outbox] = await Promise.all([idbGet<Snapshot>('snapshot'), idbGet<Op[]>('outbox')]);
    this.snapshot = snap ?? null;
    this.outbox = outbox ?? [];
    this.ready = true;
    // The installed app's storage must not be evicted by the browser.
    navigator.storage?.persist?.().catch(() => {});
    window.addEventListener('online', () => this.sync());
    // Closing the tab on a computer with edits not yet sent: the browser asks first, and they are sent meanwhile.
    // Phones don't ask; what is left goes on the next start.
    window.addEventListener('beforeunload', (e) => {
      if (!this.outbox.length) return;
      this.sync();
      e.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        // Leaving the app: send what is waiting now, the app may not come back soon.
        if (this.outbox.length) this.sync();
        return;
      }
      this.now = Date.now();
      if (Date.now() - this.lastAttempt > 10_000) this.sync();
    });
    setInterval(() => (this.now = Date.now()), 30_000);
    setInterval(() => {
      // A check for changes from other devices. Not while actions wait for their batch: they go with the timer.
      if (document.visibilityState === 'visible' && !this.outbox.length && Date.now() - this.lastAttempt > POLL_MS / 2) this.sync();
    }, POLL_MS);
    this.sync();
  }

  saveSettings(next: Partial<Settings>): void {
    this.settings = { ...this.settings, ...next };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
  }

  private get conf(): gh.RepoConf {
    const s = this.settings;
    return { token: s.token.trim(), owner: s.owner.trim(), repo: s.repo.trim(), branch: s.branch.trim() };
  }

  /** Queue an action; returns its id, empty for an action that changes nothing. */
  enqueue(op: NewOp): string {
    if (!op.changes.length) return '';
    // Rows may come from a form's reactive state: the queue keeps plain copies.
    const plain = $state.snapshot(op) as NewOp;
    const opId = crypto.randomUUID();
    this.outbox = [...this.outbox, { ...plain, opId, createdAt: Date.now() }];
    void idbSet('outbox', this.outbox);
    this.schedule();
    return opId;
  }

  /** The batch waits a little longer: while «Вернуть» of a deletion is on screen. */
  hold(ms: number): void {
    this.holdUntil = Math.max(this.holdUntil, Date.now() + ms);
    this.schedule();
  }

  /** When the waiting batch goes out. */
  private schedule(): void {
    clearTimeout(this.timer);
    if (!this.outbox.length) return;
    const now = Date.now();
    const oldest = Math.min(...this.outbox.map((o) => o.createdAt));
    const at = Math.max(Math.min(now + QUIET_MS, oldest + MAX_WAIT_MS), this.holdUntil);
    this.timer = setTimeout(() => this.sync(), Math.max(0, at - now));
  }

  /** Drop an unsent action without sending it. False when it is no longer waiting: sent or being sent. */
  discard(opId: string): boolean {
    if (this.syncing || !this.outbox.some((o) => o.opId === opId)) return false;
    this.outbox = this.outbox.filter((o) => o.opId !== opId);
    void idbSet('outbox', this.outbox);
    this.holdUntil = 0;
    this.schedule();
    return true;
  }

  dismissNotice(i: number): void {
    this.notices = this.notices.filter((_, j) => j !== i);
  }

  async sync(): Promise<void> {
    if (!this.configured || !this.ready) return;
    if (this.syncing) {
      this.again = true;
      return;
    }
    clearTimeout(this.timer);
    this.syncing = true;
    this.lastAttempt = Date.now();
    try {
      do {
        this.again = false;
        const head = await gh.getHead(this.conf);
        if (head !== this.snapshot?.commit || this.snapshot?.dataFiles !== DATA_FILES) await this.pull(head);
        if (this.outbox.length) await this.push();
      } while (this.again);
      this.error = null;
      this.lastSync = Date.now();
      localStorage.setItem('calendar.lastSync', String(this.lastSync));
    } catch (e) {
      this.error = describeError(e);
    } finally {
      this.syncing = false;
    }
  }

  /** Download the changed files of the head commit. */
  private async pull(head: string): Promise<void> {
    const conf = this.conf;
    const tree = await gh.getCommitTree(conf, head);
    const entries = (await gh.getTree(conf, tree)).filter((e) => e.type === 'blob' && isDataPath(e.path));
    const old = this.snapshot?.files ?? {};
    const files: Snapshot['files'] = {};
    await Promise.all(
      entries.map(async (e) => {
        files[e.path] = old[e.path]?.sha === e.sha ? old[e.path] : { sha: e.sha, text: await gh.getBlobText(conf, e.sha) };
      }),
    );
    this.snapshot = { commit: head, tree, files, dataFiles: DATA_FILES };
    await idbSet('snapshot', this.snapshot);
  }

  /** Send the whole queue as one commit. Actions queued meanwhile wait for the next round. */
  private async push(): Promise<void> {
    const conf = this.conf;
    const batch = this.outbox;
    for (let attempt = 0; attempt < 5; attempt++) {
      const snap = this.snapshot!;
      const base = texts(snap);
      let cur = base;
      const sent: Op[] = [];
      const notices: string[] = [];
      for (const op of batch) {
        const r = applyOp(cur, op);
        if (r.status === 'ok') {
          cur = r.files;
          sent.push(op);
          if (r.skipped.length) notices.push(`Не всё из «${op.message}»: ${r.skipped[0]}.`);
        } else if (r.status === 'conflict') notices.push(`Не отправлено «${op.message}»: ${r.reason}.`);
      }
      const changed = Object.keys(cur).filter((p) => cur[p] !== base[p]);
      if (changed.length) {
        const files = changed.map((path) => ({ path, content: cur[path] }));
        const tree = await gh.createTree(conf, snap.tree, files);
        const commit = await gh.createCommit(conf, batchMessage(sent), tree, snap.commit);
        try {
          await gh.updateRef(conf, commit);
        } catch (e) {
          // The branch moved while we prepared the commit: take the fresh version and apply the actions again.
          if (e instanceof gh.GitHubError && (e.status === 422 || e.status === 409)) {
            await this.pull(await gh.getHead(conf));
            continue;
          }
          throw e;
        }
        const next = { ...snap.files };
        for (const f of files) next[f.path] = { sha: await gh.blobSha(f.content), text: f.content };
        this.snapshot = { commit, tree, files: next, dataFiles: snap.dataFiles };
        await idbSet('snapshot', this.snapshot);
      }
      if (notices.length) this.notices = [...this.notices, ...notices];
      const done = new Set(batch.map((o) => o.opId));
      this.outbox = this.outbox.filter((o) => !done.has(o.opId));
      await idbSet('outbox', this.outbox);
      if (this.outbox.length) this.again = true;
      return;
    }
    throw new Error('Репозиторий всё время меняется, запись не прошла. Попробуйте ещё раз.');
  }

  /** Wipe the local copy and download everything again. Anything unsent is lost. */
  async resetLocal(): Promise<void> {
    this.snapshot = null;
    this.outbox = [];
    await Promise.all([idbSet('snapshot', null), idbSet('outbox', [])]);
    await this.sync();
  }
}

export const app = new AppState();
