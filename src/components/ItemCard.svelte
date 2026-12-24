<script lang="ts">
  // An item in a card: beside its block on a computer, at the bottom of the screen on the phone. The same card makes a
  // new item: the block stands in the day at once (ui.ghost, drawn by Timeline) and the title gets the keyboard.
  // A meeting of the work calendar is only shown.
  //
  // Changes are saved when the card closes: a click outside, Escape, or Enter in the title. A changed occurrence of a
  // series asks first, in the card's footer, whether the change is for it only or for the following ones too. A new
  // item without a title is not saved.
  //
  // The header shows when the item is; a tap opens the panel with the date, time, repeat and deadline. The category is
  // picked from a list with a search, tags from theirs (the tag button, or a tap on a tag), the rest is behind the dots. On a computer the panels open over the card, next to
  // what opened them; on the phone in the card's place. A click outside the card on another block opens that one; on
  // free time it only closes the card.

  import { onDestroy, onMount, tick } from 'svelte';
  import {
    addToList,
    blockMinutes,
    createFromDraft,
    draftOf,
    duplicateItem,
    endSeries,
    needsScope,
    saveDraft,
    setStatus,
    type Draft,
    type Slot,
  } from '../lib/actions';
  import { NEW_MIN } from '../lib/day';
  import { focusField } from '../lib/keyboard';
  import { askDelete } from '../lib/menu';
  import { parentCandidates } from '../lib/lists';
  import { categoryName, colorOf, INBOX, WORK_CALENDAR, type Item } from '../lib/model';
  import { describeRule, type Freq, type Rule } from '../lib/rrule';
  import { app } from '../lib/store.svelte';
  import { addDays, deviceTz, fmtDuration, fmtRelDay, fmtShort, fromMin, toMin, weekday, WEEKDAYS } from '../lib/time';
  import { ui, type Rect } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import TagPicker from './TagPicker.svelte';

  let {
    item,
    slot,
    category,
    parent,
    anchor,
  }: { item?: Item; slot?: Slot; category?: string; parent?: string; anchor?: Rect } = $props();

  const m = $derived(app.model);
  // svelte-ignore state_referenced_locally
  const isNew = !item;
  // svelte-ignore state_referenced_locally
  const work = !!item?.work;

  function blank(): Item {
    const s = slot ?? { date: '', start: '', end: '' };
    return {
      id: '', date: s.date, start: s.start, end: s.end, days: 1, tz: deviceTz(), title: '', category: category ?? INBOX, tags: [],
      status: '', at: '', deadline: '', remind: '', parent: parent ?? '', series: '', occurrence: '', note: '',
    };
  }

  // svelte-ignore state_referenced_locally
  const base: Item = item ?? blank();
  const initial = draftOf(app.model, base);
  let d = $state<Draft>(structuredClone(initial));
  const initialJson = JSON.stringify(initial);

  type Panel = 'time' | 'category' | 'tags' | 'more' | 'parent';
  let panel = $state<Panel | null>(null);
  /** The control that opened the panel: on a computer the panel stands next to it. */
  let trigger = $state<HTMLElement | null>(null);
  let asking = $state(false);
  let editingNote = $state(!base.note);
  let addingSub = $state(false);
  let sub = $state('');
  let query = $state('');
  /** The repeat is set by its interval and weekdays, not by a ready choice. */
  let customRule = $state(false);

  let card = $state<HTMLElement>();
  let titleEl = $state<HTMLInputElement>();
  let noteEl = $state<HTMLTextAreaElement>();
  let subEl = $state<HTMLInputElement>();
  let left = $state(0);
  let top = $state(0);

  const series = $derived(base.series ? m.seriesById.get(base.series) : undefined);
  const children = $derived(base.id ? (m.children.get(base.id) ?? []) : []);
  const project = $derived(d.parent ? m.byId.get(d.parent) : undefined);
  const canSub = $derived(!isNew && !work && !base.virtual && !d.parent);
  /** It can go into another task: not a repeat, and with no sub-tasks of its own (one level). */
  const canParent = $derived(!isNew && !work && !base.series && !children.length);
  const parents = $derived.by(() => {
    if (panel !== 'parent') return [];
    const q = query.trim().toLowerCase();
    const all = parentCandidates(m, base, app.today);
    return (q ? all.filter((x) => x.title.toLowerCase().includes(q)) : all).slice(0, 40);
  });
  const cats = $derived(m.categories.filter((c) => c.id !== WORK_CALENDAR && (!c.archived || c.id === d.category)));
  const found = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return q ? cats.filter((c) => c.name.toLowerCase().includes(q)) : cats;
  });
  const cat = $derived(m.categories.find((c) => c.id === d.category));
  const duration = $derived(!d.allDay && d.start && d.end ? blockMinutes(d.start, d.end) : 0);
  /** «Сегодня, 13:30–14:30», «пт, 25 декабря – 27 дек.», «Без даты». */
  const when = $derived.by(() => {
    if (!d.date) return 'Без даты';
    const day = fmtRelDay(d.date, app.today);
    if (d.allDay) return d.days > 1 ? `${day} – ${fmtShort(addDays(d.date, d.days - 1))}` : day;
    return d.start === d.end ? `${day}, ${d.start}` : `${day}, ${d.start}–${d.end}`;
  });
  /** The first date of the repeat: the series' own for its occurrence. */
  const ruleFrom = $derived(base.occurrence && series ? series.from : d.date || app.today);

  // Ready repeats, by the item's date: «Каждую неделю (пн)», «Каждый месяц (21-го)».
  const presets = $derived.by(() => {
    const from = d.date || app.today;
    const wd = weekday(from);
    const list: { key: string; label: string; rule: Rule | null }[] = [
      { key: 'none', label: 'Не повторяется', rule: null },
      { key: 'day', label: 'Каждый день', rule: { freq: 'DAILY', interval: 1, byday: [] } },
      { key: 'week', label: `Каждую неделю (${WEEKDAYS[wd]})`, rule: { freq: 'WEEKLY', interval: 1, byday: [wd] } },
      { key: 'workdays', label: 'По будням (пн–пт)', rule: { freq: 'WEEKLY', interval: 1, byday: [0, 1, 2, 3, 4] } },
      { key: 'month', label: `Каждый месяц (${Number(from.slice(8))}-го)`, rule: { freq: 'MONTHLY', interval: 1, byday: [] } },
      { key: 'year', label: `Каждый год (${fmtShort(from)})`, rule: { freq: 'YEARLY', interval: 1, byday: [] } },
    ];
    // A series stays a series: it ends with «Закончить повтор здесь».
    return series ? list.slice(1) : list;
  });
  const sameRule = (a: Rule | null, b: Rule | null): boolean => {
    if (!a || !b) return a === b;
    const days = (r: Rule) => (r.freq === 'WEEKLY' && !r.byday.length ? [weekday(ruleFrom)] : r.byday).join();
    return a.freq === b.freq && a.interval === b.interval && days(a) === days(b);
  };
  const presetKey = $derived(customRule ? 'custom' : (presets.find((p) => sameRule(p.rule, d.rule))?.key ?? 'custom'));

  // The new block in the day, or its chip in the all-day row, with the title as it is typed.
  $effect(() => {
    ui.ghost = isNew && d.date ? { date: d.date, start: d.start, end: d.end, allDay: d.allDay, days: d.days, title: d.title, category: d.category } : null;
  });
  onDestroy(() => {
    if (isNew) ui.ghost = null;
  });

  function anchorRect(): Rect | null {
    const g = isNew ? document.querySelector('.new-ghost') : null;
    return g ? g.getBoundingClientRect() : (anchor ?? null);
  }

  /** On a computer: to the right of the block, or to its left, or under it; inside the window. */
  function place() {
    if (!ui.wide || !card) return;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const r = anchorRect();
    const clampTop = (y: number) => Math.max(8, Math.min(y, innerHeight - h - 8));
    if (!r) {
      left = (innerWidth - w) / 2;
      top = clampTop((innerHeight - h) / 3);
    } else if (r.right + 10 + w <= innerWidth - 8) {
      left = r.right + 10;
      top = clampTop(r.top - 12);
    } else if (r.left - 10 - w >= 8) {
      left = r.left - 10 - w;
      top = clampTop(r.top - 12);
    } else {
      left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
      top = clampTop(r.bottom + 6);
    }
  }

  let closed = false;

  function changed(): boolean {
    return JSON.stringify(d) !== initialJson;
  }

  /** Save the changes: false while the card asks which occurrences of the series they are for. */
  function commit(): boolean {
    if (work) return true;
    if (!d.title.trim()) {
      if (isNew) return true;
      d.title = base.title;
    }
    if (isNew) {
      createFromDraft(d);
      return true;
    }
    if (!changed()) return true;
    if (needsScope(m, base, d)) {
      asking = true;
      return false;
    }
    saveDraft(base, d, 'one');
    return true;
  }

  /** Save and close; false when the card stays to ask about the series. */
  function finish(): boolean {
    if (closed) return true;
    panel = null;
    if (!commit()) return false;
    closed = true;
    ui.close();
    return true;
  }

  function choose(scope: 'one' | 'following') {
    saveDraft(base, d, scope);
    closed = true;
    ui.close();
  }

  /** Another item from this one (its project, a sub-item): this one is saved first. */
  function openOther(i: Item) {
    if (!commit()) return;
    closed = true;
    ui.openItem(i, anchor);
  }

  function open(p: Panel, e: MouseEvent) {
    if (panel === p) {
      panel = null;
      return;
    }
    trigger = e.currentTarget as HTMLElement;
    query = '';
    panel = p;
  }

  // Date and time.
  function setDate(v: string) {
    if (!v) {
      d.date = '';
      d.rule = null;
      return;
    }
    if (!d.date) d.allDay = true;
    d.date = v;
  }

  function setAllDay(v: boolean) {
    d.allDay = v;
    if (!v && !d.start) {
      d.start = '09:00';
      d.end = fromMin(9 * 60 + NEW_MIN);
    }
  }

  /** A new start keeps the length of the block. */
  function setStart(v: string) {
    if (!v) return;
    const len = d.start && d.end ? blockMinutes(d.start, d.end) : NEW_MIN;
    d.start = v;
    d.end = fromMin((toMin(v) + len) % 1440);
  }

  // Repeat.
  function setPreset(key: string) {
    if (key === 'custom') {
      customRule = true;
      if (!d.rule) d.rule = { freq: 'WEEKLY', interval: 1, byday: [weekday(d.date || app.today)] };
      return;
    }
    customRule = false;
    const p = presets.find((x) => x.key === key);
    d.rule = p?.rule ? structuredClone(p.rule) : null;
    if (!d.rule) d.until = '';
  }

  function setFreq(f: Freq) {
    if (!d.rule) return;
    d.rule = { freq: f, interval: d.rule.interval, byday: f === 'WEEKLY' ? (d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)]) : [] };
  }

  function toggleDay(i: number) {
    if (!d.rule) return;
    const days = d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)];
    const has = days.includes(i);
    if (has && days.length === 1) return;
    d.rule.byday = has ? days.filter((x) => x !== i) : [...days, i].sort((a, b) => a - b);
  }

  const units: { f: Freq; label: string }[] = [
    { f: 'DAILY', label: 'дн.' },
    { f: 'WEEKLY', label: 'нед.' },
    { f: 'MONTHLY', label: 'мес.' },
    { f: 'YEARLY', label: 'г.' },
  ];

  function pick(id: string) {
    d.category = id;
    panel = null;
  }

  function pickParent(id: string) {
    d.parent = id;
    panel = null;
  }

  // The note: checklist lines can be ticked right here; a tap on the text edits it.
  const noteLines = $derived(d.note.split('\n'));
  function toggleLine(n: number) {
    const lines = d.note.split('\n');
    const l = lines[n];
    lines[n] = l.startsWith('- [ ]') ? '- [x]' + l.slice(5) : '- [ ]' + l.slice(5);
    d.note = lines.join('\n');
  }

  async function editNote() {
    editingNote = true;
    await tick();
    grow();
    noteEl?.focus();
  }

  /** A new checklist line at the end of the note. */
  async function addCheck() {
    d.note = d.note.trim() ? `${d.note.replace(/\n+$/, '')}\n- [ ] ` : '- [ ] ';
    await editNote();
    noteEl?.setSelectionRange(d.note.length, d.note.length);
  }

  function grow() {
    if (!noteEl) return;
    noteEl.style.height = 'auto';
    noteEl.style.height = `${noteEl.scrollHeight}px`;
  }

  function addSub(e: SubmitEvent) {
    e.preventDefault();
    if (!sub.trim() || !base.id) return;
    addToList(sub, d.category, base.id);
    sub = '';
  }

  async function startSub() {
    panel = null;
    addingSub = true;
    await tick();
    subEl?.focus();
  }

  function duplicate() {
    panel = null;
    if (duplicateItem(base)) ui.flash('Копия создана');
  }

  function remove(e: MouseEvent) {
    closed = true;
    ui.close();
    askDelete(base, { x: e.clientX, y: e.clientY });
  }

  function finishSeries(e: MouseEvent) {
    closed = true;
    ui.close();
    ui.dialog = {
      text: 'Закончить повтор на этом экземпляре?',
      note: 'Следующих не будет, прошлые останутся.',
      at: { x: e.clientX, y: e.clientY },
      buttons: [{ label: 'Закончить', run: () => endSeries(base) }],
    };
  }

  /** A panel beside the control that opened it: under it, or over it without room below; inside the window. */
  function popover(el: HTMLElement, from: HTMLElement | null) {
    const set = () => {
      if (!from) return;
      const r = from.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const x = el.dataset.align === 'end' ? r.right - w : r.left;
      el.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
      el.style.top = `${r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return { destroy: () => ro.disconnect() };
  }

  function focusWide(el: HTMLElement) {
    if (ui.wide) el.focus();
  }

  let popEl = $state<HTMLElement>();

  onMount(() => {
    if (isNew) focusField(titleEl, (t) => (d.title = t));
    void tick().then(place);
    if (isNew && !ui.wide) {
      // The new block stays in sight above the card and the keyboard.
      const y = document.querySelector('.new-ghost')?.getBoundingClientRect().top ?? 0;
      if (y > innerHeight * 0.3) window.scrollBy({ top: y - innerHeight * 0.2, behavior: 'smooth' });
    }
    const ro = new ResizeObserver(place);
    ro.observe(card!);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (panel) panel = null;
      else if (asking) asking = false;
      else finish();
    };
    // On a computer a click outside closes the card and goes on: a click on another block opens it.
    // A click on free time only closes the card; one while the card asks about the series doesn't go anywhere.
    const down = (e: PointerEvent) => {
      if (!ui.wide || closed) return;
      const t = e.target as HTMLElement;
      if (card?.contains(t) || popEl?.contains(t) || t.closest('[aria-modal="true"]')) return;
      if (panel) {
        panel = null;
        if (card?.contains(trigger)) return;
      }
      if (!finish() || t.classList.contains('col') || (t.closest('[data-allday]') && !t.closest('.chip'))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const follow = () => isNew && place();
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', follow, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', follow, true);
    };
  });

  const ANSWERS = { accepted: 'Да', maybe: 'Возможно', invited: 'Без ответа' };
</script>

{#snippet timePanel()}
  <div class="rows">
    <div class="r">
      <span class="k">Дата</span>
      {#if d.date}
        <input type="date" value={d.date} onchange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
        {#if !series}<button class="x" aria-label="Без даты" title="Без даты" onclick={() => setDate('')}><Icon name="x" size={14} /></button>{/if}
      {:else}
        <button class="link" onclick={() => setDate(app.today)}>Добавить</button>
      {/if}
    </div>
    {#if d.date}
      <label class="r">
        <span class="k">Весь день</span>
        <input type="checkbox" class="toggle" checked={d.allDay} onchange={(e) => setAllDay(e.currentTarget.checked)} />
      </label>
      {#if d.allDay}
        <div class="r">
          <span class="k">Дней</span>
          <div class="stepper">
            <button onclick={() => (d.days = Math.max(1, d.days - 1))} aria-label="Меньше">−</button>
            <span class="num">{d.days}</span>
            <button onclick={() => (d.days = d.days + 1)} aria-label="Больше">+</button>
          </div>
        </div>
      {:else}
        <div class="r">
          <span class="k">Время</span>
          <input type="time" value={d.start} onchange={(e) => setStart(e.currentTarget.value)} aria-label="Начало" />
          <span class="dash">–</span>
          <input type="time" bind:value={d.end} aria-label="Конец" />
        </div>
        {#if duration}<div class="sub">{fmtDuration(duration)}{#if d.end < d.start}, до следующего дня{/if}</div>{/if}
        <div class="r">
          <span class="k">Встреча в</span>
          <input type="time" bind:value={d.at} />
          {#if d.at}<button class="x" aria-label="Без времени встречи" onclick={() => (d.at = '')}><Icon name="x" size={14} /></button>{/if}
        </div>
      {/if}
      <div class="r">
        <span class="k">Повтор</span>
        <select value={presetKey} onchange={(e) => setPreset(e.currentTarget.value)}>
          {#each presets as p (p.key)}<option value={p.key}>{p.label}</option>{/each}
          <option value="custom">Другой…</option>
        </select>
      </div>
      {#if d.rule && presetKey === 'custom'}
        <div class="r">
          <span class="k">Каждые</span>
          <div class="stepper">
            <button onclick={() => d.rule && (d.rule.interval = Math.max(1, d.rule.interval - 1))} aria-label="Реже">−</button>
            <span class="num">{d.rule.interval}</span>
            <button onclick={() => d.rule && (d.rule.interval = d.rule.interval + 1)} aria-label="Чаще">+</button>
          </div>
          <select value={d.rule.freq} onchange={(e) => setFreq(e.currentTarget.value as Freq)} aria-label="Единица">
            {#each units as u (u.f)}<option value={u.f}>{u.label}</option>{/each}
          </select>
        </div>
        {#if d.rule.freq === 'WEEKLY'}
          <div class="days">
            {#each WEEKDAYS as w, i (w)}
              <button class="wd" class:on={(d.rule.byday.length ? d.rule.byday : [weekday(ruleFrom)]).includes(i)} onclick={() => toggleDay(i)}>{w}</button>
            {/each}
          </div>
        {/if}
      {/if}
      {#if d.rule}
        <div class="r">
          <span class="k">Конец</span>
          <select value={d.until ? 'date' : 'never'} onchange={(e) => (d.until = e.currentTarget.value === 'date' ? addDays(d.date || app.today, 30) : '')}>
            <option value="never">Без конца</option>
            <option value="date">В дату</option>
          </select>
          {#if d.until}<input type="date" bind:value={d.until} aria-label="Последний день повтора" />{/if}
        </div>
        {#if presetKey === 'custom'}<div class="sub">{describeRule(d.rule, ruleFrom)}</div>{/if}
      {/if}
    {/if}
    <div class="r">
      <span class="k">Срок</span>
      {#if d.deadline}
        <input type="date" bind:value={d.deadline} />
        <button class="x" aria-label="Без срока" onclick={() => (d.deadline = '')}><Icon name="x" size={14} /></button>
      {:else}
        <button class="link" onclick={() => (d.deadline = d.date || app.today)}>Добавить</button>
      {/if}
    </div>
    <button class="btn primary done" onclick={() => (panel = null)}>Готово</button>
  </div>
{/snippet}

{#snippet categoryPanel()}
  <input
    class="search"
    placeholder="Найти категорию"
    bind:value={query}
    use:focusWide
    onkeydown={(e) => e.key === 'Enter' && found[0] && pick(found[0].id)} />
  <div class="opts">
    {#each found as c (c.id)}
      <button class="opt" onclick={() => pick(c.id)}>
        <span class="dot" style:--c={c.color}></span>
        <span class="name">{c.name}</span>
        {#if d.category === c.id}<Icon name="check" size={16} stroke={2.6} />{/if}
      </button>
    {/each}
  </div>
{/snippet}

{#snippet morePanel()}
  <div class="opts">
    <button class="opt" onclick={duplicate}><Icon name="copy" size={16} /><span class="name">Дублировать</span></button>
    {#if canSub}<button class="opt" onclick={startSub}><Icon name="plus" size={16} /><span class="name">Подзадача</span></button>{/if}
    {#if canParent && !d.parent}<button class="opt" onclick={() => ((query = ''), (panel = 'parent'))}><Icon name="sub" size={16} /><span class="name">Вложить в задачу…</span></button>{/if}
    {#if series}<button class="opt" onclick={finishSeries}><Icon name="repeat" size={16} /><span class="name">Закончить повтор здесь</span></button>{/if}
    <button class="opt danger" onclick={remove}><Icon name="trash" size={16} /><span class="name">Удалить</span></button>
  </div>
{/snippet}

{#snippet parentPanel()}
  <input
    class="search"
    placeholder="Найти задачу"
    bind:value={query}
    use:focusWide
    onkeydown={(e) => e.key === 'Enter' && parents[0] && pickParent(parents[0].id)} />
  <div class="opts">
    {#each parents as p (p.id)}
      <button class="opt" onclick={() => pickParent(p.id)}>
        <span class="dot" style:--c={colorOf(m, p.category)}></span>
        <span class="name">{p.title}</span>
        <span class="opt-meta">{p.date ? fmtShort(p.date) : categoryName(m, p.category)}</span>
      </button>
    {:else}
      <p class="none">Нет подходящих задач</p>
    {/each}
  </div>
{/snippet}

{#snippet panelBody()}
  {#if panel === 'time'}{@render timePanel()}{:else if panel === 'category'}{@render categoryPanel()}{:else if panel === 'tags'}<TagPicker selected={d.tags} onchange={(t) => (d.tags = t)} />{:else if panel === 'more'}{@render morePanel()}{:else if panel === 'parent'}{@render parentPanel()}{/if}
{/snippet}

{#if !ui.wide}<div class="overlay" role="presentation" onpointerdown={() => finish()}></div>{/if}

<div
  class="item-card"
  class:wide={ui.wide}
  bind:this={card}
  style:left={ui.wide ? `${left}px` : undefined}
  style:top={ui.wide ? `${top}px` : undefined}
  role="dialog"
  aria-label={isNew ? 'Новая запись' : d.title}>
  {#if panel && !ui.wide}
    <div class="phone-panel">
      <button class="back" onclick={() => (panel = null)}><Icon name="left" size={18} />Назад</button>
      {@render panelBody()}
    </div>
  {:else}
    <div class="head">
      {#if !isNew && !work}
        <button
          class="mark"
          class:on={d.status === 'done'}
          aria-label={d.status === 'done' ? 'Снять отметку' : 'Отметить сделанным'}
          title={d.status === 'done' ? 'Сделано' : 'Отметить сделанным'}
          onclick={() => (d.status = d.status === 'done' ? '' : 'done')}>
          {#if d.status === 'done'}<Icon name="check" size={12} stroke={3.2} />{/if}
        </button>
        <span class="sep"></span>
      {/if}
      {#if work}
        <span class="when static"><Icon name="calendar" size={16} />{when}</span>
      {:else}
        <button class="when" class:on={panel === 'time'} onclick={(e) => open('time', e)}>
          <Icon name="calendar" size={16} />{when}{#if d.rule}<Icon name="loop" size={14} stroke={2.4} />{/if}
        </button>
      {/if}
      {#if d.deadline && !work}
        <button class="deadline" title="Срок" onclick={(e) => open('time', e)}><Icon name="flag" size={14} />{fmtShort(d.deadline)}</button>
      {/if}
    </div>

    {#if work}
      <h3 class="title static">{d.title}</h3>
    {:else}
      <div class="title-row">
        <input
          class="title"
          bind:this={titleEl}
          bind:value={d.title}
          placeholder="Что сделать?"
          enterkeyhint="done"
          onkeydown={(e) => e.key === 'Enter' && finish()} />
        <button class="icon" title="Пункт чеклиста" aria-label="Пункт чеклиста" onclick={addCheck}><Icon name="list" size={18} /></button>
      </div>
    {/if}

    <div class="body">
      {#if work}
        {#if d.note}<p class="note-text">{d.note}</p>{/if}
        <p class="hint">
          Встреча из рабочего Google Календаря{#if base.work}, ответ: {ANSWERS[base.work]}{/if}{#if base.tz && base.start && base.tz !== deviceTz()}, {base.tz}{/if}.
          Изменить её можно только там.
        </p>
      {:else if editingNote}
        <textarea class="note" bind:this={noteEl} bind:value={d.note} rows="1" placeholder="Описание" oninput={grow}></textarea>
      {:else}
        <div class="noteview">
          {#each noteLines as l, n (n)}
            {#if l.startsWith('- [ ]') || l.startsWith('- [x]')}
              <div class="check">
                <button class="tick" class:on={l.startsWith('- [x]')} aria-label="Отметить пункт" onclick={() => toggleLine(n)}>
                  {#if l.startsWith('- [x]')}<Icon name="check" size={11} stroke={3} />{/if}
                </button>
                <button class="line" class:done={l.startsWith('- [x]')} onclick={editNote}>{l.slice(5).trim()}</button>
              </div>
            {:else if l.trim()}
              <button class="line" onclick={editNote}>{l}</button>
            {/if}
          {/each}
        </div>
      {/if}

      {#if canSub && (children.length || addingSub)}
        <div class="subs">
          {#each children as c (c.id)}
            <div class="check">
              <button class="tick" class:on={c.status === 'done'} aria-label="Отметить" onclick={() => setStatus(c, c.status === 'done' ? '' : 'done')}>
                {#if c.status === 'done'}<Icon name="check" size={11} stroke={3} />{/if}
              </button>
              <button class="line" class:done={c.status === 'done'} onclick={() => openOther(c)}>{c.title}</button>
              {#if c.date}<span class="muted">{fmtShort(c.date)}</span>{/if}
            </div>
          {/each}
          <form class="check" onsubmit={addSub}>
            <Icon name="plus" size={14} />
            <input class="sub-input" bind:this={subEl} bind:value={sub} placeholder="Подзадача" enterkeyhint="done" />
          </form>
        </div>
      {/if}

      {#if d.tags.length && !work}
        <div class="tags">
          {#each d.tags as t (t)}
            <button class="tag" title="Теги" onclick={(e) => open('tags', e)}>#{t}</button>
          {/each}
        </div>
      {/if}

      {#if project}
        <div class="project-row">
          <button class="project" title="Открыть задачу" onclick={() => project && openOther(project)}><Icon name="sub" size={15} />{project.title}</button>
          <button class="x" title="Достать из задачи" aria-label="Достать из задачи" onclick={() => (d.parent = '')}><Icon name="x" size={13} /></button>
        </div>
      {/if}
    </div>

    <div class="foot">
      {#if asking}
        <div class="ask">
          <span>Изменить повтор «{series?.title}»:</span>
          <div class="ask-btns">
            <button class="btn" onclick={() => choose('one')}>Только этот</button>
            <button class="btn primary" onclick={() => choose('following')}>Этот и следующие</button>
          </div>
        </div>
      {:else if work}
        <span class="cat static"><span class="dot" style:--c={cat?.color}></span>{cat?.name ?? d.category}</span>
      {:else}
        <button class="cat" class:on={panel === 'category'} onclick={(e) => open('category', e)}>
          <span class="dot" style:--c={cat?.color}></span>{cat?.name ?? d.category}<Icon name="down" size={14} />
        </button>
        <div class="foot-tools">
          <button class="icon" class:on={panel === 'tags'} aria-label="Теги" title="Теги" onclick={(e) => open('tags', e)}><Icon name="tag" size={18} /></button>
          {#if !isNew}
            <button class="icon" class:on={panel === 'more'} aria-label="Ещё" title="Ещё" onclick={(e) => open('more', e)}><Icon name="more" size={20} /></button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

{#if panel && ui.wide}
  {#key panel}
    <div class="pop {panel}" bind:this={popEl} data-align={panel === 'more' || panel === 'parent' || panel === 'tags' ? 'end' : 'start'} use:popover={trigger}>
      {@render panelBody()}
    </div>
  {/key}
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: rgba(0, 0, 0, 0.18);
    animation: fade 0.15s ease;
  }
  .item-card {
    position: fixed;
    z-index: 41;
    display: flex;
    flex-direction: column;
    border-radius: 16px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lg);
    color: var(--text);
  }
  .item-card.wide {
    width: 360px;
    max-height: calc(100vh - 16px);
    animation: pop 0.14s ease-out;
  }
  /* On the phone: across the bottom of the visible area, right above the keyboard when it is up. */
  .item-card:not(.wide) {
    left: 8px;
    right: 8px;
    top: calc(var(--vv-top, 0px) + var(--vv-height, 100dvh) - 8px - var(--safe-bottom));
    transform: translateY(-100%);
    max-height: calc(var(--vv-height, 100dvh) - var(--safe-top) - 60px);
    overflow-y: auto;
  }
  :global(html.kb) .item-card:not(.wide) {
    top: calc(var(--vv-top, 0px) + var(--vv-height, 100dvh) - 8px);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px 4px;
  }
  .mark {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid var(--text-3);
    display: grid;
    place-items: center;
    color: var(--on-accent);
  }
  .mark.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .sep {
    width: 1px;
    height: 16px;
    background: var(--line-strong);
  }
  .when {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 4px 6px;
    margin-left: -6px;
    border-radius: 8px;
    color: var(--accent);
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
  }
  .when.static {
    color: var(--text-2);
  }
  .when:not(.static):hover,
  .when.on {
    background: var(--accent-soft);
  }
  .deadline {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding: 3px 7px;
    border-radius: 7px;
    color: var(--warn);
    font-size: 13px;
    font-weight: 600;
  }
  .deadline:hover {
    background: var(--warn-soft);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px 0 12px;
  }
  .title {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    padding: 6px 0;
    color: var(--text);
    font: inherit;
    font-size: 19px;
    font-weight: 700;
  }
  .title::placeholder {
    color: var(--text-3);
  }
  h3.title {
    margin: 0;
    padding: 6px 12px 4px;
    overflow-wrap: anywhere;
  }
  .icon {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--text-3);
  }
  .icon:hover,
  .icon.on {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    overflow-y: auto;
    padding: 0 12px 8px;
  }
  .note {
    width: 100%;
    max-height: 260px;
    resize: none;
    border: none;
    outline: none;
    background: none;
    padding: 2px 0 4px;
    color: var(--text);
    font: inherit;
    font-size: 14.5px;
    line-height: 1.4;
  }
  .note::placeholder {
    color: var(--text-3);
  }
  .noteview {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .line {
    flex: 1;
    min-width: 0;
    padding: 2px 0;
    text-align: left;
    color: var(--text);
    font-size: 14.5px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .line.done {
    color: var(--text-3);
    text-decoration: line-through;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-3);
  }
  .tick {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 4px;
    border: 1.5px solid var(--text-3);
    display: grid;
    place-items: center;
    color: var(--on-accent);
  }
  .tick.on {
    background: var(--text-3);
    border-color: transparent;
  }
  .subs {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .sub-input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    padding: 4px 0;
    color: var(--text);
    font: inherit;
    font-size: 14.5px;
  }
  .muted {
    font-size: 12px;
  }
  .project {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    padding: 3px 8px 3px 6px;
    margin-left: -6px;
    border-radius: 7px;
    color: var(--text-2);
    font-size: 13.5px;
  }
  .project:hover {
    background: var(--surface-2);
  }
  .note-text {
    margin: 0;
    white-space: pre-wrap;
    font-size: 14px;
  }
  .hint {
    margin: 0;
    color: var(--text-2);
    font-size: 13px;
    line-height: 1.4;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px 8px 8px;
    border-top: 1px solid var(--line);
  }
  .cat {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 6px 8px;
    border-radius: 8px;
    color: var(--text);
    font-size: 14.5px;
  }
  .cat :global(svg) {
    color: var(--text-3);
  }
  .cat:not(.static):hover,
  .cat.on {
    background: var(--surface-2);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c, var(--text-3));
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    padding: 2px 4px;
    font-size: 14px;
    font-weight: 600;
  }
  .ask-btns {
    display: flex;
    gap: 6px;
  }
  .ask-btns .btn {
    flex: 1 1 auto;
    height: 36px;
    padding: 0 12px;
    font-size: 14px;
    white-space: nowrap;
  }

  /* Panels: over the card on a computer, in its place on the phone. */
  .pop {
    position: fixed;
    z-index: 42;
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    padding: 8px;
    border-radius: 14px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lg);
    animation: pop 0.12s ease-out;
  }
  .pop.time {
    width: 340px;
  }
  .pop.category {
    width: 260px;
  }
  .pop.more {
    width: 230px;
  }
  .pop.tags {
    width: 260px;
  }
  .foot-tools {
    display: flex;
    gap: 2px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding-top: 2px;
  }
  .tag {
    padding: 2px 8px;
    border-radius: 7px;
    background: var(--surface-2);
    color: var(--text-2);
    font-size: 13px;
    font-weight: 550;
  }
  .tag:hover {
    background: var(--surface-3);
    color: var(--text);
  }
  .pop.parent {
    width: 300px;
  }
  .opt-meta {
    flex: none;
    max-width: 90px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-3);
    font-size: 12.5px;
  }
  .opt .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .none {
    margin: 8px;
    color: var(--text-3);
    font-size: 14px;
  }
  .project-row {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .phone-panel {
    padding: 8px 10px 10px;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 6px;
    margin-bottom: 4px;
    color: var(--accent);
    font-size: 15px;
    font-weight: 600;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .r {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 4px;
  }
  .k {
    flex: 1 0 auto;
    font-size: 14.5px;
  }
  .r input[type='date'],
  .r input[type='time'],
  .r select {
    min-width: 0;
    height: 32px;
    padding: 0 8px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14px;
  }
  .dash {
    color: var(--text-3);
  }
  .sub {
    padding: 0 4px 4px;
    margin-top: -4px;
    text-align: right;
    color: var(--text-2);
    font-size: 12.5px;
  }
  .x {
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--text-3);
  }
  .x:hover {
    background: var(--surface-2);
  }
  .link {
    color: var(--accent);
    font-size: 14.5px;
    font-weight: 600;
  }
  .toggle {
    appearance: none;
    flex: none;
    position: relative;
    width: 38px;
    height: 22px;
    border-radius: 11px;
    background: var(--surface-3);
    transition: background 0.15s;
    cursor: pointer;
  }
  .toggle::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    transition: transform 0.15s;
  }
  .toggle:checked {
    background: var(--accent);
  }
  .toggle:checked::after {
    transform: translateX(16px);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .stepper button {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: var(--surface-2);
    font-size: 17px;
  }
  .stepper .num {
    min-width: 24px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .days {
    display: flex;
    gap: 3px;
    padding: 2px 4px 6px;
  }
  .wd {
    flex: 1;
    height: 30px;
    border-radius: 7px;
    background: var(--surface-2);
    font-size: 13px;
  }
  .wd.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .done {
    margin-top: 6px;
    height: 36px;
    font-size: 15px;
  }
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
  .opt .name {
    flex: 1;
    min-width: 0;
  }
  .opt :global(svg) {
    color: var(--text-2);
  }
  .opt.danger,
  .opt.danger :global(svg) {
    color: var(--neg);
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.98);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
