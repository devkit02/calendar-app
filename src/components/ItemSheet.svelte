<script lang="ts">
  // An item: all its fields in one sheet. Changes are saved when the sheet closes, by any of its ways.
  // A changed occurrence of a series asks first whether the change is for this occurrence only or for the
  // following ones too. A new item with an empty title is not saved.

  import { onMount } from 'svelte';
  import {
    addToList,
    blockMinutes,
    createFromDraft,
    deleteItem,
    draftOf,
    endSeries,
    needsScope,
    saveDraft,
    setStatus,
    type Draft,
    type Slot,
  } from '../lib/actions';
  import { focusField } from '../lib/keyboard';
  import { INBOX, WORK_CALENDAR, type Item, type Status } from '../lib/model';
  import { describeRule, type Freq } from '../lib/rrule';
  import { app } from '../lib/store.svelte';
  import { addDays, deviceTz, fmtDuration, fmtWeekdayDay, fromMin, instant, toMin, weekday, WEEKDAYS } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let { item, slot, category, parent }: { item?: Item; slot?: Slot; category?: string; parent?: string } = $props();

  const m = $derived(app.model);
  // svelte-ignore state_referenced_locally
  const isNew = !item;

  function blank(): Item {
    const s = slot ?? { date: '', start: '', end: '' };
    return {
      id: '', date: s.date, start: s.start, end: s.end, days: 1, tz: deviceTz(), title: '', category: category ?? INBOX,
      status: '', plan: '', moved: 0, at: '', deadline: '', remind: '', parent: parent ?? '', series: '', occurrence: '', note: '',
    };
  }

  // svelte-ignore state_referenced_locally
  const base: Item = item ?? blank();
  const initial = draftOf(app.model, base);
  // A new block in time that has begun is a fact: it starts as done.
  if (isNew && base.date && base.start && instant(base.date, base.start, base.tz) <= app.now) initial.status = 'done';
  let d = $state<Draft>(structuredClone(initial));
  const initialJson = JSON.stringify(initial);

  let view = $state<'main' | 'rule'>('main');
  let asking = $state(false);
  let editingNote = $state(!base.note);
  let sub = $state('');
  let titleEl = $state<HTMLInputElement>();

  const series = $derived(base.series ? m.seriesById.get(base.series) : undefined);
  const children = $derived(base.id ? (m.children.get(base.id) ?? []) : []);
  const project = $derived(d.parent ? m.byId.get(d.parent) : undefined);
  const categories = $derived(m.categories.filter((c) => c.id !== WORK_CALENDAR && (!c.archived || c.id === d.category)));
  const duration = $derived(!d.allDay && d.start && d.end ? blockMinutes(d.start, d.end) : 0);
  const sheetTitle = $derived(isNew ? 'Новая запись' : d.date ? fmtWeekdayDay(d.date, app.today) : 'Без даты');

  onMount(() => {
    if (isNew) focusField(titleEl, (t) => (d.title = t));
  });

  function changed(): boolean {
    return JSON.stringify(d) !== initialJson;
  }

  /** Before the sheet closes: save, or ask about the series first. */
  function guard(): boolean {
    if (view !== 'main') {
      view = 'main';
      return false;
    }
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

  /** Another item from this one (its project, a sub-item): this one is saved first. */
  function openOther(i: Item) {
    if (guard()) ui.openItem(i);
  }

  function choose(scope: 'one' | 'following') {
    saveDraft(base, d, scope);
    ui.close();
  }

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
      d.end = '10:00';
    }
  }

  /** A new start keeps the length of the block. */
  function setStart(v: string) {
    if (!v) return;
    const len = d.start && d.end ? blockMinutes(d.start, d.end) : 60;
    d.start = v;
    d.end = fromMin(toMin(v) + len);
  }

  function setStatusDraft(s: Status) {
    d.status = d.status === s ? '' : s;
  }

  function setFreq(f: Freq | null) {
    if (!f) {
      d.rule = null;
      return;
    }
    const from = d.date || app.today;
    d.rule = { freq: f, interval: d.rule?.freq === f ? d.rule.interval : 1, byday: f === 'WEEKLY' ? (d.rule?.byday.length ? d.rule.byday : [weekday(from)]) : [] };
  }

  function toggleDay(i: number) {
    if (!d.rule) return;
    const has = d.rule.byday.includes(i);
    if (has && d.rule.byday.length === 1) return;
    d.rule.byday = has ? d.rule.byday.filter((x) => x !== i) : [...d.rule.byday, i].sort((a, b) => a - b);
  }

  // The note: checklist lines can be ticked right here.
  const noteLines = $derived(d.note.split('\n'));
  function toggleLine(n: number) {
    const lines = d.note.split('\n');
    const l = lines[n];
    lines[n] = l.startsWith('- [ ]') ? '- [x]' + l.slice(5) : '- [ ]' + l.slice(5);
    d.note = lines.join('\n');
  }

  function addSub(e: SubmitEvent) {
    e.preventDefault();
    if (!sub.trim() || !base.id) return;
    addToList(sub, d.category, base.id);
    sub = '';
  }

  function remove() {
    if (series) {
      if (!confirm('Убрать этот экземпляр повтора? Остальные останутся.')) return;
    } else if (!confirm('Удалить запись совсем? Если она была в плане и не случилась, лучше отметить «Не было».')) return;
    deleteItem(base);
    ui.close();
  }

  function finishSeries() {
    if (!confirm('Закончить повтор на этом экземпляре? Следующих не будет, прошлые останутся.')) return;
    endSeries(base);
    ui.close();
  }

  const freqs: { f: Freq | null; label: string }[] = [
    { f: null, label: 'Не повторяется' },
    { f: 'DAILY', label: 'Каждый день' },
    { f: 'WEEKLY', label: 'Каждую неделю' },
    { f: 'MONTHLY', label: 'Каждый месяц' },
    { f: 'YEARLY', label: 'Каждый год' },
  ];
  const unit: Record<Freq, string> = { DAILY: 'дн.', WEEKLY: 'нед.', MONTHLY: 'мес.', YEARLY: 'г.' };
