// Lote 4A (§8.6.2): a central de projetos. Dados sintéticos.
import { describe, expect, it } from 'vitest';
import type { HeroProject, Task } from './db';
import type { DayPlan } from './dayLoads';
import type { Occurrence } from './productivityTypes';
import { addCalendarDays } from './calendar';
import { fitDay } from './capacity';
import type { EvolutionInput } from './evolution';
import { mergeOrder, nextActivity, sortProjects } from './projectRules';
import { extraEffort, projectBoard } from './projectBoard';

const TODAY = '2026-12-14';
const at = (days: number) => addCalendarDays(TODAY, days);
const task = (id: number, extra: Partial<Task> = {}) =>
  ({
    id,
    title: `Atividade ${id}`,
    completed: false,
    archived: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    estimatedMinutes: 60,
    ...extra,
  }) as Task;
const project = (id: number, extra: Partial<HeroProject> = {}) =>
  ({
    id,
    name: `Projeto ${id}`,
    status: 'em_andamento',
    createdAt: '2026-12-01T10:00:00.000Z',
    ...extra,
  }) as HeroProject;

/** Dias com o mesmo tempo disponível; `planned` põe atividades num dia. */
function plans(
  minutes: number | null | ((index: number) => number | null),
  planned: Record<number, Task[]> = {},
  { days = 28, reserve = 0 } = {},
): DayPlan[] {
  return Array.from({ length: days }, (_, index) => {
    const tasks = planned[index] ?? [];
    const rows = tasks.map((row) => ({
      id: `o${row.id}`,
      taskId: row.id!,
      status: 'pending',
      value: 0,
      estimatedMinutes: row.estimatedMinutes,
      tracking: { method: 'direct' },
      plannedDate: at(index),
    })) as unknown as Occurrence[];
    const total = tasks.reduce(
      (sum, row) => sum + (row.estimatedMinutes ?? 15),
      0,
    );
    const available = typeof minutes === 'function' ? minutes(index) : minutes;
    return {
      date: at(index),
      rows,
      load: {} as DayPlan['load'],
      fit: fitDay(
        total,
        available === null
          ? null
          : { minutes: available, source: 'week', reserve },
      ),
    };
  });
}
const input = (
  projects: HeroProject[],
  tasks: Task[],
  extra: Partial<EvolutionInput> = {},
) =>
  ({
    profile: {},
    areas: [],
    tasks,
    events: [],
    routines: [],
    occurrences: [],
    projects,
    executionRecords: [],
    plannedToday: [],
    ...extra,
  }) as unknown as EvolutionInput;

describe('ordem da pessoa', () => {
  it('sem lugar entra no fim, e a ordem manual não muda por prazo', () => {
    const rows = [
      project(1, { rank: 2, targetDate: at(1) }),
      project(2, { rank: 1 }),
      project(4),
      project(3),
    ];
    expect(sortProjects(rows).map((row) => row.id)).toEqual([2, 1, 3, 4]);
    expect(
      projectBoard(input(rows, []), plans(60), TODAY).active.map((row) => [
        row.position,
        row.id,
      ]),
    ).toEqual([
      [1, 2],
      [2, 1],
      [3, 3],
      [4, 4],
    ]);
  });

  it('trocar ativos não tira do lugar o pausado nem o criado em outra aba', () => {
    const rows = [
      project(1, { rank: 1 }),
      project(2, { rank: 2, status: 'pausado' }),
      project(3, { rank: 3 }),
      project(4),
      project(5, { status: 'arquivado', rank: 1 }),
    ];
    expect(mergeOrder(rows, [3, 1])).toEqual([3, 2, 1, 4]);
    expect(mergeOrder(rows, [3, 3, 99, 1])).toEqual([3, 2, 1, 4]);
  });

  it('pausado fica fora dos ativos e das medidas', () => {
    const board = projectBoard(
      input(
        [project(1), project(2, { status: 'pausado' })],
        [task(10, { projectId: 1 }), task(20, { projectId: 2 })],
      ),
      plans(60),
      TODAY,
    );
    expect(board.active.map((row) => row.id)).toEqual([1]);
    expect(board.paused.map((row) => row.id)).toEqual([2]);
    expect(board.summary.effort.total).toBe(60);
  });
});

