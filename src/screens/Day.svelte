<script lang="ts">
  // The day on the phone: one strip of time. A swipe sideways over the day slides it out and the next or previous
  // one in, following the finger; when that crosses into another week, the week strip slides along. A swipe over
  // the week strip goes to the next or previous week: its Monday, or today in the current week.
  // A dot under a date: that day has blocks that are over and not marked yet.

  import { tick } from 'svelte';
  import AllDay from '../components/AllDay.svelte';
  import Backlog from '../components/Backlog.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import Timeline from '../components/Timeline.svelte';
  import { markPast, unmarkedBlocks } from '../lib/actions';
  import { dayEntries } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { INBOX } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { currentScale } from '../lib/scale';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtRelDay, fmtWeekdayDay, isDate, mondayOf, weekday, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';

  const PPM = 1; // px per minute: an hour is 60px
  const SLIDE_MS = 260;

  const date = $derived(isDate(router.params.d ?? '') ? router.params.d! : app.today);
  const days = $derived([addDays(date, -1), date, addDays(date, 1)]);
  const monday = $derived(mondayOf(date));
  const weeks = $derived([addDays(monday, -7), monday, addDays(monday, 7)]);
  const inboxCount = $derived(app.model.undated.filter((i) => i.category === INBOX && i.status === '').length);

  function weekOf(m: string): string[] {
    return Array.from({ length: 7 }, (_, i) => addDays(m, i));
  }

  function go(d: string) {
    router.replace('/', d === app.today ? {} : { d });
  }

  function asPlanned(d: string) {
    const n = markPast(d);
    if (n) ui.flash(`Отмечено: ${n}`);
  }

  // ——— Swipes ———
  // dayDx and weekDx: how far the day and the week strip are pulled sideways, px. sliding: they animate.
  let width = $state(375);
  let dayDx = $state(0);
  let weekDx = $state(0);
  let sliding = $state(false);
  // The heights of the all-day rows: the row takes the height of the shown day's.
  let allDayH = $state<Record<string, number>>({});

  let target: 'day' | 'week' | null = null;
  let axis: 'x' | 'y' | null = null;
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;

  /** The week strip follows the day when the day's neighbour on that side is in another week. */
  function crossesWeek(dx: number): boolean {
    return (dx < 0 && weekday(date) === 6) || (dx > 0 && weekday(date) === 0);
  }

  function start(e: TouchEvent, what: 'day' | 'week') {
    if (sliding || e.touches.length !== 1) return;
    target = what;
    axis = null;
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
    t0 = performance.now();
  }

  function move(e: TouchEvent) {
    if (!target) return;
    // A block is being dragged: the swipe is off.
    if (drag.active) {
      target = null;
      dayDx = weekDx = 0;
      return;
    }
    const dx = e.touches[0].clientX - x0;
    const dy = e.touches[0].clientY - y0;
    if (!axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
    }
    if (axis !== 'x') return;
    if (e.cancelable) e.preventDefault();
    if (target === 'day') {
      dayDx = dx;
      weekDx = crossesWeek(dx) ? dx : 0;
    } else weekDx = dx;
  }

  function end() {
    if (!target) return;
    const what = target;
    target = null;
    if (axis !== 'x') return;
    const dx = what === 'day' ? dayDx : weekDx;
    const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.45;
    const dir = Math.abs(dx) > width * 0.22 || (fast && Math.abs(dx) > 30) ? (dx < 0 ? 1 : -1) : 0;
    slide(what, dir);
  }

  /** Finish a swipe: slide to the neighbour (dir ±1) or back (0), then show the new day. */
  function slide(what: 'day' | 'week', dir: number) {
    sliding = true;
    if (what === 'day') {
      dayDx = -dir * width;
      weekDx = dir && crossesWeek(-dir) ? -dir * width : 0;
    } else weekDx = -dir * width;
    setTimeout(() => {
      if (dir) {
        if (what === 'day') go(addDays(date, dir));
        else {
          const next = addDays(monday, 7 * dir);
          go(mondayOf(app.today) === next ? app.today : next);
        }
      }
      sliding = false;
      dayDx = weekDx = 0;
    }, SLIDE_MS);
  }

  // touchmove must be able to stop the page from scrolling sideways: a listener that isn't passive.
  function swipeable(node: HTMLElement, what: 'day' | 'week') {
    const s = (e: TouchEvent) => start(e, what);
    node.addEventListener('touchstart', s, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);
    return {
      destroy() {
        node.removeEventListener('touchstart', s);
        node.removeEventListener('touchmove', move);
        node.removeEventListener('touchend', end);
        node.removeEventListener('touchcancel', end);
      },
    };
  }

  // On opening, once the data is there (the header grows with all-day items), the time strip shows
  // the current hour near the top, or the morning.
  let scrolled = false;
  $effect(() => {
    if (scrolled || !app.snapshot) return;
    scrolled = true;
    void tick().then(() => {
      const d = new Date(app.now);
      const min = date === app.today ? d.getHours() * 60 + d.getMinutes() - 90 : 7 * 60;
      window.scrollTo(0, Math.max(0, currentScale(PPM).y(min)));
    });
  });
</script>

