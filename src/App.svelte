<script lang="ts">
  import { onMount } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import CategorySheet from './components/CategorySheet.svelte';
  import Icon from './components/Icon.svelte';
  import ContextMenu from './components/ContextMenu.svelte';
  import Dialog from './components/Dialog.svelte';
  import ItemSheet from './components/ItemSheet.svelte';
  import NewCard from './components/NewCard.svelte';
  import Rail from './components/Rail.svelte';
  import TabBar from './components/TabBar.svelte';
  import WorkSheet from './components/WorkSheet.svelte';
  import { drag } from './lib/drag.svelte';
  import { trackViewport } from './lib/keyboard';
  import { router } from './lib/router.svelte';
  import { app } from './lib/store.svelte';
  import { ui } from './lib/ui.svelte';
  import Categories from './screens/Categories.svelte';
  import Category from './screens/Category.svelte';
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
    return trackViewport();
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
    {#if router.path === '/cats'}
      <Categories />
    {:else if router.path === '/cat'}
      {#key router.params.id}
        <Category id={router.params.id ?? ''} />
      {/key}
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
      <ItemSheet item={sheet.item} />
    {/key}
  {:else if sheet?.kind === 'work'}
    {#key sheet}
      <WorkSheet item={sheet.item} />
    {/key}
  {:else if sheet?.kind === 'new' && !sheet.full && sheet.slot.date && sheet.slot.start}
    {#key sheet}
      <NewCard slot={sheet.slot} category={sheet.category} parent={sheet.parent} />
    {/key}
  {:else if sheet?.kind === 'new'}
    {#key sheet}
      <ItemSheet slot={sheet.slot} category={sheet.category} parent={sheet.parent} title={sheet.title} />
    {/key}
  {:else if sheet?.kind === 'category'}
    {#key sheet}
      <CategorySheet category={sheet.category} />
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
    padding: calc(var(--safe-top) + var(--edge-blur) + 10px) 16px 10px;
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
    top: calc(var(--safe-top) + var(--edge-blur) + 8px);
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
