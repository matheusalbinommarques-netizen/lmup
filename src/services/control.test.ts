import { describe, expect, it } from 'vitest';
import type { ActivityEvent, HeroProject, Task } from './db';
import type { ExecutionRecord, Occurrence } from './productivityTypes';
import { createObjective } from '$lib/objectives/objectives';
import { areaTimeText, controlView, type ControlInput } from './control';

const TODAY = '2026-11-16';
const task = (id: number, extra: Partial<Task> = {}) =>
  ({
    id,
    title: `Missão ${id}`,
    areaId: 1,
    completed: false,
    archived: false,
    ...extra,
  }) as Task;
const event = (id: string, date: string, taskId: number, extra = {}) =>
  ({ id, date, kind: 'task', taskId, ...extra }) as unknown as ActivityEvent;
const row = (id: string, taskId: number, extra = {}) =>
  ({
    id,
    taskId,
    areaId: 1,
    value: 1,
    status: 'completed',
    completedLocalDate: '2026-11-10',
    ...extra,
  }) as unknown as Occurrence;
const record = (
  occurrenceId: string,
  localDate: string,
  minutes: number | null,
  extra = {},
) =>
  ({
    occurrenceId,
    localDate,
    minutes,
    correction: false,
    ...extra,
  }) as unknown as ExecutionRecord;
const project = (id: number, extra: Partial<HeroProject> = {}) =>
  ({
    id,
    name: `Projeto ${id}`,
    status: 'em_andamento',
    createdAt: '2026-08-01T12:00:00.000Z',
    ...extra,
  }) as HeroProject;

const input = (extra: Partial<ControlInput> = {}): ControlInput => ({
  areas: [
    { id: 1, nome: 'Estudos', domain: 'knowledge' },
    { id: 2, nome: 'Casa', domain: 'home' },
  ] as ControlInput['areas'],
  profile: {
    lifeWheel: {
      version: 1,
      checkins: [
        { at: '2026-10-20T12:00:00.000Z', ratings: { home: 5 } },
        { at: '2026-11-12T12:00:00.000Z', ratings: { home: 7 } },
      ],
      focus: { home: { since: '2026-10-01T12:00:00.000Z' } },
    } as never,
  },
  tasks: [
    task(1, { projectId: 10, completed: true }),
    task(2, { projectId: 10 }),
    task(3, { areaId: 2 }),
  ],
  events: [
    event('a', '2026-11-10', 1, { occurrenceId: 'o1', areaId: 1 }),
    event('b', '2026-11-12', 3, { occurrenceId: 'o2', areaId: 2 }),
    event('c', '2026-11-13', 3, { occurrenceId: 'o3', areaId: 2 }),
    event('estornada', '2026-11-13', 3, { reversedAt: '2026-11-13' }),
    event('antes', '2026-10-10', 3, { areaId: 2 }),
    event('primeira', '2026-08-10', 3, { areaId: 2 }),
  ],
  occurrences: [
    row('o1', 1, { estimatedMinutes: 60 }),
    row('o2', 3, { areaId: 2, estimatedMinutes: 25 }),
    row('o3', 3, { areaId: 2 }),
  ],
  executionRecords: [
    record('o1', '2026-11-10', 50),
    record('o1', '2026-11-10', 15, { correction: true }),
  ],
  projects: [project(10)],
  routines: [],
  objectives: [],
  ...extra,
});

