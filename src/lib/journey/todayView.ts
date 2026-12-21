import type { Occurrence } from '$services/productivityTypes';
import type { JourneySnapshot } from '$services/journeyQuery';
import { makeOccurrence } from '$services/occurrenceService';
import { dateKey } from '$services/rewardService';
import { orderDay } from '$services/dayOrder';
import { isFrequencyGoal } from '$services/recurrence';

export function todayView(
  data: Pick<
    JourneySnapshot,
    'tasks' | 'plannedToday' | 'events' | 'occurrences' | 'sessions'
  >,
  day: string,
  now: Date = new Date(),
) {
  const byTask = new Map(data.tasks.map((task) => [task.id, task]));
  // Uma linha por missão. Só as pendentes de outros dias (regra "fica até
  // resolver") vêm a mais, cada uma com a própria conclusão.
  const all = new Map<number, Occurrence>();
  const others: Occurrence[] = [];
  for (const row of data.plannedToday)
    if (all.has(row.taskId)) others.push(row);
    else all.set(row.taskId, row);
  const several = new Set(others.map((row) => row.taskId));
  const completions = data.events.filter(
    (event) =>
      !event.deletedPersonalTask &&
      !event.reversedAt &&
      ['task', 'review'].includes(event.kind) &&
      event.date === day &&
      event.executionComplete !== false &&
      (!event.occurrenceId ||
        data.occurrences.some(
          (row) =>
            row.id === event.occurrenceId && row.completionEventId === event.id,
        )),
  );
  const completedEvents = [
    ...new Map(
      completions.map((event) => [
        several.has(event.taskId!)
          ? (event.occurrenceId ?? event.taskId)
          : event.taskId,
        event,
      ]),
    ).values(),
  ];
  // Duas datas concluídas hoje podem pertencer à mesma missão. A linha
  // precisa do recibo dela, mesmo se os eventos vierem em outra ordem.
  function completionOf(row: Occurrence) {
    if (row.status !== 'completed') return;
    const matches = completions.filter(
      (event) =>
        event.taskId === row.taskId &&
        (!row.completionEventId || row.completionEventId === event.id) &&
        (event.occurrenceId
          ? event.occurrenceId === row.id
          : event.occurrenceDate
            ? event.occurrenceDate === row.originDate
            : !several.has(row.taskId)),
    );
    // Recibos antigos sem ocorrência só permitem estorno se inequívocos.
    return matches.length === 1 ? matches[0] : undefined;
  }
  const legacy = data.tasks.filter(
    (task) =>
      task.completed &&
      !task.archived &&
      !completedEvents.some((event) => event.taskId === task.id) &&
      ((task.completedAt && dateKey(new Date(task.completedAt)) === day) ||
        (!task.productivityVersion &&
          (task.recurrence
            ? task.lastOccurrenceDate === day
            : task.plannedDate === day))),
  );
  const completedIds = new Set([
    ...completedEvents.map((event) => event.taskId),
    ...legacy.map((task) => task.id),
  ]);
  for (const id of completedIds) {
    const task = byTask.get(id);
    if (!task || task.archived) continue;
    if (several.has(id!)) continue;
    const row = all.get(id!) ?? makeOccurrence(task, day);
    all.set(id!, { ...row, status: 'completed' });
  }
  const active = [...all.values(), ...others].filter((row) => {
    const task = byTask.get(row.taskId);
    return (
      task &&
      !task.archived &&
      !task.planningPaused &&
      !row.planningSuspended &&
      !row.supersededBy &&
      !row.skipped &&
      !['discarded', 'excused'].includes(row.status) &&
      row.plannedDate <= day
    );
  });
  const removed = active.filter(
    (row) =>
      row.removedFromDays?.includes(day) ||
      byTask.get(row.taskId)?.skippedDate === day,
  );
  const current = active.filter(
    (row) =>
      !removed.includes(row) &&
      (row.status !== 'completed' ||
        (several.has(row.taskId)
          ? row.completedLocalDate === day
          : completedIds.has(row.taskId))),
  );
  // Pendentes da mesma missão: da mais antiga para a mais nova, no lugar dela.
  const inOrder = current.flatMap((row) => {
    if (!several.has(row.taskId)) return row;
    const same = current.filter((item) => item.taskId === row.taskId);
    return same[0] === row
      ? same.sort((a, b) => a.originDate.localeCompare(b.originDate))
      : [];
  });
  const ordered = orderDay(
    inOrder,
    day,
    dateKey(now) === day
      ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      : undefined,
  );
  const planned = ordered.filter((row) => {
    const task = byTask.get(row.taskId)!;
    // Meta semanal só está no dia quando foi planejada para ele ou já começou.
    const goal = isFrequencyGoal(task);
    return (
      (goal
        ? task.occurrenceOverride === day ||
          data.occurrences.some((item) => item.id === row.id)
        : !!task.recurrence || !!task.plannedDate) ||
      row.value > 0 ||
      completedIds.has(row.taskId) ||
      ['active', 'paused'].includes(task.executionState ?? '') ||
      data.sessions.some(
        (session) =>
          session.status !== 'ended' && session.occurrenceIds.includes(row.id),
      )
    );
  });
  const flexible = ordered.filter(
    (row) => !planned.includes(row) && row.status !== 'completed',
  );
  return {
    planned,
    pending: planned.filter((row) => row.status !== 'completed'),
    flexible,
    old: [] as Occurrence[],
    removed,
    completed: planned.filter((row) => row.status === 'completed').length,
    completedEvents,
    completionOf,
    legacy,
  };
}
