import type { Task } from './db';
import type { Occurrence, PlanVersion } from './productivityTypes';
import { addCalendarDays } from './calendar';
import { recurrenceEnded } from './recurrence';
import { weekStart } from './weeklyReview';

export type WeekGoal = {
  /** Domingo da semana. */
  week: string;
  target: number;
  /** Dias diferentes com ao menos uma conclusão, em ordem. */
  days: string[];
  remaining: number;
  met: boolean;
  /** A meta começou ou terminou no meio da semana: não é uma semana cheia. */
  partial: boolean;
};

/**
 * Cumprimento de uma meta de X DIAS por semana. É só leitura: não concede, não
 * bloqueia e não conhece recompensa, que segue a regra de sempre (uma por
 * ocorrência, e há uma ocorrência por dia). Null quando a missão não tinha uma
 * meta ativa naquela semana.
 *
 * Vale a meta em vigor no fim da semana (ou hoje, na corrente), então mudar a
 * meta não reescreve as semanas anteriores.
 */
export function weekGoal(
  task: Task,
  day: string,
  occurrences: Occurrence[],
  versions: PlanVersion[],
  today: string,
): WeekGoal | null {
  const week = weekStart(day);
  const end = addCalendarDays(week, 6);
  const at = end < today ? end : today;
  const plans = versions
    .filter((plan) => plan.taskId === task.id)
    .sort(
      (a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom) ||
        a.sequence - b.sequence,
    );
  const plan = plans.filter((item) => item.effectiveFrom <= at).at(-1);
  if (plans.length && !plan) return null;
  const definition = (plan?.definition ?? task) as unknown as Task;
  const rule = definition.recurrence;
  if (
    rule?.kind !== 'frequency' ||
    definition.archived ||
    definition.planningPaused ||
    recurrenceEnded(rule, week) ||
    rule.startDate > end
  )
    return null;
  const days = [
    ...new Set(
      occurrences
        .filter(
          (row) =>
            row.taskId === task.id &&
            row.status === 'completed' &&
            row.originDate >= week &&
            row.originDate <= end,
        )
        .map((row) => row.originDate),
    ),
  ].sort();
  const target = rule.daysPerWeek!;
  return {
    week,
    target,
    days,
    remaining: Math.max(0, target - days.length),
    met: days.length >= target,
    partial: rule.startDate > week || recurrenceEnded(rule, end),
  };
}
