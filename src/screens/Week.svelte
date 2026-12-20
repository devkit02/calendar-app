<script lang="ts">
  // The week on a computer, Monday to Sunday. Blocks are drawn, moved and stretched with the mouse;
  // the side panel holds the lists to plan from.

  import { onMount } from 'svelte';
  import AllDay from '../components/AllDay.svelte';
  import Backlog from '../components/Backlog.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import Timeline from '../components/Timeline.svelte';
  import { restAsPlanned, unmarkedBlocks } from '../lib/actions';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtMonthYear, isDate, isoWeek, mondayOf, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';

  const PPM = 0.8;

  const anchor = $derived(isDate(router.params.d ?? '') ? router.params.d! : app.today);
  const monday = $derived(mondayOf(anchor));
  const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  const title = $derived.by(() => {
    const a = fmtMonthYear(week[0]);
    const b = fmtMonthYear(week[6]);
    return a === b ? a : `${a.split(' ')[0]} – ${b}`;
  });
  const unmarked = $derived(week.map((d) => unmarkedBlocks(app.model, d).length));

  let scroller = $state<HTMLElement | null>(null);

  function go(d: string) {
    router.replace('/', mondayOf(d) === mondayOf(app.today) ? {} : { d: mondayOf(d) });
  }

  function asPlanned(d: string) {
    const n = restAsPlanned(d);
    if (n) ui.flash(`Отмечено как в плане: ${n}`);
  }

  onMount(() => {
    const now = new Date(app.now);
    const min = monday === mondayOf(app.today) ? now.getHours() * 60 + now.getMinutes() - 120 : 7 * 60;
    scroller?.scrollTo(0, Math.max(0, min * PPM));
    const key = (e: KeyboardEvent) => {
      if (ui.sheet || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') go(addDays(monday, -7));
      else if (e.key === 'ArrowRight') go(addDays(monday, 7));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
</script>

<div class="screen">
  <div class="toolbar">
    <h1>{title}</h1>
    <span class="wk">неделя {isoWeek(monday)}</span>
    <div class="nav">
      <button class="icon-btn" onclick={() => go(addDays(monday, -7))} aria-label="Прошлая неделя"><Icon name="left" size={20} /></button>
      <button class="to-today" onclick={() => go(app.today)}>Сегодня</button>
      <button class="icon-btn" onclick={() => go(addDays(monday, 7))} aria-label="Следующая неделя"><Icon name="right" size={20} /></button>
    </div>
    <div class="spacer"></div>
    <button class="tool" class:on={ui.planning} onclick={() => ui.setPlanning(!ui.planning)}><Icon name="inbox" size={18} />Распланировать</button>
    <a class="tool" href="#/cats"><Icon name="tags" size={18} />Категории</a>
    <a class="icon-btn" href="#/settings" aria-label="Настройки"><Icon name="settings" size={20} /></a>
    <SyncButton />
  </div>

  <div class="body">
    <div class="grid">
      <div class="heads">
        <div class="corner"></div>
        {#each week as d, i (d)}
          <div class="head" class:today={d === app.today} class:past={d < app.today}>
            <span class="wn">{WEEKDAYS[i]}</span>
            <span class="num">{Number(d.slice(8))}</span>
            {#if unmarked[i]}
              <button class="rest" title="Остальное — как в плане" onclick={() => asPlanned(d)}><Icon name="checks" size={14} />{unmarked[i]}</button>
            {/if}
          </div>
        {/each}
      </div>
      <div class="alldays">
        <div class="corner label">весь день</div>
        {#each week as d (d)}
          <div class="ad"><AllDay date={d} /></div>
        {/each}
      </div>
      <div class="scroller" bind:this={scroller}>
        <Timeline dates={week} ppm={PPM} {scroller} />
      </div>
    </div>
    {#if ui.planning}
      <aside class="panel">
        <Backlog />
      </aside>
    {/if}
  </div>
</div>

<style>
  .screen {
    height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .toolbar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
  }
  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .wk {
    color: var(--text-2);
    font-size: 14px;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 8px;
  }
  .spacer {
    flex: 1;
  }
  .icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--text-2);
  }
  .icon-btn:hover,
  .tool:hover,
  .to-today:hover {
    background: var(--surface-3);
  }
  .to-today {
    height: 34px;
    padding: 0 12px;
    border-radius: 10px;
    font-weight: 600;
    border: 1px solid var(--line-strong);
  }
  .tool {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 12px;
    border-radius: 10px;
    font-weight: 600;
    font-size: 14.5px;
    color: var(--text);
    text-decoration: none;
  }
  .tool.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .grid {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .heads,
  .alldays {
    flex: none;
    display: grid;
    grid-template-columns: 46px repeat(7, 1fr);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 8px 6px;
    border-left: 1px solid var(--line);
  }
  .head .wn {
    font-size: 13px;
    color: var(--text-2);
    font-weight: 600;
  }
  .head .num {
    font-size: 20px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .head.today .num {
    background: var(--now);
    color: #fff;
    border-radius: 8px;
    padding: 0 7px;
  }
  .head.past .num,
  .head.past .wn {
    color: var(--text-3);
  }
  .rest {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px 7px;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 12px;
    font-weight: 700;
  }
  .alldays {
    border-bottom: 1px solid var(--line-strong);
    max-height: 22vh;
    overflow-y: auto;
  }
  .label {
    font-size: 10.5px;
    color: var(--text-3);
    text-align: right;
    padding: 9px 6px 0 0;
  }
  .ad {
    border-left: 1px solid var(--line);
    min-width: 0;
  }
  .scroller {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-top: 8px;
    scrollbar-gutter: stable;
  }
  .heads,
  .alldays {
    scrollbar-gutter: stable;
    overflow-y: hidden;
  }
  .alldays {
    overflow-y: auto;
  }
  .panel {
    flex: none;
    width: 320px;
    padding: 12px;
    border-left: 1px solid var(--line);
    background: var(--surface-2);
    min-height: 0;
  }
</style>
