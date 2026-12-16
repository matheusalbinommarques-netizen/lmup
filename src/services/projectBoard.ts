import type { HeroProject, Task } from './db';
import type { Occurrence } from './productivityTypes';
import type { DayPlan } from './dayLoads';
import { addCalendarDays, calendarDate } from './calendar';
import { hasDuration, plannedMinutes, remainingMinutes } from './dayLoad';
import {
  evolutionProjects,
  type EvolutionInput,
  type EvolutionProject,
} from './evolution';
import {
  finiteActivities,
  isActivityDone,
  isContinuousContribution,
  isOpenProject,
  sortProjects,
  isWaiting,
  milestonesOf,
  type Milestone,
} from './projectRules';

/**
 * A central de projetos (Fase 4, lote 4A; §8.6.2): leitura pura que põe os
 * projetos lado a lado. Prioridade, prazo, esforço, estado e progresso ficam
 * separados, e nada aqui reordena, grava ou dá nota.
 */

/** Dias lidos com o plano real (12 semanas). Depois, repete o padrão das 4 últimas. */
export const HORIZON_DAYS = 84;
export const WEEK_DAYS = 7;
const PATTERN_DAYS = 28;
/** Além de dois anos a comparação com o tempo livre seria um palpite. */
export const MAX_DAYS = 730;

export type ProjectEffort = {
  /** Tudo o que falta: atividades abertas e o que ainda não foi detalhado. */
  total: number;
  /** Atividades abertas. */
  count: number;
  listed: number;
  /** Estimado pela pessoa além das atividades, já sem o que foi detalhado. */
  extra: number;
  /** Parte da estimativa que virou atividade depois dela. */
  detailed: number;
  /** Com dia, de hoje até o sexto dia seguinte. */
  week: number;
  /** Com dia, em qualquer data. */
  scheduled: number;
  /** Sem dia, incluindo o que falta detalhar. */
  undated: number;
  /** Com dia depois do prazo do projeto. */
  afterDeadline: number;
  noDuration: number;
};

export type FitState =
  | 'none'
  | 'past'
  | 'clear'
  | 'no-effort'
  | 'no-capacity'
  | 'far'
  | 'fits'
  | 'reserve'
  | 'short';
export type ProjectFit = {
  state: FitState;
  /** Dias de hoje até o prazo, contando os dois. */
  days: number;
  /** O que precisa de outro lugar até o prazo: sem dia, depois dele ou em dia cheio. */
  need: number;
  /** Parte do que tem dia, mas passa do tempo desse dia. */
  displaced: number;
  /** Os dias em que isso acontece. */
  crowded: string[];
  /** Margem que o plano atual já ocupa com este projeto. */
  planReserve: number;
  /** Atividades que não cabem inteiras em nenhum dia livre até o prazo. */
  split: number;
  /** O tempo guardado para os de cima inclui atividades sem duração. */
  unsureAbove: boolean;
  /** Com dia num dia sem tempo informado: não dá para conferir. */
  unchecked: number;
  /** Falta duração ou tempo de algum dia, e isso pode mudar a resposta. */
  provisional: boolean;
  /** Tempo livre até o prazo, depois do que já está planejado. */
  free: number;
  /** Parte desse tempo guardada para projetos acima na ordem. */
  above: number;
  /** O que sobra depois de caber. */
  spare: number;
  /** Reserva usada para o que ainda precisa de lugar. */
  reserve: number;
  /** O que não coube. */
  missing: number;
  /** Ritmo necessário até o prazo, por semana (sem tempo informado). */
  perWeek: number;
  /** Prazo além dos dias lidos: a conta usa a média das últimas semanas. */
  approximate: boolean;
  /** Há dias sem tempo informado no período; eles contam como zero. */
  unknownDays: boolean;
};

export type ProjectStages = {
  done: number;
  total: number;
  /** Etapa da próxima ação ou a primeira ainda aberta. */
  current: { title: string; position: number } | null;
};

export type BoardProject = {
  project: HeroProject;
  id: number;
  /** Lugar na ordem dos ativos, de 1 em diante. */
  position: number;
  deadline: string | null;
  areaName: string;
  next: EvolutionProject['next'];
  when: EvolutionProject['when'];
  /** Por que não há próxima ação. */
  noNext: 'empty' | 'done' | 'routines' | 'someday' | 'waiting' | null;
  /** O que espera algo de fora, a conferir primeiro. */
  waiting: { taskId: number; for: string; until: string | null }[];
  /** O próximo marco com data e ainda aberto. */
  milestone: Milestone | null;
  staleDays: number | null;
  started: boolean;
  activities: { done: number; total: number; routines: number };
  stages: ProjectStages;
  effort: ProjectEffort;
  items: Item[];
  fit: ProjectFit;
};

