<script lang="ts">
  // The lists of the Tasks screen: on a computer a panel on the left, on the phone the screen itself.
  // At the top the inbox, «Купить» and what is overdue; then the categories, their groups as folders, the archive
  // folded; the tags in use, by name; the work calendar; at the bottom the repeats and what is done. The categories and
  // the tags fold away whole, by their heading: the categories are open at first, the tags folded.
  //
  // Categories and folders are put in order by dragging: with a mouse once it moves, with a finger after a hold.
  // A category dropped among the categories of a folder, or on the folder itself, goes into that group; dropped
  // between the lines of the top level, it has no group. A folder moves with all its categories. The order is the
  // order of the rows of categories.csv, and every list of categories follows it: the card, the menu.

  import { onMount } from 'svelte';
  import { flip, isOpen } from '../lib/folds.svelte';
  import { allTags, openCount, smartCount, SMART, type ListRef, type SmartId } from '../lib/lists';
  import { BUY, categoryTree, INBOX, WORK_CALENDAR, type Category } from '../lib/model';
  import type { Change } from '../lib/ops';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { current }: { current: ListRef | null } = $props();

  const m = $derived(app.model);
  const bottom: SmartId[] = ['repeats', 'done'];
  const smartOf = (id: SmartId) => SMART.find((s) => s.id === id)!;
  const counts = $derived(Object.fromEntries(SMART.map((s) => [s.id, smartCount(m, s.id, app.today, app.now)])) as Record<SmartId, number>);

  const cats = $derived(m.categories.filter((c) => c.id !== INBOX && c.id !== WORK_CALENDAR));
  const buy = $derived(m.catById.get(BUY));
  const entries = $derived(categoryTree(cats.filter((c) => !c.archived && c.id !== BUY)));
  const archived = $derived(cats.filter((c) => c.archived));
  const catCount = $derived(Object.fromEntries(cats.map((c) => [c.id, openCount(m, c.id, app.today)])));

  const isSmart = (id: SmartId) => !!current && 'smart' in current && current.smart === id;
  const isCat = (id: string) => !!current && 'cat' in current && current.cat === id;
  const isTag = (t: string) => !!current && 'tag' in current && current.tag === t;
  const tags = $derived(allTags(m).sort((a, b) => a.tag.localeCompare(b.tag)));

  function edit(e: MouseEvent, c: Category) {
    e.preventDefault();
    // A long press of a finger is a drag, not the settings (Android calls it a context menu).
    if (press?.touch || moving) return;
    ui.sheet = { kind: 'category', category: c };
  }

  // ——— Putting categories in order ———

  /** Lines are named by keys: cat:<id> for a category, group:<name> for a folder. */
  type Key = string;
  interface Drop {
    /** The group it lands in; '' is the top level. */
    group: string;
    /** The line it lands before, in that group or on the top level; null is the end. */
    before: Key | null;
    /** Where the insertion line is drawn, px from the top of the list; null when it goes into a folder at its end. */
    line: number | null;
    nested: boolean;
  }

  const HOLD_MS = 380;
  /** How far a finger may drift while it holds, px: more is a scroll. */
  const HOLD_SLOP = 8;

  let listEl = $state<HTMLElement>();
  /** What is being dragged, once the drag has started. */
  let moving = $state<Key | null>(null);
  let drop = $state<Drop | null>(null);
  let pointer = $state<{ x: number; y: number } | null>(null);
  /** The drag is by a finger: the label goes above it. */
  let byFinger = $state(false);
  let press: { key: Key; id: number; x0: number; y0: number; touch: boolean; timer?: ReturnType<typeof setTimeout> } | null = null;
  let raf = 0;

  const keyOf = (e: (typeof entries)[number]): Key => ('cat' in e ? `cat:${e.cat.id}` : `group:${e.group}`);
  const topKeys = $derived(entries.map(keyOf));
  const kidsOf = (g: string): Key[] => {
    const e = entries.find((x) => 'group' in x && x.group === g);
    return e && 'group' in e ? e.cats.map((c) => `cat:${c.id}`) : [];
  };
  const movingCat = $derived(moving?.startsWith('cat:') ? m.catById.get(moving.slice(4)) : undefined);

  function down(e: PointerEvent, key: Key) {
    if (e.button !== 0) return;
    stop();
    press = { key, id: e.pointerId, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== 'mouse' };
    pointer = { x: e.clientX, y: e.clientY };
    if (press.touch) press.timer = setTimeout(begin, HOLD_MS);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', onKey);
  }

  function begin() {
    if (!press) return;
    moving = press.key;
    byFinger = press.touch;
    navigator.vibrate?.(8);
    drop = dropAt(pointer!.y);
    raf = requestAnimationFrame(edgeScroll);
  }

  const onMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    pointer = { x: e.clientX, y: e.clientY };
    if (!moving) {
      const far = Math.hypot(e.clientX - press.x0, e.clientY - press.y0);
      // A finger that moves before the hold is a scroll; a mouse drags once it moves.
      if (press.touch) {
        if (far > HOLD_SLOP) stop();
        return;
      }
      if (far < 4) return;
      begin();
    }
    drop = dropAt(e.clientY);
  };

  const onUp = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    if (moving) {
      swallowClick();
      if (drop) put(moving, drop);
    }
    stop();
  };

  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stop();

  function stop() {
    if (press?.timer) clearTimeout(press.timer);
    press = null;
    moving = null;
    drop = null;
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', stop);
    window.removeEventListener('keydown', onKey);
  }

  /** The click that ends a drag opens nothing. */
  function swallowClick() {
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true), 400);
  }

  /** The place in a list of keys right before key, as if the dragged line weren't there. */
  function before(list: Key[], key: Key): Key | null {
    return key === moving ? after(list, key) : key;
  }
  function after(list: Key[], key: Key): Key | null {
    let k = list.indexOf(key) + 1;
    while (list[k] === moving) k++;
    return list[k] ?? null;
  }

  function dropAt(y: number): Drop | null {
    if (!listEl || !moving) return null;
    const top0 = listEl.getBoundingClientRect().top;
    const rows = [...listEl.querySelectorAll<HTMLElement>('[data-key]')].map((el) => ({
      key: el.dataset.key!,
      parent: el.dataset.parent ?? '',
      r: el.getBoundingClientRect(),
    }));
    if (!rows.length) return null;
    const end = rows[rows.length - 1].r.bottom;

    // A folder moves only among the lines of the top level, each with its open categories.
    if (moving.startsWith('group:')) {
      const spans = topKeys.map((k) => {
        const own = rows.filter((x) => x.key === k || (k.startsWith('group:') && x.parent === k.slice(6)));
        return { k, t: Math.min(...own.map((x) => x.r.top)), b: Math.max(...own.map((x) => x.r.bottom)) };
      });
      const hit = spans.find((s) => y < (s.t + s.b) / 2);
      return { group: '', before: hit ? before(topKeys, hit.k) : null, line: (hit ? hit.t : end) - top0, nested: false };
    }

    if (y >= end) return { group: '', before: null, line: end - top0, nested: false };
    const row = rows.find((x) => y < x.r.bottom)!;
    const { r } = row;
    if (row.key.startsWith('group:')) {
      const g = row.key.slice(6);
      const kids = kidsOf(g);
      const edge = r.height / 4;
      if (y < r.top + edge) return { group: '', before: before(topKeys, row.key), line: r.top - top0, nested: false };
      if (y > r.bottom - edge) {
        if (isOpen(row.key) && kids.some((k) => k !== moving)) return { group: g, before: before(kids, kids[0]), line: r.bottom - top0, nested: true };
        if (!isOpen(row.key)) return { group: '', before: after(topKeys, row.key), line: r.bottom - top0, nested: false };
      }
      // On the folder itself: into it, at the end.
      return { group: g, before: null, line: null, nested: true };
    }
    const g = row.parent;
    const list = g ? kidsOf(g) : topKeys;
    if (y < r.top + r.height / 2) return { group: g, before: before(list, row.key), line: r.top - top0, nested: !!g };
    return { group: g, before: after(list, row.key), line: r.bottom - top0, nested: !!g };
  }

  /** Lands the dragged line: a new order of the rows, and a new group for a category moved into another one. */
  function put(key: Key, d: Drop) {
    const lines = entries.map((e) => ({ key: keyOf(e), kids: 'cat' in e ? [] : e.cats.map((c) => `cat:${c.id}`) }));
    const own = lines.find((l) => l.key === key);
    const rest = lines.filter((l) => l.key !== key).map((l) => ({ ...l, kids: l.kids.filter((k) => k !== key) }));
    if (d.group) {
      const kids = rest.find((l) => l.key === `group:${d.group}`)?.kids;
      if (!kids) return;
      const at = d.before ? kids.indexOf(d.before) : -1;
      kids.splice(at < 0 ? kids.length : at, 0, key);
    } else {
      const at = d.before ? rest.findIndex((l) => l.key === d.before) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, own ?? { key, kids: [] });
    }
    const id = (k: Key) => k.slice(4);
    const ids = [
      ...m.categories.filter((c) => c.id === INBOX || c.id === WORK_CALENDAR).map((c) => c.id),
      ...rest.flatMap((l) => (l.key.startsWith('group:') ? l.kids.map(id) : [id(l.key)])),
      ...archived.map((c) => c.id),
    ];
    const changes: Change[] = [];
    const cat = key.startsWith('cat:') ? m.catById.get(id(key)) : undefined;
    if (cat && cat.group !== d.group) changes.push({ t: 'category', kind: 'edit', id: cat.id, changes: { group: d.group } });
    if (ids.join() !== m.categories.map((c) => c.id).join()) changes.push({ t: 'category', kind: 'order', ids });
    if (!changes.length) return;
    const message =
      cat && cat.group !== d.group ? `Категория ${cat.name} → ${d.group || 'без группы'}` : 'Порядок категорий';
    app.enqueue({ message, changes });
  }

  /** Near the top or the bottom of the screen the list scrolls under the drag. */
  function edgeScroll() {
    if (!moving || !pointer || !listEl) return;
    const box = scrollerOf(listEl);
    const r = box === document.scrollingElement ? { top: 0, bottom: innerHeight } : box.getBoundingClientRect();
    const zone = 56;
    // The tab bar floats over the bottom of the phone screen.
    const bottom = r.bottom - (ui.wide ? 0 : 90);
    const dy = pointer.y < r.top + zone ? -(r.top + zone - pointer.y) / 4 : pointer.y > bottom - zone ? (pointer.y - bottom + zone) / 4 : 0;
    if (dy) {
      box.scrollTop += Math.max(-14, Math.min(14, dy));
      drop = dropAt(pointer.y);
    }
    raf = requestAnimationFrame(edgeScroll);
  }

  function scrollerOf(el: HTMLElement): Element {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement ?? document.documentElement;
  }

  /** The label that follows the pointer lives in <body>: no ancestor's transform moves it. */
  function toBody(el: HTMLElement) {
    document.body.appendChild(el);
    return { destroy: () => el.remove() };
  }

  onMount(() => {
    // While dragging with a finger the page doesn't scroll: iOS lets a touchmove listener stop it.
    const hold = (e: TouchEvent) => moving && e.cancelable && e.preventDefault();
    document.addEventListener('touchmove', hold, { passive: false });
    return () => {
      document.removeEventListener('touchmove', hold);
      stop();
    };
  });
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

