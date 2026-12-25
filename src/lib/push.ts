// Notifications on this device. The browser subscribes with the push server's key, and the server (worker/) keeps
// the subscription and sends the reminders of the data (remind.ts). The server answers only the GitHub token of the
// app: whoever can write the data. Its address comes with the build (VITE_PUSH_URL, set by the deploy workflow).

import { app } from './store.svelte';

export const PUSH_URL = ((import.meta.env.VITE_PUSH_URL as string | undefined) ?? '').replace(/\/$/, '');

/** no-server: the build has no server; install: an iPhone gets push only in the app on the Home Screen. */
export type PushState = 'no-server' | 'unsupported' | 'install' | 'denied' | 'off' | 'on';

const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  return 'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration() : undefined;
}

export async function pushState(): Promise<PushState> {
  if (!PUSH_URL) return 'no-server';
  if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator))
    return ios() && !matchMedia('(display-mode: standalone)').matches ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(PUSH_URL + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${app.settings.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('Сервер уведомлений не отвечает');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Сервер уведомлений ответил ${res.status}`);
  return data;
}

function bytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** What enabling needs before the tap: iOS asks for the permission and subscribes only right in the tap. */
export async function prepare(): Promise<{ reg: ServiceWorkerRegistration; key: string } | null> {
  const reg = await registration();
  if (!reg) return null;
  const { key } = await call<{ key: string }>('/key');
  return { reg, key };
}

function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Устройство';
}

/** Call in the tap, with prepare()'s answer. */
export async function enablePush(p: { reg: ServiceWorkerRegistration; key: string }): Promise<void> {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Уведомления не разрешены');
  let sub = await p.reg.pushManager.getSubscription();
  // A subscription made with another key of the server can't get its pushes.
  const key = sub?.options.applicationServerKey;
  if (sub && key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== p.key) {
    await sub.unsubscribe();
    sub = null;
  }
  try {
    sub ??= await p.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(p.key) });
  } catch (e) {
    throw new Error(`Браузер не дал подписаться на уведомления: ${(e as Error).message}`);
  }
  await call('/subscribe', { subscription: sub.toJSON(), name: deviceName() });
}

export async function disablePush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await call('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export async function testPush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) throw new Error('Уведомления на этом устройстве выключены');
  await call('/test', { endpoint: sub.endpoint });
}

export interface PushStatus {
  devices: { name: string; added: string }[];
  next: { at: number; title: string; body: string }[];
}

export function pushStatus(): Promise<PushStatus> {
  return call<PushStatus>('/status');
}
