import type { Task } from './db';
import type { BoardProject, ProjectBoard } from './projectBoard';
import { addCalendarDays } from './calendar';
import { hasDuration } from './dayLoad';
import { finiteActivities, isWaiting, milestonesOf } from './projectRules';

/**
 * O que merece atenção nos projetos (Fase 4, lote 4C; §8.6.4). Leitura pura:
 * cinco regras em ordem fixa, e a primeira que vale dá o motivo. Nada aqui
 * pontua, grava ou muda a ordem da pessoa.
 */
export const ATTENTION_LIMIT = 3;
export const SOON_DAYS = 7;
export const DISMISS_DAYS = 7;

type Base = {
  row: BoardProject;
  /** Ordem da regra, de 1 a 5. */
  rule: number;
  /** O fato que gerou o aviso; se ele muda, "Agora não" deixa de valer. */
  subject: string;
};
type Due = {
  date: string;
  /** Entrega do marco; null quando é o prazo do projeto. */
  milestone: string | null;
};
type Ref = { taskId: number; title: string };
export type Attention = Base &
  (
    | (Due & {
        kind: 'soon';
        task: Ref;
        count: number;
        /** Sem dia até a data; null quando falta a duração de alguma. */
        minutes: number | null;
      })
    | (Due & { kind: 'past'; count: number })
    | { kind: 'short' }
    | { kind: 'waiting'; task: Ref; for: string; until: string }
    | { kind: 'no-next'; reason: 'empty' | 'done' | 'someday' }
    | {
        kind: 'stale';
        task: Ref;
        since: string;
        /** Já houve algum passo; sem isso, a data é a da criação. */
        stepped: boolean;
      }
  );

const ref = (task: Task): Ref => ({ taskId: task.id!, title: task.title });

/** Regra 1: marco ou prazo perto, com algo sem dia até ele; ou já vencido. */
function dueSoon(row: BoardProject, open: Task[], today: string) {
  const day = new Map(row.items.map((item) => [item.taskId, item]));
  const stages = new Map(
    (row.project.stages ?? []).map((stage, index) => [stage.id, index]),
  );
  const order = (task: Task) =>
    stages.get(task.projectStageId ?? '') ?? stages.size;
  const dates: (Due & { tasks: Task[] })[] = [
    ...milestonesOf(row.project, open)
      .filter((mark) => mark.date)
      .map((mark) => ({
        date: mark.date!,
        milestone: mark.deliverable || mark.stage,
        tasks: open.filter((task) => task.projectStageId === mark.stageId),
      })),
    ...(row.deadline
      ? [{ date: row.deadline, milestone: null, tasks: open }]
      : []),
  ].sort((a, b) => a.date.localeCompare(b.date));
  for (const { date, milestone, tasks } of dates) {
    if (date > addCalendarDays(today, SOON_DAYS)) break;
    const subject = `${milestone === null ? 'prazo' : 'marco'}:${date}`;
    if (date < today) {
      if (tasks.length)
        return {
          rule: 1,
          kind: 'past' as const,
          subject,
          date,
          milestone,
          count: tasks.length,
        };
      continue;
    }
    // Algum dia foi decisão da pessoa; o que espera não dá para pôr no dia.
    const loose = tasks
      .filter((task) => !task.someday && !isWaiting(task))
      .filter((task) => {
        const at = day.get(task.id!)?.day;
        return !at || at > date;
      })
      .sort((a, b) => order(a) - order(b) || a.id! - b.id!);
    if (loose.length)
      return {
        rule: 1,
        kind: 'soon' as const,
        subject,
        date,
        milestone,
        task: ref(loose[0]),
        count: loose.length,
        minutes: loose.every(hasDuration)
          ? loose.reduce(
              (sum, task) => sum + (day.get(task.id!)?.minutes ?? 0),
              0,
            )
          : null,
      };
  }
  return null;
}

/** A primeira regra que vale para um projeto, ou null. */
export function attentionOf(
  row: BoardProject,
  tasks: Task[],
  today: string,
): Attention | null {
  const open = finiteActivities(tasks).filter(
    (task) =>
      task.projectId === row.id &&
      !task.completed &&
      task.status !== 'completed',
  );
  const due = dueSoon(row, open, today);
  if (due) return { row, ...due };
  if (row.fit.state === 'short')
    return { row, rule: 2, kind: 'short', subject: row.deadline! };
  const waiting = row.waiting.find((item) => item.until && item.until <= today);
  const held = open.find((task) => task.id === waiting?.taskId);
  if (waiting && held)
    return {
      row,
      rule: 3,
      kind: 'waiting',
      subject: `${waiting.taskId}:${waiting.until}`,
      task: ref(held),
      for: waiting.for,
      until: waiting.until!,
    };
  // Esperar algo de fora ou viver de rotina não é estar travado.
  if (
    row.noNext === 'empty' ||
    row.noNext === 'done' ||
    row.noNext === 'someday'
  )
    return {
      row,
      rule: 4,
      kind: 'no-next',
      subject: row.noNext,
      reason: row.noNext,
    };
  const next = open.find((task) => task.id === row.next?.taskId);
  if (next && row.staleDays && row.items.every((item) => !item.day)) {
    const since = addCalendarDays(today, -row.staleDays);
    return {
      row,
      rule: 5,
      kind: 'stale',
      subject: since,
      task: ref(next),
      since,
      stepped: row.activities.done > 0 || row.started,
    };
  }
  return null;
}

/** "Agora não" por projeto: o que foi dispensado e até que dia. */
export type Dismissals = Record<
  string,
  { rule: number; subject: string; until: string }
>;
export const dismissAttention = (
  dismissed: Dismissals,
  item: Attention,
  today: string,
): Dismissals => ({
  ...Object.fromEntries(
    Object.entries(dismissed).filter(([, value]) => value.until > today),
  ),
  [item.row.id]: {
    rule: item.rule,
    subject: item.subject,
    until: addCalendarDays(today, DISMISS_DAYS),
  },
});
/**
 * O projeto dispensado descansa por 7 dias: um motivo menos urgente não toma o
 * lugar. Só volta antes se surgir algo acima na ordem das regras ou se o
 * próprio fato mudar (outra data, outra espera).
 */
const isDismissed = (dismissed: Dismissals, item: Attention, today: string) => {
  const past = dismissed[item.row.id];
  return (
    !!past &&
    past.until > today &&
    (item.rule > past.rule ||
      (item.rule === past.rule && item.subject === past.subject))
  );
};

/** No máximo três, pela ordem das regras e, nela, pela ordem da pessoa. */
export function projectAttention(
  board: ProjectBoard,
  tasks: Task[],
  today: string,
  dismissed: Dismissals = {},
): Attention[] {
  return board.active
    .map((row) => attentionOf(row, tasks, today))
    .filter((item): item is Attention => !!item)
    .filter((item) => !isDismissed(dismissed, item, today))
    .sort((a, b) => a.rule - b.rule || a.row.position - b.row.position)
    .slice(0, ATTENTION_LIMIT);
}
