<script lang="ts">
  import { tick } from 'svelte';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import type { Task } from '$services/db';
  import {
    ageLabel,
    inboxView,
    setTaskDay,
    TRIAGE_DAYS,
    type DayTarget,
  } from '$services/inbox';
  import { dayLabel, minutesLabel, sentence } from '$services/capture';
  import { dateKey } from '$services/rewardService';
  import LineIcon from '$lib/ui/LineIcon.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import Button from '$lib/ui/Button.svelte';
  import DayPicker from './DayPicker.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';

  // Missões › Sem dia (design P2): Caixa de entrada + Algum dia.
  let { snapshot }: { snapshot: JourneySnapshot } = $props();
  const SOMEDAY_PREVIEW = 5;
  const view = $derived(inboxView(snapshot, dateKey()));
  let showAllSomeday = $state(false),
    busy = $state(false),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state('');
  let inboxHeading = $state<HTMLElement>(),
    somedayHeading = $state<HTMLElement>();
  const areaName = (task: Task) =>
    snapshot.areas.find((area) => area.id === (task.areaId ?? 0))?.nome ?? null;
  const meta = (task: Task) =>
    [
      task.estimatedMinutes
        ? minutesLabel(task.estimatedMinutes)
        : 'sem duração',
      areaName(task),
    ]
      .filter(Boolean)
      .join(' · ');
  const somedayShown = $derived(
    showAllSomeday ? view.someday : view.someday.slice(0, SOMEDAY_PREVIEW),
  );

  async function move(
    task: Task,
    target: DayTarget,
    from: 'inbox' | 'someday',
  ) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const undoId = newPlanId();
      await setTaskDay(task.id!, target, undoId);
      const where =
        target === 'someday'
          ? 'Algum dia'
          : target === 'inbox'
            ? 'a Caixa de entrada'
            : dayLabel(target.day, dateKey());
      notice = sentence(`${task.title} foi para ${where}`);
      undo = { id: undoId, text: notice };
      // A linha sai da lista: o foco volta ao título da seção.
      await tick();
      (from === 'inbox' ? inboxHeading : somedayHeading)?.focus();
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível mover.';
    } finally {
      busy = false;
    }
  }
</script>

