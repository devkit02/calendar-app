<script lang="ts">
  // The narrow panel on the left of a computer screen, icons only: tasks and the calendar at the top,
  // sync and settings at the bottom.

  import { router } from '../lib/router.svelte';
  import Icon from './Icon.svelte';
  import SyncButton from './SyncButton.svelte';

  const section = $derived(router.path === '/' ? 'cal' : router.path === '/settings' ? 'settings' : 'cats');
</script>

<nav class="rail" aria-label="Разделы">
  <a href="#/cats" class:on={section === 'cats'} title="Задачи" aria-label="Задачи"><Icon name="checkbox" size={22} /></a>
  <a href="#/" class:on={section === 'cal'} title="Календарь" aria-label="Календарь"><Icon name="calendar" size={22} /></a>
  <div class="spacer"></div>
  <div class="sync"><SyncButton /></div>
  <a href="#/settings" class:on={section === 'settings'} title="Настройки" aria-label="Настройки"><Icon name="settings" size={22} /></a>
</nav>

<style>
  .rail {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 20;
    width: var(--rail);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    /* Under the window's buttons when they are on the left (macOS). */
    padding: calc(12px + min(var(--wco-left), var(--wco-h))) 0 12px;
    background: var(--bg);
    border-right: 1px solid var(--line);
  }
  a {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    color: var(--text-2);
  }
  a:hover {
    background: color-mix(in srgb, var(--text) 6%, transparent);
  }
  /* The current screen: a white tile on the page colour. */
  a.on {
    background: var(--surface);
    color: var(--accent);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 0 0 1px var(--line);
  }
  .spacer {
    flex: 1;
  }
  .sync :global(.sync) {
    width: 40px;
    height: 40px;
    box-shadow: none;
    background: none;
  }
</style>
