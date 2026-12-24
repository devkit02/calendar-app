<script lang="ts">
  // Categories to pick one from, as on the Tasks screen: in the order of the list there, the groups as folders. A folder
  // and a category without a group stand at one level, the categories of a folder one step further in.
  // The folder of the picked category is open, the others are folded; a tap on a folder opens or folds it. With a search,
  // every match is shown with its folder open, and Enter picks the first one.

  import { SvelteSet } from 'svelte/reactivity';
  import { categoryTree, WORK_CALENDAR, type Category } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { selected, onpick, search = true }: { selected: string; onpick: (id: string, e: MouseEvent | KeyboardEvent) => void; search?: boolean } =
    $props();

  const m = $derived(app.model);
  let query = $state('');
  // svelte-ignore state_referenced_locally
  const open = new SvelteSet<string>([m.catById.get(selected)?.group ?? '']);

  const entries = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return categoryTree(
      m.categories.filter(
        (c) =>
          c.id !== WORK_CALENDAR &&
          (!c.archived || c.id === selected) &&
          (!q || c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)),
      ),
    );
  });
  const first = $derived.by(() => {
    const e = entries[0];
    return e && ('cat' in e ? e.cat : e.cats[0]);
  });
  const isOpen = (g: string) => !!query.trim() || open.has(g);

  function flip(g: string) {
    if (open.has(g)) open.delete(g);
    else open.add(g);
  }

  function focusWide(el: HTMLElement) {
    if (ui.wide) el.focus();
  }
</script>

{#if search}
  <input
    class="search"
    placeholder="Найти категорию"
    bind:value={query}
    use:focusWide
    onkeydown={(e) => e.key === 'Enter' && first && onpick(first.id, e)} />
{/if}
{#snippet catRow(c: Category, nested: boolean)}
  <button class="row" class:nested class:on={c.id === selected} onclick={(e) => onpick(c.id, e)}>
    <span class="ico"><span class="dot" style:--c={c.color}></span></span>
    <span class="name" class:muted={c.archived}>{c.name}</span>
    {#if c.id === selected}<Icon name="check" size={15} stroke={2.6} />{/if}
  </button>
{/snippet}

<div class="list">
  {#each entries as e ('cat' in e ? e.cat.id : `group:${e.group}`)}
    {#if 'cat' in e}
      {@render catRow(e.cat, false)}
    {:else}
      <button class="row folder" onclick={() => flip(e.group)} aria-expanded={isOpen(e.group)}>
        <span class="ico"><span class="chev" class:open={isOpen(e.group)}><Icon name="right" size={12} stroke={2.6} /></span><Icon name="folder" size={16} /></span>
        <span class="name">{e.group}</span>
        {#if !isOpen(e.group)}
          <span class="dots">{#each e.cats.slice(0, 4) as c (c.id)}<span class="mini" style:--c={c.color}></span>{/each}</span>
        {/if}
      </button>
      {#if isOpen(e.group)}
        {#each e.cats as c (c.id)}{@render catRow(c, true)}{/each}
      {/if}
    {/if}
  {:else}
    <p class="none">Нет такой категории</p>
  {/each}
</div>

<style>
  .search {
    width: 100%;
    height: 34px;
    margin-bottom: 4px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14.5px;
    outline: none;
  }
  .list {
    display: flex;
    flex-direction: column;
  }
  /* Room on the left for the chevron of a folder: a folder and a category beside it share the column of the icon. */
  .row {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    min-height: 34px;
    padding: 4px 8px 4px 22px;
    border-radius: 8px;
    color: var(--text);
    text-align: left;
    font-size: 14.5px;
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row :global(svg) {
    flex: none;
    color: var(--text-2);
  }
  .row.nested {
    padding-left: 44px;
  }
  .folder {
    color: var(--text-2);
    font-weight: 550;
  }
  .ico {
    position: relative;
    flex: none;
    width: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .chev {
    position: absolute;
    left: -17px;
    display: grid;
    place-items: center;
    width: 14px;
    color: var(--text-3);
    transition: transform 0.15s;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .muted {
    color: var(--text-3);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
  }
  .dots {
    display: flex;
    gap: 3px;
  }
  .mini {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--c);
  }
  .none {
    margin: 8px;
    color: var(--text-3);
    font-size: 14px;
  }
</style>
