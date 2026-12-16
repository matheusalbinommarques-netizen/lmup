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
      detailed: 0,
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
    const extra = (tasks: Task[]) => extraEffort(row, tasks).extra;
    expect(extra([before])).toBe(300);
    expect(extra([before, after])).toBe(240);
    // Concluir o que foi detalhado não traz a estimativa de volta.
    expect(extra([{ ...after, completed: true } as Task])).toBe(240);
    expect(extra([{ ...after, estimatedMinutes: 900 } as Task])).toBe(0);
    // Rotina do projeto não é trabalho finito: não desconta.
    expect(extra([{ ...after, routineId: 'r' } as Task])).toBe(300);
    expect(extraEffort(project(1), [after])).toEqual({ extra: 0, detailed: 0 });
  });

  it('criar, mudar a duração, arquivar, concluir e restaurar não inventam horas', () => {
    const row = project(1, {
      effortLeft: { extra: 600, at: '2026-12-10T10:00:00.000Z' },
    });
    const made = (extra: Partial<Task> = {}) =>
      task(10, {
        projectId: 1,
        createdAt: new Date('2026-12-11T10:00:00.000Z'),
        estimatedMinutes: 180,
        ...extra,
      });
    const read = (...tasks: Task[]) => {
      const { total, extra, detailed } = projectBoard(
        input([row], tasks),
        plans(60),
        TODAY,
      ).active[0].effort;
      return { total, extra, detailed };
    };
    expect(read()).toEqual({ total: 600, extra: 600, detailed: 0 });
    // Detalhar só troca horas de lugar.
    const open = { total: 600, extra: 420, detailed: 180 };
    expect(read(made())).toEqual(open);
    expect(read(made({ estimatedMinutes: 300 }))).toEqual({
      total: 600,
      extra: 300,
      detailed: 300,
    });
    // Feita ou deixada de lado, as horas dela saem do que falta.
    const gone = { total: 420, extra: 420, detailed: 180 };
    expect(read(made({ completed: true }))).toEqual(gone);
    expect(read(made({ archived: true }))).toEqual(gone);
    // Restaurada, volta ao que era.
    expect(read(made({ archived: false }))).toEqual(open);
    // Passou da estimativa: ela acaba, e o total é o das atividades.
    expect(read(made({ estimatedMinutes: 900 }))).toEqual({
      total: 900,
      extra: 0,
      detailed: 900,
    });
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

describe('o plano atual e o replanejamento são perguntas diferentes', () => {
  const read = (
    projects: HeroProject[],
    tasks: Task[],
    days: DayPlan[],
    which = 0,
  ) => projectBoard(input(projects, tasks), days, TODAY).active[which].fit;
  const due = (days: number, extra: Partial<HeroProject> = {}) =>
    project(1, { rank: 1, targetDate: at(days), ...extra });
  const mine = (day: number, estimatedMinutes = 60) =>
    task(10, { projectId: 1, plannedDate: at(day), estimatedMinutes });

  it('ter dia antes do prazo não basta: o dia precisa comportar', () => {
    const big = mine(1, 120);
    const full = read([due(2)], [big], plans(60, { 1: [big] }));
    expect(full).toMatchObject({
      state: 'fits',
      displaced: 60,
      crowded: [at(1)],
      need: 60,
      free: 120,
      spare: 60,
    });
    // Sem outro dia livre, não cabe nem mudando de lugar.
    expect(
      read(
        [due(1)],
        [big],
        plans((i) => (i ? 60 : 0), { 1: [big] }),
      ),
    ).toMatchObject({ state: 'short', displaced: 60, missing: 60 });
  });

  it('dia sem tempo: tudo o que está nele precisa de outro lugar', () => {
    const row = mine(1);
    expect(
      read(
        [due(2)],
        [row],
        plans((i) => (i === 1 ? 0 : 120), { 1: [row] }),
      ),
    ).toMatchObject({
      state: 'fits',
      displaced: 60,
      crowded: [at(1)],
      split: 0,
    });
  });

  it('compromisso de fora concorre pelo mesmo dia', () => {
    const row = mine(1);
    const errand = task(90, { plannedDate: at(1) });
    expect(
      read([due(2)], [row, errand], plans(60, { 1: [row, errand] })),
    ).toMatchObject({ displaced: 60, need: 60, spare: 60 });
    // Cabendo os dois, ninguém precisa sair.
    expect(
      read([due(2)], [row, errand], plans(120, { 1: [row, errand] })),
    ).toMatchObject({ displaced: 0, crowded: [] });
  });

  it('entre dois projetos no dia cheio, cede o de baixo, e uma vez só', () => {
    const first = mine(1);
    const second = task(20, { projectId: 2, plannedDate: at(1) });
    const days = plans(60, { 1: [first, second] });
    const projects = (a: number, b: number) => [
      project(1, { rank: a, targetDate: at(2) }),
      project(2, { rank: b, targetDate: at(2) }),
    ];
    const board = (a: number, b: number) =>
      projectBoard(
        input(projects(a, b), [first, second]),
        days,
        TODAY,
      ).active.map((row) => [row.id, row.fit.displaced]);
    expect(board(1, 2)).toEqual([
      [1, 0],
      [2, 60],
    ]);
    expect(board(2, 1)).toEqual([
      [2, 0],
      [1, 60],
    ]);
  });

  it('o dia cheio depois do prazo não conta duas vezes', () => {
    const late = mine(5, 120);
    expect(read([due(3)], [late], plans(60, { 5: [late] }))).toMatchObject({
      need: 120,
      displaced: 0,
      crowded: [],
    });
  });

  it('a margem que o plano já ocupa aparece na resposta', () => {
    const row = mine(1);
    expect(
      read([due(2)], [row], plans(60, { 1: [row] }, { reserve: 10 })),
    ).toMatchObject({ state: 'reserve', planReserve: 10, reserve: 0, need: 0 });
  });

  it('maior que qualquer dia: só cabe dividida', () => {
    const huge = task(10, { projectId: 1, estimatedMinutes: 300 });
    expect(read([due(6)], [huge], plans(60))).toMatchObject({
      state: 'fits',
      split: 1,
    });
    expect(
      read(
        [due(6)],
        [huge],
        plans((i) => (i === 3 ? 300 : 0)),
      ),
    ).toMatchObject({ state: 'fits', split: 0 });
    // A soma fecha, mas três de 40 min não entram inteiras em dois dias de 1 h.
    const three = [11, 12, 13].map((id) =>
      task(id, { projectId: 1, estimatedMinutes: 40 }),
    );
    expect(read([due(1)], three, plans(60))).toMatchObject({
      state: 'fits',
      split: 1,
      spare: 0,
    });
  });

  it('dia sem tempo informado não prova que cabe', () => {
    const row = mine(1);
    expect(
      read(
        [due(2)],
        [row],
        plans((i) => (i === 1 ? null : 60), { 1: [row] }),
      ),
    ).toMatchObject({ state: 'fits', unchecked: 60, provisional: true });
  });

  it('sem duração a resposta é provisória, para os dois lados', () => {
    const open = task(10, { projectId: 1, estimatedMinutes: null });
    const known = (minutes: number) =>
      task(11, { projectId: 1, estimatedMinutes: minutes });
    const days = plans(60);
    expect(read([due(0)], [known(60)], days).provisional).toBe(false);
    expect(read([due(1)], [open, known(60)], days)).toMatchObject({
      state: 'fits',
      provisional: true,
    });
    // Só falta por causa dos 15 min convencionais: talvez caiba.
    expect(read([due(0)], [open, known(60)], days)).toMatchObject({
      state: 'short',
      provisional: true,
    });
    // Já não cabe sem eles: não há dúvida.
    expect(read([due(0)], [open, known(90)], days)).toMatchObject({
      state: 'short',
      provisional: false,
    });
  });

  it('duração desconhecida acima só põe em dúvida o que ela pode mudar', () => {
    const projects = [
      project(1, { rank: 1, targetDate: at(1) }),
      project(2, { rank: 2, targetDate: at(1) }),
    ];
    const above = [
      task(10, { projectId: 1, estimatedMinutes: null }),
      task(11, { projectId: 1, estimatedMinutes: 60 }),
    ];
    const below = (minutes: number) =>
      read(
        projects,
        [...above, task(20, { projectId: 2, estimatedMinutes: minutes })],
        plans(60),
        1,
      );
    // 120 min livres, 75 guardados acima (15 deles por convenção).
    expect(below(30)).toMatchObject({ state: 'fits', provisional: true });
    expect(below(60)).toMatchObject({ missing: 15, provisional: true });
    expect(below(90)).toMatchObject({ missing: 45, provisional: false });
  });

  it('o que tem dia depois das 12 semanas ocupa o tempo daquele dia', () => {
    const far = mine(40);
    const errand = task(90, { plannedDate: at(40) });
    const loose = task(11, { projectId: 1, estimatedMinutes: 60 });
    // 42 dias de 1 h; dois compromissos de 1 h no mesmo dia.
    const fit = read([due(41)], [far, errand, loose], plans(60));
    expect(fit).toMatchObject({
      free: 41 * 60,
      displaced: 60,
      need: 120,
      crowded: [at(40)],
    });
  });

  it('prazo muito longe mantém a distância real e só diz o ritmo', () => {
    const one = [task(10, { projectId: 1, estimatedMinutes: 6000 })];
    const edge = read([due(729)], one, plans(60));
    expect(edge).toMatchObject({ state: 'fits', days: 730, approximate: true });
    const far = read([due(730)], one, plans(60));
    expect(far).toMatchObject({ state: 'far', days: 731, free: 0, spare: 0 });
    expect(read([due(1400)], one, plans(60))).toMatchObject({
      days: 1401,
      perWeek: 30,
    });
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
