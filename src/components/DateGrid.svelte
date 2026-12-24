<script lang="ts">
  // A month of days to pick a date from: the picked day is filled, today is in the accent colour, days of the next and
  // the last month are pale. The arrows page the months, the dot comes back to this month.

  import { app } from '../lib/store.svelte';
  import { addDays, addMonths, fmtMonthYear, mondayOf, WEEKDAYS } from '../lib/time';
  import Icon from './Icon.svelte';

  let { value, onpick }: { value: string; onpick: (date: string) => void } = $props();

  // svelte-ignore state_referenced_locally
  let month = $state((value || app.today).slice(0, 7) + '-01');
  // A date changed from outside brings its month; paging the months by hand stays where it is.
  // svelte-ignore state_referenced_locally
  let last = value;
  $effect(() => {
    if (value === last) return;
    last = value;
    if (value) month = value.slice(0, 7) + '-01';
  });
  const thisMonth = $derived(app.today.slice(0, 7) + '-01');
  const days = $derived.by(() => {
    const from = mondayOf(month);
    return Array.from({ length: 42 }, (_, k) => addDays(from, k));
  });
</script>

<div class="grid-box">
  <div class="top">
    <span class="month">{fmtMonthYear(month)}</span>
    <div class="arrows">
      <button onclick={() => (month = addMonths(month, -1))} aria-label="Прошлый месяц" title="Прошлый месяц"><Icon name="left" size={17} /></button>
      <button onclick={() => (month = thisMonth)} aria-label="Этот месяц" title="Этот месяц" class:off={month === thisMonth}><span class="ring"></span></button>
      <button onclick={() => (month = addMonths(month, 1))} aria-label="Следующий месяц" title="Следующий месяц"><Icon name="right" size={17} /></button>
    </div>
  </div>
  <div class="days">
    {#each WEEKDAYS as w (w)}<span class="wd">{w}</span>{/each}
    {#each days as day (day)}
      <button
        class="d"
        class:other={day.slice(0, 7) !== month.slice(0, 7)}
        class:today={day === app.today}
        class:sel={day === value}
        onclick={() => onpick(day)}>{Number(day.slice(8))}</button>
    {/each}
  </div>
</div>

<style>
  .grid-box {
    padding: 2px 2px 4px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 0 4px 6px;
  }
  .month {
    font-size: 15px;
    font-weight: 700;
  }
  .arrows {
    display: flex;
    align-items: center;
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
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 2px solid currentColor;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px 0;
  }
  .wd {
    padding: 2px 0 4px;
    text-align: center;
    color: var(--text-3);
    font-size: 11.5px;
    font-weight: 600;
  }
  .d {
    justify-self: center;
    width: 32px;
    height: 30px;
    border-radius: 8px;
    font-size: 13.5px;
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .d:hover {
    background: var(--surface-2);
  }
  .d.other {
    color: var(--text-3);
  }
  .d.today {
    color: var(--accent);
    font-weight: 700;
  }
  .d.sel {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 700;
  }
</style>
