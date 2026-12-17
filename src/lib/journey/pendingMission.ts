import type { Task } from '$services/db';
import type { JourneySnapshot } from '$services/journeyQuery';
import { operationalRow } from '$services/operationalPlanning';

/** A mesma conta de "Pendentes" em Missões e na folha Planejar. */
export function hasPendingWork(
  task: Task,
  planned: JourneySnapshot['plannedToday'],
  today: string,
) {
  const rows = planned.filter((row) => row.taskId === task.id);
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
}
