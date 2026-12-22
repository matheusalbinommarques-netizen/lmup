<script lang="ts">
  // Indicadores (Fase 5, lote 5C): a mesma página nas três camadas, sem
  // nível, XP nem saldo. Resumo primeiro; o resto abre sob demanda (PRD-036).
  // Desde o 6D-4 usa a lista densa e as mesmas palavras da Evolução.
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
  import ListHeading from './ListHeading.svelte';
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
        <p><span class="col">O que você fez</span>{row.effort}</p>
        <p><span class="col">Quanto andou</span>{row.progress}</p>
        <p><span class="col">O que mudou</span>{row.result}</p>
      </li>{/each}
  </ul>
{/snippet}

{#snippet summary()}<span>Só conta o que passa pelo app.</span>{/snippet}
{#snippet actions()}<div class="period" role="group" aria-label="Período">
    {#each PERIODS as value (value)}<button
        type="button"
        aria-pressed={period === value}
        onclick={() => (period = value)}>{value} dias</button
      >{/each}
  </div>{/snippet}
<div class="page">
  <ListHeading title="Indicadores" sub={summary} {actions} />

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

    <section aria-labelledby="control-title">
      <h2 id="control-title">O que você fez, quanto andou e o que mudou</h2>
      <p class="muted">
        O que fez é do período; quanto andou vai até hoje; o que mudou é o que
        você avaliou. Um não prova o outro.
      </p>
      <div class="head" aria-hidden="true">
        <span></span><span>O que você fez, {period} dias</span><span
          >Quanto andou, até hoje</span
        ><span>O que mudou</span>
      </div>
      {#each groups as group (group.id)}<div class="group">
          <h3>{group.title}</h3>
          {#if group.rows.length}{@render table(
              group.title,
              group.rows.slice(0, FEW),
            )}{#if group.rows.length > FEW}<details class="lmu-fold">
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

    <ProductivityProgress range={period} />
    {#if $gameLayer !== 'desligada'}<p>
        <a href="/progresso">Ver extrato de XP →</a>
      </p>{/if}
  {/if}
</div>

<style>
  .page {
    display: grid;
    gap: 20px;
    grid-template-columns: minmax(0, 1fr);
    max-width: 1180px;
    padding-bottom: 40px;
    overflow-wrap: anywhere;
  }
  .page > :global(.list-heading) {
    margin-bottom: -4px;
  }
  h2,
  h3,
  p,
  dl,
  dd,
  ul {
    margin: 0;
  }
  h2 {
    padding-bottom: 5px;
    border-bottom: 1px solid var(--lmu-line);
    font: 600 1.5rem/1.25 var(--lmu-display);
    color: var(--lmu-text);
  }
  h3 {
    font: 600 0.9375rem/1.4 var(--lmu-font);
    color: var(--lmu-positive);
  }
  .muted {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
    line-height: 1.45;
  }
  .period {
    display: flex;
    flex-wrap: wrap;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    padding: 3px;
    gap: 2px;
    background: var(--lmu-bg);
  }
  .period button {
    min-height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: #c9d3cc;
    font: 0.9375rem var(--lmu-font);
    white-space: nowrap;
    cursor: pointer;
  }
  .period button[aria-pressed='true'] {
    background: var(--lmu-raised);
    color: var(--lmu-action);
    font-weight: 600;
  }
  .totals {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: linear-gradient(
      120deg,
      var(--lmu-surface),
      color-mix(in srgb, var(--lmu-surface), var(--lmu-positive) 4%)
    );
  }
  .totals > div {
    min-width: 0;
    padding: 16px 18px;
  }
  .totals > div + div {
    border-left: 1px solid var(--lmu-line);
  }
  .totals dt {
    color: var(--lmu-positive);
    font: 600 0.875rem/1.4 var(--lmu-font);
  }
  .totals > div:nth-child(2) dt {
    color: var(--lmu-discovery);
  }
  .totals > div:last-child dt {
    color: var(--lmu-text);
  }
  .totals dd:not(.muted) {
    color: var(--lmu-text);
    font: 600 2rem/1.2 var(--lmu-display);
    margin-block: 3px;
    font-variant-numeric: tabular-nums;
  }
  .totals small {
    font-family: var(--lmu-font);
    color: var(--lmu-muted);
    font-size: 0.875rem;
    font-weight: 400;
  }
  section {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .group {
    display: grid;
    margin-top: 6px;
  }
  .head,
  .rows li {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) repeat(3, minmax(0, 1fr));
    gap: 2px 20px;
  }
  .head {
    color: var(--lmu-muted);
    font-size: 0.75rem;
  }
  .rows,
  .areas {
    padding: 0;
    list-style: none;
  }
  .rows li {
    padding: 6px 4px;
    border-bottom: 1px solid var(--lmu-raised);
    font-size: 0.875rem;
    line-height: 1.45;
  }
  .rows li:hover,
  .areas li:hover {
    background: #0c1a1d;
  }
  .name {
    font-size: 0.9375rem;
    font-weight: 600;
  }
  .name a {
    color: var(--lmu-text);
    text-decoration: none;
  }
  .name a:hover {
    color: var(--lmu-action);
    text-decoration: underline;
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
    min-height: 36px;
    display: flex;
    align-items: center;
    color: #d6e2db;
    font-size: 0.875rem;
    cursor: pointer;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .key {
    flex: none;
    width: 16px;
    height: 9px;
    border-radius: 2px;
  }
  .areas li {
    display: grid;
    grid-template-columns: minmax(0, 11rem) minmax(0, 1fr) minmax(0, 26rem);
    gap: 2px 18px;
    align-items: center;
    padding: 5px 4px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .area-name {
    font-size: 0.9375rem;
    font-weight: 600;
  }
  .focus {
    margin-left: 8px;
    color: #9fd6c8;
    font-size: 0.8125rem;
    font-weight: 400;
    white-space: nowrap;
  }
  .track {
    display: flex;
    gap: 2px;
    height: 12px;
    border-radius: 3px;
    overflow: hidden;
    background: var(--lmu-raised);
  }
  .track i {
    min-width: 3px;
  }
  .track i:last-child {
    border-radius: 0 3px 3px 0;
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
  @media (max-width: 760px), (pointer: coarse) {
    .period button,
    summary {
      min-height: 44px;
    }
  }
  @media (max-width: 760px) {
    .totals > div {
      padding: 8px 10px;
    }
    .head {
      display: none;
    }
    .group {
      margin-top: 4px;
    }
    .rows {
      border-top: 1px solid var(--lmu-line);
    }
    .rows li {
      grid-template-columns: minmax(0, 1fr);
      padding-inline: 0;
    }
    .rows li p:not(.name) {
      display: grid;
      grid-template-columns: 8rem minmax(0, 1fr);
      gap: 8px;
      font-size: 0.8125rem;
    }
    .col {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
      color: var(--lmu-muted);
    }
    .areas li {
      grid-template-columns: minmax(0, 1fr);
      padding-inline: 0;
    }
    .period button {
      padding: 0 10px;
    }
  }
  @media (max-width: 420px) {
    .totals {
      grid-template-columns: minmax(0, 1fr);
    }
    .totals > div {
      display: flex;
      flex-wrap: wrap;
      gap: 0 10px;
      align-items: baseline;
      padding: 6px 12px;
    }
    .totals dt {
      flex: 1 1 8rem;
    }
    .totals dd:not(.muted) {
      font-size: 1.5rem;
    }
    .totals .muted {
      flex: 1 0 100%;
    }
    .totals > div + div {
      border-top: 1px solid var(--lmu-line);
      border-left: 0;
    }
  }
</style>
