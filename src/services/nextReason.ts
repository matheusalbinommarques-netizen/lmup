import type { HeroProject } from './db';
import type { Occurrence } from './productivityTypes';
import { addCalendarDays } from './calendar';
import { isActiveProject, sortProjects } from './projectRules';

/**
 * Por que esta é a próxima missão (D-04, §8.6.4): a primeira regra que vale
 * explica a escolha que a ordem do dia já fez. Nunca troca a ordem.
 */
export type NextReason =
  | { kind: 'chosen' | 'running' | 'important' | 'order' | 'plan' }
  | { kind: 'deadline'; date: string; time: string }
  | { kind: 'project'; name: string; first: boolean };

const DEADLINE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/;
/** Prazo fora do formato não vira motivo. */
export const deadlineOf = (row: Pick<Occurrence, 'deadline'>) => {
  const match = DEADLINE.exec(row.deadline ?? '');
  return match ? { date: match[1], time: match[2] } : null;
};

/**
 * O projeto nº 1 só existe quando a pessoa definiu a ordem. Com um projeto
 * ativo só, não há número a dizer.
 */
function topProject(projects: HeroProject[]) {
  const active = sortProjects(projects.filter(isActiveProject));
  const top = active[0];
  if (!top || (active.length > 1 && top.rank == null)) return null;
  return { id: top.id!, name: top.name, first: active.length > 1 };
}

export function nextReason(input: {
  row: Occurrence;
  /** Escolhida em "Manter em destaque" ou fixada. */
  chosen: boolean;
  important: boolean;
  projectId?: number | null;
  projects: HeroProject[];
  /** Faz parte da ordem do dia (fora do grupo das paradas). */
  ordered: boolean;
  today: string;
}): NextReason {
  const { row, today } = input;
  if (input.chosen) return { kind: 'chosen' };
  if (['active', 'paused', 'partial'].includes(row.status))
    return { kind: 'running' };
  const deadline = deadlineOf(row);
  if (deadline && deadline.date <= addCalendarDays(today, 1))
    return { kind: 'deadline', ...deadline };
  if (input.important) return { kind: 'important' };
  const top = topProject(input.projects);
  if (top && input.projectId === top.id)
    return { kind: 'project', name: top.name, first: top.first };
  return { kind: input.ordered ? 'order' : 'plan' };
}

/** Outra atividade do dia com prazo mais perto, até 7 dias; só para citar. */
export function nearerDeadline(
  next: Occurrence,
  rows: Occurrence[],
  today: string,
): { title: string; date: string } | null {
  const own = next.deadline && deadlineOf(next) ? next.deadline : null;
  const limit = addCalendarDays(today, 7);
  const found = rows
    .filter(
      (row) =>
        row.taskId !== next.taskId &&
        !['completed', 'excused', 'discarded'].includes(row.status) &&
        !!deadlineOf(row) &&
        deadlineOf(row)!.date <= limit &&
        (!own || row.deadline! < own),
    )
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!))[0];
  return found ? { title: found.title, date: deadlineOf(found)!.date } : null;
}