</script>

{#snippet ask()}
  <div class="ask">
    <p>Изменить повтор «{series?.title}»:</p>
    <div class="ask-btns">
      <button class="btn" onclick={() => choose('one')}>Только этот</button>
      <button class="btn primary" onclick={() => choose('following')}>Этот и следующие</button>
    </div>
  </div>
{/snippet}

<Sheet title={view === 'rule' ? 'Повтор' : sheetTitle} onclose={() => ui.close()} {guard} {view} footer={asking ? ask : undefined}>
  {#if view === 'main'}
    <input
      class="title"
      bind:this={titleEl}
      bind:value={d.title}
      placeholder="Название"
      enterkeyhint="done"
      onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />

    {#if !isNew || d.date}
      <div class="seg" role="group" aria-label="Статус">
        <button class:on={d.status === 'done'} onclick={() => setStatusDraft('done')}><Icon name="check" size={16} stroke={2.6} />Сделано</button>
        {#if d.date}
          <button class:on={d.status === 'skipped'} onclick={() => setStatusDraft('skipped')}><Icon name="skip" size={16} />Не было</button>
        {/if}
      </div>
    {/if}

    <div class="cats">
      {#each categories as c (c.id)}
        <button class="cat" class:on={d.category === c.id} style:--c={c.color} onclick={() => (d.category = c.id)}>
          <span class="dot"></span>{c.name}
        </button>
      {/each}
    </div>

    <div class="card group">
      <div class="row">
        <Icon name="calendar" size={19} />
        <span class="name">Дата</span>
        {#if d.date}
          <input class="inline" type="date" value={d.date} onchange={(e) => setDate(e.currentTarget.value)} />
          {#if !series}<button class="clear" aria-label="Без даты" onclick={() => setDate('')}><Icon name="x" size={14} /></button>{/if}
        {:else}
          <button class="link" onclick={() => setDate(app.today)}>Добавить</button>
        {/if}
      </div>
      {#if d.date}
        <label class="row">
          <Icon name="clock" size={19} />
          <span class="name">Весь день</span>
          <input type="checkbox" class="switch" checked={d.allDay} onchange={(e) => setAllDay(e.currentTarget.checked)} />
        </label>
        {#if d.allDay}
          <div class="row">
            <span class="ic"></span>
            <span class="name">Дней</span>
            <div class="stepper">
              <button onclick={() => (d.days = Math.max(1, d.days - 1))} aria-label="Меньше">−</button>
              <span class="num">{d.days}</span>
              <button onclick={() => (d.days = d.days + 1)} aria-label="Больше">+</button>
            </div>
          </div>
        {:else}
          <div class="row">
            <span class="ic"></span>
            <span class="name">Начало</span>
            <input class="inline" type="time" value={d.start} onchange={(e) => setStart(e.currentTarget.value)} />
          </div>
          <div class="row">
            <span class="ic"></span>
            <span class="name">Конец{#if duration}<span class="dur">{fmtDuration(duration)}{#if d.end < d.start}, до следующего дня{/if}</span>{/if}</span>
            <input class="inline" type="time" bind:value={d.end} />
          </div>
          <div class="row">
            <span class="ic"></span>
            <span class="name">Встреча в</span>
            <input class="inline" type="time" bind:value={d.at} />
            {#if d.at}<button class="clear" aria-label="Убрать время встречи" onclick={() => (d.at = '')}><Icon name="x" size={14} /></button>{/if}
          </div>
        {/if}
        <button class="row nav" onclick={() => (view = 'rule')}>
          <Icon name="repeat" size={19} />
          <span class="name">Повтор</span>
          <span class="value">{d.rule ? describeRule(d.rule, base.occurrence && series ? series.from : d.date) : 'нет'}</span>
          <Icon name="right" size={16} />
        </button>
      {/if}
      <div class="row">
        <Icon name="flag" size={19} />
        <span class="name">Срок</span>
        {#if d.deadline}
          <input class="inline" type="date" bind:value={d.deadline} />
          <button class="clear" aria-label="Без срока" onclick={() => (d.deadline = '')}><Icon name="x" size={14} /></button>
        {:else}
          <button class="link" onclick={() => (d.deadline = d.date || app.today)}>Добавить</button>
        {/if}
      </div>
      <label class="row">
        <Icon name="bell" size={19} />
        <span class="name">Напомнить</span>
        <input class="inline wide" bind:value={d.remind} placeholder={d.allDay ? '09:00; 1d 09:00' : '30m; 1h; 1d'} autocapitalize="off" spellcheck="false" />
      </label>
    </div>
    {#if d.remind}<p class="note-hint">Напоминания пока не отправляются: они записываются, а присылать их приложение научится позже.</p>{/if}

    {#if !isNew && (base.plan || base.moved || series)}
      <div class="facts">
        {#if base.plan === 'none'}<span>Вне плана</span>{:else if base.plan}<span>По плану {base.plan.replace('-', '–')}</span>{/if}
        {#if base.moved}<span>Откладывалось: {base.moved}</span>{/if}
        {#if series}<span>Повтор с {series.from}{#if series.until}, до {series.until}{/if}</span>{/if}
      </div>
    {/if}

    {#if project}
      <button class="card row nav project" onclick={() => project && openOther(project)}>
        <Icon name="folder" size={19} />
        <span class="name">Проект</span>
        <span class="value">{project.title}</span>
        <Icon name="right" size={16} />
      </button>
    {/if}

    {#if !isNew && !base.virtual && !base.parent}
      <div class="section-title">Подпункты{#if children.length} · {children.filter((c) => c.status === 'done').length}/{children.length}{/if}</div>
      <div class="card group">
        {#each children as c (c.id)}
          <div class="row child">
            <button class="tick" class:on={c.status === 'done'} aria-label="Отметить" onclick={() => setStatus(c, c.status === 'done' ? '' : 'done')}>
              {#if c.status === 'done'}<Icon name="check" size={12} stroke={3} />{/if}
            </button>
            <button class="child-title" class:done={c.status === 'done'} onclick={() => openOther(c)}>{c.title}</button>
            {#if c.date}<span class="muted small">{c.date.slice(5)}</span>{/if}
          </div>
        {/each}
        <form class="row" onsubmit={addSub}>
          <Icon name="plus" size={18} />
          <input class="inline wide" bind:value={sub} placeholder="Подпункт" enterkeyhint="done" />
        </form>
      </div>
    {/if}

    <div class="section-title">
      Описание
      {#if d.note && !editingNote}<button class="link small" onclick={() => (editingNote = true)}>Изменить</button>{/if}
    </div>
    {#if editingNote}
      <textarea class="field note" bind:value={d.note} rows="5" placeholder="Описание. Чеклист — строками «- [ ] пункт»"></textarea>
    {:else}
      <div class="card noteview">
        {#each noteLines as l, n (n)}
          {#if l.startsWith('- [ ]') || l.startsWith('- [x]')}
            <button class="check" onclick={() => toggleLine(n)}>
              <span class="tick" class:on={l.startsWith('- [x]')}>{#if l.startsWith('- [x]')}<Icon name="check" size={12} stroke={3} />{/if}</span>
              <span class:done={l.startsWith('- [x]')}>{l.slice(5).trim()}</span>
            </button>
          {:else if l.trim()}
            <p>{l}</p>
          {/if}
        {/each}
      </div>
    {/if}

    {#if !isNew}
      <div class="danger">
        <button class="btn danger wide" onclick={remove}><Icon name="trash" size={18} />{series ? 'Убрать этот экземпляр' : 'Удалить'}</button>
      </div>
    {/if}
  {:else}
    <div class="card group">
      {#each freqs as o (o.label)}
        {#if o.f || !series}
          <button class="row nav" onclick={() => setFreq(o.f)}>
            <span class="name">{o.label}</span>
            {#if (d.rule?.freq ?? null) === o.f}<Icon name="check" size={18} stroke={2.6} />{/if}
          </button>
        {/if}
      {/each}
    </div>
    {#if d.rule}
      <div class="card group">
        <div class="row">
          <span class="name">Интервал</span>
          <div class="stepper">
            <button onclick={() => d.rule && (d.rule.interval = Math.max(1, d.rule.interval - 1))} aria-label="Меньше">−</button>
            <span class="num">{d.rule.interval} {unit[d.rule.freq]}</span>
            <button onclick={() => d.rule && (d.rule.interval = d.rule.interval + 1)} aria-label="Больше">+</button>
          </div>
        </div>
        {#if d.rule.freq === 'WEEKLY'}
          <div class="row days">
            {#each WEEKDAYS as w, i (w)}
              <button class="wd" class:on={d.rule.byday.includes(i)} onclick={() => toggleDay(i)}>{w}</button>
            {/each}
          </div>
        {/if}
        <div class="row">
          <span class="name">До</span>
          {#if d.until}
            <input class="inline" type="date" bind:value={d.until} />
            <button class="clear" aria-label="Без конца" onclick={() => (d.until = '')}><Icon name="x" size={14} /></button>
          {:else}
            <button class="link" onclick={() => (d.until = addDays(d.date || app.today, 30))}>Без конца</button>
          {/if}
        </div>
      </div>
      <p class="note-hint">{describeRule(d.rule, base.occurrence && series ? series.from : d.date || app.today)}</p>
    {/if}
    {#if series && !isNew}
      <button class="btn wide" onclick={finishSeries}>Закончить повтор на этом экземпляре</button>
    {/if}
    <button class="btn primary wide done-btn" onclick={() => (view = 'main')}>Готово</button>
  {/if}
</Sheet>

<style>
  .title {
    width: 100%;
    border: none;
    background: none;
    outline: none;
    font-size: 22px;
    font-weight: 700;
    padding: 6px 2px 10px;
  }
  .seg {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }
  .seg button {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 40px;
    border-radius: 12px;
    background: var(--surface-2);
    font-weight: 600;
    font-size: 15px;
    color: var(--text-2);
  }
  .seg button.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .cats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 14px;
  }
  .cat {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 4px 11px 4px 9px;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 14px;
  }
  .cat .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
  }
  .cat.on {
    background: color-mix(in srgb, var(--c) 45%, var(--surface));
    font-weight: 650;
    box-shadow: inset 0 0 0 1.5px var(--c);
  }
  .group {
    overflow: hidden;
    margin-bottom: 8px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 6px 14px;
    border-bottom: 1px solid var(--line);
    color: var(--text);
    text-align: left;
  }
  .row:last-child {
    border-bottom: none;
  }
  .row :global(svg) {
    color: var(--text-2);
    flex: none;
  }
  .ic {
    width: 19px;
    flex: none;
  }
  .name {
    flex: 1;
    font-size: 16px;
  }
  .value {
    color: var(--text-2);
    font-size: 15px;
    max-width: 55%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .inline {
    border: none;
    background: var(--surface-2);
    border-radius: 8px;
    padding: 6px 8px;
    min-height: 34px;
    font-size: 16px;
    outline: none;
  }
  .inline.wide {
    flex: 1;
    min-width: 0;
  }
  .clear {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--surface-3);
    color: var(--text-2);
    flex: none;
  }
  .link {
    color: var(--accent);
    font-weight: 600;
  }
  .link.small {
    font-size: 13px;
    text-transform: none;
    letter-spacing: 0;
    margin-left: 8px;
  }
  .small {
    font-size: 13px;
  }
  .dur {
    display: block;
    font-size: 13px;
    color: var(--text-2);
  }
  .switch {
    width: 22px;
    height: 22px;
    accent-color: var(--accent);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper button {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--surface-2);
    font-size: 20px;
    font-weight: 600;
  }
  .stepper .num {
    min-width: 54px;
    text-align: center;
    font-weight: 600;
  }
  .note-hint {
    margin: 4px 4px 10px;
    font-size: 13px;
    color: var(--text-2);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 6px 0 4px;
  }
  .facts span {
    font-size: 13px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text-2);
  }
  .project {
    margin: 10px 0 0;
    border-bottom: none;
  }
  .child {
    gap: 12px;
  }
  .child-title {
    flex: 1;
    text-align: left;
    font-size: 15.5px;
  }
  .done {
    text-decoration: line-through;
    color: var(--text-3);
  }
  .tick {
    width: 20px;
    height: 20px;
    flex: none;
    border-radius: 50%;
    border: 1.8px solid var(--line-strong);
    display: grid;
    place-items: center;
    color: var(--on-accent);
  }
  .tick.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .note {
    resize: vertical;
    font-size: 16px;
    line-height: 1.45;
  }
  .noteview {
    padding: 6px 14px;
  }
  .noteview p {
    margin: 8px 0;
    white-space: pre-wrap;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    text-align: left;
    padding: 8px 0;
    font-size: 15.5px;
  }
  .danger {
    margin-top: 28px;
  }
  .days {
    justify-content: space-between;
  }
  .wd {
    width: 38px;
    height: 34px;
    border-radius: 10px;
    background: var(--surface-2);
    font-size: 14px;
    font-weight: 600;
  }
  .wd.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .done-btn {
    margin-top: 16px;
  }
  .btn.wide + .btn.wide {
    margin-top: 8px;
  }
  .ask p {
    margin: 0 0 8px;
    font-weight: 600;
  }
  .ask-btns {
    display: flex;
    gap: 8px;
  }
  .ask-btns .btn {
    flex: 1;
  }
</style>
