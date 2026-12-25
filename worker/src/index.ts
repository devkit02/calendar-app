// The push server of calendar-app: a Cloudflare Worker on the free plan.
//
// Every minute (cron) it sends the reminders that are due by its plan, then looks at the head commit of the data;
// when the data changed, or the plan runs short, it makes a new plan (schedule.ts) and sends what the new plan has
// for this minute too. The plan lives in memory and, for a fresh instance, in KV.
//
// The app asks it over HTTP, with its own GitHub token: the server checks that the token may write the data repo,
// and forgets it. GET /key — the public key to subscribe with; POST /subscribe, /unsubscribe, /test; GET /status.
//
// Settings (wrangler.toml): REPO, APP_URL; the secret DATA_TOKEN — a GitHub token that may read the data.

import { b64url, newVapid, send, type SendResult, type Subscription, type Vapid } from './push';
import { GitHubError, makePlan, Repo, warmUp, type Plan, type Reminder } from './schedule';

interface Env {
  KV: KVNamespace;
  DATA_TOKEN: string;
  REPO: string;
  APP_URL: string;
  /** Tests only: another address of the GitHub API. */
  GITHUB_API?: string;
}

interface Device {
  name: string;
  added: string;
  sub: Subscription;
}

warmUp();

let plan: Plan | null = null;
let lastRun = 0;
let vapidKeys: Vapid | null = null;
const trusted = new Map<string, number>();

async function vapid(env: Env): Promise<Vapid> {
  if (vapidKeys) return vapidKeys;
  let v = await env.KV.get<Vapid>('vapid', 'json');
  if (!v) {
    v = await newVapid();
    await env.KV.put('vapid', JSON.stringify(v));
  }
  return (vapidKeys = v);
}

// Read afresh each time: another instance may have added a device.
async function devices(env: Env): Promise<Device[]> {
  return (await env.KV.get<Device[]>('devices', 'json')) ?? [];
}

function messageOf(r: Reminder, env: Env) {
  return { title: r.title, body: r.body, tag: r.tag, url: `${env.APP_URL}#/?d=${r.date}&open=${encodeURIComponent(r.key)}` };
}

/** Sends messages to every device; a device whose subscription is gone is forgotten. */
async function broadcast(env: Env, messages: unknown[]): Promise<void> {
  if (!messages.length) return;
  const list = await devices(env);
  if (!list.length) return;
  const keys = await vapid(env);
  const results = await Promise.all(
    list.map(async (d) => {
      let r: SendResult = 'ok';
      for (const m of messages) if ((await send(keys, d.sub, m, env.APP_URL)) === 'gone') r = 'gone';
      return r;
    }),
  );
  const alive = list.filter((_, k) => results[k] !== 'gone');
  if (alive.length !== list.length) await env.KV.put('devices', JSON.stringify(alive));
}

const id = (r: Reminder) => `${r.tag}@${r.at}`;

function due(p: Plan | null, since: number, minute: number, sent: Set<string>): Reminder[] {
  const out = (p?.list ?? []).filter((r) => r.at > since && r.at <= minute && !sent.has(id(r)));
  for (const r of out) sent.add(id(r));
  return out;
}

/** Once a day at most: the server can't read the data, so reminders have stopped. */
async function warnToken(env: Env, now: number): Promise<void> {
  const last = Number((await env.KV.get('warned')) ?? 0);
  if (now - last < 24 * 3600_000) return;
  await env.KV.put('warned', String(now));
  await broadcast(env, [
    {
      title: 'Напоминания остановились',
      body: 'Сервер уведомлений не может прочитать данные календаря: токен DATA_TOKEN истёк или отозван. Замени его в секретах репозитория calendar-app.',
      tag: 'token',
      url: env.APP_URL,
    },
  ]);
}

async function tick(env: Env, scheduledTime: number): Promise<void> {
  const minute = Math.floor(scheduledTime / 60_000) * 60_000;
  // What was missed since the last run of this instance, up to 10 minutes; a fresh instance takes this minute.
  const since = lastRun && minute - lastRun <= 10 * 60_000 ? lastRun : minute - 60_000;
  plan ??= await env.KV.get<Plan>('plan', 'json');
  const sent = new Set<string>();
  await broadcast(env, due(plan, since, minute, sent).map((r) => messageOf(r, env)));
  try {
    const repo = new Repo(env.REPO, env.DATA_TOKEN, env.GITHUB_API);
    const sha = await repo.head();
    if (!plan || plan.sha !== sha || plan.to - minute < 2 * 3600_000) {
      const before = new Set((plan?.list ?? []).map(id));
      plan = await makePlan(repo, sha, minute);
      await env.KV.put('plan', JSON.stringify(plan));
      // Due now, and up to 10 minutes late a reminder that the new data brought: set for a moment just gone.
      const late = plan.list.filter((r) => r.at > minute - 10 * 60_000 && r.at <= since && !before.has(id(r)));
      await broadcast(env, [...late, ...due(plan, since, minute, sent)].map((r) => messageOf(r, env)));
    }
  } catch (e) {
    if (e instanceof GitHubError && (e.status === 401 || e.status === 403 || e.status === 404)) await warnToken(env, minute);
    else throw e;
  } finally {
    lastRun = minute;
  }
}

