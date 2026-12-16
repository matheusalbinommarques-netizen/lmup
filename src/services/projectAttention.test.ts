// Lote 4C (§8.6.4): o que merece atenção nos projetos. Dados sintéticos.
import { describe, expect, it } from 'vitest';
import type { HeroProject, Task } from './db';
import type { DayPlan } from './dayLoads';
import type { Occurrence } from './productivityTypes';
import { addCalendarDays } from './calendar';
import { fitDay } from './capacity';
import type { EvolutionInput } from './evolution';
import { projectBoard } from './projectBoard';
import { projectAttention, dismissAttention } from './projectAttention';

const TODAY = '2026-12-14';
const at = (days: number) => addCalendarDays(TODAY, days);
const task = (id: number, projectId: number, extra: Partial<Task> = {}) =>
  ({
    id,
    projectId,
    title: `Atividade ${id}`,
    completed: false,
    archived: false,
    createdAt: `${at(-3)}T10:00:00.000Z`,
    estimatedMinutes: 60,
    ...extra,
  }) as Task;
const project = (id: number, extra: Partial<HeroProject> = {}) =>
  ({
    id,
    name: `Projeto ${id}`,
    status: 'em_andamento',
    createdAt: `${at(-3)}T10:00:00.000Z`,
    ...extra,
  }) as HeroProject;

/** Quatro semanas com o mesmo tempo; a atividade com dia aparece nele. */
function plans(minutes: number | null, tasks: Task[]): DayPlan[] {
  return Array.from({ length: 28 }, (_, index) => {
    const here = tasks.filter((row) => row.plannedDate === at(index));
    return {
      date: at(index),
      rows: here.map((row) => ({
        id: `o${row.id}`,
        taskId: row.id!,
        status: 'planned',
        value: 0,
        estimatedMinutes: row.estimatedMinutes,
        tracking: { method: 'direct' },
        plannedDate: at(index),
      })) as unknown as Occurrence[],
      load: {} as DayPlan['load'],
      fit: fitDay(
        here.reduce((sum, row) => sum + (row.estimatedMinutes ?? 15), 0),
        minutes === null ? null : { minutes, source: 'week', reserve: 0 },
      ),
    };
  });
}
function read(
  projects: HeroProject[],
  tasks: Task[],
  { minutes = 120 as number | null, dismissed = {} } = {},
) {
  const board = projectBoard(
    {
      profile: {},
      areas: [],
      tasks,
      events: [],
      routines: [],
      occurrences: [],
      projects,
      executionRecords: [],
      plannedToday: [],
    } as unknown as EvolutionInput,
    plans(minutes, tasks),
    TODAY,
  );
  return projectAttention(board, tasks, TODAY, dismissed);
}

describe('regra 1: marco ou prazo perto', () => {
  it('soma o que está sem dia ou depois da data e aponta a primeira', () => {
    const [item] = read(
      [project(1, { targetDate: at(5) })],
      [
        task(11, 1, { plannedDate: at(2) }),
        task(12, 1, { estimatedMinutes: 30 }),
        task(13, 1, { plannedDate: at(6) }),
      ],
    );
    expect(item).toMatchObject({
      rule: 1,
      kind: 'soon',
      date: at(5),
      milestone: null,
      count: 2,
      minutes: 90,
      task: { taskId: 12 },
    });
  });
  it('vale até o sétimo dia, e não no oitavo', () => {
    const one = (days: number) =>
      read([project(1, { targetDate: at(days) })], [task(11, 1)]);
    expect(one(7)).toHaveLength(1);
    expect(one(8)).toHaveLength(0);
  });
  it('o marco só olha a própria etapa', () => {
    const stages = [
      { id: 'a', title: 'Escrever' },
      { id: 'b', title: 'Revisar' },
    ];
    const milestones = { a: { date: at(3), deliverable: 'Rascunho' } };
    const quiet = read(
      [project(1, { stages, milestones })],
      [
        task(11, 1, { projectStageId: 'a', plannedDate: at(1) }),
        task(12, 1, { projectStageId: 'b' }),
      ],
    );
    expect(quiet).toHaveLength(0);
    const [item] = read(
      [project(1, { stages, milestones })],
      [task(11, 1, { projectStageId: 'a' })],
    );
    expect(item).toMatchObject({ kind: 'soon', milestone: 'Rascunho' });
  });
  it('sem duração não inventa horas, e Algum dia ou espera não contam', () => {
    const [item] = read(
      [project(1, { targetDate: at(2) })],
      [
        task(11, 1),
        task(12, 1, { estimatedMinutes: null }),
        task(13, 1, { someday: true }),
        task(14, 1, { waiting: { for: 'o banco', until: null } }),
      ],
    );
    expect(item).toMatchObject({ kind: 'soon', count: 2, minutes: null });
  });
  it('prazo vencido com algo aberto pede rever a data', () => {
    expect(
      read([project(1, { targetDate: at(-2) })], [task(11, 1)])[0],
    ).toMatchObject({ rule: 1, kind: 'past', date: at(-2), count: 1 });
    expect(
      read(
        [project(1, { targetDate: at(-2) })],
        [task(11, 1, { completed: true })],
      ).filter((item) => item.kind === 'past'),
    ).toHaveLength(0);
  });
});

