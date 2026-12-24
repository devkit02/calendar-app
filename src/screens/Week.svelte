<script lang="ts">
  // The week on a computer, Monday to Sunday. Blocks are drawn, moved and stretched with the mouse;
  // the side panel holds the lists to plan from.

  import { onMount, tick } from 'svelte';
  import AllDay from '../components/AllDay.svelte';
  import Backlog from '../components/Backlog.svelte';
  import Icon from '../components/Icon.svelte';
  import MonthPicker from '../components/MonthPicker.svelte';
  import Timeline from '../components/Timeline.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { flashDay, whenShown } from '../lib/flash';
  import { BAND, currentScale } from '../lib/scale';
  import { addDays, fmtMonthYear, isDate, isoWeek, mondayOf, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';

  /** Pixels per minute at least; the visible hours stretch to fill the window when they fit with room to spare. */
  const MIN_PPM = 0.8;
  /** Room under the last hour, px. */
  const FOOT = 8;

  const anchor = $derived(isDate(router.params.d ?? '') ? router.params.d! : app.today);
  const monday = $derived(mondayOf(anchor));
  const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  const title = $derived.by(() => {
    const a = fmtMonthYear(week[0]);
    const b = fmtMonthYear(week[6]);
    return a === b ? a : `${a.split(' ')[0]} – ${b}`;
  });

  let scroller = $state<HTMLElement | null>(null);
  /** The scroller's height without its padding. */
  let room = $state(0);
  let ppm = $state(MIN_PPM);
  // Kept while the whole day is shown to set the visible hours: the grid doesn't change scale under the handles.
  $effect(() => {
    if (ui.editingHours) return;
    const { from, to } = ui.hours;
    const bands = (from > 0 ? BAND : 0) + (to < 1440 ? BAND : 0);
    ppm = Math.max(MIN_PPM, (room - bands - FOOT) / (to - from));
  });

  function go(d: string) {
    router.replace('/', mondayOf(d) === mondayOf(app.today) ? {} : { d: mondayOf(d) });
  }

  let picking = $state(false);
  let titleBtn = $state<HTMLElement>();

  /** A month from the picker: its first week, or this week for this month. */
  function pickMonth(first: string) {
    picking = false;
    go(first.slice(0, 7) === app.today.slice(0, 7) ? app.today : first);
  }

  /** To today: the week, the current hour in sight, and today's column lights up. */
  async function toToday() {
    go(app.today);
    await whenShown(app.today);
    const now = new Date(app.now);
    const y = currentScale(ppm).y(now.getHours() * 60 + now.getMinutes() - 120);
    scroller?.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    flashDay(app.today);
  }

  onMount(() => {
    const el = scroller!;
    const measure = () => (room = el.clientHeight - parseFloat(getComputedStyle(el).paddingTop));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const now = new Date(app.now);
    const min = monday === mondayOf(app.today) ? now.getHours() * 60 + now.getMinutes() - 120 : 7 * 60;
    void tick().then(() => el.scrollTo(0, Math.max(0, currentScale(ppm).y(min))));
    const key = (e: KeyboardEvent) => {
      if (ui.sheet || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') go(addDays(monday, -7));
      else if (e.key === 'ArrowRight') go(addDays(monday, 7));
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      ro.disconnect();
    };
  });
</script>

<div class="screen">
  <div class="toolbar titlebar">
    <button class="title" class:on={picking} bind:this={titleBtn} onclick={() => (picking = !picking)} aria-label="Выбрать месяц" title="Выбрать месяц">
      <h1>{title}</h1>
      <span class="wk" title="Неделя {isoWeek(monday)}">W{isoWeek(monday)}</span>
      <Icon name="down" size={16} />
    </button>
    {#if picking && titleBtn}
      <MonthPicker shown={week[3]} from={titleBtn} onpick={pickMonth} onclose={() => (picking = false)} />
    {/if}
    <div class="spacer"></div>
    <div class="nav">
      <button class="icon-btn" onclick={() => go(addDays(monday, -7))} aria-label="Прошлая неделя" title="Прошлая неделя (←)"><Icon name="left" size={20} /></button>
      <button class="to-today" onclick={toToday}>Сегодня</button>
      <button class="icon-btn" onclick={() => go(addDays(monday, 7))} aria-label="Следующая неделя" title="Следующая неделя (→)"><Icon name="right" size={20} /></button>
    </div>
    <button class="icon-btn plan" class:on={ui.planning} onclick={() => ui.setPlanning(!ui.planning)} aria-label="Распланировать" title="Распланировать"><Icon name="inbox" size={20} /></button>
  </div>

  <div class="body">
    <div class="grid">
      <div class="heads">
        <div class="corner"></div>
        {#each week as d, i (d)}
          <div class="head" class:today={d === app.today} class:past={d < app.today} data-flash={d}>
            <span class="wn">{WEEKDAYS[i]}</span>
            <span class="num" data-day-num={d}>{Number(d.slice(8))}</span>
          </div>
        {/each}
      </div>
      <div class="alldays">
        <div class="corner"></div>
        {#each week as d (d)}
          <div class="ad" data-flash={d}><AllDay date={d} create /></div>
        {/each}
      </div>
      <div class="scroller" bind:this={scroller}>
        <Timeline dates={week} {ppm} {scroller} />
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
    padding: max(12px, var(--wco-drop)) 16px calc(12px - min(4px, var(--wco-drop))) max(16px, calc(var(--wco-left) - var(--rail) + 8px));
    border-bottom: 1px solid var(--line);
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-left: -8px;
    padding: 2px 8px 4px;
    border-radius: 10px;
    color: var(--text);
  }
  .title :global(svg) {
    align-self: center;
    color: var(--text-3);
  }
  .title:hover,
  .title.on {
    background: var(--surface-3);
  }
  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .wk {
    color: var(--text-3);
    font-size: 13px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 2px;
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
  .to-today:hover {
    background: var(--surface-3);
  }
  .plan {
    margin-left: 6px;
  }
  .plan.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .to-today {
    height: 34px;
    padding: 0 12px;
    border-radius: 10px;
    font-weight: 600;
    border: 1px solid var(--line-strong);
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
    position: relative;
    z-index: 31;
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
  .alldays {
    border-bottom: 1px solid var(--line-strong);
    max-height: 22vh;
    overflow-y: auto;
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