export type BoardSummary = {
  effort: Pick<
    ProjectEffort,
    'total' | 'extra' | 'week' | 'undated' | 'noDuration'
  >;
  /** Tempo da semana; null quando nenhum dos sete dias foi informado. */
  week: { available: number; left: number; unknownDays: number } | null;
  short: { id: number; name: string; missing: number; provisional: boolean }[];
};

export type ProjectBoard = {
  active: BoardProject[];
  paused: BoardProject[];
  summary: BoardSummary;
};

const safeDate = (value: unknown) => {
  try {
    return calendarDate(value as Date | string | null) ?? null;
  } catch {
    return null;
  }
};
const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) /
      86_400_000,
  );

/**
 * O que a pessoa estimou além das atividades listadas. Atividade criada depois
 * da estimativa já era parte dela: desconta, para não contar duas vezes. A
 * arquivada continua descontada, senão desistir de uma atividade devolveria as
 * horas dela como trabalho por detalhar. Se a atividade era trabalho a mais, a
 * pessoa ajusta a estimativa, e a conta recomeça dali.
 */
export function extraEffort(project: HeroProject, tasks: Task[]) {
  const estimate = project.effortLeft;
  if (!estimate || !(estimate.extra > 0)) return { extra: 0, detailed: 0 };
  const since = Date.parse(estimate.at);
  const detailed = tasks
    .filter(
      (task) =>
        !isContinuousContribution(task) &&
        new Date(task.createdAt).getTime() > since,
    )
    .reduce((sum, task) => sum + plannedMinutes(task), 0);
  return { extra: Math.max(0, estimate.extra - detailed), detailed };
}

/** Uma atividade aberta do projeto e o dia em que está, se tiver. */
export type Item = {
  minutes: number;
  day: string | null;
  taskId?: number;
};
type Placed = { date: string; minutes: number };
/** Onde cada atividade está no plano; cada uma entra num dia só. */
function placements(plans: DayPlan[]) {
  const byTask = new Map<number, Placed>();
  for (const plan of plans)
    for (const row of plan.rows)
      if (!byTask.has(row.taskId))
        byTask.set(row.taskId, {
          date: plan.date,
          minutes: remainingMinutes(row),
        });
  return byTask;
}

function effortOf(
  project: HeroProject,
  tasks: Task[],
  placed: Map<number, Placed>,
  open: Map<number, Occurrence>,
  range: { weekEnd: string; end: string },
  deadline: string | null,
): { effort: ProjectEffort; items: Item[] } {
  const items: Item[] = [];
  const effort: ProjectEffort = {
    total: 0,
    count: 0,
    listed: 0,
    ...extraEffort(project, tasks),
    week: 0,
    scheduled: 0,
    undated: 0,
    afterDeadline: 0,
    noDuration: 0,
  };
  for (const task of finiteActivities(tasks)) {
    if (isActivityDone(task)) continue;
    const row = open.get(task.id!);
    const plan = placed.get(task.id!);
    const minutes =
      plan?.minutes ??
      (row && row.value > 0 ? remainingMinutes(row) : plannedMinutes(task));
    const day =
      plan?.date ??
      // Marcada para depois dos dias lidos.
      (!task.someday && task.plannedDate && task.plannedDate > range.end
        ? task.plannedDate
        : null);
    items.push({ minutes, day, taskId: task.id! });
    effort.count += 1;
    effort.listed += minutes;
    if (!hasDuration(row && row.value > 0 ? row : task)) effort.noDuration += 1;
    if (!day) effort.undated += minutes;
    else {
      effort.scheduled += minutes;
      if (day <= range.weekEnd) effort.week += minutes;
      if (deadline && day > deadline) effort.afterDeadline += minutes;
    }
  }
  effort.undated += effort.extra;
  effort.total = effort.listed + effort.extra;
  return { effort, items };
}

/**
 * Tempo livre de cada dia, até `days`. Até o horizonte é o que sobra do plano
 * real; depois repete o mesmo dia da semana das últimas quatro semanas.
 */
