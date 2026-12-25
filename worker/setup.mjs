// Before `wrangler deploy` in the deploy workflow: finds the Cloudflare account, makes the KV namespace of the push
// server once and puts its id into wrangler.toml, makes sure the account has a workers.dev subdomain, and gives the
// server's address to the app's build (the step output url). Needs CLOUDFLARE_API_TOKEN.

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const token = process.env.CLOUDFLARE_API_TOKEN;
const NAME = 'calendar-push';

async function api(path, init = {}) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && body.success !== false, status: res.status, result: body.result, errors: body.errors ?? [] };
}

function fail(msg) {
  console.log(`::error::${msg}`);
  process.exit(1);
}

let account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!account) {
  const r = await api('/accounts');
  if (!r.ok || !r.result?.length) fail('Токен Cloudflare не видит ни одного аккаунта: создай его по шаблону «Edit Cloudflare Workers»');
  account = r.result[0].id;
}

const list = await api(`/accounts/${account}/storage/kv/namespaces?per_page=100`);
if (!list.ok) fail(`Нет доступа к KV: ${JSON.stringify(list.errors)}`);
let ns = list.result.find((n) => n.title === NAME);
if (!ns) {
  const made = await api(`/accounts/${account}/storage/kv/namespaces`, { method: 'POST', body: JSON.stringify({ title: NAME }) });
  if (!made.ok) fail(`Не удалось создать KV: ${JSON.stringify(made.errors)}`);
  ns = made.result;
  console.log('KV namespace made');
}
writeFileSync('wrangler.toml', readFileSync('wrangler.toml', 'utf8').replace('id = "KV_ID"', `id = "${ns.id}"`));

let sub = (await api(`/accounts/${account}/workers/subdomain`)).result?.subdomain;
for (const name of [process.env.GITHUB_REPOSITORY_OWNER?.toLowerCase(), `calendar-${account.slice(0, 6)}`]) {
  if (sub || !name) break;
  const r = await api(`/accounts/${account}/workers/subdomain`, { method: 'PUT', body: JSON.stringify({ subdomain: name }) });
  if (r.ok) sub = r.result?.subdomain ?? name;
}
if (!sub) fail('У аккаунта нет поддомена workers.dev: открой Workers & Pages в панели Cloudflare и выбери его');

const url = `https://${NAME}.${sub}.workers.dev`;
console.log(`push server: ${url}`);
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `CLOUDFLARE_ACCOUNT_ID=${account}\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);
