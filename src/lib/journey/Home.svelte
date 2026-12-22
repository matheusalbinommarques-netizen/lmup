<script lang="ts">
  import { todayView } from './todayView';
  import type { MissionStarter } from '$lib/content/experience';
  import DayStarters from './DayStarters.svelte';
  import BackupReminder from './BackupReminder.svelte';
  import { hasBackupContent } from '$services/backupReminder';
  import { countLabel } from '$lib/plural';
  import {
    changeToday,
    dayChangeNeedsConfirmation,
    todayRemovalKind,
  } from '$services/dailyPlanningService';
  import { moveToDay } from '$services/week';
  import { availableOn, fitDay } from '$services/capacity';
  import { nearerDeadline, nextReason } from '$services/nextReason';
  import { nearerText, nextReasonText } from './projectText';
  import { dayLoad } from '$services/dayLoad';
  import { removalLabel, removalMessage } from './todayRemoval';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  import { areaIconKey } from '$services/areaIcons';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { journeyQuery, type JourneySnapshot } from '$services/journeyQuery';
  import { dateKey } from '$services/rewardService';
  import { ensureOccurrence } from '$services/occurrenceService';
  import { fraction } from '$services/productivityRules';
  import type { Occurrence } from '$services/productivityTypes';
  import { paintings } from '$lib/content/visualAssets';
  import Button from '$lib/ui/Button.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import QuickCreate from './QuickCreate.svelte';
  import DayCapacity from './DayCapacity.svelte';
  import DayOptions from './DayOptions.svelte';
  import ProjectAttention from './ProjectAttention.svelte';
  import TaskRemovalDialog from './TaskRemovalDialog.svelte';
  import TodayWeek from './TodayWeek.svelte';
  import DayTimeDialog from './DayTimeDialog.svelte';
  import ReplanDialog from './ReplanDialog.svelte';
  import DismissDialog from './DismissDialog.svelte';
  import ComebackPanel from './ComebackPanel.svelte';
  import CatchUpDialog from './CatchUpDialog.svelte';
  import StepsDialog from './StepsDialog.svelte';
  import { awayFrom, leftovers } from '$services/comeback';
  import { nextStep } from '$services/taskSteps';
  import UndoNotice from './UndoNotice.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import InsertBlock from './InsertBlock.svelte';
  import SundayReviewLine from './SundayReviewLine.svelte';
  import FirstUsePanel from './FirstUsePanel.svelte';
  import { dayHoursOf, firstUsePending } from '$services/firstUse';
  import { gameLayer } from '$services/gameLayer';
  import type { Task } from '$services/db';
  import { getLevelStateFromTotalXp } from '$services/progression';
  import { guardUpdates } from './guardUpdates';
  import DayRow from '$lib/ui/DayRow.svelte';
  import InvalidTasksNotice from './InvalidTasksNotice.svelte';
  import { dayLabel, minutesLabel } from '$services/capture';
  import { goalCount, recentTally, weekGoal } from '$services/frequency';
  import { isFrequencyGoal } from '$services/recurrence';
  import { missedPolicyAt } from '$services/operationalPlanning';
  import { canCompleteInline, inFocus, staleDays } from '$services/dayRow';
  import { completeTask, undoTask } from '$services/taskService';
  import { pendingMeasurement, readTimer, saveTimer } from './executionTimer';
  import {
    clock,
    dayTimeline,
    DEFAULT_MINUTES,
    moveId,
    orderDay,
    saveDayOrder,
    setRowTime,
    toMinutes,
    type TimeScope,
  } from '$services/dayOrder';
  import { tick } from 'svelte';
  import {
    readPriority,
    savePriority,
    PRIORITY_KEY,
    selectNextOccurrence,
  } from './homePriority';
  import {
    dayBlocks,
    dayStartLabel,
    executionHref,
    isPending,
    type QueueKind,
  } from './dayQueue';
  let data = $state.raw<JourneySnapshot>();
  let error = $state(''),
    busy = $state(false),
    open = $state(false);
  // "Inserir bloco" (lote 5c): from the plan footer or a row's ⋯.
  let blockOpen = $state(false),
    blockAfter = $state<string | null>(null);
  function openBlock(afterId: string | null = null) {
    blockAfter = afterId;
    blockOpen = true;
  }
  let now = $state(new Date()),
    pinned = $state<number | null>(null);
  const today = $derived(dateKey(now));
  const night = $derived(now.getHours() >= 18 || now.getHours() < 6);
  guardUpdates(() => !data || busy || actionOpen);
  // Primeiro uso: no mobile o painel fica logo abaixo da próxima missão; no
  // desktop, no topo da coluna lateral. Renderizado em um lugar só, para a
  // ordem do documento seguir a ordem visual.
  let narrow = $state(false);
  onMount(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const sync = () => (narrow = media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  });
  onMount(() => {
    pinned = readPriority();
    const sub = journeyQuery().subscribe({
      next: (value) => {
        now = new Date();
        data = value;
        error = '';
      },
      error: () =>
        (error =
          'Não foi possível carregar o seu dia. Seus dados foram preservados.'),
    });
    const update = () => (now = new Date());
    const sync = (event: StorageEvent) => {
      if (event.key === PRIORITY_KEY || event.key === null)
        pinned = readPriority();
    };
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update);
    window.addEventListener('storage', sync);
    return () => {
      sub.unsubscribe();
      clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('storage', sync);
    };
  });
  const greeting = $derived(
    now.getHours() < 12
      ? 'Bom dia'
      : now.getHours() < 18
        ? 'Boa tarde'
        : 'Boa noite',
  );
  const profileName = $derived(data?.profile?.name?.trim() ?? '');
  const name = $derived(
    profileName.toLocaleLowerCase('pt-BR') === 'herói sem nome'
      ? ''
      : profileName,
  );
  const view = $derived(data ? todayView(data, today, now) : undefined);
  // Sem dia não entra no Hoje (lote 5a): fica na caixa de entrada.
  const todayRows = $derived(view?.planned ?? []);
  let actionOpen = $state(false);
  let dayAction = $state<{
    row: Occurrence;
    action: 'remove' | 'reschedule';
    requiresConfirmation: boolean;
  }>();
  let actionError = $state(''),
    notice = $state('');
  async function chooseAction(
    row: Occurrence,
    action: 'remove' | 'reschedule',
  ) {
    actionError = '';
    const confirm = await dayChangeNeedsConfirmation(row.id);
    if (action === 'remove' && !confirm) {
      await applyAction(row, action, false);
      return;
    }
    actionOpen = true;
    dayAction = { row, action, requiresConfirmation: confirm };
  }
  // Tirar de hoje depende do contexto (PRD-014): repetição pula só hoje,
  // avulsa sem progresso vai para Sem dia, avulsa com progresso sai só hoje.
  const removalOf = (row: Occurrence) =>
    todayRemovalKind(
      row,
      data?.tasks.find((item) => item.id === row.taskId),
    );
  let planUndo = $state<PlanUndo | null>(null);
  // Remarcar usa o mesmo caminho da Semana, dos projetos e dos objetivos.
  async function rescheduleTo(row: Occurrence, day: string) {
    if (busy) return;
    busy = true;
    actionError = '';
    const id = newPlanId();
    try {
      const changed = await moveToDay(row, day, id);
      actionOpen = false;
      dayAction = undefined;
      notice = changed
        ? `“${row.title}” foi para ${dayLabel(day, today)}${rowInfos.get(row.id)?.recurring ? '. As outras repetições não mudam.' : '.'}`
        : `“${row.title}” já está neste dia.`;
      planUndo = changed ? { id, text: notice } : null;
    } catch (cause) {
      actionError =
        cause instanceof Error ? cause.message : 'Não foi possível remarcar.';
    } finally {
      busy = false;
    }
  }
  async function applyAction(
    row: Occurrence,
    action: 'remove' | 'restore',
    acknowledged: boolean,
  ) {
    if (busy) return;
    busy = true;
    actionError = '';
    const id = newPlanId();
    try {
      const kind = await changeToday({
        row,
        action,
        day: today,
        acknowledged,
        requestId: id,
      });
      actionOpen = false;
      dayAction = undefined;
      notice =
        action === 'remove'
          ? removalMessage(kind, true)
          : 'Ocorrência devolvida ao planejamento.';
      planUndo = action === 'remove' ? { id, text: notice } : null;
    } catch (cause) {
      actionError =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível alterar o planejamento.';
    } finally {
      busy = false;
    }
  }
  $effect(() => {
    if (
      data &&
      pinned !== null &&
      selectNextOccurrence(todayRows, pinned)?.taskId !== pinned
    ) {
      pinned = null;
      savePriority(null);
    }
  });
  const planned = $derived(view?.planned ?? []);
  const next = $derived.by(() => {
    const chosen =
      pinned ?? data?.tasks.find((task) => task.pinned)?.id ?? null;
    return chosen !== null &&
      todayRows.some(
        (row) => row.taskId === chosen && row.status !== 'completed',
      )
      ? selectNextOccurrence(todayRows, chosen)
      : (selectNextOccurrence(
          dayList.filter((row) => slots.get(row.id)?.kind !== 'missed'),
          null,
          true,
        ) ?? selectNextOccurrence(view?.planned ?? [], null, true));
  });
  // Por que esta (D-04): explica a escolha que a ordem do dia já fez.
  const why = $derived.by(() => {
    if (!next || !data) return '';
    const task = data.tasks.find((item) => item.id === next.taskId);
    return nextReasonText(
      nextReason({
        row: next,
        chosen: next.taskId === pinned || !!task?.pinned,
        important: (next.importance ?? task?.importance) === 'high',
        projectId: task?.projectId,
        projects: data.projects,
        ordered: dayList.some((row) => row.id === next.id),
        today,
      }),
      today,
    );
  });
  const nearer = $derived(next ? nearerDeadline(next, planned, today) : null);
  const completed = $derived(
    planned.filter((row) => row.status === 'completed').length,
  );
  // Describes the day; never pushes (design: "o app descreve, não cobra").
  // As paradas têm o próprio grupo: não contam como o que falta hoje.
  const heroLine = $derived(
    planned.length
      ? 'Plano de hoje cumprido. Seu progresso está registrado.'
      : 'Seu dia está livre. Um passo pequeno já conta como começo.',
  );
  const doneLine = $derived.by(
    () =>
      `${completed} de ${countLabel(dayList.length, 'missão feita', 'missões feitas')}`,
  );
  const helloLine = $derived(`${greeting}${name ? `, ${name}` : ''} · `);
  const dayLine = $derived.by(
    () =>
      now.toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }) + (dayList.length ? ' · ' : ''),
  );
  const remaining = $derived(
    planned.filter((row) => row.status !== 'completed'),
  );
  type RowInfo = {
    area: string;
    duration: string;
    project: string;
    stale: number | null;
    focus: boolean;
    important: boolean;
    recurring: boolean;
    canComplete: boolean;
    origin: string;
    support: string;
  };
  // Meta: dias feitos nesta semana. Hábito: as últimas datas, sem sequência.
  function repeatNote(task: JourneySnapshot['tasks'][number]) {
    if (!data || !task.recurrence) return '';
    if (isFrequencyGoal(task)) {
      const goal = weekGoal(
        task,
        today,
        data.occurrences,
        data.versions,
        today,
      );
      return goal ? `${goalCount(goal)} na semana` : '';
    }
    if (task.missedPolicy !== 'expire') return '';
    const { done, total } = recentTally(
      task,
      data.occurrences,
      data.versions,
      today,
    );
    return total > 1 ? `${done} das últimas ${total}` : '';
  }
  // Pendente até resolver, sem progresso: pode ser dispensada.
  let dismissing = $state<Occurrence>();
  const canDismiss = (row: Occurrence) => {
    const task = data?.tasks.find((item) => item.id === row.taskId);
    return (
      !!task?.recurrence &&
      !task.routineId &&
      row.value === 0 &&
      missedPolicyAt(task, row.originDate, data?.versions) === 'keep'
    );
  };
  // Destravar (lote 5A): dividir sem sair do Hoje.
  let splitting = $state<Task>(),
    splitRow: Occurrence | undefined;
  const canSplit = (row: Occurrence) => {
    const task = data?.tasks.find((item) => item.id === row.taskId);
    return (
      !!task &&
      !task.reviewEnabled &&
      (!task.recurrence || row.originDate === today) &&
      !(task.tracking?.method === 'steps' && row.value > 0)
    );
  };
  const stepNote = (row: Occurrence, task?: Task) => {
    const step =
      task && row.status !== 'completed' && nextStep(task, row, today);
    return step ? `passo ${step.done + 1} de ${step.total}: ${step.label}` : '';
  };
  function rowInfo(row: Occurrence): RowInfo {
    const task = data?.tasks.find((item) => item.id === row.taskId);
    const area =
      data?.areas.find((item) => item.id === row.areaId)?.nome ?? 'Geral';
    const origin =
      task?.recurrence && (row.originDate < today || row.status === 'completed')
        ? dayLabel(row.originDate, today).toLocaleLowerCase('pt-BR')
        : '';
    return {
      stale: task
        ? staleDays(
            task,
            today,
            data?.occurrences ?? [],
            data?.executionRecords ?? [],
          )
        : null,
      focus: inFocus(row.areaId, data?.areas ?? [], data?.profile),
      important: (row.importance ?? task?.importance) === 'high',
      recurring: !!task?.recurrence,
      canComplete: canCompleteInline(task, row, today),
      area,
      duration: row.estimatedMinutes ? minutesLabel(row.estimatedMinutes) : '',
      project:
        data?.projects.find((item) => item.id === task?.projectId)?.name ?? '',
      origin,
      support: [
        origin ? `de ${origin}` : '',
        task ? repeatNote(task) : '',
        stepNote(row, task),
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }
  const rowInfos = $derived(
    new Map(planned.map((row) => [row.id, rowInfo(row)])),
  );
  // Long-stalled missions are grouped at the end of the plan, oldest first.
  const stalled = $derived(
    remaining
      .filter((row) => rowInfos.get(row.id)?.stale)
      .sort(
        (a, b) =>
          (rowInfos.get(b.id)?.stale ?? 0) - (rowInfos.get(a.id)?.stale ?? 0),
      ),
  );
  // Single order of the day (lote 2): everything planned except the stalled
  // group, concluded rows kept in place. A move shows at once (localOrder)
  // and is replaced by the stored order on the next snapshot.
  let localOrder = $state<string[] | null>(null);
  $effect(() => {
    if (!localOrder) return;
    const stored = orderDay(
      planned.filter((row) => !rowInfos.get(row.id)?.stale),
      today,
    ).map((row) => row.id);
    const wanted = localOrder.filter((id) => stored.includes(id));
    if (
      wanted.length === stored.length &&
      wanted.every((id, i) => id === stored[i])
    )
      localOrder = null;
  });
  const dayList = $derived.by(() => {
    const rows = planned.filter((row) => !rowInfos.get(row.id)?.stale);
    if (!localOrder) return rows;
    const at = new Map(localOrder.map((id, index) => [id, index]));
    return orderDay(
      rows.map((row) =>
        at.has(row.id)
          ? { ...row, dayOrder: { day: today, rank: at.get(row.id)! + 1 } }
          : row,
      ),
      today,
    );
  });
  let hideDone = $state(false),
    reorder = $state(false),
    dragId = $state<string | null>(null),
    moved = $state('');
  const doneCount = $derived(
    dayList.filter((row) => row.status === 'completed').length,
  );
  // Repetições iguais em aberto ficam juntas na mais antiga ("3 vezes: …").
  // É só a exibição: cada data continua sendo concluída por si.
  const PENDING_SHOWN = 1;
  let openPending = $state<number[]>([]);
  const extraPending = $derived(
    new Map(
      [
        ...new Set(
          dayList
            .filter((row) => rowInfos.get(row.id)?.recurring)
            .map((row) => row.taskId),
        ),
      ]
        .map(
          (taskId) =>
            [
              taskId,
              dayList.filter(
                (row) => row.taskId === taskId && row.status !== 'completed',
              ),
            ] as const,
        )
        .filter(([, rows]) => rows.length > PENDING_SHOWN),
    ),
  );
  const hiddenPending = $derived(
    new Set(
      [...extraPending]
        .filter(([taskId]) => !openPending.includes(taskId))
        .flatMap(([, rows]) => rows.slice(PENDING_SHOWN).map((row) => row.id)),
    ),
  );
  const shortDay = (date: string) =>
    date === today
      ? 'hoje'
      : new Date(`${date}T12:00:00Z`)
          .toLocaleDateString('pt-BR', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          })
          .replace(' de ', ' ');
  /** Na linha mais antiga: quantas são e de quais dias. */
  const pendingMore = $derived(
    new Map(
      [...extraPending].map(([taskId, rows]) => [
        rows[0].id,
        {
          taskId,
          count: rows.length,
          days: rows
            .slice(0, 3)
            .map((row) => shortDay(row.originDate))
            .concat(rows.length > 3 ? [`mais ${rows.length - 3}`] : [])
            .join(', '),
        },
      ]),
    ),
  );
  const visibleDay = $derived(
    dayList.filter(
      (row) =>
        !(hideDone && row.status === 'completed') && !hiddenPending.has(row.id),
    ),
  );
  const dayHours = $derived(dayHoursOf(data?.profile));
  const timeline = $derived(dayTimeline(dayList, now, dayHours));
  // Primeiro uso (lote 7): só perfis novos; "Agora não" recolhe até a
  // pessoa continuar em Configurações.
  const showFirstUse = $derived(
    firstUsePending(data?.profile) && !data?.profile?.firstUse?.postponed,
  );
  const slots = $derived(
    new Map(timeline.slots.map((slot) => [slot.id, slot])),
  );
  // Blocks (lote 3): 2+ consecutive rows of a routine in the Dia get a
  // header with "Iniciar bloco"; a concluded block folds until opened.
  let openBlocks = $state<string[]>([]);
  const blocks = $derived(
    dayBlocks(dayList).map((block) => {
      const rows = dayList.filter((row) => block.ids.includes(row.id));
      const done = rows.filter((row) => row.status === 'completed').length;
      const first = slots.get(rows[0].id);
      const last = rows.at(-1)!;
      const lastSlot = slots.get(last.id);
      const end = lastSlot?.time
        ? clock(
            Number(lastSlot.time.slice(0, 2)) * 60 +
              Number(lastSlot.time.slice(3, 5)) +
              (last.estimatedMinutes || DEFAULT_MINUTES),
          )
        : '';
      return {
        ...block,
        key: block.ids[0],
        name:
          data?.routines.find((routine) => routine.id === block.routineId)
            ?.name ?? 'Rotina',
        done,
        complete: done === rows.length,
        // A hora marcada de tudo o que falta já passou: fica recolhido.
        past:
          done < rows.length &&
          rows
            .filter(isPending)
            .every((row) => slots.get(row.id)?.kind === 'missed'),
        first: rows.find(isPending),
        range:
          first?.time && end
            ? `${first.kind === 'anchor' ? '◆ ' : '≈ '}${first.time}–${end}`
            : '',
      };
    }),
  );
  const blockStarts = $derived.by(() => {
    const visible = new Set(visibleDay.map((row) => row.id));
    return new Map(
      blocks.flatMap((block) => {
        const head = block.ids.find((id) => visible.has(id));
        return head ? [[head, block] as const] : [];
      }),
    );
  });
  const foldedRows = $derived(
    new Set(
      blocks
        .filter(
          (block) =>
            (block.complete || block.past) && !openBlocks.includes(block.key),
        )
        .flatMap((block) => block.ids),
    ),
  );
  // Onde começa o que ainda vem, quando algo acima já passou da hora.
  const forwardId = $derived.by(() => {
    const behind = (row: Occurrence) =>
      foldedRows.has(row.id) || slots.get(row.id)?.kind === 'missed';
    const index = visibleDay.findIndex(
      (row) => row.status !== 'completed' && !behind(row),
    );
    return index > 0 && visibleDay.slice(0, index).some(behind)
      ? visibleDay[index].id
      : '';
  });
  const conflictBefore = $derived(
    new Map(timeline.conflicts.map((item) => [item.anchorId, item])),
  );
  // A carga do dia: a mesma conta da Semana e dos seletores de dia.
  const load = $derived(
    dayLoad(planned, {
      tasks: data?.tasks ?? [],
      date: today,
      stalled: new Set(stalled.map((row) => row.id)),
      records: data?.executionRecords,
    }),
  );
  const fit = $derived(fitDay(load.total, availableOn(data?.profile, today)));
  let replanOpen = $state(false),
    timeOpen = $state(false);
  // Fim do dia: hora marcada é compromisso; o resto pode mudar de dia.
  const overrunNote = $derived.by(() => {
    const over = timeline.overrun;
    if (!over) return '';
    const when = over.passed
      ? `Seu fim do dia (${over.dayEnd}) já passou. Pela estimativa, o que falta vai até ${over.end}.`
      : `Pela estimativa, o plano vai até ${over.end}, ${over.minutes} min depois do fim do dia (${over.dayEnd}).`;
    return `${when} ${
      fixedLate.length
        ? `Com hora marcada depois disso: ${fixedLate.join('; ')}. O resto segue a ordem do dia e pode mudar.`
        : 'Nada disso tem hora marcada: pode mudar de ordem ou de dia.'
    }`;
  });
  const fixedLate = $derived.by(() => {
    if (!timeline.overrun) return [];
    const limit = toMinutes(timeline.overrun.dayEnd);
    return dayList
      .filter(
        (row) =>
          row.status !== 'completed' &&
          !!row.plannedTime &&
          toMinutes(row.plannedTime) +
            (row.estimatedMinutes || DEFAULT_MINUTES) >
            limit,
      )
      .map((row) => `“${row.title}”, às ${row.plannedTime}`);
  });
  const hasRoutines = $derived(
    !!data?.routines.some(
      (routine) => routine.status === 'active' && routine.entries.length,
    ),
  );
  const titleOf = (id: string) =>
    dayList.find((row) => row.id === id)?.title ?? '';
  async function reorderTo(ids: string[], focusId: string, label: string) {
    if (busy) return;
    const byId = new Map(dayList.map((row) => [row.id, row]));
    localOrder = ids;
    busy = true;
    try {
      await saveDayOrder(today, ids.map((id) => byId.get(id)!).filter(Boolean));
      moved = label;
    } catch (cause) {
      localOrder = null;
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível guardar a nova ordem.';
    } finally {
      busy = false;
    }
    await tick();
    const row = document.querySelector<HTMLElement>(
      `[data-day-row="${CSS.escape(focusId)}"]`,
    );
    (
      row?.querySelector<HTMLElement>('.move button:not(:disabled)') ??
      row?.querySelector<HTMLElement>('.title')
    )?.focus();
  }
  // Moves among the visible rows; hidden concluded rows keep their place.
  function move(id: string, delta: number) {
    const visible = visibleDay.map((row) => row.id);
    const neighbour = visible[visible.indexOf(id) + delta];
    if (!neighbour) return;
    const all = dayList.map((row) => row.id);
    const ids = moveId(all, id, all.indexOf(neighbour) - all.indexOf(id));
    const position = ids.filter((item) => visible.includes(item)).indexOf(id);
    void reorderTo(
      ids,
      id,
      `${titleOf(id)}: posição ${position + 1} de ${visible.length}.`,
    );
  }
  function dropOn(targetId: string) {
    const id = dragId;
    dragId = null;
    if (!id || id === targetId) return;
    const all = dayList.map((row) => row.id);
    const ids = moveId(all, id, all.indexOf(targetId) - all.indexOf(id));
    void reorderTo(ids, id, `${titleOf(id)} mudou de posição.`);
  }
  async function changeTime(
    row: Occurrence,
    time: string | null,
    scope: TimeScope,
  ) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await setRowTime(row, time, scope);
      // A fixed time takes the row to where that time falls in the day.
      if (time && dayList.some((item) => item.id === row.id)) {
        const others = dayList.filter((item) => item.id !== row.id);
        const at = others.findIndex((item) => {
          const slot = slots.get(item.id);
          return (
            !!slot?.time &&
            (slot.kind === 'anchor' || slot.kind === 'computed') &&
            slot.time > time
          );
        });
        const ordered = [...others];
        ordered.splice(at < 0 ? ordered.length : at, 0, row);
        localOrder = ordered.map((item) => item.id);
        await saveDayOrder(today, ordered);
      }
      notice = time
        ? `Hora de “${row.title}” fixada em ${time}${
            rowInfos.get(row.id)?.recurring
              ? scope === 'today'
                ? ', só hoje'
                : ', daqui para frente'
              : ''
          }.`
        : `“${row.title}” sem hora fixa; a hora segue a ordem do dia.`;
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível mudar a hora.';
    } finally {
      busy = false;
    }
    await tick();
    document
      .querySelector<HTMLElement>(
        `[data-day-row="${CSS.escape(row.id)}"] .time-button`,
      )
      ?.focus();
  }
  function undoMessage(title: string, origin?: string) {
    const message = `Conclusão de “${title}”${origin ? ` de ${origin}` : ''} desfeita.`;
    if ($gameLayer === 'desligada') return message;
    return (
      message +
      ($gameLayer === 'discreta'
        ? ' Os próximos ganhos compensam o estorno.'
        : ' A recompensa vira um débito que será compensado pelos próximos ganhos.')
    );
  }
  async function undoRow(row: Occurrence) {
    const event = view?.completionOf(row);
    if (busy || !event) return;
    const origin = rowInfos.get(row.id)?.origin;
    busy = true;
    try {
      await undoTask(row.taskId, event.id);
      notice = undoMessage(row.title, origin);
      if (lastDone?.eventId === event.id) lastDone = undefined;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.';
    } finally {
      busy = false;
    }
  }
  let showAllStalled = $state(false);
  // Voltar depois de uma ausência (lote 5A).
  const AWAY_KEY = 'lmup.hoje.retorno.v1';
  let awayHidden = $state(''),
    tidyOpen = $state(false);
  onMount(() => {
    try {
      awayHidden = localStorage.getItem(AWAY_KEY) ?? '';
    } catch {
      /* Sem armazenamento, o ponto de partida apenas volta a aparecer. */
    }
  });
  const left = $derived(
    data ? leftovers(planned, data, today) : { tasks: [], dates: [] },
  );
  const leftCount = $derived(left.tasks.length + left.dates.length);
  const away = $derived(data ? awayFrom(data, today) : null);
  const showAway = $derived(
    !!away && away.since !== awayHidden && (leftCount > 0 || !!next),
  );
  function hideAway() {
    if (!away) return;
    awayHidden = away.since;
    try {
      localStorage.setItem(AWAY_KEY, away.since);
    } catch {
      /* Vale só nesta visita. */
    }
  }
  const visibleStalled = $derived(
    showAllStalled ? stalled : stalled.slice(0, 3),
  );
  let lastDone = $state<{ title: string; taskId: number; eventId: string }>();
  // O cronômetro vive no navegador; `at` faz a linha reler se ele mudou.
  function timerOf(id: string, at: Date) {
    void at;
    return typeof window === 'undefined' ? null : readTimer(id);
  }
  async function quickComplete(row: Occurrence) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const task = data?.tasks.find((item) => item.id === row.taskId);
      // O cronômetro ligado na execução vai junto (PRD-091).
      const measured = pendingMeasurement(row.id, new Date());
      const event = await completeTask(row.taskId, {
        occurrenceDate: task?.recurrence ? today : undefined,
        ...measured,
      });
      if (event) saveTimer(row.id, null);
      lastDone = event
        ? { title: row.title, taskId: row.taskId, eventId: event.id }
        : undefined;
      notice = event
        ? measured.minutes
          ? `Tempo do cronômetro registrado: ${String(measured.minutes).replace('.', ',')} min.`
          : ''
        : $gameLayer === 'desligada'
          ? 'Esta missão já estava concluída.'
          : 'Esta missão já estava concluída. Sua recompensa foi preservada.';
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível concluir.';
    } finally {
      busy = false;
    }
  }
  async function undoLast() {
    if (busy || !lastDone) return;
    busy = true;
    try {
      await undoTask(lastDone.taskId, lastDone.eventId);
      notice = undoMessage(lastDone.title);
      lastDone = undefined;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível desfazer.';
    } finally {
      busy = false;
    }
  }
  // Camada de jogo (lote 4b): o que o aviso e o lado direito mostram.
  const lastEvent = $derived(
    lastDone
      ? data?.events.find((event) => event.id === lastDone!.eventId)
      : undefined,
  );
  const lastReward = $derived(lastEvent?.reward);
  const compensated = $derived(
    lastEvent?.compensation &&
      Object.values(lastEvent.compensation).some((value) => value > 0),
  );
  const startLabel = $derived(dayStartLabel(dayList));
  const levelState = $derived(
    getLevelStateFromTotalXp(data?.profile?.totalXpEarned ?? 0),
  );
  const received = $derived(
    (data?.events ?? [])
      .filter(
        (event) =>
          event.date === today &&
          (['task', 'review', 'project'].includes(event.kind) ||
            (event.kind === 'adjustment' && !!event.sourceEventId)),
      )
      .reduce(
        (sum, event) => ({
          xp: sum.xp + event.reward.xp,
          gold: sum.gold + event.reward.gold,
          food: sum.food + event.reward.food,
        }),
        { xp: 0, gold: 0, food: 0 },
      ),
  );
  // Editar, arquivar e mudar a hora sem sair do Hoje (lote 6D-2).
  let editTask = $state<Task>(),
    removalTask = $state<Task>(),
    removalOpen = $state(false);
  const rowRefs: Record<string, DayRow | undefined> = $state({});
  const taskOf = (row: Occurrence) =>
    data?.tasks.find((item) => item.id === row.taskId);
  let starter = $state<MissionStarter>();
  function create() {
    starter = undefined;
    editTask = undefined;
    open = true;
  }
  function startFromExample(example: MissionStarter) {
    create();
    starter = example;
  }
  // O painel que lê várias semanas espera o plano aparecer.
  let settled = $state(false);
  onMount(() => {
    const timer = setTimeout(() => (settled = true), 400);
    return () => clearTimeout(timer);
  });
  const taskIcon = (row: Occurrence) =>
    areaIconKey(
      data?.tasks.find((task) => task.id === row.taskId),
      data?.areas ?? [],
      data?.profile?.generalAreaIconKey,
    );
  // Every start goes to the single execution screen (lote 3). A row that
  // only exists as a projection is stored first, as before.
  async function execute(row: Occurrence, kind?: QueueKind) {
    if (busy) return;
    busy = true;
    try {
      // Legacy missions run on the projection, as before: opening them
      // never creates an occurrence.
      const task = data?.tasks.find((item) => item.id === row.taskId);
      if (task?.productivityVersion)
        await ensureOccurrence(row.taskId, row.originDate, row.reconstructed);
      busy = false;
      await goto(executionHref(row.id, kind));
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível abrir a missão.';
    } finally {
      busy = false;
    }
  }
  function setPriority(value: string) {
    pinned = value ? Number(value) : null;
    if (!savePriority(pinned))
      error =
        'Sua escolha vale nesta visita, mas não pôde ser salva neste navegador.';
  }
