<script lang="ts">
  import { gameLayer } from '$services/gameLayer';
  import { operationalRow } from '$services/operationalPlanning';
  import { todayView } from './todayView';
  import { countLabel } from '$lib/plural';
  import MissionActions from './MissionActions.svelte';
  import { saveSession } from '$services/savedSessionService';
  import { isOpenSession } from '$services/sessionLifecycle';
  import { reconcileSessions } from '$services/savedSessionService';
  import {
    changeToday,
    dayChangeNeedsConfirmation,
    todayRemovalKind,
  } from '$services/dailyPlanningService';
  import { removalLabel, removalMessage } from './todayRemoval';
  import { makeOccurrence } from '$services/occurrenceService';
  import type { Occurrence } from '$services/productivityTypes';
  import SessionSelection from './SessionSelection.svelte';
  import Undated from './Undated.svelte';
  import WeekPlanner from './WeekPlanner.svelte';
  import { inboxView } from '$services/inbox';
  import { areaIconKey } from '$services/areaIcons';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import { replanTask } from '$services/replan';
  import DayOptions from './DayOptions.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import { dayLabel } from '$services/capture';
  import TaskRemovalDialog from './TaskRemovalDialog.svelte';
  import '$lib/rpg-theme.css';
  import { onMount, tick } from 'svelte';
  import { executionHref, selectionHref } from './dayQueue';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { planTask, pinTask, taskSteps } from '$services/journeyService';
  import {
    completeTask,
    undoTask,
    previewTaskUndo,
  } from '$services/taskService';
  import Dialog from '$lib/ui/Dialog.svelte';
  import type { Resources } from '$services/productivityTypes';
  import { isPersonalTask } from '$services/personalTaskDeletion';
  import type { RemovalMode } from '$services/taskRemoval';
  import { restoreArchivedTask } from '$services/taskRemoval';
  import InvalidTasksNotice from './InvalidTasksNotice.svelte';
  import type { ActivityEvent } from '$services/db';
  import {
    MISSION_SESSION_KEY,
    newMissionSession,
    readMissionSession,
    saveMissionSession,
    type MissionSession,
  } from '$services/missionSession';
  import { dateKey } from '$services/rewardService';
  import {
    isFrequencyGoal,
    nextPlannedDate,
    recurrenceLabel,
    recurrenceEnded,
  } from '$services/recurrence';
  import { formatCalendar } from '$services/calendar';
  import type { Task } from '$services/db';
  import { guardUpdates } from './guardUpdates';
  import QuickCreate from './QuickCreate.svelte';
  import AreasDialog from './AreasDialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import Tabs from '$lib/ui/Tabs.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import { paintings } from '$lib/content/visualAssets';
  import RpgTrim from '$lib/ui/RpgTrim.svelte';
  import ProductivityWorkspace from './ProductivityWorkspace.svelte';
  import { ensureOccurrence } from '$services/occurrenceService';
  import { pendingMeasurement, saveTimer } from './executionTimer';
  import { fraction } from '$services/productivityRules';
  let todayRemovalOpen = $state(false),
    removalRows = $state<Occurrence[]>([]);
  const todayRowsOf = (task: Task) =>
    data?.plannedToday.filter(
      (row) => row.taskId === task.id && row.status !== 'completed',
    ) ?? [];
  // Tirar de hoje depende do contexto (PRD-014): repetição pula só hoje,
  // avulsa sem progresso vai para Sem dia, avulsa com progresso sai só hoje.
  const removalLabelOf = (task: Task) =>
    removalLabel(todayRemovalKind(todayRowsOf(task)[0] ?? { value: 0 }, task));
  async function removeToday(task: Task) {
    const rows = todayRowsOf(task);
    const candidates = rows.length ? rows : [makeOccurrence(task, today)];
    if (
      candidates.length === 1 &&
      !(await dayChangeNeedsConfirmation(candidates[0].id))
    ) {
      const id = newPlanId();
      const kind = await changeToday({
        row: candidates[0],
        action: 'remove',
        day: today,
        requestId: id,
      });
      notice = removalMessage(kind, false);
      planUndo = { id, text: notice };
      return;
    }
    removalRows = candidates;
    todayRemovalOpen = true;
  }
  async function confirmTodayRemoval(row: Occurrence) {
    try {
      const kind = await changeToday({
        row,
        action: 'remove',
        day: today,
        acknowledged: true,
        requestId: crypto.randomUUID(),
      });
      removalRows = removalRows.filter((item) => item.id !== row.id);
      todayRemovalOpen = removalRows.length > 0;
      notice = `${removalMessage(kind, false)} Sessão e progresso preservados.`;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível retirar.';
    }
  }
  let selectionOpen = $state(false);
  let workspaceView = $state<
    'list' | 'semdia' | 'agenda' | 'routines' | 'areas' | 'sessions'
  >('list');
  $effect(() => {
    const value = page.url.searchParams.get('view');
    if (value === 'history' || value === 'recovery') filter = 'history';
    workspaceView =
      value &&
      ['semdia', 'agenda', 'routines', 'areas', 'sessions'].includes(value)
        ? (value as typeof workspaceView)
        : 'list';
  });
  function changeView(view: string) {
    completion = undefined;
    const url = new URL(page.url.href);
    url.searchParams.set('view', view);
    // Mode e data só valem dentro da Semana.
    url.searchParams.delete('mode');
    url.searchParams.delete('date');
    void goto(url.pathname + url.search, { reset: false });
  }
  const workspaceTitle = $derived(
    {
      list: 'Lista de Missões',
      semdia: 'Sem dia',
      agenda: page.url.searchParams.get('mode') === 'day' ? 'Dia' : 'Semana',
      routines: 'Rotinas',
      sessions: 'Lista de Missões',
      areas: 'Áreas',
    }[workspaceView],
  );
  const workspaceSubtitle = $derived(
    {
      list: 'Veja, filtre e gerencie todas as suas missões.',
      semdia: 'O que ainda não tem dia: a caixa de entrada e o algum dia.',
      agenda:
        page.url.searchParams.get('mode') === 'day'
          ? 'Um dia por vez: o que foi feito e o que falta.'
          : 'Os próximos dias e o que entra em cada um.',
      routines: 'Organize suas sequências e mantenha a constância.',
      sessions: 'Retome suas atividades com o progresso preservado.',
      areas: 'Cuide das áreas que organizam suas missões.',
    }[workspaceView],
  );
  let data = $state.raw<JourneySnapshot>();
  let undoOpen = $state(false);
  let undoSelection = $state<{
    taskId: number;
    eventId?: string;
    impact: Resources;
  }>();
  async function requestUndo(taskId: number, eventId?: string) {
    await act(
      String(taskId),
      async () => {
        undoSelection = {
          taskId,
          eventId,
          impact: await previewTaskUndo(taskId, eventId),
        };
        undoOpen = true;
      },
      'Revise o impacto antes de confirmar.',
    );
  }
  async function confirmUndo() {
    if (!undoSelection) return;
    const selected = undoSelection;
    await act(
      String(selected.taskId),
      async () => {
        await undoTask(selected.taskId, selected.eventId, selected.impact);
        undoOpen = false;
      },
      'Conclusão corrigida. Débitos serão compensados com ganhos futuros.',
    );
  }
  let error = $state(''),
    notice = $state('');
  let open = $state(false);
  let planUndo = $state<PlanUndo | null>(null);
  // "Escolher dia": o mesmo seletor das outras telas.
  let dayTask = $state<Task>(),
    dayOpen = $state(false);
  async function placeTask(task: Task, day: string) {
    const id = newPlanId();
    dayOpen = false;
    await act(String(task.id), async () => {
      const changed = await replanTask(task.id!, day, id);
      notice = changed
        ? `“${task.title}” foi para ${dayLabel(day, today)}.`
        : `“${task.title}” já está neste dia.`;
      planUndo = changed ? { id, text: notice } : null;
    });
  }
  let editTask = $state<Task>();
  let removalMode = $state<RemovalMode>('delete');
  let completion = $state<{ title: string; event: ActivityEvent }>();
  let removalTask = $state<Task>(),
    removalOpen = $state(false);
  let search = $state(''),
    project = $state(''),
    area = $state('all');
  let filter = $state<
    | 'pending'
    | 'today'
    | 'upcoming'
    | 'all'
    | 'undated'
    | 'completed'
    | 'history'
    | 'archived'
  >('pending');
  let historyFrom = $state(''),
    historyTo = $state('');
  let groupAreas = $state(false),
    pinnedOnly = $state(false);
  let selecting = $state(false),
    selected = $state<number[]>([]),
    storedSession = $state<MissionSession | null>(null);
  let pending = $state<string[]>([]),
    today = $state(dateKey());
  guardUpdates(() => !data || pending.length > 0);
  onMount(() => {
    void reconcileSessions().catch(
      () =>
        (error =
          'Não foi possível atualizar as sessões. Recarregue para tentar novamente.'),
    );
    storedSession = readMissionSession(today);
    const sync = (event: StorageEvent) => {
      if (event.key === MISSION_SESSION_KEY || event.key === null)
        storedSession = readMissionSession(dateKey());
    };
    window.addEventListener('storage', sync);
    project = new URLSearchParams(location.search).get('projectId') ?? '';
    if (project) filter = 'all';
    const sub = journeyQuery().subscribe({
      next: (value) => {
        refresh();
        data = value;
      },
      error: () =>
        (error =
          'Não foi possível carregar as missões. Recarregue para tentar novamente.'),
    });
    function refresh() {
      const current = dateKey();
      if (today !== current) {
        today = current;
        selected = [];
        storedSession = readMissionSession(current);
      }
    }
    const clock = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      sub.unsubscribe();
      clearInterval(clock);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', sync);
    };
  });
  $effect(() => {
    if (
      data &&
      area !== 'all' &&
      area !== '0' &&
      !data.areas.some((item) => item.id === Number(area))
    )
      area = 'all';
  });
  const available = (task: Task) =>
    !task.archived &&
    (data?.plannedToday.some(
      (row) =>
        row.taskId === task.id &&
        row.status !== 'completed' &&
        operationalRow(row, task, today),
    ) ??
      false);
  const scheduledToday = (task: Task) =>
    !!data &&
    todayView(data, today).planned.some((row) => row.taskId === task.id);
  const removedToday = (task: Task) =>
    !!data &&
    todayView(data, today).removed.some((row) => row.taskId === task.id);
  const completedToday = (task: Task) =>
    !!data?.events.some(
      (event) =>
        event.taskId === task.id &&
        event.date === today &&
        !event.reversedAt &&
        event.executionComplete !== false &&
        ['task', 'review'].includes(event.kind),
    ) ||
    (!!task.completed &&
      !!task.completedAt &&
      dateKey(new Date(task.completedAt)) === today);
  async function openMission(task: Task) {
    if (!data) return;
    const own = data.plannedToday.filter((row) => row.taskId === task.id);
    const row = own.find((row) => row.status !== 'completed') ?? own[0];
    const session =
      row &&
      openSessions.find((session) => session.occurrenceIds.includes(row.id));
    if (session) {
      await saveSession({ ...session, status: 'active' }, session.revision);
      await goto('/sessoes');
      return;
    }
    if (row && row.originDate < today && row.status !== 'completed') {
      await ensureOccurrence(task.id!, row.originDate);
      await goto(executionHref(row.id));
      return;
    }
    await goto('/missao/' + task.id);
  }
  const historyCompletion = (event: JourneySnapshot['events'][number]) =>
    event.executionComplete !== false;
  const areaName = (id?: number) =>
    data?.areas.find((item) => item.id === id)?.nome ?? 'Geral';
  const matchesFilters = (task: Task) =>
    task.title
      .toLocaleLowerCase('pt-BR')
      .includes(search.trim().toLocaleLowerCase('pt-BR')) &&
    (!project || task.projectId === Number(project)) &&
    (area === 'all' || (task.areaId ?? 0) === Number(area)) &&
    (!pinnedOnly || task.pinned);
  const category = (task: Task) =>
    task.completed && !task.recurrence && !task.reviewEnabled
      ? 'Concluídas'
      : scheduledToday(task)
        ? 'Hoje'
        : !task.plannedDate && !task.recurrence && !task.reviewEnabled
          ? 'Sem data'
          : 'Outros dias';
  const categoryOrder = (task: Task) =>
    ['Hoje', 'Outros dias', 'Sem data', 'Concluídas'].indexOf(category(task));
  const tasks = $derived(
    data?.tasks.filter((task) => !task.archived && matchesFilters(task)) ?? [],
  );
  const archivedTasks = $derived(
    data?.tasks.filter((task) => task.archived && matchesFilters(task)) ?? [],
  );
  const hasPendingWork = (task: Task) => {
    const rows =
      data?.plannedToday.filter((row) => row.taskId === task.id) ?? [];
    if (rows.length)
      return rows.some(
        (row) =>
          row.status !== 'completed' &&
          // Leaving today's plan must not hide the mission's planning controls.
          operationalRow(
            { ...row, removedFromDays: [] },
            { ...task, skippedDate: null },
            today,
          ),
      );
    return !task.recurrence && !task.reviewEnabled && !task.completed;
  };
  const openSessions = $derived(data?.sessions.filter(isOpenSession) ?? []);
  const undatedCount = $derived.by(() => {
    if (!data) return 0;
    const result = inboxView(data, today);
    return result.inbox.length + result.someday.length;
  });
  const counts = $derived({
    pending: tasks.filter(hasPendingWork).length,
    today: tasks.filter((task) => scheduledToday(task)).length,
    upcoming: tasks.filter(
      (task) =>
        nextPlannedDate(task, today) &&
        (task.recurrence || task.reviewEnabled || !task.completed),
    ).length,
    all: tasks.filter((task) => hasPendingWork(task) || completedToday(task))
      .length,
    archived: archivedTasks.length,
    undated: tasks.filter((task) => category(task) === 'Sem data').length,
    completed:
      data?.events.filter(
        (event) =>
          ['task', 'review'].includes(event.kind) &&
          !event.reversedAt &&
          event.date === today &&
          (!event.occurrenceId ||
            data?.occurrences.some(
              (row) =>
                row.id === event.occurrenceId &&
                row.status === 'completed' &&
                row.completionEventId === event.id,
            )) &&
          historyCompletion(event) &&
          tasks.some((task) => task.id === event.taskId),
      ).length ?? 0,
  });
  const completedCount = $derived(
    counts.completed +
      tasks.filter(
        (task) =>
          task.completed && !task.completionEventId && completedToday(task),
      ).length,
  );
  const statusSelected = $derived(
    workspaceView === 'sessions'
      ? 'sessions'
      : workspaceView !== 'list'
        ? null
        : ['today', 'upcoming', 'undated', 'pending'].includes(filter)
          ? 'pending'
          : ['completed', 'all'].includes(filter)
            ? filter
            : null,
  );
  const visible = $derived(
    (filter === 'archived' ? archivedTasks : tasks)
      .filter(
        (task) =>
          filter === 'archived' ||
          (filter === 'pending' && hasPendingWork(task)) ||
          (filter === 'all' &&
            (hasPendingWork(task) || completedToday(task))) ||
          (filter === 'undated' && category(task) === 'Sem data') ||
          (filter === 'today'
            ? scheduledToday(task)
            : filter === 'upcoming'
              ? !!nextPlannedDate(task, today) &&
                (!!task.recurrence || !!task.reviewEnabled || !task.completed)
              : false),
      )
      .sort(
        (a, b) =>
          (!groupAreas && filter === 'all'
            ? categoryOrder(a) - categoryOrder(b)
            : 0) ||
          (groupAreas
            ? areaName(a.areaId).localeCompare(areaName(b.areaId), 'pt-BR')
            : 0) ||
          (filter === 'upcoming'
            ? (nextPlannedDate(a, today) ?? '').localeCompare(
                nextPlannedDate(b, today) ?? '',
              )
            : 0) ||
          Number(!!b.pinned) - Number(!!a.pinned) ||
          Number(
            ['active', 'paused'].includes(b.executionState ?? '') &&
              available(b),
          ) -
            Number(
              ['active', 'paused'].includes(a.executionState ?? '') &&
                available(a),
            ) ||
          (b.id ?? 0) - (a.id ?? 0),
      ),
  );
  const history = $derived(
    data?.events
      .filter((event) => {
        if (
          event.deletedPersonalTask ||
          !['task', 'review'].includes(event.kind)
        )
          return false;
        if (!historyCompletion(event)) return false;
        if (
          filter === 'completed' &&
          (event.date !== today ||
            event.reversedAt ||
            (event.occurrenceId &&
              !data?.occurrences.some(
                (row) =>
                  row.id === event.occurrenceId &&
                  row.status === 'completed' &&
                  row.completionEventId === event.id,
              )))
        )
          return false;
        if (
          (filter === 'history' && historyFrom && event.date < historyFrom) ||
          (filter === 'history' && historyTo && event.date > historyTo)
        )
          return false;
        const task = data?.tasks.find((item) => item.id === event.taskId);
        return (
          (event.taskTitle ?? task?.title ?? '')
            .toLocaleLowerCase('pt-BR')
            .includes(search.trim().toLocaleLowerCase('pt-BR')) &&
          (!project || event.projectId === Number(project)) &&
          (area === 'all' ||
            (event.areaId ?? task?.areaId ?? 0) === Number(area)) &&
          (!pinnedOnly || task?.pinned)
        );
      })
      .sort((a, b) => b.sequence - a.sequence) ?? [],
  );
  const legacy = $derived(
    tasks.filter(
      (task) =>
        task.completed &&
        !task.completionEventId &&
        (filter === 'completed' || (!historyFrom && !historyTo)) &&
        (filter !== 'completed' ||
          (!!task.completedAt &&
            dateKey(new Date(task.completedAt)) === today)),
    ),
  );
  async function act(key: string, work: () => Promise<unknown>, message = '') {
    if (pending.includes(key)) return;
    pending = [...pending, key];
    error = '';
    notice = '';
    try {
      await work();
      // Um aviso mais específico dado pela própria ação prevalece.
      if (message && !notice) notice = message;
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar. Tente novamente.';
    } finally {
      pending = pending.filter((item) => item !== key);
    }
  }
  async function complete(task: Task) {
    const scroll = window.scrollY;
    await act(String(task.id), async () => {
      // O cronômetro ligado na execução vai junto (PRD-091).
      const timed = data?.plannedToday.find(
        (row) => row.taskId === task.id && row.status !== 'completed',
      )?.id;
      const event = await completeTask(task.id!, {
        occurrenceDate: task.recurrence ? today : undefined,
        ...(timed ? pendingMeasurement(timed, new Date()) : {}),
      });
      if (event && timed) saveTimer(timed, null);
      if (event) {
        completion = { title: task.title, event };
        await tick();
        window.scrollTo({ top: scroll });
        notice =
          $gameLayer === 'desligada'
            ? 'Missão concluída.'
            : 'Missão concluída. Sua recompensa foi registrada.';
      } else
        notice =
          $gameLayer === 'desligada'
            ? 'Esta conclusão já estava registrada.'
            : 'Esta conclusão já estava registrada. Sua recompensa continua igual.';
    });
  }
  function create() {
    editTask = undefined;
    open = true;
  }
  const eligibleSelection = $derived(
    selected.filter((id) =>
      data?.tasks.some(
        (task) => task.id === id && scheduledToday(task) && available(task),
      ),
    ),
  );
  function toggleSelection(id: number) {
    selected = selected.includes(id)
      ? selected.filter((entry) => entry !== id)
      : [...selected, id];
  }
  async function beginSession() {
    try {
      if (
        data &&
        eligibleSelection.every(
          (id) => !data?.tasks.find((task) => task.id === id)?.reviewEnabled,
        )
      ) {
        // Lote 5c: the selection opens the execution screen with its own
        // queue; no new saved session is created.
        const rows = data.plannedToday.filter(
          (row) =>
            eligibleSelection.includes(row.taskId) &&
            !['completed', 'excused', 'discarded'].includes(row.status),
        );
        const href = await selectionHref(rows);
        if (!href) throw new Error('Nada pendente nesta seleção.');
        selecting = false;
        selected = [];
        error = '';
        await goto(href);
        return;
      }
      const session = newMissionSession(eligibleSelection, today);
      saveMissionSession(session);
      storedSession = session;
      selecting = false;
      selected = [];
      error = '';
      await goto('/sessao');
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível criar a sessão.';
    }
  }
