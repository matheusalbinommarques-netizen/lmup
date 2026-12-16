import type { MissedPolicy, Task, TaskRecurrence } from './db';
import { addCalendarDays, calendarDate } from './calendar';
import { reviewDueDate } from './reviewRules';

export const WEEKDAYS = [
  { value: 1, label: 'Segunda', short: 'Seg' },
  { value: 2, label: 'Terça', short: 'Ter' },
  { value: 3, label: 'Quarta', short: 'Qua' },
  { value: 4, label: 'Quinta', short: 'Qui' },
  { value: 5, label: 'Sexta', short: 'Sex' },
  { value: 6, label: 'Sábado', short: 'Sáb' },
  { value: 0, label: 'Domingo', short: 'Dom' },
];

/** Tipos por dia da semana, os que as telas criam hoje. */
export const WEEKDAY_KINDS = ['daily', 'weekdays', 'weekly'] as const;
export const isWeekdayKind = (kind: string | undefined) =>
  (WEEKDAY_KINDS as readonly (string | undefined)[]).includes(kind);
export const isFrequencyGoal = (task: Pick<Task, 'recurrence'> | undefined) =>
  task?.recurrence?.kind === 'frequency';

const whole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

export function validateRecurrence(value: TaskRecurrence | null | undefined) {
  if (value == null) return null;
  if (
    typeof value !== 'object' ||
    ![...WEEKDAY_KINDS, 'monthly', 'interval', 'frequency'].includes(value.kind)
  )
    throw new Error('Escolha uma recorrência válida.');
  if (!value.startDate || calendarDate(value.startDate) !== value.startDate)
    throw new Error('Escolha a data inicial da recorrência.');
  if (value.endDate != null && calendarDate(value.endDate) !== value.endDate)
    throw new Error('Escolha uma data válida para o fim da recorrência.');
  const { kind, startDate } = value;
  const end = value.endDate ? { endDate: value.endDate } : {};
  if (kind === 'monthly') {
    // Um dos dois: dia do mês ou dia da semana no mês, nunca ambos.
    const byWeekday = value.weekday !== undefined || value.nth !== undefined;
    if (
      byWeekday
        ? value.monthDay !== undefined ||
          !whole(value.weekday, 0, 6) ||
          ![1, 2, 3, 4, -1].includes(value.nth!)
        : !whole(value.monthDay, 1, 31)
    )
      throw new Error(
        'Escolha um dia do mês, de 1 a 31, ou um dia da semana no mês.',
      );
    if (value.every !== undefined && !whole(value.every, 1, 12))
      throw new Error('Escolha um intervalo de 1 a 12 meses.');
    return {
      kind,
      startDate,
      ...(byWeekday
        ? { weekday: value.weekday, nth: value.nth }
        : { monthDay: value.monthDay }),
      ...end,
      ...((value.every ?? 1) > 1 ? { every: value.every } : {}),
    } as TaskRecurrence;
  }
  if (kind === 'interval') {
    if (!whole(value.everyDays, 1, 366))
      throw new Error('Escolha um intervalo de 1 a 366 dias.');
    return {
      kind,
      startDate,
      ...end,
      everyDays: value.everyDays,
    } as TaskRecurrence;
  }
  if (kind === 'frequency') {
    if (!whole(value.daysPerWeek, 1, 7))
      throw new Error('Escolha uma meta de 1 a 7 dias por semana.');
    return {
      kind,
      startDate,
      ...end,
      daysPerWeek: value.daysPerWeek,
    } as TaskRecurrence;
  }
  const days = value.days ?? [];
  if (
    !Array.isArray(days) ||
    days.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    new Set(days).size !== days.length ||
    (value.kind === 'weekly' && days.length !== 1) ||
    (value.kind === 'weekdays' && days.length === 0)
  )
    throw new Error('Escolha os dias da semana para repetir a missão.');
  return {
    kind: value.kind,
    startDate: value.startDate,
    ...end,
    ...(value.kind === 'daily' ? {} : { days: [...days].sort() }),
  } as TaskRecurrence;
}

/**
 * A regra do que não foi feito, já normalizada. A meta semanal tem a própria
 * regra (conta dias, nada fica para trás), então nunca guarda uma.
 */
export function validateMissedPolicy(
  value: unknown,
  recurrence: TaskRecurrence | null | undefined,
): MissedPolicy | undefined {
  if (value == null) return undefined;
  if (value !== 'expire' && value !== 'keep')
    throw new Error('Escolha o que acontece quando a missão não é feita.');
  return recurrence && recurrence.kind !== 'frequency' ? value : undefined;
}

const dayNumber = (day: string) => Date.parse(`${day}T12:00:00Z`) / 86_400_000;

/** A repetição terminou antes deste dia? O que ficou aberto continua aberto. */
export const recurrenceEnded = (
  rule: TaskRecurrence | null | undefined,
  day: string,
) => !!rule?.endDate && day > rule.endDate;

/** Mensal, intervalo e meta: o dia está no padrão (sem pausas nem exceções)? */
function inPattern(rule: TaskRecurrence, day: string): boolean {
  if (day < rule.startDate) return false;
  if (rule.kind === 'interval')
    return (dayNumber(day) - dayNumber(rule.startDate)) % rule.everyDays! === 0;
  if (rule.kind !== 'monthly') return false;
  const [year, month, date] = day.split('-').map(Number);
  const [startYear, startMonth] = rule.startDate.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const onDay =
    rule.weekday === undefined
      ? date === Math.min(rule.monthDay!, last)
      : new Date(`${day}T12:00:00Z`).getUTCDay() === rule.weekday &&
        (rule.nth === -1 ? date + 7 > last : Math.ceil(date / 7) === rule.nth);
  return (
    onDay &&
    ((year - startYear) * 12 + month - startMonth) % (rule.every ?? 1) === 0
  );
}

