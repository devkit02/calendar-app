<script lang="ts">
  // All-day items of one day: a column of chips. A chip can be dragged into time or to another day; a done one fades,
  // a meeting of the work calendar fades once its last day is over. An occurrence of a repeat on a day still ahead shows
  // the repeat sign instead of the circle. A right click opens the chip's menu. With create, a tap on the free part of
  // the cell starts a new all-day item there (a list item picked in the tray goes there instead), and the cell keeps a
  // free strip under its chips for that.

  import { moveItem, setStatus, upcomingRepeat } from '../lib/actions';
  import { dayEntries } from '../lib/day';
  import { drag } from '../lib/drag.svelte';
  import { colorOf, itemKey, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays, daysBetween } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { date, create = false }: { date: string; create?: boolean } = $props();

  const items = $derived(dayEntries(app.model, date, ui.preview).allDay);
  const over = $derived(drag.preview?.allDay && drag.preview.date === date);
  // The new all-day item while its card is open, on each of its days.
  const ghost = $derived.by(() => {
    const g = ui.ghost;
    if (!g?.allDay || date < g.date || date >= addDays(g.date, g.days)) return null;
    return { ...g, span: g.days > 1 ? `${daysBetween(g.date, date) + 1}/${g.days}` : '', color: colorOf(app.model, g.category) };
  });

  function free(e: PointerEvent) {
    if (!create || e.target !== e.currentTarget) return;
    drag.press(e, {
      mode: 'move',
      onTap: () => {
        if (ui.armed) {
          moveItem(ui.armed, { date, start: '', end: '' });
          ui.flash('Поставлено на весь день');
          ui.armed = null;
        } else ui.openNew({ date, start: '', end: '' });
      },
    });
  }

  function menu(e: MouseEvent, i: Item) {
    e.preventDefault();
    if (!i.work) ui.menu = { item: i, x: e.clientX, y: e.clientY };
  }

  function down(e: PointerEvent, i: Item) {
    if ((e.target as HTMLElement).closest('.mark')) return;
    // A meeting of the work calendar is only opened.
    const el = e.currentTarget as HTMLElement;
    drag.press(e, { mode: 'move', item: i.work ? undefined : i, onTap: () => ui.openItem(i, el) });
  }
</script>

<div class="cell" class:over class:create data-allday={date} onpointerdown={free} role="presentation">
  {#each items as i (itemKey(i))}
    {@const span = i.days > 1 ? `${daysBetween(i.date, date) + 1}/${i.days}` : ''}
    <div
      class="chip"
      data-key={itemKey(i)}
      class:done={i.status === 'done'}
      class:faded={i.status === 'done' || (!!i.work && addDays(i.date, i.days) <= app.today)}
      class:tentative={i.work === 'maybe' || i.work === 'invited'}
      style:--c={colorOf(app.model, i.category)}
      role="button"
      tabindex="0"
      onpointerdown={(e) => down(e, i)}
      oncontextmenu={(e) => menu(e, i)}
      onkeydown={(e) => e.key === 'Enter' && ui.openItem(i, e.currentTarget)}>
      {#if upcomingRepeat(i, app.now)}
        <span class="loop" role="img" aria-label="Повтор"><Icon name="loop" size={11} stroke={2.6} /></span>
      {:else if !i.work}
        <button class="mark" aria-label={i.status === 'done' ? 'Снять отметку' : 'Отметить сделанным'} onclick={() => setStatus(i, i.status === 'done' ? '' : 'done')}>
          {#if i.status === 'done'}<Icon name="check" size={9} stroke={3.4} />{/if}
        </button>
      {/if}
      <span class="title">{i.title}</span>
      {#if span}<span class="span">{span}</span>{/if}
    </div>
  {/each}
  {#if ghost}
    <div class="chip new-ghost" style:--c={ghost.color}>
      <span class="title">{ghost.title}</span>
      {#if ghost.span}<span class="span">{ghost.span}</span>{/if}
    </div>
  {/if}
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
  .cell.create {
    height: 100%;
    padding-bottom: 12px;
    cursor: default;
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
  /* The new item, as the new block in the time strip: the category's color, a shadow, no circle yet. */
  .chip.new-ghost {
    border-left: 3px solid var(--c);
    background: color-mix(in srgb, var(--c) 55%, var(--surface));
    box-shadow: var(--shadow-lg);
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
    text-overflow: clip;
    white-space: nowrap;
  }
  .span {
    font-size: 11px;
    color: var(--text-2);
  }
  .loop {
    flex: none;
    display: grid;
    place-items: center;
    width: 13px;
    height: 13px;
    color: color-mix(in srgb, var(--c) 70%, var(--text));
  }
  .mark {
    flex: none;
    position: relative;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    border: 1.5px solid color-mix(in srgb, var(--c) 70%, var(--text));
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
