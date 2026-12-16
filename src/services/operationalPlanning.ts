import type { MissedPolicy, Task } from './db';
import type { Occurrence, PlanVersion } from './productivityTypes';
import { addCalendarDays } from './calendar';
import {
  cycleSpan,
  isFrequencyGoal,
  isWeekdayKind,
  nextPlannedDate,
  occursOn,
  scheduledOn,
} from './recurrence';

const plansOf = (task: Task, versions: PlanVersion[]) =>
  versions
    .filter((plan) => plan.taskId === task.id)
    .sort(
      (a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom) ||
        a.sequence - b.sequence,
    );
const definitionOf = (plan: PlanVersion) => plan.definition as unknown as Task;

/** Alguma versão da missão tem regra própria para o que não foi feito? */
export const hasMissedPolicy = (task: Task, versions: PlanVersion[]) =>
  !!task.missedPolicy ||
  versions.some(
    (plan) => plan.taskId === task.id && !!definitionOf(plan).missedPolicy,
  );

/** A regra valia na data de origem: mudar a missão não muda o que já passou. */
export function missedPolicyAt(
  task: Task,
  originDate: string,
  versions: PlanVersion[] = [],
): MissedPolicy | undefined {
  const plan = plansOf(task, versions)
    .filter((item) => item.effectiveFrom <= originDate)
    .at(-1);
  return (plan ? definitionOf(plan) : task).missedPolicy;
}

/**
 * Datas até `day` de uma repetição que fica pendente até ser resolvida. Só o
 * que estava previsto pela versão do plano de cada dia; nada é inferido antes
 * da primeira versão nem durante uma pausa.
 */
export function keptOrigins(
  task: Task,
  day: string,
  versions: PlanVersion[] = [],
): string[] {
  if (!task.recurrence || task.archived || task.planningPaused) return [];
  const plans = plansOf(task, versions);
  const definitions = plans.length ? plans.map(definitionOf) : [task];
  if (!definitions.some((item) => item.missedPolicy === 'keep')) return [];
  const result: string[] = [];
  let index = 0;
  for (
    let origin = plans[0]?.effectiveFrom ?? task.recurrence.startDate;
    origin <= day;
    origin = addCalendarDays(origin, 1)
  ) {
    while (plans[index + 1] && plans[index + 1].effectiveFrom <= origin)
      index++;
    const definition = definitions[index];
    if (
      definition.missedPolicy === 'keep' &&
      definition.recurrence &&
      scheduledOn({ ...definition, skippedDate: null }, origin)
    )
      result.push(origin);
  }
  return result;
}

/** Local calendar days, independent of the desired time and daily removals. */
export function cycleDate(
  task: Task,
  day: string,
  versions: PlanVersion[] = [],
): string | null {
  if (!task.recurrence || task.archived || task.planningPaused) return null;
  const plans = plansOf(task, versions);
  const span = Math.max(
    ...[task, ...plans.map(definitionOf)].map((item) =>
      cycleSpan(item.recurrence),
    ),
  );
  // Encerrada: a última ocorrência segue aberta, sem uma próxima que a troque.
  const end = task.recurrence.endDate;
  const last = end && end < day ? end : day;
  for (let i = 0; i < span; i++) {
    const origin = addCalendarDays(last, -i);
    const version = plans.filter((plan) => plan.effectiveFrom <= origin).at(-1);
    if (plans.length && !version) continue;
    const definition = (version?.definition ?? task) as unknown as Task;
    // Os tipos por dia da semana continuam olhando só uma semana para trás.
    if (i >= 7 && isWeekdayKind(definition.recurrence?.kind)) continue;
    if (
      definition.recurrence &&
      occursOn({ ...definition, skippedDate: null }, origin)
    )
      // Quem só vale no próprio dia não deixa nada aberto para os seguintes.
      return origin < day &&
        (definition.missedPolicy === 'expire' || isFrequencyGoal(definition))
        ? null
        : origin;
  }
  return null;
}

/**
 * Por que uma repetição não pode ir para `day` (null = pode). A ocorrência
 * vive da data dela até a véspera da próxima: antes disso o dia não a mostra,
 * e depois a próxima a substitui.
 */
export function moveBlock(
  task: Task | undefined,
  originDate: string,
  day: string,
  versions: PlanVersion[] = [],
): 'before' | 'next' | null {
  if (!task?.recurrence) return null;
  // Cada dia de uma meta tem a própria ocorrência: trocar o dia troca qual
  // delas está planejada (`moveGoalDay`).
  if (isFrequencyGoal(task)) return null;
  if (day < originDate) return 'before';
  // Pendente até resolver: a próxima não a substitui.
  if (missedPolicyAt(task, originDate, versions) === 'keep') return null;
  const next = nextPlannedDate({ ...task, skippedDate: null }, originDate);
  return next && day >= next ? 'next' : null;
}
export const MOVE_BLOCK_TEXT = {
  before: 'antes da data desta repetição',
  next: 'já tem a próxima repetição',
} as const;

export function isSuperseded(
  row: Occurrence,
  task: Task,
  day: string,
  versions: PlanVersion[] = [],
) {
  if (row.supersededBy) return true;
  const cycle = cycleDate(task, day, versions);
  return (
    !!task.recurrence &&
    !!cycle &&
    row.originDate < cycle &&
    missedPolicyAt(task, row.originDate, versions) !== 'keep'
  );
}

export function operationalRow(
  row: Occurrence,
  task: Task,
  day: string,
  versions: PlanVersion[] = [],
) {
  return (
    !task.archived &&
    !task.planningPaused &&
    !task.reviewEnabled &&
    !row.planningSuspended &&
    !(
      row.supersededBy ||
      (versions.length && isSuperseded(row, task, day, versions))
    ) &&
    !row.skipped &&
    !['discarded', 'excused'].includes(row.status) &&
    row.plannedDate <= day &&
    !row.removedFromDays?.includes(day) &&
    task.skippedDate !== day
  );
}
