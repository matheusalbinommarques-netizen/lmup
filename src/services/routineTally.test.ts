import { describe, expect, it } from 'vitest';
import type { Occurrence } from './productivityTypes';
import { routineTally } from './routineTally';

// Segunda-feira; as 4 semanas vão de 10/11 a 07/12.
const today = '2026-12-07';
const routine = {
  id: 'r',
  days: [1, 3, 5],
  startDate: '2026-01-01',
  entries: [{ taskId: 1, time: '07:00', previousPlan: {} }],
};
const row = (
  originDate: string,
  status: Occurrence['status'],
  extra: Partial<Occurrence> = {},
) =>
  ({
    id: `1|${originDate}`,
    taskId: 1,
    routineId: 'r',
    originDate,
    status,
    ...extra,
  }) as Occurrence;

describe('conta de 4 semanas da rotina', () => {
  it('conta a ocasião perdida mesmo sem ocorrência gravada', () => {
    expect(routineTally(routine, [], today)).toEqual({
      done: 0,
      opportunities: 11,
    });
  });

  it('hoje só entra quando concluído; dispensada não é ocasião', () => {
    const rows = [row('2026-12-04', 'completed'), row('2026-11-30', 'excused')];
    expect(routineTally(routine, rows, today)).toEqual({
      done: 1,
      opportunities: 10,
    });
    expect(
      routineTally(routine, [...rows, row(today, 'completed')], today),
    ).toEqual({ done: 2, opportunities: 11 });
  });

  it('cada atividade pode ter os próprios dias', () => {
    const two = {
      ...routine,
      entries: [
        ...routine.entries,
        { taskId: 2, time: null, days: [0], previousPlan: {} },
      ],
    };
    expect(routineTally(two, [], today).opportunities).toBe(15);
  });

  it('começa na data de início e ignora outras rotinas e substituídas', () => {
    const late = { ...routine, startDate: '2026-12-02' };
    const rows = [
      row('2026-12-04', 'completed', { supersededBy: 'x' }),
      row('2026-12-02', 'completed', { routineId: 'outra' }),
    ];
    expect(routineTally(late, rows, today)).toEqual({
      done: 0,
      opportunities: 2,
    });
  });
});
