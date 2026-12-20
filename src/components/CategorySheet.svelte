<script lang="ts">
  // A category: name, colour, group, archive. A new one gets its id from the name, in Latin letters:
  // the id never changes afterwards, the name can.

  import { onMount } from 'svelte';
  import { focusField } from '../lib/keyboard';
  import { type Category } from '../lib/model';
  import { app } from '../lib/store.svelte';
  import { ui } from '../lib/ui.svelte';
  import Sheet from './Sheet.svelte';

  let { category }: { category: Category | null } = $props();

  // svelte-ignore state_referenced_locally
  const orig = category;
  let name = $state(orig?.name ?? '');
  let color = $state(orig?.color ?? '#64B5F6');
  let group = $state(orig?.group ?? '');
  let archived = $state(orig?.archived ?? false);
  let nameEl = $state<HTMLInputElement>();

  const PALETTE = [
    '#E57373', '#F06292', '#BA68C8', '#9575CD', '#7986CB', '#64B5F6', '#4FC3F7', '#4DD0E1',
    '#4DB6AC', '#81C784', '#AED581', '#D4E157', '#FFD54F', '#FFB74D', '#FF8A65', '#A1887F',
    '#90A4AE', '#BDBDBD',
  ];
  const groups = $derived([...new Set(app.model.categories.map((c) => c.group).filter(Boolean))]);

  onMount(() => {
    if (!orig) focusField(nameEl, (t) => (name = t));
  });

  const LAT: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
    о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g',
  };

  function slug(s: string): string {
    const base = [...s.toLowerCase()]
      .map((ch) => LAT[ch] ?? ch)
      .join('')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'category';
    let id = base;
    for (let n = 2; app.model.catById.has(id); n++) id = `${base}-${n}`;
    return id;
  }

  function guard(): boolean {
    const n = name.trim();
    if (!n) return true;
    if (!orig) {
      const row = { id: slug(n), name: n, color, group: group.trim(), status: archived ? 'archived' : 'active' };
      app.enqueue({ message: `Новая категория: ${n}`, changes: [{ t: 'category', kind: 'add', row }] });
      return true;
    }
    const changes: Record<string, string> = {};
    if (n !== orig.name) changes.name = n;
    if (color !== orig.color) changes.color = color;
    if (group.trim() !== orig.group) changes.group = group.trim();
    if (archived !== orig.archived) changes.status = archived ? 'archived' : 'active';
    if (Object.keys(changes).length)
      app.enqueue({ message: `Категория: ${n}`, changes: [{ t: 'category', kind: 'edit', id: orig.id, changes }] });
    return true;
  }
</script>

<Sheet title={orig ? 'Категория' : 'Новая категория'} onclose={() => ui.close()} {guard}>
  <input class="title" bind:this={nameEl} bind:value={name} placeholder="Название" enterkeyhint="done" />

  <div class="label">Цвет</div>
  <div class="palette">
    {#each PALETTE as c (c)}
      <button class="sw" class:on={color.toUpperCase() === c} style:background={c} aria-label={c} onclick={() => (color = c)}></button>
    {/each}
    {#if !PALETTE.includes(color.toUpperCase())}
      <button class="sw on" style:background={color} aria-label={color}></button>
    {/if}
  </div>

  <div class="label">Группа</div>
  <input class="field" bind:value={group} placeholder="Без группы" />
  {#if groups.length}
    <div class="groups">
      {#each groups as g (g)}
        <button class="chip" class:on={group === g} onclick={() => (group = group === g ? '' : g)}>{g}</button>
      {/each}
    </div>
  {/if}

  {#if orig}
    <label class="arch card">
      <span>В архиве</span>
      <input type="checkbox" bind:checked={archived} />
    </label>
    <p class="hint">Архивная категория не предлагается для новых записей, её история остаётся. Id: {orig.id}</p>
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
    padding: 6px 2px 14px;
  }
  .palette {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 18px;
  }
  .sw {
    width: 36px;
    height: 36px;
    border-radius: 50%;
  }
  .sw.on {
    box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--text);
  }
  .groups {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
  .arch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 22px;
    padding: 14px;
  }
  .arch input {
    width: 22px;
    height: 22px;
    accent-color: var(--accent);
  }
  .hint {
    font-size: 13px;
    color: var(--text-2);
    margin: 8px 4px;
  }
</style>
