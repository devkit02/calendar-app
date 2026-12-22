<script lang="ts">
  // A year of months under the week's title: a click on a month goes to its first week. The arrows page the years,
  // the dot comes back to this year. The shown month is filled, this month is in the accent colour.

  import { onMount } from 'svelte';
  import { app } from '../lib/store.svelte';
  import Icon from './Icon.svelte';

  let { shown, from, onpick, onclose }: { shown: string; from: HTMLElement; onpick: (month: string) => void; onclose: () => void } = $props();

  const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
  // svelte-ignore state_referenced_locally
  let year = $state(Number(shown.slice(0, 4)));
  const thisYear = $derived(Number(app.today.slice(0, 4)));
  const key = (m: number) => `${year}-${String(m + 1).padStart(2, '0')}`;

  let box = $state<HTMLElement>();
  let left = $state(0);
  let top = $state(0);

  onMount(() => {
    const r = from.getBoundingClientRect();
    left = Math.max(8, Math.min(r.left, innerWidth - box!.offsetWidth - 8));
    top = r.bottom + 6;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box?.contains(t) && !from.contains(t)) onclose();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onclose();
      else if (e.key === 'PageUp') year--;
      else if (e.key === 'PageDown') year++;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', keys);
    };
  });
</script>

<div class="picker" bind:this={box} style:left="{left}px" style:top="{top}px" role="dialog" aria-label="Месяц">
  <div class="top">
    <span class="year">{year}</span>
    <div class="arrows">
      <button onclick={() => year--} aria-label="Прошлый год" title="Прошлый год"><Icon name="left" size={18} /></button>
      <button onclick={() => (year = thisYear)} aria-label="Этот год" title="Этот год" class:off={year === thisYear}><span class="ring"></span></button>
      <button onclick={() => year++} aria-label="Следующий год" title="Следующий год"><Icon name="right" size={18} /></button>
    </div>
  </div>
  <div class="months">
    {#each MONTHS as name, m (name)}
      <button class="m" class:sel={key(m) === shown.slice(0, 7)} class:now={key(m) === app.today.slice(0, 7)} onclick={() => onpick(`${key(m)}-01`)}>{name}</button>
    {/each}
  </div>
</div>

<style>
  .picker {
    position: fixed;
    z-index: 45;
    width: 300px;
    padding: 12px 12px 14px;
    border-radius: 16px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lg);
    animation: pop 0.12s ease-out;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 2px 8px 8px;
  }
  .year {
    font-size: 17px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .arrows {
    display: flex;
    gap: 2px;
  }
  .arrows button {
    width: 30px;
    height: 30px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--text-2);
  }
  .arrows button:hover {
    background: var(--surface-2);
  }
  .arrows .off {
    opacity: 0.35;
  }
  .ring {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 2px solid currentColor;
  }
  .months {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .m {
    height: 44px;
    border-radius: 22px;
    font-size: 15px;
    color: var(--text);
  }
  .m:hover {
    background: var(--surface-2);
  }
  .m.now {
    color: var(--accent);
    font-weight: 700;
  }
  .m.sel {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
</style>