describe('próxima ação', () => {
  it('segue a ordem das etapas e pula o que não dá para fazer', () => {
    const row = project(1, {
      stages: [
        { id: 'a', title: 'Antes' },
        { id: 'b', title: 'Depois' },
      ],
    });
    const tasks = [
      task(1, { projectStageId: 'b' }),
      task(2, { projectStageId: 'a', someday: true }),
      task(3, { projectStageId: 'a', routineId: 'r' }),
      task(4, { projectStageId: 'a', completed: true }),
      task(5, { projectStageId: 'a', archived: true }),
      task(6, { projectStageId: 'a' }),
    ];
    expect(nextActivity(row, tasks)?.id).toBe(6);
    expect(nextActivity(row, tasks.slice(0, 5))?.id).toBe(1);
    expect(nextActivity(row, tasks.slice(1, 5))).toBeNull();
  });

  it('diz por que não há próxima ação', () => {
    const board = projectBoard(
      input(
        [1, 2, 3, 4].map((id) => project(id)),
        [
          task(20, { projectId: 2, completed: true }),
          task(30, { projectId: 3, routineId: 'r' }),
          task(40, { projectId: 4, someday: true }),
        ],
      ),
      plans(60),
      TODAY,
    );
    expect(board.active.map((row) => row.noNext)).toEqual([
      'empty',
      'done',
      'routines',
      'someday',
    ]);
  });
});

describe('esforço', () => {
  it('separa semana, mais adiante, sem dia e sem duração', () => {
    const today = task(10, { projectId: 1, plannedDate: at(0) });
    const later = task(11, { projectId: 1, plannedDate: at(10) });
    const beyond = task(12, { projectId: 1, plannedDate: at(40) });
    const open = task(13, { projectId: 1, estimatedMinutes: null });
    const board = projectBoard(
      input([project(1)], [today, later, beyond, open]),
      plans(240, { 0: [today], 10: [later] }),
      TODAY,
    );
    expect(board.active[0].effort).toEqual({
      total: 195,
      count: 4,
      listed: 195,
      extra: 0,
      week: 60,
      scheduled: 180,
      undated: 15,
      afterDeadline: 0,
      noDuration: 1,
    });
    expect(board.summary.week).toEqual({
      available: 1680,
      left: 1620,
      unknownDays: 0,
    });
  });

  it('a estimativa desconta o que foi detalhado depois dela', () => {
    const row = project(1, {
      effortLeft: { extra: 300, at: '2026-12-10T10:00:00.000Z' },
    });
    const before = task(10, { createdAt: '2026-12-09T10:00:00.000Z' });
    const after = task(11, { createdAt: '2026-12-11T10:00:00.000Z' });
    expect(extraEffort(row, [before])).toBe(300);
    expect(extraEffort(row, [before, after])).toBe(240);
    // Concluir o que foi detalhado não traz a estimativa de volta.
    expect(extraEffort(row, [{ ...after, completed: true } as Task])).toBe(240);
    expect(
      extraEffort(row, [
        task(12, {
          createdAt: '2026-12-11T10:00:00.000Z',
          estimatedMinutes: 900,
        }),
      ]),
    ).toBe(0);
    expect(extraEffort(project(1), [after])).toBe(0);
  });
});

