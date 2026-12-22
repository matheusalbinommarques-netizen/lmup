<script lang="ts">
  // Um projeto ativo na central (lote 6D-4): duas linhas por projeto, com
  // próxima ação, o que falta e prazo lado a lado. O resto está na conta.
  import type { Task } from '$services/db';
  import type { BoardProject } from '$services/projectBoard';
  import { minutesLabel } from '$services/capture';
  import type { Objective } from '$lib/objectives/objectives';
  import Button from '$lib/ui/Button.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import DayPicker from './DayPicker.svelte';
  import ProjectAccount from './ProjectAccount.svelte';
  import ProjectFit from './ProjectFit.svelte';
  import {
    deadlineDistance,
    effortLabel,
    NO_NEXT,
    nextDayText,
    milestoneText,
    shortDate,
    waitingText,
  } from './projectText';
  let {
    row,
    last,
    scale,
    today,
    task,
    objective,
    movable,
    ordering,
    busy,
    expanded,
    dragging,
    drop,
    onmove,
    ontoggle,
    onplace,
    onedit,
    onpause,
    ondropproject,
    ondragstart,
    ondragend,
    ondragover,
    ondrop,
  }: {
    row: BoardProject;
    last: boolean;
    /** O maior total, em minutos: todas as barras usam a mesma escala. */
    scale: number;
    today: string;
    task?: Task;
    objective?: Objective;
    movable: boolean;
    /** Só nome e setas, para arrumar várias linhas seguidas. */
    ordering: boolean;
    busy: boolean;
    expanded: boolean;
    dragging: boolean;
    drop: 'before' | 'after' | null;
    /** `to` é o índice de destino; `control` diz qual seta deve seguir em foco. */
    onmove: (to: number, control?: 'up' | 'down') => void;
    ontoggle: () => void;
    onplace: (day: string) => void;
    onedit: () => void;
    onpause: () => void;
    ondropproject: () => void;
    ondragstart: (event: DragEvent) => void;
    ondragend: () => void;
    ondragover: (event: DragEvent) => void;
    ondrop: (event: DragEvent) => void;
  } = $props();
  const name = $derived(row.project.name);
  const day = $derived(nextDayText(row, today));
  const loose = $derived(
    !row.effort.undated
      ? 'tudo com dia'
      : row.effort.scheduled
        ? `${minutesLabel(row.effort.undated)} sem dia`
        : 'nada com dia',
  );
</script>

<li
  class="row"
  class:ordering
  class:open={expanded}
  class:dragging
  class:drop-before={drop === 'before'}
  class:drop-after={drop === 'after'}
  data-project={row.id}
  {ondragover}
  {ondrop}