<header>
  <div class="row">
    <button class="title" onclick={() => go(app.today)} aria-label="К сегодняшнему дню">
      <h1>{fmtRelDay(date, app.today)}</h1>
      {#if fmtRelDay(date, app.today) !== fmtWeekdayDay(date, app.today)}
        <span class="sub">{fmtWeekdayDay(date, app.today)}</span>
      {/if}
    </button>
    <button class="plan" class:on={ui.planning} onclick={() => ui.setPlanning(!ui.planning)} aria-label="Распланировать">
      <Icon name="inbox" size={20} />
      {#if inboxCount}<span class="badge">{inboxCount}</span>{/if}
    </button>
    <SyncButton />
  </div>
  <div class="viewport week-strip" use:swipeable={'week'}>
    <div class="track" class:sliding style:transform="translateX(calc(-100% + {weekDx}px))">
      {#each weeks as w (w)}
        <div class="week">
          {#each weekOf(w) as d, i (d)}
            <button class="wd" class:sel={d === date} class:today={d === app.today} onclick={() => go(d)}>
              <span class="wn">{WEEKDAYS[i]}</span>
              <span class="num">{Number(d.slice(8))}</span>
              <span class="dot" class:on={unmarkedBlocks(app.model, d).length > 0}></span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
  </div>
  <div class="viewport allday-strip" use:swipeable={'day'} style:height="{allDayH[date] ?? 0}px">
    <div class="track top" class:sliding style:transform="translateX(calc(-100% + {dayDx}px))">
      {#each days as d (d)}
        {@const unmarked = unmarkedBlocks(app.model, d).length}
        {@const hasAllDay = dayEntries(app.model, d).allDay.length > 0}
        <div class="pane" bind:clientHeight={allDayH[d]}>
          {#if hasAllDay || unmarked}
            <div class="allday">
              {#if hasAllDay}<AllDay date={d} />{/if}
              {#if unmarked}
                <button class="rest" onclick={() => asPlanned(d)}><Icon name="checks" size={16} />Отметить прошедшее · {unmarked}</button>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</header>

<div class="viewport day" class:with-tray={ui.planning} bind:clientWidth={width} use:swipeable={'day'}>
  <div class="track top" class:sliding style:transform="translateX(calc(-100% + {dayDx}px))">
    {#each days as d (d)}
      <div class="pane"><Timeline dates={[d]} ppm={PPM} /></div>
    {/each}
  </div>
</div>

{#if ui.planning}
  <section class="tray" aria-label="Распланировать">
    <div class="tray-head">
      <span>Распланировать</span>
      <button onclick={() => ui.setPlanning(false)} aria-label="Закрыть"><Icon name="x" size={18} /></button>
    </div>
    <Backlog />
  </section>
{/if}

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    padding: calc(var(--safe-top) + var(--edge-blur) + 6px) 12px 6px;
    background: var(--bg);
    border-bottom: 1px solid var(--line);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  .title {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 8px;
    text-align: left;
  }
  h1 {
    margin: 0;
    font-size: 26px;
    font-weight: 750;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }
  .sub {
    color: var(--text-2);
    font-size: 15px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .plan {
    position: relative;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
  }
  .plan.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .badge {
    position: absolute;
    top: -4px;
    right: -6px;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 10px;
    background: var(--text-2);
    color: var(--bg);
    font-size: 12px;
    font-weight: 700;
    line-height: 20px;
    border: 2px solid var(--bg);
  }
  /* Three panes side by side, the middle one shown: the previous, the current and the next day or week. */
  .viewport {
    overflow: hidden;
  }
  .track {
    display: flex;
    will-change: transform;
  }
  .track.top {
    align-items: flex-start;
  }
  .track.sliding {
    transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .track > * {
    flex: none;
    width: 100%;
  }
  .week-strip {
    margin: 6px -12px 0;
  }
  .week {
    display: flex;
    justify-content: space-between;
    padding: 0 12px;
  }
  .wd {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 4px 0;
    border-radius: 12px;
  }
  .wn {
    font-size: 11px;
    color: var(--text-2);
    font-weight: 600;
  }
  .num {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 16px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .wd.today .num {
    color: var(--now);
  }
  .dot {
    width: 5px;
    height: 5px;
    margin-top: 1px;
    border-radius: 50%;
  }
  .dot.on {
    background: var(--text-2);
  }
  .wd.sel .num {
    background: var(--text);
    color: var(--bg);
  }
  .wd.sel.today .num {
    background: var(--now);
    color: #fff;
  }
  .allday-strip {
    margin: 0 -12px;
    transition: height 0.2s;
  }
  .allday {
    padding: 6px 12px 0;
    max-height: 30vh;
    overflow-y: auto;
  }
  .rest {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 3px 2px;
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 14px;
    font-weight: 650;
  }
  .day {
    padding: 12px 0 24px;
    touch-action: pan-y;
  }
  .day .pane {
    padding-right: 8px;
  }
  .day.with-tray {
    padding-bottom: 46vh;
  }
  .tray {
    position: fixed;
    left: 0;
    right: 0;
    bottom: var(--tabbar);
    z-index: 25;
    height: 44vh;
    display: flex;
    flex-direction: column;
    padding: 8px 12px 10px;
    background: var(--bg);
    border-top: 1px solid var(--line-strong);
    border-radius: 18px 18px 0 0;
    box-shadow: var(--shadow-lg);
  }
  .tray-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 700;
    padding: 2px 2px 8px;
  }
  .tray-head button {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface-3);
    color: var(--text-2);
  }
</style>
