<script lang="ts">
  // The week on a computer, Monday to Sunday. Blocks are drawn, moved and stretched with the mouse;
  // the side panel holds the lists to plan from. The bar in the toolbar shows how the week's 168 hours are planned,
  // by category, and each day's heading how many of its hours are.

  import { onMount, tick } from 'svelte';
  import AllDay from '../components/AllDay.svelte';
  import Backlog from '../components/Backlog.svelte';
  import Icon from '../components/Icon.svelte';
  import MonthPicker from '../components/MonthPicker.svelte';
  import Timeline from '../components/Timeline.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { flashDay, whenShown } from '../lib/flash';
  import { dayMix } from '../lib/day';
  import { categoryName, colorOf } from '../lib/model';
  import { BAND, currentScale } from '../lib/scale';
  import { addDays, fmtHours, fmtMonthYear, isDate, isoWeek, mondayOf, WEEKDAYS } from '../lib/time';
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

  const mixes = $derived(week.map((d) => dayMix(app.model, d)));
  const dayTotals = $derived(mixes.map((mx) => [...mx.values()].reduce((a, b) => a + b, 0)));
  const weekTotal = $derived(dayTotals.reduce((a, b) => a + b, 0));
  /** The week's planned minutes by category, in the order of the list of categories: a category keeps its place in
   *  the bar from week to week. */
  const weekMix = $derived.by(() => {
    const m = app.model;
    const sum = new Map<string, number>();
    for (const mx of mixes) for (const [c, v] of mx) sum.set(c, (sum.get(c) ?? 0) + v);
    const order = new Map(m.categories.map((c, i) => [c.id, i]));
    const rank = (id: string) => order.get(id) ?? order.size;
    return [...sum]
      .sort((a, b) => rank(a[0]) - rank(b[0]))
      .map(([id, min]) => ({ id, min, name: categoryName(m, id), color: colorOf(m, id) }));
  });
  const WEEK_MIN = 7 * 1440;
  /** The segment under the pointer, with its middle, px from the bar's left edge. */
  let hover = $state<{ name: string; min: number; x: number } | null>(null);

  function overSeg(e: PointerEvent, s: { name: string; min: number }) {
    const el = e.currentTarget as HTMLElement;
    hover = { ...s, x: el.offsetLeft + el.offsetWidth / 2 };
  }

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
    <div class="mix">
      {#if weekTotal}
        <span class="mix-label">Запланировано <b>{fmtHours(weekTotal)}</b> из 168</span>
        <div class="bar" role="img" aria-label={weekMix.map((s) => `${s.name}: ${fmtHours(s.min)}`).join(', ')} onpointerleave={() => (hover = null)}>
          {#each weekMix as s (s.id)}
            <span class="seg" style:flex-grow={s.min} style:--c={s.color} onpointerenter={(e) => overSeg(e, s)}></span>
          {/each}
          <span class="seg free" style:flex-grow={Math.max(0, WEEK_MIN - weekTotal)} onpointerenter={(e) => overSeg(e, { name: 'Свободно', min: WEEK_MIN - weekTotal })}></span>
          {#if hover}
            <span class="tip" style:left="{hover.x}px"><b>{hover.name}</b> {fmtHours(hover.min)} · {Math.round((hover.min / WEEK_MIN) * 100)}%</span>
          {/if}
        </div>
      {/if}
    </div>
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
            {#if dayTotals[i]}<span class="hrs" title="Запланировано">{fmtHours(dayTotals[i])}</span>{/if}
          </div>
        {/each}
      </div>
      <div class="alldays">
        <div class="corner"></div>
        {#each week as d (d)}
          <div class="ad" class:today={d === app.today} data-flash={d}><AllDay date={d} create /></div>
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
    --canvas: var(--surface);
    --today-tint: color-mix(in srgb, var(--text) 2.5%, transparent);
    height: 100dvh;
    display: flex;
    flex-direction: column;
    background: var(--surface);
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
  .mix {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin: 0 20px;
  }
  .mix-label {
    flex: none;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 550;
  }
  .mix-label b {
    color: var(--text);
    font-weight: 650;
  }
  .bar {
    position: relative;
    flex: 1;
    max-width: 620px;
    height: 8px;
    display: flex;
    gap: 2px;
  }
  .seg {
    position: relative;
    flex-basis: 0;
    min-width: 2px;
    border-radius: 3px;
    background: var(--c);
  }
  /* The pointer finds a segment above and below its thin line too. */
  .seg::before {
    content: '';
    position: absolute;
    inset: -9px -1px;
  }
  .seg.free {
    min-width: 0;
    background: var(--surface-3);
  }
  .tip {
    position: absolute;
    z-index: 40;
    top: 16px;
    transform: translateX(-50%);
    padding: 5px 9px;
    border-radius: 8px;
    background: var(--text);
    color: var(--surface);
    font-size: 12.5px;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: var(--shadow-lg);
  }
  .tip b {
    font-weight: 650;
  }
  @media (max-width: 1100px) {
    .mix-label {
      display: none;
    }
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
  .head .hrs {
    margin-left: auto;
    color: var(--text-3);
    font-size: 11.5px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .head.today,
  .ad.today {
    background: var(--today-tint);
  }
  .head.today .wn {
    color: var(--now);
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
    background: var(--bg);
    min-height: 0;
  }
</style>
