<script lang="ts">
  // Categories to pick one from, as on the Tasks screen: those without a group first, then the groups as folders.
  // The folder of the picked category is open, the others are folded; a tap on a folder opens or folds it. With a search,
  // every match is shown with its folder open, and Enter picks the first one.

  import { SvelteSet } from 'svelte/reactivity';
  import { WORK_CALENDAR, type Category } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { selected, onpick, search = true }: { selected: string; onpick: (id: string, e: MouseEvent | KeyboardEvent) => void; search?: boolean } =
    $props();

  const m = $derived(app.model);
  let query = $state('');
  // svelte-ignore state_referenced_locally
  const open = new SvelteSet<string>([m.catById.get(selected)?.group ?? '']);

  const groups = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const out: { name: string; cats: Category[] }[] = [];
    for (const c of m.categories) {
      if (c.id === WORK_CALENDAR || (c.archived && c.id !== selected)) continue;
      if (q && !c.name.toLowerCase().includes(q) && !c.group.toLowerCase().includes(q)) continue;
      const g = out.find((x) => x.name === c.group);
      if (g) g.cats.push(c);
      else out.push({ name: c.group, cats: [c] });
    }
    return out.sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0));
  });
  const first = $derived(groups[0]?.cats[0]);
  const isOpen = (g: string) => !g || !!query.trim() || open.has(g);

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
<div class="list">
  {#each groups as g (g.name)}
    {#if g.name}
      <button class="row folder" onclick={() => flip(g.name)} aria-expanded={isOpen(g.name)}>
        <span class="chev" class:open={isOpen(g.name)}><Icon name="right" size={12} stroke={2.6} /></span>
        <Icon name="folder" size={16} />
        <span class="name">{g.name}</span>
        {#if !isOpen(g.name)}
          <span class="dots">{#each g.cats.slice(0, 4) as c (c.id)}<span class="mini" style:--c={c.color}></span>{/each}</span>
        {/if}
      </button>
    {/if}
    {#if isOpen(g.name)}
      {#each g.cats as c (c.id)}
        <button class="row" class:nested={!!g.name} class:on={c.id === selected} onclick={(e) => onpick(c.id, e)}>
          <span class="dot" style:--c={c.color}></span>
          <span class="name" class:muted={c.archived}>{c.name}</span>
          {#if c.id === selected}<Icon name="check" size={15} stroke={2.6} />{/if}
        </button>
      {/each}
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
  .row {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    min-height: 34px;
    padding: 4px 8px;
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
    padding-left: 30px;
  }
  .folder {
    gap: 6px;
    color: var(--text-2);
    font-weight: 550;
  }
  .chev {
    display: grid;
    place-items: center;
    width: 14px;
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
