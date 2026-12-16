import type { Task } from './db';
import type { Occurrence, PlanVersion } from './productivityTypes';
import { addCalendarDays } from './calendar';
import { recurrenceEnded, scheduledOn } from './recurrence';
import { plannedMinutes } from './dayLoad';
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

export type GoalPlan = WeekGoal & {
  /** Dias marcados de hoje em diante e ainda não feitos. */
  planned: string[];
  /** Dias da meta sem lugar na semana; 0 numa semana encerrada. */
  missing: number;
  /** Tempo que esses dias pediriam. Nunca entra na carga de um dia. */
  minutes: number;
};

/** A meta da semana de `day` com o que já foi distribuído nela. */
export function goalPlan(
  task: Task,
  day: string,
  occurrences: Occurrence[],
  versions: PlanVersion[],
  today: string,
): GoalPlan | null {
  const goal = weekGoal(task, day, occurrences, versions, today);
  if (!goal) return null;
  const end = addCalendarDays(goal.week, 6);
  const planned = occurrences
    .filter(
      (row) =>
        row.taskId === task.id &&
        row.originDate >= goal.week &&
        row.originDate <= end &&
        row.originDate >= today &&
        !['completed', 'discarded', 'excused'].includes(row.status) &&
        !row.planningSuspended &&
        !row.removedFromDays?.includes(row.originDate),
    )
    .map((row) => row.originDate)
    .sort();
  const missing =
    end < today ? 0 : Math.max(0, goal.remaining - planned.length);
  return {
    ...goal,
    planned,
    missing,
    minutes: missing * plannedMinutes(task),
  };
}

/**
 * Das últimas `count` datas previstas até hoje, quantas foram feitas. Hoje só
 * entra depois de feita, e cada data segue a regra que valia nela. Não é uma
 * sequência: falhar um dia não zera nada.
 */
export function recentTally(
  task: Task,
  occurrences: Occurrence[],
  versions: PlanVersion[],
  today: string,
  count = 7,
): { done: number; total: number } {
  const rows = new Map(
    occurrences
      .filter((row) => row.taskId === task.id)
      .map((row) => [row.originDate, row]),
  );
  const plans = versions
    .filter((plan) => plan.taskId === task.id)
    .sort(
      (a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom) ||
        a.sequence - b.sequence,
    );
  const first = plans[0]?.effectiveFrom ?? task.recurrence?.startDate ?? today;
  let done = 0,
    total = 0;
  for (
    let day = today;
    day >= first && total < count;
    day = addCalendarDays(day, -1)
  ) {
    const row = rows.get(day);
    const plan = plans.filter((item) => item.effectiveFrom <= day).at(-1);
    const definition = (plan?.definition ?? task) as unknown as Task;
    const completed = row?.status === 'completed';
    if (!completed) {
      if (day === today || row?.status === 'excused') continue;
      if (
        !definition.recurrence ||
        !scheduledOn({ ...definition, skippedDate: null }, day)
      )
        continue;
    }
    total++;
    if (completed) done++;
  }
  return { done, total };
}

export type GoalRow = { task: Task; plan: GoalPlan };

/** As metas que valem na semana de `week`, na ordem dos títulos. */
export function weekGoals(
  data: { tasks: Task[]; occurrences: Occurrence[]; versions: PlanVersion[] },
  week: string,
  today: string,
): GoalRow[] {
  return data.tasks
    .filter((task) => task.recurrence?.kind === 'frequency' && !task.archived)
    .flatMap((task) => {
      const plan = goalPlan(task, week, data.occurrences, data.versions, today);
      return plan ? [{ task, plan }] : [];
    })
    .sort((a, b) => a.task.title.localeCompare(b.task.title, 'pt-BR'));
}

const daysText = (count: number) => (count === 1 ? '1 dia' : `${count} dias`);

/** "1 de 3 dias". */
export const goalCount = (goal: WeekGoal) =>
  `${goal.days.length} de ${daysText(goal.target)}`;

/** O que falta, sem cobrança: uma semana encerrada só diz o que houve. */
export function goalNote(plan: GoalPlan, today: string): string {
  const over = addCalendarDays(plan.week, 6) < today;
  const partial = plan.partial ? 'semana incompleta' : '';
  if (plan.met) return ['meta cumprida', partial].filter(Boolean).join(' · ');
  if (over) return partial;
  return [
    `${plan.remaining === 1 ? 'falta' : 'faltam'} ${plan.remaining}`,
    plan.missing
      ? plan.planned.length
        ? `${plan.missing} sem dia`
        : ''
      : 'tudo planejado',
    partial,
  ]
    .filter(Boolean)
    .join(' · ');
}
