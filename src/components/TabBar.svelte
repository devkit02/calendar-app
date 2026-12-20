<script lang="ts">
  // The tab bar on the phone: the day and the categories. Settings are reached from Категории; its tab stays lit there.
  // Tapping the day's tab while on it goes to today.

  import { router } from '../lib/router.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  interface Tab {
    path: string;
    icon: IconName;
    label: string;
  }

  const tabs: Tab[] = [
    { path: '/', icon: 'calendar', label: 'Календарь' },
    { path: '/cats', icon: 'tags', label: 'Категории' },
  ];

  const current = $derived(router.path === '/' ? '/' : '/cats');

  function tap(e: MouseEvent, t: Tab) {
    if (router.path === t.path && Object.keys(router.params).length) {
      e.preventDefault();
      router.replace(t.path);
    } else if (router.path === t.path) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
</script>

<nav class="bar" aria-label="Разделы">
  {#each tabs as t (t.path)}
    <a href={'#' + t.path} class:on={current === t.path} aria-current={current === t.path ? 'page' : undefined} onclick={(e) => tap(e, t)}>
      <Icon name={t.icon} size={24} stroke={current === t.path ? 2.2 : 1.8} />
      <span>{t.label}</span>
    </a>
  {/each}
</nav>

<style>
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    justify-content: center;
    padding: 6px max(4px, env(safe-area-inset-right, 0px)) calc(var(--safe-bottom) + 4px) max(4px, env(safe-area-inset-left, 0px));
    /* Opaque: no edge blur from iOS over the labels. */
    background: var(--bg);
    border-top: 1px solid var(--line);
  }
  a {
    flex: 1;
    max-width: 140px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: var(--tabbar-h);
    padding-top: 2px;
    color: var(--text-2);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }
  a.on {
    color: var(--accent);
  }
</style>
