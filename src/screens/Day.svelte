<script lang="ts">
  // The day on the phone: one strip of time. A swipe sideways goes to the next or previous day,
  // the week strip at the top jumps to a day of the week.

  import { tick } from 'svelte';
  import AllDay from '../components/AllDay.svelte';
  import Backlog from '../components/Backlog.svelte';
  import Icon from '../components/Icon.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import Timeline from '../components/Timeline.svelte';
  import { restAsPlanned, unmarkedBlocks } from '../lib/actions';
  import { dayEntries } from '../lib/day';
  import { INBOX } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { addDays, fmtRelDay, fmtWeekdayDay, isDate, mondayOf, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';

  const PPM = 1; // px per minute: an hour is 60px

  const date = $derived(isDate(router.params.d ?? '') ? router.params.d! : app.today);
  const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i)));
  const unmarked = $derived(unmarkedBlocks(app.model, date).length);
  const hasAllDay = $derived(dayEntries(app.model, date).allDay.length > 0);
  const inboxCount = $derived(app.model.undated.filter((i) => i.category === INBOX && i.status === '').length);

  function go(d: string) {
    router.replace('/', d === app.today ? {} : { d });
  }

  // Sideways swipes over the time strip change the day.
  let x0 = 0;
  let y0 = 0;
  let tracking = false;
  function touchStart(e: TouchEvent) {
    tracking = e.touches.length === 1;
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
  }
  function touchEnd(e: TouchEvent) {
    if (!tracking) return;
    tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0;
    const dy = t.clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) go(addDays(date, dx < 0 ? 1 : -1));
  }

  function asPlanned() {
    const n = restAsPlanned(date);
    if (n) ui.flash(`Отмечено как в плане: ${n}`);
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
      window.scrollTo(0, Math.max(0, min * PPM));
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
  <div class="week">
    {#each week as d, i (d)}
      <button class="wd" class:sel={d === date} class:today={d === app.today} onclick={() => go(d)}>
        <span class="wn">{WEEKDAYS[i]}</span>
        <span class="num">{Number(d.slice(8))}</span>
      </button>
    {/each}
  </div>
  {#if hasAllDay || unmarked}
    <div class="allday">
      {#if hasAllDay}<AllDay {date} />{/if}
      {#if unmarked}
        <button class="rest" onclick={asPlanned}><Icon name="checks" size={16} />Остальное — как в плане · {unmarked}</button>
      {/if}
    </div>
  {/if}
</header>

<div class="day" role="presentation" ontouchstart={touchStart} ontouchend={touchEnd} class:with-tray={ui.planning}>
  <Timeline dates={[date]} ppm={PPM} />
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
  .week {
    display: flex;
    justify-content: space-between;
    margin-top: 6px;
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
  .wd.sel .num {
    background: var(--text);
    color: var(--bg);
  }
  .wd.sel.today .num {
    background: var(--now);
    color: #fff;
  }
  .allday {
    margin-top: 6px;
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
    padding: 12px 8px 24px 0;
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
