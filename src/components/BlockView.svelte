<script lang="ts">
  // One block on the time scale. The circle marks it done; a tap opens it; dragging moves it,
  // dragging its bottom edge stretches it.

  import { hasEnded, setStatus } from '../lib/actions';
  import type { Block } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { colorOf, itemKey } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { block, ppm, scroller }: { block: Block; ppm: number; scroller?: HTMLElement | null } = $props();

  const item = $derived(block.item);
  const color = $derived(colorOf(app.model, item.category));
  const height = $derived(Math.max(block.end - block.start, 20) * ppm);
  // A planned block whose time has passed and that nobody marked yet.
  const unmarked = $derived(item.status === '' && !item.work && hasEnded(item, app.now));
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
    const edge = e.clientY > r.bottom - (e.pointerType === 'mouse' ? 7 : 14);
    drag.press(e, {
      mode: edge ? 'resize' : 'move',
      item,
      date: item.date,
      start: block.start,
      end: block.end,
      scroller,
      onTap: () => ui.openItem(item),
    });
  }

  function mark(e: MouseEvent) {
    e.stopPropagation();
    setStatus(item, item.status === 'done' ? '' : 'done');
  }
</script>

<div
  class="block"
  class:done={item.status === 'done'}
  class:skipped={item.status === 'skipped'}
  class:unmarked
  class:work={!!item.work}
  class:tentative={item.work === 'maybe' || item.work === 'invited'}
  class:compact
  class:dragged
  class:from-prev={block.fromPrev}
  class:to-next={block.toNext}
  style:--c={color}
  style:top="{block.start * ppm}px"
  style:height="{height - 2}px"
  style:left="calc({(block.col / block.cols) * 100}% + 1px)"
  style:width="calc({100 / block.cols}% - 3px)"
  role="button"
  tabindex="0"
  onpointerdown={down}
  onkeydown={(e) => e.key === 'Enter' && ui.openItem(item)}>
  <div class="text">
    <span class="title">{item.title}</span>
    {#if !compact}<span class="time">{time}{#if item.at} · встреча {item.at}{/if}</span>{/if}
  </div>
  {#if !block.fromPrev && !item.work && item.status !== 'skipped'}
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
  /* The bottom edge stretches the block. */
  .block::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 6px;
    cursor: ns-resize;
  }
  .block.compact {
    align-items: center;
    padding-top: 0;
    padding-bottom: 0;
  }
  .block.done {
    background: color-mix(in srgb, var(--c) 55%, var(--surface));
  }
  .block.unmarked {
    background: repeating-linear-gradient(
      -45deg,
      color-mix(in srgb, var(--c) 22%, var(--surface)) 0 6px,
      color-mix(in srgb, var(--c) 12%, var(--surface)) 6px 12px
    );
  }
  .block.skipped {
    opacity: 0.45;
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
  .block.skipped .title {
    text-decoration: line-through;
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
