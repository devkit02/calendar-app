<script lang="ts">
  // The menu of a block on a right click: another date, a copy, another category, a tag on or off, delete.
  // It closes on a click outside, Escape, scrolling or resizing the window.

  import { onMount } from 'svelte';
  import { duplicateItem, moveItem } from '../lib/actions';
  import { askCategory, askDelete, askTags } from '../lib/menu';
  import { WORK_CALENDAR, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { addDays } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import TagPicker from './TagPicker.svelte';

  let { item, x, y }: { item: Item; x: number; y: number } = $props();

  let el = $state<HTMLElement>();
  let dateEl = $state<HTMLInputElement>();
  let showCats = $state(false);
  let showTags = $state(false);
  let left = $state(0);
  let top = $state(0);

  const cats = $derived(app.model.categories.filter((c) => !c.archived && c.id !== WORK_CALENDAR));

  // Inside the window: the menu opens to the left or upwards when there is no room.
  $effect(() => {
    if (!el) return;
    void showCats;
    void showTags;
    const r = el.getBoundingClientRect();
    left = Math.max(8, x + r.width > innerWidth - 8 ? x - r.width : x);
    top = Math.max(8, Math.min(y, innerHeight - r.height - 8));
  });

  function close() {
    ui.menu = null;
  }

  onMount(() => {
    const outside = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', close);
    };
  });

  // Act first, then close: the item comes from the menu's state, which closing clears.
  function toDate(date: string) {
    if (date) moveItem(item, { date, start: item.start, end: item.end, days: item.days });
    else moveItem(item, { date: '', start: '', end: '' });
    close();
  }

  function pickDate() {
    try {
      dateEl?.showPicker();
    } catch {
      dateEl?.focus();
    }
  }

  function run(f: () => void) {
    f();
    close();
  }
</script>

<div class="menu" bind:this={el} style:left="{left}px" style:top="{top}px" role="menu" tabindex="-1" oncontextmenu={(e) => e.preventDefault()}>
  <div class="dates">
    <button title="Сегодня" onclick={() => toDate(app.today)}><Icon name="sun" size={19} /><span>Сегодня</span></button>
    <button title="Завтра" onclick={() => toDate(addDays(app.today, 1))}><Icon name="sunrise" size={19} /><span>Завтра</span></button>
    <button title="На неделю позже" onclick={() => toDate(addDays(item.date || app.today, 7))}><Icon name="week" size={19} /><span>+7 дней</span></button>
    <button title="Выбрать дату" onclick={pickDate}>
      <Icon name="calendar" size={19} /><span>Дата…</span>
      <input class="picker" type="date" bind:this={dateEl} value={item.date} onchange={(e) => toDate(e.currentTarget.value)} tabindex="-1" />
    </button>
    {#if !item.series}
      <button title="Убрать в список без даты" onclick={() => toDate('')}><Icon name="inbox" size={19} /><span>Без даты</span></button>
    {/if}
  </div>
  <button class="row" onclick={() => run(() => duplicateItem(item) && ui.flash('Копия создана'))}><Icon name="copy" size={17} />Дублировать</button>
  <button class="row" onclick={() => ((showCats = !showCats), (showTags = false))} aria-expanded={showCats}>
    <Icon name="folder" size={17} />Категория<span class="chev" class:open={showCats}><Icon name="right" size={15} /></span>
  </button>
  {#if showCats}
    <div class="cats">
      {#each cats as c (c.id)}
        <button class="row cat" class:on={c.id === item.category} onclick={(e) => c.id !== item.category && run(() => askCategory(item, c.id, { x: e.clientX, y: e.clientY }))}>
          <span class="dot" style:background={c.color}></span>{c.name}
          {#if c.id === item.category}<Icon name="check" size={15} stroke={2.6} />{/if}
        </button>
      {/each}
    </div>
  {/if}
  <button class="row" onclick={() => ((showTags = !showTags), (showCats = false))} aria-expanded={showTags}>
    <Icon name="tag" size={17} />Теги{#if item.tags.length}<span class="tag-count">{item.tags.length}</span>{/if}<span class="chev" class:open={showTags}><Icon name="right" size={15} /></span>
  </button>
  {#if showTags}
    <div class="tags">
      <TagPicker selected={item.tags} onchange={(t) => run(() => askTags(item, t, { x: left + 20, y: top + 20 }))} />
    </div>
  {/if}
  <div class="sep"></div>
  <button class="row danger" onclick={(e) => run(() => askDelete(item, { x: e.clientX, y: e.clientY }))}><Icon name="trash" size={17} />Удалить</button>
</div>

<style>
  .menu {
    position: fixed;
    z-index: 90;
    width: 260px;
    max-height: calc(100dvh - 16px);
    overflow-y: auto;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    border: 1px solid var(--line);
    animation: pop 0.12s ease;
  }
  .dates {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 2px;
    padding: 2px 0 6px;
    margin-bottom: 4px;
    border-bottom: 1px solid var(--line);
  }
  .dates button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 6px 0 4px;
    border-radius: 8px;
    color: var(--text-2);
    font-size: 10.5px;
    font-weight: 600;
  }
  .dates button:hover {
    background: var(--surface-3);
    color: var(--accent);
  }
  .picker {
    position: absolute;
    inset: 0;
    opacity: 0;
    pointer-events: none;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 14px;
    color: var(--text);
    text-align: left;
  }
  .row:hover {
    background: var(--surface-3);
  }
  .row :global(svg) {
    color: var(--text-2);
    flex: none;
  }
  .chev {
    margin-left: auto;
    display: grid;
    transition: transform 0.15s;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .cats {
    padding-left: 8px;
  }
  .tags {
    padding: 2px 4px 4px 8px;
  }
  .tag-count {
    color: var(--text-3);
    font-size: 12.5px;
  }
  .cat {
    padding: 6px 10px;
  }
  .cat.on {
    font-weight: 650;
  }
  .cat :global(svg) {
    margin-left: auto;
    color: var(--accent);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
  .sep {
    height: 1px;
    margin: 4px 0;
    background: var(--line);
  }
  .danger,
  .danger :global(svg) {
    color: var(--neg);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
</style>