>
  <div
    class="rank"
    role="presentation"
    title={movable ? 'Arraste para mudar a ordem' : undefined}
    draggable={movable && !ordering}
    {ondragstart}
    {ondragend}
  >
    <span class="sr-only">Lugar </span>{row.position}
  </div>
  <div class="name">
    <h2><a href={`/projetos/${row.id}`}>{name}</a></h2>
    <p class="support">
      {#if row.activities.total}<span
          >{row.activities.done} de {row.activities.total}<span class="sr-only">
            atividades feitas</span
          ></span
        >{/if}{#if objective}<span
          >para <a href={`/evolucao?objetivo=${objective.id}`}
            >{objective.name}</a
          ></span
        >{:else}<span>{row.areaName}</span
        >{/if}{#if row.staleDays && row.noNext !== 'waiting'}<span class="stale"
          >parado há {row.staleDays} dias</span
        >{:else if !row.started}<span>não começou</span>{/if}
    </p>
  </div>
  <div class="next">
    <span class="sr-only">Próxima ação: </span>
    {#if row.next}<a class="next-title" href={`/missao/${row.next.taskId}`}
        >{row.next.title}</a
      ><span class="when"
        ><DayPicker
          {task}
          current={row.when === 'today' ? today : row.when}
          title={row.next.title}
          text={`${day} ▾`}
          label={`Dia de ${row.next.title}: ${day}`}
          onchoose={onplace}
        />{#if row.waiting.length}<span class="support"
            >{waitingText(row.waiting[0], today)}</span
          >{/if}</span
      >{:else if row.noNext === 'waiting'}<a
        class="next-title"
        href={`/missao/${row.waiting[0].taskId}`}
        >{waitingText(row.waiting[0], today)}</a
      >{#if row.waiting.length > 1}<span class="support"
          >e mais {row.waiting.length - 1}</span
        >{/if}{:else}<span class="support">{NO_NEXT[row.noNext!]}</span><a
        class="plain"
        href={`/projetos/${row.id}`}
        >{row.noNext === 'done'
          ? 'Encerrar ou continuar'
          : 'Definir a próxima ação'}</a
      >{/if}
  </div>
  <div class="facts">
    <div class="left">
      {#if row.effort.total}<span class="amount"
          ><span class="field">Falta</span><strong>{effortLabel(row)}</strong
          >{#if row.effort.scheduled || row.effort.undated}<span
              class="effort"
              aria-hidden="true"
              >{#if row.effort.scheduled}<span
                  class="dated"
                  style:width={`${(row.effort.scheduled / scale) * 100}%`}
                ></span>{/if}{#if row.effort.undated}<span
                  class="loose"
                  style:width={`${(row.effort.undated / scale) * 100}%`}
                ></span>{/if}</span
            >{/if}</span
        ><span class="support">{loose}</span>{:else}<span class="support"
          >Nada por fazer</span
        >{/if}
    </div>
    <div class="deadline">
      {#if row.deadline}<span class="amount"
          ><span class="field">Até</span><strong
            >{shortDate(row.deadline, today)}</strong
          ><span class="support distance">{deadlineDistance(row.fit.days)}</span
          ></span
        >{#if row.fit.state !== 'past'}<ProjectFit
            fit={row.fit}
            brief
          />{/if}{:else}<span class="support">sem prazo</span>{/if}
      {#if row.milestone}<span class="support mark"
          >{milestoneText(row.milestone, today)}</span
        >{/if}
    </div>
  </div>
  <div class="tools">
    {#if ordering}<span class="moves"
        ><button
          type="button"
          data-move="up"
          aria-label={`Subir ${name}`}
          disabled={busy || row.position === 1}
          onclick={() => onmove(row.position - 2, 'up')}>↑</button
        ><button
          type="button"
          data-move="down"
          aria-label={`Descer ${name}`}
          disabled={busy || last}
          onclick={() => onmove(row.position, 'down')}>↓</button
        ></span
      >{:else}<button
        type="button"
        class="more"
        aria-expanded={expanded}
        aria-controls={expanded ? `conta-${row.id}` : undefined}
        aria-label={`Ver a conta de ${name}`}
        title="Ver a conta"
        onclick={ontoggle}
        ><span class="chevron" aria-hidden="true">▾</span></button
      ><ContextMenu label={`Mais ações para ${name}`}
        ><a href={`/projetos/${row.id}`}>Abrir projeto</a><Button
          variant="quiet"
          onclick={onedit}>Editar projeto</Button
        >{#if movable}<Button
            variant="quiet"
            disabled={busy || row.position === 1}
            onclick={() => onmove(0)}>Pôr em primeiro</Button
          ><Button
            variant="quiet"
            disabled={busy || row.position === 1}
            onclick={() => onmove(row.position - 2)}>Subir</Button
          ><Button
            variant="quiet"
            disabled={busy || last}
            onclick={() => onmove(row.position)}>Descer</Button
          >{/if}<Button variant="quiet" onclick={onpause}>Pausar…</Button
        ><Button variant="quiet" onclick={ondropproject}>Deixar de lado…</Button
        ></ContextMenu
      >{/if}
  </div>
  {#if expanded && !ordering}<div class="detail" id={`conta-${row.id}`}>
      <ProjectAccount {row} {objective} {today} />
    </div>{/if}
</li>

<style>
  .row {
    position: relative;
    display: grid;
    grid-template-columns: var(--project-grid);
    gap: 0 18px;
    align-items: start;
    padding: 11px 12px;
    border-bottom: 1px solid var(--lmu-line);
  }
  .row:last-child {
    border-bottom: 0;
    border-radius: 0 0 10px 10px;
  }
  .row:is(:hover, :focus-within, .open) {
    background: var(--lmu-surface);
  }
  .row.open {
    box-shadow: inset 3px 0 var(--lmu-positive);
  }
  .dragging {
    opacity: 0.5;
  }
  .drop-before::before,
  .drop-after::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: 2px;
    background: var(--lmu-action);
  }
  .drop-before::before {
    top: -1px;
  }
  .drop-after::after {
    bottom: -1px;
  }
  .row a {
    color: #d6e2db;
  }
  .row a:hover {
    color: var(--lmu-action);
  }
  .rank {
    text-align: center;
    padding-block: 2px;
    border-top: 2px solid var(--lmu-line);
    color: var(--lmu-muted);
    font: 600 1rem/1.3 var(--lmu-font);
    font-variant-numeric: lining-nums tabular-nums;
  }
  .row:first-child .rank {
    color: var(--lmu-positive);
    border-color: currentColor;
  }
  .rank[draggable='true'] {
    align-self: stretch;
    cursor: grab;
  }
  .facts {
    display: contents;
  }
  .name,
  .next,
  .left,
  .deadline {
    display: grid;
    gap: 1px;
    align-content: start;
    justify-items: start;
    min-width: 0;
  }
  h2 {
    margin: 0;
    font: 600 1rem/1.35 var(--lmu-font);
    overflow-wrap: anywhere;
  }
  .row h2 a,
  .row .next-title {
    color: var(--lmu-text);
    text-decoration: none;
  }
  .row h2 a:hover,
  .row .next-title:hover {
    text-decoration: underline;
  }
  .next-title {
    font-size: 0.9375rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .support {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  p.support > span:not(:first-child)::before {
    content: '· ';
  }
  p.support > span:not(:last-child) {
    margin-right: 0.35em;
  }
  .row .support a {
    color: #c9d3cc;
  }
  .stale {
    color: var(--lmu-discovery);
  }
  .when {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    align-items: center;
  }
  .when :global(.context-trigger.with-label) {
    min-height: 26px;
    margin-left: -3px;
    padding: 1px 4px;
    border-color: transparent;
    background: none;
    color: var(--lmu-positive);
    font: 600 0.8125rem var(--lmu-font);
  }
  .when :global(.context-trigger.with-label:hover) {
    background: var(--lmu-raised);
  }
  .plain {
    font-size: 0.8125rem;
  }
  strong {
    font-size: 0.9375rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .amount {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    align-items: baseline;
    width: 100%;
  }
  .effort {
    display: flex;
    flex: 1 1 3rem;
    gap: 2px;
    max-width: 7rem;
    height: 6px;
    align-self: center;
  }
  .effort span {
    min-width: 2px;
    border-radius: 2px;
  }
  .dated {
    background: var(--lmu-positive);
  }
  .loose {
    background: repeating-linear-gradient(
      120deg,
      var(--lmu-muted) 0 2px,
      var(--lmu-raised) 2px 4px
    );
  }
  .tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
  }
  .more {
    display: inline-grid;
    place-items: center;
    width: 34px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: #c9d3cc;
    font: 600 1.125rem/1 var(--lmu-font);
    cursor: pointer;
  }
  .more:hover {
    background: var(--lmu-raised);
    color: var(--lmu-action);
  }
  .chevron {
    display: inline-block;
    transition: transform 0.15s;
  }
  .more[aria-expanded='true'] .chevron {
    transform: rotate(180deg);
  }
  .moves {
    display: flex;
    gap: 4px;
  }
  .moves button {
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1px solid var(--lmu-line);
    border-radius: 6px;
    background: none;
    color: #c9d3cc;
    font: 600 1rem/1 var(--lmu-font);
    cursor: pointer;
  }
  .moves button:hover:not(:disabled) {
    background: var(--lmu-raised);
    color: var(--lmu-action);
  }
  .moves button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .detail {
    grid-column: 2 / -1;
    margin-top: 10px;
    padding: 12px 0 6px;
    border-top: 1px solid var(--lmu-line);
  }
  /* Na tabela o cabeçalho já diz; na lista estreita a palavra aparece. */
  .sr-only,
  .field {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
  .ordering.row {
    grid-template-columns: 34px minmax(0, 1fr) auto;
    align-items: center;
    padding: 5px 4px;
  }
  .ordering .next,
  .ordering .facts {
    display: none;
  }
  /* Pela largura da lista, não da janela: vale com a barra lateral e texto grande. */
  @container projects (max-width: 46rem) {
    .row:not(.ordering) {
      grid-template-columns: 22px minmax(0, 1fr) auto;
      gap: 4px 10px;
      padding: 12px;
      border: 1px solid var(--lmu-line);
      border-radius: 12px;
      background: var(--lmu-surface);
    }
    .rank {
      font-size: 0.875rem;
    }
    .next,
    .facts,
    .detail {
      padding-block: 10px 0;
    }
    .next {
      display: flex;
      flex-wrap: wrap;
      gap: 0 10px;
      align-items: center;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      align-items: baseline;
      border-top: 1px solid var(--lmu-line);
      padding-top: 6px;
    }
    .left,
    .deadline {
      display: flex;
      flex-wrap: wrap;
      gap: 0 8px;
      align-items: baseline;
    }
    .amount {
      width: auto;
      gap: 0 4px;
      font-size: 0.8125rem;
    }
    .amount strong {
      font-size: 0.8125rem;
    }
    .effort,
    .distance,
    .left > .support {
      display: none;
    }
    .field {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
      font-weight: 400;
      color: var(--lmu-muted);
    }
    .tools {
      grid-column: 3;
      grid-row: 1;
      align-self: start;
    }
    .name {
      grid-column: 2;
      grid-row: 1;
    }
    .detail {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .more,
    .moves button {
      width: 44px;
      height: 44px;
    }
    .tools > :global(.context-trigger) {
      min-width: 44px;
      min-height: 44px;
    }
    .when :global(.context-trigger.with-label) {
      min-height: 44px;
    }
  }
</style>
