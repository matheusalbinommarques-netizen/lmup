<script lang="ts">
  // Indicadores (Fase 5, lote 5C): a mesma página nas três camadas, sem
  // nível, XP nem saldo. Resumo primeiro; o resto abre sob demanda (PRD-036).
  import { onMount } from 'svelte';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { dateKey } from '$services/rewardService';
  import { minutesLabel } from '$services/capture';
  import {
    PERIODS,
    areaTimeText,
    controlView,
    type ControlRow,
    type Period,
  } from '$services/control';
  import { gameLayer } from '$services/gameLayer';
  import { objectives } from '$lib/objectives/store';
  import { countLabel } from '$lib/plural';
  import ProductivityProgress from './ProductivityProgress.svelte';

  const FEW = 4;
  let data = $state.raw<JourneySnapshot>(),
    error = $state(''),
    today = $state(dateKey()),
    period = $state<Period>(30);
  onMount(() => {
    const sub = journeyQuery().subscribe({
      next: (value) => {
        data = value;
        today = dateKey();
      },
      error: () =>
        (error =
          'Não foi possível ler seu histórico. Seus dados foram preservados.'),
    });
    return () => sub.unsubscribe();
  });
  const view = $derived(
    data
      ? controlView({ ...data, objectives: $objectives }, today, period)
      : null,
  );
  const groups = $derived(
    view
      ? [
          {
            id: 'objetivos',
            title: 'Objetivos',
            rows: view.objectives,
            empty: 'Nenhum objetivo ativo.',
          },
          {
            id: 'projetos',
            title: 'Projetos',
            rows: view.projects,
            empty: 'Nenhum projeto ativo.',
          },
          {
            id: 'focos',
            title: 'Áreas em foco',
            rows: view.focus,
            empty: 'Nenhuma área em foco. Você escolhe na Roda.',
          },
        ]
      : [],
  );
  const widest = $derived(
    Math.max(1, ...(view?.areas.map((area) => area.total) ?? [])),
  );
  const estimated = $derived(!!view?.areas.some((area) => area.estimated));
</script>

<svelte:head><title>Indicadores · Level Me Up</title></svelte:head>