/** Quantos dias cobrem um ciclo inteiro; 7 para tudo que é por semana. */
export function cycleSpan(rule: TaskRecurrence | null | undefined): number {
  // Uma semana a mais: "1ª sexta" varia até 6 dias de um mês para o outro.
  if (rule?.kind === 'monthly') return 31 * (rule.every ?? 1) + 7;
  if (rule?.kind === 'interval') return Math.max(7, rule.everyDays ?? 0);
  return 7;
}

/**
 * Dias em que a missão é esperada. Uma meta semanal não espera dia nenhum: só
 * entra nos dias em que foi planejada.
 */
export function scheduledOn(task: Task, day: string): boolean {
  if (task.archived || task.planningPaused || task.skippedDate === day)
    return false;
  if (recurrenceEnded(task.recurrence, day)) return false;
  if (task.recurrence && !isWeekdayKind(task.recurrence.kind))
    // "Fazer hoje" vale antes do início, sem mover a data que ancora o padrão.
    return task.occurrenceOverride === day || inPattern(task.recurrence, day);
  if (task.recurrence) {
    if (day < task.recurrence.startDate) return false;
    return (
      task.occurrenceOverride === day ||
      task.recurrence.kind === 'daily' ||
      !!task.recurrence.days?.includes(new Date(`${day}T12:00:00Z`).getUTCDay())
    );
  }
  if (task.reviewEnabled)
    return task.plannedDate === day || reviewDueDate(task) <= day;
  return task.plannedDate === day;
}

/** Dias que podem ter uma ocorrência; na meta semanal, qualquer um. */
export function occursOn(task: Task, day: string): boolean {
  return (
    scheduledOn(task, day) ||
    (isFrequencyGoal(task) &&
      !task.archived &&
      !task.planningPaused &&
      task.skippedDate !== day &&
      !recurrenceEnded(task.recurrence, day) &&
      day >= task.recurrence!.startDate)
  );
}

export function nextPlannedDate(task: Task, day: string): string | null {
  if (task.archived) return null;
  if (!task.recurrence) {
    const planned =
      task.plannedDate && task.plannedDate > day ? task.plannedDate : null;
    const review =
      task.reviewEnabled && reviewDueDate(task) > day
        ? reviewDueDate(task)
        : null;
    return (
      [planned, review].filter((value): value is string => !!value).sort()[0] ??
      null
    );
  }
  const start =
    day < task.recurrence.startDate
      ? task.recurrence.startDate
      : addCalendarDays(day, 1);
  const span = cycleSpan(task.recurrence);
  for (let offset = 0; offset < span; offset++) {
    const candidate = addCalendarDays(start, offset);
    if (scheduledOn(task, candidate)) return candidate;
  }
  return null;
}

/** "dia 31", "última sexta", "2º sábado". */
function monthlyDay({ monthDay, weekday, nth }: TaskRecurrence): string {
  if (weekday === undefined) return `dia ${monthDay}`;
  const name = WEEKDAYS.find((day) => day.value === weekday)?.label;
  const masculine = weekday === 0 || weekday === 6;
  const order =
    nth === -1
      ? masculine
        ? 'último'
        : 'última'
      : `${nth}${masculine ? 'º' : 'ª'}`;
  return `${order} ${name?.toLocaleLowerCase('pt-BR')}`;
}

export function recurrenceLabel(
  task: Pick<Task, 'recurrence' | 'reviewEnabled'>,
): string {
  if (task.reviewEnabled) return 'Revisão espaçada';
  if (!task.recurrence) return 'Sem repetição';
  const { endDate, ...rule } = task.recurrence;
  if (endDate)
    return `${recurrenceLabel({ recurrence: rule })} · até ${endDate.split('-').reverse().join('/')}`;
  if (task.recurrence.kind === 'daily') return 'Diariamente';
  const { kind, every = 1, everyDays, daysPerWeek } = task.recurrence;
  if (kind === 'monthly')
    return `${every > 1 ? `A cada ${every} meses` : 'Todo mês'} · ${monthlyDay(task.recurrence)}`;
  if (kind === 'interval')
    return everyDays === 1 ? 'Diariamente' : `A cada ${everyDays} dias`;
  if (kind === 'frequency')
    return `${daysPerWeek} ${daysPerWeek === 1 ? 'dia' : 'dias'} por semana`;
  return `${task.recurrence.kind === 'weekly' ? 'Semanal · ' : ''}${WEEKDAYS.filter(
    (day) => task.recurrence?.days?.includes(day.value),
  )
    .map((day) => day.short)
    .join(' · ')}`;
}

/** Human-readable routine schedule; the persisted weekday plan remains unchanged. */
export function routineRecurrenceLabel(days: number[]): string {
  if (days.length === 7) return 'Diariamente';
  const labels = WEEKDAYS.filter((day) => days.includes(day.value))
    .map((day) => day.short)
    .join(' · ');
  return days.length === 1
    ? `Semanal · ${labels}`
    : labels || 'Escolha os dias da rotina';
}
