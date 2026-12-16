<script lang="ts">
  // Uma frase com a carga da data escolhida num campo de data.
  import { dateKey } from '$services/rewardService';
  import { dayLabel, minutesLabel } from '$services/capture';
  import { fitDay, fitLabel } from '$services/capacity';
  import { plannedLabel } from '$services/dayLoad';
  import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
  let {
    date,
    minutes = 0,
    taskId,
  }: {
    date: string;
    /** Quanto a missão soma ao dia. */
    minutes?: number;
    /** Não soma de novo quando ela já está no dia. */
    taskId?: number;
  } = $props();
  let plan = $state.raw<DayPlan | null>(null);
  const valid = $derived(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= dateKey());
  $effect(() => {
    plan = null;
    if (!valid) return;
    const sub = dayPlansQuery(date, 1).subscribe({
      next: (value) => (plan = value[0] ?? null),
      error: () => (plan = null),
    });
    return () => sub.unsubscribe();
  });
  const text = $derived.by(() => {
    if (!plan) return '';
    const inside =
      taskId !== undefined && plan.rows.some((row) => row.taskId === taskId);
    const { load, fit } = plan;
    const add = inside ? 0 : minutes;
    const day = dayLabel(date, dateKey());
    const now = load.count ? plannedLabel(load.total) : 'nada planejado';
    if (fit.available === null)
      return `${day}: ${now}${add ? `; com esta, ${minutesLabel(load.total + add)}` : ''}.`;
    const next = fitDay(load.total + add, {
      minutes: fit.available,
      reserve: fit.reserve,
      source: fit.source ?? 'week',
    });
    return `${day}: ${now}${fit.available ? ` de ${minutesLabel(fit.available)}` : ', num dia sem tempo'}; ${add ? 'com esta, ' : ''}${fitLabel(next)}.`;
  });
</script>

<span class="day-hint" aria-live="polite">{text}</span>

<style>
  .day-hint:empty {
    display: none;
  }
</style>