function freeDays(plans: DayPlan[], days: number) {
  const left: number[] = [],
    reserve: number[] = [],
    unknown: boolean[] = [];
  for (let index = 0; index < days; index++) {
    const plan = plans[index];
    if (plan) {
      left.push(plan.fit.left);
      reserve.push(Math.max(0, plan.fit.reserve - plan.fit.usedReserve));
      unknown.push(plan.fit.available === null);
      continue;
    }
    const same: number[] = [];
    for (
      let back = index - 7;
      back >= 0 && same.length < PATTERN_DAYS / 7;
      back -= 7
    )
      if (back < plans.length && back >= plans.length - PATTERN_DAYS)
        same.push(back);
    const mean = (values: number[]) =>
      same.length
        ? same.reduce((sum, at) => sum + values[at], 0) / same.length
        : 0;
    left.push(mean(left));
    reserve.push(mean(reserve));
    unknown.push(same.length ? same.every((at) => unknown[at]) : true);
  }
  return { left, reserve, unknown };
}

const sum = (values: number[], to: number) =>
  values.slice(0, to).reduce((total, value) => total + value, 0);

/** Reserva `minutes` do fim para o começo; devolve o que não coube. */
function take(pool: number[], to: number, minutes: number) {
  let rest = minutes;
  for (let index = to - 1; index >= 0 && rest > 0; index--) {
    const used = Math.min(pool[index], rest);
    pool[index] -= used;
    rest -= used;
  }
  return rest;
}

const emptyFit = (state: FitState, days = 0): ProjectFit => ({
  state,
  days,
  need: 0,
  displaced: 0,
  crowded: [],
  planReserve: 0,
  split: 0,
  unsureAbove: false,
  unchecked: 0,
  provisional: false,
  free: 0,
  above: 0,
  spare: 0,
  reserve: 0,
  missing: 0,
  perWeek: 0,
  approximate: false,
  unknownDays: false,
});

type FitRow = {
  effort: ProjectEffort;
  deadline: string | null;
  items: Item[];
};
/** O que cada projeto tem em dias que passam do tempo, por dia. */
type Pressure = { over: number; reserve: number; unknown: boolean };

/**
 * Quem cede num dia cheio: o projeto mais abaixo na ordem da pessoa. Só conta o
 * trabalho de projeto; o que as rotinas e avulsas passam sozinhas não é dele.
 */
function pressures(
  rows: FitRow[],
  days: { date: string; over: number; usedReserve: number; unknown: boolean }[],
): Map<string, Pressure>[] {
  const found = rows.map(() => new Map<string, Pressure>());
  for (const day of days) {
    let { over, usedReserve } = day;
    if (!over && !usedReserve && !day.unknown) continue;
    for (let index = rows.length - 1; index >= 0; index--) {
      const minutes = rows[index].items
        .filter((item) => item.day === day.date)
        .reduce((total, item) => total + item.minutes, 0);
      if (!minutes) continue;
      const out = Math.min(minutes, over);
      const margin = Math.min(minutes - out, usedReserve);
      over -= out;
      usedReserve -= margin;
      found[index].set(day.date, {
        over: out,
        reserve: margin,
        unknown: day.unknown,
      });
    }
  }
  return found;
}

/** Quantas não entram inteiras em nenhum dia, das maiores para as menores. */
function wontFitWhole(minutes: number[], room: number[]) {
  const free = [...room];
  let left = 0;
  for (const size of [...minutes].sort((a, b) => b - a)) {
    const at = free.findIndex((value) => value >= size);
    if (at < 0) left += 1;
    else free[at] -= size;
  }
  return left;
}

/**
 * "Cabe?" na ordem da pessoa, em duas perguntas. O plano atual: o que tem dia
 * cabe no tempo desse dia? E, se a pessoa replanejar: o que precisa de outro
 * lugar cabe no tempo livre até o prazo? Nada é remarcado aqui.
 * Cada projeto com prazo guarda o tempo mais perto do próprio prazo, e o
 * seguinte usa o que sobrou: o mesmo tempo nunca serve a dois, e quem tem prazo
 * mais curto só falta se realmente não houver espaço. Sem prazo, não guarda.
 * `others` são as atividades de fora dos projetos ativos com dia depois dos
 * dias lidos: elas também ocupam o tempo repetido.
 */
