<script lang="ts">
  // Os números por trás de uma linha da central: os três progressos, que não
  // se misturam, o que falta e a conta do "Cabe?".
  import { minutesLabel } from '$services/capture';
  import { dateKey } from '$services/rewardService';
  import type { BoardProject } from '$services/projectBoard';
  import type { Objective } from '$lib/objectives/objectives';
  import EstimateAdjust from './EstimateAdjust.svelte';
  import {
    effortLabel,
    fitAccount,
    fitCaveats,
    planText,
    objectiveResult,
    plural,
    shortDate,
  } from './projectText';
  let {
    row,
    objective,
    today,
    progress = true,
    fits = true,
  }: {
    row: BoardProject;
    objective?: Objective;
    today: string;
    /** A página do projeto já mostra o progresso à parte. */
    progress?: boolean;
    /** Projeto pausado não disputa tempo: a conta não aparece. */
    fits?: boolean;
  } = $props();
  const account = $derived(fitAccount(row.fit));
  const plan = $derived(planText(row.fit, today));
  const caveats = $derived(fitCaveats(row));
  const later = $derived(row.effort.scheduled - row.effort.week);
  const loose = $derived(row.effort.undated - row.effort.extra);
</script>

<div class="account" class:one={!progress && !fits}>
  {#if progress}<section>
      <h3>Progresso e resultado</h3>
      <dl>
        <div>
          <dt>Atividades feitas</dt>
          <dd>{row.activities.done} de {row.activities.total}</dd>
        </div>
        {#if row.stages.total}<div>
            <dt>Etapas completas</dt>
            <dd>{row.stages.done} de {row.stages.total}</dd>
          </div>{/if}
        {#if row.activities.routines}<div>
            <dt>Rotinas que contribuem</dt>
            <dd>{row.activities.routines}</dd>
          </div>{/if}
      </dl>
      <p>
        {#if objective}<strong>Resultado de “{objective.name}”:</strong>
          {objectiveResult(objective, today) ??
            'ainda sem avaliação'}.{:else if row.project.vision?.trim()}<strong
            >Resultado esperado:</strong
          >
          {row.project.vision.trim()}{:else}Este projeto não diz ainda que
          resultado busca.{/if}
      </p>
    </section>{/if}
  <section>
    <h3>O que falta</h3>
    <dl>
      <div>
        <dt>Com dia, nos próximos 7 dias</dt>
        <dd>{minutesLabel(row.effort.week)}</dd>
      </div>
      {#if later}<div>
          <dt>Com dia, mais adiante</dt>
          <dd>{minutesLabel(later)}</dd>
        </div>{/if}
      <div>
        <dt>Atividades sem dia</dt>
        <dd>{minutesLabel(loose)}</dd>
      </div>
      {#if row.project.effortLeft}<div>
          <dt>
            Ainda sem detalhar{#if row.effort.detailed}<small
                >eram {minutesLabel(row.project.effortLeft.extra)} em {shortDate(
                  dateKey(new Date(row.project.effortLeft.at)),
                  today,
                )}; {minutesLabel(row.effort.detailed)} já {row.effort
                  .detailed < 120
                  ? 'virou'
                  : 'viraram'} atividade</small
              >{:else}<small
                >estimado em {shortDate(
                  dateKey(new Date(row.project.effortLeft.at)),
                  today,
                )}</small
              >{/if}
          </dt>
          <dd>{minutesLabel(row.effort.extra)}</dd>
        </div>{/if}
      <div class="total">
        <dt>Total</dt>
        <dd>{effortLabel(row)}</dd>
      </div>
    </dl>
    {#if row.effort.afterDeadline}<p>
        {minutesLabel(row.effort.afterDeadline)} estão marcados para depois do prazo.
      </p>{/if}
    <EstimateAdjust project={row.project} effort={row.effort} />
  </section>
  {#if fits}<section>
      <h3>
        {row.deadline ? `Cabe até ${shortDate(row.deadline, today)}?` : 'Cabe?'}
      </h3>
      {#if plan}<p>{plan}</p>{/if}
      {#if account.length}<dl>
          {#each account as line (line.label)}<div class:total={line.strong}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>{/each}
        </dl>{:else if row.fit.state === 'none'}<p>
          Sem prazo, não há o que comparar, e o projeto não reserva tempo dos
          outros.
        </p>{:else if row.fit.state === 'clear'}<p>
          Não há atividades por fazer.
        </p>{:else if row.fit.state === 'past'}<p>
          O prazo já passou, com {plural(
            row.effort.count,
            'atividade',
            'atividades',
          )} por fazer. Escolha um novo prazo ou encerre o projeto.
        </p>{/if}
      {#each caveats as text (text)}<p>{text}</p>{/each}
      {#if row.fit.unknownDays}<p>
          <a href="/config#capacidade">Informar meu tempo por dia</a>
        </p>{/if}
    </section>{/if}
</div>

<style>
  .account {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
    gap: 20px 28px;
  }
  .account.one {
    grid-template-columns: minmax(0, 26rem);
  }
  section {
    display: grid;
    gap: 8px;
    align-content: start;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font: 600 0.875rem var(--lmu-font);
    color: var(--lmu-text);
  }
  dl {
    display: grid;
    margin: 0;
  }
  dl > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 0;
    font-size: 0.8125rem;
  }
  dt {
    color: var(--lmu-muted);
  }
  dt small {
    display: block;
    font-size: 0.75rem;
  }
  dd {
    margin: 0;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .total {
    margin-top: 2px;
    border-top: 1px solid var(--lmu-line);
  }
  .total dt,
  .total dd {
    color: var(--lmu-text);
    font-weight: 600;
  }
  p {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #c9d3cc;
    overflow-wrap: anywhere;
  }
  p a {
    color: #d6e2db;
  }
</style>