</script>

{#snippet statusTabs()}<Tabs
    class="organizer-tabs"
    label="Agenda de missões"
    items={[
      { id: 'pending', label: 'Pendentes', count: counts.pending },
      { id: 'completed', label: 'Concluídas', count: completedCount },
      { id: 'all', label: 'Todas', count: counts.all },
      { id: 'sessions', label: 'Sessões ativas', count: openSessions.length },
    ]}
    selected={statusSelected}
    onselect={(id) => {
      if (id === 'sessions') changeView('sessions');
      else {
        filter = id as typeof filter;
        if (workspaceView !== 'list') changeView('list');
      }
    }}
  />{/snippet}

<svelte:head><title>Missões · Level Me Up</title></svelte:head>
<section class="rpg-theme missions-organizer">
  <header
    class="journey-heading missions-heading"
    style:--heading-art={`url("${paintings.vedria}")`}
  >
    <div>
      <p class="lmu-eyebrow">
        Missões › {workspaceView === 'list' ? 'Lista' : workspaceTitle}
      </p>
      <h1>{workspaceTitle}</h1>
      <p>{workspaceSubtitle}</p>
    </div>
    <Button size="l" onclick={create}
      ><Icon name="plus" size={18} />Nova missão</Button
    >
  </header>
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  <InvalidTasksNotice tasks={data?.invalidTasks ?? []} />
  <UndoNotice
    bind:notice
    bind:undo={planUndo}
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
  {#if completion}<aside
      class="completion-feedback"
      role="status"
      aria-label={$gameLayer === 'desligada'
        ? 'Conclusão registrada'
        : 'Recompensa da conclusão'}
    >
      <ApprovedIcon name="concluida" size={28} />
      <div>
        <strong>{completion.title}</strong><span
          >Concluída<span data-game="xp">
            · +{completion.event.reward.xp} XP</span
          ><span data-game="loot">
            · +{completion.event.reward.gold} Ouro{completion.event.reward.food
              ? ` · +${completion.event.reward.food} Comida`
              : ''}</span
          ></span
        >
      </div>
      <button
        type="button"
        aria-label="Fechar feedback de conclusão"
        onclick={() => (completion = undefined)}>✕</button
      >
    </aside>{/if}
  {#if !data}<p>Abrindo suas missões…</p>{:else}
    <div class="workspace-navigation">
      <Tabs
        class="workspace-tabs"
        layout="grid"
        label="Visualização das missões"
        items={[
          { id: 'list', label: 'Lista', icon: 'missions' },
          {
            id: 'semdia',
            label: 'Sem dia',
            icon: 'pendente',
            count: undatedCount,
          },
          { id: 'agenda', label: 'Semana', icon: 'semana' },
          { id: 'routines', label: 'Rotinas', icon: 'rotina' },
          { id: 'areas', label: 'Áreas', icon: 'mapa' },
        ]}
        selected={workspaceView === 'sessions' ? null : workspaceView}
        onselect={changeView}
      />
      <ContextMenu
        label="Ferramentas de missões"
        text="Ferramentas"
        tabStyle
        icon="perfil"
      >
        <Button
          variant="quiet"
          onclick={() => {
            filter = 'history';
            changeView('list');
          }}>Histórico de missões</Button
        >
        <Button
          variant="quiet"
          onclick={() => {
            filter = 'archived';
            changeView('list');
          }}>Arquivadas</Button
        >
      </ContextMenu>
    </div>
    {#if workspaceView === 'areas'}
      <AreasDialog
        embedded
        snapshot={data}
        onbrowse={(id) => {
          area = String(id);
          pinnedOnly = false;
          search = '';
          project = '';
          filter = 'all';
          changeView('list');
        }}
      />
    {:else if workspaceView === 'semdia'}
      <Undated snapshot={data} />
    {:else if workspaceView === 'agenda' && page.url.searchParams.get('mode') !== 'day'}
      <WeekPlanner snapshot={data} />
    {:else if workspaceView === 'sessions'}
      <div class="organizer-toolbar">{@render statusTabs()}</div>
      <ProductivityWorkspace view="sessions" snapshot={data} />
    {:else if workspaceView !== 'list'}<ProductivityWorkspace
        view={workspaceView}
        snapshot={data}
      />{:else}
      <div class="organizer-toolbar">
        <div class="organizer-primary-controls">
          {@render statusTabs()}
          <div class="mission-session-tools">
            {#if selecting}
              <span
                >{eligibleSelection.length}
                {eligibleSelection.length === 1
                  ? 'missão selecionada'
                  : 'missões selecionadas'}</span
              >
              <Button
                size="s"
                disabled={!eligibleSelection.length}
                onclick={beginSession}>Executar seleção</Button
              >
              <Button
                variant="quiet"
                size="s"
                onclick={() => {
                  selecting = false;
                  selected = [];
                }}>Cancelar seleção</Button
              >
            {:else}
              <Button
                variant="secondary"
                size="s"
                onclick={() => {
                  selectionOpen = true;
                }}
              >
                <Icon name="missions" size={18} />Selecionar para executar
              </Button>
              {#if storedSession}<a
                  class="lmu-button lmu-button--secondary lmu-button--s"
                  href="/sessao">Retomar sessão do dia</a
                >{/if}
            {/if}
          </div>
        </div>
        <div class="organizer-compact-filters">
          <label class="journey-label lmu-field search-field"
            ><span class="sr-only">Buscar missão</span><input
              type="search"
              bind:value={search}
              placeholder="Buscar missão…"
            /></label
          >
          <div class="organizer-filters">
            <label class="journey-label"
              ><span class="sr-only">Área</span><select
                aria-label="Área"
                bind:value={area}
                ><option value="all">Todas as áreas</option><option value="0"
                  >Geral</option
                >{#each data.areas as item (item.id)}<option
                    value={String(item.id)}>{item.nome}</option
                  >{/each}</select
              ></label
            >
          </div>
          <details class="extra-filters">
            <summary
              >Mais filtros{project ||
              pinnedOnly ||
              groupAreas ||
              ['today', 'upcoming', 'undated'].includes(filter)
                ? ' · ativos'
                : ''}</summary
            >
            {#if !['completed', 'history', 'archived'].includes(filter)}<label
                class="journey-label"
                >Quando fazer<select
                  aria-label="Filtrar por data"
                  value={['today', 'upcoming', 'undated'].includes(filter)
                    ? filter
                    : ''}
                  onchange={(event) =>
                    (filter = (event.currentTarget.value ||
                      'pending') as typeof filter)}
                  ><option value="">Qualquer data</option><option value="today"
                    >Hoje</option
                  ><option value="upcoming">Próximas</option><option
                    value="undated">Sem data</option
                  ></select
                ></label
              >{/if}
            <label class="journey-label"
              >Projeto<select bind:value={project}
                ><option value="">Todos os projetos</option
                >{#each data.projects as item (item.id)}<option
                    value={String(item.id)}>{item.name}</option
                  >{/each}</select
              ></label
            >
            <div class="organizer-options">
              <label class="journey-check"
                ><input type="checkbox" bind:checked={groupAreas} />Agrupar por
                área</label
              ><label class="journey-check"
                ><input type="checkbox" bind:checked={pinnedOnly} />Apenas
                fixadas</label
              >
            </div>
          </details>
        </div>
        {#if search || area !== 'all' || project || pinnedOnly || groupAreas || historyFrom || historyTo || ['today', 'upcoming', 'undated'].includes(filter)}<Button
            variant="quiet"
            onclick={() => {
              search = '';
              area = 'all';
              project = '';
              pinnedOnly = false;
              groupAreas = false;
              historyFrom = '';
              historyTo = '';
              if (['today', 'upcoming', 'undated'].includes(filter))
                filter = 'pending';
            }}>Limpar filtros</Button
          >{/if}
      </div>
      {#if filter === 'history'}<div class="history-period">
          <div>
            <strong>Histórico de execuções</strong><small
              >Cada conclusão é um registro, inclusive nas missões recorrentes.</small
            >
          </div>
          <label class="journey-label"
            >De<input
              type="date"
              bind:value={historyFrom}
              max={historyTo || undefined}
            /></label
          ><label class="journey-label"
            >Até<input
              type="date"
              bind:value={historyTo}
              min={historyFrom || undefined}
            /></label
          >
        </div>{/if}
      <p class="result-context" role="status">
        {['completed', 'history'].includes(filter)
          ? `${countLabel(history.filter((event) => !event.reversedAt).length + legacy.length, 'conclusão', 'conclusões')} · registros corrigidos continuam consultáveis`
          : `${visible.length} ${visible.length === 1 ? 'missão' : 'missões'}${filter === 'archived' ? ' arquivadas' : ''}`}
      </p>
      <section
        class="rpg-frame organizer-list"
        aria-label={['completed', 'history'].includes(filter)
          ? 'Histórico de conclusões'
          : 'Lista de missões'}
      >
        <RpgTrim />
        <h2 class:sr-only={filter === 'all' && !groupAreas}>
          {filter === 'pending'
            ? 'Missões pendentes'
            : filter === 'archived'
              ? 'Missões arquivadas'
              : filter === 'today'
                ? 'Hoje'
                : filter === 'upcoming'
                  ? 'Próximas atividades'
                  : filter === 'undated'
                    ? 'Sem data'
                    : ['completed', 'history'].includes(filter)
                      ? 'Suas conclusões'
                      : 'Todas as missões'}
        </h2>
        {#if ['completed', 'history'].includes(filter)}
          {#if historyFrom && historyTo && historyFrom > historyTo}<p
              role="alert"
            >
              A data inicial deve ser anterior ou igual à data final.
            </p>{/if}
          {#if history.length || legacy.length}<ul>
              {#each history as event (event.id)}
                {@const corrected =
                  !!event.occurrenceId &&
                  !data.occurrences.some(
                    (row) =>
                      row.id === event.occurrenceId &&
                      row.status === 'completed' &&
                      row.completionEventId === event.id,
                  )}
                {@const task = data.tasks.find(
                  (item) => item.id === event.taskId,
                )}
                <li
                  class="mission-row history-row"
                  class:reversed={!!event.reversedAt}
                >
                  <Icon name={event.reversedAt ? 'back' : 'check'} size={21} />
                  <div class="mission-copy">
                    {#if task && !task.archived}<a
                        href={`/missao/${task.id}?evento=${encodeURIComponent(event.id)}`}
                        >{event.taskTitle ?? task.title}</a
                      >{:else}<strong
                        >{event.taskTitle ??
                          task?.title ??
                          'Missão registrada'}</strong
                      >{/if}<small
                      >{formatCalendar(event.date)}{event.occurrenceDate &&
                      event.occurrenceDate !== event.date
                        ? ` · Origem ${formatCalendar(event.occurrenceDate)}`
                        : ''} · {event.areaName ?? areaName(task?.areaId)} · {corrected ||
                      event.reversedAt
                        ? 'Corrigida'
                        : event.kind === 'review'
                          ? 'Revisão realizada'
                          : event.occurrenceDate && task?.routineId
                            ? 'Rotina realizada'
                            : 'Concluída'}</small
                    >
                  </div>
                  <div class="mission-reward" data-game="xp">
                    <span
                      >{event.reversedAt ? '−' : '+'}{event.reward.xp} XP</span
                    ><small data-game="loot"
                      >{event.reversedAt ? '−' : '+'}{event.reward.gold} Ouro{event
                        .reward.food
                        ? ` · ${event.reversedAt ? '−' : '+'}${event.reward.food} Comida`
                        : ''}</small
                    >
                  </div>
                  {#if !corrected && !event.reversedAt && task && (event.occurrenceDate || task.completionEventId === event.id)}<Button
                      variant="quiet"
                      disabled={pending.includes(event.id)}
                      aria-label={`Desfazer ${event.taskTitle ?? task.title} de ${formatCalendar(event.date)}`}
                      onclick={() => requestUndo(task.id!, event.id)}
                      >Desfazer</Button
                    >{/if}
                </li>{/each}
              {#each legacy as task (task.id)}<li class="mission-row">
                  <Icon name="check" size={21} />
                  <div class="mission-copy">
                    <a
                      href={`/missao/${task.id}`}
                      onclick={(event) => {
                        event.preventDefault();
                        void act(String(task.id), () => openMission(task));
                      }}>{task.title}</a
                    ><small>Conclusão antiga · Histórico preservado</small>
                  </div>
                </li>{/each}
            </ul>
          {:else}<p class="organizer-empty">
              Nenhuma conclusão nesta seleção. Cada atividade realizada ficará
              registrada aqui.
            </p>{/if}
          {#if filter === 'history'}<details open>
              <summary
                >Progresso parcial, pulos e execuções substituídas</summary
              >
              <ul>
                {#each data.occurrences.filter((row) => ((row.value > 0 && row.status !== 'completed') || row.skipped || row.supersededBy) && (!historyFrom || row.originDate >= historyFrom) && (!historyTo || row.originDate <= historyTo) && (area === 'all' || row.areaId === Number(area)) && row.title
                      .toLocaleLowerCase('pt-BR')
                      .includes(search.toLocaleLowerCase('pt-BR'))) as row (row.id)}
                  <li class="mission-row">
                    <a href={'/ocorrencia/' + encodeURIComponent(row.id)}
                      >{row.title}</a
                    ><span
                      >{formatCalendar(row.originDate)} · {row.skipped
                        ? 'Pulada'
                        : row.supersededBy
                          ? 'Substituída'
                          : 'Parcial'} · {Math.round(fraction(row) * 100)}%
                      confirmado</span
                    >
                  </li>
                {/each}
              </ul>
            </details>{/if}
        {:else if visible.length}<ul>
            {#each visible as task, index (task.id)}
              {#if !groupAreas && filter === 'all' && (index === 0 || category(visible[index - 1]) !== category(task))}<li
                  class="area-group"
                >
                  <h3>
                    {category(task)} ({visible.filter(
                      (item) => category(item) === category(task),
                    ).length})
                  </h3>
                </li>{/if}
              {#if groupAreas && (index === 0 || areaName(visible[index - 1].areaId) !== areaName(task.areaId))}<li
                  class="area-group"
                >
                  <h3>{areaName(task.areaId)}</h3>
                </li>{/if}
              {@const todayRows = data.plannedToday.filter(
                (row) => row.taskId === task.id && !row.planningSuspended,
              )}
              {@const canComplete = available(task)}
              {@const linkedSession = openSessions.find((session) =>
                session.occurrenceIds.some(
                  (id) =>
                    data?.occurrences.find((row) => row.id === id)?.taskId ===
                    task.id,
                ),
              )}
              {@const done = todayRows.length
                ? todayRows.every((row) => row.status === 'completed')
                : task.reviewEnabled
                  ? task.lastReviewDate === today
                  : task.recurrence
                    ? task.lastOccurrenceDate === today
                    : !!task.completed && !canComplete}
              {@const reward =
                done && task.completionEventId
                  ? data.events.find(
                      (entry) =>
                        entry.id === task.completionEventId &&
                        !entry.reversedAt,
                    )?.reward
                  : data.rewards[task.id!]}
              <li
                class="mission-row mission-task-row"
                class:mission-done={done}
              >
                {#if selecting && filter === 'today'}<label
                    class="mission-selection"
                  >
                    <input
                      type="checkbox"
                      aria-label={`Incluir ${task.title} na sessão`}
                      disabled={!canComplete || !scheduledToday(task)}
                      checked={selected.includes(task.id!)}
                      onchange={() => toggleSelection(task.id!)}
                    />
                  </label>{:else if canComplete && !linkedSession && (!task.tracking || task.tracking.method === 'direct') && !taskSteps(task).length && todayRows.length <= 1 && filter !== 'upcoming'}<button
                    class="mission-check"
                    disabled={pending.includes(String(task.id))}
                    aria-label={`Concluir ${task.title}`}
                    onclick={() => complete(task)}
                    ><Icon name="check" size={18} /></button
                  >{:else}<span class="mission-check-static"
                    >{#if done}<Icon name="check" size={18} />{:else}<span
                        aria-hidden="true">·</span
                      >{/if}</span
                  >{/if}
                <ApprovedIcon
                  name={areaIconKey(
                    task,
                    data?.areas ?? [],
                    data?.profile?.generalAreaIconKey,
                  )}
                  size={32}
                />
                <div class="mission-copy">
                  <a
                    href={`/missao/${task.id}`}
                    onclick={(event) => {
                      event.preventDefault();
                      void act(String(task.id), () => openMission(task));
                    }}>{task.title}</a
                  >
                  {#if linkedSession}<a
                      class="session-membership"
                      href="/sessoes"
                      onclick={(event) => {
                        event.preventDefault();
                        void act(String(task.id), () => openMission(task));
                      }}>Em sessão · {linkedSession.name}</a
                    >{/if}
                  <small
                    >{areaName(task.areaId)} · {task.plannedTime ??
                      'Flexível'}{task.estimatedMinutes
                      ? ` · ${task.estimatedMinutes} min`
                      : ''} · {done
                      ? task.recurrence
                        ? isFrequencyGoal(task) || !nextPlannedDate(task, today)
                          ? `Concluída hoje · ${recurrenceLabel(task)}`
                          : `Concluída hoje · Próxima ${formatCalendar(nextPlannedDate(task, today) ?? today)}`
                        : 'Concluída'
                      : task.recurrence
                        ? isFrequencyGoal(task) ||
                          recurrenceEnded(task.recurrence, today)
                          ? recurrenceLabel(task)
                          : `${todayRows.length ? 'Hoje' : formatCalendar(nextPlannedDate(task, today) ?? task.recurrence.startDate)} · ${recurrenceLabel(task)}`
                        : task.plannedDate
                          ? task.plannedDate <= today
                            ? removedToday(task)
                              ? 'Fora de hoje · volta ao plano amanhã'
                              : 'Planejada para hoje'
                            : formatCalendar(task.plannedDate)
                          : recurrenceLabel(task)}</small
                  >
                  {#if todayRows.length > 1}<details
                      class="mission-occurrences"
                    >
                      <summary>{todayRows.length} vezes hoje</summary
                      >{#each todayRows as occurrence (occurrence.id)}<a
                          href={executionHref(occurrence.id)}
                          onclick={async (event) => {
                            event.preventDefault();
                            await act('open:' + occurrence.id, async () => {
                              await ensureOccurrence(
                                occurrence.taskId,
                                occurrence.originDate,
                              );
                              await goto(executionHref(occurrence.id));
                            });
                          }}
                          >Origem {occurrence.originDate} · {Math.round(
                            fraction(occurrence) * 100,
                          )}% · Iniciar →</a
                        >{/each}
                    </details>
                  {:else if todayRows[0]?.value > 0 && !done}<a
                      class="inline-progress"
                      href={executionHref(todayRows[0].id)}
                      ><progress
                        max="100"
                        value={fraction(todayRows[0]) * 100}
                        aria-label={'Progresso de ' + task.title}
                      ></progress>{Math.round(fraction(todayRows[0]) * 100)}% ·
                      Continuar</a
                    >{/if}
                </div>
                {#if reward}<div class="mission-reward" data-game="xp">
                    <span>+{reward.xp} XP</span><small data-game="loot"
                      >+{reward.gold} Ouro</small
                    >
                  </div>{/if}
                <ContextMenu label={`Ações para ${task.title}`}>
                  {#if todayRows[0]}<MissionActions
                      row={todayRows[0]}
                      recurring={!!task.recurrence}
                      disabled={pending.length > 0}
                    />{/if}
                  {#if task.archived}<Button
                      variant="quiet"
                      disabled={pending.includes(String(task.id))}
                      onclick={() =>
                        act(
                          String(task.id),
                          () =>
                            restoreArchivedTask(
                              task.id!,
                              `restore:${task.id}:${crypto.randomUUID()}`,
                            ),
                          task.completed || task.recurrence || !task.plannedDate
                            ? 'Missão restaurada.'
                            : task.plannedDate < today
                              ? 'Missão restaurada sem dia: a data dela já passou.'
                              : 'Missão restaurada no plano.',
                        )}>Restaurar</Button
                    ><a class="journey-link" href={`/missao/${task.id}`}
                      >Ver registros</a
                    >{:else}
                    <Button
                      variant="quiet"
                      onclick={() => {
                        editTask = task;
                        open = true;
                      }}>Editar missão</Button
                    ><a class="journey-link" href={`/missao/${task.id}`}
                      >Abrir missão</a
                    ><Button
                      variant="quiet"
                      disabled={pending.includes(String(task.id))}
                      onclick={() =>
                        act(
                          String(task.id),
                          () =>
                            scheduledToday(task)
                              ? removeToday(task)
                              : planTask(task.id!, true),
                          'Plano atualizado.',
                        )}
                      >{scheduledToday(task)
                        ? removalLabelOf(task)
                        : 'Planejar para hoje'}</Button
                    >{#if !done && !task.recurrence && !task.routineId && !task.reviewEnabled}<Button
                        variant="quiet"
                        onclick={() => {
                          dayTask = task;
                          dayOpen = true;
                        }}>Escolher dia</Button
                      >{/if}<Button
                      variant="quiet"
                      aria-pressed={!!task.pinned}
                      disabled={pending.includes(String(task.id))}
                      onclick={() =>
                        act(
                          String(task.id),
                          () => pinTask(task.id!, !task.pinned),
                          'Destaque atualizado.',
                        )}>{task.pinned ? 'Desafixar' : 'Fixar'}</Button
                    >{#if canComplete && !linkedSession && !taskSteps(task).length && filter !== 'upcoming'}<Button
                        disabled={pending.includes(String(task.id))}
                        onclick={() => complete(task)}>Completar missão</Button
                      >{/if}{#if done && task.completionEventId}<Button
                        variant="quiet"
                        disabled={pending.includes(String(task.id))}
                        onclick={() => requestUndo(task.id!)}
                        >Desfazer conclusão</Button
                      >{/if}
                  {/if}
                  {#if !task.archived}<Button
                      variant="quiet"
                      onclick={() => {
                        removalTask = task;
                        removalMode = 'archive';
                        removalOpen = true;
                      }}>Arquivar missão</Button
                    >{/if}
                  {#if isPersonalTask(task)}<Button
                      variant="danger"
                      onclick={() => {
                        removalTask = task;
                        removalMode = 'delete';
                        removalOpen = true;
                      }}>Excluir definitivamente</Button
                    >{/if}
                </ContextMenu>
              </li>
            {/each}
          </ul>{:else}<div class="organizer-empty">
            <Icon name="missions" size={30} />
            <h3>
              {filter === 'today'
                ? 'Seu dia está livre.'
                : 'Nenhuma missão nesta seleção.'}
            </h3>
            <p>
              {filter === 'today'
                ? 'Planeje uma atividade para hoje ou consulte suas próximas missões.'
                : 'Experimente outro filtro ou registre uma nova atividade.'}
            </p>
            <Button variant="secondary" onclick={create}>Criar missão</Button>
          </div>{/if}
      </section>
    {/if}
    <Dialog bind:open={todayRemovalOpen} title="Tirar de hoje"
      ><p>
        Escolha qual delas. O progresso{$gameLayer === 'desligada'
          ? ''
          : ', as recompensas'} e as sessões iniciadas serão preservados. Esta ação
        não arquiva nem exclui a missão.
      </p>
      {#each removalRows as row (row.id)}<Button
          variant="secondary"
          onclick={() => confirmTodayRemoval(row)}
          >Tirar {row.title} de hoje · origem {formatCalendar(
            row.originDate,
          )}</Button
        >{/each}<Button
        variant="quiet"
        onclick={() => (todayRemovalOpen = false)}>Cancelar</Button
      ></Dialog
    >
    <SessionSelection bind:open={selectionOpen} snapshot={data} />
    <QuickCreate
      bind:open
      snapshot={data}
      {editTask}
      defaultAreaId={area === 'all' ? undefined : Number(area)}
      oncreated={() =>
        (notice = editTask
          ? 'Missão atualizada.'
          : 'Missão salva. Você pode criar outra ou continuar seu planejamento.')}
    />
  {/if}
</section>
<TaskRemovalDialog
  bind:open={removalOpen}
  task={removalTask}
  mode={removalMode}
  onremoved={(mode) => {
    selected = selected.filter((id) => id !== removalTask?.id);
    notice =
      mode === 'delete'
        ? 'Missão excluída definitivamente.'
        : $gameLayer === 'desligada'
          ? 'Missão arquivada. Histórico preservado.'
          : 'Missão arquivada. Histórico e recompensas preservados.';
  }}
/>
<Dialog bind:open={dayOpen} title="Escolher dia">
  {#if dayTask}{@const task = dayTask}
    <p>{task.title}</p>
    <DayOptions
      active={dayOpen}
      {task}
      current={task.plannedDate}
      onchoose={(day) => placeTask(task, day)}
    />{/if}
</Dialog>
<Dialog bind:open={undoOpen} title="Revisar correção">
  {#if undoSelection}{#if $gameLayer === 'desligada'}<p>
        A conclusão será desfeita. O histórico continua registrado.
      </p>{:else}<p>
        Débito a compensar: {undoSelection.impact.xp} XP · {undoSelection.impact
          .gold} Ouro · {undoSelection.impact.food} Comida.
      </p>
      <p>
        Ganhos futuros compensarão o débito. Níveis, compras, construções e
        prêmios de estágio já alcançados serão preservados.
      </p>{/if}
    <Button disabled={pending.length > 0} onclick={confirmUndo}
      >Confirmar correção</Button
    >{/if}
</Dialog>

<style>
  .missions-organizer {
    max-width: none;
    margin: 0;
    /* D05: gold only for the main action, rewards and progress. */
    --lmu-border: #6f7f79;
    --rpg-line: #6b7a7473;
    --rpg-engraving: #a7b2a740;
    --d05-heading: #ece4d0;
    --d05-label: var(--lmu-muted);
    --d05-link: #d6e2db;
    --d05-border: var(--lmu-line);
    --d05-surface-1: #061115f5;
    --d05-surface-2: #0c1b1e;
    --d05-surface-3: #15272b;
  }
  .missions-heading {
    background:
      linear-gradient(90deg, #061115 20%, #06111544 80%), var(--heading-art);
    background-size: cover;
    background-position:
      center,
      center 42%;
    min-height: 124px;
    padding: 16px;
    margin: 0 0 10px;
    border-radius: 6px;
    align-items: center;
  }
  .missions-heading h1 {
    font: 500 2.65rem/1.05 var(--lmu-display);
    color: var(--d05-heading);
    margin: 6px 0;
  }
  .missions-heading p {
    font-size: 0.85rem;
    color: #c5cfb9;
    margin: 4px 0;
  }
  .missions-heading .lmu-eyebrow {
    font-size: 0.75rem;
    color: var(--d05-label);
    letter-spacing: 0.04em;
  }
  .organizer-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin: 0 0 12px;
  }
  .organizer-primary-controls {
    min-width: 0;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .mission-session-tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
  }
  .mission-session-tools {
    font-size: 0.8rem;
    color: var(--d05-label);
  }
  .organizer-compact-filters {
    display: grid;
    grid-template-columns: minmax(180px, 1.5fr) minmax(150px, 0.7fr) auto;
    align-items: start;
    gap: 10px;
  }
  .organizer-compact-filters label {
    margin: 0;
  }
  .organizer-compact-filters input,
  .organizer-compact-filters select {
    min-height: 38px;
    font-size: 0.85rem;
    padding: 7px 10px;
    border-radius: 6px;
  }
  .organizer-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .organizer-filters label {
    flex: 1;
    min-width: 100px;
    display: block;
  }
  .extra-filters {
    position: relative;
    font-size: 0.8rem;
    margin: 0;
  }
  .extra-filters summary {
    cursor: pointer;
    color: var(--d05-label);
    min-height: 38px;
    display: flex;
    align-items: center;
    padding: 6px 10px;
    border: 1px solid #736845;
    border-radius: 6px;
  }
  .extra-filters[open] {
    grid-column: 1/-1;
    border: 1px solid #736845;
    border-radius: 6px;
    padding: 10px;
    background: #102022;
  }
  .extra-filters[open] summary {
    border: 0;
    padding: 0;
    min-height: 30px;
  }
  .extra-filters > label {
    margin: 8px 0;
    max-width: 400px;
  }
  .organizer-options {
    display: flex;
    gap: 16px;
    align-items: center;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .organizer-list {
    padding: 10px 12px;
    margin: 0 0 14px;
    border-color: var(--d05-border);
  }
  .organizer-list > :global(.rpg-trim) {
    display: none;
  }
  .organizer-list h2 {
    font: 500 1.45rem var(--lmu-display);
    color: var(--d05-heading);
    margin: 0 0 8px;
  }
  .organizer-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 5px;
  }
  .area-group h3 {
    font: 600 1rem var(--lmu-font);
    color: var(--d05-heading);
    margin: 6px 0 3px;
  }
  .mission-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    min-height: 64px;
    border: 1px solid var(--d05-border);
    border-radius: 6px;
    background: var(--d05-surface-2);
    flex-wrap: wrap;
  }
  .mission-row:hover {
    background: var(--d05-surface-3);
  }
  .mission-copy {
    flex: 1;
    min-width: 0;
    line-height: 1.35;
  }
  .mission-copy > a,
  .mission-copy > strong {
    font: 600 1rem var(--lmu-font);
    color: #f1ead4;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .mission-copy a:hover {
    text-decoration: underline;
  }
  .mission-copy > small,
  .mission-reward small {
    display: block;
    font-size: 0.78rem;
    line-height: 1.45;
    color: #b9c8bc;
    margin-top: 3px;
  }
  .inline-progress {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.78rem;
    margin-top: 4px;
    color: var(--d05-label);
  }
  .inline-progress progress {
    width: 84px;
    height: 6px;
  }
  .mission-reward {
    text-align: right;
    font-size: 0.85rem;
    color: var(--rpg-gold);
    font-variant-numeric: lining-nums tabular-nums;
  }
  .mission-check,
  .mission-check-static,
  .mission-selection {
    display: grid;
    place-items: center;
    width: 32px;
    height: 36px;
    flex: 0 0 32px;
    border: 1px solid var(--d05-border);
    border-radius: 4px;
    background: #071418;
    color: var(--d05-label);
  }
  .mission-selection input {
    width: 20px;
    height: 20px;
    accent-color: #e0b45b;
  }
  .mission-check {
    cursor: pointer;
  }
  .mission-check:hover {
    background: var(--d05-surface-3);
    color: var(--d05-heading);
  }
  .mission-done .mission-copy > a {
    color: #b9c9bd;
  }
  .reversed {
    opacity: 0.75;
  }
  .mission-occurrences {
    font-size: 0.78rem;
    padding-top: 4px;
  }
  .mission-occurrences a {
    display: block;
  }
  .organizer-empty {
    padding: 24px 12px;
    text-align: center;
    color: #b6c3ba;
  }
  .organizer-empty h3 {
    font-family: var(--lmu-display);
  }
  @media (max-width: 900px) {
    .missions-heading {
      min-height: 118px;
      padding: 12px 10px;
    }
    .missions-heading h1 {
      font-size: 2.1rem;
    }
  }
  @media (max-width: 600px) {
    .missions-heading {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 6px;
    }
    .missions-heading > div {
      min-width: 0;
    }
    .missions-heading h1 {
      font-size: 1.9rem;
    }
    .missions-heading p {
      font-size: 0.78rem;
    }
    .organizer-primary-controls {
      gap: 8px;
    }
    .missions-organizer :global(.organizer-tabs) {
      flex-wrap: nowrap;
      overflow-x: auto;
      width: 100%;
    }
    .missions-organizer :global(.organizer-tabs .lmu-tab) {
      flex: 0 0 auto;
      padding: 5px 9px;
      font-size: 0.85rem;
    }
    .missions-organizer :global(.organizer-tabs small) {
      display: none;
    }
    .organizer-compact-filters {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px;
    }
    .search-field {
      grid-column: 1/-1;
    }
    .organizer-list {
      padding: 8px;
    }
    .mission-row {
      gap: 7px;
      padding: 8px;
    }
    .mission-copy {
      flex-basis: calc(100% - 120px);
    }
    .mission-reward {
      margin-left: 78px;
      display: flex;
      gap: 8px;
      font-size: 0.78rem;
      align-items: center;
    }
    .mission-reward small {
      margin: 0;
    }
    .mission-copy > a {
      font-size: 1.1rem;
    }
    .mission-check,
    .mission-check-static,
    .mission-selection {
      width: 28px;
      flex-basis: 28px;
    }
  }

  .workspace-navigation {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    margin: 0 0 18px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--d05-border);
  }
  .missions-organizer :global(.workspace-tabs) {
    flex: 1;
  }
  .history-period {
    display: flex;
    align-items: end;
    flex-wrap: wrap;
    gap: 12px;
    padding: 14px 16px;
    background: #0d2021;
    border: 1px solid var(--d05-border);
    border-radius: 8px;
    margin-bottom: 12px;
  }
  .history-period > div {
    flex: 1;
    min-width: 190px;
  }
  .history-period strong {
    color: var(--d05-heading);
    font: 600 1.125rem var(--lmu-font);
  }
  .history-period small {
    display: block;
    color: #acbdb1;
    font-size: 0.8rem;
    margin-top: 4px;
  }
  .history-period label {
    flex: 0 1 155px;
    margin: 0;
  }
  .history-period input {
    width: 100%;
    min-width: 0;
    min-height: 42px;
    margin-top: 6px;
    padding: 8px 10px;
    border: 1px solid var(--d05-border);
    border-radius: 6px;
    background: #071416;
    color: #f1e5c9;
    color-scheme: dark;
    font: inherit;
    cursor: pointer;
  }
  .history-period input:focus-visible {
    outline: 2px solid #e9c16d;
    outline-offset: 2px;
  }
  .result-context {
    font-size: 0.77rem;
    color: #a9bcae;
    margin: 0 0 8px;
  }
  .mission-copy > .session-membership {
    display: inline-block;
    font: 500 0.76rem/1.4 var(--lmu-font);
    color: var(--d05-label);
    border: 1px solid var(--d05-border);
    border-radius: 5px;
    padding: 2px 6px;
    margin: 4px 0;
  }
  /* Cinco abas com ícone ao lado só cabem a partir daqui. */
  @media (max-width: 760px) {
    .workspace-navigation {
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .missions-organizer :global(.workspace-tabs) {
      flex-basis: 100%;
    }
    .missions-organizer :global(.workspace-tabs .lmu-tab) {
      flex-direction: column;
      gap: 2px;
      padding: 5px 3px;
      font-size: 0.8rem;
      white-space: nowrap;
    }
  }
  @media (max-width: 600px) {
    .history-period {
      padding: 12px;
      gap: 8px;
    }
    .history-period > div {
      flex-basis: 100%;
    }
    .history-period label {
      flex: 1 1 140px;
      min-width: 0;
    }
    .mission-row {
      gap: 7px;
      padding: 9px 7px;
    }
    .mission-copy > a,
    .mission-copy > strong {
      font-size: 1.06rem;
    }
  }

  @media (max-width: 600px) {
    .mission-task-row {
      display: grid;
      grid-template-columns: 28px 28px minmax(0, 1fr) 36px;
      gap: 3px 7px;
    }
    .mission-task-row > .mission-copy {
      grid-column: 3;
    }
    .mission-task-row > .mission-reward {
      grid-column: 3;
      grid-row: 2;
      margin: 0;
      justify-self: start;
    }
    .mission-task-row > :global(.context-trigger) {
      grid-column: 4;
      grid-row: 1/3;
    }
    .missions-organizer :global(.organizer-tabs small) {
      display: inline;
    }
  }

  .mission-check :global(svg) {
    opacity: 0;
  }
  .mission-check:hover :global(svg),
  .mission-check:focus-visible :global(svg) {
    opacity: 1;
  }

  .workspace-navigation {
    margin-bottom: 12px;
    padding-bottom: 10px;
  }
  .organizer-toolbar {
    gap: 8px;
  }
  .organizer-toolbar > :global(.lmu-button) {
    justify-self: start;
    min-height: 28px;
    padding: 3px 8px;
    font-size: 0.75rem;
  }

  .completion-feedback {
    position: fixed;
    bottom: 22px;
    right: 22px;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: min(450px, calc(100vw - 24px));
    background: #102727;
    color: #e9d5a2;
    border: 1px solid #b38a3c;
    border-radius: 8px;
    padding: 13px;
    box-shadow: 0 8px 28px #0008;
  }
  .completion-feedback div {
    min-width: 0;
  }
  .completion-feedback strong {
    display: block;
    overflow-wrap: anywhere;
    font: 600 1.05rem var(--lmu-font);
  }
  .completion-feedback span {
    display: block;
    font-size: 0.8rem;
    margin-top: 4px;
  }
  .completion-feedback button {
    background: transparent;
    color: #d7c597;
    border: 0;
    min-width: 36px;
    min-height: 36px;
    cursor: pointer;
  }
  @media (max-width: 760px) {
    .completion-feedback {
      bottom: 85px;
      right: 12px;
    }
  }
</style>
