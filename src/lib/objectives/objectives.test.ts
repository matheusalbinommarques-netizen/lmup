import { describe, expect, it } from 'vitest';
import type { HeroProject, Task } from '$services/db';
import type {
  ExecutionRecord,
  Occurrence,
  Routine,
} from '$services/productivityTypes';
import {
  changeSummary,
  createObjective,
  linkProject,
  linkRoutine,
  linkTask,
  linkableTask,
  objectiveView,
  type Assessment,
  type Objective,
} from './objectives';

const today = '2026-12-07';
const task = (id: number, extra: Partial<Task> = {}) =>
  ({ id, title: `Missão ${id}`, completed: false, ...extra }) as Task;
const occurrence = (id: string, extra: Partial<Occurrence>) =>
  ({
    id,
    taskId: 0,
    originDate: today,
    plannedDate: today,
    status: 'planned',
    value: 0,
    ...extra,
  }) as Occurrence;
const record = (occurrenceId: string, minutes: number, localDate = today) =>
  ({
    id: `r-${occurrenceId}-${localDate}`,
    occurrenceId,
    minutes,
    localDate,
    correction: false,
  }) as ExecutionRecord;
const project: HeroProject = {
  id: 1,
  name: 'Certificação',
  status: 'em_andamento',
  createdAt: today,
  stages: [
    { id: 'a', title: 'Fundamentos' },
    { id: 'b', title: 'Simulados' },
  ],
};
// Seg, qua e sex; uma atividade por ocasião.
const routine = {
  id: 'rotina-estudo',
  name: 'Estudo',
  status: 'active',
  days: [1, 3, 5],
  startDate: '2026-11-01',
  entries: [{ taskId: 20, time: null, previousPlan: {} }],
} as unknown as Routine;

function base(): Objective {
  return createObjective({ name: '  Passar na certificação ' }, today, 'o1');
}