describe('cabe?', () => {
  const two = (first: Partial<HeroProject>, second: Partial<HeroProject>) => [
    project(1, { rank: 1, ...first }),
    project(2, { rank: 2, ...second }),
  ];

  it('o mesmo tempo nunca serve a dois: quem está acima fica com ele', () => {
    const projects = two({ targetDate: at(4) }, { targetDate: at(4) });
    const tasks = [
      task(10, { projectId: 1, estimatedMinutes: 240 }),
      task(20, { projectId: 2, estimatedMinutes: 120 }),
    ];
    const read = (rows: HeroProject[]) =>
      projectBoard(input(rows, tasks), plans(60), TODAY).active;
    const [a, b] = read(projects);
    expect(a.fit).toMatchObject({ state: 'fits', free: 300, spare: 60 });
    expect(b.fit).toMatchObject({
      state: 'short',
      free: 300,
      above: 240,
      missing: 60,
    });
    // Trocar a ordem muda a resposta; a soma do que falta é a mesma.
    const swapped = read(
      two({ targetDate: at(4), rank: 2 }, { targetDate: at(4), rank: 1 }),
    );
    expect(swapped.map((row) => [row.id, row.fit.state])).toEqual([
      [2, 'fits'],
      [1, 'short'],
    ]);
    expect(swapped[1].fit.missing).toBe(60);
  });

  it('prazo longo acima guarda os dias de perto do prazo dele', () => {
    const [long, soon] = projectBoard(
      input(two({ targetDate: at(20) }, { targetDate: at(2) }), [
        task(10, { projectId: 1, estimatedMinutes: 600 }),
        task(20, { projectId: 2, estimatedMinutes: 180 }),
      ]),
      plans(60),
      TODAY,
    ).active;
    expect(long.fit.state).toBe('fits');
    expect(soon.fit).toMatchObject({ state: 'fits', above: 0, spare: 0 });
  });

  it('desconta o que já está planejado, sem contar a atividade duas vezes', () => {
    const dated = task(10, { projectId: 1, plannedDate: at(1) });
    const loose = task(11, { projectId: 1 });
    const [row] = projectBoard(
      input([project(1, { targetDate: at(2) })], [dated, loose]),
      plans(60, { 1: [dated] }),
      TODAY,
    ).active;
    expect(row.fit).toMatchObject({
      state: 'fits',
      need: 60,
      free: 120,
      spare: 60,
    });
  });

  it('atividade marcada para depois do prazo ainda precisa de lugar', () => {
    const late = task(10, { projectId: 1, plannedDate: at(5) });
    const [row] = projectBoard(
      input([project(1, { targetDate: at(0) })], [late]),
      plans(30, { 5: [late] }),
      TODAY,
    ).active;
    expect(row.effort.afterDeadline).toBe(60);
    expect(row.fit).toMatchObject({ state: 'short', need: 60, missing: 30 });
  });

  it('usa a margem só quando o tempo livre acaba, e diz quanto', () => {
    const [row] = projectBoard(
      input(
        [project(1, { targetDate: at(1) })],
        [task(10, { projectId: 1, estimatedMinutes: 110 })],
      ),
      plans(60, {}, { reserve: 10 }),
      TODAY,
    ).active;
    expect(row.fit).toMatchObject({ state: 'reserve', reserve: 10, free: 100 });
  });

  it('sem dado não inventa resposta', () => {
    const read = (
      extra: Partial<HeroProject>,
      tasks: Task[],
      minutes: number | null,
    ) =>
      projectBoard(input([project(1, extra)], tasks), plans(minutes), TODAY)
        .active[0].fit;
    const one = [task(10, { projectId: 1, estimatedMinutes: 120 })];
    const bare = [task(10, { projectId: 1, estimatedMinutes: null })];
    expect(read({}, one, 60).state).toBe('none');
    expect(read({ targetDate: at(-1) }, one, 60).state).toBe('past');
    expect(read({ targetDate: at(3) }, [], 60).state).toBe('clear');
    expect(read({ targetDate: at(3) }, bare, 60).state).toBe('no-effort');
    expect(read({ targetDate: at(13) }, one, null)).toMatchObject({
      state: 'no-capacity',
      perWeek: 60,
    });
  });

  it('dia sem tempo informado conta como zero e é avisado', () => {
    const [row] = projectBoard(
      input(
        [project(1, { targetDate: at(1) })],
        [task(10, { projectId: 1, estimatedMinutes: 90 })],
      ),
      plans((index) => (index ? 60 : null)),
      TODAY,
    ).active;
    expect(row.fit).toMatchObject({
      state: 'short',
      free: 60,
      missing: 30,
      unknownDays: true,
    });
  });

  it('prazo além dos dias lidos repete o padrão e avisa que é aproximado', () => {
    const [row] = projectBoard(
      input(
        [project(1, { targetDate: at(55) })],
        [task(10, { projectId: 1, estimatedMinutes: 60 })],
      ),
      // 2 h uma vez por semana: 8 semanas = 16 h.
      plans((index) => (index % 7 ? 0 : 120)),
      TODAY,
    ).active;
    expect(row.fit).toMatchObject({ approximate: true, free: 960 });
  });

  it('sem prazo não guarda tempo de quem tem', () => {
    const [, dated] = projectBoard(
      input(two({}, { targetDate: at(1) }), [
        task(10, { projectId: 1, estimatedMinutes: 600 }),
        task(20, { projectId: 2, estimatedMinutes: 120 }),
      ]),
      plans(60),
      TODAY,
    ).active;
    expect(dated.fit).toMatchObject({ state: 'fits', above: 0 });
  });
});

it('etapa atual é a da próxima ação, e etapa vazia não conta como feita', () => {
  const [row] = projectBoard(
    input(
      [
        project(1, {
          stages: [
            { id: 'a', title: 'Antes' },
            { id: 'b', title: 'Meio' },
            { id: 'c', title: 'Fim' },
          ],
        }),
      ],
      [
        task(1, { projectId: 1, projectStageId: 'a', completed: true }),
        task(2, { projectId: 1, projectStageId: 'b' }),
      ],
    ),
    plans(60),
    TODAY,
  ).active;
  expect(row.stages).toEqual({
    done: 1,
    total: 3,
    current: { title: 'Meio', position: 2 },
  });
  expect(row.activities).toMatchObject({ done: 1, total: 2 });
});
