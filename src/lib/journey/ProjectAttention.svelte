<script lang="ts">
  // O que merece atenção nos projetos (lote 4C): até três motivos, cada um com
  // uma ação e "Agora não". Não repete a lista: comparar é em Projetos.
  import type { HeroProject, Task } from '$services/db';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import type { DayPlan } from '$services/dayLoads';
  import {
    dismissAttention,
    projectAttention,
    type Attention,
    type Dismissals,
  } from '$services/projectAttention';
  import { addCalendarDays } from '$services/calendar';
  import { dayLabel, sentence } from '$services/capture';
  import { replanTask } from '$services/replan';
  import { setWaiting } from '$services/projectCycle';
  import Button from '$lib/ui/Button.svelte';
  import { readDismissals, saveDismissals } from './attentionStore';
  import { boardOf, watchPlans } from './projectBoardData';
  import { attentionText } from './projectText';
  import { guardUpdates } from './guardUpdates';
  import { newPlanId, type PlanUndo } from './planUndo';
  import DayPicker from './DayPicker.svelte';
  import ProjectForm from './ProjectForm.svelte';
  import ProjectPause from './ProjectPause.svelte';
  import QuickCreate from './QuickCreate.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import WaitingDialog from './WaitingDialog.svelte';
  let {
    data,
    today,
    compact = false,
  }: {
    data: JourneySnapshot;
    today: string;
    /** Painel estreito (Hoje e Planejar): título próprio, e some sem motivo. */
    compact?: boolean;
  } = $props();
  let plans = $state.raw<DayPlan[]>(),
    dismissed = $state.raw<Dismissals>(readDismissals()),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state(''),
    busy = $state(false),
    formOpen = $state(false),
    createOpen = $state(false);
  let editing = $state.raw<HeroProject>(),
    creating = $state.raw<HeroProject>(),
    pausing = $state.raw<HeroProject>(),
    waiting = $state.raw<Task>();
  let region = $state<HTMLElement>();
  guardUpdates(() => busy);
  $effect(() => watchPlans(today, (value) => (plans = value)));
  const board = $derived(plans ? boardOf(data, plans, today) : null);
  const items = $derived(
    board ? projectAttention(board, data.tasks, today, dismissed) : [],
  );
  const taskOf = (id: number) => data.tasks.find((task) => task.id === id);

  function changed(value: PlanUndo) {
    error = '';
    notice = value.text;
    undo = value;
    // O item pode ter saído da lista; o foco não fica perdido.
    setTimeout(() => {
      if (document.activeElement === document.body)
        region?.focus({ preventScroll: true });
    });
  }
  async function run(action: () => Promise<PlanUndo>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      changed(await action());
    } catch (cause) {
      notice = '';
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível mudar. Nada foi alterado.';
    } finally {
      busy = false;
    }
  }
  const place = (task: { taskId: number; title: string }, day: string) =>
    run(async () => {
      const id = newPlanId();
      await replanTask(task.taskId, day, id);
      return {
        id,
        text:
          day === today
            ? `“${task.title}” está no dia de hoje.`
            : sentence(`“${task.title}” foi para ${dayLabel(day, today)}`),
      };
    });
  const arrived = (task: { taskId: number; title: string }) =>
    run(async () => {
      const before = await setWaiting(task.taskId, null);
      return {
        id: newPlanId(),
        text: `“${task.title}” não espera mais nada.`,
        back: () => setWaiting(task.taskId, before),
      };
    });
  function later(item: Attention) {
    const before = dismissed;
    dismissed = dismissAttention(dismissed, item, today);
    saveDismissals(dismissed);
    changed({
      id: newPlanId(),
      text: `“${item.row.project.name}” não aparece aqui pelos próximos 7 dias.`,
      back: async () => {
        dismissed = before;
        saveDismissals(before);
      },
    });
  }
  /** Só os dias que resolvem: até a data do marco ou do prazo. */
  const daysUntil = (date: string) => {
    const days: string[] = [];
    for (let day = today; day <= date; day = addCalendarDays(day, 1))
      days.push(day);
    return days;
  };
</script>

<div
  class="attention"
  class:compact
  class:nothing={compact && !items.length && !notice && !error}
  role="group"
  aria-label="Projetos que merecem atenção"
  tabindex="-1"
  bind:this={region}
