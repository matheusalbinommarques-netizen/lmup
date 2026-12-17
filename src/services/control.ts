import type { ActivityEvent, HeroProject } from './db';
import type { ExecutionRecord, Occurrence } from './productivityTypes';
import { addCalendarDays, calendarDate, formatCalendar } from './calendar';
import { minutesLabel } from './capture';
import { countedCompletions } from './evolution';
import { wheelView, type WheelInput } from './lifeWheelService';
import {
  finiteActivities,
  isActiveProject,
  isActivityDone,
  sortProjects,
} from './projectRules';
import {
  assessmentLabel,
  objectiveView,
  type Objective,
  type ObjectiveInput,
} from '$lib/objectives/objectives';

/**
 * Indicadores (Fase 5, lote 5C). Leitura pura e igual nas três camadas:
 * esforço, progresso e resultado em colunas separadas, por objetivo, projeto
 * e foco, e o tempo por área dizendo o que foi medido e o que é estimado.
 * Sem nota, sem relação de causa e sem proporção ideal entre áreas.
 */

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export type ControlInput = Omit<WheelInput, 'occurrences'> &
  ObjectiveInput & { projects: HeroProject[]; objectives: Objective[] };

export type Effort = {
  completions: number;
  /** Minutos de cronômetro ou informados ao executar. */
  measured: number;
  /** Duração prevista do que foi concluído sem tempo medido. */
  estimated: number;
  /** Concluídas sem tempo medido nem duração. */
  unknown: number;
  /** Dias com alguma conclusão ou execução. */
  days: number;
};

const day = (value: unknown) => {
  try {
    return calendarDate(value as Date | string) ?? null;
  } catch {
    return null;
  }
};
const short = (date: string) => formatCalendar(date).slice(0, 5);
const count = (value: number, one: string, many: string) =>
  `${value} ${value === 1 ? one : many}`;

/** O que aconteceu no período, com a área e o projeto de cada registro. */
function activity(input: ControlInput, from: string, to: string) {
  const within = (date: string) => date >= from && date <= to;
  const taskOf = new Map(input.tasks.map((task) => [task.id, task]));
  const rowOf = new Map(input.occurrences.map((row) => [row.id, row]));
  const timed = new Set(
    input.executionRecords
      .filter((record) => !record.correction && (record.minutes ?? 0) > 0)
      .map((record) => record.occurrenceId),
  );
  return {
    done: countedCompletions(input)
      .filter((event) => within(event.date))
      .map((event: ActivityEvent) => {
        const task = taskOf.get(event.taskId);
        const row = event.occurrenceId
          ? rowOf.get(event.occurrenceId)
          : undefined;
        const measured = !!event.occurrenceId && timed.has(event.occurrenceId);
        return {
          date: event.date,
          area: event.areaId ?? task?.areaId ?? 0,
          project: task?.projectId ?? event.projectId ?? null,
          measured,
          estimate: measured
            ? 0
            : (row?.estimatedMinutes ?? task?.estimatedMinutes ?? 0),
        };
      }),
    records: input.executionRecords
      .filter((record) => !record.correction && within(record.localDate))
      .flatMap((record: ExecutionRecord) => {
        const row: Occurrence | undefined = rowOf.get(record.occurrenceId);
        if (!row) return [];
        const task = taskOf.get(row.taskId);
        return {
          date: record.localDate,
          area: row.areaId ?? task?.areaId ?? 0,
          project: task?.projectId ?? row.projectId ?? null,
          minutes: Math.max(0, record.minutes ?? 0),
        };
      }),
  };
}
type Activity = ReturnType<typeof activity>;

function effortOf(
  { done, records }: Activity,
  match: (row: { area: number; project: number | null }) => boolean = () =>
    true,
): Effort {
  const mine = done.filter(match);
  const timed = records.filter(match);
  return {
    completions: mine.length,
    measured: Math.round(timed.reduce((sum, row) => sum + row.minutes, 0)),
    estimated: Math.round(mine.reduce((sum, row) => sum + row.estimate, 0)),
    unknown: mine.filter((row) => !row.measured && !row.estimate).length,
    days: new Set([...mine, ...timed].map((row) => row.date)).size,
  };
}

