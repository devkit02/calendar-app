<script lang="ts">
  import { onMount } from 'svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { hidesKeyboardBar, isIos, setHideKeyboardBar } from '../lib/keyboard';
  import { disablePush, enablePush, prepare, pushState, pushStatus, testPush, type PushState, type PushStatus } from '../lib/push';
  import { app } from '../lib/store.svelte';
  import { loadTheme, saveTheme, type Theme } from '../lib/theme';

  let token = $state(app.settings.token);
  const savedRepo = () => (app.settings.owner ? `${app.settings.owner}/${app.settings.repo}` : '');
  let repo = $state(savedRepo());
  let showToken = $state(false);
  let theme = $state<Theme>(loadTheme());
  const THEMES: { t: Theme; label: string }[] = [
    { t: 'system', label: 'Как в системе' },
    { t: 'light', label: 'Светлая' },
    { t: 'dark', label: 'Тёмная' },
  ];

  function setTheme(t: Theme) {
    theme = t;
    saveTheme(t);
  }

  // The bar with ↑ ↓ ✓ over the iPhone keyboard: an experiment (keyboard.ts).
  let hideBar = $state(hidesKeyboardBar());
  function toggleBar() {
    hideBar = !hideBar;
    setHideKeyboardBar(hideBar);
  }

  const dirty = $derived(
    token !== app.settings.token || repo.trim() !== savedRepo(),
  );

  async function save() {
    const [owner = '', name = ''] = repo.trim().split('/');
    const repoChanged = owner !== app.settings.owner || name !== app.settings.repo;
    // Unsent changes were made in the previous repository; they can't be sent to the new one.
    const n = app.outbox.length;
    if (repoChanged && n && !confirm(`Неотправленных изменений: ${n}. После смены репозитория они пропадут. Сменить?`)) return;
    app.saveSettings({ token: token.trim(), owner, repo: name, branch: 'main' });
    if (repoChanged && (app.snapshot || n)) await app.resetLocal();
    else await app.sync();
  }

  async function reset() {
    const n = app.outbox.length;
    const msg = n
      ? `Неотправленных изменений: ${n}. Они пропадут. Скачать данные заново?`
      : 'Стереть копию на устройстве и скачать данные заново?';
    if (confirm(msg)) await app.resetLocal();
  }

  // Notifications on this device (push.ts).
  let push = $state<PushState | null>(null);
  let pushBusy = $state(false);
  let pushMsg = $state('');
  let pushInfo = $state<PushStatus | null>(null);
  let prepared: Awaited<ReturnType<typeof prepare>> = null;
  const PUSH_LABEL: Record<PushState, string> = {
    'no-server': 'не настроены',
    unsupported: 'не поддерживаются',
    install: 'недоступны',
    denied: 'запрещены',
    off: 'выключены',
    on: 'включены',
  };
  const iphone = /iPhone|iPad/.test(navigator.userAgent);

  async function refreshPush() {
    push = await pushState();
    if (push === 'off' && app.configured) prepared = await prepare().catch(() => null);
    pushInfo = push === 'on' && app.configured ? await pushStatus().catch(() => null) : null;
  }
  onMount(() => void refreshPush());

  async function pushAction(f: () => Promise<void>, done: string) {
    pushBusy = true;
    pushMsg = '';
    try {
      await f();
      pushMsg = done;
    } catch (e) {
      pushMsg = (e as Error).message;
    }
    pushBusy = false;
    await refreshPush();
  }

  // In the tap itself: iOS asks for the permission only then.
  function enable() {
    const p = prepared;
    if (!p) pushMsg = 'Сервер уведомлений не отвечает';
    else void pushAction(() => enablePush(p), 'Уведомления включены');
  }

  const fmtAt = (ms: number) =>
    new Date(ms).toLocaleString('ru', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const lastSync = $derived(app.lastSync ? new Date(app.lastSync).toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const version = __APP_VERSION__;
  const buildTime = new Date(__BUILD_TIME__).toLocaleString('ru', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Header title="Настройки" />

<div class="page">
  <div class="section-title">Репозиторий с данными</div>
  <div class="card group">
    <label class="item">
      <span class="label">Токен GitHub</span>
      <div class="token">
        <input
          class="field"
          type={showToken ? 'text' : 'password'}
          bind:value={token}
          placeholder="github_pat_…"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false" />
        <button class="eye" onclick={() => (showToken = !showToken)}>{showToken ? 'Скрыть' : 'Показать'}</button>
      </div>
    </label>
    <label class="item">
      <span class="label">Репозиторий</span>
      <input class="field" bind:value={repo} placeholder="owner/repo" autocapitalize="off" spellcheck="false" />
    </label>
    <div class="item">
      <button class="btn primary wide" onclick={save} disabled={app.syncing}>
        {dirty ? 'Сохранить и проверить' : 'Проверить подключение'}
      </button>
    </div>
  </div>

  <div class="section-title">Синхронизация</div>
  <div class="card group">
    <div class="kv">
      <span>Состояние</span>
      <span class="muted">
        {#if !app.configured}не подключено{:else if app.syncing}идёт…{:else if app.error}<span class="neg">{app.error.message}</span
          >{:else if app.outbox.length}ждёт отправки{:else}всё отправлено{/if}
      </span>
    </div>
    <div class="kv"><span>Последняя синхронизация</span><span class="muted">{lastSync}</span></div>
    <div class="kv">
      <span>Версия данных</span><span class="muted num">{app.snapshot?.commit.slice(0, 7) ?? '—'}</span>
    </div>
    <div class="kv"><span>Записей</span><span class="muted num">{app.model.dated.length + app.model.undated.length}</span></div>
    <div class="kv"><span>Повторов</span><span class="muted num">{app.model.series.length}</span></div>
    <div class="kv"><span>Встреч рабочего календаря</span><span class="muted num">{app.model.work.length || 'не подключён'}</span></div>
  </div>
  <p class="note muted">Правки уходят в репозиторий через пару секунд после последней, сразу при сворачивании приложения или по кнопке синхронизации. Что не успело уйти до закрытия, уйдёт при следующем запуске.</p>

  {#if app.outbox.length}
    <div class="section-title">Не отправлено · {app.outbox.length}</div>
    <div class="card group">
      {#each app.outbox as op (op.opId)}
        <div class="kv op">
          <span class="msg">{op.message}</span>
          <button
            class="discard"
            aria-label="Отменить"
            onclick={() => confirm('Отменить это изменение? Оно не попадёт в репозиторий.') && app.discard(op.opId)}
            ><Icon name="x" size={16} /></button>
        </div>
      {/each}
    </div>
  {/if}

  {#if app.notices.length}
    <div class="section-title">Не удалось применить</div>
    <div class="card group">
      {#each app.notices as n, i (i)}
        <div class="kv op">
          <span class="msg">{n}</span>
          <button class="discard" aria-label="Скрыть" onclick={() => app.dismissNotice(i)}><Icon name="x" size={16} /></button>
        </div>
      {/each}
    </div>
  {/if}

  {#if push}
    <div class="section-title">Уведомления</div>
    <div class="card group">
      <div class="kv"><span>На этом устройстве</span><span class="muted">{PUSH_LABEL[push]}</span></div>
      {#if push === 'off'}
        <div class="item">
          <button class="btn primary wide" onclick={enable} disabled={pushBusy || !app.configured}>Включить уведомления</button>
        </div>
      {:else if push === 'on'}
        {#if pushInfo}
          <div class="kv"><span>Устройства</span><span class="muted">{pushInfo.devices.map((x) => x.name).join(', ') || '—'}</span></div>
          {#each pushInfo.next.slice(0, 3) as r, k (k)}
            <div class="kv op"><span class="msg">{r.title}</span><span class="muted">{fmtAt(r.at)}</span></div>
          {/each}
        {/if}
        <div class="item pair">
          <button class="btn wide" onclick={() => pushAction(testPush, 'Отправлено: уведомление придёт через пару секунд')} disabled={pushBusy}
            >Проверить</button>
          <button class="btn wide" onclick={() => pushAction(disablePush, 'Уведомления выключены')} disabled={pushBusy}>Выключить</button>
        </div>
      {/if}
    </div>
    <p class="note muted">
      {#if pushMsg}{pushMsg}. {/if}
      {#if push === 'no-server'}
        Сервер уведомлений ещё не выложен: в репозитории calendar-app нет секретов Cloudflare.
      {:else if push === 'install'}
        На iPhone уведомления работают только в приложении с экрана «Домой»: Поделиться → На экран «Домой».
      {:else if push === 'unsupported'}
        Этот браузер не умеет принимать уведомления.
      {:else if push === 'denied'}
        {iphone ? 'Разреши их: Настройки iPhone → Уведомления → calendar-app.' : 'Разреши их в настройках сайта в браузере.'}
      {:else}
        Напоминания приходят, даже когда приложение закрыто. Ставятся в карточке записи: «когда» → «Напоминание».
      {/if}
    </p>
  {/if}

  <div class="section-title">Тема</div>
  <div class="card group">
    <div class="item">
      <div class="seg" role="group" aria-label="Тема">
        {#each THEMES as o (o.t)}
          <button class:on={theme === o.t} onclick={() => setTheme(o.t)}>{o.label}</button>
        {/each}
      </div>
    </div>
  </div>
  <p class="note muted">«Как в системе» переключается вместе с телефоном или компьютером. Выбор хранится на этом устройстве.</p>

  {#if isIos}
    <div class="section-title">Клавиатура</div>
    <div class="card group">
      <button class="kv switch-row" role="switch" aria-checked={hideBar} onclick={toggleBar}>
        <span>Скрывать панель над клавиатурой</span>
        <span class="switch" class:on={hideBar}></span>
      </button>
    </div>
    <p class="note muted">
      Эксперимент: убирает полосу ↑ ↓ ✓ над клавиатурой iPhone. Safari не даёт сайтам её выключать, поэтому это обходной приём, и на
      каких-то версиях iOS он может не сработать. Если клавиатура перестала появляться или мигает — выключи.
    </p>
  {/if}

  <div class="section-title">Данные на устройстве</div>
  <div class="card group">
    <div class="item">
      <button class="btn wide" onclick={reset} disabled={!app.configured || app.syncing}>Скачать всё заново</button>
    </div>
  </div>

  <p class="foot muted">calendar-app {version} · сборка {buildTime}</p>
</div>

<style>
  .seg {
    display: flex;
    gap: 6px;
  }
  .switch-row {
    width: 100%;
    color: var(--text);
    text-align: left;
  }
  .switch {
    position: relative;
    flex: none;
    width: 51px;
    height: 31px;
    border-radius: 16px;
    background: var(--surface-3);
    transition: background 0.2s ease;
  }
  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 27px;
    height: 27px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
    transition: transform 0.2s ease;
  }
  .switch.on {
    background: var(--accent);
  }
  .switch.on::after {
    transform: translateX(20px);
  }
  .seg button {
    flex: 1;
    height: 36px;
    border-radius: 10px;
    background: var(--surface-2);
    font-weight: 600;
    font-size: 14px;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px 24px;
  }
  .group {
    overflow: hidden;
  }
  .pair {
    display: flex;
    gap: 8px;
  }
  .item {
    display: block;
    padding: 12px 14px;
    border-bottom: 1px solid var(--line);
  }
  .item:last-child {
    border-bottom: none;
  }
  .token {
    display: flex;
    gap: 8px;
  }
  .token .field {
    flex: 1;
    min-width: 0;
  }
  .eye {
    color: var(--accent);
    font-weight: 600;
    padding: 0 6px;
  }
  .note {
    font-size: 13px;
    margin: 8px 4px 0;
  }
  .kv {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 13px 16px;
    border-bottom: 1px solid var(--line);
    font-size: 15px;
  }
  .kv:last-child {
    border-bottom: none;
  }
  .kv > span:last-child {
    text-align: right;
  }
  .op .msg {
    flex: 1;
    font-size: 14px;
    text-align: left !important;
  }
  .discard {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-2);
    flex: none;
  }
  .foot {
    text-align: center;
    font-size: 12px;
    margin-top: 28px;
  }
</style>
