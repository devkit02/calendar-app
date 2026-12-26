// The push server of calendar-app: a Cloudflare Worker on the free plan.
//
// Every minute (cron) the clock (a Durable Object: one instance, its own storage, so every minute sees what the
// previous ones did) looks at the head commit of the data; when the data changed, or the plan runs short, it makes a
// new plan (schedule.ts). Then it sends the reminders of the plan that are due and not sent yet: due this minute, or
// up to 10 minutes ago — a minute missed, or a reminder saved a moment after its time. What is sent is kept for a
// while, so nothing goes out twice. Cloudflare may run the cron in several instances of the worker at once; with the
// state in each instance's memory, an instance that slept caught up on what another had already sent.
//
// The app asks it over HTTP, with its own GitHub token: the server checks that the token may write the data repo,
// and forgets it. GET /key — the public key to subscribe with; POST /subscribe, /unsubscribe, /test; GET /status.
//
// Settings (wrangler.toml): REPO, APP_URL; the secret DATA_TOKEN — a GitHub token that may read the data.
// KV keeps the VAPID keys and the devices; the clock keeps the plan, what was sent, and when it last warned.

import { DurableObject } from 'cloudflare:workers';
import { b64url, newVapid, send, type SendResult, type Subscription, type Vapid } from './push';
import { GitHubError, makePlan, Repo, warmUp, type Plan, type Reminder } from './schedule';

interface Env {
  KV: KVNamespace;
  CLOCK: DurableObjectNamespace<Clock>;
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

/** How late a reminder may still go out, ms. */
const LATE = 10 * 60_000;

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

/** The one clock of the server: it plans and sends. */
export class Clock extends DurableObject<Env> {
  async tick(scheduledTime: number): Promise<void> {
    const env = this.env;
    const store = this.ctx.storage;
    const minute = Math.floor(scheduledTime / 60_000) * 60_000;
    let plan = (await store.get<Plan>('plan')) ?? null;
    try {
      const repo = new Repo(env.REPO, env.DATA_TOKEN, env.GITHUB_API);
      const sha = await repo.head();
      if (!plan || plan.sha !== sha || plan.to - minute < 2 * 3600_000) {
        plan = await makePlan(repo, sha, minute);
        await store.put('plan', plan);
      }
    } catch (e) {
      // Without the data the old plan still holds: its reminders go out.
      if (e instanceof GitHubError && (e.status === 401 || e.status === 403 || e.status === 404)) await this.warnToken(minute);
      else console.log('plan failed', (e as Error).stack);
    }
    const sent = (await store.get<Record<string, number>>('sent')) ?? {};
    const due = (plan?.list ?? []).filter((r) => r.at > minute - LATE && r.at <= minute && !(id(r) in sent));
    if (due.length) {
      await broadcast(env, due.map((r) => messageOf(r, env)));
      for (const r of due) sent[id(r)] = r.at;
    }
    let pruned = false;
    for (const [k, at] of Object.entries(sent)) {
      if (at <= minute - LATE) {
        delete sent[k];
        pruned = true;
      }
    }
    if (due.length || pruned) await store.put('sent', sent);
  }

  async plan(): Promise<Plan | null> {
    return (await this.ctx.storage.get<Plan>('plan')) ?? null;
  }

  /** Once a day at most: the server can't read the data, so reminders have stopped. */
  private async warnToken(now: number): Promise<void> {
    const last = (await this.ctx.storage.get<number>('warned')) ?? 0;
    if (now - last < 24 * 3600_000) return;
    await this.ctx.storage.put('warned', now);
    await broadcast(this.env, [
      {
        title: 'Напоминания остановились',
        body: 'Сервер уведомлений не может прочитать данные календаря: токен DATA_TOKEN истёк или отозван. Замени его в секретах репозитория calendar-app.',
        tag: 'token',
        url: this.env.APP_URL,
      },
    ]);
  }
}

const clock = (env: Env) => env.CLOCK.get(env.CLOCK.idFromName('main'));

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
  const p = await clock(env).plan();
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
    ctx.waitUntil(clock(env).tick(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
