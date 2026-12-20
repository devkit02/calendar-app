<script lang="ts">
  // All-day items of one day: a column of chips. A chip can be dragged into time or to another day; a done one fades,
  // a meeting of the work calendar fades once its last day is over. A right click opens the chip's menu.

  import { setStatus } from '../lib/actions';
  import { dayEntries } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { colorOf, itemKey, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays, daysBetween } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { date }: { date: string } = $props();

  const items = $derived(dayEntries(app.model, date).allDay);
  const over = $derived(drag.preview?.allDay && drag.preview.date === date);

  function menu(e: MouseEvent, i: Item) {
    e.preventDefault();
    if (!i.work) ui.menu = { item: i, x: e.clientX, y: e.clientY };
  }

  function down(e: PointerEvent, i: Item) {
    if ((e.target as HTMLElement).closest('.mark')) return;
    // A meeting of the work calendar is only opened.
    drag.press(e, { mode: 'move', item: i.work ? undefined : i, onTap: () => ui.openItem(i) });
  }
</script>

<div class="cell" class:over data-allday={date}>
  {#each items as i (itemKey(i))}
    {@const span = i.days > 1 ? `${daysBetween(i.date, date) + 1}/${i.days}` : ''}
    <div
      class="chip"
      class:done={i.status === 'done'}
      class:faded={i.status === 'done' || (!!i.work && addDays(i.date, i.days) <= app.today)}
      class:tentative={i.work === 'maybe' || i.work === 'invited'}
      style:--c={colorOf(app.model, i.category)}
      role="button"
      tabindex="0"
      onpointerdown={(e) => down(e, i)}
      oncontextmenu={(e) => menu(e, i)}
      onkeydown={(e) => e.key === 'Enter' && ui.openItem(i)}>
      {#if !i.work}
        <button class="mark" aria-label={i.status === 'done' ? 'Снять отметку' : 'Отметить сделанным'} onclick={() => setStatus(i, i.status === 'done' ? '' : 'done')}>
          {#if i.status === 'done'}<Icon name="check" size={10} stroke={3.2} />{/if}
        </button>
      {/if}
      <span class="title">{i.title}</span>
      {#if span}<span class="span">{span}</span>{/if}
    </div>
  {/each}
</div>

<style>
  .cell {
    min-height: 30px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 3px;
    border-radius: 8px;
  }
  .cell.over {
    background: var(--accent-soft);
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
    padding: 2px 8px 2px 5px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--c) 40%, var(--surface));
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    touch-action: pan-y;
  }
  :global(html.dragging) .chip {
    pointer-events: none;
  }
  .chip.tentative {
    background: color-mix(in srgb, var(--c) 12%, var(--surface));
    outline: 1.5px dashed color-mix(in srgb, var(--c) 80%, var(--text));
    outline-offset: -1.5px;
  }
  .chip.faded {
    opacity: 0.45;
  }
  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .span {
    font-size: 11px;
    color: var(--text-2);
  }
  .mark {
    flex: none;
    position: relative;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 1.6px solid color-mix(in srgb, var(--c) 70%, var(--text));
    display: grid;
    place-items: center;
    color: var(--surface);
  }
  .mark::after {
    content: '';
    position: absolute;
    inset: -7px;
  }
  .done .mark {
    background: color-mix(in srgb, var(--c) 70%, var(--text));
    border-color: transparent;
  }
</style>
