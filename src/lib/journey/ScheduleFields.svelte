<script lang="ts">
  import { gameLayer } from '$services/gameLayer';
  import type { TaskRecurrence } from '$services/db';
  import { dateKey } from '$services/rewardService';
  import { addCalendarDays, formatCalendar } from '$services/calendar';
  import { WEEKDAYS, nextPlannedDate } from '$services/recurrence';
  import {
    MISSED_OPTIONS,
    draftRule,
    missedHint,
    recurrencePreview,
    type RecurrenceDraft,
  } from '$services/recurrenceDraft';
  import { plannedMinutes } from '$services/dayLoad';
  import Button from '$lib/ui/Button.svelte';
  import DayHint from './DayHint.svelte';
  let {
    plannedDate = $bindable(''),
    draft = $bindable(),
    missed = $bindable(''),
    review = false,
    saved,
    minutes,
    taskId,
  }: {
    /** Dia da missão; numa repetição, o dia em que ela começa. */
    plannedDate?: string;
    draft: RecurrenceDraft;
    /** O que fazer com o que não foi feito; '' é a regra de sempre. */
    missed?: string;
    review?: boolean;
    /** Repetição já gravada: mudar vale de hoje em diante. */
    saved?: TaskRecurrence | null;
    /** Duração da missão, para dizer como o dia fica. */
    minutes?: number | null;
    taskId?: number;
  } = $props();
  let other = $state(false);
  const today = dateKey();
  const tomorrow = addCalendarDays(today, 1);
  const repeats = $derived(draft.kind !== 'none');
  const NTH = [
    { value: 1, label: '1ª' },
    { value: 2, label: '2ª' },
    { value: 3, label: '3ª' },
    { value: 4, label: '4ª' },
    { value: -1, label: 'última' },
  ] as const;
  const preview = $derived.by(() => {
    if (!repeats || review) return null;
    try {
      const start = plannedDate || today;
      const rule = draftRule(draft, start)!;
      return {
        text: recurrencePreview(rule, start > today ? start : today),
        // Nenhuma data no ciclo seguinte: o início ficou longe ou é inválido.
        ok:
          rule.kind === 'frequency' ||
          !!nextPlannedDate({ recurrence: rule } as never, today),
      };
    } catch (cause) {
      return {
        text: cause instanceof Error ? cause.message : 'Confira a repetição.',
        ok: false,
      };
    }
  });
  function kindChange(kind: string) {
    if (kind === 'weekly') draft.days = [draft.days[0] ?? 1];
    if (kind !== 'none' && !plannedDate) plannedDate = today;
  }
</script>

