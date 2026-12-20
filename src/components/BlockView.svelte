<script lang="ts">
  // One block on the time scale. The circle marks it done, and a done block fades; a tap opens it; dragging moves it,
  // dragging its top or bottom edge stretches it; a right click opens its menu. A meeting of the work calendar has no circle
  // and fades by itself once it is over.

  import { hasEnded, setStatus } from '../lib/actions';
  import { MIN_SPAN, type Block } from '../lib/day';
  import type { Scale } from '../lib/scale';
  import { drag } from '../lib/drag.svelte';
  import { colorOf, itemKey } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { block, scale, ppm, scroller }: { block: Block; scale: Scale; ppm: number; scroller?: HTMLElement | null } = $props();

  const item = $derived(block.item);
  const color = $derived(colorOf(app.model, item.category));
  const top = $derived(scale.y(block.start));
  // At least MIN_SPAN minutes tall, so the title fits; a block wholly in a hidden band stays a thin line in it.
  const hidden = $derived(block.end <= scale.from || block.start >= scale.to);
  const height = $derived(Math.max(scale.y(block.end) - top, hidden ? 4 : MIN_SPAN * ppm));
  const tiny = $derived(height < 14);
  const ended = $derived(hasEnded(item, app.now));
  // A block whose time has passed and that isn't marked yet: it waits to be sorted out.
  const unmarked = $derived(item.status === '' && !item.work && ended);
  const faded = $derived(item.status === 'done' || (!!item.work && ended));
  const compact = $derived(height < 34);
  const time = $derived(item.start === item.end ? item.start : `${item.start}–${item.end}`);
  const dragged = $derived(!!drag.active?.item && itemKey(drag.active.item) === itemKey(item));

  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('.mark')) return;
    // A meeting of the work calendar and the tail of yesterday's block are only opened.
    if (block.fromPrev || item.work) {
      drag.press(e, { mode: 'move', onTap: () => ui.openItem(item) });
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const zone = e.pointerType === 'mouse' ? 7 : 14;
    const bottom = e.clientY > r.bottom - zone;
    // The top edge only where the block is tall enough to still be grabbed in the middle; not on the tail of a block.
    const top = !bottom && height >= 30 && !block.fromPrev && e.clientY < r.top + zone;
    drag.press(e, {
      mode: bottom ? 'resize' : top ? 'resize-start' : 'move',
      item,
      date: item.date,
      start: block.start,
      end: block.end,
      scroller,
      onTap: () => ui.openItem(item),
    });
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
  class:done={item.status === 'done'}
  class:faded
  class:unmarked
  class:work={!!item.work}
  class:tentative={item.work === 'maybe' || item.work === 'invited'}
  class:compact
  class:tiny
  class:dragged
  class:from-prev={block.fromPrev}
  class:to-next={block.toNext}
  style:--c={color}
  style:top="{top}px"
  style:height="{height - 2}px"
  style:left="calc({(block.col / block.cols) * 100}% + 1px)"
  style:width="calc({100 / block.cols}% - 3px)"
  role="button"
  tabindex="0"
  onpointerdown={down}
  oncontextmenu={menu}
  onkeydown={(e) => e.key === 'Enter' && ui.openItem(item)}>
  <div class="text">
    <span class="title">{item.title}</span>
    {#if !compact}<span class="time">{time}{#if item.at} · встреча {item.at}{/if}</span>{/if}
  </div>
  {#if !block.fromPrev && !item.work}
    <button class="mark" aria-label={item.status === 'done' ? 'Снять отметку' : 'Отметить сделанным'} onclick={mark}>
      {#if item.status === 'done'}<Icon name="check" size={compact ? 11 : 13} stroke={3} />{/if}
    </button>
  {/if}
</div>

<style>
  .block {
    position: absolute;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    gap: 4px;
    padding: 3px 4px 3px 7px;
    border-radius: 7px;
    overflow: hidden;
    background: color-mix(in srgb, var(--c) 32%, var(--surface));
    border-left: 3px solid var(--c);
    color: var(--text);
    cursor: pointer;
    touch-action: pan-y;
    -webkit-touch-callout: none;
  }
  /* The top and bottom edges stretch the block. */
  .block:not(.compact)::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 6px;
    cursor: ns-resize;
  }
  .block.work::before,
  .block.from-prev::before,
  .block.from-prev::after {
    display: none;
  }
  .block::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 6px;
    cursor: ns-resize;
  }
  .block.tiny > * {
    display: none;
  }
  .block.tiny {
    padding: 0;
  }
  .block.compact {
    align-items: center;
    padding-top: 0;
    padding-bottom: 0;
  }
  .block.faded {
    opacity: 0.45;
  }
  .block.unmarked {
    background: repeating-linear-gradient(
      -45deg,
      color-mix(in srgb, var(--c) 22%, var(--surface)) 0 6px,
      color-mix(in srgb, var(--c) 12%, var(--surface)) 6px 12px
    );
  }
  /* Meetings of the work calendar can't be stretched; those I haven't accepted are outlined. */
  .block.work::after {
    display: none;
  }
  .block.tentative {
    background: color-mix(in srgb, var(--c) 12%, var(--surface));
    border: 1.5px dashed color-mix(in srgb, var(--c) 80%, var(--text));
    border-left: 3px solid var(--c);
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
  :global(html.dragging) .block {
    pointer-events: none;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.2;
  }
  .compact .text {
    flex-direction: row;
    gap: 6px;
  }
  .title {
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .time {
    font-size: 11.5px;
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .compact .title {
    font-size: 12px;
  }
  .mark {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 1px 0 0;
    border-radius: 50%;
    border: 1.8px solid color-mix(in srgb, var(--c) 70%, var(--text));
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
  .compact .mark {
    width: 16px;
    height: 16px;
    margin: 0;
  }
  .done .mark {
    background: color-mix(in srgb, var(--c) 70%, var(--text));
    border-color: transparent;
  }
</style>
