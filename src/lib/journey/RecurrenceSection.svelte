<script lang="ts">
  // A repetição na página da missão: próximas datas, o que está em aberto, o
  // andamento da semana e encerrar ou voltar a repetir.
  import type { Task } from '$services/db';
  import type { Occurrence } from '$services/productivityTypes';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import { addCalendarDays, formatCalendar } from '$services/calendar';
  import { dayLabel } from '$services/capture';
  import { recentTally } from '$services/frequency';
  import {
    isFrequencyGoal,
    recurrenceEnded,
    recurrenceLabel,
  } from '$services/recurrence';
  import { missedHint, upcomingDates } from '$services/recurrenceDraft';
  import {
    endRecurrence,
    openRows,
    resumeRecurrence,
  } from '$services/recurrenceActions';
  import { goto } from '$app/navigation';
  import { ensureOccurrence } from '$services/occurrenceService';
  import { weekStart } from '$services/weeklyReview';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import DismissDialog from './DismissDialog.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import WeekGoals from './WeekGoals.svelte';
  import { executionHref } from './dayQueue';
  import { newPlanId, type PlanUndo } from './planUndo';
  let {
    task,
    snapshot,
    today,
    disabled = false,
    onedit,
  }: {
    task: Task;
    snapshot: JourneySnapshot;
    today: string;
    disabled?: boolean;
    onedit: () => void;
  } = $props();
  const rule = $derived(task.recurrence!);
  const goal = $derived(isFrequencyGoal(task));
  const ended = $derived(recurrenceEnded(rule, addCalendarDays(today, 1)));
  const open = $derived(openRows(snapshot.plannedToday, task));
  const waiting = $derived(
    open.filter(
      (row) => row.originDate < today || task.missedPolicy === 'keep',
    ),
  );
  // Uma data feita ou aberta hoje não é "próxima".
  const next = $derived(
    goal || ended
      ? []
      : upcomingDates(
          rule,
          rule.startDate > today ? rule.startDate : addCalendarDays(today, 1),
        ),
  );
  const tally = $derived(
    task.missedPolicy === 'expire'
      ? recentTally(task, snapshot.occurrences, snapshot.versions, today)
      : null,
  );
  let notice = $state(''),
    error = $state(''),
    undo = $state<PlanUndo | null>(null),
    busy = $state(false),
    ending = $state(false),
    dismissing = $state<Occurrence>();
  function done(text: string, id: string) {
    error = '';
    notice = text;
    undo = id ? { id, text } : null;
  }
  async function act(work: (id: string) => Promise<string>, undoable = true) {
    if (busy) return;
    busy = true;
    error = '';
    const id = newPlanId();
    try {
      done(await work(id), undoable ? id : '');
      ending = false;
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível mudar a repetição.';
    } finally {
      busy = false;
    }
  }
  async function start(row: Occurrence) {
    try {
      await ensureOccurrence(row.taskId, row.originDate);
      await goto(executionHref(row.id));
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível iniciar.';
    }
  }
  const end = (pending: 'keep' | 'dismiss') =>
    act(async (id) => {
      const left = await endRecurrence(task.id!, pending, id);
      return left
        ? `Repetição encerrada. ${left === 1 ? 'Uma data continua aberta' : `${left} datas continuam abertas`}.`
        : 'Repetição encerrada. O histórico continua aqui.';
    });
</script>

