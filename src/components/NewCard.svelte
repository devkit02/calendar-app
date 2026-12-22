<script lang="ts">
  // The quick card of a new block: a tap or a drawn range on free time opens it. The block shows in the day at once, at
  // its time and with the title as it is typed (ui.ghost, drawn by Timeline). On a computer the card stands next to the
  // block, on the phone at the bottom, above the keyboard. Enter, Escape or a click outside saves it; an empty title
  // saves nothing. The dots open the whole sheet with what is typed.

  import { onDestroy, onMount, tick } from 'svelte';
  import { blockMinutes, createFromDraft, draftOf, type Draft, type Slot } from '../lib/actions';
  import { NEW_MIN } from '../lib/day';
  import { focusField } from '../lib/keyboard';
  import { INBOX, WORK_CALENDAR, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { deviceTz, fmtWeekdayDay, fromMin, toMin } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { slot, category, parent }: { slot: Slot; category?: string; parent?: string } = $props();

  // svelte-ignore state_referenced_locally
  const blank: Item = {
    id: '', date: slot.date, start: slot.start, end: slot.end, days: 1, tz: deviceTz(), title: '', category: category ?? INBOX,
    status: '', at: '', deadline: '', remind: '', parent: parent ?? '', series: '', occurrence: '', note: '',
  };
  let d = $state<Draft>(draftOf(app.model, blank));
  let editingTime = $state(false);
  let picking = $state(false);
  let done = false;

  let card = $state<HTMLElement>();
  let titleEl = $state<HTMLInputElement>();
  let left = $state(0);
  let top = $state(0);

  const cats = $derived(app.model.categories.filter((c) => c.id !== WORK_CALENDAR && !c.archived));
  const cat = $derived(app.model.categories.find((c) => c.id === d.category));
  const when = $derived(`${fmtWeekdayDay(d.date, app.today)}, ${d.start}–${d.end}`);

  $effect(() => {
    ui.ghost = { date: d.date, start: d.start, end: d.end, title: d.title, category: d.category };
  });
  onDestroy(() => (ui.ghost = null));

  /** Next to the new block on a computer: to its right, or to its left when there is no room. */
  function place() {
    if (!ui.wide || !card) return;
    const g = document.querySelector('.new-ghost');
    if (!g) return;
    const r = g.getBoundingClientRect();
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    left = r.right + 10 + w <= innerWidth - 8 ? r.right + 10 : Math.max(8, r.left - 10 - w);
    top = Math.max(8, Math.min(r.top - 12, innerHeight - h - 8));
  }

  onMount(() => {
    focusField(titleEl, (t) => (d.title = t));
    void tick().then(place);
    if (!ui.wide) {
      // The block stays in sight above the card and the keyboard.
      const g = document.querySelector('.new-ghost');
      const y = g?.getBoundingClientRect().top ?? 0;
      if (y > innerHeight * 0.3) window.scrollBy({ top: y - innerHeight * 0.2, behavior: 'smooth' });
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', key);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  });

  /** Save what is typed and close. */
  function finish() {
    if (done) return;
    done = true;
    if (d.title.trim()) createFromDraft(d);
    ui.close();
  }

  function more() {
    done = true;
    ui.sheet = { kind: 'new', slot: { date: d.date, start: d.start, end: d.end }, category: d.category, parent, title: d.title, full: true };
  }

  /** A new start keeps the length of the block. */
  function setStart(v: string) {
    if (!v) return;
    const len = blockMinutes(d.start, d.end) || NEW_MIN;
    d.start = v;
    d.end = fromMin(Math.min(toMin(v) + len, 1440));
  }

  // A click on the calendar behind the card saves it, as Escape does. The press that opened the card comes before.
  const openedAt = performance.now();
  function outside() {
    if (performance.now() - openedAt > 300) finish();
  }
</script>

<div class="overlay" role="presentation" onpointerdown={outside}></div>
<div class="card new" class:wide={ui.wide} bind:this={card} style:left={ui.wide ? `${left}px` : undefined} style:top={ui.wide ? `${top}px` : undefined} role="dialog" aria-label="Новая запись">
  <button class="when" onclick={() => (editingTime = !editingTime)}>
    <Icon name="calendar" size={17} />{when}
  </button>
  {#if editingTime}
    <div class="time-edit">
      <input type="date" value={d.date} onchange={(e) => e.currentTarget.value && (d.date = e.currentTarget.value)} aria-label="Дата" />
      <input type="time" value={d.start} onchange={(e) => setStart(e.currentTarget.value)} aria-label="Начало" />
      <span>–</span>
      <input type="time" bind:value={d.end} aria-label="Конец" />
    </div>
  {/if}
  <input
    class="title"
    bind:this={titleEl}
    bind:value={d.title}
    placeholder="Что сделать?"
    enterkeyhint="done"
    onkeydown={(e) => e.key === 'Enter' && finish()} />
  {#if picking}
    <div class="cats">
      {#each cats as c (c.id)}
        <button
          class="cat-row"
          onclick={() => {
            d.category = c.id;
            picking = false;
          }}>
          <span class="dot" style:--c={c.color}></span>
          <span class="name">{c.name}</span>
          {#if d.category === c.id}<Icon name="check" size={16} stroke={2.6} />{/if}
        </button>
      {/each}
    </div>
  {/if}
  <div class="foot">
    <button class="cat" onclick={() => (picking = !picking)}>
      <span class="dot" style:--c={cat?.color}></span>{cat?.name ?? d.category}<Icon name="down" size={15} />
    </button>
    <button class="more" onclick={more} aria-label="Подробнее"><Icon name="more" size={20} /></button>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .card.new {
    position: fixed;
    z-index: 41;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 12px 8px;
    border-radius: 16px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lg);
    animation: pop 0.16s ease-out;
  }
  /* On the phone: across the bottom of the visible area, right above the keyboard when it is up. */
  .card.new:not(.wide) {
    left: 8px;
    right: 8px;
    top: calc(var(--vv-top, 0px) + var(--vv-height, 100dvh) - 8px);
    transform: translateY(-100%);
    animation: none;
  }
  .card.new.wide {
    width: 340px;
  }
  .when {
    display: flex;
    align-items: center;
    gap: 8px;
    align-self: flex-start;
    padding: 4px 6px;
    margin-left: -6px;
    border-radius: 8px;
    color: var(--accent);
    font-size: 15px;
    font-weight: 600;
  }
  .when:hover {
    background: var(--accent-soft);
  }
  .time-edit {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-2);
  }
  .time-edit input {
    min-width: 0;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 15px;
  }
  .time-edit input[type='date'] {
    flex: 1;
  }
  .title {
    border: none;
    outline: none;
    background: none;
    padding: 8px 0 10px;
    color: var(--text);
    font: inherit;
    font-size: 19px;
    font-weight: 650;
  }
  .title::placeholder {
    color: var(--text-3);
  }
  .cats {
    max-height: 220px;
    overflow-y: auto;
    margin: 0 -6px;
    border-top: 1px solid var(--line);
  }
  .cat-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 8px;
    border-radius: 8px;
    color: var(--text);
    text-align: left;
    font-size: 15px;
  }
  .cat-row:hover {
    background: var(--surface-2);
  }
  .cat-row .name {
    flex: 1;
  }
  .cat-row :global(svg) {
    color: var(--accent);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid var(--line);
    padding-top: 6px;
  }
  .cat {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    margin-left: -8px;
    border-radius: 8px;
    color: var(--text);
    font-size: 15px;
  }
  .cat :global(svg) {
    color: var(--text-3);
  }
  .cat:hover,
  .more:hover {
    background: var(--surface-2);
  }
  .more {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--text-2);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
</style>
