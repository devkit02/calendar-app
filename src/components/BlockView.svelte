<script lang="ts">
  // One block on the time scale. The circle before the title marks it done, and a done block fades; an occurrence of a
  // repeat that hasn't begun shows the repeat sign instead. A tap opens the block; dragging moves it, with a mouse
  // dragging its top or bottom edge stretches it; a right click opens its menu. A finger holds the block to select it
  // and stretches it by the two knobs of the selected block (see drag.svelte.ts). A meeting of the work calendar has no circle and fades by
  // itself once it is over. Where blocks overlap, the place comes from layout in day.ts. Text that doesn't fit is cut
  // off without an ellipsis: the dots would take the room of letters. The exact moment inside the block (at: the
  // doctor at 10:00 in a block with the road there) is a line across it at that time, with the time at its right end.

  import { blockMinutes, hasEnded, isDetached, setStatus, upcomingRepeat } from '../lib/actions';
  import type { DragMode } from '../lib/drag.svelte';
  import { HEADER_PX, MIN_SPAN, type Block } from '../lib/day';
  import type { Scale } from '../lib/scale';
  import { drag } from '../lib/drag.svelte';
  import { colorOf, itemKey } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays, toMin } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  const INDENT = 12;
  /** How far past the block its edges stretch it on a computer, px: over the empty column only. */
  const GRIP_OUT = 4;

  /** Heights of a title line and of the time line, px: 13 and 11.5 px type at line-height 1.2. */
  const TITLE_LINE = 15.6;
  const TIME_LINE = 13.8;

  let { block, scale, ppm, scroller }: { block: Block; scale: Scale; ppm: number; scroller?: HTMLElement | null } = $props();

  const item = $derived(block.item);
  const color = $derived(colorOf(app.model, item.category));
  const top = $derived(scale.y(block.start));
  // At least MIN_SPAN minutes tall, so the title fits; a block wholly in a hidden band stays a thin line in it.
  const hidden = $derived(block.end <= scale.from || block.start >= scale.to);
  const height = $derived(Math.max(scale.y(block.end) - top, hidden ? 4 : MIN_SPAN * ppm));
  const tiny = $derived(height < 9);
  const ended = $derived(hasEnded(item, app.now));
  // A moved occurrence is on its own: it gets the circle at once.
  const repeat = $derived(upcomingRepeat(item, app.now) && !isDetached(app.model, item));
  const faded = $derived(item.status === 'done' || (!!item.work && ended));
  // A faded block stays opaque: blocks lie on top of each other.
  const tint = $derived(faded ? `color-mix(in srgb, ${color} 45%, var(--surface))` : color);
  const compact = $derived(height < HEADER_PX);
  // A long title wraps onto as many lines as the block has room for, cut at a whole line. With the time line under
  // it when both fit; otherwise the title takes the time line's place too: the time is where the block stands.
  let titleEl = $state<HTMLElement>();
  /** How many lines the whole title takes at the block's width. */
  let needed = $state(1);
  $effect(() => {
    const el = titleEl;
    void item.title;
    if (!el || compact) return;
    const measure = () => (needed = Math.max(1, Math.round(el.scrollHeight / TITLE_LINE)));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  });
  const room = $derived(height - 2 - 6);
  const lines = $derived.by(() => {
    if (compact || needed === 1) return 1;
    if (needed * TITLE_LINE + TIME_LINE <= room) return needed;
    return Math.max(1, Math.floor(room / TITLE_LINE));
  });
  const showTime = $derived(compact || lines === 1 || lines * TITLE_LINE + TIME_LINE <= room);
  // Nesting indents the block from the left; a step covers the column from its share to the right edge.
  const base = $derived(block.depth * INDENT);
  const left = $derived(`calc(${base}px + (100% - ${base}px) * ${block.slot / block.slots} + 1px)`);
  const width = $derived(`calc((100% - ${base}px) * ${(block.slots - block.slot) / block.slots} - 3px)`);
  // The text keeps clear of a later step that covers it. Padding in % counts from the column's width.
  const clear = $derived(
    block.cover < block.slots ? `calc((100% - ${base}px) * ${(block.slots - block.cover) / block.slots} + 4px)` : undefined,
  );
  const onTop = $derived(block.depth > 0 || block.slot > 0);
  const time = $derived(item.start === item.end ? item.start : `${item.start}–${item.end}`);
  /** Where the line of the exact moment crosses this piece of the block, px from its top; null when it isn't in it. */
  const atY = $derived.by(() => {
    if (!item.at || tiny) return null;
    const a = toMin(item.at);
    const at = [a, a + 1440, a - 1440].find((c) => c > block.start && c < block.end);
    return at === undefined ? null : scale.y(at) - top;
  });
  const dragged = $derived(!!drag.active?.item && itemKey(drag.active.item) === itemKey(item));
  const selected = $derived(drag.selected === itemKey(item) && !item.work && !tiny);
  // The selected block lies over the others, its knobs over it.
  const z = $derived(selected ? 250 : 2 + block.depth * 10 + block.slot);
  /** The height drawn: a gap of 2 px to the next block, of 1 px under a short one. */
  const drawn = $derived(height - (compact ? 1 : 2));
  // On a computer the edges also reach a few px past the block, where the column is empty: a block of a quarter of an
  // hour is 12 px tall, too little to share between moving and stretching.
  const grips = $derived(ui.wide && !item.work && !tiny);
  let el = $state<HTMLElement>();

  function down(e: PointerEvent, force?: DragMode) {
    if (!el || (e.target as HTMLElement).closest('.mark')) return;
    // A meeting of the work calendar is only opened.
    if (item.work) {
      drag.press(e, { mode: 'move', onTap: () => el && ui.openItem(item, el) });
      return;
    }
    const r = el.getBoundingClientRect();
    // A finger moves the block from anywhere on it: it stretches by the knobs.
    const zone = e.pointerType === 'mouse' ? edgeOf(7, 6) : 0;
    const bottom = force ? force === 'resize' : zone > 0 && e.clientY > r.bottom - zone;
    // Not the top of the tail of yesterday's block: its start is yesterday.
    const top = force ? force === 'resize-start' : zone > 0 && !bottom && !block.fromPrev && e.clientY < r.top + zone;
    // The whole block in the minutes of this column: a block past midnight ends after 1440 here, and its tail on
    // the next day begins before 0. So stretching one piece keeps the other.
    const len = item.end ? blockMinutes(item.start, item.end) : 0;
    const start = block.fromPrev ? toMin(item.start) - 1440 : block.start;
    drag.press(e, {
      mode: bottom ? 'resize' : top ? 'resize-start' : 'move',
      item,
      date: block.fromPrev ? addDays(item.date, 1) : item.date,
      start,
      end: start + len,
      scroller,
      immediate: selected,
      onTap: () => {
        drag.selected = null;
        if (el) ui.openItem(item, el);
      },
    });
  }

  /** The strip at the top and at the bottom that stretches the block with a mouse, px. A short block keeps a middle
   *  to move it by. */
  function edgeOf(px: number, middle: number): number {
    return Math.max(2, Math.min(px, (height - middle) / 2));
  }

  function menu(e: MouseEvent) {
    e.preventDefault();
    if (item.work) return;
    ui.menu = { item, x: e.clientX, y: e.clientY };
  }

  function mark(e: MouseEvent) {
    e.stopPropagation();
    setStatus(item, item.status === 'done' ? '' : 'done');
  }