export function fitProjects(
  rows: FitRow[],
  plans: DayPlan[],
  today: string,
  others: Item[] = [],
): ProjectFit[] {
  const spans = rows.map((row) =>
    row.deadline ? daysBetween(today, row.deadline) + 1 : 0,
  );
  const { left, reserve, unknown } = freeDays(
    plans,
    Math.max(0, ...spans.map((days) => Math.min(MAX_DAYS, days))),
  );
  const days = plans.map((plan) => ({
    date: plan.date,
    over: plan.fit.over,
    usedReserve: plan.fit.usedReserve,
    unknown: plan.fit.available === null,
  }));
  // Depois dos dias lidos, o que já tem dia ocupa o tempo repetido do seu dia.
  const later = new Map<number, number>();
  for (const item of [...rows.flatMap((row) => row.items), ...others]) {
    const at = item.day ? daysBetween(today, item.day) : -1;
    if (at >= plans.length && at < left.length)
      later.set(at, (later.get(at) ?? 0) + item.minutes);
  }
  for (const [at, minutes] of later) {
    const open = Math.min(left[at], minutes);
    const usedReserve = Math.min(reserve[at], minutes - open);
    left[at] -= open;
    reserve[at] -= usedReserve;
    days.push({
      date: addCalendarDays(today, at),
      over: unknown[at] ? 0 : minutes - open - usedReserve,
      usedReserve,
      unknown: unknown[at],
    });
  }
  const pressure = pressures(rows, days);
  const original = [...left];
  // Minutos convencionais (atividades sem duração) já guardados para os de cima.
  let guessed = 0;
  return rows.map(({ effort, deadline, items }, index) => {
    const days = spans[index];
    if (!deadline) return emptyFit('none');
    if (days <= 0) return emptyFit(effort.total ? 'past' : 'clear', days);
    if (!effort.total) return emptyFit('clear', days);
    // Só há atividades sem duração e nenhuma estimativa: não há o que somar.
    if (!effort.extra && effort.noDuration === effort.count)
      return emptyFit('no-effort', days);
    const tight = [...pressure[index]].filter(([date]) => date <= deadline);
    const part = (key: 'over' | 'reserve') =>
      tight.reduce((total, [, row]) => total + row[key], 0);
    const displaced = Math.round(part('over'));
    const unchecked = items
      .filter((item) =>
        tight.some(([at, row]) => row.unknown && at === item.day),
      )
      .reduce((total, item) => total + item.minutes, 0);
    const need = effort.undated + effort.afterDeadline + displaced;
    const period = unknown.slice(0, days);
    const common = {
      ...emptyFit('none', days),
      need,
      displaced,
      crowded: tight
        .filter(([, row]) => row.over >= 1)
        .map(([date]) => date)
        .sort(),
      planReserve: Math.round(part('reserve')),
      unchecked,
      perWeek: Math.ceil(effort.total / Math.max(1, days / 7) / 5) * 5,
      approximate: days > plans.length,
      unknownDays: period.some(Boolean),
    };
    if (period.every(Boolean)) return { ...common, state: 'no-capacity' };
    if (days > MAX_DAYS) return { ...common, state: 'far' };
    const free = Math.round(sum(original, days));
    const before = sum(left, days);
    // O que teria de mudar de dia inteiro, para saber se algo só cabe dividido.
    const moving = items
      .filter((item) => !item.day || item.day > deadline)
      .map((item) => item.minutes);
    for (const [date, row] of tight) {
      if (row.over < 1) continue;
      const here = items
        .filter((item) => item.day === date)
        .map((item) => item.minutes)
        .sort((a, b) => a - b);
      const one = here.find((minutes) => minutes >= row.over);
      moving.push(...(one ? [one] : here));
    }
    const split = wontFitWhole(
      moving,
      left.slice(0, days).map((value, at) => value + reserve[at]),
    );
    const afterLeft = take(left, days, need);
    const missing = afterLeft ? take(reserve, days, afterLeft) : 0;
    const above = Math.max(0, free - Math.round(before));
    const own = effort.noDuration * plannedMinutes({});
    const unsureAbove = above > 0 && guessed > 0;
    const provisional =
      missing >= 1
        ? common.unknownDays || missing <= own + (above ? guessed : 0)
        : own > 0 || unchecked > 0 || unsureAbove;
    guessed += own;
    return {
      ...common,
      state:
        missing >= 1
          ? 'short'
          : afterLeft >= 1 || common.planReserve
            ? 'reserve'
            : 'fits',
      split,
      unsureAbove,
      provisional,
      free,
      above,
      spare: Math.round(sum(left, days)),
      reserve: Math.round(afterLeft - missing),
      missing: Math.ceil(missing),
    };
  });
}

