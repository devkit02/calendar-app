<script lang="ts">
  // What a tag took, at the top of its list: hours of done blocks, the days with anything done, the dates from
  // the first to the last, and the hours by category as a bar with a legend. The eighth category and smaller
  // ones go together into «Остальное».

  import { tagStats } from '../lib/lists';
  import { categoryName, colorOf } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { fmtHours, fmtShort, plural } from '../lib/time';

  let { tag }: { tag: string } = $props();

  const m = $derived(app.model);
  const st = $derived(tagStats(m, tag));
  const MAX = 7;
  const parts = $derived.by(() => {
    if (!st) return [];
    const top = st.byCat.slice(0, st.byCat.length > MAX + 1 ? MAX : MAX + 1).map((c) => ({
      key: c.id,
      name: categoryName(m, c.id),
      color: colorOf(m, c.id),
      minutes: c.minutes,
    }));
    const rest = st.byCat.slice(top.length).reduce((s, c) => s + c.minutes, 0);
    if (rest) top.push({ key: '', name: 'Остальное', color: 'var(--text-3)', minutes: rest });
    return top;
  });

  /** «2 апр. – 7 дек. 2026», «9 февр. 2025 – 1 нояб. 2026», «16 окт. 2026». */
  const range = $derived.by(() => {
    if (!st) return '';
    const y1 = st.from.slice(0, 4);
    const y2 = st.to.slice(0, 4);
    if (st.from === st.to) return `${fmtShort(st.from)} ${y1}`;
    return y1 === y2 ? `${fmtShort(st.from)} – ${fmtShort(st.to)} ${y2}` : `${fmtShort(st.from)} ${y1} – ${fmtShort(st.to)} ${y2}`;
  });
  const line = $derived(
    st
      ? `${st.days} ${plural(st.days, ['день', 'дня', 'дней'])} · ${range} · ${st.records} ${plural(st.records, ['запись', 'записи', 'записей'])}`
      : '',
  );
  const pct = (min: number) => (st && st.minutes ? Math.round((min / st.minutes) * 100) : 0);
</script>

{#if st}
  <section class="summary" aria-label="Итоги тега">
    <p class="line">{#if st.minutes}<b>{fmtHours(st.minutes)}</b>{' за '}{/if}{line}</p>
    {#if parts.length}
      <div class="bar" role="img" aria-label="Часы по категориям">
        {#each parts as p (p.key)}
          <span class="seg" style:flex-grow={p.minutes} style:background={p.color} title="{p.name}: {fmtHours(p.minutes)}, {pct(p.minutes)} %"></span>
        {/each}
      </div>
      <ul class="legend">
        {#each parts as p (p.key)}
          <li>
            <span class="dot" style:background={p.color}></span>
            <span class="name">{p.name}</span>
            <span class="num">{fmtHours(p.minutes)}</span>
            <span class="num pct">{pct(p.minutes)} %</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .summary {
    margin: 2px 0 10px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--surface-2);
  }
  .line {
    margin: 0 0 10px;
    color: var(--text-2);
    font-size: 14px;
  }
  .line b {
    color: var(--text);
    font-size: 17px;
    font-weight: 700;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 10px;
    margin-bottom: 10px;
  }
  .seg {
    flex-basis: 0;
    min-width: 3px;
    border-radius: 2px;
  }
  .seg:first-child {
    border-radius: 4px 2px 2px 4px;
  }
  .seg:last-child {
    border-radius: 2px 4px 4px 2px;
  }
  .seg:only-child {
    border-radius: 4px;
  }
  .legend {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 2px 18px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
    font-size: 14px;
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .num {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .pct {
    min-width: 40px;
    text-align: right;
    color: var(--text-3);
  }
</style>