<section class="recurrence" aria-labelledby="recurrence-title">
  <h2 id="recurrence-title">Repetição</h2>
  <p>
    <strong>{recurrenceLabel(task)}</strong>{#if next.length}<span class="soft"
        >· {next.length === 1 ? 'próxima' : 'próximas'}: {next
          .map((day) => formatCalendar(day))
          .join(', ')}</span
      >{/if}
  </p>
  {#if ended}<p class="soft">
      Encerrada: não cria novas datas.{#if !open.length}
        Se não for mais usar a missão, você pode arquivá-la.{/if}
    </p>{:else if !goal}<p class="soft">{missedHint(task.missedPolicy)}</p>{/if}
  {#if tally?.total}<p>
      Feita em <strong>{tally.done}</strong>
      {tally.total === 1
        ? 'da última data'
        : `das últimas ${tally.total} datas`}.
    </p>{/if}
  <UndoNotice
    bind:notice
    bind:undo
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
  {#if error && !ending}<p role="alert" class="journey-error">{error}</p>{/if}
  {#if goal && !ended}<WeekGoals
      {snapshot}
      {today}
      week={weekStart(today)}
      taskId={task.id}
      title="Esta semana"
      onplaced={done}
      onfail={(text) => (error = text)}
    />{/if}
  {#if waiting.length}<h3>
      Em aberto ({waiting.length})
    </h3>
    <ul>
      {#each waiting as row (row.id)}<li>
          <span
            >{dayLabel(row.originDate, today)}{row.plannedDate > today
              ? ` · remarcada para ${dayLabel(row.plannedDate, today).toLocaleLowerCase('pt-BR')}`
              : ''}{row.value > 0 ? ' · começada' : ''}</span
          >
          <span class="row-actions"
            >{#if row.plannedDate <= today}<Button
                size="s"
                variant="quiet"
                disabled={busy || disabled}
                aria-label={`Fazer a de ${dayLabel(row.originDate, today)}`}
                onclick={() => start(row)}>Fazer</Button
              >{/if}{#if row.value === 0}<Button
                size="s"
                variant="quiet"
                disabled={busy || disabled}
                aria-label={`Dispensar a de ${dayLabel(row.originDate, today)}`}
                onclick={() => (dismissing = row)}>Dispensar</Button
              >{/if}</span
          >
        </li>{/each}
    </ul>{/if}
  <div class="journey-actions">
    <Button variant="secondary" {disabled} onclick={onedit}
      >Editar a repetição</Button
    >{#if ended}<Button
        variant="secondary"
        disabled={busy || disabled}
        onclick={() =>
          act(async (id) => {
            await resumeRecurrence(task.id!, id);
            return 'A missão volta a se repetir de hoje em diante.';
          }, false)}>Voltar a repetir</Button
      >{:else}<Button
        variant="quiet"
        disabled={busy || disabled}
        onclick={() => {
          error = '';
          ending = true;
        }}>Encerrar a repetição</Button
      >{/if}
  </div>
</section>
<DismissDialog bind:row={dismissing} {today} ondone={done} />
<Dialog bind:open={ending} title="Encerrar a repetição?" dismissible={!busy}>
  <p>
    “{task.title}” não cria novas datas a partir de hoje. O que já foi feito
    continua no histórico.
  </p>
  {#if open.length}<p>
      {open.length === 1
        ? `A data ${dayLabel(open[0].originDate, today).toLocaleLowerCase('pt-BR')} está em aberto. O que fazer com ela?`
        : `${open.length} datas estão em aberto. O que fazer com elas?`}
    </p>{/if}
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  <div class="journey-actions end-actions">
    {#if open.length}<Button disabled={busy} onclick={() => end('keep')}
        >Encerrar e manter {open.length === 1 ? 'aberta' : 'abertas'}</Button
      ><Button
        variant="secondary"
        disabled={busy}
        onclick={() => end('dismiss')}
        >Encerrar e dispensar {open.length === 1
          ? 'a data'
          : `as ${open.length}`}</Button
      >{:else}<Button disabled={busy} onclick={() => end('keep')}
        >Encerrar</Button
      >{/if}<Button
      variant="quiet"
      disabled={busy}
      onclick={() => (ending = false)}>Cancelar</Button
    >
  </div>
</Dialog>

<style>
  .recurrence {
    display: grid;
    gap: 8px;
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid #8d744a55;
  }
  h2,
  h3 {
    margin: 0;
    font: inherit;
    font-size: 0.95rem;
    color: #d6c59c;
  }
  h3 {
    font-size: 0.875rem;
  }
  p {
    margin: 0;
  }
  .soft {
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.875rem;
  }
  p .soft {
    margin-left: 6px;
  }
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    min-height: 44px;
    border-bottom: 1px solid var(--lmu-line, #3b504766);
    font-size: 0.9rem;
  }
  .row-actions {
    display: flex;
    gap: 4px;
  }
  .journey-actions {
    margin: 4px 0 0;
  }
  /* No celular, um botão por linha: os nomes são longos demais para três. */
  @media (max-width: 600px) {
    .end-actions {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