function stagesOf(
  project: HeroProject,
  finite: Task[],
  nextId: number | undefined,
): ProjectStages {
  const stages = project.stages ?? [];
  const state = stages.map((stage) => {
    const rows = finite.filter((task) => task.projectStageId === stage.id);
    return {
      done: rows.length > 0 && rows.every(isActivityDone),
      next: rows.some((task) => task.id === nextId),
    };
  });
  const byNext = state.findIndex((stage) => stage.next);
  const at = byNext >= 0 ? byNext : state.findIndex((stage) => !stage.done);
  return {
    done: state.filter((stage) => stage.done).length,
    total: stages.length,
    current: at < 0 ? null : { title: stages[at].title, position: at + 1 },
  };
}

export function projectBoard(
  input: EvolutionInput,
  plans: DayPlan[],
  today: string,
): ProjectBoard {
  const reads = new Map(
    evolutionProjects(input, today, undefined, isOpenProject).map((row) => [
      row.id,
      row,
    ]),
  );
  const placed = placements(plans);
  const open = new Map(
    (input.occurrences ?? [])
      .filter((row) => !row.supersededBy && row.status !== 'completed')
      .map((row) => [row.taskId, row]),
  );
  const range = {
    weekEnd: addCalendarDays(today, WEEK_DAYS - 1),
    end: plans.at(-1)?.date ?? today,
  };
  const rows = sortProjects(input.projects)
    .filter((project) => reads.has(project.id!))
    .map((project) => {
      const read = reads.get(project.id!)!;
      const tasks = input.tasks.filter((task) => task.projectId === project.id);
      const finite = finiteActivities(tasks);
      const deadline = safeDate(project.targetDate);
      const openTasks = finite.filter((task) => !isActivityDone(task));
      return {
        project,
        id: project.id!,
        position: 0,
        deadline,
        areaName: read.areaName,
        next: read.next,
        when: read.when,
        noNext: read.next
          ? null
          : openTasks.length
            ? openTasks.some(isWaiting)
              ? ('waiting' as const)
              : ('someday' as const)
            : read.total
              ? ('done' as const)
              : read.routines
                ? ('routines' as const)
                : ('empty' as const),
        waiting: openTasks
          .filter(isWaiting)
          .map((task) => ({
            taskId: task.id!,
            for: task.waiting!.for,
            until: task.waiting!.until ?? null,
          }))
          .sort((a, b) => (a.until ?? '9').localeCompare(b.until ?? '9')),
        milestone:
          milestonesOf(project, tasks)
            .filter((mark) => mark.date && !mark.done)
            .sort((a, b) => a.date!.localeCompare(b.date!))[0] ?? null,
        staleDays: read.staleDays,
        started:
          read.done > 0 ||
          openTasks.some(
            (task) =>
              ['active', 'paused'].includes(task.executionState ?? '') ||
              (open.get(task.id!)?.value ?? 0) > 0,
          ),
        activities: {
          done: read.done,
          total: read.total,
          routines: read.routines,
        },
        stages: stagesOf(project, finite, read.next?.taskId),
        ...effortOf(project, tasks, placed, open, range, deadline),
        fit: emptyFit('none'),
      };
    });
  const active = rows.filter((row) => row.project.status !== 'pausado');
  const ids = new Set(active.map((row) => row.id));
  const others = finiteActivities(input.tasks)
    .filter(
      (task) =>
        !ids.has(task.projectId ?? 0) &&
        !isActivityDone(task) &&
        !task.someday &&
        !!task.plannedDate &&
        task.plannedDate > range.end,
    )
    .map((task) => ({ minutes: plannedMinutes(task), day: task.plannedDate! }));
  fitProjects(active, plans, today, others).forEach((fit, index) => {
    active[index].fit = fit;
    active[index].position = index + 1;
  });
  const week = plans.slice(0, WEEK_DAYS);
  const known = week.filter((plan) => plan.fit.available !== null);
  const total = (key: 'total' | 'extra' | 'week' | 'undated' | 'noDuration') =>
    active.reduce((value, row) => value + row.effort[key], 0);
  return {
    active,
    paused: rows.filter((row) => row.project.status === 'pausado'),
    summary: {
      effort: {
        total: total('total'),
        extra: total('extra'),
        week: total('week'),
        undated: total('undated'),
        noDuration: total('noDuration'),
      },
      week: known.length
        ? {
            available: known.reduce(
              (value, plan) => value + (plan.fit.available ?? 0),
              0,
            ),
            left: known.reduce((value, plan) => value + plan.fit.left, 0),
            unknownDays: week.length - known.length,
          }
        : null,
      short: active
        .filter((row) => row.fit.state === 'short')
        .map((row) => ({
          id: row.id,
          name: row.project.name,
          missing: row.fit.missing,
          provisional: row.fit.provisional,
        })),
    },
  };
}
