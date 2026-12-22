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
  import { dayLabel, minutesLabel } from '$services/capture';
  import { staleDays } from '$services/dayRow';
  import TaskRemovalDialog from './TaskRemovalDialog.svelte';
  import '$lib/rpg-theme.css';
  import { onMount, tick } from 'svelte';
  import { executionHref } from './dayQueue';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { hasPendingWork as isPending } from './pendingMission';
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
    readMissionSession,
    type MissionSession,
  } from '$services/missionSession';
  import { dateKey } from '$services/rewardService';
  import {
    isFrequencyGoal,
    nextPlannedDate,
    recurrenceLabel,
  } from '$services/recurrence';
  import { addCalendarDays, formatCalendar } from '$services/calendar';
  import type { Task } from '$services/db';
  import { guardUpdates } from './guardUpdates';
  import QuickCreate from './QuickCreate.svelte';
  import AreasDialog from './AreasDialog.svelte';
  import Button from '$lib/ui/Button.svelte';
  import Tabs from '$lib/ui/Tabs.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import LineIcon from '$lib/ui/LineIcon.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import ListHeading from './ListHeading.svelte';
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
  const dayMode = $derived(page.url.searchParams.get('mode') === 'day');
  const workspaceTitle = $derived(
    {
      list: 'Missões',
      semdia: 'Sem dia',
      agenda: dayMode ? 'Dia' : 'Semana',
      routines: 'Rotinas',
      sessions: 'Sessões ativas',
      areas: 'Áreas',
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
  let groupBy = $state<'day' | 'area' | 'project'>('day'),
    pinnedOnly = $state(false);
  let storedSession = $state<MissionSession | null>(null);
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
  const planned = $derived(data ? todayView(data, today).planned : []);
  const planPlace = $derived(
    new Map(planned.map((row, index) => [row.taskId, index])),
  );
  /** Dia em que a missão volta a aparecer, se não for hoje. */
  const nextDay = (task: Task) =>
    removedToday(task)
      ? addCalendarDays(today, 1)
      : nextPlannedDate(task, today);
  type Group = { key: string; label: string; href?: string };
  function dayGroup(task: Task): Group {
    if (filter !== 'upcoming') {
      if (task.completed && !task.recurrence && !task.reviewEnabled)
        return { key: '9', label: 'Concluídas' };
      if (planPlace.has(task.id!)) return { key: '0', label: 'Hoje' };
    }
    const next = nextDay(task);
    if (next)
      return next <= addCalendarDays(today, 6)
        ? { key: `1${next}`, label: dayLabel(next, today) }
        : { key: '2', label: 'Mais adiante' };
    if (isFrequencyGoal(task)) return { key: '3', label: 'Metas da semana' };
    if (task.plannedDate || task.recurrence || task.reviewEnabled)
      return { key: '4', label: 'Outros dias' };
    return task.someday
      ? { key: '6', label: 'Algum dia' }
      : { key: '5', label: 'Sem dia' };
  }
  function groupOf(task: Task): Group {
    if (groupBy === 'area') {
      const label = areaName(task.areaId);
      return { key: label, label };
    }
    if (groupBy === 'project') {
      const found = data?.projects.find((item) => item.id === task.projectId);
      return found
        ? {
            key: `0${found.name}|${found.id}`,
            label: found.name,
            href: `/projetos/${found.id}`,
          }
        : { key: '1', label: 'Sem projeto' };
    }
    return dayGroup(task);
  }
  const tasks = $derived(
    data?.tasks.filter((task) => !task.archived && matchesFilters(task)) ?? [],
  );
  const archivedTasks = $derived(
    data?.tasks.filter((task) => task.archived && matchesFilters(task)) ?? [],
  );
  const hasPendingWork = (task: Task) =>
    isPending(task, data?.plannedToday ?? [], today);
  const openSessions = $derived(data?.sessions.filter(isOpenSession) ?? []);
  const undatedView = $derived(data ? inboxView(data, today) : undefined);
  const undatedCount = $derived(
    (undatedView?.inbox.length ?? 0) + (undatedView?.someday.length ?? 0),
  );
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
          Number(!!b.pinned) - Number(!!a.pinned) ||
          Number(
            ['active', 'paused'].includes(b.executionState ?? '') &&
              available(b),
          ) -
            Number(
              ['active', 'paused'].includes(a.executionState ?? '') &&
                available(a),
            ) ||
          // No mesmo grupo: a ordem do plano de hoje, depois a data.
          (planPlace.get(a.id!) ?? 1e6) - (planPlace.get(b.id!) ?? 1e6) ||
          (nextDay(a) ?? '').localeCompare(nextDay(b) ?? '') ||
          (b.id ?? 0) - (a.id ?? 0),
      ),
  );
  const groups = $derived.by(() => {
    if (filter === 'archived')
      return [{ key: '', label: '', tasks: visible }] as (Group & {
        tasks: Task[];
      })[];
    const found: Record<string, Group & { tasks: Task[] }> = {};
    for (const task of visible) {
      const group = groupOf(task);
      (found[group.key] ??= { ...group, tasks: [] }).tasks.push(task);
    }
    return Object.values(found).sort((a, b) =>
      a.key.localeCompare(b.key, 'pt-BR'),
    );
  });
  const pendingTotal = $derived(
    data?.tasks.filter((task) => !task.archived && hasPendingWork(task))
      .length ?? 0,
  );
  const extraFilters = $derived(
    area !== 'all' ||
      !!project ||
      pinnedOnly ||
      ['today', 'upcoming', 'undated'].includes(filter),
  );
  const filtered = $derived(
    extraFilters || !!search || !!historyFrom || !!historyTo,
  );
  /** Quando a missão volta, se o grupo não diz o dia. */
  function whenLabel(task: Task): string {
    if (removedToday(task)) return 'fora de hoje, volta amanhã';
    const next = nextDay(task);
    const here = planPlace.has(task.id!) && filter !== 'upcoming';
    if (groupBy === 'day')
      return !here && next && next > addCalendarDays(today, 6)
        ? formatCalendar(next)
        : '';
    if (here) return 'hoje';
    if (next) return dayLabel(next, today).toLocaleLowerCase('pt-BR');
    if (task.plannedDate || task.recurrence || task.reviewEnabled) return '';
    return task.someday ? 'algum dia' : 'sem dia';
  }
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
</script>

