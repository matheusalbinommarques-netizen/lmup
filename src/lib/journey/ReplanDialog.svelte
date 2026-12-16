<script lang="ts">
  // "Ver o que pode sair": o que ainda está no dia, com o que ajuda a decidir.
  // O app não ordena por prioridade própria nem tira nada sozinho.
  import { tick } from 'svelte';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import type { Occurrence } from '$services/productivityTypes';
  import { addCalendarDays } from '$services/calendar';
  import { dateKey } from '$services/rewardService';
  import { dayLabel, minutesLabel } from '$services/capture';
  import { fitLabel } from '$services/capacity';
  import {
    hasDuration,
    plannedMinutes,
    remainingMinutes,
  } from '$services/dayLoad';
  import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
  import { moveToDay } from '$services/week';
  import { setTaskDay } from '$services/inbox';
  import { skipOnDay, undoReplan } from '$services/replan';
  import { moveBlock } from '$services/operationalPlanning';
  import { fraction } from '$services/productivityRules';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  import FitBadge from '$lib/ui/FitBadge.svelte';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import DayPicker from './DayPicker.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  let {
    open = $bindable(false),
    date,
    snapshot,
  }: {
    open?: boolean;
    date: string;
    snapshot: JourneySnapshot;
  } = $props();
  const today = dateKey();
  let plan = $state.raw<DayPlan | null>(null),
    nextPlan = $state.raw<DayPlan | null>(null),
    failed = $state(false),
    busy = $state(false),
    error = $state(''),
    changes = $state<PlanUndo[]>([]),
    status = $state('');
  let summary = $state<HTMLElement>();
  $effect(() => {
    if (!open) return;
    changes = [];
    status = '';
    error = '';
    failed = false;
    const sub = dayPlansQuery(date, 2).subscribe({
      next: (value) => ([plan, nextPlan] = [value[0], value[1]]),
      error: () => (failed = true),
    });
    return () => sub.unsubscribe();
  });
  const nextDay = $derived(addCalendarDays(date, 1));
  const tasks = $derived(
    new Map(snapshot.tasks.map((task) => [task.id, task])),
  );
  const rows = $derived(
    (plan?.rows ?? []).filter(
      (row) =>
        row.status !== 'completed' && !tasks.get(row.taskId)?.reviewEnabled,
    ),
  );
  const done = $derived(plan?.load.doneCount ?? 0);
  const repeats = (row: Occurrence) =>
    !!row.routineId || !!tasks.get(row.taskId)?.recurrence;
  const groups = $derived(
    [
      {
        key: 'loose',
        title: 'Sem hora marcada',
        hint: 'Mudam de dia inteiras.',
        rows: rows.filter(
          (row) => !repeats(row) && !row.plannedTime && !deadlineOf(row),
        ),
      },
      {
        key: 'fixed',
        title: 'Com hora marcada ou prazo',
        hint: 'Confira o compromisso antes de mudar.',
        rows: rows.filter(
          (row) => !repeats(row) && (!!row.plannedTime || !!deadlineOf(row)),
        ),
      },
      {
        key: 'repeats',
        title: 'Rotinas e repetições',
        hint: 'Aqui muda só esta vez. Para mudar todas, edite a repetição.',
        rows: rows.filter(repeats),
      },
    ].filter((group) => group.rows.length),
  );
  function deadlineOf(row: Occurrence) {
    const value = row.deadline ?? tasks.get(row.taskId)?.deadline;
    return value ? value.slice(0, 10) : null;
  }
  function facts(row: Occurrence) {
    const task = tasks.get(row.taskId);
    const deadline = deadlineOf(row);
    const left = remainingMinutes(row);
    const part = fraction(row);
    return [
      !hasDuration(row)
        ? 'sem duração, conta 15 min'
        : part > 0
          ? `faltam ${minutesLabel(left)} de ${minutesLabel(plannedMinutes(row))}`
          : minutesLabel(plannedMinutes(row)),
      row.plannedTime ? `às ${row.plannedTime}` : '',
      deadline
        ? `prazo ${deadline < date ? 'vencido em' : 'em'} ${deadline.slice(8, 10)}/${deadline.slice(5, 7)}`
        : '',
      row.routineId
        ? `rotina ${snapshot.routines.find((item) => item.id === row.routineId)?.name ?? ''}`.trim()
        : '',
      row.projectId
        ? `projeto ${snapshot.projects.find((item) => item.id === row.projectId)?.name ?? ''}`.trim()
        : '',
      part > 0 ? `${Math.round(part * 100)}% feito` : '',
      (row.importance ?? task?.importance) === 'high'
        ? 'você marcou como importante'
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const spaceThere = $derived(
    nextPlan
      ? fitLabel(nextPlan.fit) ||
          (nextPlan.load.count
            ? `${minutesLabel(nextPlan.load.total)} planejados`
            : 'livre')
      : '',
  );
  async function change(
    row: Occurrence,
    text: string,
    work: (id: string) => Promise<unknown>,
  ) {
    if (busy) return;
    busy = true;
    error = '';
    const id = newPlanId();
    try {
      await work(id);
      changes = [...changes, { id, text }];
      status = text;
      // A linha some da lista: o foco fica no resumo, perto do Desfazer.
      await tick();
      summary?.focus();
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : `Não foi possível mudar “${row.title}”.`;
    } finally {
      busy = false;
    }
  }
  const move = (row: Occurrence, day: string) =>
    change(row, `“${row.title}” foi para ${dayLabel(day, today)}.`, (id) =>
      moveToDay(row, day, id),
    );
  async function undo() {
    const last = changes.at(-1);
    if (!last || busy) return;
    busy = true;
    error = '';
    try {
      await undoReplan(last.id);
      status = 'Mudança desfeita.';
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.';
    } finally {
      changes = changes.slice(0, -1);
      busy = false;
      await tick();
      summary?.focus();
    }
  }
</script>

<Dialog
  bind:open
  side
  title={`Replanejar ${date === today ? 'hoje' : dayLabel(date, today).toLocaleLowerCase('pt-BR')}`}
>
  {#if failed}<p role="alert" class="journey-error">
      Não foi possível ler o dia. Feche e abra de novo.
    </p>{:else if !plan}<p role="status">Lendo o dia…</p>{:else}
    <div class="replan-summary" tabindex="-1" bind:this={summary}>
      <p class="replan-total">
        <span
          ><strong>{minutesLabel(plan.load.total)}</strong>{plan.fit
            .available === null
            ? ' no dia'
            : plan.fit.available === 0
              ? ', num dia sem tempo'
              : ` de ${minutesLabel(plan.fit.available)}`}</span
        ><FitBadge fit={plan.fit} />
      </p>
      <CapacityMeter
        planned={plan.load.total}
        done={plan.load.done}
        available={plan.fit.available}
        reserve={plan.fit.reserve}
      />
      <p class="replan-status" role="status">{status}</p>
      {#if changes.length}<Button
          size="s"
          variant="secondary"
          disabled={busy}
          onclick={undo}
          >{changes.length === 1
            ? 'Desfazer'
            : `Desfazer a última (${changes.length})`}</Button
        >{/if}
      {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
    </div>
    {#if !rows.length}<p>
        {done
          ? 'Tudo o que estava no dia já foi feito.'
          : 'Nada pendente neste dia.'}
      </p>{:else}<p class="lmu-hint">
        {spaceThere ? `${dayLabel(nextDay, today)}: ${spaceThere}. ` : ''}A
        lista segue a ordem do dia; quem escolhe é você.{done
          ? ` ${done === 1 ? '1 já feita fica' : `${done} já feitas ficam`} de fora da lista.`
          : ''}
      </p>{/if}
    {#each groups as group (group.key)}<section
        aria-labelledby={`replan-${group.key}`}
      >
        <h3 id={`replan-${group.key}`}>{group.title}</h3>
        <p class="lmu-hint">{group.hint}</p>
        <ul>
          {#each group.rows as row (row.id)}{@const task = tasks.get(
              row.taskId,
            )}{@const repeated = repeats(row)}
            <li>
              <p class="replan-title">
                <strong>{row.title}</strong><small>{facts(row)}</small>
              </p>
              <div class="replan-actions">
                {#if !moveBlock(task, row.originDate, nextDay)}<Button
                    size="s"
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Levar ${row.title} para ${dayLabel(nextDay, today)}`}
                    onclick={() => move(row, nextDay)}
                    >{dayLabel(nextDay, today)}</Button
                  >{/if}
                <DayPicker
                  {task}
                  {row}
                  current={date}
                  title={row.title}
                  text="Outro dia ▾"
                  onchoose={(day) => move(row, day)}
                />
                {#if repeated}<Button
                    size="s"
                    variant="quiet"
                    disabled={busy}
                    aria-label={`Pular ${row.title} só neste dia`}
                    onclick={() =>
                      change(
                        row,
                        `“${row.title}” pulada só ${date === today ? 'hoje' : 'neste dia'}.`,
                        (id) => skipOnDay(row, date, id),
                      )}>Pular só neste dia</Button
                  >{:else if row.value === 0}<Button
                    size="s"
                    variant="quiet"
                    disabled={busy}
                    aria-label={`Mover ${row.title} para Sem dia`}
                    onclick={() =>
                      change(
                        row,
                        `“${row.title}” está em Sem dia, sem data.`,
                        (id) => setTaskDay(row.taskId, 'inbox', id),
                      )}>Sem dia</Button
                  >{/if}
              </div>
            </li>{/each}
        </ul>
      </section>{/each}
    {#if rows.length}<p class="lmu-hint replan-left">
        O que ficar e não for feito continua no Hoje de amanhã; nas repetições,
        a próxima toma o lugar.
      </p>{/if}
  {/if}
</Dialog>

<style>
  .replan-summary {
    position: sticky;
    top: -1px;
    z-index: 1;
    display: grid;
    gap: 6px;
    margin: 0 0 8px;
    padding: 10px 0;
    border-bottom: 1px solid var(--lmu-line, #3b5047);
    background: var(--lmu-surface, #101f23);
  }
  .replan-summary:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .replan-summary :global(.lmu-button) {
    justify-self: start;
  }
  .replan-total {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .replan-total strong {
    font-size: 1.3rem;
  }
  .replan-status {
    margin: 0;
    font-size: 0.875rem;
  }
  .replan-status:empty {
    display: none;
  }
  section {
    margin-top: 18px;
  }
  h3 {
    margin: 0;
    font: 600 1rem var(--lmu-font);
    color: var(--lmu-text, #eee9db);
  }
  .lmu-hint {
    margin: 2px 0 6px;
    font-size: 0.82rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 8px;
    padding: 10px 0;
    border-top: 1px solid var(--lmu-line, #3b5047);
  }
  .replan-title {
    display: grid;
    gap: 2px;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .replan-title small {
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.82rem;
  }
  .replan-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .replan-left {
    margin-top: 16px;
  }
</style>