<div class="undated">
  {#if error}<p role="alert" class="undated-error">{error}</p>{/if}
  <UndoNotice
    class="undated-notice"
    bind:notice
    bind:undo
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
  <div class="undated-columns">
    <section class="inbox" aria-labelledby="inbox-title">
      <header>
        <h2 id="inbox-title" tabindex="-1" bind:this={inboxHeading}>
          <LineIcon name="agenda" size={21} /> Caixa de entrada
        </h2>
        <span>{view.inbox.length} · capturadas, ainda sem decisão</span>
      </header>
      {#if view.inbox.length}<ul>
          {#each view.inbox as item (item.task.id)}<li class="inbox-row">
              <div class="inbox-text">
                <a href={`/missao/${item.task.id}`}>{item.task.title}</a>
                <span class="inbox-meta"
                  >{ageLabel(item)} · {meta(item.task)}{#if item.triage}&nbsp;·
                    entra na triagem da revisão semanal{/if}{#if item.task.importance === 'high'}<span
                      class="badge-high">Importância alta</span
                    >{/if}</span
                >
              </div>
              <div class="inbox-actions">
                <Button
                  variant="secondary"
                  size="s"
                  disabled={busy}
                  aria-label={`Levar ${item.task.title} para hoje`}
                  onclick={() => move(item.task, { day: dateKey() }, 'inbox')}
                  >Hoje</Button
                >
                <DayPicker
                  task={item.task}
                  title={item.task.title}
                  text="Escolher dia"
                  onchoose={(day) => move(item.task, { day }, 'inbox')}
                />
                <Button
                  variant="quiet"
                  size="s"
                  disabled={busy}
                  aria-label={`Mover ${item.task.title} para Algum dia`}
                  onclick={() => move(item.task, 'someday', 'inbox')}
                  >Algum dia</Button
                >
              </div>
            </li>{/each}
        </ul>{:else}<p class="undated-empty">
          Caixa vazia. O que você adicionar sem dia aparece aqui, até você
          decidir quando fazer.
        </p>{/if}
      <p class="undated-hint">
        Sem dia não entra no Hoje nem ganha selo de parada. Com {TRIAGE_DAYS} dias
        na caixa, o item entra na triagem da revisão semanal.
      </p>
    </section>
    <section class="someday" aria-labelledby="someday-title">
      <header>
        <h2 id="someday-title" tabindex="-1" bind:this={somedayHeading}>
          <LineIcon name="manha" size={22} /> Algum dia
        </h2>
        <span
          >{view.someday.length === 1
            ? '1 ideia'
            : `${view.someday.length} ideias`}</span
        >
      </header>
      <p class="someday-note">
        Sem prazo e sem cobrança. Não entram no Hoje nem na triagem.
      </p>
      {#if view.someday.length}<ul>
          {#each somedayShown as task (task.id)}<li class="someday-row">
              <a href={`/missao/${task.id}`}>{task.title}</a>
              <DayPicker
                {task}
                title={task.title}
                text="Trazer para a semana"
                onchoose={(day) => move(task, { day }, 'someday')}
              />
              <ContextMenu label={`Mais ações para ${task.title}`}>
                <Button
                  variant="quiet"
                  onclick={() => move(task, 'inbox', 'someday')}
                  >Voltar para a caixa</Button
                >
              </ContextMenu>
            </li>{/each}
        </ul>
        {#if view.someday.length > SOMEDAY_PREVIEW}<Button
            variant="quiet"
            size="s"
            aria-expanded={showAllSomeday}
            onclick={() => (showAllSomeday = !showAllSomeday)}
            >{showAllSomeday
              ? 'Mostrar menos'
              : `Ver as ${view.someday.length} →`}</Button
          >{/if}
      {:else}<p class="undated-empty">
          Nada por aqui. Escreva “algum dia” ao adicionar para guardar uma ideia
          sem prazo.
        </p>{/if}
    </section>
  </div>
</div>

<style>
  .undated {
    display: grid;
    gap: 18px;
  }
  .undated-columns {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }
  .inbox,
  .someday {
    min-width: 0;
    padding: clamp(12px, 1.5vw, 20px);
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: color-mix(in srgb, var(--lmu-surface) 60%, var(--lmu-bg));
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 14px;
  }
  h2 {
    margin: 0;
    display: inline-flex;
    gap: 10px;
    align-items: center;
    font: 600 1.625rem/1.15 var(--lmu-display);
    color: var(--lmu-text);
  }
  .inbox :global(.line-icon) {
    color: var(--lmu-positive);
  }
  .someday :global(.line-icon) {
    color: var(--lmu-discovery);
  }
  h2:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 3px;
  }
  header span,
  .someday-note,
  .undated-hint,
  .undated-empty {
    font-size: 0.875rem;
    color: var(--lmu-muted);
    line-height: 1.5;
    text-wrap: pretty;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .inbox header {
    padding-bottom: 14px;
    border-bottom: 1px solid var(--lmu-line, #3b5047);
  }
  .inbox-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    min-height: 56px;
    padding: 12px 0;
    border-bottom: 1px solid var(--lmu-line);
  }
  .inbox-text {
    flex: 1 1 260px;
    min-width: 0;
    display: grid;
    gap: 4px;
  }
  .inbox-text a,
  .someday-row a {
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .inbox-text a:hover,
  .someday-row a:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .inbox-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    font-size: 0.82rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .badge-high {
    padding: 0 6px;
    border: 1px solid #ecc36f66;
    border-radius: 4px;
    background: #ecc36f12;
    color: #ead9ad;
    font-size: 0.75rem;
    font-weight: 600;
  }
  .inbox-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
  }
  .someday {
    display: grid;
    gap: 10px;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--lmu-discovery) 8%, var(--lmu-surface)),
      var(--lmu-bg)
    );
  }
  .someday-note {
    margin: 0;
  }
  .someday-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: 52px;
    padding: 8px 0;
    border-top: 1px solid var(--lmu-line, #3b5047);
  }
  .someday-row a {
    flex: 1 1 10rem;
    min-width: 0;
    font-weight: 500;
  }
  .undated-hint {
    margin: 16px 0 0;
    font-size: 0.8125rem;
  }
  .undated-empty {
    margin: 12px 0 0;
    padding: 16px 12px;
    border: 1px dashed var(--lmu-line);
    border-radius: 10px;
    color: var(--lmu-text);
    text-align: center;
    text-wrap: balance;
  }
  .undated-error {
    margin: 0;
    color: var(--lmu-danger, #ffb4a9);
  }
  .undated :global(.undated-notice) {
    margin: 0;
    color: var(--lmu-positive, #7bc4b1);
  }
  @media (max-width: 1180px) {
    .undated-columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 900px) {
    .inbox-actions :global(.lmu-button),
    .inbox-actions :global(.context-trigger),
    .someday-row :global(.context-trigger),
    .someday-row :global(.lmu-button) {
      min-height: 44px;
    }
  }
</style>
