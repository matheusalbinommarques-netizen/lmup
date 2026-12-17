<script lang="ts">
  // Os próximos 7 dias, cada um com a carga e o tempo disponível, e "Outro
  // dia". É o mesmo seletor em Hoje, Semana, Sem dia, projetos, objetivos,
  // revisão e replanejamento.
  import type { Task } from '$services/db';
  import type { Occurrence } from '$services/productivityTypes';
  import { addCalendarDays } from '$services/calendar';
  import { dateKey } from '$services/rewardService';
  import { dayLabel, minutesLabel } from '$services/capture';
  import { amountLabel, fitDay } from '$services/capacity';
  import { hasDuration, plannedMinutes } from '$services/dayLoad';
  import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
  import { moveBlock, MOVE_BLOCK_TEXT } from '$services/operationalPlanning';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  import DayHint from './DayHint.svelte';
  let {
    active = true,
    task,
    row,
    current = null,
    busy = false,
    dates: only,
    reasonOf,
    onchoose,
  }: {
    /** Lê os dias só quando o seletor está visível. */
    active?: boolean;
    task?: Task;
    /** A linha do dia, quando existe: diz a data da repetição. */
    row?: Pick<Occurrence, 'originDate' | 'estimatedMinutes'>;
    /** Dia em que ela já está. */
    current?: string | null;
    busy?: boolean;
    /** Só estes dias, em vez dos próximos 7 e de "Outro dia". */
    dates?: string[];
    /** Por que um dia não serve; vazio quando serve. */
    reasonOf?: (day: string) => string;
    onchoose: (day: string) => void;
  } = $props();
  const uid = $props.id();
  const today = dateKey();
  const dates = $derived(
    only ??
      Array.from({ length: 7 }, (_, index) => addCalendarDays(today, index)),
  );
  let plans = $state.raw<Map<string, DayPlan>>(new Map());
  let other = $state('');
  $effect(() => {
    if (!active) return;
    const sub = dayPlansQuery(dates[0] ?? today, 7).subscribe({
      next: (value) => (plans = new Map(value.map((day) => [day.date, day]))),
      // Sem a carga, os dias continuam escolhíveis.
      error: () => (plans = new Map()),
    });
    return () => sub.unsubscribe();
  });
  const estimate = $derived({
    estimatedMinutes:
      row?.estimatedMinutes ?? task?.estimatedMinutes ?? undefined,
  });
  const minutes = $derived(task ? plannedMinutes(estimate) : 0);
  const blockOf = (day: string) => {
    const own = reasonOf?.(day);
    if (own) return own;
    const block = moveBlock(
      task,
      row?.originDate ?? task?.plannedDate ?? today,
      day,
    );
    return block ? MOVE_BLOCK_TEXT[block] : '';
  };
  const scale = $derived(
    Math.max(
      0,
      ...[...plans.values()].map((day) =>
        Math.max(day.load.total + minutes, day.fit.available ?? 0),
      ),
    ),
  );
  function info(day: string) {
    const plan = plans.get(day);
    const here = current === day;
    const reason = here ? 'já está aqui' : blockOf(day);
    if (!plan) return { plan, reason, amount: '', after: '', over: false };
    const { load, fit } = plan;
    const add = here ? 0 : minutes;
    const next = fitDay(
      load.total + add,
      fit.available === null
        ? null
        : {
            minutes: fit.available,
            reserve: fit.reserve,
            source: fit.source ?? 'week',
          },
    );
    const amount =
      fit.available === null
        ? load.count
          ? minutesLabel(load.total)
          : 'livre'
        : amountLabel(fit);
    const after =
      next.available === null
        ? load.count === 1
          ? '1 atividade'
          : load.count
            ? `${load.count} atividades`
            : 'nada planejado'
        : next.over
          ? `${add ? 'com esta, ' : ''}passa ${minutesLabel(next.over)}`
          : next.usedReserve
            ? `${add ? 'com esta, ' : ''}usa ${minutesLabel(next.usedReserve)} da reserva`
            : next.left
              ? `${add ? 'cabe, ' : ''}${next.left === 1 ? 'sobra' : 'sobram'} ${minutesLabel(next.left)}`
              : add
                ? 'cabe no limite'
                : 'no limite';
    return { plan, reason, amount, after, add, over: next.over > 0 };
  }