describe('regras 2 a 5', () => {
  it('não cabe até o prazo; sem tempo informado ou duração, se cala', () => {
    const rows = [project(1, { targetDate: at(10) })];
    const big = [
      task(11, 1, { estimatedMinutes: 900 }),
      task(12, 1, { estimatedMinutes: 900 }),
    ];
    expect(read(rows, big)[0]).toMatchObject({ rule: 2, kind: 'short' });
    expect(read(rows, big, { minutes: null })).toHaveLength(0);
    expect(read(rows, [task(11, 1, { estimatedMinutes: null })])).toHaveLength(
      0,
    );
  });
  it('a espera só aparece quando chega o dia de conferir', () => {
    const until = (day: string | null) =>
      read(
        [project(1)],
        [task(11, 1, { waiting: { for: 'o banco', until: day } })],
      );
    expect(until(null)).toHaveLength(0);
    expect(until(at(1))).toHaveLength(0);
    expect(until(TODAY)[0]).toMatchObject({
      rule: 3,
      for: 'o banco',
      task: { taskId: 11 },
    });
  });
  it('sem próxima ação avisa; só com rotinas, não', () => {
    expect(read([project(1)], [])[0]).toMatchObject({
      rule: 4,
      reason: 'empty',
    });
    expect(
      read([project(1)], [task(11, 1, { someday: true })])[0],
    ).toMatchObject({ reason: 'someday' });
    expect(read([project(1)], [task(11, 1, { routineId: 'r' })])).toHaveLength(
      0,
    );
  });
  it('parado há 14 dias só sem nada com dia', () => {
    const old = { createdAt: `${at(-14)}T15:00:00.000Z` };
    expect(read([project(1, old as never)], [task(11, 1)])[0]).toMatchObject({
      rule: 5,
      kind: 'stale',
      since: at(-14),
      stepped: false,
    });
    expect(
      read([project(1, old as never)], [task(11, 1, { plannedDate: at(3) })]),
    ).toHaveLength(0);
  });
  it('projeto pausado não pede atenção', () => {
    expect(read([project(1, { status: 'pausado' })], [])).toHaveLength(0);
  });
});

describe('limite e "Agora não"', () => {
  const many = [
    project(1, { rank: 4 }),
    project(2, { rank: 3 }),
    project(3, { rank: 2, targetDate: at(1) }),
    project(4, { rank: 1 }),
  ];
  const tasks = [task(31, 3)];
  it('mostra três: pela regra e, nela, pela ordem da pessoa', () => {
    expect(read(many, tasks).map((item) => item.row.id)).toEqual([3, 4, 2]);
  });
  it('some por 7 dias, dá lugar ao próximo e não vira outro motivo', () => {
    const first = read(many, tasks)[0];
    const dismissed = dismissAttention({}, first, TODAY);
    expect(dismissed['3'].until).toBe(at(7));
    expect(read(many, tasks, { dismissed }).map((item) => item.row.id)).toEqual(
      [4, 2, 1],
    );
    // Sem a atividade, o projeto cairia na regra 4: continua em silêncio.
    expect(
      read(many, [], { dismissed }).map((item) => item.row.id),
    ).not.toContain(3);
  });
  it('volta se o fato mudar, se surgir algo acima ou se o prazo passar', () => {
    const one = [project(1, { targetDate: at(3) })];
    const dismissed = dismissAttention({}, read(one, [task(11, 1)])[0], TODAY);
    expect(read(one, [task(11, 1)], { dismissed })).toHaveLength(0);
    expect(
      read([project(1, { targetDate: at(2) })], [task(11, 1)], { dismissed }),
    ).toHaveLength(1);
    const empty = dismissAttention({}, read([project(1)], [])[0], TODAY);
    expect(read(one, [task(11, 1)], { dismissed: empty })).toHaveLength(1);
    const old = { 1: { ...dismissed['1'], until: TODAY } };
    expect(read(one, [task(11, 1)], { dismissed: old })).toHaveLength(1);
  });
  it('guarda só o que ainda vale', () => {
    const [item] = read([project(1)], []);
    expect(
      Object.keys(
        dismissAttention(
          { 9: { rule: 4, subject: 'empty', until: TODAY } },
          item,
          TODAY,
        ),
      ),
    ).toEqual(['1']);
  });
  it('não muda os dados que leu', () => {
    const projects = structuredClone(many);
    read(projects, tasks);
    expect(projects).toEqual(many);
  });
});
