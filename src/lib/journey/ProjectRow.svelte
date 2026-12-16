<script lang="ts">
  // Um projeto ativo na central: lugar, situação, próxima ação, o que falta e
  // prazo, lado a lado. No celular vira um cartão na mesma ordem de leitura.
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
    plural,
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
    /** Celular: só nome e setas, para arrumar várias linhas seguidas. */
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
    draggable={movable && !ordering}
    {ondragstart}
    {ondragend}
  >
    <span class="position"
      ><span class="sr-only">Lugar </span>{row.position}</span
    >{#if movable}<span class="moves"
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
      >{/if}
  </div>
  <div class="name">
    <h2><a href={`/projetos/${row.id}`}>{name}</a></h2>
    <p class="support">
      {#if objective}<span
          >Para <a href={`/evolucao?objetivo=${objective.id}`}
            >{objective.name}</a
          ></span
        >{:else}<span>{row.areaName}</span>{/if}
    </p>
    <p class="support">
      {#if row.staleDays && row.noNext !== 'waiting'}<span class="tag stale"
          >Parado há {row.staleDays} dias</span
        >{:else if !row.started}<span class="tag">Não começou</span
        >{/if}{#if row.stages.current}<span title={row.stages.current.title}
          >Etapa {row.stages.current.position} de {row.stages.total}</span
        >{/if}{#if row.activities.total}<span
          >{row.activities.done} de {plural(
            row.activities.total,
            'atividade feita',
            'atividades feitas',
          )}</span
        >{/if}
    </p>
  </div>
  <div class="next">
    <span class="field">Próxima ação</span>
    {#if row.next}<a class="next-title" href={`/missao/${row.next.taskId}`}
        >{row.next.title}</a
      ><DayPicker
        {task}
        current={row.when === 'today' ? today : row.when}
        title={row.next.title}
        text={`${day} ▾`}
        label={`Dia de ${row.next.title}: ${day}`}
        onchoose={onplace}
      />{#if row.waiting.length}<span class="support"
          >{waitingText(row.waiting[0], today)}</span
        >{/if}{:else if row.noNext === 'waiting'}<a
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
  <div class="left">
    <span class="field">Falta fazer</span>
    {#if row.effort.total}<strong>{effortLabel(row)}</strong><span
        class="effort"
        aria-hidden="true"
        >{#if row.effort.scheduled}<span
            class="dated"
            style:width={`${(row.effort.scheduled / scale) * 100}%`}
          ></span>{/if}{#if row.effort.undated}<span
            class="loose"
            style:width={`${(row.effort.undated / scale) * 100}%`}
          ></span>{/if}</span
      ><span class="support"
        >{!row.effort.undated
          ? 'tudo com dia'
          : row.effort.scheduled
            ? `${minutesLabel(row.effort.undated)} sem dia`
            : 'nada com dia'}</span
      >{#if row.effort.noDuration && row.effort.noDuration < row.effort.count + (row.effort.extra ? 1 : 0)}<span
          class="support">{row.effort.noDuration} sem duração</span
        >{/if}{:else}<span class="support">Nada por fazer</span>{/if}
  </div>
  <div class="deadline">
    <span class="field">Prazo</span>
    {#if row.deadline}<span
        ><strong>{shortDate(row.deadline, today)}</strong>
        <span class="support">{deadlineDistance(row.fit.days)}</span></span
      >{#if row.fit.state !== 'past'}<ProjectFit
          fit={row.fit}
        />{/if}{:else}<span class="support">Sem prazo</span>{/if}
    {#if row.milestone}<span class="support mark"
        >{milestoneText(row.milestone, today)}</span
      >{/if}
  </div>
  <div class="tools">
    <button
      type="button"
      class="more"
      aria-expanded={expanded}
      aria-controls={expanded ? `conta-${row.id}` : undefined}
      aria-label={`Ver a conta de ${name}`}
      onclick={ontoggle}
      >Ver a conta<span class="chevron" aria-hidden="true">⌄</span></button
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
        >{/if}<Button variant="quiet" onclick={onpause}>Pausar…</Button><Button
        variant="quiet"
        onclick={ondropproject}>Deixar de lado…</Button
      ></ContextMenu
    >
  </div>
  {#if expanded}<div class="detail" id={`conta-${row.id}`}>
      <ProjectAccount {row} {objective} {today} />
    </div>{/if}
</li>

<style>
  .row {
    position: relative;
    display: grid;
    grid-template-columns: var(--project-grid);
    gap: 0 20px;
    align-items: start;
    padding: 16px 8px;
    border-bottom: 1px solid var(--lmu-raised);
  }
  .row:hover,
  .row.open {
    background: #0c1a1d;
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
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .rank[draggable='true'] {
    cursor: grab;
  }
  .position {
    min-width: 1.2em;
    font: 500 1.375rem/1.2 var(--lmu-display);
    color: #f1ead6;
    font-variant-numeric: lining-nums tabular-nums;
  }
  .moves {
    display: grid;
  }
  .moves button {
    width: 28px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--lmu-muted);
    font: 600 0.875rem/1 var(--lmu-font);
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
  .name,
  .next,
  .left,
  .deadline {
    display: grid;
    gap: 4px;
    align-content: start;
    justify-items: start;
    min-width: 0;
  }
  h2 {
    margin: 0;
    font: 600 1.0625rem/1.35 var(--lmu-font);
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
  p.support {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
  }
  .row .support a {
    color: #c9d3cc;
  }
  .tag {
    padding: 0 6px;
    border: 1px solid var(--lmu-line);
    border-radius: 4px;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .tag.stale {
    color: #dcd0ee;
    background: #c0afd91a;
    border-color: #c0afd955;
  }
  .next :global(.context-trigger.with-label) {
    min-height: 28px;
    margin-left: -8px;
    padding: 2px 8px;
    border-color: transparent;
    background: none;
    color: #9fd6c8;
    font: 600 0.8125rem var(--lmu-font);
  }
  .next :global(.context-trigger.with-label:hover) {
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
  .effort {
    display: flex;
    gap: 2px;
    width: 100%;
    height: 6px;
    margin: 2px 0;
  }
  .effort span {
    min-width: 2px;
    border-radius: 2px;
  }
  .dated {
    background: var(--lmu-positive);
  }
  .loose {
    background: #4d655e;
  }
  .tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
  }
  .more {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    min-height: 36px;
    padding: 4px 6px;
    border: 0;
    background: none;
    color: #c9d3cc;
    font: 600 0.8125rem var(--lmu-font);
    white-space: nowrap;
    cursor: pointer;
  }
  .more:hover {
    color: var(--lmu-action);
  }
  .chevron {
    display: inline-block;
    transition: transform 0.15s;
  }
  .more[aria-expanded='true'] .chevron {
    transform: rotate(180deg);
  }
  .detail {
    grid-column: 2 / -1;
    margin-top: 16px;
    padding: 16px 0 4px;
    border-top: 1px solid var(--lmu-line);
  }
  /* Na tabela o cabeçalho já diz; no cartão o nome do campo aparece. */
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
  /* Pela largura da lista, não da janela: vale com a barra lateral e texto grande. */
  @container projects (max-width: 54rem) {
    .row {
      grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1fr);
      gap: 10px 12px;
      padding: 14px 0;
    }
    .moves {
      display: none;
    }
    .name {
      grid-column: 2 / -1;
      padding-right: 44px;
    }
    .next {
      grid-column: 2 / -1;
    }
    .field {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
      font-size: 0.75rem;
      color: var(--lmu-muted);
    }
    .next :global(.context-trigger.with-label) {
      min-height: 40px;
    }
    .left {
      grid-column: 2;
    }
    .deadline {
      grid-column: 3;
    }
    .tools {
      display: contents;
    }
    .tools > :global(.context-trigger) {
      position: absolute;
      top: 6px;
      right: -8px;
      min-width: 44px;
      min-height: 44px;
    }
    .more {
      grid-column: 2 / -1;
      justify-self: start;
      min-height: 40px;
      padding: 4px 0;
    }
    .detail {
      grid-column: 1 / -1;
      margin-top: 0;
    }
    .ordering.row {
      grid-template-columns: 28px minmax(0, 1fr) auto;
      align-items: center;
      padding: 8px 0;
    }
    .ordering .rank {
      display: contents;
    }
    .ordering .position {
      grid-column: 1;
      grid-row: 1;
    }
    .ordering .name {
      grid-column: 2;
      grid-row: 1;
      padding-right: 0;
    }
    .ordering .moves {
      display: flex;
      grid-column: 3;
      grid-row: 1;
      gap: 4px;
    }
    .ordering .moves button {
      width: 44px;
      height: 44px;
      border: 1px solid var(--lmu-line);
      font-size: 1.125rem;
    }
    .ordering .support,
    .ordering .next,
    .ordering .left,
    .ordering .deadline,
    .ordering .more,
    .ordering .tools > :global(.context-trigger),
    .ordering .detail {
      display: none;
    }
  }
  /* Entre o celular e a tabela, a próxima ação fica ao lado do nome. */
  @container projects (min-width: 36rem) and (max-width: 54rem) {
    .row:not(.ordering) .name {
      grid-column: 2;
      padding-right: 0;
    }
    .row:not(.ordering) .next {
      grid-column: 3;
      padding-right: 44px;
    }
  }
</style>