/** "37 min medidos", "3h20 medidas": concorda com minuto ou hora. */
const timeText = (minutes: number, kind: 'medid' | 'estimad') =>
  `${minutesLabel(minutes)} ${kind}${minutes < 60 ? 'o' : 'a'}${minutes === 1 || minutes === 60 ? '' : 's'}`;

/** "12 conclusões · 3h20 medidas". Só o tempo medido entra aqui. */
export function effortText(effort: {
  completions: number;
  measured: number;
}): string {
  if (!effort.completions && !effort.measured) return 'Nada registrado';
  return [
    count(effort.completions, 'conclusão', 'conclusões'),
    effort.measured ? timeText(effort.measured, 'medid') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Uma linha do quadro: as três colunas nunca se misturam. */
export type ControlRow = {
  key: string;
  name: string;
  href: string;
  note: string | null;
  effort: string;
  progress: string;
  result: string;
};

const finiteText = (done: number, total: number) =>
  total
    ? `${done} de ${count(total, 'missão', 'missões')}`
    : 'Sem missão com fim';

function objectiveRows(
  input: ControlInput,
  today: string,
  period: number,
): ControlRow[] {
  return input.objectives
    .filter((objective) => objective.status === 'ativo')
    .map((objective) => {
      const view = objectiveView(objective, input, today, period);
      const missions = view.progress.projects.reduce(
        (sum, project) => ({
          done: sum.done + project.missions.done,
          total: sum.total + project.missions.total,
        }),
        { done: 0, total: 0 },
      );
      const single = view.progress.tasks.filter(
        (task) => !task.repeats && !task.archived,
      );
      missions.done += single.filter((task) => task.done).length;
      missions.total += single.length;
      const routines = view.progress.routines.reduce(
        (sum, routine) => ({
          done: sum.done + routine.done,
          total: sum.total + routine.opportunities,
        }),
        { done: 0, total: 0 },
      );
      const { latest, indicator, value } = view.result;
      const measured =
        indicator?.kind === 'quantitativo' && value !== null
          ? `${value.toLocaleString('pt-BR')} ${indicator.unit}`.trim() +
            (indicator.target != null
              ? ` (quer chegar a ${indicator.target.toLocaleString('pt-BR')})`
              : '')
          : '';
      return {
        key: objective.id,
        name: objective.name,
        href: `/evolucao?objetivo=${encodeURIComponent(objective.id)}`,
        note: null,
        effort: effortText({
          completions: view.effort.completions,
          measured: Math.round(view.effort.minutes),
        }),
        progress: !view.hasLinks
          ? 'Nada ligado a ele ainda'
          : [
              missions.total ? finiteText(missions.done, missions.total) : '',
              routines.total
                ? `rotinas em ${routines.done} de ${routines.total} vezes (4 semanas)`
                : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Só repetições, sem ponto de chegada',
        result:
          [
            measured,
            latest
              ? `${assessmentLabel(latest.assessment)} em ${short(latest.date)}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Sem avaliação ainda',
      };
    });
}

function projectResult(project: HeroProject): string | null {
  const outcome = project.outcome;
  if (project.status === 'arquivado')
    return outcome?.kind === 'dropped'
      ? `Deixado de lado em ${short(day(outcome.at) ?? '')}`
      : null;
  if (project.status !== 'concluido') return null;
  if (outcome?.result?.trim()) return outcome.result.trim();
  const closed = day(project.closedAt ?? outcome?.at);
  return closed ? `Concluído em ${short(closed)}` : 'Concluído';
}

function projectRows(
  input: ControlInput,
  done: Activity,
  from: string,
  today: string,
): ControlRow[] {
  const ended = (project: HeroProject) => {
    if (!['concluido', 'arquivado'].includes(project.status)) return false;
    const at = day(project.closedAt ?? project.outcome?.at);
    return !!at && at >= from && at <= today;
  };
  // Os ativos primeiro, na ordem da pessoa; depois pausados e encerrados.
  const sorted = sortProjects(input.projects);
  return [
    ...sorted.filter(isActiveProject),
    ...sorted.filter((project) => !isActiveProject(project)),
  ].flatMap((project) => {
    if (project.id === undefined) return [];
    const effort = effortOf(done, (row) => row.project === project.id);
    if (
      !isActiveProject(project) &&
      !ended(project) &&
      !(project.status === 'pausado' && effort.completions)
    )
      return [];
    const finite = finiteActivities(
      input.tasks.filter(
        (task) => task.projectId === project.id && !task.archived,
      ),
    );
    return {
      key: String(project.id),
      name: project.name,
      href: `/projetos/${project.id}`,
      note: project.status === 'pausado' ? 'pausado' : null,
      effort: effortText(effort),
      progress: finiteText(finite.filter(isActivityDone).length, finite.length),
      result: projectResult(project) ?? 'Em aberto',
    };
  });
}

function focusRows(
  input: ControlInput,
  done: Activity,
  today: string,
): ControlRow[] {
  return wheelView(input, today)
    .filter((domain) => domain.focus)
    .map((domain) => {
      const areas = new Set(domain.areas.map((area) => area.id));
      const effort = effortOf(done, (row) => areas.has(row.area));
      const projects = input.projects.filter(
        (project) =>
          isActiveProject(project) &&
          project.areaId != null &&
          areas.has(project.areaId),
      );
      const finite = finiteActivities(
        input.tasks.filter(
          (task) =>
            !task.archived &&
            projects.some((project) => project.id === task.projectId),
        ),
      );
      const rated = day(domain.ratedAt);
      return {
        key: domain.key,
        name: domain.label,
        href: '/roda',
        note: null,
        effort: effort.days
          ? `${effortText(effort)} · em ${count(effort.days, 'dia', 'dias')}`
          : effortText(effort),
        progress: projects.length
          ? `${finiteText(finite.filter(isActivityDone).length, finite.length)} em ${count(projects.length, 'projeto', 'projetos')}`
          : 'Sem projeto ativo nesta área',
        result:
          domain.rating === null
            ? 'Sem avaliação ainda'
            : `Sentimento ${domain.rating}${rated ? ` em ${short(rated)}` : ''}${
                domain.previousRating !== null
                  ? ` (antes, ${domain.previousRating})`
                  : ''
              }`,
      };
    });
}

export type AreaTime = Effort & {
  id: number;
  name: string;
  focus: boolean;
  total: number;
};

function areaTimes(input: ControlInput, done: Activity): AreaTime[] {
  const focus = input.profile?.lifeWheel?.focus ?? {};
  const ids = new Set([...done.done, ...done.records].map((row) => row.area));
  for (const area of input.areas) {
    if (
      area.id !== undefined &&
      !area.archived &&
      area.domain &&
      focus[area.domain]
    )
      ids.add(area.id);
  }
  return [...ids]
    .map((id) => {
      const area = input.areas.find((row) => row.id === id);
      const domain = id === 0 ? input.profile?.generalAreaDomain : area?.domain;
      const effort = effortOf(done, (row) => row.area === id);
      return {
        ...effort,
        id,
        name: id === 0 ? 'Geral' : (area?.nome ?? 'Área excluída'),
        focus: !!domain && !!focus[domain],
        total: effort.measured + effort.estimated,
      };
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.completions - a.completions ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );
}

/** "2h10 medidas + 45 min estimados · 3 sem duração". */
export function areaTimeText(area: Effort): string {
  const time = [
    area.measured ? timeText(area.measured, 'medid') : '',
    area.estimated ? timeText(area.estimated, 'estimad') : '',
  ]
    .filter(Boolean)
    .join(' + ');
  return (
    [time, area.unknown ? `${area.unknown} sem tempo` : '']
      .filter(Boolean)
      .join(' · ') || 'Nada registrado'
  );
}

export function controlView(
  input: ControlInput,
  today: string,
  period: Period = 30,
) {
  const from = addCalendarDays(today, 1 - period);
  const now = activity(input, from, today);
  const beforeFrom = addCalendarDays(from, -period);
  const before = activity(input, beforeFrom, addCalendarDays(from, -1));
  // Só compara quando o uso já cobria o período anterior inteiro.
  const first = [
    ...input.events.map((event) => event.date),
    ...input.executionRecords.map((record) => record.localDate),
  ]
    .sort()
    .at(0);
  return {
    from,
    to: today,
    total: effortOf(now),
    previous: first && first <= beforeFrom ? effortOf(before) : null,
    objectives: objectiveRows(input, today, period),
    projects: projectRows(input, now, from, today),
    focus: focusRows(input, now, today),
    areas: areaTimes(input, now),
  };
}
export type ControlView = ReturnType<typeof controlView>;
