<script lang="ts">
  // Categories as lists: the inbox first, groups as in categories.csv, archived ones folded at the bottom.

  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { WORK_CALENDAR, type Category } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';

  const m = $derived(app.model);
  // The work calendar shows up here once the script has brought its meetings.
  const visible = $derived(m.categories.filter((c) => c.id !== WORK_CALENDAR || m.work.length));
  const groups = $derived.by(() => {
    const out: { name: string; cats: Category[] }[] = [];
    for (const c of visible.filter((c) => !c.archived)) {
      const g = out.find((x) => x.name === c.group);
      if (g) g.cats.push(c);
      else out.push({ name: c.group, cats: [c] });
    }
    // Categories without a group come first.
    return out.sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0));
  });
  const archived = $derived(visible.filter((c) => c.archived));
  const open = $derived.by(() => {
    const n = new Map<string, number>();
    for (const i of m.undated) if (i.status === '') n.set(i.category, (n.get(i.category) ?? 0) + 1);
    return n;
  });
  let showArchived = $state(false);
</script>

<Header title="Категории" back={ui.wide ? '#/' : undefined}>
  {#snippet actions()}
    <button class="icon-btn" aria-label="Новая категория" onclick={() => (ui.sheet = { kind: 'category', category: null })}><Icon name="plus" size={22} /></button>
    <a class="icon-btn" href="#/settings" aria-label="Настройки"><Icon name="settings" size={21} /></a>
  {/snippet}
</Header>

<div class="page">
  {#each groups as g (g.name)}
    {#if g.name}<div class="section-title">{g.name}</div>{/if}
    <div class="card list" class:first={!g.name}>
      {#each g.cats as c (c.id)}
        <a class="row" href="#/cat?id={encodeURIComponent(c.id)}">
          <span class="dot" style:background={c.color}></span>
          <span class="name">{c.name}</span>
          {#if open.get(c.id)}<span class="count">{open.get(c.id)}</span>{/if}
          <Icon name="right" size={16} />
        </a>
      {/each}
    </div>
  {/each}

  {#if archived.length}
    <button class="section-title fold" onclick={() => (showArchived = !showArchived)}>
      Архив · {archived.length}
      <span class="chev" class:open={showArchived}><Icon name="down" size={14} stroke={2.4} /></span>
    </button>
    {#if showArchived}
      <div class="card list">
        {#each archived as c (c.id)}
          <a class="row" href="#/cat?id={encodeURIComponent(c.id)}">
            <span class="dot" style:background={c.color}></span>
            <span class="name muted">{c.name}</span>
            <Icon name="right" size={16} />
          </a>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 0 16px 24px;
  }
  .icon-btn {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
  }
  .list {
    overflow: hidden;
  }
  .list.first {
    margin-top: 8px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 50px;
    padding: 0 14px;
    border-bottom: 1px solid var(--line);
    color: var(--text);
    text-decoration: none;
  }
  .row:last-child {
    border-bottom: none;
  }
  .row :global(svg) {
    color: var(--text-3);
  }
  .dot {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    flex: none;
  }
  .name {
    flex: 1;
    font-size: 16.5px;
  }
  .count {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .fold {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .chev {
    display: inline-grid;
    transition: transform 0.2s ease;
    transform: rotate(-90deg);
  }
  .chev.open {
    transform: none;
  }
</style>