>
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  <UndoNotice bind:notice bind:undo onerror={(text) => (error = text)} />
  {#if compact}{#if items.length}<h2>
        Projetos que pedem atenção <a href="/projetos">Ver todos</a>
      </h2>{/if}{:else if !board}<p class="quiet">Lendo seus projetos…</p>
  {:else if !items.length}<p class="quiet">
      Nada pede atenção agora. A comparação completa está em
      <a href="/projetos">Projetos</a>.
    </p>
  {:else}<h3>
      {items.length === 1 ? 'Merece atenção' : 'Merecem atenção'}
    </h3>{/if}
  {#if items.length}<ul>
      {#each items as item (item.row.id)}{@const name = item.row.project.name}
        <li data-attention={item.row.id}>
          <div class="what">
            <a class="name" href={`/projetos/${item.row.id}`}>{name}</a>
            <p>{attentionText(item, today)}</p>
            {#if item.kind === 'soon' || item.kind === 'stale'}<p class="task">
                {item.kind === 'soon' && item.count > 1
                  ? 'Começar por'
                  : 'Próxima ação'}:
                <a href={`/missao/${item.task.taskId}`}>{item.task.title}</a>
              </p>{:else if item.kind === 'waiting'}<p class="task">
                <a href={`/missao/${item.task.taskId}`}>{item.task.title}</a>
              </p>{/if}
          </div>
          <div class="actions">
            {#if item.kind === 'soon' || item.kind === 'stale'}<DayPicker
                task={taskOf(item.task.taskId)}
                title={item.task.title}
                text="Pôr no dia ▾"
                label={`Pôr no dia: ${item.task.title}`}
                dates={item.kind === 'soon' ? daysUntil(item.date) : undefined}
                onchoose={(day) => place(item.task, day)}
              />{#if item.kind === 'stale'}<Button
                  variant="quiet"
                  size="s"
                  aria-label={`Pausar ${name}…`}
                  onclick={() => (pausing = item.row.project)}>Pausar…</Button
                >{/if}{:else if item.kind === 'past'}<Button
                variant="secondary"
                size="s"
                aria-label={`Rever a data de ${name}`}
                onclick={() => {
                  editing = item.row.project;
                  formOpen = true;
                }}>Rever a data</Button
              >{:else if item.kind === 'short'}<a
                class="lmu-button lmu-button--secondary lmu-button--s"
                aria-label={`Ver a conta de ${name}`}
                href={`/projetos/${item.row.id}`}>Ver a conta</a
              >{:else if item.kind === 'waiting'}<Button
                variant="secondary"
                size="s"
                disabled={busy}
                aria-label={`Já chegou: ${item.task.title}`}
                onclick={() => arrived(item.task)}>Já chegou</Button
              ><Button
                variant="quiet"
                size="s"
                aria-label={`Adiar… a espera de ${item.task.title}`}
                onclick={() => (waiting = taskOf(item.task.taskId))}
                >Adiar…</Button
              >{:else}<Button
                variant="secondary"
                size="s"
                aria-label={`Criar próxima ação de ${name}`}
                onclick={() => {
                  creating = item.row.project;
                  createOpen = true;
                }}>Criar próxima ação</Button
              >{/if}<Button
              variant="quiet"
              size="s"
              aria-label={`Agora não: ${name}`}
              onclick={() => later(item)}>Agora não</Button
            >
          </div>
        </li>{/each}
    </ul>{/if}
</div>
<ProjectForm
  bind:open={formOpen}
  project={editing}
  onSaved={() => {
    undo = null;
    notice = 'Projeto salvo neste navegador.';
  }}
/><ProjectPause bind:project={pausing} {today} ondone={changed} /><WaitingDialog
  bind:task={waiting}
  {today}
  ondone={changed}
/>{#if creating}<QuickCreate
    bind:open={createOpen}
    snapshot={data}
    defaultProjectId={creating.id}
    defaultAreaId={creating.areaId ?? undefined}
    defaultPlannedDate=""
    allowSaveAnother={false}
    oncreated={() => {
      undo = null;
      notice = `“${creating?.name}” tem uma próxima ação.`;
    }}
  />{/if}

<style>
  .attention {
    display: grid;
    gap: 8px;
    outline: none;
  }
  .nothing {
    display: none;
  }
  .compact {
    gap: 2px;
  }
  .compact h2 {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 12px;
    margin: 0;
    font: 600 0.9375rem var(--lmu-font);
    color: var(--lmu-text);
  }
  .compact h2 a {
    font-size: 0.8125rem;
    font-weight: 400;
    color: var(--lmu-text);
  }
  .compact li {
    gap: 5px 8px;
    padding: 8px 0;
  }
  .compact li:last-child {
    border-bottom: 0;
  }
  .compact .what {
    flex-basis: 100%;
    gap: 0;
  }
  .compact .name {
    font-size: 0.9375rem;
  }
  .compact .what p {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  h3 {
    margin: 4px 0 0;
    font: 600 0.9375rem var(--lmu-font);
    color: #c9d3cc;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 20px;
    align-items: center;
    padding: 14px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .what {
    display: grid;
    flex: 1 1 20rem;
    gap: 3px;
    min-width: 0;
  }
  .what p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .name {
    justify-self: start;
    overflow-wrap: anywhere;
    font-size: 1.0625rem;
    font-weight: 600;
    text-decoration: none;
  }
  .attention .name {
    color: var(--lmu-text);
  }
  .attention .name:hover {
    color: var(--lmu-action);
  }
  .task,
  .quiet {
    font-size: 0.875rem;
    color: var(--lmu-muted);
  }
  .quiet {
    margin: 4px 0;
  }
  .task a {
    color: #c9d3cc;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: center;
  }
  .actions > a {
    text-decoration: none;
  }
  /* "Pôr no dia" abre um menu, com o peso dos outros botões da lista. */
  .actions :global(.context-trigger.with-label) {
    min-height: 2.25rem;
    padding: 0.35rem 0.8rem;
    border: 1px solid var(--lmu-control-line);
    border-radius: 6px;
    color: var(--lmu-text);
    font: 600 var(--lmu-button-font-s, 0.95rem) / 1.2 var(--lmu-font);
  }
  @media (max-width: 760px) {
    .actions {
      flex: 1 1 100%;
    }
    .actions :global(.context-trigger.with-label) {
      min-height: 2.75rem;
    }
  }
</style>