</script>

<div
  class="block"
  bind:this={el}
  data-key={itemKey(item)}
  class:done={item.status === 'done'}
  class:faded
  class:work={!!item.work}
  class:tentative={item.work === 'maybe' || item.work === 'invited'}
  class:compact
  class:tiny
  class:dragged
  class:selected
  data-sel={selected || undefined}
  class:lead={repeat || !item.work}
  class:on-top={onTop}
  class:from-prev={block.fromPrev}
  class:to-next={block.toNext}
  style:--c={tint}
  style:top="{top}px"
  style:height="{drawn}px"
  style:left
  style:width
  style:padding-right={clear}
  style:z-index={z}
  style:--edge="{edgeOf(7, 6)}px"
  style:--lines={lines}
  role="button"
  tabindex="0"
  onpointerdown={down}
  oncontextmenu={menu}
  onkeydown={(e) => e.key === 'Enter' && ui.openItem(item, e.currentTarget)}>
  <!-- The circle sits in the title's line; the time below starts under the title, as its wrapped lines do. -->
  <div class="head">
    {#if repeat}
      <span class="loop" role="img" aria-label="Повтор"><Icon name="loop" size={compact ? 10 : 11} stroke={2.6} /></span>
    {:else if !item.work}
      <!-- On both pieces of a block past midnight: the night one is marked without looking for the evening one. -->
      <button class="mark" aria-label={item.status === 'done' ? 'Снять отметку' : 'Отметить сделанным'} onclick={mark}>
        {#if item.status === 'done'}<Icon name="check" size={compact ? 8 : 9} stroke={3.4} />{/if}
      </button>
    {/if}
    <div class="line">
      <span class="title" bind:this={titleEl}>{item.title}</span>
      {#if compact}<span class="time">{time}</span>{/if}
    </div>
  </div>
  {#if !compact && showTime}<span class="time">{time}</span>{/if}
  {#if atY !== null}
    <span class="at" style:top="{atY}px" title="Точно в {item.at}">{#if !compact}<span class="at-time">{item.at}</span>{/if}</span>
  {/if}
</div>
{#if selected}
  <!-- The knobs of the selected block: on the top edge at the left, on the bottom edge at the right. The top of the
       tail of yesterday's block and the bottom of a block going on past midnight are not its start and end. While it
       is dragged they are hidden, not taken out: touch events keep going to the element the finger went down on, and
       from one out of the page they would no longer reach the listener that stops the page scrolling. -->
  <div class="knobs" class:hide={dragged} data-sel style:--c={tint} style:top="{top}px" style:height="{drawn}px" style:left style:width>
    {#if !block.fromPrev}
      <div class="knob start" role="presentation" aria-label="Растянуть вверх" onpointerdown={(e) => down(e, 'resize-start')}></div>
    {/if}
    {#if !block.toNext}
      <div class="knob end" role="presentation" aria-label="Растянуть вниз" onpointerdown={(e) => down(e, 'resize')}></div>
    {/if}
  </div>
{/if}
{#if grips}
  {#if !block.fromPrev}
    <div class="grip" role="presentation" style:top="{top - GRIP_OUT}px" style:height="{GRIP_OUT}px" style:left style:width
      onpointerdown={(e) => down(e, 'resize-start')}></div>
  {/if}
  <div class="grip" role="presentation" style:top="{top + drawn}px" style:height="{GRIP_OUT}px" style:left style:width
    onpointerdown={(e) => down(e, 'resize')}></div>
{/if}

<style>
  .block {
    position: absolute;
    z-index: 2;
    padding: 3px 4px 3px 7px;
    border-radius: 7px;
    overflow: hidden;
    background: color-mix(in srgb, var(--c) 30%, var(--surface));
    border-left: 3px solid var(--c);
    /* A thin rim in the block's colour keeps pale blocks apart from the white grid and from each other. */
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 40%, transparent), var(--cut, 0 0 #0000);
    color: var(--text);
    cursor: pointer;
    touch-action: pan-y;
    -webkit-touch-callout: none;
  }
  /* The top and bottom edges stretch the block: the cursor shows where (--edge, a quarter of a short block). The text
     over them lets the pointer through (only the circle takes it), so the cursor shows on the text too. */
  .block::before,
  .block::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: var(--edge, 6px);
    cursor: ns-resize;
  }
  .block::before {
    top: 0;
  }
  .block::after {
    bottom: 0;
  }
  .block.work::before,
  .block.work::after,
  .block.from-prev::before {
    display: none;
  }
  /* The edges past the block: under every block, so only over the empty column. */
  .grip {
    position: absolute;
    z-index: 1;
    cursor: ns-resize;
  }
  .block.tiny > * {
    display: none;
  }
  .block.tiny {
    padding: 0;
  }
  .block.compact {
    display: flex;
    align-items: center;
    padding-top: 0;
    padding-bottom: 0;
  }
  .block.faded {
    color: var(--text-2);
  }
  .block.faded .time {
    color: var(--text-3);
  }
  /* A block lying on another is cut out of it by a thin line of the background. */
  .block.on-top {
    --cut: 0 0 0 1.5px var(--canvas);
  }
  /* Meetings of the work calendar can't be stretched; those I haven't accepted are hatched. */
  .block.work::after {
    display: none;
  }
  .block.tentative {
    background: repeating-linear-gradient(
      -45deg,
      color-mix(in srgb, var(--c) 26%, var(--surface)) 0 5px,
      color-mix(in srgb, var(--c) 9%, var(--surface)) 5px 10px
    );
  }
  .block.from-prev {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }
  .block.to-next {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }
  .block.dragged {
    opacity: 0.35;
  }
  /* Selected by a finger: lifted, and the finger moves it at once instead of scrolling. */
  .block.selected {
    touch-action: none;
    box-shadow:
      inset 0 0 0 1.5px var(--c),
      0 6px 18px rgba(0, 0, 0, 0.18);
  }
  .knobs {
    position: absolute;
    z-index: 260;
    pointer-events: none;
  }
  .knobs.hide {
    visibility: hidden;
  }
  .knob {
    position: absolute;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--surface);
    border: 2.5px solid var(--c);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
    pointer-events: auto;
    touch-action: none;
  }
  /* The finger's target is much larger than the knob. */
  .knob::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 44px;
    height: 44px;
    margin: -22px 0 0 -22px;
    border-radius: 50%;
  }
  /* As far in from the left as the bottom knob from the right. The circle before the title is just under it: this
     knob's target reaches up over the edge, not down over the circle. */
  .knob.start {
    left: 14px;
    top: 0;
    transform: translate(-50%, -50%);
  }
  .knob.start::before {
    margin-top: -41px;
  }
  .knob.end {
    right: 14px;
    bottom: 0;
    transform: translate(50%, 50%);
  }
  :global(html.dragging) .block {
    pointer-events: none;
  }
  /* The line of the exact moment: under the text, in the block's colour, from the coloured edge across. */
  .at {
    position: absolute;
    left: -3px;
    right: 0;
    height: 0;
    border-top: 2px solid var(--c);
    pointer-events: none;
  }
  .at::before {
    content: '';
    position: absolute;
    left: 0;
    top: -4.5px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c);
  }
  .at-time {
    position: absolute;
    z-index: 2;
    right: 3px;
    bottom: 2px;
    padding: 0 3px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--c) 32%, var(--surface));
    color: color-mix(in srgb, var(--c) 55%, var(--text));
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
  .head,
  .block > .time {
    position: relative;
    z-index: 1;
    pointer-events: none;
  }
  .head {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-start;
    gap: 5px;
    line-height: 1.2;
  }
  .compact .head {
    align-items: center;
  }
  /* Under the title, past the circle or the repeat sign and the gap after it. */
  .lead > .time {
    padding-left: 18px;
  }
  /* The title and, in a one-line block, the time after it. A time that doesn't fit whole drops to a hidden second
     line: the title comes first. */
  .line {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 5px;
  }
  .compact .line {
    height: 14px;
    line-height: 14px;
    overflow: hidden;
  }
  /* As many lines as fit (--lines), cut at a whole line with no «…»; a word longer than the block breaks. */
  .title {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    max-height: calc(var(--lines, 1) * 1.2em);
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .time {
    display: block;
    font-size: 11.5px;
    line-height: 1.2;
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: clip;
  }
  .compact .title {
    font-size: 12px;
    line-height: 14px;
    max-height: none;
    white-space: nowrap;
  }
  .compact .time {
    flex: none;
    font-size: 11px;
  }
  /* No taller than the title's line: the time line under it runs the whole width. */
  .mark,
  .loop {
    flex: none;
    width: 13px;
    height: 13px;
    margin-top: 1.5px;
  }
  .loop {
    display: grid;
    place-items: center;
    color: color-mix(in srgb, var(--c) 70%, var(--text));
  }
  .mark {
    pointer-events: auto;
    border-radius: 50%;
    border: 1.5px solid color-mix(in srgb, var(--c) 70%, var(--text));
    display: grid;
    place-items: center;
    color: var(--surface);
    position: relative;
  }
  /* A bigger target than the circle itself, for a finger. */
  .mark::after {
    content: '';
    position: absolute;
    inset: -8px;
  }
  .compact .mark,
  .compact .loop {
    width: 10px;
    height: 10px;
    margin-top: 0;
  }
  .done .mark {
    background: color-mix(in srgb, var(--c) 70%, var(--text));
    border-color: transparent;
  }
</style>
