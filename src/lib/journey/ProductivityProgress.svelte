<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '$services/db';
  import { dateKey } from '$services/rewardService';
  import {
    addCalendarDays,
    formatCalendar,
    formatCalendarMonth,
  } from '$services/calendar';
  import { countLabel } from '$lib/plural';
  import { minutesLabel } from '$services/capture';
  import { plannedOccurrences } from '$services/occurrenceService';
  import { productivityReport } from '$services/productivityInsights';
  let { range = 30 }: { range?: number } = $props();
  let report = $state<ReturnType<typeof productivityReport>>(),
    error = $state('');
  $effect(() => {
    const to = dateKey(),
      from = addCalendarDays(to, 1 - range);
    const sub = liveQuery(async () => {
      const stored = await db.occurrences.toArray(),
        schedule = await plannedOccurrences(from, to);
      const rows = [
        ...new Map(
          [...stored, ...schedule].map((row) => [row.id, row]),
        ).values(),
      ];
      return productivityReport(
        rows,
        await db.executionRecords.toArray(),
        await db.productivityAudit.toArray(),
        await db.routines.toArray(),
        from,
        to,
      );
    }).subscribe({
      next: (data) => {
        report = data;
      },
      error: () =>
        (error =
          'Não foi possível calcular os indicadores. Seus dados foram preservados.'),
    });
    return () => sub.unsubscribe();
  });
</script>

<section class="productivity-progress" aria-labelledby="plan-title">
  <h2 id="plan-title">Planejado e realizado</h2>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if report}<dl>
      <div>
        <dt>Planejado</dt>
        <dd>{countLabel(report.expected, 'atividade', 'atividades')}</dd>
        <dd class="muted">
          {minutesLabel(Math.round(report.estimatedMinutes))} de duração prevista
        </dd>
      </div>
      <div>
        <dt>Feito do que estava planejado</dt>
        <dd>
          {report.completed}{#if report.completionRate !== null}<small>
              ({report.completionRate}%)</small
            >{/if}
        </dd>
        {#if report.recovered}<dd class="muted">
            {report.recovered} depois da data original
          </dd>{/if}
      </div>
      <div>
        <dt>Mudou de dia</dt>
        <dd>
          {report.reschedules
            ? countLabel(report.reschedules, 'vez', 'vezes')
            : 'Nenhuma vez'}
        </dd>
        {#if report.excused || report.skipped}<dd class="muted">
            {[
              report.excused
                ? countLabel(report.excused, 'dispensada', 'dispensadas')
                : '',
              report.skipped
                ? countLabel(report.skipped, 'pulada', 'puladas')
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </dd>{/if}
      </div>
    </dl>
    <details>
      <summary>Rotinas</summary
      >{#each report.routineProgress as routine (routine.id)}<p>
          <strong>{routine.name}</strong> · {routine.completion}% do progresso
          previsto{routine.streak
            ? ` · ${countLabel(routine.streak, 'dia completo seguido', 'dias completos seguidos')}`
            : ''}.
        </p>{/each}{#if !report.routineProgress.length}<p>
          Nenhuma rotina criada.
        </p>{/if}
    </details>
    <details>
      <summary>Tendências semanais, mensais e horários</summary
      >{#each report.monthly as month (month.month)}<p>
          {formatCalendarMonth(month.month)}: {countLabel(
            month.completed,
            'ocorrência concluída',
            'ocorrências concluídas',
          )}.
        </p>{/each}
      {#each report.weekly as point (point.from)}<div class="trend">
          <span>{formatCalendar(point.from)}</span><progress
            max={Math.max(1, ...report.weekly.map((item) => item.completed))}
            value={point.completed}
            aria-label={'Conclusões na semana de ' + formatCalendar(point.from)}
          ></progress><span>{point.completed}</span>
        </div>{/each}
      {#if report.productiveHours.length > 1}<p>
          Maior avanço registrado: {report.productiveHours[0]}h. Menor avanço
          entre os horários com registros: {report.productiveHours.at(-1)}h.
        </p>
        <p class="lmu-hint">
          Comparação local baseada no avanço declarado, sem inferir
          disponibilidade ou medir desempenho fora do aplicativo.
        </p>{:else}<p>
          Ainda não há registros em horários distintos para comparação.
        </p>{/if}
    </details>
  {:else}<p>Calculando seu planejamento…</p>{/if}
</section>

<style>
  .productivity-progress {
    display: grid;
    gap: 12px;
  }
  h2,
  dl,
  dd,
  p {
    margin: 0;
  }
  h2 {
    font: 500 1.5rem/1.2 var(--lmu-display);
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 56px;
  }
  dt,
  .muted {
    color: var(--lmu-muted);
    font-size: 0.875rem;
  }
  dd:not(.muted) {
    color: #f1ead6;
    font-size: 1.25rem;
    font-weight: 600;
  }
  small {
    margin-left: 6px;
    font-weight: 400;
  }
  details {
    border-top: 1px solid var(--lmu-line);
  }
  details p {
    padding: 6px 0;
  }
  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    color: #e1be7c;
    cursor: pointer;
  }
  .trend {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 4px 0;
  }
  .trend span {
    flex: none;
    white-space: nowrap;
  }
  progress {
    flex: 0 1 24rem;
    min-width: 0;
    accent-color: var(--lmu-positive);
  }
</style>