{#snippet table(title: string, rows: ControlRow[])}
  <ul class="rows" aria-label={title}>
    {#each rows as row (row.key)}<li>
        <p class="name">
          <a href={row.href}>{row.name}</a>{#if row.note}<span class="muted">
              · {row.note}</span
            >{/if}
        </p>
        <p><span class="col">Esforço</span>{row.effort}</p>
        <p><span class="col">Progresso</span>{row.progress}</p>
        <p><span class="col">Resultado</span>{row.result}</p>
      </li>{/each}
  </ul>
{/snippet}

<div class="page">
  <header>
    <div>
      <h1>Indicadores</h1>
      <p class="muted">
        O que você fez, quanto andou e o que mudou. Só conta o que passa pelo
        app.
      </p>
    </div>
    <div class="period" role="group" aria-label="Período">
      {#each PERIODS as value (value)}<button
          type="button"
          aria-pressed={period === value}
          onclick={() => (period = value)}>{value} dias</button
        >{/each}
    </div>
  </header>

  {#if error}<p role="alert">{error}</p>{:else if !view}<p role="status">
      Abrindo seus indicadores…
    </p>{:else}
    <dl class="totals" aria-label={`Resumo de ${period} dias`}>
      <div>
        <dt>Conclusões</dt>
        <dd>{view.total.completions}</dd>
        {#if view.previous}<dd class="muted">
            {period} dias antes: {view.previous.completions}
          </dd>{/if}
      </div>
      <div>
        <dt>Tempo medido</dt>
        <dd>{minutesLabel(view.total.measured)}</dd>
        {#if view.previous}<dd class="muted">
            {period} dias antes: {minutesLabel(view.previous.measured)}
          </dd>{/if}
      </div>
      <div>
        <dt>Dias com registro</dt>
        <dd>{view.total.days} <small>de {period}</small></dd>
        {#if view.previous}<dd class="muted">
            {period} dias antes: {view.previous.days}
          </dd>{/if}
      </div>
    </dl>

    <section aria-labelledby="control-title">
      <h2 id="control-title">Esforço, progresso e resultado</h2>
      <p class="muted">
        Três perguntas diferentes: quanto você fez no período, quanto falta do
        que planejou e o que você observou. Uma não prova a outra.
      </p>
      <div class="head" aria-hidden="true">
        <span></span><span>Esforço · {period} dias</span><span
          >Progresso · até hoje</span
        ><span>Resultado</span>
      </div>
      {#each groups as group (group.id)}<div class="group">
          <h3>{group.title}</h3>
          {#if group.rows.length}{@render table(
              group.title,
              group.rows.slice(0, FEW),
            )}{#if group.rows.length > FEW}<details>
                <summary
                  >Mais {group.rows.length - FEW} em {group.title.toLocaleLowerCase(
                    'pt-BR',
                  )}</summary
                >{@render table(
                  `Mais ${group.title.toLocaleLowerCase('pt-BR')}`,
                  group.rows.slice(FEW),
                )}
              </details>{/if}{:else}<p class="muted">{group.empty}</p>{/if}
        </div>{/each}
    </section>

    <section aria-labelledby="areas-title">
      <h2 id="areas-title">Tempo por área</h2>
      <p class="muted">
        {period} dias. Não existe divisão ideal, e pouco registro numa área não diz
        como ela está.
      </p>
      {#if view.areas.length}
        <p class="legend" aria-hidden="true">
          <span><i class="key measured"></i>tempo medido</span
          >{#if estimated}<span
              ><i class="key estimated"></i>estimado: concluídas sem medir, pela
              duração prevista</span
            >{/if}
        </p>
        <ul class="areas">
          {#each view.areas as area (area.id)}<li>
              <p class="area-name">
                {area.name}{#if area.focus}<span class="focus">em foco</span
                  >{/if}
              </p>
              <div class="track" aria-hidden="true">
                {#if area.measured}<i
                    class="measured"
                    style:width={`${(100 * area.measured) / widest}%`}
                  ></i>{/if}{#if area.estimated}<i
                    class="estimated"
                    style:width={`${(100 * area.estimated) / widest}%`}
                  ></i>{/if}
              </div>
              <p class="muted">
                {areaTimeText(area)}{area.completions
                  ? ` · ${countLabel(area.completions, 'conclusão', 'conclusões')}`
                  : ''}
              </p>
            </li>{/each}
        </ul>{:else}<p>Nada registrado neste período.</p>{/if}
    </section>

    <ProductivityProgress range={period} />
    {#if $gameLayer !== 'desligada'}<p>
        <a href="/progresso">Ver extrato de XP →</a>
      </p>{/if}
  {/if}
</div>

<style>
  .page {
    display: grid;
    gap: 28px;
    max-width: 1080px;
    overflow-wrap: anywhere;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 16px;
  }
  h1,
  h2,
  h3,
  p,
  dl,
  dd,
  ul {
    margin: 0;
  }
  h1 {
    font: 500 2.25rem/1.1 var(--lmu-display);
  }
  h2 {
    font: 500 1.5rem/1.2 var(--lmu-display);
  }
  h3 {
    font-family: inherit;
    font-size: 1rem;
    font-weight: 600;
    color: #e1be7c;
  }
  .muted {
    color: #a9b8b4;
    font-size: 0.875rem;
  }
  .period {
    display: flex;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
  }
  .period button {
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    border-radius: 7px;
    background: none;
    color: #a9b8b4;
    font: inherit;
    cursor: pointer;
  }
  .period button[aria-pressed='true'] {
    background: #2a3a38;
    color: #f1ead6;
    font-weight: 600;
  }
  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 56px;
    padding: 16px 0;
    border-block: 1px solid var(--lmu-line);
  }
  .totals dt {
    color: #a9b8b4;
    font-size: 0.875rem;
  }
  .totals dd:not(.muted) {
    color: #f1ead6;
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.3;
  }
  .totals small {
    color: #a9b8b4;
    font-size: 1rem;
    font-weight: 400;
  }
  section {
    display: grid;
    gap: 12px;
  }
  .group {
    display: grid;
    gap: 4px;
    margin-top: 8px;
  }
  .head,
  .rows li {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) repeat(3, minmax(0, 1fr));
    gap: 4px 24px;
  }
  .head {
    color: #a9b8b4;
    font-size: 0.8125rem;
  }
  .rows,
  .areas {
    padding: 0;
    list-style: none;
  }
  .rows li {
    padding: 10px 0;
    border-top: 1px solid var(--lmu-line);
    font-size: 0.9375rem;
  }
  .name {
    font-weight: 600;
  }
  .name a {
    color: #f1ead6;
  }
  .name .muted {
    font-weight: 400;
  }
  .col {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    color: #e1be7c;
    cursor: pointer;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    color: #a9b8b4;
    font-size: 0.875rem;
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .key {
    flex: none;
    width: 18px;
    height: 10px;
    border-radius: 2px;
  }
  .areas {
    display: grid;
    gap: 14px;
  }
  .areas li {
    display: grid;
    grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) minmax(0, 19rem);
    gap: 4px 20px;
    align-items: center;
  }
  .area-name {
    font-weight: 600;
  }
  .focus {
    margin-left: 8px;
    padding: 1px 8px;
    border: 1px solid #a27c43;
    border-radius: 99px;
    color: #e1be7c;
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
  }
  .track {
    display: flex;
    gap: 2px;
    height: 12px;
  }
  .track i {
    min-width: 3px;
  }
  .track i:last-child {
    border-radius: 0 4px 4px 0;
  }
  .measured {
    background: var(--lmu-positive);
  }
  .estimated {
    border: 1px solid var(--lmu-positive);
    background: repeating-linear-gradient(
      135deg,
      var(--lmu-positive) 0 2px,
      transparent 2px 6px
    );
  }
  @media (max-width: 760px) {
    .totals {
      gap: 12px 28px;
    }
    .totals dd:not(.muted) {
      font-size: 1.5rem;
    }
    .head {
      display: none;
    }
    .rows li,
    .areas li {
      grid-template-columns: minmax(0, 1fr);
    }
    .col {
      position: static;
      display: block;
      width: auto;
      height: auto;
      clip-path: none;
      color: #a9b8b4;
      font-size: 0.8125rem;
    }
    .period {
      width: 100%;
    }
    .period button {
      flex: 1;
      padding: 0 8px;
    }
  }
</style>
