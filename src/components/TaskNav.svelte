<script lang="ts">
  // The lists of the Tasks screen: on a computer a panel on the left, on the phone the screen itself.
  // At the top the inbox and the lists by time; then the categories, their groups as folders, the archive folded;
  // the tags in use, by name; the work calendar; at the bottom the repeats and what is done.

  import { flip, isOpen } from '../lib/folds.svelte';
  import { allTags, openCount, smartCount, SMART, type ListRef, type SmartId } from '../lib/lists';
  import { INBOX, WORK_CALENDAR, type Category } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { current }: { current: ListRef | null } = $props();

  const m = $derived(app.model);
  const top: SmartId[] = ['inbox', 'today', 'week', 'review'];
  const bottom: SmartId[] = ['repeats', 'done'];
  const smartOf = (id: SmartId) => SMART.find((s) => s.id === id)!;
  const counts = $derived(Object.fromEntries(SMART.map((s) => [s.id, smartCount(m, s.id, app.today, app.now)])) as Record<SmartId, number>);

  const cats = $derived(m.categories.filter((c) => c.id !== INBOX && c.id !== WORK_CALENDAR));
  const groups = $derived.by(() => {
    const out: { name: string; cats: Category[] }[] = [];
    for (const c of cats.filter((c) => !c.archived)) {
      const g = out.find((x) => x.name === c.group);
      if (g) g.cats.push(c);
      else out.push({ name: c.group, cats: [c] });
    }
    // Categories without a group come first.
    return out.sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0));
  });
  const archived = $derived(cats.filter((c) => c.archived));
  const catCount = $derived(Object.fromEntries(cats.map((c) => [c.id, openCount(m, c.id, app.today)])));

  const isSmart = (id: SmartId) => !!current && 'smart' in current && current.smart === id;
  const isCat = (id: string) => !!current && 'cat' in current && current.cat === id;
  const isTag = (t: string) => !!current && 'tag' in current && current.tag === t;
  const tags = $derived(allTags(m).sort((a, b) => a.tag.localeCompare(b.tag)));

  function edit(e: MouseEvent, c: Category) {
    e.preventDefault();
    ui.sheet = { kind: 'category', category: c };
  }
</script>

{#snippet smartRow(id: SmartId)}
  {@const s = smartOf(id)}
  <a class="row" class:on={isSmart(id)} href="#/cat?l={id}">
    <span class="ico" class:review={id === 'review' && counts.review > 0}><Icon name={s.icon} size={19} /></span>
    <span class="name">{s.name}</span>
    {#if id === 'review' && counts.review}
      <span class="badge">{counts.review}</span>
    {:else if counts[id] && id !== 'done'}
      <span class="count">{counts[id]}</span>
    {/if}
  </a>
{/snippet}

{#snippet catRow(c: Category, inGroup: boolean)}
  <a class="row" class:on={isCat(c.id)} class:nested={inGroup} href="#/cat?id={encodeURIComponent(c.id)}" oncontextmenu={(e) => edit(e, c)}>
    <span class="ico"><span class="dot" style:--c={c.color}></span></span>
    <span class="name" class:muted={c.archived}>{c.name}</span>
    {#if catCount[c.id]}<span class="count">{catCount[c.id]}</span>{/if}
  </a>
{/snippet}

<nav class="nav" aria-label="Списки задач">
  <div class="group">
    {#each top as id (id)}{@render smartRow(id)}{/each}
  </div>

  <div class="head">
    <span>Категории</span>
    <button class="add" aria-label="Новая категория" title="Новая категория" onclick={() => (ui.sheet = { kind: 'category', category: null })}><Icon name="plus" size={16} /></button>
  </div>
  <div class="group">
    {#each groups as g (g.name)}
      {#if g.name}
        {@const key = `group:${g.name}`}
        <button class="row folder" onclick={() => flip(key)}>
          <span class="ico"><span class="chev" class:open={isOpen(key)}><Icon name="right" size={12} stroke={2.6} /></span><Icon name="folder" size={18} /></span>
          <span class="name">{g.name}</span>
          {#if !isOpen(key)}<span class="count">{g.cats.reduce((n, c) => n + (catCount[c.id] ?? 0), 0) || ''}</span>{/if}
        </button>
        {#if isOpen(key)}
          {#each g.cats as c (c.id)}{@render catRow(c, true)}{/each}
        {/if}
      {:else}
        {#each g.cats as c (c.id)}{@render catRow(c, false)}{/each}
      {/if}
    {/each}
    {#if archived.length}
      <button class="row folder" onclick={() => flip('group:archive')}>
        <span class="ico"><span class="chev" class:open={isOpen('group:archive', false)}><Icon name="right" size={12} stroke={2.6} /></span><Icon name="archive" size={18} /></span>
        <span class="name">Архив</span>
        <span class="count">{archived.length}</span>
      </button>
      {#if isOpen('group:archive', false)}
        {#each archived as c (c.id)}{@render catRow(c, true)}{/each}
      {/if}
    {/if}
  </div>

  {#if tags.length}
    <div class="head"><span>Теги</span></div>
    <div class="group">
      {#each tags as t (t.tag)}
        <a
          class="row"
          class:on={isTag(t.tag)}
          href="#/cat?tag={encodeURIComponent(t.tag)}"
          oncontextmenu={(e) => (e.preventDefault(), (ui.sheet = { kind: 'tag', tag: t.tag }))}>
          <span class="ico"><Icon name="hash" size={17} /></span>
          <span class="name">{t.tag}</span>
          <span class="count">{t.n}</span>
        </a>
      {/each}
    </div>
  {/if}

  {#if m.work.length}
    <div class="head"><span>Календари</span></div>
    <div class="group">
      <a class="row" class:on={isCat(WORK_CALENDAR)} href="#/cat?id={WORK_CALENDAR}">
        <span class="ico"><Icon name="calendar" size={18} /></span>
        <span class="name">{m.catById.get(WORK_CALENDAR)?.name ?? 'Рабочий календарь'}</span>
      </a>
    </div>
  {/if}

  <div class="group sep">
    {#each bottom as id (id)}{@render smartRow(id)}{/each}
  </div>
</nav>

<style>
  .nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .group.sep {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 14px;
    padding: 4px 6px 4px 10px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 650;
  }
  .add {
    width: 26px;
    height: 26px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    color: var(--text-3);
  }
  .add:hover {
    background: var(--surface-3);
    color: var(--text);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 38px;
    padding: 0 10px;
    border-radius: 9px;
    color: var(--text);
    text-decoration: none;
    text-align: left;
    font-size: 15px;
  }
  .row:hover {
    background: var(--surface-3);
  }
  .row.on {
    background: var(--accent-soft);
  }
  .row.on .name {
    font-weight: 650;
  }
  .row.nested {
    padding-left: 30px;
  }
  .ico {
    flex: none;
    width: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-2);
  }
  .folder .ico {
    position: relative;
  }
  .chev {
    position: absolute;
    left: -12px;
    display: grid;
    color: var(--text-3);
    transition: transform 0.15s ease;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .ico.review {
    color: var(--warn);
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--c);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name.muted {
    color: var(--text-3);
  }
  .count {
    color: var(--text-3);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .badge {
    min-width: 22px;
    padding: 1px 7px;
    border-radius: 11px;
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 12.5px;
    font-weight: 700;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 899px) {
    .row {
      min-height: 48px;
      font-size: 16.5px;
    }
  }
</style>
