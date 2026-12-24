<script lang="ts">
  // Tags of an item: a search over the tags used so far, the item's own first, then the most used. A tap ticks a tag
  // on or off; Enter, or the first row, adds what is typed as a new tag: «Отпуск Кельхайм» becomes #отпуск-кельхайм.

  import { allTags } from '../lib/lists';
  import { normTag } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { selected, onchange }: { selected: string[]; onchange: (tags: string[]) => void } = $props();

  let query = $state('');
  const q = $derived(normTag(query));
  // svelte-ignore state_referenced_locally
  const own = [...selected];
  const shown = $derived.by(() => {
    const known = allTags(app.model).map((t) => t.tag);
    // The item's tags stay on top while the picker is open, even after one is ticked off.
    const list = [...new Set([...own, ...selected, ...known])];
    return q ? list.filter((t) => t.includes(q)) : list;
  });
  const isNew = $derived(!!q && !shown.includes(q));

  function toggle(t: string) {
    onchange(selected.includes(t) ? selected.filter((x) => x !== t) : [...selected, t]);
    query = '';
  }

  function enter(e: KeyboardEvent) {
    if (e.key !== 'Enter' || !q) return;
    e.preventDefault();
    toggle(isNew ? q : (shown.find((t) => t === q) ?? shown[0]));
  }

  function focusWide(el: HTMLElement) {
    if (ui.wide) el.focus();
  }
</script>

<input class="search" placeholder="Найти или добавить тег" bind:value={query} use:focusWide onkeydown={enter} enterkeyhint="done" />
<div class="opts">
  {#if isNew}
    <button class="opt" onclick={() => toggle(q)}><Icon name="plus" size={16} /><span class="name">Добавить #{q}</span></button>
  {/if}
  {#each shown as t (t)}
    <button class="opt" onclick={() => toggle(t)}>
      <Icon name="hash" size={16} />
      <span class="name">{t}</span>
      {#if selected.includes(t)}<Icon name="check" size={16} stroke={2.6} />{/if}
    </button>
  {:else}
    {#if !isNew}<p class="none">Тегов пока нет: введите первый</p>{/if}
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
  .opts {
    display: flex;
    flex-direction: column;
  }
  .opt {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px;
    border-radius: 8px;
    color: var(--text);
    text-align: left;
    font-size: 14.5px;
  }
  .opt:hover {
    background: var(--surface-2);
  }
  .opt :global(svg) {
    flex: none;
    color: var(--text-2);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .none {
    margin: 8px;
    color: var(--text-3);
    font-size: 14px;
  }
</style>
