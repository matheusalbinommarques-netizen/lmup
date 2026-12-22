<script lang="ts">
  import { countLabel } from '$lib/plural';
  import { todayView } from './todayView';
  import { DEFAULT_MINUTES } from '$services/dayOrder';
  import { dayPlansQuery, type DayPlan } from '$services/dayLoads';
  import DayCapacity from './DayCapacity.svelte';
  import DayTimeDialog from './DayTimeDialog.svelte';
  import ReplanDialog from './ReplanDialog.svelte';
  import MergeDialog from './MergeDialog.svelte';
  import MissionActions from './MissionActions.svelte';
  import ListHeading from './ListHeading.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import { routineTally } from '$services/routineTally';
  import type { Snippet } from 'svelte';
  import { operationalRow } from '$services/operationalPlanning';
  import { currentOccurrences } from '$services/occurrenceService';
  let mergeOpen = $state(false),
    mergeSource = $state('');
  import { timeEntry } from '$lib/ui/timeEntry';
  import { isOpenSession } from '$services/sessionLifecycle';
  import SessionSelection from './SessionSelection.svelte';
  import EndSessionButton from './EndSessionButton.svelte';
  import { areaIconKey } from '$services/areaIcons';
  import { onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import LineIcon from '$lib/ui/LineIcon.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import OccurrenceRow from '$lib/ui/OccurrenceRow.svelte';
  import ObjectiveLink from '$lib/objectives/ObjectiveLink.svelte';
  import DayProgress from '$lib/ui/DayProgress.svelte';
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  import { liveQuery } from 'dexie';
  import { goto } from '$app/navigation';
  import { executionHref, selectionHref } from './dayQueue';
  import { db } from '$services/db';
  import { dateKey } from '$services/rewardService';
  import { addCalendarDays } from '$services/calendar';
  import {
    plannedOccurrences,
    ensureOccurrence,
  } from '$services/occurrenceService';
  import SessionSummary from './SessionSummary.svelte';
  import { saveSession } from '$services/savedSessionService';
  import { saveRoutine, setRoutineStatus } from '$services/routineService';
  import { routineDraftFromSession } from '$services/routineBlocks';
  import { discardDraftMissions } from '$services/taskRemoval';
  import { WEEKDAYS, routineRecurrenceLabel } from '$services/recurrence';
  import { freeSlot, recommendations } from '$services/productivityInsights';
  import type {
    Occurrence,
    Routine,
    SavedMissionSession,
  } from '$services/productivityTypes';
  import type { Task } from '$services/db';
  import Button from '$lib/ui/Button.svelte';
  import QuickCreate from './QuickCreate.svelte';
  import type { JourneySnapshot } from '$services/journeyQuery';
  let {
    view,
    snapshot,
    notices,
  }: {
    view: 'agenda' | 'routines' | 'sessions';
    snapshot: JourneySnapshot;
    /** Avisos da tela que hospeda, abaixo do título de Rotinas. */
    notices?: Snippet;
  } = $props();
  let day = $state(dateKey()),
    rows = $state<Occurrence[]>([]),
    contextRows = $state<Occurrence[]>([]),
    routines = $state<Routine[]>([]);
  let selected = $state<string[]>([]),
    error = $state(''),
    notice = $state(''),
    busy = $state(false);
  let tasks = $state<Task[]>([]),
    routineId = $state(''),
    routineName = $state(''),
    routineArea = $state('0'),
    description = $state('');
  let frequency = $state('weekdays');
  let days = $state<number[]>([1, 2, 3, 4, 5]),
    start = $state(dateKey()),
    entries = $state<
      { taskId: number; time: string | null; days?: number[] | null }[]
    >([]);
  let routineRevision = $state<number>(),
    editing = $state(false),
    quota = $state(2),
    period = $state(30);
  let editTask = $state<Task>(),
    editOpen = $state(false),
    dismiss = $state<string[]>([]);
  let sessions = $state<SavedMissionSession[]>([]);
  let managedSession = $state<SavedMissionSession>(),
    addOpen = $state(false);
  let routineSearch = $state('');
  let creatingForRoutine = $state(false);
  // Missions created inside this routine editor; they only stay if the routine is saved with them.
  let draftMissions = $state<number[]>([]);
  guardUpdates(() => editing || editOpen || busy);
  const routineDraft = () =>
    JSON.stringify([
      routineName,
      description,
      routineArea,
      frequency,
      start,
      quota,
      period,
      $state.snapshot(days),
      $state.snapshot(entries),
    ]);
  let routineBefore = '';
  warnUnsaved(
    () => editing && !busy && routineDraft() !== routineBefore,
    (to) =>
      to.pathname === page.url.pathname &&
      to.searchParams.get('view') === 'routines',
  );
  $effect(() => {
    void snapshot;
    const date = page.url.searchParams.get('date');
    if (!date) day = dateKey();
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) day = date;
  });
  // O dia com a mesma conta da Semana (linhas, carga e tempo disponível).
  let plan = $state.raw<DayPlan | null>(null),
    replanOpen = $state(false),
    timeOpen = $state(false);
  $effect(() => {
    if (view !== 'agenda') return;
    const sub = dayPlansQuery(day, 1).subscribe({
      next: (value) => (plan = value[0] ?? null),
      error: () => (plan = null),
    });
    return () => sub.unsubscribe();
  });
  const tight = $derived(!!plan && (!!plan.fit.over || !!plan.fit.usedReserve));
  const dayRows = $derived(
    day === dateKey()
      ? todayView(snapshot, day).planned
      : plan?.date === day
        ? plan.rows
        : [],
  );
  const completedDay = $derived(
    dayRows.filter((row) => row.status === 'completed').length,
  );
  const listedRoutines = $derived(
    routines.filter((routine) => !routine.mergedInto),
  );
  const currentRoutines = $derived(
    listedRoutines.filter((routine) => routine.status !== 'archived'),
  );
  const archivedRoutines = $derived(
    listedRoutines.filter((routine) => routine.status === 'archived'),
  );
  const activeRoutines = $derived(
    currentRoutines.filter((routine) => routine.status === 'active').length,
  );
  let expanded = $state<string | null>(null);
  const DAY_LETTERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const firstTime = (routine: Routine) =>
    routine.entries
      .map((entry) => entry.time)
      .filter((time): time is string => !!time)
      .sort()[0];
  const activityNames = (routine: Routine) =>
    routine.entries
      .map((entry) => tasks.find((task) => task.id === entry.taskId)?.title)
      .filter(Boolean)
      .join(' · ');
  const currentOf = (routine: Routine) =>
    snapshot.plannedToday.filter(
      (row) =>
        snapshot.tasks.find((task) => task.id === row.taskId)?.routineId ===
          routine.id &&
        !row.supersededBy &&
        !['discarded', 'excused'].includes(row.status),
    );
  const preservedOf = (routine: Routine) =>
    sessions.filter(
      (session) =>
        session.status !== 'ended' &&
        session.occurrenceIds.some(
          (id) =>
            snapshot.occurrences.find((row) => row.id === id)?.routineId ===
            routine.id,
        ),
    );
  async function executeRoutine(routine: Routine) {
    const candidates = await currentOccurrences();
    await executeSelection(
      candidates.filter(
        (row) =>
          row.routineId === routine.id &&
          row.status !== 'completed' &&
          operationalRow(
            row,
            snapshot.tasks.find((task) => task.id === row.taskId)!,
            dateKey(),
          ),
      ),
      'Nada desta rotina para hoje.',
    );
  }
  const orderedSessions = $derived(
    sessions
      .filter(isOpenSession)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  const availableTasks = $derived(
    tasks.filter(
      (task) =>
        !task.archived &&
        !task.reviewEnabled &&
        (!task.routineId || task.routineId === routineId) &&
        !entries.some((entry) => entry.taskId === task.id) &&
        task.title
          .toLocaleLowerCase('pt-BR')
          .includes(routineSearch.toLocaleLowerCase('pt-BR')),
    ),
  );
  // A semana é o planejador da Semana (lote 5b); aqui fica só o dia.
  function navigate(date: string) {
    const url = new URL(page.url.href);
    url.searchParams.set('view', 'agenda');
    url.searchParams.set('date', date);
    url.searchParams.set('mode', 'day');
    void goto(url.pathname + url.search, { reset: false });
  }
  function addedMission(id: number, time: string | null = null) {
    if (creatingForRoutine && !entries.some((entry) => entry.taskId === id)) {
      entries = [...entries, { taskId: id, time }];
      draftMissions = [...draftMissions, id];
    }
    creatingForRoutine = false;
    notice =
      'Missão criada e adicionada à sequência. Salve a rotina para aplicar o vínculo.';
  }
  const areaName = (row: Occurrence) =>
    snapshot.areas.find((area) => area.id === row.areaId)?.nome ?? 'Geral';
  const iconKey = (row: Occurrence) =>
    areaIconKey(
      tasks.find((task) => task.id === row.taskId),
      snapshot.areas,
      snapshot.profile?.generalAreaIconKey,
    );
  function editFuture(row: Occurrence) {
    creatingForRoutine = false;
    editTask = tasks.find((task) => task.id === row.taskId);
    editOpen = true;
  }

  let timer: ReturnType<typeof setInterval>;
  let now = $state(new Date());
  $effect(() => {
    const from = day;
    const to = day;
    const sub = liveQuery(async () => ({
      rows: await plannedOccurrences(addCalendarDays(from, -7), to),
      routines: await db.routines.toArray(),
      tasks: await db.tasks.toArray(),
      sessions: await db.savedMissionSessions.toArray(),
    })).subscribe({
      next: (data) => {
        const activeRows = data.rows.filter((row) =>
          data.tasks.some((task) => task.id === row.taskId && !task.archived),
        );
        contextRows = activeRows;
        rows = activeRows.filter(
          (row) =>
            row.plannedDate >= from &&
            (row.value > 0 ||
              row.originDate !== row.plannedDate ||
              data.tasks.some(
                (task) =>
                  task.id === row.taskId &&
                  (!!task.plannedDate || !!task.recurrence),
              )),
        );
        error = '';
        routines = data.routines;
        tasks = data.tasks;
        sessions = data.sessions;
      },
      error: (cause) =>
        (error =
          cause instanceof Error
            ? cause.message
            : 'Não foi possível ler o planejamento.'),
    });
    return () => sub.unsubscribe();
  });
  onMount(() => {
    timer = setInterval(() => (now = new Date()), 30000);
    return () => clearInterval(timer);
  });
  const tips = $derived(
    recommendations(day === dateKey() ? dayRows : contextRows, now).filter(
      (tip) => !dismiss.includes(tip.id),
    ),
  );
  async function run(work: () => Promise<unknown>, message = '') {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await work();
      if (message) notice = message;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
  async function open(row: Occurrence) {
    await run(async () => {
      await ensureOccurrence(row.taskId, row.originDate, row.reconstructed);
      // Completed or past history keeps the record page; the rest is executed
      // on the single execution screen (lote 3).
      await goto(
        row.status === 'completed' || row.supersededBy || row.skipped
          ? '/ocorrencia/' + encodeURIComponent(row.id)
          : executionHref(row.id),
      );
    });
  }
  // O foco acompanha o formulário da rotina: entra no nome e volta ao botão
  // que o abriu; antes ficava na lista, e o teclado seguia no lugar errado.
  let routineNameInput = $state<HTMLInputElement>(),
    newRoutineButton = $state<HTMLElement>();
  let routineOpener: Element | null = null;
  async function closeRoutineForm() {
    editing = false;
    await tick();
    const target = routineOpener?.isConnected
      ? routineOpener
      : newRoutineButton?.querySelector('button');
    routineOpener = null;
    (target as HTMLElement | null | undefined)?.focus();
  }
  async function editRoutine(listed?: Routine) {
    // Reopening while a save is still running would be closed by that save.
    if (busy) return;
    const active = document.activeElement;
    // Aberta pelo ⋯ da rotina: o item some com o menu; o foco volta ao ⋯.
    const menu = active?.closest('[popover]');
    routineOpener = menu
      ? document.querySelector(`[aria-controls="${menu.id}"]`)
      : active instanceof HTMLButtonElement
        ? active
        : null;
    // The list may lag a revision saved a moment ago; open what is stored.
    const row = listed
      ? ((await db.routines.get(listed.id)) ?? listed)
      : undefined;
    routineId = row?.id ?? crypto.randomUUID();
    routineName = row?.name ?? '';
    description = row?.description ?? '';
    routineArea = String(row?.defaultAreaId ?? 0);
    days = [...(row?.days ?? [1, 2, 3, 4, 5])];
    frequency =
      days.length === 7 ? 'daily' : days.length === 1 ? 'weekly' : 'weekdays';
    start = row?.startDate ?? dateKey();
    entries =
      row?.entries.map(({ taskId, time, days }) => ({
        taskId,
        time,
        days: days ? [...days] : null,
      })) ?? [];
    routineRevision = row?.revision;
    quota = row?.pauseQuota ?? 2;
    period = row?.pausePeriodDays ?? 30;
    draftMissions = [];
    routineBefore = routineDraft();
    editing = true;
    await tick();
    routineNameInput?.focus();
  }
  // A selection opens the execution screen with its own queue (lote 5c);
  // saved sessions only come from before and can become routines.
  async function executeSelection(
    occurrences: Occurrence[],
    empty = 'Nada pendente nesta seleção.',
  ) {
    await run(async () => {
      const href = await selectionHref(occurrences);
      if (!href) throw new Error(empty);
      await goto(href);
    });
  }
  // "Salvar como rotina" (lote 5c): the editor opens with the session's
  // missions, without time; nothing is saved until the routine is.
  let fromSession = $state(''),
    leftOut = $state<{ title: string; reason: string }[]>([]);
  async function routineFromSession(id: string) {
    const session = await db.savedMissionSessions.get(id);
    if (!session) {
      error = 'Esta sessão não está mais disponível.';
      return;
    }
    const occurrences = (
      await db.occurrences.bulkGet(session.occurrenceIds)
    ).filter((row): row is Occurrence => !!row);
    const draft = routineDraftFromSession(
      session,
      occurrences,
      snapshot.tasks,
      snapshot.routines,
    );
    await editRoutine();
    routineName = draft.name;
    entries = draft.entries;
    leftOut = draft.left;
    fromSession = session.name;
  }
  let sessionDraftRead = '';
  $effect(() => {
    const id = page.url.searchParams.get('deSessao');
    if (view !== 'routines' || !id || id === sessionDraftRead || !snapshot)
      return;
    sessionDraftRead = id;
    void routineFromSession(id).then(() => {
      const url = new URL(page.url.href);
      url.searchParams.delete('deSessao');
      void goto(url.pathname + url.search, {
        replace: true,
        reset: false,
      });
    });
  });
  async function saveRoutineForm(event: SubmitEvent) {
    event.preventDefault();
    await run(async () => {
      await saveRoutine({
        id: routineId,
        name: routineName,
        defaultAreaId: Number(routineArea),
        description,
        days,
        startDate: start,
        entries,
        status:
          routines.find((row) => row.id === routineId)?.status ?? 'active',
        expectedRevision: routineRevision,
        pauseQuota: quota,
        pausePeriodDays: period,
      });
      // Created here but removed from the sequence before saving: not created.
      await discardDraftMissions(
        draftMissions.filter((id) => !entries.some((e) => e.taskId === id)),
      );
      draftMissions = [];
      await closeRoutineForm();
      fromSession = '';
      leftOut = [];
    }, 'Rotina salva. Ocorrências iniciadas e histórico foram preservados.');
  }
  async function cancelRoutineForm() {
    if (busy) return;
    fromSession = '';
    leftOut = [];
    if (!draftMissions.length) {
      await closeRoutineForm();
      return;
    }
    await run(async () => {
      const kept = await discardDraftMissions(draftMissions);
      draftMissions = [];
      await closeRoutineForm();
      if (kept.length)
        notice =
          'Rotina cancelada. Missões que já tinham progresso foram mantidas.';
    });
  }
  function earliestSlot(date: string) {
    if (date !== dateKey() || now.getHours() < 8) return '08:00';
    return (
      String(now.getHours()).padStart(2, '0') +
      ':' +
      String(now.getMinutes()).padStart(2, '0')
    );
  }
  function move(index: number, direction: number) {
    const next = [...entries];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    entries = next;
  }
  let routineSequence = $state<HTMLOListElement>();
  // Reordering and removing replace the focused control, so focus is restored by hand.
  function entryRow(taskId: number | undefined) {
    return routineSequence?.querySelector(`[data-task-id="${taskId}"]`);
  }
  async function moveEntry(index: number, direction: number) {
    const { taskId } = entries[index];
    move(index, direction);
    await tick();
    const button = (step: number) =>
      entryRow(taskId)?.querySelector<HTMLButtonElement>(
        `[data-move="${step}"]`,
      );
    const same = button(direction);
    (same?.disabled ? button(-direction) : same)?.focus();
  }
  async function removeEntry(index: number) {
    entries = entries.filter((_, position) => position !== index);
    await tick();
    const neighbor = entries[Math.min(index, entries.length - 1)];
    const target =
      entryRow(neighbor?.taskId)?.querySelector<HTMLButtonElement>(
        'button:enabled',
      ) ??
      routineSequence
        ?.closest('form')
        ?.querySelector<HTMLButtonElement>('[data-sequence-create]');
    target?.focus();
  }
</script>

{#snippet routineSummary()}{countLabel(
    activeRoutines,
    'ativa',
    'ativas',
  )}{#if currentRoutines.length > activeRoutines}
    · {countLabel(
      currentRoutines.length - activeRoutines,
      'pausada',
      'pausadas',
    )}{/if}{/snippet}
{#snippet routineHeadActions()}<span bind:this={newRoutineButton}
    ><Button onclick={() => editRoutine()}>Nova rotina</Button></span
  >{/snippet}

{#snippet routineRow(routine: Routine)}
  {@const tally = routineTally(routine, snapshot.occurrences, dateKey())}
  {@const preserved = preservedOf(routine)}
  {@const names = activityNames(routine)}
  <article
    class="routine-card"
    class:chosen={editing && routineId === routine.id}
    aria-label={routine.name}
  >
    <div class="routine-title">
      <button class="routine-name" onclick={() => editRoutine(routine)}
        >{routine.name}</button
      ><small
        >{#if routine.status !== 'active'}<strong
            >{routine.status === 'paused' ? 'Pausada' : 'Arquivada'}</strong
          > ·
        {/if}{names || 'sem atividades'}</small
      >
    </div>
    <span
      class="routine-days"
      role="img"
      aria-label={routineRecurrenceLabel(routine.days)}
      >{#each DAY_LETTERS as letter, index (index)}<i
          class:on={routine.days.includes(index)}>{letter}</i
        >{/each}</span
    >
    <span class="routine-time"
      ><span class="cell-label">Começa</span>
      {firstTime(routine) ?? 'sem hora'}</span
    >
    <span class="routine-tally"
      ><span class="cell-label">Em 4 semanas</span>
      {#if tally.opportunities}<strong
          >{tally.done} de {tally.opportunities}</strong
        ><span class="mini" aria-hidden="true"
          ><i style:width={`${(tally.done / tally.opportunities) * 100}%`}
          ></i></span
        >{:else}<span class="none">sem conta ainda</span>{/if}</span
    >
    <div class="routine-serves">
      <span class="cell-label">Serve a</span>
      <ObjectiveLink compact kind="routine" target={routine.id} />
    </div>
    <ContextMenu label={`Opções de ${routine.name}`}>
      <Button variant="quiet" onclick={() => editRoutine(routine)}
        >Editar rotina</Button
      >
      <Button
        variant="quiet"
        disabled={busy}
        onclick={() => executeRoutine(routine)}>Executar rotina</Button
      >
      <Button
        variant="quiet"
        aria-expanded={expanded === routine.id}
        onclick={() => (expanded = expanded === routine.id ? null : routine.id)}
        >{expanded === routine.id
          ? 'Esconder missões vigentes'
          : 'Missões vigentes'}</Button
      >
      <Button
        variant="quiet"
        onclick={() =>
          run(
            () =>
              setRoutineStatus(
                routine.id,
                routine.status === 'active' ? 'paused' : 'active',
                routine.revision,
              ),
            'Estado da rotina atualizado.',
          )}
        >{routine.status === 'active'
          ? 'Pausar rotina'
          : 'Ativar rotina'}</Button
      >
      {#if routine.status !== 'archived'}<Button
          variant="quiet"
          disabled={busy}
          onclick={() => {
            mergeSource = routine.id;
            mergeOpen = true;
          }}>Mesclar rotina</Button
        >
        <Button
          variant="quiet"
          onclick={() =>
            run(
              () => setRoutineStatus(routine.id, 'archived', routine.revision),
              'Rotina arquivada; histórico preservado.',
            )}>Arquivar</Button
        >{/if}
    </ContextMenu>
    {#if preserved.length}<details class="routine-more">
        <summary>Execuções preservadas</summary>
        {#each preserved as saved (saved.id)}<p class="lmu-hint">
            {[
              ...new Set(
                saved.occurrenceIds
                  .map(
                    (id) =>
                      snapshot.occurrences.find((row) => row.id === id)
                        ?.originDate,
                  )
                  .filter(Boolean),
              ),
            ].join(' · ')} · {saved.status === 'paused'
              ? 'Sessão pausada'
              : 'Sessão em andamento'}
          </p>
          <Button
            variant="secondary"
            size="s"
            disabled={busy}
            onclick={() =>
              run(async () => {
                await saveSession(
                  { ...saved, status: 'active' },
                  saved.revision,
                );
                await goto('/sessoes');
              })}>Retomar execução preservada</Button
          >{/each}
      </details>{/if}
    {#if expanded === routine.id}<section
        class="routine-more"
        aria-label={`Missões vigentes de ${routine.name}`}
      >
        {#each currentOf(routine) as row (row.id)}<div
            class="routine-current-mission"
          >
            <strong>{row.title}</strong><small class="mission-state"
              >{row.skipped
                ? 'Pulada'
                : row.status === 'completed'
                  ? 'Concluída'
                  : 'Pendente'}</small
            >
            <MissionActions {row} recurring={true} disabled={busy} />
          </div>{:else}<p class="lmu-hint">
            Nenhuma missão desta rotina para hoje.
          </p>{/each}
      </section>{/if}
  </article>
{/snippet}

<section class="productivity-workspace">
  {#if view === 'routines'}<ListHeading
      title="Rotinas"
      sub={listedRoutines.length ? routineSummary : undefined}
      actions={routineHeadActions}
    />{@render notices?.()}{/if}
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  <p role="status" class="workspace-notice">{notice}</p>
  {#if view === 'agenda'}
    <div class="workspace-controls date-navigation">
      <Button
        variant="secondary"
        aria-label="Período anterior"
        onclick={() => navigate(addCalendarDays(day, -1))}>‹</Button
      >
      <label
        >Data da agenda<input
          type="date"
          value={day}
          onchange={(event) => navigate(event.currentTarget.value)}
        /></label
      >
      <Button
        variant="secondary"
        aria-label="Próximo período"
        onclick={() => navigate(addCalendarDays(day, 1))}>›</Button
      >
      <Button variant="quiet" onclick={() => navigate(dateKey())}>Hoje</Button>
      <Button
        variant="secondary"
        onclick={() => goto('/missoes?view=agenda', { reset: false })}
        >Ver a semana</Button
      >
    </div>
    <div class="daily-agenda">
      <aside class="agenda-summary rpg-frame">
        <h2>Progresso do dia</h2>
        <DayProgress completed={completedDay} total={dayRows.length} />
        <p>
          {new Date(day + 'T12:00:00').toLocaleDateString('pt-BR', {
            weekday: 'long',
            day: '2-digit',
            month: 'long',
          })}
        </p>
        <small
          >Horários são inícios desejados. Seu progresso permanece na missão.</small
        >
      </aside>
      <div class="timeline">
        {#if plan && plan.date === day && (plan.load.count || plan.fit.available !== null)}<DayCapacity
            load={plan.load}
            fit={plan.fit}
            >{#snippet actions()}{#if day >= dateKey()}{#if plan!.load.pending}<Button
                    size="s"
                    variant={tight ? 'secondary' : 'quiet'}
                    onclick={() => (replanOpen = true)}
                    >{tight
                      ? 'Ver o que pode sair'
                      : 'Replanejar o dia'}</Button
                  >{/if}<Button
                  size="s"
                  variant="quiet"
                  onclick={() => (timeOpen = true)}
                  >{plan!.fit.available === null
                    ? 'Definir tempo disponível'
                    : 'Mudar tempo do dia'}</Button
                >{/if}{/snippet}</DayCapacity
          >{/if}
        {#if selected.length}<Button
            disabled={busy}
            onclick={() =>
              executeSelection(
                dayRows.filter((row) => selected.includes(row.id)),
              )}>Executar seleção ({selected.length})</Button
          >{/if}
        {#each ['timed', 'flexible'] as group (group)}
          {@const groupRows = dayRows.filter((row) =>
            group === 'timed' ? !!row.plannedTime : !row.plannedTime,
          )}
          {#if groupRows.length}
            <h2 class="timeline-label">
              <ApprovedIcon name="agenda" size={18} />{group === 'timed'
                ? 'Com horário'
                : 'Horário flexível'}<span>{groupRows.length}</span>
            </h2>
            {#each groupRows as row (row.id)}
              <div class="timeline-entry">
                <OccurrenceRow
                  {row}
                  iconKey={iconKey(row)}
                  area={areaName(row)}
                  {busy}
                  checked={selected.includes(row.id)}
                  onselect={(checked) =>
                    (selected = checked
                      ? [...selected, row.id]
                      : selected.filter((id) => id !== row.id))}
                  onopen={() => open(row)}
                  onedit={() => editFuture(row)}
                />
              </div>
            {/each}
          {/if}
        {/each}
        {#if !dayRows.length}<p class="workspace-empty">
            Sem compromissos neste dia. Sua agenda está livre para planejar.
          </p>{/if}
      </div>
    </div>
    <details class="secondary-tools">
      <summary>Sugestões de planejamento</summary>
      {#each tips as tip (tip.id)}<p>
          <strong>{tip.title}</strong> · {tip.reason}<Button
            variant="quiet"
            onclick={() => (dismiss = [...dismiss, tip.id])}
            >Dispensar sugestão</Button
          >
        </p>{/each}
      <p class="lmu-hint">
        Janela inicial: 08h–22h. Sem duração, a sugestão conta 15 minutos;
        nenhum horário é aplicado automaticamente.
      </p>
      {#each rows
        .filter((row) => row.plannedDate >= dateKey() && !row.plannedTime && !['completed', 'discarded', 'excused'].includes(row.status))
        .slice(0, 3) as row (row.id)}<p>
          {row.title}: {freeSlot(
            contextRows,
            row.plannedDate,
            row.estimatedMinutes || DEFAULT_MINUTES,
            earliestSlot(row.plannedDate),
          ) ?? 'sem intervalo encontrado'} · para sua revisão.
        </p>{/each}
    </details>
    <ReplanDialog bind:open={replanOpen} date={day} {snapshot} />
    <DayTimeDialog
      bind:open={timeOpen}
      date={day}
      profile={snapshot.profile}
      onsaved={(text) => (notice = text)}
    />
  {:else if view === 'routines'}
    <div class="routine-workspace" class:editing>
      <div class="routine-list">
        {#if currentRoutines.length}<div
            class="routine-labels"
            aria-hidden="true"
          >
            <span>Rotina</span><span>Dias</span><span>Começa</span><span
              >Feita em 4 semanas</span
            ><span>Serve a</span>
          </div>{/if}
        {#each currentRoutines as routine (routine.id)}{@render routineRow(
            routine,
          )}{/each}
        {#if !currentRoutines.length}<p class="workspace-empty routine-empty">
            <LineIcon name="recorrencia" size={30} />
            {listedRoutines.length
              ? 'Nenhuma rotina ativa ou pausada.'
              : 'Uma rotina junta atividades que se repetem nos mesmos dias. Monte sua primeira sequência de atividades.'}
          </p>{/if}
        {#if archivedRoutines.length}<details class="routine-archived">
            <summary>Arquivadas ({archivedRoutines.length})</summary>
            {#each archivedRoutines as routine (routine.id)}{@render routineRow(
                routine,
              )}{/each}
          </details>{/if}
      </div>
      {#if editing}<form
          class="rpg-frame routine-form"
          onsubmit={saveRoutineForm}
        >
          <h2>{routineRevision ? 'Editar rotina' : 'Montar rotina'}</h2>
          {#if fromSession}<div class="from-session" role="status">
              <p>
                Missões da sessão “{fromSession}”, sem horário. Escolha os dias
                da rotina; a sessão continua no histórico.
              </p>
              {#if leftOut.length}<p>
                  Ficaram de fora: {leftOut
                    .map((item) => `${item.title} (${item.reason})`)
                    .join('; ')}.
                </p>{/if}
            </div>{/if}
          <div class="routine-fields">
            <label
              >Nome da rotina<input
                bind:this={routineNameInput}
                maxlength="160"
                bind:value={routineName}
                required
              /></label
            >
            <label
              >Área padrão para novas missões<select bind:value={routineArea}
                ><option value="0">Geral</option
                >{#each snapshot.areas as area (area.id)}<option
                    value={String(area.id)}>{area.nome}</option
                  >{/each}</select
              ></label
            >
          </div>
          <p class="lmu-hint">
            Novas missões começam nesta área. Você pode alterá-la em cada
            missão; as já cadastradas mantêm sua área.
          </p>
          <div class="routine-fields routine-calendar">
            <label
              >Recorrência da rotina<select
                bind:value={frequency}
                onchange={() => {
                  if (frequency === 'daily') days = [0, 1, 2, 3, 4, 5, 6];
                  else if (frequency === 'weekly') days = [days[0] ?? 1];
                  else if (days.length === 7) days = [1, 2, 3, 4, 5];
                }}
                ><option value="daily">Diariamente</option><option
                  value="weekdays">Dias específicos da semana</option
                ><option value="weekly">Semanalmente</option></select
              ></label
            >
            <label
              >Início da rotina<input
                type="date"
                bind:value={start}
                required
              /></label
            >
          </div>
          {#if frequency === 'weekdays'}
            <fieldset class="weekday-picker">
              <legend>Dias de execução</legend
              >{#each WEEKDAYS as weekday (weekday.value)}<label
                  class:chosen={days.includes(weekday.value)}
                  ><input
                    type="checkbox"
                    checked={days.includes(weekday.value)}
                    onchange={(event) =>
                      (days = event.currentTarget.checked
                        ? [...days, weekday.value]
                        : days.filter((day) => day !== weekday.value))}
                  />{weekday.short}</label
                >{/each}
            </fieldset>
          {:else if frequency === 'weekly'}<label
              >Dia da rotina<select
                value={days[0] ?? 1}
                onchange={(event) =>
                  (days = [Number(event.currentTarget.value)])}
                >{#each WEEKDAYS as weekday (weekday.value)}<option
                    value={weekday.value}>{weekday.label}</option
                  >{/each}</select
              ></label
            >{/if}
          <p class="lmu-hint">
            {routineRecurrenceLabel(days)}. Missões sem dias personalizados
            seguem esta recorrência. Ajuste dias e horários em cada atividade
            quando precisar.
          </p>
          <div class="sequence-heading">
            <h3>Sequência de missões ({entries.length})</h3>
            <Button
              variant="secondary"
              data-sequence-create
              onclick={() => {
                creatingForRoutine = true;
                editTask = undefined;
                editOpen = true;
              }}
              ><ApprovedIcon name="criar" size={22} />Criar missão na rotina</Button
            >
          </div>
          <ol class="routine-sequence" bind:this={routineSequence}>
            {#each entries as entry, index (entry.taskId)}{@const task =
                tasks.find((task) => task.id === entry.taskId)}
              <li data-task-id={entry.taskId}>
                <span class="sequence-number">{index + 1}</span><ApprovedIcon
                  name={areaIconKey(
                    task,
                    snapshot.areas,
                    snapshot.profile?.generalAreaIconKey,
                  )}
                  size={32}
                /><span class="sequence-title"
                  >{task?.title ?? 'Missão criada'}<small
                    >{snapshot.areas.find((area) => area.id === task?.areaId)
                      ?.nome ?? 'Geral'}</small
                  ></span
                ><input
                  type="text"
                  inputmode="numeric"
                  use:timeEntry
                  maxlength="5"
                  pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
                  placeholder="HH:mm"
                  aria-label={`Horário de ${task?.title ?? 'missão'}`}
                  value={entry.time ?? ''}
                  onchange={(event) =>
                    (entries = entries.map((item, i) =>
                      i === index
                        ? { ...item, time: event.currentTarget.value || null }
                        : item,
                    ))}
                />
                <div class="sequence-actions">
                  <Button
                    variant="quiet"
                    aria-label={`Editar ${task?.title ?? 'missão'}`}
                    disabled={!task || task.archived}
                    onclick={() => {
                      creatingForRoutine = false;
                      editTask = task;
                      editOpen = true;
                    }}>Editar</Button
                  >
                  <Button
                    variant="quiet"
                    disabled={index === 0}
                    aria-label={`Mover ${task?.title} para cima`}
                    data-move={-1}
                    onclick={() => moveEntry(index, -1)}>↑</Button
                  ><Button
                    variant="quiet"
                    disabled={index === entries.length - 1}
                    aria-label={`Mover ${task?.title} para baixo`}
                    data-move={1}
                    onclick={() => moveEntry(index, 1)}>↓</Button
                  ><Button
                    variant="quiet"
                    aria-label={`Remover ${task?.title} da sequência`}
                    onclick={() => removeEntry(index)}
                    ><ApprovedIcon name="excluir" size={22} /></Button
                  >
                </div>
                <div class="entry-days">
                  <label
                    ><input
                      type="checkbox"
                      aria-label={`Usar dias personalizados para ${task?.title ?? 'missão'}`}
                      checked={entry.days != null}
                      onchange={(event) =>
                        (entries = entries.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                days: event.currentTarget.checked
                                  ? [...days]
                                  : null,
                              }
                            : item,
                        ))}
                    />Usar dias personalizados</label
                  >
                  {#if entry.days != null}<div
                      class="weekday-picker"
                      role="group"
                      aria-label={`Dias de ${task?.title ?? 'missão'}`}
                    >
                      {#each WEEKDAYS as weekday (weekday.value)}<label
                          ><input
                            type="checkbox"
                            checked={entry.days.includes(weekday.value)}
                            onchange={(event) =>
                              (entries = entries.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      days: event.currentTarget.checked
                                        ? [...(item.days ?? []), weekday.value]
                                        : (item.days ?? []).filter(
                                            (day) => day !== weekday.value,
                                          ),
                                    }
                                  : item,
                              ))}
                          />{weekday.short}</label
                        >{/each}
                    </div>{:else}<small>Segue a periodicidade da rotina.</small
                    >{/if}
                </div>
              </li>{/each}
          </ol>
          <details class="mission-search">
            <summary>Adicionar missão existente</summary>
            <label
              ><span class="sr-only">Buscar missão existente</span><input
                type="search"
                bind:value={routineSearch}
                placeholder="Buscar nas suas missões…"
              /></label
            >
            <div class="mission-results">
              {#each availableTasks.slice(0, 6) as task (task.id)}<button
                  type="button"
                  onclick={() =>
                    (entries = [
                      ...entries,
                      { taskId: task.id!, time: task.plannedTime ?? null },
                    ])}
                  ><ApprovedIcon
                    name={areaIconKey(
                      task,
                      snapshot.areas,
                      snapshot.profile?.generalAreaIconKey,
                    )}
                    size={28}
                  />{task.title}<span>Adicionar +</span></button
                >{/each}{#if !availableTasks.length}<p class="lmu-hint">
                  Nenhuma missão disponível nesta busca. Você pode criar uma
                  nova.
                </p>{/if}
            </div>
          </details>
          <details>
            <summary>Descrição e pausas justificadas</summary><label
              >Descrição<textarea bind:value={description}></textarea></label
            >
            <p class="lmu-hint">
              Pausas não contam como execução nem concedem recursos.
            </p>
            <label
              >Pausas por período<input
                type="number"
                min="0"
                bind:value={quota}
              /></label
            ><label
              >Dias do período<input
                type="number"
                min="1"
                bind:value={period}
              /></label
            >
          </details>
          <div class="journey-actions routine-footer">
            <Button variant="quiet" disabled={busy} onclick={cancelRoutineForm}
              >Cancelar</Button
            ><Button type="submit" disabled={busy}>Salvar rotina</Button>
          </div>
        </form>{/if}
    </div>
  {:else}
    <h2>Sessões ativas</h2>
    <p class="lmu-hint">
      Continue uma sessão em andamento ou pausada. Ao encerrar, suas pendências
      ficam livres para outra sessão.
    </p>
    {#each orderedSessions as session (session.id)}
      {@const completed = session.occurrenceIds.filter(
        (id) =>
          snapshot.occurrences.find((row) => row.id === id)?.status ===
          'completed',
      ).length}
      {@const total = session.occurrenceIds.length}
      <article class="rpg-frame saved-session-card" aria-label={session.name}>
        <div class="saved-session-heading">
          <div>
            <h3>{session.name}</h3>
            <p>
              {countLabel(total, 'atividade', 'atividades')} ·
              <span
                >{session.status === 'active'
                  ? 'Em andamento'
                  : 'Pausada'}</span
              >
            </p>
          </div>
        </div>
        <div class="saved-session-progress">
          <progress
            value={completed}
            max={Math.max(1, total)}
            aria-label={`Progresso de ${session.name}`}
          ></progress><strong>{completed} de {total} concluídas</strong>
        </div>
        <div class="journey-actions">
          <Button
            disabled={busy}
            onclick={() =>
              run(async () => {
                await saveSession(
                  { ...session, status: 'active' },
                  session.revision,
                );
                await goto('/sessoes');
              })}
            >{session.status === 'active' ? 'Continuar' : 'Retomar'}</Button
          >
          <Button
            variant="secondary"
            disabled={busy}
            onclick={() => {
              managedSession = session;
              addOpen = true;
            }}>+ Adicionar missões</Button
          >
          <Button
            variant="secondary"
            disabled={busy}
            onclick={() =>
              goto(
                `/missoes?view=routines&deSessao=${encodeURIComponent(session.id)}`,
              )}>Salvar como rotina</Button
          >
          <EndSessionButton
            {session}
            disabled={busy}
            onbusy={(value) => (busy = value)}
            onended={() =>
              (notice =
                'Sessão encerrada. Progresso preservado e pendências liberadas.')}
          />
        </div>
        <details>
          <summary>Recompensas registradas</summary><SessionSummary
            {session}
            data={snapshot}
            compact
          />
        </details>
      </article>
    {/each}
    {#if !orderedSessions.length}<div class="workspace-empty">
        <h3>Nenhuma sessão ativa</h3>
        <p>
          Sessões salvas antes ficam aqui até serem concluídas ou encerradas.
          Para executar várias missões, selecione-as na Lista.
        </p>
        <a class="lmu-button lmu-button--secondary" href="/missoes"
          >Ver missões pendentes</a
        >
      </div>{/if}
    {#if managedSession}
      <SessionSelection
        bind:open={addOpen}
        {snapshot}
        targetSession={managedSession}
        onadded={() =>
          (notice =
            'Missões adicionadas ao fim da fila. O progresso foi preservado.')}
      />
    {/if}
  {/if}
  <QuickCreate
    bind:open={editOpen}
    {snapshot}
    {editTask}
    defaultAreaId={creatingForRoutine ? Number(routineArea) : undefined}
    routineContext={creatingForRoutine
      ? { name: routineName, startDate: start, days: [...days] }
      : undefined}
    allowSaveAnother={!creatingForRoutine}
    oncreated={async (id, time) => {
      if (creatingForRoutine) addedMission(id, time);
      else if (editing) {
        if (
          editTask?.routineId === routineId &&
          (editTask.plannedTime ?? null) !== (time ?? null)
        ) {
          const saved = await db.routines.get(routineId);
          // Only accept this editor's one atomic time change; other-tab changes
          // keep the existing revision conflict instead of overwriting the draft.
          if (saved && saved.revision === (routineRevision ?? 0) + 1) {
            entries = entries.map((entry) =>
              entry.taskId === id ? { ...entry, time: time ?? null } : entry,
            );
            routineRevision = saved.revision;
          }
        }
        notice = 'Missão atualizada. O rascunho da rotina foi preservado.';
      }
    }}
  />
</section>

<MergeDialog
  bind:open={mergeOpen}
  kind="routines"
  {snapshot}
  sourceId={mergeSource}
  onmerged={() => {
    notice = 'Rotinas mescladas. Histórico e dias individuais preservados.';
    editing = false;
  }}
/>

<style>
  .entry-days {
    grid-column: 3 / -1;
    display: grid;
    gap: 8px;
  }
  .entry-days label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .entry-days input {
    width: 18px;
    height: 18px;
    min-height: 0;
    padding: 0;
    flex: 0 0 18px;
  }
  .entry-days .weekday-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .routine-current-mission {
    display: grid;
    gap: 8px;
    padding: 12px 0;
    border-top: 1px solid #8d744a55;
  }

  .productivity-workspace {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }
  .workspace-notice:empty {
    display: none;
  }
  .workspace-notice {
    font-size: 0.8rem;
    color: var(--lmu-positive);
  }
  .workspace-controls {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .date-navigation label {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 0.75rem;
    color: #c0c9b4;
  }
  .date-navigation input {
    max-width: 160px;
  }
  .daily-agenda {
    display: grid;
    grid-template-columns: 180px minmax(0, 1fr);
    gap: 22px;
  }
  .agenda-summary {
    padding: 18px 14px;
    text-align: center;
    align-self: start;
    display: grid;
    gap: 16px;
  }
  .agenda-summary h2 {
    font: 500 1.4rem var(--lmu-display);
    color: #f0d79a;
  }
  .agenda-summary p {
    color: #e2d5b0;
    font-size: 0.8rem;
  }
  .agenda-summary small {
    font-size: 0.75rem;
    color: #9fb29e;
  }
  .timeline {
    display: grid;
    gap: 10px;
    align-content: start;
    border-left: 1px solid var(--lmu-line);
    padding-left: 20px;
  }
  .timeline-entry {
    position: relative;
    min-width: 0;
  }
  .timeline-entry::before {
    content: '';
    position: absolute;
    left: -25px;
    top: 26px;
    width: 9px;
    height: 9px;
    transform: rotate(45deg);
    border: 1px solid var(--lmu-positive);
    background: var(--lmu-raised);
    box-shadow: 0 0 0 4px var(--lmu-bg);
  }
  .timeline-label {
    display: flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    padding: 7px 10px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    background: var(--lmu-surface);
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--lmu-text);
    margin: 8px 0 2px;
  }
  .timeline-label span {
    padding-left: 6px;
    border-left: 1px solid #8d744a66;
    color: #bccbbd;
    font-size: 0.75rem;
  }
  .secondary-tools {
    font-size: 0.8rem;
    padding-top: 10px;
    border-top: 1px solid #4f624b66;
  }
  .secondary-tools summary {
    cursor: pointer;
    color: #c4bc98;
  }
  .secondary-tools p {
    margin: 10px 0;
  }
  .workspace-empty {
    padding: 24px;
    color: var(--lmu-muted);
    font-size: 0.9375rem;
  }
  .routine-empty {
    display: grid;
    justify-items: center;
    gap: 14px;
    padding: clamp(24px, 5vw, 50px) max(16px, (100% - 45ch) / 2);
    text-align: center;
    text-wrap: balance;
    line-height: 1.6;
    margin: 0;
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background:
      linear-gradient(
        90deg,
        var(--lmu-surface) 4%,
        color-mix(in srgb, var(--lmu-bg) 89%, transparent) 70%,
        #071114bb
      ),
      url('/art/ui/sidebar-map.webp') right 38% / cover;
  }
  .routine-empty :global(.line-icon) {
    color: var(--lmu-positive);
  }
  .routine-workspace {
    display: grid;
    gap: 18px;
  }
  .routine-workspace.editing {
    grid-template-columns: minmax(230px, 0.75fr) minmax(0, 1.6fr);
  }
  .routine-list {
    container: routines / inline-size;
    min-width: 0;
    align-self: start;
  }
  .routine-labels,
  .routine-card {
    display: grid;
    grid-template-columns:
      minmax(0, 2fr) 158px 72px 150px minmax(0, 1.2fr)
      36px;
    align-items: center;
    gap: 2px 14px;
  }
  .routine-labels {
    padding: 10px;
    border-radius: 8px;
    background: linear-gradient(95deg, var(--lmu-surface), transparent);
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .routine-card {
    min-height: 66px;
    padding: 10px;
    border-bottom: 1px solid var(--lmu-line);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }
  .routine-card:hover,
  .routine-card:focus-within {
    background: color-mix(in srgb, var(--lmu-raised) 60%, transparent);
  }
  .routine-card.chosen {
    background: var(--lmu-surface);
    box-shadow: inset 3px 0 var(--lmu-action);
    padding-left: 10px;
  }
  .routine-title {
    min-width: 0;
  }
  .routine-title small {
    display: block;
    font-size: 0.8125rem;
    line-height: 1.4;
    color: var(--lmu-muted);
    overflow-wrap: anywhere;
  }
  .routine-title small strong {
    color: var(--lmu-text);
  }
  .routine-name {
    max-width: 100%;
    min-height: 28px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: 600 1rem/1.35 var(--lmu-font);
    text-align: left;
    text-decoration: underline;
    text-decoration-color: var(--lmu-control-line, #70868b);
    text-underline-offset: 4px;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .routine-name:hover {
    text-decoration-color: var(--lmu-action, #e8ad57);
  }
  .routine-days {
    display: inline-flex;
    gap: 3px;
  }
  .routine-days i {
    display: grid;
    place-items: center;
    width: 20px;
    height: 24px;
    border-radius: 6px;
    background: var(--lmu-surface);
    color: var(--lmu-muted);
    font: 0.75rem var(--lmu-font);
  }
  .routine-days i.on {
    background: color-mix(in srgb, var(--lmu-positive) 14%, var(--lmu-surface));
    box-shadow: inset 0 -2px var(--lmu-positive);
    color: var(--lmu-positive);
    font-weight: 700;
  }
  .routine-tally .none {
    color: var(--lmu-muted);
  }
  .mini {
    display: flex;
    width: 100%;
    max-width: 150px;
    height: 6px;
    margin: 6px 0 3px;
    border-radius: 8px;
    background: var(--lmu-line);
    overflow: hidden;
  }
  .mini i {
    background: var(--lmu-positive, #7bc4b1);
  }
  .routine-serves {
    min-width: 0;
  }
  .routine-card > :global(.context-trigger) {
    grid-column: 6;
    grid-row: 1;
    justify-self: end;
  }
  /* Na lista larga os nomes das colunas estão no topo; aqui só para leitores. */
  .cell-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .routine-more {
    grid-column: 1/-1;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .routine-more summary,
  .routine-archived > summary {
    min-height: 32px;
    padding: 5px 0;
    color: var(--lmu-muted);
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .routine-archived {
    margin-top: 10px;
  }
  @container routines (max-width: 820px) {
    .routine-labels {
      display: none;
    }
    .routine-card {
      grid-template-columns: auto auto minmax(0, 1fr) 44px;
      gap: 8px 10px;
      padding: 12px 4px;
    }
    .routine-title {
      grid-column: 1/4;
      grid-row: 1;
    }
    .routine-card > :global(.context-trigger) {
      grid-column: 4;
      min-width: 44px;
      min-height: 44px;
      align-self: start;
    }
    .routine-days {
      grid-column: 1;
    }
    .routine-time {
      grid-column: 2;
    }
    .routine-tally {
      grid-column: 3/-1;
    }
    .routine-tally .mini {
      display: none;
    }
    .routine-serves {
      grid-column: 1/-1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 8px;
    }
    .routine-tally .cell-label,
    .routine-serves .cell-label {
      position: static;
      width: auto;
      height: auto;
      clip: auto;
      color: var(--lmu-muted);
    }
  }
  @container routines (max-width: 405px) {
    .routine-card {
      grid-template-columns: auto minmax(0, 1fr) 44px;
    }
    .routine-title {
      grid-column: 1/3;
    }
    .routine-card > :global(.context-trigger) {
      grid-column: 3;
    }
    .routine-time {
      grid-column: 2/-1;
    }
    .routine-tally {
      grid-column: 1/-1;
    }
  }
  .from-session {
    display: grid;
    gap: 0.4rem;
    padding: 0.6rem 0.8rem;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    font-size: 0.9rem;
  }
  .from-session p {
    margin: 0;
  }
  .routine-form {
    padding: 16px;
    display: grid;
    gap: 12px;
    align-content: start;
  }
  .routine-form h2 {
    font: 600 1.625rem/1.2 var(--lmu-display);
    color: var(--lmu-text);
    margin: 0;
  }
  .routine-fields {
    display: grid;
    grid-template-columns: 1fr;
    gap: 12px;
  }
  label {
    display: grid;
    gap: 5px;
    font-size: 0.8rem;
    color: var(--lmu-muted);
  }
  input,
  textarea,
  select {
    background: var(--lmu-bg);
    color: var(--lmu-text);
    border: 1px solid var(--lmu-control-line);
    border-radius: 8px;
    padding: 0.55rem 0.7rem;
    min-width: 0;
    max-width: 100%;
    min-height: 36px;
  }
  fieldset {
    border: 0;
    padding: 0;
    min-width: 0;
  }
  legend {
    font-size: 0.75rem;
    color: #c7cfb9;
    margin-bottom: 8px;
  }
  .weekday-picker {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .weekday-picker label {
    display: flex;
    align-items: center;
    gap: 4px;
    background: var(--lmu-surface);
    border: 1px solid var(--lmu-control-line);
    min-height: 40px;
    padding: 7px;
    border-radius: 8px;
    cursor: pointer;
  }
  .weekday-picker label.chosen {
    border-color: var(--lmu-positive);
    background: color-mix(in srgb, var(--lmu-positive) 10%, var(--lmu-surface));
    color: var(--lmu-text);
  }
  .weekday-picker input {
    min-height: 0;
    accent-color: var(--lmu-positive);
  }
  .sequence-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .sequence-heading h3 {
    font: 600 1.05rem var(--lmu-font);
    color: var(--lmu-text);
  }
  .sequence-heading :global(.lmu-button) {
    min-height: 32px;
    font-size: 0.75rem;
    padding: 0.3rem 0.6rem;
  }
  .routine-sequence {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 7px;
    container-type: inline-size;
  }
  .routine-sequence li {
    display: grid;
    grid-template-columns: auto auto minmax(120px, 1fr) 124px auto;
    align-items: center;
    gap: 8px;
    padding: 8px;
    background: color-mix(in srgb, var(--lmu-surface) 48%, var(--lmu-bg));
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
  }
  .sequence-number {
    color: var(--lmu-positive);
    font: 600 0.875rem var(--lmu-font);
    font-variant-numeric: tabular-nums;
  }
  .sequence-title {
    font-size: 0.9rem;
    line-height: 1.4;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .routine-sequence input[type='text'] {
    width: 124px;
    padding: 0.5rem;
    font-size: 0.82rem;
  }
  .sequence-actions {
    display: flex;
    gap: 4px;
  }
  .sequence-actions :global(.lmu-button) {
    min-height: 34px;
    min-width: 32px;
    padding: 2px;
  }
  .sequence-actions :global(.lmu-button:disabled) {
    background: transparent;
    border-color: transparent;
    opacity: 0.4;
  }
  /* The row depends on the editor's width, which varies beside the routine list. */
  @container (max-width: 640px) {
    .routine-sequence li {
      grid-template-columns: 24px 32px minmax(0, 1fr) auto;
    }
    .sequence-title {
      grid-column: 3 / -1;
    }
    .routine-sequence input[type='text'] {
      grid-column: 1 / 4;
      justify-self: start;
      width: 96px;
    }
    .sequence-actions {
      gap: 2px;
    }
    .sequence-actions :global(.lmu-button) {
      min-height: 40px;
      min-width: 40px;
    }
    .entry-days {
      grid-column: 1 / -1;
    }
  }
  @container (max-width: 300px) {
    .sequence-actions {
      grid-column: 1 / -1;
      justify-self: end;
    }
  }
  .mission-results {
    display: grid;
    gap: 5px;
    margin-top: 8px;
    max-height: 210px;
    overflow: auto;
  }
  .mission-results > button {
    display: flex;
    align-items: center;
    gap: 8px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    background: var(--lmu-surface);
    color: var(--lmu-text);
    min-height: 44px;
    padding: 7px;
    text-align: left;
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }
  .mission-results > button:hover,
  .mission-results > button:focus-visible {
    background: var(--lmu-raised);
    border-color: var(--lmu-positive);
  }
  .mission-results > button > span:last-child {
    margin-left: auto;
    color: var(--lmu-positive);
    font-size: 0.75rem;
  }
  .routine-footer {
    margin: 0;
    justify-content: end;
    border-top: 1px solid #6d704955;
    padding-top: 12px;
  }
  .routine-form details {
    margin: 0;
    align-self: start;
    border-top: 1px solid #6d704955;
    padding-top: 10px;
    font-size: 0.8rem;
    color: #b7c3ab;
  }
  .routine-form summary {
    cursor: pointer;
    color: #e2ca92;
  }
  .routine-form details label {
    margin-top: 8px;
  }
  @media (max-width: 1000px) {
    .routine-workspace.editing {
      grid-template-columns: 1fr;
    }
    .daily-agenda {
      grid-template-columns: 150px minmax(0, 1fr);
      gap: 12px;
    }
  }
  @media (max-width: 700px) {
    .daily-agenda {
      grid-template-columns: 1fr;
    }
    .agenda-summary {
      display: flex;
      align-items: center;
      justify-content: space-around;
      flex-wrap: wrap;
      gap: 10px;
    }
    .agenda-summary small {
      display: none;
    }
    .agenda-summary h2 {
      font-size: 1.5rem;
    }
    .timeline {
      padding-left: 14px;
    }
    .timeline-entry::before {
      left: -19px;
    }
    .date-navigation {
      gap: 7px;
    }
    .date-navigation label {
      font-size: 0.75rem;
      gap: 4px;
    }
    .date-navigation input {
      max-width: 140px;
    }
    .routine-fields {
      grid-template-columns: 1fr;
    }
    .routine-form {
      padding: 14px;
    }
    .routine-workspace.editing .routine-form {
      grid-row: 1;
    }
    .weekday-picker {
      gap: 4px;
    }
    .weekday-picker label {
      padding: 6px;
    }
  }
  .sequence-title small {
    display: block;
    color: #adbfaf;
    font-size: 0.75rem;
    margin-top: 3px;
  }

  .saved-session-card {
    padding: 16px;
  }
  .saved-session-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .saved-session-heading h3 {
    font: 500 1.55rem var(--lmu-display);
    color: #e9d29d;
    margin: 0 0 6px;
  }
  .saved-session-heading p {
    color: #acbfae;
    font-size: 0.78rem;
    margin: 0;
  }
  .saved-session-heading p span {
    color: #d4bc82;
  }
  .saved-session-heading :global(.lmu-button) {
    font-size: 0.8rem;
    padding: 8px 12px;
    min-height: 40px;
  }
  .saved-session-progress {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 16px;
  }
  .saved-session-progress progress {
    height: 8px;
    accent-color: #dfb658;
    width: auto;
    flex: 1;
    min-width: 0;
  }
  .saved-session-progress strong {
    font-size: 0.78rem;
    color: #dec992;
    font-weight: 500;
    white-space: nowrap;
  }

  @media (max-width: 600px) {
    .saved-session-card {
      padding: 12px;
    }
    .saved-session-heading {
      flex-wrap: wrap;
    }
    .saved-session-heading h3 {
      font-size: 1.4rem;
    }
  }
</style>
