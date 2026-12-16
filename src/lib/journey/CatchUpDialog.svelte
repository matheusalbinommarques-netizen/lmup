<script lang="ts">
  // "Arrumar o que ficou" (Fase 5, lote 5A): a pessoa marca, o app move. Nada
  // vem marcado, e cada ação se desfaz inteira.
  import { tick } from 'svelte';
  import type { Leftover } from '$services/comeback';
  import { catchUp, undoCatchUp, type CatchUpAction } from '$services/catchUp';
  import { dayLabel, minutesLabel } from '$services/capture';
  import { countLabel } from '$lib/plural';
  import type { HeroProject } from '$services/db';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import { guardUpdates } from './guardUpdates';
  import { newPlanId } from './planUndo';
  let {
    open = $bindable(false),
    tasks,
    dates,
    projects,
    today,
  }: {
    open?: boolean;
    tasks: Leftover[];
    dates: Leftover[];
    projects: HeroProject[];
    today: string;
  } = $props();
  const uid = $props.id();
  let marked = $state<string[]>([]),
    changes = $state<string[]>([]),
    status = $state(''),
    error = $state(''),
    busy = $state(false),
    summary = $state<HTMLElement>();
  guardUpdates(() => busy || (open && marked.length > 0));
  $effect(() => {
    if (!open) return;
    marked = [];
    changes = [];
    status = error = '';
  });
  const groups = $derived(
    [
      {
        key: 'tasks',
        title: 'Atividades de antes',
        hint: 'Algum dia e Sem dia guardam a atividade fora do plano.',
        items: tasks,
      },
      {
        key: 'dates',
        title: 'Datas passadas de repetições',
        hint: 'Dispensar resolve só estas datas; a repetição continua.',
        items: dates,
      },
    ].filter((group) => group.items.length),
  );
  const picked = (items: Leftover[]) =>
    items.filter((item) => marked.includes(item.row.id));
  function facts({ row, task, since }: Leftover) {
    const deadline = task.deadline?.slice(0, 10);
    return [
      `de ${dayLabel(since, today).toLocaleLowerCase('pt-BR')}`,
      row.estimatedMinutes ? minutesLabel(row.estimatedMinutes) : '',
      task.projectId
        ? (projects.find((item) => item.id === task.projectId)?.name ?? '')
        : '',
      deadline
        ? `prazo ${dayLabel(deadline, today).toLocaleLowerCase('pt-BR')}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const done: Record<CatchUpAction, [string, string]> = {
    someday: ['foi para Algum dia', 'foram para Algum dia'],
    inbox: ['está em Sem dia', 'estão em Sem dia'],
    archive: ['foi arquivada', 'foram arquivadas'],
    dismiss: ['foi dispensada', 'foram dispensadas'],
  };
  async function settle() {
    await tick();
    summary?.focus();
  }
  async function apply(items: Leftover[], action: CatchUpAction) {
    if (busy || !items.length) return;
    busy = true;
    error = '';
    const id = newPlanId();
    try {
      await catchUp(
        items.map((item) => item.row),
        action,
        id,
      );
      changes = [...changes, id];
      marked = marked.filter(
        (row) => !items.some((item) => item.row.id === row),
      );
      const [one, many] = done[action];
      status =
        items.length === 1
          ? `“${items[0].row.title}” ${one}.`
          : `${items.length} ${many}.`;
      await settle();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Nada foi mudado.';
    } finally {
      busy = false;
    }
  }
  async function undo() {
    const last = changes.at(-1);
    if (!last || busy) return;
    busy = true;
    error = '';
    try {
      await undoCatchUp(last);
      status = 'Mudança desfeita.';
    } catch (cause) {
      status = '';
      error =
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.';
    } finally {
      changes = changes.slice(0, -1);
      busy = false;
      await settle();
    }
  }
</script>

<Dialog bind:open side title="Arrumar o que ficou" dismissible={!busy}>
  <div class="catch-summary" tabindex="-1" bind:this={summary}>
    <p role="status">
      {status ||
        (groups.length
          ? 'Marque o que não cabe agora. O que você não marcar continua no Hoje.'
          : '')}
    </p>
    {#if changes.length}<Button
        size="s"
        variant="secondary"
        disabled={busy}
        onclick={undo}>Desfazer</Button
      >{/if}
    {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  </div>
  {#if !groups.length}<p>Nada de dias passados esperando decisão.</p>{/if}
  {#each groups as group (group.key)}
    {@const chosen = picked(group.items)}
    {@const all = chosen.length === group.items.length}
    <section aria-labelledby={`${uid}-${group.key}`}>
      <header>
        <h3 id={`${uid}-${group.key}`}>
          {group.title} <small>({group.items.length})</small>
        </h3>
        {#if group.items.length > 1}<Button
            variant="quiet"
            size="s"
            disabled={busy}
            aria-label={`${all ? 'Desmarcar' : 'Marcar'} todas: ${group.title}`}
            onclick={() => {
              const ids = group.items.map((item) => item.row.id);
              marked = marked.filter((id) => !ids.includes(id));
              if (!all) marked = [...marked, ...ids];
            }}>{all ? 'Desmarcar todas' : 'Marcar todas'}</Button
          >{/if}
      </header>
      <p class="lmu-hint">{group.hint}</p>
      <ul>
        {#each group.items as item (item.row.id)}<li>
            <label
              ><input
                type="checkbox"
                value={item.row.id}
                disabled={busy}
                bind:group={marked}
              /><span
                ><strong>{item.row.title}</strong><small>{facts(item)}</small
                ></span
              ></label
            >
          </li>{/each}
      </ul>
      <div class="catch-actions" role="group" aria-label={group.title}>
        <span class="catch-count"
          >{chosen.length
            ? countLabel(chosen.length, 'marcada', 'marcadas')
            : 'Nenhuma marcada'}</span
        >
        {#if group.key === 'tasks'}<Button
            size="s"
            disabled={busy || !chosen.length}
            onclick={() => apply(chosen, 'someday')}>Algum dia</Button
          ><Button
            size="s"
            variant="secondary"
            disabled={busy || !chosen.length}
            onclick={() => apply(chosen, 'inbox')}>Sem dia</Button
          ><Button
            size="s"
            variant="quiet"
            disabled={busy || !chosen.length}
            onclick={() => apply(chosen, 'archive')}>Arquivar</Button
          >{:else}<Button
            size="s"
            disabled={busy || !chosen.length}
            onclick={() => apply(chosen, 'dismiss')}>Dispensar</Button
          >{/if}
      </div>
    </section>{/each}
</Dialog>

<style>
  .catch-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-height: 2.25rem;
    outline: none;
  }
  .catch-summary p {
    margin: 0;
    flex: 1 1 16rem;
  }
  section {
    display: grid;
    gap: 8px;
    margin-top: 20px;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
  }
  h3 {
    margin: 0;
    font: 600 1.0625rem var(--lmu-font);
  }
  h3 small {
    color: var(--lmu-muted);
    font-weight: 400;
  }
  section > p {
    margin: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-bottom: 1px solid var(--lmu-line);
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 2.75rem;
    padding: 8px 4px;
    cursor: pointer;
  }
  input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    accent-color: var(--lmu-action);
  }
  label span {
    display: grid;
    gap: 2px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  label strong {
    font-weight: 600;
  }
  label small {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .catch-actions {
    position: sticky;
    /* Cobre também o respiro do painel, para nada escapar por baixo. */
    bottom: calc(-1 * clamp(0.75rem, 4vw, 1.5rem));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 0 clamp(0.75rem, 4vw, 1.5rem);
    background: var(--lmu-surface);
  }
  .catch-count {
    flex: 1 1 100%;
    color: var(--lmu-muted);
    font-size: 0.875rem;
  }
</style>