{#snippet statusTabs()}<Tabs
    class="organizer-tabs"
    label="Agenda de missões"
    items={[
      { id: 'pending', label: 'Pendentes', count: counts.pending },
      { id: 'completed', label: 'Concluídas', count: completedCount },
      { id: 'all', label: 'Todas', count: counts.all },
      ...(openSessions.length || workspaceView === 'sessions'
        ? [
            {
              id: 'sessions',
              label: 'Sessões ativas',
              count: openSessions.length,
            },
          ]
        : []),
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

{#snippet listSummary()}{countLabel(
    pendingTotal,
    'pendente',
    'pendentes',
  )}{/snippet}

{#snippet undatedSummary()}{undatedView?.inbox.length ?? 0} na caixa · {undatedView
    ?.someday.length ?? 0} em Algum dia{/snippet}

{#snippet headActions()}
  {#if ['list', 'semdia', 'agenda'].includes(workspaceView)}<Button
      variant="secondary"
      size="m"
      onclick={create}>Nova missão</Button
    >{/if}
  {#if workspaceView === 'list'}<ContextMenu label="Ferramentas de missões">
      <a href="/missoes?view=semdia">Sem dia ({undatedCount})</a>
      <a href="/missoes?view=areas">Áreas</a>
      <Button variant="quiet" onclick={() => (selectionOpen = true)}
        >Selecionar para executar</Button
      >
      <Button variant="quiet" onclick={() => changeView('sessions')}
        >Sessões ativas ({openSessions.length})</Button
      >
      <Button variant="quiet" onclick={() => (filter = 'history')}
        >Histórico de missões</Button
      >
      <Button variant="quiet" onclick={() => (filter = 'archived')}
        >Arquivadas</Button
      >
    </ContextMenu>{/if}
{/snippet}

{#snippet notices()}
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  <InvalidTasksNotice tasks={data?.invalidTasks ?? []} />
  <UndoNotice
    bind:notice
    bind:undo={planUndo}
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
{/snippet}

<svelte:head><title>{workspaceTitle} · Level Me Up</title></svelte:head>
<section class="rpg-theme missions-organizer">
  {#if !data || !['agenda', 'routines'].includes(workspaceView) || (workspaceView === 'agenda' && dayMode)}
    <ListHeading
      title={workspaceTitle}
      back={!data || ['list', 'routines'].includes(workspaceView)
        ? undefined
        : workspaceView === 'agenda'
          ? { href: '/missoes?view=agenda', label: 'Semana' }
          : { href: '/missoes', label: 'Missões' }}
      sub={!data
        ? undefined
        : workspaceView === 'list'
          ? listSummary
          : workspaceView === 'semdia'
            ? undatedSummary
            : undefined}
      actions={data ? headActions : undefined}
    />
    {@render notices()}
  {/if}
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
    {:else if workspaceView === 'agenda' && !dayMode}
      <WeekPlanner snapshot={data} {notices} />
    {:else if workspaceView === 'sessions'}
      <div class="organizer-toolbar">{@render statusTabs()}</div>
      <ProductivityWorkspace view="sessions" snapshot={data} />
    {:else if workspaceView !== 'list'}<ProductivityWorkspace
        view={workspaceView}
        snapshot={data}
        {notices}
      />{:else}
      <div class="organizer-toolbar">
        <label class="search-field"
          ><LineIcon name="buscar" size={17} /><span class="sr-only"
            >Buscar missão</span
          ><input
            type="search"
            bind:value={search}
            placeholder="Buscar missão…"
          /></label
        >
        {#if !['completed', 'history', 'archived'].includes(filter)}<div
            class="group-by"
            role="group"
            aria-label="Agrupar por"
          >
            {#each [['day', 'Dia'], ['area', 'Área'], ['project', 'Projeto']] as const as [id, label] (id)}<button
                type="button"
                aria-pressed={groupBy === id}
                onclick={() => (groupBy = id)}>{label}</button
              >{/each}
          </div>{/if}
        <details class="extra-filters" class:active={extraFilters}>
          <summary
            ><LineIcon name="filtrar" size={15} />Mais filtros{extraFilters
              ? ' · ativos'
              : ''}</summary
          >
          <div class="extra-fields">
            <label class="journey-label"
              >Área<select bind:value={area}
                ><option value="all">Todas as áreas</option><option value="0"
                  >Geral</option
                >{#each data.areas as item (item.id)}<option
                    value={String(item.id)}>{item.nome}</option
                  >{/each}</select
              ></label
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
            <label class="journey-check"
              ><input type="checkbox" bind:checked={pinnedOnly} />Apenas fixadas</label
            >
          </div>
        </details>
        {@render statusTabs()}
        {#if filtered}<Button
            variant="quiet"
            size="s"
            onclick={() => {
              search = '';
              area = 'all';
              project = '';
              pinnedOnly = false;
              historyFrom = '';
              historyTo = '';
              if (['today', 'upcoming', 'undated'].includes(filter))
                filter = 'pending';
            }}>Limpar filtros</Button
          >{/if}
        {#if storedSession}<a
            class="lmu-button lmu-button--secondary lmu-button--s"
            href="/sessao">Retomar sessão do dia</a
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
      <p
        class="result-context"
        class:sr-only={!filtered && ['pending', 'all'].includes(filter)}
        role="status"
      >
        {['completed', 'history'].includes(filter)
          ? `${countLabel(history.filter((event) => !event.reversedAt).length + legacy.length, 'conclusão', 'conclusões')} · registros corrigidos continuam consultáveis`
          : `${visible.length} ${visible.length === 1 ? 'missão' : 'missões'}${filter === 'archived' ? ' arquivadas' : ''}`}
      </p>
      <section
        class="organizer-list"
        aria-label={['completed', 'history'].includes(filter)
          ? 'Histórico de conclusões'
          : 'Lista de missões'}
      >
        <h2
          class:sr-only={!['completed', 'history', 'archived'].includes(filter)}
        >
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
        {:else if visible.length}
          {#each groups as group (group.key)}
            {#if group.label}<div class="area-group">
                <h3>{group.label}</h3>
                <span>{group.tasks.length}</span>
                {#if group.href}<a class="group-link" href={group.href}
                    >Abrir projeto</a
                  >{/if}
              </div>{/if}
            <ul aria-label={group.label || undefined}>
              {#each group.tasks as task (task.id)}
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
                {@const unplaced =
                  !done &&
                  !task.archived &&
                  !task.recurrence &&
                  !task.routineId &&
                  !task.reviewEnabled &&
                  !task.plannedDate &&
                  !scheduledToday(task)}
                {@const when = task.archived ? '' : whenLabel(task)}
                {@const stale = staleDays(
                  task,
                  today,
                  data.occurrences,
                  data.executionRecords,
                )}
                {@const projectName =
                  groupBy === 'project'
                    ? ''
                    : data.projects.find((item) => item.id === task.projectId)
                        ?.name}
                <li
                  class="mission-row mission-task-row"
                  class:mission-done={done}
                >
                  {#if canComplete && !linkedSession && (!task.tracking || task.tracking.method === 'direct') && !taskSteps(task).length && todayRows.length <= 1 && filter !== 'upcoming'}<button
                      class="mission-check"
                      disabled={pending.includes(String(task.id))}
                      aria-label={`Concluir ${task.title}`}
                      onclick={() => complete(task)}
                      ><Icon name="check" size={18} /></button
                    >{:else}<span class="mission-check-static" class:done
                      >{#if done}<Icon name="check" size={18} />{:else}<span
                          aria-hidden="true">·</span
                        >{/if}</span
                    >{/if}
                  <div class="mission-copy">
                    <a
                      class="mission-title"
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
                    {#if task.importance === 'high' && !done}<small class="high"
                        >importante</small
                      >{/if}
                    {#if task.pinned}<small>fixada</small>{/if}
                    {#if task.recurrence || task.reviewEnabled}<small
                        ><span aria-hidden="true">↻</span>
                        <span class="repeat">{recurrenceLabel(task)}</span
                        ></small
                      >{/if}
                    {#if done}<small
                        >{!task.recurrence
                          ? 'concluída'
                          : !isFrequencyGoal(task) &&
                              nextPlannedDate(task, today)
                            ? `concluída hoje, próxima ${formatCalendar(nextPlannedDate(task, today)!)}`
                            : 'concluída hoje'}</small
                      >{:else if when}<small>{when}</small>{/if}
                    {#if projectName}<small class="extra">{projectName}</small
                      >{/if}
                    {#if stale}<small class="stale"
                        >parada há {stale} dias</small
                      >{/if}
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
                        ></progress>{Math.round(fraction(todayRows[0]) * 100)}%
                        · Continuar</a
                      >{/if}
                  </div>
                  <div class="mission-meta">
                    <ApprovedIcon
                      name={areaIconKey(
                        task,
                        data?.areas ?? [],
                        data?.profile?.generalAreaIconKey,
                      )}
                      size={20}
                    /><span
                      >{[
                        groupBy === 'area' && filter !== 'archived'
                          ? ''
                          : areaName(task.areaId),
                        task.plannedTime ?? '',
                        task.estimatedMinutes
                          ? minutesLabel(task.estimatedMinutes)
                          : '15 min*',
                      ]
                        .filter(Boolean)
                        .join(' · ')}</span
                    >{#if reward}<span class="mission-reward" data-game="xp"
                        >+{reward.xp} XP<span data-game="loot"
                          >&nbsp;· +{reward.gold} Ouro</span
                        ></span
                      >{/if}
                  </div>
                  {#if unplaced}<div class="mission-quick">
                      <Button
                        variant="secondary"
                        size="s"
                        disabled={pending.includes(String(task.id))}
                        aria-label={`Levar ${task.title} para hoje`}
                        onclick={() => placeTask(task, today)}>Hoje</Button
                      ><Button
                        variant="secondary"
                        size="s"
                        aria-haspopup="dialog"
                        aria-label={`Escolher outro dia para ${task.title}`}
                        onclick={() => {
                          dayTask = task;
                          dayOpen = true;
                        }}>Dia&nbsp;▾</Button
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
                            task.completed ||
                              task.recurrence ||
                              !task.plannedDate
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
                          onclick={() => complete(task)}
                          >Completar missão</Button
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
            </ul>{/each}
          {#if visible.some((task) => !task.estimatedMinutes)}<p
              class="list-note"
            >
              * Sem duração, conta 15 min.
            </p>{/if}
        {:else}<div class="organizer-empty">
            <LineIcon name={filtered ? 'buscar' : 'agenda'} size={30} />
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
    --d05-heading: var(--lmu-text);
    --d05-label: var(--lmu-muted);
    --d05-border: var(--lmu-line);
  }
  .organizer-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin: 0 0 12px;
  }
  .organizer-toolbar > :global(.organizer-tabs) {
    min-width: 0;
    margin-inline-start: auto;
  }
  .search-field {
    position: relative;
    flex: 1 1 14rem;
    min-width: 0;
    max-width: 25rem;
  }
  .search-field :global(.line-icon) {
    pointer-events: none;
    position: absolute;
    top: 50%;
    left: 12px;
    transform: translateY(-50%);
    color: var(--lmu-muted);
  }
  .search-field:focus-within :global(.line-icon) {
    color: var(--lmu-positive);
  }
  .search-field input {
    width: 100%;
    min-height: 42px;
    padding: 6px 10px 6px 38px;
    border: 1px solid var(--lmu-control-line);
    border-radius: 10px;
    background: color-mix(in srgb, var(--lmu-surface) 55%, var(--lmu-bg));
    color: var(--lmu-text);
    font: inherit;
    font-size: 0.9375rem;
  }
  .search-field input::placeholder {
    color: var(--lmu-muted);
    opacity: 1;
  }
  .group-by {
    display: inline-flex;
    max-width: 100%;
    flex-wrap: wrap;
    padding: 2px;
    border: 1px solid var(--lmu-line);
    border-radius: 10px;
    background: var(--lmu-bg);
  }
  .group-by button {
    min-height: 36px;
    padding: 0 11px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--lmu-muted);
    font: 600 0.8125rem var(--lmu-font);
    cursor: pointer;
  }
  .group-by button:hover {
    color: var(--lmu-text);
  }
  .group-by [aria-pressed='true'] {
    background: color-mix(in srgb, var(--lmu-positive) 13%, var(--lmu-surface));
    box-shadow: inset 0 0 0 1px var(--lmu-positive);
    color: var(--lmu-positive);
  }
  .group-by button:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 1px;
  }
  .extra-filters {
    min-width: 0;
    font-size: 0.875rem;
  }
  .extra-filters summary {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 42px;
    padding: 0 10px;
    border-radius: 8px;
    color: var(--d05-label);
    cursor: pointer;
  }
  .extra-filters summary::after {
    content: '';
    width: 7px;
    height: 7px;
    transform: rotate(45deg);
    border: solid currentColor;
    border-width: 0 1.5px 1.5px 0;
    margin-block-end: 4px;
  }
  .extra-filters[open] summary::after {
    transform: rotate(225deg);
    margin-block: 4px 0;
  }
  .extra-filters.active summary,
  .extra-filters[open] summary {
    color: var(--lmu-positive);
    font-weight: 600;
  }
  .extra-filters summary:hover {
    color: var(--lmu-text);
    background: var(--lmu-raised);
  }
  .extra-filters[open] {
    flex-basis: 100%;
    background: var(--lmu-surface);
    border-radius: 10px;
    padding-inline: 6px;
  }
  .extra-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 16px;
    padding: 4px 10px 10px;
  }
  .extra-fields label {
    margin: 0;
    min-width: 0;
    max-width: 100%;
  }
  .extra-fields select {
    min-height: 38px;
    max-width: 100%;
    padding: 6px 10px;
    font-size: 0.875rem;
    border-radius: 6px;
  }
  .organizer-list {
    margin: 0 0 14px;
  }
  .organizer-list h2:not(.sr-only) {
    margin: 10px 0 6px;
    font: 600 1.5rem/1.2 var(--lmu-display);
    color: var(--d05-heading);
  }
  .organizer-list ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .area-group {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 38px;
    margin-top: 14px;
    padding: 6px 10px;
    border-radius: 8px;
    background: linear-gradient(95deg, var(--lmu-surface), transparent);
  }
  .area-group::before {
    content: '';
    flex: none;
    width: 6px;
    height: 6px;
    background: var(--lmu-positive);
    transform: rotate(45deg);
  }
  .area-group h3 {
    margin: 0;
    font: 600 0.9375rem var(--lmu-font);
    color: var(--lmu-text);
    overflow-wrap: anywhere;
  }
  .area-group span {
    min-width: 1.5rem;
    padding: 1px 6px;
    text-align: center;
    border-radius: 1rem;
    color: var(--lmu-muted);
    background: var(--lmu-raised);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  .group-link {
    margin-left: auto;
    font-size: 0.8125rem;
    color: var(--lmu-link, #d6e2db);
  }
  .mission-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    min-height: 48px;
    padding: 4px 0;
    border-bottom: 1px solid
      color-mix(in srgb, var(--lmu-line) 62%, transparent);
  }
  .mission-row:hover,
  .mission-row:focus-within {
    background: color-mix(in srgb, var(--lmu-raised) 60%, transparent);
  }
  .mission-copy {
    flex: 1;
    min-width: 0;
    line-height: 1.35;
  }
  .mission-copy > a,
  .mission-copy > strong {
    font: 600 1rem/1.35 var(--lmu-font);
    color: var(--lmu-text);
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .mission-copy a:hover {
    text-decoration: underline;
  }
  .mission-copy small {
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .mission-row:not(.mission-task-row) .mission-copy small {
    display: block;
  }
  .mission-task-row {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto auto 36px;
    gap: 0 8px;
    padding: 0;
  }
  .mission-task-row .mission-copy {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 3px 10px;
    padding: 7px 0;
  }
  .mission-task-row .high {
    color: var(--lmu-action, #e8ad57);
    font-weight: 600;
  }
  .mission-task-row .stale {
    color: var(--lmu-discovery);
  }
  .mission-meta {
    grid-column: 3;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
    font-variant-numeric: tabular-nums;
    max-width: 36ch;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .mission-quick {
    grid-column: 4;
    display: flex;
    gap: 4px;
  }
  .mission-quick :global(.lmu-button) {
    min-height: 30px;
    padding: 0 10px;
  }
  .mission-task-row > :global(.context-trigger) {
    grid-column: 5;
    justify-self: end;
  }
  .inline-progress {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .mission-copy > .inline-progress {
    font-size: 0.8125rem;
    font-weight: 400;
    color: var(--d05-label);
  }
  .inline-progress progress {
    width: 84px;
    height: 6px;
  }
  .mission-reward {
    font-size: 0.8125rem;
    color: var(--rpg-gold);
    font-variant-numeric: lining-nums tabular-nums;
  }
  .history-row .mission-reward {
    text-align: right;
  }
  .mission-check,
  .mission-check-static {
    display: grid;
    place-items: center;
    width: 34px;
    height: 40px;
    padding: 0;
    border: 0;
    background: none;
  }
  .mission-check {
    cursor: pointer;
  }
  .mission-check > :global(svg),
  .mission-check-static.done > :global(svg) {
    width: 20px;
    height: 20px;
    padding: 2px;
    border: 2px solid var(--lmu-control-line, #70868b);
    border-radius: 50%;
    color: transparent;
  }
  .mission-check:hover > :global(svg),
  .mission-check:focus-visible > :global(svg) {
    border-color: var(--lmu-positive, #7bc4b1);
    color: var(--lmu-positive, #7bc4b1);
  }
  .mission-check-static.done > :global(svg) {
    border-color: var(--lmu-positive, #7bc4b1);
    background: var(--lmu-positive, #7bc4b1);
    color: var(--lmu-bg, #071114);
  }
  .mission-check-static > span {
    color: var(--lmu-muted);
  }
  .mission-done .mission-copy > .mission-title {
    color: var(--lmu-muted);
    text-decoration: line-through;
  }
  .reversed {
    opacity: 0.75;
  }
  .mission-occurrences {
    font-size: 0.8125rem;
  }
  .mission-occurrences summary {
    min-height: 24px;
    padding: 0;
    cursor: pointer;
  }
  .mission-occurrences a {
    display: block;
  }
  .mission-copy > .session-membership {
    padding: 0 6px;
    border: 1px solid var(--d05-border);
    border-radius: 5px;
    font: 500 0.8125rem/1.5 var(--lmu-font);
    color: var(--d05-label);
  }
  .list-note,
  .result-context {
    margin: 8px 0 0;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .organizer-empty {
    margin-top: 16px;
    padding: clamp(24px, 5vw, 54px) 18px;
    text-align: center;
    text-wrap: pretty;
    color: var(--lmu-muted);
    border: 1px solid var(--lmu-line);
    border-radius: 14px;
    background: var(--lmu-surface);
  }
  div.organizer-empty {
    background:
      linear-gradient(
        110deg,
        var(--lmu-surface) 10%,
        color-mix(in srgb, var(--lmu-bg) 88%, transparent) 62%,
        #08151bcc
      ),
      url('/art/ui/sidebar-map.webp') right 68% / cover;
  }
  .organizer-empty :global(.line-icon) {
    color: var(--lmu-positive);
  }
  .organizer-empty h3 {
    font: 600 1.75rem/1.2 var(--lmu-display);
    color: var(--lmu-text);
    margin: 10px 0 8px;
    text-wrap: balance;
  }
  .organizer-empty p {
    max-width: 45ch;
    margin: 0 auto 18px;
    line-height: 1.55;
  }
  .history-period {
    display: flex;
    align-items: end;
    flex-wrap: wrap;
    gap: 12px;
    padding: 10px 0 12px;
    border-bottom: 1px solid var(--d05-border);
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
  /* Celular: título na primeira linha; área, duração e dia na segunda. */
  @media (max-width: 760px) {
    .search-field {
      flex-basis: 100%;
      max-width: none;
    }
    .search-field input {
      font-size: 1rem;
    }
    .organizer-toolbar > :global(.organizer-tabs) {
      flex-basis: 100%;
      margin-inline-start: 0;
    }
    .organizer-toolbar > :global(.organizer-tabs .lmu-tab) {
      flex: 1 1 auto;
      padding-inline: 7px;
    }
    .search-field input,
    .extra-filters summary,
    .extra-fields select {
      min-height: 44px;
    }
    .group-by button {
      min-height: 40px;
    }
    .extra-filters summary {
      padding: 0 4px;
      gap: 5px;
    }
    .extra-fields {
      padding: 4px 0 10px;
    }
    .mission-task-row {
      grid-template-columns: 40px minmax(0, 1fr) auto 44px;
      gap: 0 4px;
      min-height: 54px;
      padding: 4px 0;
    }
    .mission-task-row > .mission-check,
    .mission-task-row > .mission-check-static {
      grid-row: 1/3;
      width: 40px;
      height: 46px;
    }
    .mission-task-row > .mission-copy {
      grid-column: 2/4;
      grid-row: 1;
      padding: 0;
    }
    .mission-task-row .extra {
      display: none;
    }
    .repeat {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .mission-task-row > .mission-meta {
      grid-column: 2;
      grid-row: 2;
      flex-wrap: wrap;
      justify-content: flex-start;
      white-space: normal;
    }
    .mission-task-row > .mission-quick {
      grid-column: 3;
      grid-row: 2;
    }
    .mission-quick :global(.lmu-button) {
      min-height: 40px;
    }
    .mission-task-row > :global(.context-trigger) {
      grid-column: 4;
      grid-row: 1/3;
      min-width: 44px;
      min-height: 44px;
    }
    .history-period > div {
      flex-basis: 100%;
    }
    .history-period label {
      flex: 1 1 140px;
      min-width: 0;
    }
    .completion-feedback {
      bottom: 85px;
      right: 12px;
    }
  }
</style>
