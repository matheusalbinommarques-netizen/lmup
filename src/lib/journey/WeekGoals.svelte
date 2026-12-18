<script lang="ts">
  // "Metas da semana" (Fase 3, lote C): X dias por semana, com o que já foi
  // feito, o que tem dia e o que falta. Na Semana, na revisão e na missão.
  import type { JourneySnapshot } from '$services/journeyQuery';
  import { addCalendarDays } from '$services/calendar';
  import { dayLabel, minutesLabel, sentence } from '$services/capture';
  import {
    goalCount,
    goalNote,
    weekGoals,
    type GoalRow,
  } from '$services/frequency';
  import { planGoalDay } from '$services/recurrenceActions';
  import { dayName, rangeLabel } from '$services/week';
  import DayPicker from './DayPicker.svelte';
  import { newPlanId } from './planUndo';
  let {
    snapshot,
    today,
    week,
    taskId,
    title = 'Metas da semana',
    level = 3,
    compact = false,
    onplaced,
    onfail,
  }: {
    snapshot: JourneySnapshot;
    today: string;
    /** Domingo da semana. */
    week: string;
    /** Só esta missão, na página dela. */
    taskId?: number;
    title?: string;
    /** Nível do título na página em que aparece. */
    level?: 2 | 3;
    /** Uma linha por meta, sem moldura: no topo da Semana. */
    compact?: boolean;
    onplaced: (text: string, undoId: string) => void;
    onfail: (text: string) => void;
  } = $props();
  const uid = $props.id();
  let busy = $state(false);
  const rows = $derived(
    weekGoals(snapshot, week, today).filter(
      (row) => taskId === undefined || row.task.id === taskId,
    ),
  );
  const end = $derived(addCalendarDays(week, 6));
  const missing = $derived(
    rows.reduce((sum, row) => sum + row.plan.missing, 0),
  );
  const minutes = $derived(
    rows.reduce((sum, row) => sum + row.plan.minutes, 0),
  );
  // Só os dias que ainda restam nesta semana; a próxima tem a própria faixa.
  const dates = $derived(
    Array.from({ length: 7 }, (_, index) =>
      addCalendarDays(week, index),
    ).filter((day) => day >= today),
  );
  const reasonOf = (row: GoalRow) => (day: string) =>
    row.plan.days.includes(day)
      ? 'já feita neste dia'
      : row.plan.planned.includes(day)
        ? 'já planejada'
        : day < row.task.recurrence!.startDate
          ? 'antes do início da meta'
          : '';
  const names = (days: string[]) =>
    days.map((day) => dayName(day, '').toLocaleLowerCase('pt-BR')).join(', ');
  async function plan(row: GoalRow, day: string) {
    if (busy) return;
    busy = true;
    const id = newPlanId();
    try {
      const changed = await planGoalDay(row.task.id!, day, id);
      const text = changed
        ? sentence(`${row.task.title} tem um dia: ${dayLabel(day, today)}`)
        : `${row.task.title} já está nesse dia.`;
      onplaced(text, changed ? id : '');
    } catch (cause) {
      onfail(
        cause instanceof Error ? cause.message : 'Não foi possível planejar.',
      );
    } finally {
      busy = false;
    }
  }
</script>

{#if rows.length}<section
    class="week-goals"
    class:compact
    aria-labelledby={`${uid}-title`}
  >
    <div class="goals-head">
      <svelte:element this={`h${level}`} class="goals-title" id={`${uid}-title`}
        >{title}</svelte:element
      >
      <span class="goals-range">{rangeLabel(week)}</span>
      {#if missing}<span class="goals-load"
          >{missing === 1
            ? '1 dia ainda sem lugar'
            : `${missing} dias ainda sem lugar`}: {minutesLabel(minutes)}, fora
          da carga dos dias</span
        >{/if}
    </div>
    <ul>
      {#each rows as row (row.task.id)}{@const { plan: goal } =
          row}{@const note = goalNote(goal, today)}
        <li>
          <span class="goal-pips" aria-hidden="true"
            >{#each Array.from({ length: goal.target }, (_, i) => i) as index (index)}<i
                class:done={index < goal.days.length}
                class:planned={index >= goal.days.length &&
                  index < goal.days.length + goal.planned.length}
              ></i>{/each}</span
          >
          <span class="goal-text"
            >{#if taskId === undefined}<a href={`/missao/${row.task.id}`}
                >{row.task.title}</a
              >
            {/if}<span
              ><strong>{goalCount(goal)}</strong>{note
                ? ` · ${note}`
                : ''}</span
            >{#if goal.days.length || goal.planned.length || (compact && goal.missing)}<small
                >{[
                  goal.days.length ? `feita: ${names(goal.days)}` : '',
                  goal.planned.length
                    ? `planejada: ${names(goal.planned)}`
                    : '',
                  compact && goal.missing
                    ? `${minutesLabel(goal.minutes)} fora da conta`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}</small
              >{/if}</span
          >
          {#if end >= today && goal.missing}<DayPicker
              task={row.task}
              title={row.task.title}
              text="Planejar ▾"
              label={`Planejar um dia de ${row.task.title}`}
              {dates}
              reasonOf={reasonOf(row)}
              onchoose={(day) => plan(row, day)}
            />{/if}
        </li>{/each}
    </ul>
  </section>{/if}

<style>
  .week-goals {
    display: grid;
    gap: 6px;
    min-width: 0;
    padding: 10px 14px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 10px;
    background: var(--lmu-surface, #101f23);
  }
  .goals-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
  }
  .goals-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
  }
  .goals-range,
  .goals-load,
  small {
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.8rem;
  }
  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-height: 44px;
  }
  .goal-text {
    display: flex;
    flex: 1 1 12rem;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 10px;
    min-width: 0;
    font-size: 0.9rem;
  }
  .goal-text a {
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .goal-pips {
    display: inline-flex;
    gap: 4px;
  }
  .goal-pips i {
    width: 10px;
    height: 10px;
    border: 1.5px dashed var(--lmu-control-line, #70868b);
    border-radius: 50%;
  }
  .goal-pips i.planned {
    border-style: solid;
    border-color: var(--lmu-positive, #7bc4b1);
  }
  .goal-pips i.done {
    border: 0;
    background: var(--lmu-positive, #7bc4b1);
  }
  .compact {
    gap: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
  }
  /* Uma linha por meta: o título e o intervalo ficam para leitores de tela. */
  .compact .goals-head {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .compact li {
    min-height: 34px;
  }
  .compact .goal-text {
    flex: 0 1 auto;
    gap: 0 8px;
    font-size: 0.875rem;
  }
  .compact :global(.context-trigger) {
    min-height: 30px;
    padding: 3px 10px;
  }
  @media (max-width: 760px) {
    .compact .goal-pips {
      display: none;
    }
    .compact .goal-text {
      flex: 1 1 10rem;
    }
    .compact :global(.context-trigger) {
      min-height: 44px;
    }
  }
</style>