<fieldset class="schedule-fields">
  <legend>Planejamento</legend>
  <label class="journey-label"
    >Recorrência<select
      bind:value={draft.kind}
      disabled={review}
      onchange={(event) => kindChange(event.currentTarget.value)}
      ><option value="none">Sem repetição</option><option value="daily"
        >Diariamente</option
      ><option value="weekdays">Dias específicos da semana</option><option
        value="weekly">Semanalmente</option
      ><option value="monthly">Todo mês</option><option value="interval"
        >A cada X dias</option
      ><option value="frequency">X dias por semana</option></select
    ></label
  >
  {#if draft.kind === 'weekdays'}<div
      class="weekday-picker"
      role="group"
      aria-label="Dias da rotina"
    >
      {#each WEEKDAYS as day (day.value)}<label
          ><input
            type="checkbox"
            aria-label={day.label}
            checked={draft.days.includes(day.value)}
            onchange={(event) =>
              (draft.days = event.currentTarget.checked
                ? [...draft.days, day.value]
                : draft.days.filter((item) => item !== day.value))}
          /><span>{day.short}</span><span class="sr-only">{day.label}</span
          ></label
        >{/each}
    </div>{:else if draft.kind === 'weekly'}<label class="journey-label"
      >Dia da semana<select
        value={draft.days[0] ?? 1}
        onchange={(event) => (draft.days = [Number(event.currentTarget.value)])}
        >{#each WEEKDAYS as day (day.value)}<option value={day.value}
            >{day.label}</option
          >{/each}</select
      ></label
    >{:else if draft.kind === 'monthly'}<div class="rule-row">
      <label class="journey-label"
        >Repete no<select bind:value={draft.monthlyBy}
          ><option value="day">Dia do mês</option><option value="weekday"
            >Dia da semana</option
          ></select
        ></label
      >
      {#if draft.monthlyBy === 'day'}<label class="journey-label lmu-field"
          >Dia<input
            type="number"
            min="1"
            max="31"
            inputmode="numeric"
            bind:value={draft.monthDay}
          /></label
        >{:else}<label class="journey-label"
          >Qual<select bind:value={draft.nth}
            >{#each NTH as item (item.value)}<option value={item.value}
                >{item.label}</option
              >{/each}</select
          ></label
        ><label class="journey-label"
          >Dia da semana<select bind:value={draft.weekday}
            >{#each WEEKDAYS as day (day.value)}<option value={day.value}
                >{day.label}</option
              >{/each}</select
          ></label
        >{/if}
      <label class="journey-label"
        >De quanto em quanto<select bind:value={draft.every}
          ><option value={1}>Todo mês</option
          >{#each [2, 3, 4, 6, 12].concat([1, 2, 3, 4, 6, 12].includes(draft.every) ? [] : [draft.every]) as months (months)}<option
              value={months}
              >{months === 12
                ? 'Uma vez por ano'
                : `A cada ${months} meses`}</option
            >{/each}</select
        ></label
      >
    </div>{:else if draft.kind === 'interval'}<label
      class="journey-label lmu-field rule-number"
      >Intervalo em dias<input
        type="number"
        min="1"
        max="366"
        inputmode="numeric"
        bind:value={draft.everyDays}
      /></label
    >{:else if draft.kind === 'frequency'}<label
      class="journey-label lmu-field rule-number"
      >Dias por semana<input
        type="number"
        min="1"
        max="7"
        inputmode="numeric"
        bind:value={draft.daysPerWeek}
      /></label
    >{/if}
  <div
    class="date-presets"
    role="group"
    aria-label={repeats ? 'Começa em' : 'Dia'}
  >
    {#if repeats}<span class="presets-label">Começa em</span>{/if}
    {#each [{ label: 'Hoje', value: today }, { label: 'Amanhã', value: tomorrow }, ...(repeats ? [] : [{ label: 'Sem data', value: '' }])] as option (option.label)}
      <Button
        variant="secondary"
        aria-pressed={!other && plannedDate === option.value}
        onclick={() => {
          plannedDate = option.value;
          other = false;
        }}>{option.label}</Button
      >
    {/each}
    <Button
      variant="secondary"
      aria-pressed={other}
      onclick={() => (other = true)}>Outra data</Button
    >
  </div>
  {#if other || (plannedDate && plannedDate !== today && plannedDate !== tomorrow)}<label
      class="journey-label lmu-field"
      >{repeats ? 'Data inicial' : 'Data planejada'}<input
        type="date"
        bind:value={plannedDate}
      /></label
    >{/if}
  {#if plannedDate && !repeats && !review}<p class="lmu-hint day-fit">
      <DayHint
        date={plannedDate}
        minutes={plannedMinutes({ estimatedMinutes: minutes })}
        {taskId}
      />
    </p>{/if}
  {#if repeats && draft.kind !== 'frequency' && !review}<label
      class="journey-label"
      >Se eu não fizer no dia…<select bind:value={missed}
        >{#each MISSED_OPTIONS as option (option.value)}<option
            value={option.value}>{option.label}</option
          >{/each}</select
      ><small class="lmu-hint">{missedHint(missed)}</small></label
    >{/if}
  {#if preview}<p
      class="lmu-hint rule-preview"
      class:invalid={!preview.ok}
      aria-live="polite"
    >
      {preview.text}{#if preview.ok && $gameLayer !== 'desligada'}
        Cada dia feito tem uma única recompensa.{/if}{#if saved?.endDate}
        Esta repetição foi encerrada em {formatCalendar(saved.endDate)}; mudar a
        regra volta a repetir.{:else if saved}
        Mudanças valem de hoje em diante; o que já passou e o que está pendente
        não mudam.{/if}
    </p>{/if}
  {#if review}<p class="lmu-hint">
      Esta missão usa revisão espaçada. Desative a revisão para transformá-la em
      rotina; o histórico será preservado.
    </p>{/if}
</fieldset>

<style>
  .schedule-fields {
    border: 0;
    padding: 0;
    margin: 0.2rem 0;
    display: grid;
    gap: 0.65rem;
  }
  legend {
    font-weight: 600;
    margin-bottom: 0.5rem;
  }
  .date-presets {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr));
    gap: 0.35rem;
  }
  .presets-label {
    grid-column: 1 / -1;
    font-size: 0.85rem;
  }
  .rule-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
    gap: 0.65rem;
    align-items: end;
  }
  .rule-number {
    max-width: 12rem;
  }
  .rule-preview {
    padding: 0.6rem 0.75rem;
    border-left: 2px solid #d0a451;
    background: #9c762c1f;
    color: #e6dcc3;
  }
  .rule-preview.invalid {
    border-color: var(--lmu-danger, #ffb4a9);
  }
  .date-presets :global(button) {
    min-width: 0;
    padding: 0.55rem 0.35rem;
    font-size: 0.8rem;
  }
  .date-presets :global(button[aria-pressed='true']) {
    border-color: #d0a451;
    color: #ffe0a0;
    background: linear-gradient(180deg, #644b28, #31291d);
  }
  .weekday-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .weekday-picker label {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.5rem;
    border: 1px solid #a27c4366;
    border-radius: 0.35rem;
    cursor: pointer;
  }
  .weekday-picker label:has(input:checked) {
    color: #ffe0a0;
    background: #9c762c33;
    border-color: #d0a451;
  }
  .lmu-hint {
    margin: 0;
  }
  @media (max-width: 360px) {
    .date-presets {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
