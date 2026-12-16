import type { Task } from './db';
import type { ExecutionRecord, Occurrence } from './productivityTypes';
import { DEFAULT_MINUTES } from './dayOrder';
import { fraction } from './productivityRules';
import { minutesLabel } from './capture';
import { staleDays } from './dayRow';

/**
 * A carga de um dia (Fase 3, lote A): o único cálculo usado por Hoje, Semana,
 * seletores de dia, projetos e objetivos. Recebe as linhas do dia já montadas
 * (`todayView(...).planned` para hoje, `weekView` para os outros).
 */
export type LoadPart = { count: number; minutes: number };
export type DayLoad = {
  count: number;
  doneCount: number;
  /** Tudo o que foi planejado para o dia, feito ou não. */
  total: number;
  /** O que ainda falta fazer; atividade parcial conta só o resto. */
  pending: number;
  /** Estimativa do que já foi feito (`total - pending`). */
  done: number;
  /** Tempo registrado de verdade no dia, nas atividades dele. */
  recorded: number;
  /** Atividades sem duração, que contam {@link DEFAULT_MINUTES} min. */
  noDuration: number;
  /** Cada atividade entra em uma parte só, nesta ordem de prioridade. */
  routines: LoadPart;
  projects: LoadPart;
  single: LoadPart;
  /** Paradas há 14 dias ou mais: aparecem no Hoje, mas fora da conta. */
  stalled: number;
};

type Estimated = { estimatedMinutes?: number | null };
export const hasDuration = (row: Estimated) =>
  !!row.estimatedMinutes && row.estimatedMinutes > 0;
/** Duração que conta no plano: a estimada ou os 15 min provisórios. */
export const plannedMinutes = (row: Estimated) =>
  hasDuration(row) ? row.estimatedMinutes! : DEFAULT_MINUTES;
/** O que falta da atividade, pela parte já feita. */
export const remainingMinutes = (
  row: Pick<
    Occurrence,
    'estimatedMinutes' | 'status' | 'tracking' | 'steps' | 'value'
  >,
) =>
  row.status === 'completed'
    ? 0
    : Math.ceil(plannedMinutes(row) * (1 - fraction(row)));

/** Linhas que o Hoje mostra em "Paradas há mais tempo". */
export function stalledRows(
  rows: Occurrence[],
  tasks: Task[],
  today: string,
  occurrences: Occurrence[],
  records: ExecutionRecord[],
): Set<string> {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return new Set(
    rows
      .filter((row) => {
        const task = byId.get(row.taskId);
        return (
          row.status !== 'completed' &&
          !!task &&
          staleDays(task, today, occurrences, records) !== null
        );
      })
      .map((row) => row.id),
  );
}

const part = (): LoadPart => ({ count: 0, minutes: 0 });

export function dayLoad(
  rows: Occurrence[],
  options: {
    tasks: Task[];
    date: string;
    stalled?: ReadonlySet<string>;
    records?: ExecutionRecord[];
  },
): DayLoad {
  const repeats = new Set(
    options.tasks.filter((task) => task.recurrence).map((task) => task.id),
  );
  const unique = [...new Map(rows.map((row) => [row.id, row])).values()];
  const counted = unique.filter((row) => !options.stalled?.has(row.id));
  const load: DayLoad = {
    count: counted.length,
    doneCount: 0,
    total: 0,
    pending: 0,
    done: 0,
    recorded: 0,
    noDuration: 0,
    routines: part(),
    projects: part(),
    single: part(),
    stalled: unique.length - counted.length,
  };
  for (const row of counted) {
    const minutes = plannedMinutes(row);
    const group =
      row.routineId || repeats.has(row.taskId)
        ? load.routines
        : row.projectId
          ? load.projects
          : load.single;
    group.count += 1;
    group.minutes += minutes;
    load.total += minutes;
    load.pending += remainingMinutes(row);
    if (row.status === 'completed') load.doneCount += 1;
    if (!hasDuration(row)) load.noDuration += 1;
  }
  load.done = load.total - load.pending;
  if (options.records) {
    const ids = new Set(unique.map((row) => row.id));
    load.recorded = Math.max(
      0,
      Math.round(
        options.records
          .filter(
            (record) =>
              record.localDate === options.date && ids.has(record.occurrenceId),
          )
          .reduce((sum, record) => sum + (record.minutes ?? 0), 0),
      ),
    );
  }
  return load;
}

/**
 * O que falta num conjunto de missões avulsas (um projeto), com a parte que já
 * tem dia de hoje em diante ou progresso aberto. Cada missão entra uma vez.
 */
export function remainingWork(tasks: Task[], occurrences: Occurrence[]) {
  const open = new Map(
    occurrences
      .filter((row) => !row.supersededBy && row.status !== 'completed')
      .map((row) => [row.taskId, row]),
  );
  const work = { count: 0, minutes: 0, planned: 0, noDuration: 0 };
  for (const task of tasks) {
    const row = open.get(task.id!);
    const minutes =
      row && row.value > 0 ? remainingMinutes(row) : plannedMinutes(task);
    const day = row && row.value > 0 ? row.plannedDate : task.plannedDate;
    work.count += 1;
    work.minutes += minutes;
    // Dia já passado segue no Hoje: continua sendo plano.
    if (day && !task.someday) work.planned += minutes;
    if (!hasDuration(row?.value ? row : task)) work.noDuration += 1;
  }
  return work;
}

/** "3h10 planejadas", "40 min planejados". */
export const plannedLabel = (minutes: number) =>
  `${minutesLabel(minutes)} ${minutes < 60 ? (minutes === 1 ? 'planejado' : 'planejados') : 'planejadas'}`;

/** "2 sem duração (contam 15 min)"; '' quando todas têm. */
export const noDurationLabel = (count: number) =>
  count
    ? `${count} sem duração (${count === 1 ? 'conta' : 'contam'} ${DEFAULT_MINUTES} min)`
    : '';