describe('prévia de objetivos', () => {
  it('só exige o nome e não cria progresso nem prazo', () => {
    const o = base();
    expect(o.name).toBe('Passar na certificação');
    expect(o).toMatchObject({
      status: 'ativo',
      projectIds: [],
      routineIds: [],
    });
    expect(o.deadline).toBeUndefined();
    expect(() => createObjective({ name: '   ' }, today, 'x')).toThrow();
  });

  it('vincula e desvincula sem duplicar', () => {
    let o = linkProject(linkProject(base(), 1), 1);
    o = linkRoutine(o, 'rotina-estudo');
    expect(o.projectIds).toEqual([1]);
    expect(linkProject(o, 1, false).projectIds).toEqual([]);
    expect(o.routineIds).toEqual(['rotina-estudo']);
  });

  it('separa esforço, progresso e resultado', () => {
    const o = linkRoutine(linkProject(base(), 1), 'rotina-estudo');
    const tasks = [
      task(10, { projectId: 1, projectStageId: 'a', completed: true }),
      task(11, { projectId: 1, projectStageId: 'b' }),
      task(20, { routineId: 'rotina-estudo', projectId: 1 }),
      task(30), // sem objetivo: não conta
    ];
    const occurrences = [
      occurrence('p1', {
        taskId: 10,
        status: 'completed',
        value: 1,
        completedLocalDate: '2026-12-01',
      }),
      occurrence('r1', {
        taskId: 20,
        routineId: 'rotina-estudo',
        originDate: '2026-12-02',
        status: 'completed',
        value: 1,
        completedLocalDate: '2026-12-02',
      }),
      occurrence('r2', {
        taskId: 20,
        routineId: 'rotina-estudo',
        originDate: '2026-12-04',
        status: 'planned',
      }),
      occurrence('r3', {
        taskId: 20,
        routineId: 'rotina-estudo',
        originDate: '2026-11-30',
        status: 'excused',
      }),
      occurrence('x1', {
        taskId: 30,
        status: 'completed',
        value: 1,
        completedLocalDate: '2026-12-03',
      }),
      // Concluída e desfeita (valor zero) não conta como esforço.
      occurrence('p0', {
        taskId: 11,
        status: 'completed',
        value: 0,
        completedLocalDate: '2026-12-03',
      }),
    ];
    const view = objectiveView(
      o,
      {
        tasks,
        occurrences,
        executionRecords: [
          record('p1', 50, '2026-12-01'),
          record('x1', 30, '2026-12-03'),
          record('r1', 25, '2026-12-02'),
        ],
        projects: [project],
        routines: [routine],
      },
      today,
    );
    expect(view.effort).toMatchObject({ completions: 2, minutes: 75, days: 2 });
    // Atividades e etapas são contagens distintas, sem porcentagem:
    // 2 atividades finitas (a de rotina fica fora, como na página do projeto
    // desde o §8.4), 1 concluída; etapa "a" concluída, "b" não.
    expect(view.progress.projects[0]).toMatchObject({
      missions: { done: 1, total: 2 },
      stages: { done: 1, total: 2, empty: 0, unstaged: 1 },
      expected: null,
      // Missão de rotina do mesmo projeto não vira "próxima ação".
      next: { taskId: 11 },
    });
    // Esforço do projeto: ocorrências das missões dele, inclusive a da rotina
    // que pertence ao projeto (p1 50 min + r1 25 min); x1 (sem projeto) fica fora.
    expect(view.progress.projects[0].effort).toMatchObject({
      completions: 2,
      minutes: 75,
    });
    // Ocasiões pela agenda de 10/11 a 06/12 (seg/qua/sex): 11; a dispensada
    // de 30/11 sai; hoje (seg) só contaria se concluída. Ocasião perdida conta
    // mesmo sem ocorrência materializada.
    expect(view.progress.routines[0]).toMatchObject({
      done: 1,
      opportunities: 10,
    });
    // Sem registro manual não há resultado, por mais esforço que exista.
    expect(view.result.latest).toBeNull();
    expect(view.result.value).toBeNull();
  });

  it('resultado vem só das avaliações registradas', () => {
    const o: Objective = {
      ...base(),
      indicator: {
        kind: 'quantitativo',
        unit: 'pontos',
        start: 40,
        target: 75,
      },
      entries: [
        { id: 'e1', date: '2026-11-20', assessment: 'avancou', value: 52 },
        { id: 'e2', date: '2026-12-05', assessment: 'igual', value: null },
      ],
    };
    const view = objectiveView(
      o,
      {
        tasks: [],
        occurrences: [],
        executionRecords: [],
        projects: [],
        routines: [],
      },
      today,
    );
    expect(view.result.latest?.id).toBe('e2');
    expect(view.result.value).toBe(52);
    expect(view.hasLinks).toBe(false);
    expect(view.effort.completions).toBe(0);
  });

  it('projeto sem etapas não mostra etapas e etapa vazia não conta', () => {
    const o = linkProject(base(), 1);
    const input = (p: HeroProject, tasks: Task[]) => ({
      tasks,
      occurrences: [],
      executionRecords: [],
      projects: [p],
      routines: [],
    });
    const plain = objectiveView(
      o,
      input({ ...project, stages: [], vision: '  Passar na prova ' }, [
        task(10, { projectId: 1, completed: true }),
      ]),
      today,
    );
    expect(plain.progress.projects[0]).toMatchObject({
      stages: null,
      missions: { done: 1, total: 1 },
      expected: 'Passar na prova',
    });
    const empty = objectiveView(
      o,
      input(project, [
        task(10, { projectId: 1, projectStageId: 'a', completed: true }),
      ]),
      today,
    );
    // "b" não tem missões: não conta como concluída.
    expect(empty.progress.projects[0].stages).toMatchObject({
      done: 1,
      total: 2,
      empty: 1,
      unstaged: 0,
    });
  });

  it('missão avulsa serve direto; a que entrou num projeto serve por ele', () => {
    const tasks = [
      task(40, { completed: true, status: 'completed' }),
      task(41, { plannedDate: '2026-12-09' }),
      task(42, { projectId: 9 }),
      task(43, {
        recurrence: { kind: 'daily', startDate: '2026-11-01' },
      } as Partial<Task>),
    ];
    const o = tasks.reduce((value, row) => linkTask(value, row.id!), base());
    const done = (id: string, taskId: number) =>
      occurrence(id, {
        taskId,
        status: 'completed',
        value: 1,
        completedLocalDate: '2026-12-05',
      });
    const view = objectiveView(
      o,
      {
        tasks,
        occurrences: [done('a', 40), done('b', 42), done('c', 43)],
        executionRecords: [],
        projects: [],
        routines: [],
      },
      today,
    );
    expect(view.progress.tasks).toMatchObject([
      { id: 40, done: true, repeats: false },
      { id: 41, done: false, when: '2026-12-09' },
      { id: 43, done: false, repeats: true, completions: 1 },
    ]);
    expect(view.effort.completions).toBe(2);
    expect(view.hasLinks).toBe(true);
    expect(tasks.filter(linkableTask).map((row) => row.id)).toEqual([41, 43]);
  });

  it('esforço fora da janela de 30 dias não entra', () => {
    const o = linkProject(base(), 1);
    const view = objectiveView(
      o,
      {
        tasks: [task(10, { projectId: 1 })],
        occurrences: [
          occurrence('old', {
            taskId: 10,
            status: 'completed',
            value: 1,
            completedLocalDate: '2026-10-01',
          }),
        ],
        executionRecords: [record('old', 40, '2026-10-01')],
        projects: [project],
        routines: [],
      },
      today,
    );
    expect(view.effort).toMatchObject({ completions: 0, minutes: 0, days: 0 });
  });
});

describe('resumo do que mudou', () => {
  const entry = (date: string, assessment: Assessment | null) => ({
    id: `${date}-${assessment}`,
    date,
    assessment,
    value: null,
    note: '',
    adjustment: '',
    createdAt: date,
  });
  const row = (
    status: Objective['status'],
    ...entries: ReturnType<typeof entry>[]
  ) => ({ status, entries }) as Pick<Objective, 'status' | 'entries'>;

  it('usa só a última avaliação de cada objetivo em aberto, no período', () => {
    expect(
      changeSummary(
        [
          row(
            'ativo',
            entry('2026-11-20', 'recuou'),
            entry('2026-12-01', 'avancou'),
          ),
          row('pausado', entry('2026-12-02', 'avancou')),
          row('ativo', entry('2026-12-03', 'recuou')),
          // Só anotação não é avaliação.
          row('ativo', entry('2026-12-04', null)),
          // Fora dos 30 dias, no futuro ou encerrado: não entra.
          row('ativo', entry('2026-11-07', 'recuou')),
          row('ativo', entry('2026-12-08', 'recuou')),
          row('encerrado', entry('2026-12-05', 'recuou')),
        ],
        today,
      ),
    ).toEqual({ text: '2 avançaram, 1 recuou', open: 6 });
  });

  it('o primeiro dia dos 30 conta, e sem avaliação não há texto', () => {
    expect(
      changeSummary([row('ativo', entry('2026-11-08', 'igual'))], today).text,
    ).toBe('1 sem mudança');
    expect(changeSummary([row('ativo')], today)).toEqual({ text: '', open: 1 });
    expect(changeSummary([], today)).toEqual({ text: '', open: 0 });
  });
});