</script>

<div class="day-picker">
  {#if task}<p class="day-cost">
      {hasDuration(estimate)
        ? `Esta missão conta ${minutesLabel(minutes)}.`
        : 'Sem duração: conta 15 min.'}
    </p>{/if}
  {#each dates as day (day)}{@const item = info(day)}<button
      type="button"
      class="day-option"
      disabled={busy || !!item.reason}
      onclick={() => onchoose(day)}
      ><span class="day-line"
        ><span class="day-name">{dayLabel(day, today)}</span><span
          class="day-amount">{item.amount}</span
        ></span
      ><CapacityMeter
        thin
        planned={item.plan?.load.total ?? 0}
        add={item.reason ? 0 : (item.add ?? 0)}
        available={item.plan?.fit.available ?? null}
        reserve={item.plan?.fit.reserve ?? 0}
        {scale}
      /><small class:over={item.over && !item.reason}
        >{#if item.over && !item.reason}<span aria-hidden="true">▲</span
          >&nbsp;{/if}{item.reason || item.after || '…'}</small
      ></button
    >{/each}
  {#if !only}<div class="day-other">
      <label for={`${uid}-other`}>Outro dia</label>
      <input id={`${uid}-other`} type="date" min={today} bind:value={other} />
      <button
        type="button"
        class="day-option day-go"
        disabled={busy ||
          !other ||
          other < today ||
          other === current ||
          !!blockOf(other)}
        onclick={() => onchoose(other)}>Levar</button
      >
      {#if other && other >= today}<p class="day-other-hint">
          {#if blockOf(other)}{`Esse dia ${task && other < (row?.originDate ?? today) ? 'fica ' : ''}${blockOf(other)}.`}{:else}<DayHint
              date={other}
              {minutes}
              taskId={task?.id}
            />{/if}
        </p>{/if}
    </div>{/if}
</div>

<style>
  .day-picker {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .day-cost,
  .day-other-hint {
    margin: 0;
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.8rem;
  }
  .day-cost {
    padding: 6px 10px 2px;
  }
  .day-other-hint {
    flex: 1 1 100%;
  }
  .day-option {
    display: grid;
    gap: 1px;
    min-height: 44px;
    padding: 6px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--lmu-text, #eee9db);
    font: inherit;
    font-size: 0.92rem;
    text-align: left;
    cursor: pointer;
  }
  .day-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 12px;
  }
  .day-name {
    font-weight: 600;
  }
  .day-amount {
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
  }
  .day-option:hover:not(:disabled),
  .day-option:focus-visible {
    background: var(--lmu-raised, #1d302d);
  }
  .day-option:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: -2px;
  }
  .day-option:disabled {
    cursor: not-allowed;
  }
  .day-option:disabled .day-name,
  .day-option:disabled :global(.meter) {
    opacity: 0.55;
  }
  .day-option small {
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.78rem;
  }
  .day-option small.over {
    color: var(--lmu-danger, #ffb4a9);
  }
  .day-other {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    padding: 8px 10px 4px;
    border-top: 1px solid var(--lmu-line, #3b5047);
    font-size: 0.85rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .day-other input {
    min-height: 40px;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--lmu-control-line, #70868b);
    border-radius: 6px;
    background: var(--lmu-bg, #071114);
    color: var(--lmu-text, #eee9db);
    color-scheme: dark;
  }
  .day-go {
    place-content: center;
    min-width: 64px;
    border: 1px solid var(--lmu-control-line, #70868b);
  }
  .day-go:disabled {
    opacity: 0.5;
  }
</style>