async function sha256(s: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

/** The token may write the data repo: it is the app of its owner. Kept for 10 minutes as a hash. */
async function authorized(req: Request, env: Env): Promise<boolean> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!token) return false;
  const h = await sha256(token);
  if ((trusted.get(h) ?? 0) > Date.now()) return true;
  const res = await fetch(`${env.GITHUB_API ?? 'https://api.github.com'}/repos/${env.REPO}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'calendar-push' },
  });
  const ok = res.ok && !!((await res.json()) as { permissions?: { push?: boolean } }).permissions?.push;
  if (ok) trusted.set(h, Date.now() + 10 * 60_000);
  return ok;
}

/** A push service is reached over https; a local test (GITHUB_API set) may use a local one. */
function validSub(s: unknown, env: Env): s is Subscription {
  const x = s as Subscription;
  if (!x || typeof x.endpoint !== 'string' || typeof x.keys?.p256dh !== 'string' || typeof x.keys?.auth !== 'string') return false;
  return x.endpoint.startsWith('https://') || (!!env.GITHUB_API && x.endpoint.startsWith('http://127.0.0.1:'));
}

async function handle(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  const path = new URL(req.url).pathname;
  if (path === '/key') return json({ key: (await vapid(env)).publicKey });
  if (!['/subscribe', '/unsubscribe', '/test', '/status'].includes(path)) return json({ error: 'Нет такого адреса' }, 404);
  if (!(await authorized(req, env))) return json({ error: 'Токен GitHub из настроек не может писать в репозиторий данных' }, 401);
  const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};
  const list = await devices(env);

  if (path === '/subscribe') {
    if (!validSub(body.subscription, env)) return json({ error: 'Неверная подписка' }, 400);
    const sub = body.subscription;
    const name = typeof body.name === 'string' ? body.name.slice(0, 40) : 'Устройство';
    const next = [...list.filter((d) => d.sub.endpoint !== sub.endpoint), { name, added: new Date().toISOString(), sub: { endpoint: sub.endpoint, keys: sub.keys } }];
    await env.KV.put('devices', JSON.stringify(next));
    return json({ ok: true, devices: next.length });
  }
  if (path === '/unsubscribe') {
    const next = list.filter((d) => d.sub.endpoint !== body.endpoint);
    if (next.length !== list.length) await env.KV.put('devices', JSON.stringify(next));
    return json({ ok: true });
  }
  if (path === '/test') {
    const d = list.find((x) => x.sub.endpoint === body.endpoint);
    if (!d) return json({ error: 'Это устройство не подписано: выключи и включи уведомления' }, 404);
    const r = await send(await vapid(env), d.sub, { title: 'Проверка', body: 'Уведомления работают', tag: 'test', url: env.APP_URL }, env.APP_URL, 60);
    if (r === 'gone') await env.KV.put('devices', JSON.stringify(list.filter((x) => x !== d)));
    return r === 'ok' ? json({ ok: true }) : json({ error: r === 'gone' ? 'Подписка устарела: выключи и включи уведомления' : 'Сервис уведомлений не принял сообщение' }, 502);
  }
  // /status
  const p = plan ?? (await env.KV.get<Plan>('plan', 'json'));
  return json({
    devices: list.map((d) => ({ name: d.name, added: d.added })),
    sha: p?.sha ?? null,
    next: (p?.list ?? []).filter((r) => r.at > Date.now()).slice(0, 10).map((r) => ({ at: r.at, title: r.title, body: r.body })),
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? '';
    const own = new URL(env.APP_URL).origin;
    const cors: Record<string, string> = {
      'Access-Control-Allow-Origin': origin === own || /^http:\/\/localhost(:\d+)?$/.test(origin) ? origin : own,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      return await handle(req, env, cors);
    } catch (e) {
      console.log('error', (e as Error).stack);
      return new Response(JSON.stringify({ error: 'Ошибка сервера уведомлений' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(tick(env, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
