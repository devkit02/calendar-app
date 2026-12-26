<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import CategorySheet from './components/CategorySheet.svelte';
  import TagSheet from './components/TagSheet.svelte';
  import Icon from './components/Icon.svelte';
  import ContextMenu from './components/ContextMenu.svelte';
  import Dialog from './components/Dialog.svelte';
  import ItemCard from './components/ItemCard.svelte';
  import Rail from './components/Rail.svelte';
  import TabBar from './components/TabBar.svelte';
  import { itemsOn } from './lib/day';
  import { drag } from './lib/drag.svelte';
  import { itemKey } from './lib/model';
  import { trackViewport } from './lib/keyboard';
  import { router } from './lib/router.svelte';
  import { app } from './lib/store.svelte';
  import { ui } from './lib/ui.svelte';
  import Tasks from './screens/Tasks.svelte';
  import Day from './screens/Day.svelte';
  import Settings from './screens/Settings.svelte';
  import Week from './screens/Week.svelte';

  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for a new version once an hour and on returning to the app.
      if (!reg) return;
      setInterval(() => reg.update(), 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
    },
  });

  onMount(() => {
    app.init();
    // A tap on a reminder while the app is open (public/push-sw.js): go to its item.
    const fromWorker = (e: MessageEvent) => {
      if (e.data?.type === 'open' && typeof e.data.url === 'string') location.href = e.data.url;
    };
    navigator.serviceWorker?.addEventListener('message', fromWorker);
    const stop = trackViewport();
    return () => {
      navigator.serviceWorker?.removeEventListener('message', fromWorker);
      stop();
    };
  });

  // A reminder opens its item: #/?d=2026-12-25&open=<key> shows the day and the item's card in it. An item the copy on
  // the device doesn't have yet is waited for till the first sync since the start.
  const started = Date.now();
  $effect(() => {
    const key = router.params.open;
    const date = router.params.d ?? '';
    if (!key || router.path !== '/' || !app.ready) return;
    const item = itemsOn(app.model, date).find((i) => itemKey(i) === key) ?? app.model.byId.get(key);
    if (!item && app.configured && !app.error && (app.lastSync ?? 0) < started) return;
    router.replace('/', { d: date });
    if (!item) return;
    void tick().then(() =>
      requestAnimationFrame(() => ui.openItem(item, document.querySelector(`[data-key="${CSS.escape(key)}"]`))),
    );
  });

  $effect(() => {
    void router.path;
    if (router.path !== '/') window.scrollTo(0, 0);
  });

  const showAuthBanner = $derived(app.error?.kind === 'auth' && router.path !== '/settings');
  const calendar = $derived(router.path === '/');
  const sheet = $derived(ui.sheet);
</script>

<div class="shell" class:wide={ui.wide} class:calendar>
  {#if showAuthBanner}
    <a class="banner" href="#/settings">
      <Icon name="alert" size={18} />
      <span>{app.error?.message}</span>
    </a>
  {:else if app.ready && !app.configured && router.path !== '/settings'}
    <a class="banner" href="#/settings">
      <Icon name="alert" size={18} />
      <span>Подключите репозиторий с данными в настройках</span>
    </a>
  {/if}

  <main>
    {#if router.path === '/cats' || router.path === '/cat'}
      <Tasks />
    {:else if router.path === '/settings'}
      <Settings />
    {:else if ui.wide}
      <Week />
    {:else}
      <Day />
    {/if}
  </main>

  {#if ui.wide}<Rail />{:else}<TabBar />{/if}

  {#if sheet?.kind === 'item'}
    {#key sheet}
      <ItemCard item={sheet.item} anchor={sheet.anchor} />
    {/key}
  {:else if sheet?.kind === 'new'}
    {#key sheet}
      <ItemCard slot={sheet.slot} category={sheet.category} parent={sheet.parent} anchor={sheet.anchor} again={sheet.again} />
    {/key}
  {:else if sheet?.kind === 'category'}
    {#key sheet}
      <CategorySheet category={sheet.category} />
    {/key}
  {:else if sheet?.kind === 'tag'}
    {#key sheet}
      <TagSheet tag={sheet.tag} />
    {/key}
  {/if}

  {#if drag.active && !drag.preview && !drag.overList && drag.pointer && drag.active.item}
    <div class="ghost" style:left="{drag.pointer.x}px" style:top="{drag.pointer.y}px">{drag.active.item.title}</div>
  {/if}

  {#if ui.menu}
    {#key ui.menu}
      <ContextMenu item={ui.menu.item} x={ui.menu.x} y={ui.menu.y} />
    {/key}
  {/if}

  {#if ui.dialog}
    <Dialog dialog={ui.dialog} />
  {/if}

  {#if ui.toast}
    <div class="toast" role="status">
      <span>{ui.toast.text}</span>
      {#if ui.toast.undo}
        <button
          onclick={() => {
            const undo = ui.toast?.undo;
            ui.hideToast();
            undo?.();
          }}>Вернуть</button>
      {/if}
    </div>
  {/if}

  {#if $needRefresh}
    <div class="update">
      <span>Есть новая версия</span>
      <button onclick={() => updateServiceWorker(true)}>Обновить</button>
    </div>
  {/if}
</div>

<style>
  .shell {
    min-height: 100dvh;
    /* Room for the tab bar, so it doesn't cover the last row. */
    padding-bottom: calc(var(--tabbar) + 20px);
  }
  .shell.calendar {
    padding-bottom: var(--tabbar);
  }
  .shell.wide {
    padding-bottom: 0;
    padding-left: var(--rail);
  }
  .shell.wide.calendar {
    height: 100dvh;
    overflow: hidden;
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: calc(var(--safe-top) + 10px) 16px 10px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 14px;
    font-weight: 550;
    text-decoration: none;
  }
  .banner + main :global(header) {
    padding-top: 10px;
  }
  .ghost {
    position: fixed;
    z-index: 80;
    transform: translate(-50%, -130%);
    max-width: 240px;
    padding: 6px 12px;
    border-radius: 10px;
    background: var(--text);
    color: var(--bg);
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    box-shadow: var(--shadow-lg);
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--tabbar) + 24px);
    transform: translateX(-50%);
    z-index: 60;
    max-width: calc(100% - 32px);
    padding: 10px 16px;
    border-radius: 14px;
    background: var(--text);
    color: var(--bg);
    font-size: 14px;
    font-weight: 550;
    box-shadow: var(--shadow-lg);
    animation: pop 0.2s ease;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .toast button {
    color: color-mix(in srgb, var(--accent) 55%, var(--bg));
    font-weight: 700;
  }
  .wide .toast {
    bottom: 32px;
  }
  .update {
    position: fixed;
    left: 16px;
    right: 16px;
    /* Under the window's title bar in the installed app on a computer. */
    top: calc(var(--safe-top) + var(--wco-h) + 8px);
    z-index: 70;
    max-width: 480px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 10px 10px 16px;
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    font-weight: 600;
  }
  .update button {
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 650;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translate(-50%, 8px);
    }
  }
</style>
