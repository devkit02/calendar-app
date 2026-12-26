<script lang="ts">
  // The round «+» of a list: opens the card of a new item in that list. On the phone it stands at the right of the
  // tab bar and the card opens at the bottom, over the keyboard; on a computer the card opens beside it.

  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { category, label = 'Новая задача' }: { category: string; label?: string } = $props();
</script>

<button class="fab" class:wide={ui.wide} aria-label={label} title={label} onclick={(e) => ui.compose(category, e.currentTarget)}>
  <Icon name="plus" size={26} stroke={2.4} />
</button>

<style>
  .fab {
    position: fixed;
    right: 16px;
    bottom: calc(var(--safe-bottom) + 10px);
    z-index: 30;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--accent);
    color: var(--on-accent);
    box-shadow: 0 6px 20px color-mix(in srgb, var(--accent) 40%, transparent), 0 2px 6px rgba(0, 0, 0, 0.12);
    -webkit-tap-highlight-color: transparent;
  }
  .fab:active {
    transform: scale(0.94);
  }
  .fab.wide {
    right: calc(28px + var(--wco-right, 0px));
    bottom: 28px;
  }
  .fab.wide:hover {
    filter: brightness(1.08);
  }
</style>
