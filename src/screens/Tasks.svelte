<script lang="ts">
  // Tasks. On a computer: the lists on the left, the chosen list on the right (the inbox when none is chosen).
  // On the phone: the lists are the screen, a list opens as its own screen; the «+» of the lists adds to the inbox.
  // Addresses: #/cats — the lists; #/cat?l=review — a smart list; #/cat?id=maintenance — a category; #/cat?tag=диплом — a tag.

  import AddFab from '../components/AddFab.svelte';
  import Header from '../components/Header.svelte';
  import TaskList from '../components/TaskList.svelte';
  import TaskNav from '../components/TaskNav.svelte';
  import { SMART, type ListRef, type SmartId } from '../lib/lists';
  import { INBOX } from '../lib/model';
  import { router } from '../lib/router.svelte';
  import { ui } from '../lib/ui.svelte';

  const chosen = $derived.by((): ListRef | null => {
    if (router.path !== '/cat') return null;
    const l = router.params.l as SmartId | undefined;
    if (l && SMART.some((s) => s.id === l)) return { smart: l };
    if (router.params.id) return { cat: router.params.id };
    if (router.params.tag) return { tag: router.params.tag };
    return null;
  });
  const list = $derived<ListRef | null>(chosen ?? (ui.wide ? { smart: 'inbox' } : null));
  const listKey = $derived(list ? JSON.stringify(list) : '');
</script>

{#if ui.wide}
  <div class="split">
    <aside class="side">
      <div class="side-title titlebar">Задачи</div>
      <TaskNav current={list} />
    </aside>
    <section class="main">
      {#key listKey}
        {#if list}<TaskList {list} />{/if}
      {/key}
    </section>
  </div>
{:else if list}
  {#key listKey}<TaskList {list} />{/key}
{:else}
  <Header title="Задачи" />
  <div class="phone">
    <TaskNav current={null} />
  </div>
  <AddFab category={INBOX} label="Добавить в инбокс" />
{/if}

<style>
  .split {
    display: flex;
    height: 100dvh;
  }
  .side {
    flex: none;
    width: 264px;
    overflow-y: auto;
    padding: 18px 10px 24px;
    background: var(--bg);
    border-right: 1px solid var(--line);
  }
  .side-title {
    padding: 0 10px 12px;
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }
  .main {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    background: var(--surface);
  }
  .phone {
    padding: 0 10px 24px;
  }
</style>