</script>

<svelte:head><title>Hoje · Level Me Up</title></svelte:head>
<div class="today-view">
  {#if error}<p class="journey-error" role="alert">
      {error} <a href="/" data-sveltekit-reload>Tentar novamente</a>
    </p>{/if}
  <UndoNotice
    class="journey-banner"
    bind:notice
    bind:undo={planUndo}
    onerror={(text) => (actionError = text)}
    onundone={() => (actionError = '')}
  />
  <InvalidTasksNotice tasks={data?.invalidTasks ?? []} />
  {#if lastDone}<div class="undo-toast" role="status">
      <span aria-hidden="true">✓</span>
      <span class="undo-text"
        >“{lastDone.title}” concluída.{#if lastReward && $gameLayer !== 'desligada'}{` +${lastReward.xp} XP${$gameLayer === 'completa' ? ` · +${lastReward.gold} Ouro` : ''}`}{#if compensated}
            após compensar um débito.{/if}{/if}</span
      >
      {#if $gameLayer !== 'desligada'}<a href="/progresso"
          >{$gameLayer === 'completa' ? 'Por que ganhei isso?' : 'Por quê?'}</a
        >{/if}
      <button type="button" disabled={busy} onclick={undoLast}>Desfazer</button>
      <button
        type="button"
        class="undo-close"
        aria-label="Fechar aviso"
        onclick={() => (lastDone = undefined)}>✕</button
      >
    </div>{/if}
  {#if actionError}<p class="journey-error" role="alert">{actionError}</p>{/if}
  {#if !data}<p role="status">Abrindo o seu dia…</p>{:else}
    <section class="today-body" aria-label="Hoje">
      <header
        class="journey-heading today-hero next-mission"
        class:next-empty={!next}
      >
        <img
          src={paintings.vedria}
          srcset={night ? '/art/ui/vedria-luar.webp' : undefined}
          class:moonlight={night}
          alt=""
          fetchpriority="high"
        />
        {#if next}<ApprovedIcon name={taskIcon(next)} size={22} />{/if}
        <div class="hero-copy">
          <p class="hero-day">
            <span class="hello">{helloLine}</span
            >{dayLine}{#if dayList.length}<span class="daily-summary"
                >{doneLine}</span
              >{/if}
          </p>
          <h1 id="next-title">
            {next?.title ??
              (planned.length
                ? 'Seu plano está em dia'
                : 'Qual será seu primeiro passo?')}
          </h1>
          <p class="next-why">
            {#if next}{next.estimatedMinutes
                ? `${minutesLabel(next.estimatedMinutes)} · `
                : ''}{next.plannedTime
                ? `às ${next.plannedTime} · `
                : ''}{why}{#if nearer}<span class="next-nearer"
                  >{nearerText(nearer, today)}</span
                >{/if}{:else}{heroLine}{/if}
          </p>
        </div>
        <div class="next-start">
          {#if next}<Button
              size="m"
              variant={showAway ? 'secondary' : 'primary'}
              disabled={busy}
              title={startLabel === 'Iniciar dia'
                ? 'Abre a primeira do plano e segue para a próxima quando você concluir.'
                : undefined}
              onclick={() =>
                execute(
                  next!,
                  dayList.some((row) => row.id === next!.id)
                    ? 'dia'
                    : undefined,
                )}>{startLabel}</Button
            >{:else}<Button size="m" onclick={create}>Nova missão</Button>{/if}
          <ContextMenu
            label={next
              ? `Ações de hoje para ${next.title}`
              : 'Escolher próxima missão'}
            >{#if next}<Button
                variant="quiet"
                disabled={busy}
                onclick={() => chooseAction(next!, 'remove')}
                >{removalLabel(removalOf(next))}</Button
              ><Button
                variant="quiet"
                disabled={busy}
                onclick={() => chooseAction(next!, 'reschedule')}
                >Remarcar</Button
              >{/if}<label class="priority-option"
              >Manter em destaque<select
                value={pinned ?? ''}
                onchange={(event) => setPriority(event.currentTarget.value)}
                ><option value="">Seleção automática</option
                >{#each todayRows.filter((row) => row.status !== 'completed') as row (row.id)}<option
                    value={row.taskId}
                    >{row.title} · {row.plannedTime ?? 'Flexível'}</option
                  >{/each}</select
              ></label
            >
          </ContextMenu>
        </div>
      </header>
      <BackupReminder
        hasContent={hasBackupContent({
          tasks: data.tasks.length,
          projects: data.projects.length,
          objectives: data.objectiveCount,
          events: data.events.length,
          profile: data.profile,
        })}
      />
      {#if showAway && away}<ComebackPanel
          {away}
          left={leftCount}
          next={next?.title}
          {busy}
          onstart={() => next && execute(next)}
          ontidy={() => (tidyOpen = true)}
          onlater={hideAway}
        />{/if}
      {#snippet firstUse()}{#if showFirstUse && data?.profile}<FirstUsePanel
            profile={data.profile}
            areas={data.areas}
            onnotice={(message) => (notice = message)}
          />{/if}{/snippet}
      {#snippet planRow(row: Occurrence, ordered = false)}
        {@const info = rowInfos.get(row.id)}
        {@const slot = ordered ? slots.get(row.id) : undefined}
        {@const index = ordered ? visibleDay.indexOf(row) : -1}
        {@const isDone = row.status === 'completed'}
        {@const conflict = ordered ? conflictBefore.get(row.id) : undefined}
        {@const more = ordered ? pendingMore.get(row.id) : undefined}
        {@const up = ordered && index > 0}
        {@const down = ordered && index >= 0 && index < visibleDay.length - 1}
        {#if conflict}<li class="day-conflict" role="note">
            {`${titleOf(conflict.id)} termina às ${conflict.end} e invade ${row.title} (${row.plannedTime}) em ${conflict.minutes} min.`}
          </li>{/if}
        <li
          data-day-row={row.id}
          ondragover={(event) => {
            if (dragId && ordered) event.preventDefault();
          }}
          ondrop={(event) => {
            event.preventDefault();
            dropOn(row.id);
          }}
        >
          <DayRow
            bind:this={rowRefs[row.id]}
            title={row.title}
            time={slot ? slot.time : row.plannedTime}
            timeKind={slot?.kind}
            defaultDuration={slot?.defaultDuration}
            support={info?.support}
            area={info?.area}
            duration={info?.duration}
            project={info?.project}
            icon={taskIcon(row)}
            progress={row.value > 0 ? fraction(row) : 0}
            progressLabel={row.value > 0
              ? `${Math.round(fraction(row) * 100)}% feito`
              : ''}
            important={info?.important}
            staleDays={info?.stale}
            focus={info?.focus}
            timer={timerOf(row.id, now)}
            recurring={info?.recurring}
            state={isDone ? 'done' : row.id === next?.id ? 'next' : 'normal'}
            canComplete={info?.canComplete}
            canUndo={isDone && !!view?.completionOf(row)}
            undoOrigin={info?.origin}
            {busy}
            reorder={ordered && reorder}
            canMoveUp={up}
            canMoveDown={down}
            dragging={dragId === row.id}
            oncomplete={() => quickComplete(row)}
            onundo={() => undoRow(row)}
            onopen={() => execute(row)}
            onmove={ordered ? (delta) => move(row.id, delta) : undefined}
            ontime={isDone
              ? undefined
              : (time, scope) => changeTime(row, time, scope)}
            onreschedule={() => chooseAction(row, 'reschedule')}
            ondragstart={ordered && !isDone
              ? (event) => {
                  dragId = row.id;
                  event.dataTransfer?.setData('text/plain', row.title);
                  if (event.dataTransfer)
                    event.dataTransfer.effectAllowed = 'move';
                }
              : undefined}
            ondragend={() => (dragId = null)}
          >
            {#snippet extra()}{#if more}<button
                  type="button"
                  class="times"
                  aria-expanded={openPending.includes(more.taskId)}
                  onclick={() =>
                    (openPending = openPending.includes(more.taskId)
                      ? openPending.filter((id) => id !== more.taskId)
                      : [...openPending, more.taskId])}
                  >{openPending.includes(more.taskId)
                    ? `Juntar as ${more.count} vezes`
                    : `${more.count} vezes: ${more.days}`}</button
                >{/if}{/snippet}
            {#snippet menu()}{#if !isDone}<ContextMenu
                  label={`Mais ações para ${row.title}`}
                  ><Button
                    variant="quiet"
                    disabled={busy}
                    onclick={() => execute(row)}
                    >{row.value > 0 ? 'Retomar' : 'Iniciar'}</Button
                  ><a href={`/missao/${row.taskId}`}>Abrir a missão</a><Button
                    variant="quiet"
                    onclick={() => {
                      starter = undefined;
                      editTask = taskOf(row);
                      open = true;
                    }}>Editar</Button
                  >{#if up}<Button
                      variant="quiet"
                      disabled={busy}
                      onclick={() => move(row.id, -1)}>Subir no plano</Button
                    >{/if}{#if down}<Button
                      variant="quiet"
                      disabled={busy}
                      onclick={() => move(row.id, 1)}>Descer no plano</Button
                    >{/if}<Button
                    variant="quiet"
                    disabled={busy}
                    onclick={() => rowRefs[row.id]?.editTime()}
                    >{row.plannedTime ? 'Mudar a hora' : 'Fixar hora'}</Button
                  ><Button
                    variant="quiet"
                    disabled={busy}
                    onclick={() => chooseAction(row, 'remove')}
                    >{removalLabel(removalOf(row))}</Button
                  >{#if canDismiss(row)}<Button
                      variant="quiet"
                      disabled={busy}
                      onclick={() => (dismissing = row)}
                      >Dispensar esta data</Button
                    >{/if}<Button
                    variant="quiet"
                    disabled={busy}
                    onclick={() => chooseAction(row, 'reschedule')}
                    >Remarcar</Button
                  >{#if canSplit(row)}<Button
                      variant="quiet"
                      disabled={busy}
                      onclick={() => {
                        splitRow = row;
                        splitting = taskOf(row);
                      }}>Dividir em passo menor</Button
                    >{/if}{#if ordered && hasRoutines}<Button
                      variant="quiet"
                      disabled={busy}
                      onclick={() => openBlock(row.id)}
                      >Inserir bloco depois desta</Button
                    >{/if}<Button
                    variant="quiet"
                    disabled={busy}
                    onclick={() => {
                      removalTask = taskOf(row);
                      removalOpen = true;
                    }}>Arquivar…</Button
                  ></ContextMenu
                >{/if}{/snippet}
          </DayRow>
        </li>
      {/snippet}
      <div class="today-main" class:preparing={showFirstUse && !narrow}>
        <div class="today-plan">
          <section class="day-plan" aria-labelledby="plan-title">
            {#snippet planTitle()}<h2 id="plan-title">
                Plano do dia <small
                  >({countLabel(dayList.length, 'missão', 'missões')})</small
                >
              </h2>{/snippet}
            {#snippet planTools()}{#if load.pending && (fit.over || fit.usedReserve)}<Button
                  size="s"
                  variant="secondary"
                  onclick={() => (replanOpen = true)}
                  >Ver o que pode sair</Button
                >{:else if fit.available === null}<Button
                  size="s"
                  variant="quiet"
                  aria-label="Definir tempo disponível"
                  onclick={() => (timeOpen = true)}
                  >{narrow
                    ? 'Definir tempo'
                    : 'Definir tempo disponível'}</Button
                >{/if}{#if reorder}<Button
                  size="s"
                  variant="secondary"
                  onclick={() => (reorder = false)}>Pronto</Button
                >{/if}<ContextMenu label="Opções do plano"
                >{#if load.pending && !fit.over && !fit.usedReserve}<Button
                    variant="quiet"
                    onclick={() => (replanOpen = true)}>Replanejar o dia</Button
                  >{/if}{#if fit.available !== null}<Button
                    variant="quiet"
                    onclick={() => (timeOpen = true)}
                    >Mudar tempo de hoje</Button
                  >{/if}{#if visibleDay.length > 1}<Button
                    variant="quiet"
                    aria-pressed={reorder}
                    onclick={() => (reorder = !reorder)}
                    >{reorder ? 'Parar de reordenar' : 'Reordenar'}</Button
                  >{/if}{#if doneCount}<Button
                    variant="quiet"
                    aria-pressed={hideDone}
                    onclick={() => (hideDone = !hideDone)}
                    >{hideDone
                      ? `Mostrar concluídas (${doneCount})`
                      : `Ocultar concluídas (${doneCount})`}</Button
                  >{/if}<a href="/missoes?view=agenda&mode=day"
                  >Ver o dia na agenda</a
                ></ContextMenu
              >{/snippet}
            {#if planned.length || fit.available !== null}<DayCapacity
                {load}
                {fit}
                label="Carga de hoje"
                heading={planTitle}
                actions={planTools}
                note={overrunNote}
              />{:else}<header class="plan-bare">
                {@render planTitle()}
              </header>
              {#if overrunNote}<p class="day-overrun" role="note">
                  {overrunNote}
                </p>{/if}{/if}
            <p class="sr-only" role="status" aria-live="polite">{moved}</p>
            <SundayReviewLine state={data?.profile?.weeklyReview} {today} />
            {#if dayList.length}<ul class="day-list">
                {#each visibleDay as row (row.id)}
                  {@const block = blockStarts.get(row.id)}
                  {#if row.id === forwardId}<li class="forward">
                      <h3>Daqui para a frente</h3>
                    </li>{/if}
                  {#if block}<li
                      class="block-head"
                      class:block-done={block.complete}
                    >
                      <span class="block-name"
                        >{#if block.complete || block.past}<button
                            type="button"
                            class="block-fold"
                            aria-expanded={openBlocks.includes(block.key)}
                            onclick={() =>
                              (openBlocks = openBlocks.includes(block.key)
                                ? openBlocks.filter((key) => key !== block.key)
                                : [...openBlocks, block.key])}
                            ><span aria-hidden="true"
                              >{openBlocks.includes(block.key)
                                ? '▾'
                                : '▸'}</span
                            >
                            <strong>{block.name}</strong></button
                          >{:else}<strong>{block.name}</strong>{/if}
                        <small
                          >{block.range ? `${block.range} · ` : ''}{block.done} de
                          {block.ids.length}{block.complete
                            ? ' · bloco concluído'
                            : block.past
                              ? ' · já passou da hora'
                              : ''}</small
                        ></span
                      >
                      {#if !block.complete}<Button
                          variant="secondary"
                          size="s"
                          disabled={busy}
                          onclick={() => execute(block.first!, 'bloco')}
                          >Iniciar bloco</Button
                        >{/if}
                    </li>{/if}
                  {#if !foldedRows.has(row.id)}{@render planRow(row, true)}{/if}
                {/each}
              </ul>
              <p class="day-legend">
                <span class="legend-anchor" aria-hidden="true"></span> hora fixa ·
                ≈ hora calculada pela ordem e pela duração · * sem duração, conta
                15 min
              </p>{:else if stalled.length}<p class="empty-plan">
                Nada marcado para hoje. O que ficou de antes continua guardado.
              </p>{:else if !data.tasks.length && !planned.length}
              <DayStarters onpick={startFromExample} />
            {:else}
              <p class="empty-plan">
                Seu dia ainda está livre. Adicione uma missão para montar seu
                plano.
              </p>
            {/if}
            <div class="day-plan-footer">
              {#if next}<Button variant="quiet" size="s" onclick={create}
                  ><ApprovedIcon name="criar" size={22} />Nova missão</Button
                >{/if}
              {#if hasRoutines}<Button
                  variant="quiet"
                  size="s"
                  onclick={() => openBlock()}
                  ><ApprovedIcon name="rotina" size={22} />Inserir bloco de
                  rotina</Button
                >{/if}
              <a href="/missoes">Ver todas as missões</a>
            </div>
          </section>
          <!-- Celular: adicionar a primeira missão vem antes da preparação opcional. -->
          {#if narrow}{@render firstUse()}{/if}
        </div>
        <aside class="today-aside" aria-label="Semana e projetos">
          {#if !narrow}{@render firstUse()}{/if}
          <TodayWeek {today} />
          {#if settled && data.projects.length}<ProjectAttention
              {data}
              {today}
              compact
            />{/if}
          {#if stalled.length}<section
              class="stalled"
              aria-labelledby="stalled-title"
            >
              <h2 id="stalled-title">
                Paradas há mais tempo <small>({stalled.length})</small>
              </h2>
              <p class="lmu-hint">
                Nada aqui vence. Se uma couber hoje, comece por ela.
              </p>
              <ul>
                {#each visibleStalled as row (row.id)}{@render planRow(
                    row,
                  )}{/each}
              </ul>
              <div class="stalled-actions">
                {#if leftCount > 1}<Button
                    variant="secondary"
                    size="s"
                    onclick={() => (tidyOpen = true)}
                    >Arrumar o que ficou ({leftCount})</Button
                  >{/if}{#if stalled.length > 3}<Button
                    variant="quiet"
                    size="s"
                    onclick={() => (showAllStalled = !showAllStalled)}
                    >{showAllStalled
                      ? 'Mostrar menos'
                      : `Ver as ${stalled.length} paradas`}</Button
                  >{/if}
              </div>
            </section>{/if}
          {#if $gameLayer === 'discreta' && received.xp}<p class="game-line">
              Jogo: {received.xp > 0 ? '+' : ''}{received.xp} XP hoje ·
              <a href="/progresso">Por que ganhei isso?</a>
            </p>{/if}
          {#if $gameLayer === 'completa'}<section
              class="rpg-frame journey-card"
              aria-labelledby="journey-card-title"
            >
              <h2 id="journey-card-title">
                <ApprovedIcon name="mundo" size={32} />Jornada · Nível {levelState.level}
              </h2>
              <p class="journey-card-who">
                {data.profile?.name || 'Seu personagem'}{data.companion
                  ? ` e ${data.companion.name}`
                  : ''}
              </p>
              {#if levelState.xpForNext}<div class="journey-card-level">
                  <progress
                    value={levelState.xpIntoLevel}
                    max={levelState.xpForNext}
                    aria-label="XP até o próximo nível"
                  ></progress>
                  <small
                    >{levelState.xpIntoLevel} / {levelState.xpForNext} XP · próximo
                    nível</small
                  >
                </div>{/if}
              <div class="daily-rewards" aria-label="Recebido hoje">
                {#each [{ icon: 'xp', label: 'XP', amount: received.xp }, { icon: 'ouro', label: 'Ouro', amount: received.gold }, { icon: 'alimentacao', label: 'Comida', amount: received.food }] as resource (resource.label)}
                  <span>
                    <ApprovedIcon name={resource.icon} size={28} />
                    <strong
                      >{resource.amount >= 0
                        ? '+'
                        : ''}{resource.amount}</strong
                    >
                    <small>{resource.label}</small>
                  </span>
                {/each}
              </div>
              <p class="journey-card-links">
                <a href="/progresso">Por que ganhei isso?</a>
                <a href="/perfil">Abrir Jornada →</a>
              </p>
            </section>{/if}
        </aside>
      </div>
      <section class="today-completions" aria-label="Concluídas hoje">
        <details>
          <summary>
            Concluídas hoje <small
              >({countLabel(
                (view?.completedEvents.length ?? 0) +
                  (view?.legacy.length ?? 0),
                'conclusão',
                'conclusões',
              )})</small
            >
          </summary>
          <p>
            Execuções realizadas hoje, incluindo atividades de outras datas.
          </p>
          {#if view?.completedEvents.length || view?.legacy.length}<ul>
              {#each view?.completedEvents ?? [] as event (event.id)}<li>
                  <ApprovedIcon name="concluida" size={26} />
                  <div>
                    <strong
                      >{event.taskTitle ??
                        data.tasks.find((task) => task.id === event.taskId)
                          ?.title ??
                        'Atividade concluída'}</strong
                    ><small
                      >Realizada hoje<span data-game="xp">
                        · +{event.reward.xp} XP</span
                      ><span data-game="loot">
                        · +{event.reward.gold} Ouro</span
                      ></small
                    >
                  </div>
                </li>{/each}{#each view?.legacy ?? [] as task (task.id)}<li>
                  <strong>{task.title}</strong><small
                    >Conclusão anterior preservada</small
                  >
                </li>{/each}
            </ul>{:else}<p class="lmu-hint">
              Suas conclusões aparecerão aqui conforme você realizar as
              atividades.
            </p>{/if}
        </details>
      </section>
      {#if view?.removed.length}<details class="today-secondary">
          <summary>Fora de hoje ({view.removed.length})</summary>
          <p class="lmu-hint">
            Não são sugeridas novamente hoje. Cadastro e execução permanecem
            preservados.
          </p>
          <ul>
            {#each view.removed as row (row.id)}<li>
                <strong>{row.title}</strong><Button
                  variant="quiet"
                  disabled={busy}
                  onclick={() => applyAction(row, 'restore', false)}
                  >Devolver a hoje</Button
                >
              </li>{/each}
          </ul>
        </details>{/if}
    </section>
    <QuickCreate bind:open snapshot={data} {editTask} {starter} />
    <TaskRemovalDialog
      bind:open={removalOpen}
      task={removalTask}
      mode="archive"
      onremoved={() =>
        (notice = `“${removalTask?.title}” foi arquivada. Ela fica em Missões › Ferramentas › Arquivadas.`)}
    />
    <ReplanDialog bind:open={replanOpen} date={today} snapshot={data} />
    <CatchUpDialog
      bind:open={tidyOpen}
      tasks={left.tasks}
      dates={left.dates}
      projects={data.projects}
      {today}
    />
    <DayTimeDialog
      bind:open={timeOpen}
      date={today}
      profile={data.profile}
      onsaved={(text) => (notice = text)}
    />
    <InsertBlock
      bind:open={blockOpen}
      snapshot={data}
      {today}
      {now}
      {dayList}
      afterId={blockAfter}
      oninserted={(message) => (notice = message)}
    />
  {/if}
</div>

<StepsDialog
  bind:task={splitting}
  ondone={(undo) => {
    notice = undo.text;
    planUndo = undo;
  }}
  onstart={() => splitRow && execute(splitRow)}
/>
<DismissDialog
  bind:row={dismissing}
  {today}
  ondone={(text, id) => {
    notice = text;
    planUndo = { id, text };
  }}
/>
<Dialog
  bind:open={actionOpen}
  title={dayAction?.action === 'remove'
    ? `${removalLabel(removalOf(dayAction.row))}?`
    : 'Remarcar'}
>
  {#if dayAction}<p>{dayAction.row.title}</p>
    {#if dayAction.action === 'reschedule'}{@const row = dayAction.row}
      {#if rowInfos.get(row.id)?.recurring}<p class="lmu-hint">
          Só esta vez muda de dia. Para mudar todas, edite a repetição.
        </p>{/if}
      {#if row.value > 0}<p class="lmu-hint">
          O progresso já registrado vai junto.
        </p>{/if}
      <DayOptions
        active={actionOpen}
        task={data?.tasks.find((item) => item.id === row.taskId)}
        {row}
        current={row.plannedDate}
        {busy}
        onchoose={(day) => rescheduleTo(row, day)}
      />{:else if dayAction.requiresConfirmation}<p>
        O progresso já registrado e os recibos serão preservados. Remover de
        hoje não remove a atividade da sessão iniciada.
      </p>{/if}{#if actionError}<p role="alert" class="journey-error">
        {actionError}
      </p>{/if}
    <div class="journey-actions">
      {#if dayAction.action === 'remove'}<Button
          disabled={busy}
          onclick={() => applyAction(dayAction!.row, 'remove', true)}
          >{removalLabel(removalOf(dayAction.row))}</Button
        >{/if}<Button
        variant="quiet"
        disabled={busy}
        onclick={() => {
          actionOpen = false;
          dayAction = undefined;
        }}>Cancelar</Button
      >
    </div>{/if}
</Dialog>

<style>
  .today-view {
    display: grid;
    gap: 10px;
    min-width: 0;
    /* D05: gold only for the main action, rewards and progress. */
    --lmu-border: #6f7f79;
    --rpg-line: #6b7a7473;
    --rpg-engraving: #a7b2a740;
    --d05-heading: #ece4d0;
    --d05-label: var(--lmu-muted);
    --d05-link: #d6e2db;
    --d05-border: var(--lmu-line);
  }
  .today-body {
    display: grid;
    gap: 22px;
    min-width: 0;
  }
  /* Ações à esquerda preservam o viajante e a cidade à direita da pintura. */
  .today-hero {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    align-content: center;
    gap: 16px;
    min-height: 11.5rem;
    padding: 20px clamp(22px, 2.2vw, 38px);
    margin: 0;
    overflow: hidden;
    border: 1px solid #b69e7166;
    border-radius: 18px;
    background: #10232a;
  }
  .today-hero > img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 75% 38%;
  }
  .today-hero > img.moonlight {
    object-position: 75% 23%;
  }
  .today-hero::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      #09181efa 0%,
      #0a1924e8 24%,
      #0c1925ca 41%,
      #0c192542 65%,
      #0c19250a 90%
    );
    pointer-events: none;
  }
  .today-hero > :global(.approved-icon),
  .hero-copy,
  .next-start {
    position: relative;
    z-index: 1;
  }
  .today-hero > :global(.approved-icon) {
    grid-area: 1 / 1;
    align-self: start;
  }
  .today-hero:not(.next-empty) .hero-day {
    padding-inline-start: 29px;
    min-height: 22px;
  }
  .today-hero:not(.next-empty) .hero-day::before {
    content: none;
  }
  .hero-copy {
    grid-area: 1 / 1;
    min-width: 0;
    width: min(100%, max(27rem, 60%));
    text-shadow: 0 2px 6px #02080b;
  }
  .hero-copy .hero-day {
    color: #ffde9f;
    font-weight: 600;
    letter-spacing: 0.015em;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }
  .daily-summary {
    margin-inline-start: 0.24em;
  }
  .hero-day::before {
    content: '';
    display: inline-block;
    width: 13px;
    height: 16px;
    margin-right: 8px;
    background: #ffdb93;
    clip-path: polygon(
      50% 0,
      63% 37%,
      100% 50%,
      63% 63%,
      50% 100%,
      37% 63%,
      0 50%,
      37% 37%
    );
  }
  .hello {
    white-space: pre-wrap;
  }
  .next-why {
    max-width: 46ch;
  }
  :global(:root[data-neuro-focus='true']) .today-hero > img {
    visibility: hidden;
  }
  .hero-copy p {
    margin: 0;
    color: #d8e0d4;
    font-size: 0.9375rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .hero-copy h1 {
    margin: 6px 0 4px;
    font: 650 clamp(2rem, 3.2vw, 2.75rem)/1.04 var(--lmu-display);
    color: #fff1d6;
    overflow-wrap: anywhere;
  }
  /* Com um plano, preserve a primeira missão e o começo da lista na mesma tela. */
  @media (min-width: 761px) {
    .today-hero:not(.next-empty) {
      padding-block: 11px;
      min-height: 9.75rem;
      gap: 8px;
    }
    .today-hero:not(.next-empty) .hero-copy h1 {
      font-size: clamp(2rem, 2.6vw, 2.25rem);
      margin: 2px 0;
    }
    .today-hero:not(.next-empty) .hero-copy p {
      font-size: 0.875rem;
      line-height: 1.35;
    }
  }
  .next-nearer {
    display: block;
  }
  .next-start {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
    width: 100%;
    flex-wrap: wrap;
    border-radius: 10px;
  }
  .next-start > :global(.lmu-button) {
    min-width: min(10rem, 100%);
  }
  .next-start :global(.context-trigger) {
    background: #0d2029c9;
    border: 1px solid #95b2b666;
  }
  .today-main {
    display: grid;
    align-items: start;
    grid-template-columns: minmax(0, 1fr) 19.5rem;
    gap: 22px;
  }
  .today-main.preparing {
    grid-template-columns: minmax(0, 1fr) 22rem;
  }
  .today-plan,
  .today-aside {
    display: grid;
    gap: 14px;
    align-content: start;
    min-width: 0;
  }
  .day-plan {
    min-width: 0;
  }
  .day-plan:has(.day-list) {
    padding: 18px 18px 12px;
    background: var(--lmu-surface);
    border: 1px solid var(--lmu-line);
    border-radius: 16px;
  }
  .day-plan h2 {
    margin: 0;
    font: 650 1.8rem/1.2 var(--lmu-display);
    color: var(--d05-heading);
  }
  .day-plan h2 small,
  .today-aside h2 small {
    font: 400 0.8125rem var(--lmu-font);
    color: var(--lmu-muted);
  }
  .day-plan ul,
  .stalled ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .day-plan li,
  .stalled li {
    display: block;
    border-bottom: 1px solid #253e46;
  }
  .day-plan .day-list {
    margin-top: 12px;
    border-top: 1px solid var(--lmu-line);
  }
  .day-overrun {
    margin: 0 0 6px;
    color: var(--lmu-muted);
    font-size: 0.85rem;
  }
  .day-legend {
    margin: 12px 0 0;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .legend-anchor {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin: 0 2px 1px;
    background: #eee9db;
    transform: rotate(45deg);
  }
  .day-plan li.day-conflict {
    margin: 4px 0;
    padding: 6px 12px;
    border: 1px solid #e08a6f88;
    border-radius: 8px;
    background: #e08a6f14;
    color: #f2c4b3;
    font-size: 0.85rem;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .day-plan li.forward {
    margin-top: 8px;
    border-bottom-color: var(--lmu-line);
  }
  .forward h3 {
    margin: 0;
    padding: 5px 0;
    font: 600 0.9375rem var(--lmu-font);
    color: var(--lmu-text);
  }
  .day-plan li.block-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 8px;
    min-height: 2.5rem;
    padding: 2px 0;
    border-bottom-color: var(--lmu-line);
  }
  .block-name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 10px;
    color: #eee9db;
  }
  .block-name small {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
  .block-fold {
    min-height: 2rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .block-done .block-name strong {
    color: var(--lmu-muted);
  }
  .times {
    min-height: 1.5rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-muted);
    font: 400 0.8125rem var(--lmu-font);
    text-align: left;
    text-decoration: underline;
    text-decoration-color: var(--lmu-control-line);
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .day-plan-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    margin-top: 4px;
  }
  .day-plan-footer a {
    margin-left: auto;
    padding: 6px 0;
    color: var(--d05-link);
    font-size: 0.875rem;
  }
  .empty-plan {
    margin: 0;
    padding: 14px 0;
    border-top: 1px solid var(--lmu-line);
    color: #c9d3cc;
  }
  .today-aside > :global(* + *:not(.nothing)) {
    padding-top: 12px;
    border-top: 1px solid var(--lmu-line);
  }
  .stalled {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .stalled h2 {
    margin: 0;
    font: 600 0.9375rem var(--lmu-font);
    color: var(--lmu-text);
  }
  .stalled .lmu-hint {
    margin: 0;
    font-size: 0.8125rem;
  }
  .stalled-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }
  .game-line {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--lmu-muted);
  }
  .today-aside > .journey-card {
    display: grid;
    gap: 10px;
    padding: 14px;
    border-top: 1px solid var(--rpg-line);
  }
  .journey-card h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font: 650 1.375rem/1.2 var(--lmu-display);
    color: var(--d05-heading);
  }
  .journey-card-who {
    margin: 0;
    color: var(--lmu-muted);
  }
  .journey-card-level {
    display: grid;
    gap: 4px;
  }
  .journey-card-level progress {
    width: 100%;
  }
  .journey-card-level small {
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .journey-card-links {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    margin: 0;
    font-size: 0.875rem;
  }
  .daily-rewards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    width: 100%;
    gap: 8px;
    border-top: 1px solid var(--d05-border);
    padding-top: 10px;
  }
  .daily-rewards > span {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 0.85rem;
    min-width: 0;
    overflow-wrap: anywhere;
    text-align: center;
  }
  .daily-rewards small {
    color: #bdc9b7;
    font-size: 0.75rem;
  }
  .today-completions,
  .today-secondary {
    border-top: 1px solid var(--lmu-line);
  }
  .today-completions summary,
  .today-secondary summary {
    min-height: 2.25rem;
    padding: 6px 0;
    font-weight: 600;
    cursor: pointer;
  }
  .today-completions summary small {
    font-size: 0.8125rem;
    font-weight: 400;
    color: var(--lmu-muted);
  }
  .today-completions p,
  .today-secondary p {
    margin: 0;
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .today-completions ul,
  .today-secondary ul {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
  }
  .today-completions li,
  .today-secondary li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 6px 0;
    border-bottom: 1px solid #2a3d38;
  }
  .today-completions li div {
    flex: 1;
    min-width: 0;
  }
  .today-completions li small {
    display: block;
    color: var(--lmu-muted);
    font-size: 0.8125rem;
  }
  .priority-option {
    display: grid;
    gap: 8px;
    padding: 10px 8px;
    color: #dfd5b5;
    font-size: 0.85rem;
  }
  .priority-option select {
    max-width: 100%;
    min-width: 0;
    background: #071416;
    color: #f1e5c9;
    border: 1px solid var(--d05-border);
    border-radius: 6px;
    padding: 8px;
  }
  .undo-toast {
    position: fixed;
    z-index: 30;
    left: 50%;
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    max-width: min(560px, calc(100vw - 32px));
    padding: 10px 14px;
    border: 1px solid #3b5047;
    border-radius: 8px;
    background: #101f23;
    color: #eee9db;
    box-shadow: 0 8px 24px #0009;
    font: 400 0.9rem var(--lmu-font);
  }
  .undo-toast > span:first-child {
    color: #9fd6c8;
    font-weight: 700;
  }
  .undo-text {
    flex: 1 1 160px;
  }
  .undo-toast a {
    color: #d6e2db;
    font-size: 0.85rem;
  }
  .undo-toast button {
    min-height: 36px;
    padding: 4px 12px;
    border: 1px solid #70868b;
    border-radius: 6px;
    background: #071114;
    color: #eee9db;
    font: 600 0.85rem var(--lmu-font);
    cursor: pointer;
  }
  .undo-toast .undo-close {
    border: 0;
    background: none;
    color: #a6b9a6;
    min-width: 36px;
  }
  /* O aviso nunca tampa a captura (PRD-032): no celular a página ganha o
     espaço dele no fim; no desktop ele fica no canto, fora da coluna do dia. */
  @media (max-width: 1023px) {
    .undo-toast {
      left: 16px;
      right: 16px;
      transform: none;
      max-width: none;
    }
    :global(html:has(.undo-toast)) {
      scroll-padding-bottom: 200px;
    }
    .today-view:has(:global(.undo-toast)) {
      padding-bottom: 120px;
    }
  }
  @media (min-width: 1024px) {
    .undo-toast {
      left: auto;
      right: 24px;
      bottom: 24px;
      transform: none;
      max-width: 400px;
    }
  }
  @media (max-width: 1180px) {
    .today-main {
      grid-template-columns: minmax(0, 1fr) 15rem;
      gap: 18px;
    }
    .today-main.preparing {
      grid-template-columns: minmax(0, 1fr) 19rem;
    }
  }
  /* Uma coluna: o plano primeiro, os painéis lado a lado embaixo. */
  @media (max-width: 960px) {
    .today-main,
    .today-main.preparing {
      grid-template-columns: minmax(0, 1fr);
    }
    .today-aside {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
      gap: 14px 22px;
    }
    .today-aside > :global(*:first-child) {
      padding-top: 12px;
      border-top: 1px solid var(--lmu-line);
    }
  }
  @media (max-width: 760px) {
    .today-body {
      gap: 16px;
    }
    .day-plan:has(.day-list) {
      padding: 12px 10px 8px;
    }
    .today-hero {
      gap: 12px;
      min-height: 0;
      padding: 16px;
      border-radius: 14px;
    }
    .today-hero::after {
      background:
        linear-gradient(90deg, #09181ef7, #0b1a25c4 46%, #08141e38),
        linear-gradient(0deg, #06151991, transparent);
    }
    .today-hero > img,
    .today-hero > img.moonlight {
      object-position: 72% 40%;
    }
    .hero-copy .hero-day {
      font-size: 0.8125rem;
      letter-spacing: normal;
      display: block;
    }
    .hero-day::before {
      height: 13px;
      width: 11px;
      vertical-align: middle;
    }
    .next-why {
      max-width: 30ch;
    }
    .hero-copy {
      width: 100%;
    }
    .daily-summary {
      margin-inline-start: 0;
    }
    .hello {
      display: none;
    }
    /* A contagem já está na faixa do topo; aqui, só para leitor de tela. */
    .day-plan h2 small {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .block-head :global(.lmu-button) {
      flex: none;
      white-space: nowrap;
    }
    .hero-copy h1 {
      font-size: 1.9rem;
      text-wrap: balance;
    }
    .day-plan li.block-head {
      flex-wrap: nowrap;
    }
    .block-name {
      min-width: 0;
    }
    .hero-copy p {
      font-size: 0.875rem;
    }
    .next-start {
      padding: 0;
      background: none;
    }
    .next-start > :global(.lmu-button) {
      min-width: 0;
    }
    .block-fold {
      min-height: 2.5rem;
    }
    .times {
      min-height: 2rem;
    }
  }
</style>
