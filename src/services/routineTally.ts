import { addCalendarDays } from './calendar';
import type { Occurrence, Routine } from './productivityTypes';

/** Dias que a conta de uma rotina olha para trás, com hoje incluído. */
export const TALLY_DAYS = 28;

/**
 * Frequência de uma rotina nas últimas 4 semanas, pela agenda dela (ocasiões
 * que já passaram, mais as de hoje se concluídas): uma ocasião perdida pode
 * nem ter virado ocorrência. Dispensadas não contam como ocasião. Só lê.
 * Limite conhecido: pausas antigas da rotina não são descontadas.
 */
export function routineTally(
  routine: Pick<Routine, 'id' | 'days' | 'startDate' | 'entries'>,
  occurrences: Occurrence[],
  today: string,
): { done: number; opportunities: number } {
  const start = addCalendarDays(today, 1 - TALLY_DAYS);
  const rows = occurrences.filter(
    (row) =>
      row.routineId === routine.id &&
      !row.supersededBy &&
      row.originDate >= start &&
      row.originDate <= today,
  );
  const key = (row: Occurrence) => `${row.taskId}|${row.originDate}`;
  const done = new Set(
    rows.filter((row) => row.status === 'completed').map(key),
  );
  const excused = new Set(
    rows.filter((row) => row.status === 'excused').map(key),
  );
  let opportunities = 0;
  for (let day = start; day <= today; day = addCalendarDays(day, 1)) {
    if (routine.startDate && day < routine.startDate) continue;
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    for (const entry of routine.entries ?? []) {
      if (!(entry.days ?? routine.days).includes(weekday)) continue;
      const id = `${entry.taskId}|${day}`;
      if (excused.has(id)) continue;
      if (day < today || done.has(id)) opportunities++;
    }
  }
  return {
    done: done.size,
    opportunities: Math.max(opportunities, done.size),
  };
}