{#snippet catRow(c: Category, inGroup: boolean, movable = true)}
  <a
    class="row"
    class:on={isCat(c.id)}
    class:nested={inGroup}
    class:lifted={moving === `cat:${c.id}`}
    href="#/cat?id={encodeURIComponent(c.id)}"
    data-key={movable ? `cat:${c.id}` : undefined}
    data-parent={movable ? c.group : undefined}
    draggable="false"
    onpointerdown={(e) => movable && down(e, `cat:${c.id}`)}
    oncontextmenu={(e) => edit(e, c)}>
    <span class="ico"><span class="dot" style:--c={c.color}></span></span>
    <span class="name" class:muted={c.archived}>{c.name}</span>
    {#if catCount[c.id]}<span class="count">{catCount[c.id]}</span>{/if}
  </a>
{/snippet}

{#snippet heading(label: string, key: string, byDefault: boolean)}
  <button class="fold-head" onclick={() => flip(key)} aria-expanded={isOpen(key, byDefault)}>
    <span class="chev" class:open={isOpen(key, byDefault)}><Icon name="right" size={11} stroke={2.6} /></span>{label}
  </button>
{/snippet}

<nav class="nav" aria-label="Списки задач">
  <div class="group">
    {@render smartRow('inbox')}
    {#if buy && !buy.archived}{@render catRow(buy, false, false)}{/if}
    {@render smartRow('review')}
  </div>

  <div class="head">
    {@render heading('Категории', 'nav:cats', true)}
    <button class="add" aria-label="Новая категория" title="Новая категория" onclick={() => (ui.sheet = { kind: 'category', category: null })}><Icon name="plus" size={16} /></button>
  </div>
  {#if isOpen('nav:cats', true)}
  <div class="group cats" class:moving={!!moving} bind:this={listEl}>
    {#each entries as e (keyOf(e))}
      {#if 'cat' in e}
        {@render catRow(e.cat, false)}
      {:else}
        {@const key = `group:${e.group}`}
        <button
          class="row folder"
          class:lifted={moving === key}
          class:drop={moving && drop?.group === e.group && drop.line === null}
          data-key={key}
          onpointerdown={(ev) => down(ev, key)}
          onclick={() => flip(key)}>
          <span class="ico"><span class="chev" class:open={isOpen(key)}><Icon name="right" size={12} stroke={2.6} /></span><Icon name="folder" size={18} /></span>
          <span class="name">{e.group}</span>
          {#if !isOpen(key)}<span class="count">{e.cats.reduce((n, c) => n + (catCount[c.id] ?? 0), 0) || ''}</span>{/if}
        </button>
        {#if isOpen(key)}
          {#each e.cats as c (c.id)}{@render catRow(c, true)}{/each}
        {/if}
      {/if}
    {/each}
    {#if archived.length}
      <button class="row folder" onclick={() => flip('group:archive')}>
        <span class="ico"><span class="chev" class:open={isOpen('group:archive', false)}><Icon name="right" size={12} stroke={2.6} /></span><Icon name="archive" size={18} /></span>
        <span class="name">Архив</span>
        <span class="count">{archived.length}</span>
      </button>
      {#if isOpen('group:archive', false)}
        {#each archived as c (c.id)}{@render catRow(c, true, false)}{/each}
      {/if}
    {/if}
    {#if moving && drop && drop.line !== null}
      <div class="drop-line" class:nested={drop.nested} style:top="{drop.line}px"></div>
    {/if}
  </div>
  {/if}

  {#if moving && pointer}
    <div class="ghost" class:touch={byFinger} style:left="{pointer.x}px" style:top="{pointer.y}px" use:toBody>
      {#if movingCat}
        <span class="dot" style:--c={movingCat.color}></span>{movingCat.name}
      {:else}
        <Icon name="folder" size={16} />{moving.slice(6)}
      {/if}
    </div>
  {/if}

  {#if tags.length}
    <div class="head">{@render heading('Теги', 'nav:tags', false)}</div>
    {#if isOpen('nav:tags', false)}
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
  .group.cats {
    position: relative;
  }
  .moving .row {
    cursor: grabbing;
  }
  .moving .row:hover {
    background: none;
  }
  .row.lifted {
    opacity: 0.35;
  }
  .row.folder.drop {
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }
  /* Where the dragged line lands: at the level of the top or one step in, inside a folder. */
  .drop-line {
    position: absolute;
    left: 6px;
    right: 6px;
    height: 2px;
    margin-top: -1px;
    border-radius: 1px;
    background: var(--accent);
    pointer-events: none;
  }
  .drop-line::before {
    content: '';
    position: absolute;
    left: -4px;
    top: -3px;
    width: 8px;
    height: 8px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid var(--accent);
    background: var(--surface);
  }
  .drop-line.nested {
    left: 30px;
  }
  .ghost {
    position: fixed;
    z-index: 1000;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-radius: 9px;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.18), 0 0 0 1px var(--line);
    font-size: 14.5px;
    font-weight: 600;
    white-space: nowrap;
    pointer-events: none;
    transform: translate(14px, -50%);
  }
  .ghost :global(svg) {
    color: var(--text-2);
  }
  /* Above the finger, which would hide it. */
  .ghost.touch {
    transform: translate(-50%, -64px);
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
    margin-top: 16px;
    padding: 4px 6px 4px 10px;
    color: var(--text-3);
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .fold-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: -4px;
    padding: 2px 4px;
    border-radius: 6px;
    color: inherit;
    font: inherit;
  }
  .fold-head:hover {
    color: var(--text);
  }
  .fold-head .chev {
    position: static;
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
    background: color-mix(in srgb, var(--text) 5%, transparent);
  }
  /* The open list: a white tile on the page colour. */
  .row.on {
    background: var(--surface);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 0 0 1px var(--line);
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
