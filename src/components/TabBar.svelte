<script lang="ts">
  // The tab bar on the phone: a floating translucent pill with categories, the calendar and settings.
  // The page scrolls under it; tapping the calendar's tab while on it goes to today.

  import { router } from '../lib/router.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  interface Tab {
    path: string;
    icon: IconName;
    label: string;
  }

  const tabs: Tab[] = [
    { path: '/cats', icon: 'checkbox', label: 'Категории' },
    { path: '/', icon: 'calendar', label: 'Календарь' },
    { path: '/settings', icon: 'settings', label: 'Настройки' },
  ];

  const current = $derived(router.path === '/cat' ? '/cats' : router.path);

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
    <a href={'#' + t.path} class:on={current === t.path} aria-label={t.label} aria-current={current === t.path ? 'page' : undefined} onclick={(e) => tap(e, t)}>
      <Icon name={t.icon} size={24} stroke={current === t.path ? 2.3 : 1.9} />
    </a>
  {/each}
</nav>

<style>
  .bar {
    position: fixed;
    left: 50%;
    bottom: calc(var(--safe-bottom) + 10px);
    transform: translateX(-50%);
    z-index: 30;
    display: flex;
    gap: 4px;
    padding: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--surface) 62%, transparent);
    -webkit-backdrop-filter: blur(18px) saturate(1.6);
    backdrop-filter: blur(18px) saturate(1.6);
    border: 1px solid color-mix(in srgb, var(--text) 8%, transparent);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.14);
  }
  a {
    width: 62px;
    height: var(--tabbar-h);
    border-radius: 999px;
    display: grid;
    place-items: center;
    color: var(--text-2);
    -webkit-tap-highlight-color: transparent;
  }
  a.on {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }
</style>
