<script lang="ts">
  // A tag: a new name for it everywhere, or off every item and repeat. A name another tag already has merges the two.

  import { retag } from '../lib/actions';
  import { normTag } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/store.svelte';
  import { plural } from '../lib/time';
  import { ui } from '../lib/ui.svelte';
  import Sheet from './Sheet.svelte';

  let { tag }: { tag: string } = $props();

  // svelte-ignore state_referenced_locally
  const orig = tag;
  let name = $state(orig);
  const e = $derived(app.model.tagged.get(orig));
  const next = $derived(normTag(name));
  const merges = $derived(!!next && next !== orig && app.model.tagged.has(next));
  const onPage = () => router.path === '/cat' && router.params.tag === orig;

  function guard(): boolean {
    if (!next || next === orig) return true;
    retag(orig, next);
    if (onPage()) router.replace('/cat', { tag: next });
    return true;
  }

  function remove(ev: MouseEvent) {
    ui.dialog = {
      text: `Убрать тег #${orig} у всех записей?`,
      note: 'Записи останутся, пропадёт только тег.',
      at: { x: ev.clientX, y: ev.clientY },
      buttons: [
        {
          label: 'Убрать',
          danger: true,
          run: () => {
            retag(orig, '');
            ui.close();
            if (onPage()) router.back(ui.wide ? '#/cat?l=inbox' : '#/cats');
          },
        },
      ],
    };
  }
</script>

<Sheet title="Тег" onclose={() => ui.close()} {guard}>
  <div class="name">
    <span class="hash">#</span>
    <input class="title" bind:value={name} placeholder="название-тега" enterkeyhint="done" />
  </div>
  {#if e}
    <p class="hint">
      Стоит у {e.items.length} {plural(e.items.length, ['записи', 'записей', 'записей'])}{#if e.series.length}
        и {e.series.length} {plural(e.series.length, ['повтора', 'повторов', 'повторов'])}{/if}. Новое имя заменит тег везде.
      {#if next && next !== name.trim()}Запишется так: #{next}.{/if}
      {#if merges}Тег #{next} уже есть: два тега станут одним.{/if}
    </p>
  {/if}
  <button class="btn danger wide" onclick={remove}>Убрать тег у всех записей</button>
</Sheet>

<style>
  .name {
    display: flex;
    align-items: baseline;
    gap: 2px;
    padding: 6px 2px 10px;
  }
  .hash {
    color: var(--text-3);
    font-size: 22px;
    font-weight: 700;
  }
  .title {
    flex: 1;
    min-width: 0;
    border: none;
    background: none;
    outline: none;
    color: var(--text);
    font: inherit;
    font-size: 22px;
    font-weight: 700;
  }
  .hint {
    margin: 0 4px 18px;
    color: var(--text-2);
    font-size: 13.5px;
    line-height: 1.45;
  }
</style>