describe('tempo por área', () => {
  it('separa medido de estimado e não conta a mesma missão duas vezes', () => {
    const { areas } = controlView(input(), TODAY);
    // Medida: a duração prevista (60) não entra.
    expect(areas[0]).toMatchObject({
      name: 'Estudos',
      measured: 50,
      estimated: 0,
      unknown: 0,
      focus: false,
    });
    expect(areas[1]).toMatchObject({
      name: 'Casa',
      measured: 0,
      estimated: 25,
      unknown: 1,
      focus: true,
    });
    expect(areaTimeText(areas[1])).toBe('25 min estimados · 1 sem tempo');
  });
  it('a soma das áreas fecha com o resumo', () => {
    const view = controlView(input(), TODAY);
    const sum = (key: 'measured' | 'estimated' | 'completions') =>
      view.areas.reduce((total, area) => total + area[key], 0);
    expect(sum('measured')).toBe(view.total.measured);
    expect(sum('estimated')).toBe(view.total.estimated);
    expect(sum('completions')).toBe(view.total.completions);
  });
  it('área em foco sem registro continua na lista, sem rótulo', () => {
    const { areas } = controlView(input({ events: [] }), TODAY);
    const home = areas.find((area) => area.name === 'Casa')!;
    expect(home).toMatchObject({ total: 0, focus: true });
    expect(areaTimeText(home)).toBe('Nada registrado');
  });
});

describe('resumo e comparação', () => {
  it('conta só o que vale no período e mostra o anterior', () => {
    const view = controlView(input(), TODAY);
    expect(view.total).toMatchObject({ completions: 3, days: 3 });
    expect(view.previous).toMatchObject({ completions: 1 });
    expect(controlView(input(), TODAY, 7).total.completions).toBe(3);
  });
  it('sem histórico que cubra o período anterior, não compara', () => {
    expect(controlView(input(), TODAY, 90).previous).toBeNull();
    expect(
      controlView(input({ events: [], executionRecords: [] }), TODAY).previous,
    ).toBeNull();
  });
});

describe('esforço, progresso e resultado em colunas', () => {
  it('projeto aberto: progresso não vira resultado', () => {
    expect(controlView(input(), TODAY).projects).toEqual([
      expect.objectContaining({
        name: 'Projeto 10',
        effort: '1 conclusão · 50 min medidos',
        progress: '1 de 2 missões',
        result: 'Em aberto',
      }),
    ]);
  });
  it('encerrados no período entram com o resultado escrito; antigos não', () => {
    const { projects } = controlView(
      input({
        projects: [
          project(10),
          project(11, {
            status: 'concluido',
            closedAt: '2026-11-05T12:00:00.000Z',
            outcome: {
              kind: 'result',
              at: '2026-11-05T12:00:00.000Z',
              result: 'Quarto pintado',
            },
          }),
          project(12, {
            status: 'arquivado',
            closedAt: '2026-11-06T12:00:00.000Z',
            outcome: { kind: 'dropped', at: '2026-11-06T12:00:00.000Z' },
          }),
          project(13, {
            status: 'concluido',
            closedAt: '2026-06-01T12:00:00.000Z',
          }),
        ],
      }),
      TODAY,
    );
    expect(projects.map((item) => [item.name, item.result])).toEqual([
      ['Projeto 10', 'Em aberto'],
      ['Projeto 11', 'Quarto pintado'],
      ['Projeto 12', 'Deixado de lado em 06/11'],
    ]);
  });
  it('foco: o resultado é o sentimento registrado, com o anterior', () => {
    expect(controlView(input(), TODAY).focus).toEqual([
      expect.objectContaining({
        effort: '2 conclusões · em 2 dias',
        progress: 'Sem projeto ativo nesta área',
        result: 'Sentimento 7 em 12/11 (antes, 5)',
      }),
    ]);
  });
  it('objetivo usa os vínculos e só a pessoa registra resultado', () => {
    const base = createObjective(
      { name: 'Passar na prova', projectIds: [10] },
      '2026-10-01T12:00:00.000Z',
      'obj',
    );
    const [without] = controlView(
      input({ objectives: [base] }),
      TODAY,
    ).objectives;
    expect(without).toMatchObject({
      effort: '1 conclusão · 50 min medidos',
      progress: '1 de 2 missões',
      result: 'Sem avaliação ainda',
    });
    const [rated] = controlView(
      input({
        objectives: [
          {
            ...base,
            entries: [{ id: 'e', date: '2026-11-09', assessment: 'avancou' }],
          },
          { ...base, id: 'pausado', status: 'pausado' },
        ],
      }),
      TODAY,
    ).objectives;
    expect(rated.result).toBe('Avançou em 09/11');
  });
});
