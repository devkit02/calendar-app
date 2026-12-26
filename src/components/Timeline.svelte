<script lang="ts">
  // The time scale of one or several days side by side: hour lines, blocks, the now line and where a drag
  // would land. A tap on free time adds a block there, or puts the item picked in the planning tray.
  // The current time crosses every day as a thin line, bold on today, with the time on the left: the same hour
  // on other days is easy to compare.
  //
  // The hours outside the visible window shrink into thin bands (scale.ts). A tap on the hours on the left or on
  // a band shows the whole day with two handles that set the window; another tap on the hours or Escape is done.

  import { tick } from 'svelte';
  import { blockMinutes, moveItem } from '../lib/actions';
  import { dayEntries, HEADER_PX, layout, NEW_MIN } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { colorOf } from '../lib/model';
  import { BAND, currentScale, fmtHour } from '../lib/scale';
  import { app } from '../lib/store.svelte';
  import { addDays, fromMin, localDate, toMin } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import BlockView from './BlockView.svelte';

  let { dates, ppm, scroller }: { dates: string[]; ppm: number; scroller?: HTMLElement | null } = $props();

  const scale = $derived(currentScale(ppm));
  const days = $derived(dates.map((date) => ({ date, blocks: layout(dayEntries(app.model, date, ui.preview).blocks, HEADER_PX / ppm) })));
  const nowDate = $derived(localDate(new Date(app.now)));
  const nowMin = $derived.by(() => {
    const d = new Date(app.now);
    return d.getHours() * 60 + d.getMinutes();
  });
  // Hour lines: the hours inside the visible window, its edges included. Labels skip the edges next to a band:
  // the band says them.
  const hours = $derived(
    Array.from({ length: 25 }, (_, h) => h * 60).filter((m) => m >= scale.from && m <= scale.to && m > 0 && m < 1440),
  );
  const labels = $derived(hours.filter((m) => m !== scale.from && m !== scale.to));
  // The current time is shown only when today is on screen.
  const showNow = $derived(dates.includes(nowDate));
  const nowY = $derived(scale.y(nowMin));
  const nowLabel = $derived(`${Math.floor(nowMin / 60)}:${String(nowMin % 60).padStart(2, '0')}`);
  // The new block while its card is open (ItemCard).
  const ghost = $derived.by(() => {
    const g = ui.ghost;
    if (!g || g.allDay || !dates.includes(g.date)) return null;
    const from = toMin(g.start);
    const to = Math.min(from + (blockMinutes(g.start, g.end) || NEW_MIN), 1440);
    return { ...g, top: scale.y(from), height: Math.max(scale.y(to) - scale.y(from), 15), color: colorOf(app.model, g.category) };
  });
  const previewColor = $derived(drag.active?.item ? colorOf(app.model, drag.active.item.category) : 'var(--accent)');

  /** The piece of the drag preview in a day's column: past midnight, its head on its day and its tail on the next. */
  function previewOn(date: string): { start: number; end: number } | null {
    const p = drag.preview;
    if (!p || p.allDay) return null;
    if (p.date === date) return { start: p.start, end: Math.min(p.end, 1440) };
    if (p.end > 1440 && addDays(p.date, 1) === date) return { start: 0, end: p.end - 1440 };
    return null;
  }

  let root = $state<HTMLElement>();

  function inBand(y: number): boolean {
    return (scale.from > 0 && y < BAND) || (scale.to < 1440 && y > scale.height - BAND);
  }

  function down(e: PointerEvent, date: string) {
    if (e.target !== e.currentTarget) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!ui.editingHours && inBand(e.clientY - r.top)) {
      void toggleEditing();
      return;
    }
    const min = Math.floor(scale.min(e.clientY - r.top) / NEW_MIN) * NEW_MIN;
    drag.press(e, {
      mode: 'create',
      date,
      scroller,
      onTap: () => {
        const start = fromMin(min);
        const end = fromMin(Math.min(min + NEW_MIN, 1440));
        if (ui.armed) {
          moveItem(ui.armed, { date, start, end });
          ui.flash(`Поставлено на ${start}`);
          ui.armed = null;
        } else ui.openNew({ date, start, end });
      },
    });
  }

  /** Show or hide the whole day, keeping the start of the visible window where it is on the screen. */
  async function toggleEditing() {
    const keep = ui.hours.from;
    const before = scale.y(keep);
    ui.editingHours = !ui.editingHours;
    if (ui.editingHours) ui.flash('Потяните ручки слева. Касание по часам — готово');
    await tick();
    const shift = scale.y(keep) - before;
    if (scroller) scroller.scrollTop += shift;
    else window.scrollBy(0, shift);
  }

  $effect(() => {
    if (!ui.editingHours) return;
    // Several strips may listen (the day and its neighbours): the first one handles the key.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      void toggleEditing();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // Dragging a handle: the edge of the window follows the pointer by half hours, at least an hour of it stays.
  function handle(e: PointerEvent, edge: 'from' | 'to') {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!root) return;
      const y = ev.clientY - root.getBoundingClientRect().top;
      const m = Math.round(scale.min(y) / 30) * 30;
      const { from, to } = ui.hours;
      if (edge === 'from') ui.setHours(Math.max(0, Math.min(m, to - 60)), to);
      else ui.setHours(from, Math.min(1440, Math.max(m, from + 60)));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  function gutterTap(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('.handle')) return;
    void toggleEditing();
  }
</script>

<div class="timeline" bind:this={root} style:height="{scale.height}px">
  <div class="lines" aria-hidden="true">
    {#each hours as m (m)}<div class="line" style:top="{scale.y(m)}px"></div>{/each}
    {#if !ui.editingHours}
      {#if scale.from > 0}<div class="band" style:top="0" style:height="{BAND}px"></div>{/if}
      {#if scale.to < 1440}<div class="band" style:top="{scale.height - BAND}px" style:height="{BAND}px"></div>{/if}
    {:else}
      {#if ui.hours.from > 0}<div class="shade" style:top="0" style:height="{scale.y(ui.hours.from)}px"></div>{/if}
      {#if ui.hours.to < 1440}<div class="shade" style:top="{scale.y(ui.hours.to)}px" style:bottom="0"></div>{/if}
    {/if}
  </div>
  <div class="gutter" class:editing={ui.editingHours} role="button" tabindex="-1" aria-label="Видимые часы" onclick={gutterTap} onkeydown={(e) => e.key === 'Enter' && toggleEditing()}>
    {#each labels as m (m)}
      <!-- An hour right next to the current time gives way to it. -->
      {#if !showNow || Math.abs(scale.y(m) - nowY) > 14}<span style:top="{scale.y(m)}px">{fmtHour(m)}</span>{/if}
    {/each}
    {#if showNow}<span class="now-label" style:top="{nowY}px">{nowLabel}</span>{/if}
    {#if !ui.editingHours}
      {#if scale.from > 0}<span class="band-label" style:top="{BAND / 2}px">0–{fmtHour(scale.from)}</span>{/if}
      {#if scale.to < 1440}<span class="band-label" style:top="{scale.height - BAND / 2}px">{fmtHour(scale.to)}–24</span>{/if}
    {:else}
      <button class="handle" style:top="{scale.y(ui.hours.from)}px" onpointerdown={(e) => handle(e, 'from')} aria-label="Начало видимых часов">{fmtHour(ui.hours.from)}</button>
      <button class="handle" style:top="{scale.y(ui.hours.to)}px" onpointerdown={(e) => handle(e, 'to')} aria-label="Конец видимых часов">{fmtHour(ui.hours.to)}</button>
    {/if}
  </div>
  {#if showNow}<div class="now-all" style:top="{nowY}px" aria-hidden="true"></div>{/if}
  {#each days as d (d.date)}
    {@const piece = previewOn(d.date)}
    <div class="col" class:today={d.date === nowDate} class:armed={!!ui.armed} data-day={d.date} data-flash={d.date} data-ppm={ppm} role="presentation" onpointerdown={(e) => down(e, d.date)}>
      {#each d.blocks as b (b.item.virtual ? `v${b.item.series}${b.item.occurrence}${b.fromPrev}` : b.item.id + b.fromPrev)}
        <BlockView block={b} {scale} {ppm} {scroller} />
      {/each}
      {#if piece && drag.preview}
        <div
          class="preview"
          class:from-prev={piece.start === 0 && drag.preview.date !== d.date}
          class:to-next={piece.end === 1440 && drag.preview.end > 1440}
          style:--c={previewColor}
          style:top="{scale.y(piece.start)}px"
          style:height="{scale.y(piece.end) - scale.y(piece.start)}px">
          {fromMin(drag.preview.start)}–{fromMin(drag.preview.end)}
        </div>
      {/if}
      {#if ghost && ghost.date === d.date}
        <div class="new-ghost" class:short={ghost.height < 30} style:--c={ghost.color} style:top="{ghost.top}px" style:height="{ghost.height}px">
          {#if ghost.title}<span class="t">{ghost.title}</span>{/if}<span class="tm">{ghost.start}–{ghost.end}</span>
        </div>
      {/if}
      {#if d.date === nowDate}
        <div class="now" style:top="{nowY}px"></div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .timeline {
    position: relative;
    display: flex;
    padding-left: 46px;
  }
  .gutter {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 46px;
    z-index: 3;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .gutter span {
    position: absolute;
    right: 8px;
    transform: translateY(-50%);
    font-size: 11px;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .gutter .now-label {
    right: 4px;
    padding: 0 3px;
    border-radius: 4px;
    background: var(--canvas);
    color: var(--now);
    font-weight: 700;
    font-size: 10.5px;
  }
  /* The thin line across the other days lies over the blocks, fainter than today's. */
  .now-all {
    position: absolute;
    z-index: 2;
    left: 46px;
    right: 0;
    height: 1px;
    background: color-mix(in srgb, var(--now) 28%, transparent);
    pointer-events: none;
  }
  .gutter .band-label {
    font-size: 9.5px;
    font-weight: 650;
  }
  .lines {
    position: absolute;
    left: 46px;
    right: 0;
    top: 0;
    bottom: 0;
    pointer-events: none;
  }
  .line {
    position: absolute;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--line);
  }
  /* A hidden stretch of the day: a thin striped band. */
  .band {
    position: absolute;
    left: 0;
    right: 0;
    background: repeating-linear-gradient(-45deg, var(--line) 0 2px, transparent 2px 7px);
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  /* While choosing the window: what will be hidden is shaded. */
  .shade {
    position: absolute;
    left: 0;
    right: 0;
    background: color-mix(in srgb, var(--text) 7%, transparent);
  }
  .handle {
    position: absolute;
    left: 3px;
    z-index: 6;
    transform: translateY(-50%);
    min-width: 40px;
    padding: 3px 6px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: ns-resize;
    touch-action: none;
    box-shadow: var(--shadow);
  }
  .handle::after {
    content: '';
    position: absolute;
    inset: -10px -4px;
  }
  .col {
    position: relative;
    flex: 1;
    min-width: 0;
    border-left: 1px solid var(--line);
    touch-action: pan-y;
    /* Blocks stack inside the column by depth; the now line and the drag preview stay above them all. */
    isolation: isolate;
  }
  /* Today's column stands out a little from the others, as its heading does. */
  .col.today {
    background: var(--today-tint);
  }
  .col.armed {
    cursor: copy;
    background-color: var(--accent-soft);
  }
  .preview {
    position: absolute;
    z-index: 300;
    left: 1px;
    right: 2px;
    padding: 3px 7px;
    border-radius: 7px;
    border: 2px solid var(--c);
    background: color-mix(in srgb, var(--c) 25%, transparent);
    font-size: 12px;
    font-weight: 650;
    pointer-events: none;
  }
  .preview.from-prev {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }
  .preview.to-next {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .new-ghost {
    position: absolute;
    z-index: 250;
    left: 1px;
    right: 2px;
    display: flex;
    flex-direction: column;
    padding: 2px 7px;
    overflow: hidden;
    border-radius: 6px;
    border-left: 3px solid var(--c);
    background: color-mix(in srgb, var(--c) 55%, var(--surface));
    box-shadow: var(--shadow-lg);
    color: var(--text);
    font-size: 12px;
    line-height: 15px;
    white-space: nowrap;
    pointer-events: none;
  }
  .new-ghost.short {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    padding-top: 0;
    padding-bottom: 0;
  }
  .new-ghost .t {
    font-weight: 650;
    overflow: hidden;
  }
  .new-ghost .tm {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .now {
    position: absolute;
    z-index: 200;
    left: -1px;
    right: 0;
    height: 2px;
    background: var(--now);
    pointer-events: none;
  }
  .now::before {
    content: '';
    position: absolute;
    left: -5px;
    top: -4px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--now);
  }
</style>
