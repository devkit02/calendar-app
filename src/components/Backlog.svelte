<script lang="ts">
  // Lists to plan from: the inbox and the other categories' items without a date.
  // On a computer an item is dragged into the week; on the phone it is tapped and then a time is tapped,
  // or it is dragged after a hold. A block dragged here goes back to the list.

  import { addToList } from '../lib/actions';
  import { drag } from '../lib/drag.svelte';
  import { INBOX, WORK_CALENDAR, categoryName, colorOf, type Item } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  const lists = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const i of m.undated) if (i.status === '') counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
    const out = m.categories
      .filter((c) => c.id !== WORK_CALENDAR && (c.id === INBOX || counts.get(c.id)))
      .map((c) => ({ id: c.id, name: c.name, color: c.color, n: counts.get(c.id) ?? 0 }));
    if (!out.some((c) => c.id === INBOX)) out.unshift({ id: INBOX, name: 'Инбокс', color: '#9E9E9E', n: counts.get(INBOX) ?? 0 });
    return out;
  });
  const items = $derived(m.undated.filter((i) => i.category === ui.planCategory && i.status === ''));

  let draft = $state('');

  function add(e: SubmitEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    addToList(draft, ui.planCategory);
    draft = '';
  }

  function down(e: PointerEvent, i: Item) {
    const el = e.currentTarget as HTMLElement;
    drag.press(e, {
      mode: 'place',
      item: i,
      onTap: () => {
        if (ui.wide) ui.openItem(i, el);
        else ui.armed = ui.armed?.id === i.id ? null : i;
      },
    });
  }
</script>

<div class="backlog" class:over={drag.overList} data-list>
  <div class="lists">
    {#each lists as c (c.id)}
      <button class="chip" class:on={ui.planCategory === c.id} style:--c={c.color} onclick={() => (ui.planCategory = c.id)}>
        <span class="dot"></span>{c.name}{#if c.n}<span class="n">{c.n}</span>{/if}
      </button>
    {/each}
  </div>
  {#if ui.armed && !ui.wide}
    <p class="hint">Нажмите на время в календаре, куда поставить «{ui.armed.title}»</p>
  {/if}
  <ul>
    {#each items as i (i.id)}
      <li>
        <div
          class="item"
          class:armed={ui.armed?.id === i.id}
          style:--c={colorOf(m, i.category)}
          role="button"
          tabindex="0"
          onpointerdown={(e) => down(e, i)}
          onkeydown={(e) => e.key === 'Enter' && ui.openItem(i, e.currentTarget)}>
          <span class="title">{i.title}</span>
          {#if i.parent && m.byId.get(i.parent)}<span class="sub">{m.byId.get(i.parent)?.title}</span>{/if}
          {#if i.deadline}<span class="sub">до {i.deadline}</span>{/if}
        </div>
      </li>
    {:else}
      <li class="empty">В «{categoryName(m, ui.planCategory)}» пусто</li>
    {/each}
  </ul>
  <form onsubmit={add}>
    <input class="field" bind:value={draft} placeholder="Добавить в «{categoryName(m, ui.planCategory)}»" enterkeyhint="done" />
  </form>
</div>

<style>
  .backlog {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
    border-radius: 14px;
  }
  .backlog.over {
    background: var(--accent-soft);
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
  }
  .lists {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding: 2px 0 8px;
    flex: none;
    scrollbar-width: none;
  }
  .chip {
    min-height: 32px;
    padding: 4px 10px;
    font-size: 14px;
  }
  .chip.on {
    background: var(--text);
    color: var(--bg);
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--c);
  }
  .n {
    font-size: 12px;
    opacity: 0.7;
  }
  .hint {
    margin: 0 2px 8px;
    font-size: 13px;
    color: var(--accent);
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    flex: 1;
    min-height: 0;
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 9px 12px;
    margin-bottom: 5px;
    border-radius: 10px;
    background: var(--surface);
    border-left: 3px solid var(--c);
    box-shadow: var(--shadow);
    cursor: grab;
    touch-action: pan-y;
    font-size: 15px;
  }
  .item.armed {
    outline: 2px solid var(--accent);
    background: var(--accent-soft);
  }
  li.empty {
    background: none;
    box-shadow: none;
    border: none;
    color: var(--text-3);
    cursor: default;
    font-size: 14px;
  }
  .sub {
    font-size: 12px;
    color: var(--text-2);
  }
  form {
    flex: none;
    padding-top: 6px;
  }
  form .field {
    min-height: 42px;
    padding: 9px 12px;
  }
</style>
