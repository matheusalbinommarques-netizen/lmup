// Lote 4C (§8.6.4): por que esta é a próxima missão. Dados sintéticos.
import { describe, expect, it } from 'vitest';
import type { HeroProject } from './db';
import type { Occurrence } from './productivityTypes';
import { nearerDeadline, nextReason } from './nextReason';

const TODAY = '2026-12-14';
const row = (id: number, extra: Partial<Occurrence> = {}) =>
  ({
    id: `o${id}`,
    taskId: id,
    title: `Missão ${id}`,
    status: 'planned',
    ...extra,
  }) as Occurrence;
const project = (id: number, rank?: number) =>
  ({
    id,
    name: `Projeto ${id}`,
    status: 'em_andamento',
    rank,
  }) as HeroProject;
const base = {
  row: row(1),
  chosen: false,
  important: false,
  projects: [] as HeroProject[],
  ordered: true,
  today: TODAY,
};

describe('nextReason', () => {
  it('segue a ordem das regras', () => {
    const all = {
      ...base,
      row: row(1, { status: 'active', deadline: `${TODAY}T18:00` }),
      chosen: true,
      important: true,
      projectId: 1,
      projects: [project(1, 1), project(2, 2)],
    };
    expect(nextReason(all).kind).toBe('chosen');
    expect(nextReason({ ...all, chosen: false }).kind).toBe('running');
    const planned = {
      ...all,
      chosen: false,
      row: row(1, { deadline: `${TODAY}T18:00` }),
    };
    expect(nextReason(planned)).toEqual({
      kind: 'deadline',
      date: TODAY,
      time: '18:00',
    });
    expect(nextReason({ ...planned, row: row(1) }).kind).toBe('important');
    expect(nextReason({ ...planned, row: row(1), important: false })).toEqual({
      kind: 'project',
      name: 'Projeto 1',
      first: true,
    });
    expect(
      nextReason({ ...planned, row: row(1), important: false, projectId: 2 })
        .kind,
    ).toBe('order');
    expect(nextReason({ ...base, ordered: false }).kind).toBe('plan');
  });
  it('prazo só até amanhã; vencido também conta; formato inválido não', () => {
    const on = (deadline: string) =>
      nextReason({ ...base, row: row(1, { deadline }) }).kind;
    expect(on('2026-12-15T09:00')).toBe('deadline');
    expect(on('2026-12-16T09:00')).toBe('order');
    expect(on('2026-12-10T09:00')).toBe('deadline');
    expect(on('2026-12-14')).toBe('order');
  });
  it('só fala em nº 1 quando a pessoa definiu a ordem', () => {
    expect(
      nextReason({ ...base, projectId: 1, projects: [project(1), project(2)] })
        .kind,
    ).toBe('order');
    expect(
      nextReason({ ...base, projectId: 1, projects: [project(1)] }),
    ).toEqual({ kind: 'project', name: 'Projeto 1', first: false });
  });
});

describe('nearerDeadline', () => {
  const rows = [
    row(1),
    row(2, { deadline: '2026-12-18T18:00' }),
    row(3, { deadline: '2026-12-16T18:00' }),
    row(4, { deadline: '2026-12-14T18:00', status: 'completed' }),
    row(5, { deadline: '2027-03-01T18:00' }),
  ];
  it('cita o mais perto entre os abertos, até 7 dias', () => {
    expect(nearerDeadline(rows[0], rows, TODAY)).toEqual({
      title: 'Missão 3',
      date: '2026-12-16',
    });
    expect(nearerDeadline(rows[1], rows, TODAY)?.title).toBe('Missão 3');
    expect(nearerDeadline(rows[2], rows, TODAY)).toBeNull();
    expect(nearerDeadline(rows[0], [rows[0], rows[4]], TODAY)).toBeNull();
  });
});
