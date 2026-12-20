<script lang="ts">
  // The time scale of one or several days side by side: hour lines, blocks, the now line and where a drag
  // would land. A tap on free time adds a block there, or puts the item picked in the planning tray.

  import { moveItem } from '../lib/actions';
  import { dayEntries } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { colorOf } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { fromMin, localDate } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import BlockView from './BlockView.svelte';

  let { dates, ppm, scroller }: { dates: string[]; ppm: number; scroller?: HTMLElement | null } = $props();

  const days = $derived(dates.map((date) => ({ date, blocks: dayEntries(app.model, date).blocks })));
  const nowDate = $derived(localDate(new Date(app.now)));
  const nowMin = $derived.by(() => {
    const d = new Date(app.now);
    return d.getHours() * 60 + d.getMinutes();
  });
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const previewColor = $derived(drag.active?.item ? colorOf(app.model, drag.active.item.category) : 'var(--accent)');

  function down(e: PointerEvent, date: string) {
    if (e.target !== e.currentTarget) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const min = Math.floor(((e.clientY - r.top) / r.height) * 1440 / 30) * 30;
    drag.press(e, {
      mode: 'create',
      date,
      scroller,
      onTap: () => {
        const start = fromMin(min);
        const end = fromMin(Math.min(min + 60, 1440));
        if (ui.armed) {
          moveItem(ui.armed, { date, start, end });
          ui.flash(`Поставлено на ${start}`);
          ui.armed = null;
        } else ui.openNew({ date, start, end });
      },
    });
  }
</script>

<div class="timeline" style:--ppm={ppm} style:height="{1440 * ppm}px">
  <div class="gutter" aria-hidden="true">
    {#each hours as h (h)}
      {#if h}<span style:top="{h * 60 * ppm}px">{String(h).padStart(2, '0')}:00</span>{/if}
    {/each}
  </div>
  {#each days as d (d.date)}
    <div class="col" class:today={d.date === nowDate} class:armed={!!ui.armed} data-day={d.date} role="presentation" onpointerdown={(e) => down(e, d.date)}>
      {#each d.blocks as b (b.item.virtual ? `v${b.item.series}${b.item.occurrence}${b.fromPrev}` : b.item.id + b.fromPrev)}
        <BlockView block={b} {ppm} {scroller} />
      {/each}
      {#if drag.preview && !drag.preview.allDay && drag.preview.date === d.date}
        <div
          class="preview"
          style:--c={previewColor}
          style:top="{drag.preview.start * ppm}px"
          style:height="{(Math.min(drag.preview.end, 1440) - drag.preview.start) * ppm}px">
          {fromMin(drag.preview.start)}–{fromMin(drag.preview.end)}
        </div>
      {/if}
      {#if d.date === nowDate}
        <div class="now" style:top="{nowMin * ppm}px"></div>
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
  }
  .gutter span {
    position: absolute;
    right: 8px;
    transform: translateY(-50%);
    font-size: 11px;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
  }
  .col {
    position: relative;
    flex: 1;
    min-width: 0;
    border-left: 1px solid var(--line);
    background-image: repeating-linear-gradient(
      to bottom,
      var(--line) 0,
      var(--line) 1px,
      transparent 1px,
      transparent calc(var(--ppm) * 60px)
    );
    touch-action: pan-y;
  }
  .col.armed {
    cursor: copy;
    background-color: var(--accent-soft);
  }
  .preview {
    position: absolute;
    z-index: 5;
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
  .now {
    position: absolute;
    z-index: 4;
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
