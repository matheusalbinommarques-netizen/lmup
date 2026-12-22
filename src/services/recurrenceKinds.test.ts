import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type Task, type TaskRecurrence } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { saveRoutine } from './routineService';
import {
  changeOccurrence,
  currentOccurrences,
  ensureOccurrence,
  makeOccurrence,
  plannedOccurrences,
  recordProgress,
} from './occurrenceService';
import { completeTask, undoTask } from './taskService';
import { changeToday } from './dailyPlanningService';
import { planTask } from './journeyService';
import { readJourneySnapshot } from './journeyQuery';
import { reconcileProductivity } from './productivityLifecycle';
import { moveToDay } from './week';
import {
  previewTaskRemoval,
  removeTask,
  restoreArchivedTask,
} from './taskRemoval';
import {
  createJourneyBackup,
  createPreviousVersionBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';
import {
  nextPlannedDate,
  recurrenceLabel,
  scheduledOn,
  validateMissedPolicy,
  validateRecurrence,
} from './recurrence';
import { cycleDate } from './operationalPlanning';
import { weekGoal } from './frequency';
import { todayView } from '$lib/journey/todayView';

const at = (day: string, time = '09:00:00') =>
  vi.setSystemTime(new Date(`${day}T${time}`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2027-01-01');
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

const create = (
  recurrence: TaskRecurrence,
  extra: Partial<Parameters<typeof saveTaskDefinition>[0]> = {},
) =>
  saveTaskDefinition({
    title: 'Missão',
    requestId: crypto.randomUUID(),
    plannedDate: recurrence.startDate,
    recurrence,
    ...extra,
  });
const edit = async (
  id: number,
  extra: Partial<Parameters<typeof saveTaskDefinition>[0]>,
) => {
  const task = (await db.tasks.get(id))!;
  return saveTaskDefinition({
    title: task.title,
    requestId: crypto.randomUUID(),
    editId: id,
    expectedRevision: task.definitionRevision,
    ...extra,
  });
};
const monthly = (monthDay: number, startDate = '2027-01-01', every?: number) =>
  ({ kind: 'monthly', startDate, monthDay, every }) as TaskRecurrence;
const goal = (daysPerWeek: number, startDate = '2027-01-01') =>
  ({ kind: 'frequency', startDate, daysPerWeek }) as TaskRecurrence;
const bare = (recurrence: TaskRecurrence) => ({ id: 1, recurrence }) as Task;
const origins = async (id: number, day: string) =>
  (await currentOccurrences(day, id)).map((row) => row.originDate);
const view = async (day: string) =>
  todayView(await readJourneySnapshot(), day, new Date(`${day}T09:00:00`));
const planned = async (day: string) =>
  (await view(day)).planned.map((row) => [row.originDate, row.status]);
const receipts = async (id: number) =>
  (await db.activityEvents.where('taskId').equals(id).toArray()).filter(
    (event) => event.kind === 'task' && !event.reversedAt,
  );
const complete = async (id: number, origin: string) => {
  const row = await ensureOccurrence(id, origin);
  return recordProgress({
    requestId: `complete:${row.id}:${row.revision}`,
    occurrenceId: row.id,
    expectedRevision: row.revision,
    value: 1,
    executedAt: new Date().toISOString(),
  });
};

describe('padrões', () => {
  const days = (recurrence: TaskRecurrence, count: number, from: string) => {
    const result: string[] = [];
    let day: string | null = from;
    while (result.length < count) {
      day = nextPlannedDate(bare(recurrence), day!);
      if (!day) break;
      result.push(day);
    }
    return result;
  };
  it('dia 31 cai no último dia dos meses curtos e volta ao 31, inclusive em ano bissexto', () => {
    expect(days(monthly(31, '2027-01-31'), 5, '2027-01-01')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
    expect(days(monthly(30, '2028-01-30'), 2, '2028-01-30')).toEqual([
      '2028-02-29',
      '2028-03-30',
    ]);
    expect(validateRecurrence(monthly(31, '2027-02-28'))!.monthDay).toBe(31);
  });
  it('a cada N meses conta do mês de início e atravessa o ano', () => {
    expect(days(monthly(10, '2027-11-10', 3), 3, '2027-11-01')).toEqual([
      '2027-11-10',
      '2028-02-10',
      '2028-05-10',
    ]);
    expect(days(monthly(15, '2027-03-15', 12), 2, '2027-03-15')).toEqual([
      '2028-03-15',
      '2029-03-15',
    ]);
  });
  it('dia da semana no mês: 1ª segunda e última sexta', () => {
    const nth = (weekday: number, order: number, startDate = '2027-01-01') =>
      ({
        kind: 'monthly',
        startDate,
        weekday,
        nth: order,
      }) as TaskRecurrence;
    expect(days(nth(1, 1), 3, '2026-12-31')).toEqual([
      '2027-01-04',
      '2027-02-01',
      '2027-03-01',
    ]);
    expect(days(nth(5, -1), 4, '2026-12-31')).toEqual([
      '2027-01-29',
      '2027-02-26',
      '2027-03-26',
      '2027-04-30',
    ]);
    // O ciclo mais longo possível (35 dias) continua aberto até a véspera.
    expect(cycleDate(bare(nth(5, -1)), '2027-04-29')).toBe('2027-03-26');
    expect(validateRecurrence(nth(5, -1))).toEqual(nth(5, -1));
    expect(recurrenceLabel({ recurrence: nth(5, -1) })).toBe(
      'Todo mês · última sexta',
    );
    expect(recurrenceLabel({ recurrence: nth(6, 2) })).toBe(
      'Todo mês · 2º sábado',
    );
    for (const value of [nth(7, 1), nth(1, 5), { ...nth(1, 1), monthDay: 3 }])
      expect(() => validateRecurrence(value)).toThrow();
  });
  it('intervalo é contado da data inicial, não da última conclusão', async () => {
    const rule = {
      kind: 'interval',
      startDate: '2027-01-01',
      everyDays: 10,
    } as TaskRecurrence;
    expect(days(rule, 3, '2027-01-01')).toEqual([
      '2027-01-11',
      '2027-01-21',
      '2027-01-31',
    ]);
    const id = await create(rule);
    // Feita com quatro dias de atraso: a próxima não muda.
    at('2027-01-05');
    expect(await origins(id, '2027-01-05')).toEqual(['2027-01-01']);
    await complete(id, '2027-01-01');
    expect(nextPlannedDate((await db.tasks.get(id))!, '2027-01-05')).toBe(
      '2027-01-11',
    );
  });
  it('o ciclo aberto é encontrado além de 7 dias só nos tipos novos', () => {
    const task = bare(monthly(5));
    expect(cycleDate(task, '2027-02-04')).toBe('2027-01-05');
    expect(cycleDate(task, '2027-02-05')).toBe('2027-02-05');
    expect(cycleDate(bare(monthly(5, '2027-01-05', 12)), '2028-01-04')).toBe(
      '2027-01-05',
    );
  });
  it('recusa valores fora das regras e normaliza o que guarda', () => {
    const invalid = [
      { kind: 'monthly', startDate: '2027-01-01' },
      { kind: 'monthly', startDate: '2027-01-01', monthDay: 32 },
      { kind: 'monthly', startDate: '2027-01-01', monthDay: 1, every: 13 },
      { kind: 'interval', startDate: '2027-01-01', everyDays: 0 },
      { kind: 'interval', startDate: '2027-01-01', everyDays: 1.5 },
      { kind: 'frequency', startDate: '2027-01-01', daysPerWeek: 8 },
      { kind: 'frequency', startDate: '2027-01-01', daysPerWeek: '3' },
      { kind: 'sessions', startDate: '2027-01-01' },
    ];
    for (const value of invalid)
      expect(() => validateRecurrence(value as TaskRecurrence)).toThrow();
    expect(validateRecurrence({ ...monthly(5), every: 1, days: [1] })).toEqual({
      kind: 'monthly',
      startDate: '2027-01-01',
      monthDay: 5,
    });
    expect(() => validateMissedPolicy('sempre', monthly(5))).toThrow();
    expect(validateMissedPolicy('keep', goal(3))).toBeUndefined();
    expect(validateMissedPolicy('keep', null)).toBeUndefined();
  });
  it('tem rótulos claros, com a meta em dias', () => {
    const label = (recurrence: TaskRecurrence) =>
      recurrenceLabel({ recurrence });
    expect(label(monthly(5))).toBe('Todo mês · dia 5');
    expect(label(monthly(5, '2027-01-05', 3))).toBe('A cada 3 meses · dia 5');
    expect(
      label({ kind: 'interval', startDate: '2027-01-01', everyDays: 15 }),
    ).toBe('A cada 15 dias');
    expect(label(goal(3))).toBe('3 dias por semana');
    expect(label(goal(1))).toBe('1 dia por semana');
  });
  it('"fazer hoje" não move a data que ancora o padrão', async () => {
    const id = await create(monthly(20, '2027-01-20'));
    await planTask(id, true);
    const task = (await db.tasks.get(id))!;
    expect(task.recurrence!.startDate).toBe('2027-01-20');
    expect(scheduledOn(task, '2027-01-01')).toBe(true);
    expect(await origins(id, '2027-01-01')).toEqual(['2027-01-01']);
  });
});

describe('as repetições existentes não mudam', () => {
  it.each([
    { kind: 'daily', startDate: '2027-01-01' },
    { kind: 'weekdays', startDate: '2027-01-01', days: [1, 3, 5] },
    { kind: 'weekly', startDate: '2027-01-01', days: [2] },
  ] as TaskRecurrence[])('$kind', async (recurrence) => {
    expect(validateRecurrence(recurrence)).toEqual(recurrence);
    const id = await create(recurrence);
    expect(await db.tasks.get(id)).not.toHaveProperty('missedPolicy');
    for (let n = 1; n <= 21; n++) {
      const day = `2027-01-${String(n).padStart(2, '0')}`;
      // A regra de antes, escrita por extenso: o dia previsto mais recente.
      let expected: string | null = null;
      for (let back = 0; back < 7 && !expected; back++) {
        const date = new Date(`${day}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() - back);
        const key = date.toISOString().slice(0, 10);
        if (
          key >= '2027-01-01' &&
          (recurrence.kind === 'daily' ||
            recurrence.days!.includes(date.getUTCDay()))
        )
          expected = key;
      }
      expect(await origins(id, day)).toEqual(expected ? [expected] : []);
    }
  });
  it('a não feita continua sendo substituída pela próxima', async () => {
    const id = await create({
      kind: 'weekly',
      startDate: '2027-01-01',
      days: [1],
    });
    at('2027-01-04');
    await ensureOccurrence(id, '2027-01-04');
    at('2027-01-11');
    await reconcileProductivity();
    expect((await db.occurrences.toArray())[0].supersededBy).toBe('2027-01-11');
    expect(await origins(id, '2027-01-11')).toEqual(['2027-01-11']);
  });
});

describe('não acumula (expire)', () => {
  it('vale só no próprio dia e não deixa nada para os seguintes', async () => {
    const id = await create(
      { kind: 'weekdays', startDate: '2027-01-01', days: [1, 4] },
      { missedPolicy: 'expire' },
    );
    expect(await origins(id, '2027-01-04')).toEqual(['2027-01-04']);
    expect(await origins(id, '2027-01-05')).toEqual([]);
    expect(await origins(id, '2027-01-07')).toEqual(['2027-01-07']);
  });
  it('levada para outro dia, aparece só nele', async () => {
    const id = await create(
      { kind: 'weekdays', startDate: '2027-01-01', days: [1, 4] },
      { missedPolicy: 'expire' },
    );
    at('2027-01-04');
    const [row] = await currentOccurrences('2027-01-04', id);
    await moveToDay(row, '2027-01-06', 'move');
    expect(await origins(id, '2027-01-05')).toEqual([]);
    expect(await origins(id, '2027-01-06')).toEqual(['2027-01-04']);
    at('2027-01-06');
    expect(await completeTask(id)).toBeTruthy();
    expect(await completeTask(id)).toBeNull();
    expect(await receipts(id)).toHaveLength(1);
    expect(await planned('2027-01-06')).toEqual([['2027-01-04', 'completed']]);
    expect(await origins(id, '2027-01-08')).toEqual([]);
  });
});

describe('pendente até resolver (keep)', () => {
  const rent = () => create(monthly(5, '2027-01-05'), { missedPolicy: 'keep' });
  it('sem vínculo direto só aceita recibo antigo que identifique uma única data', async () => {
    const id = await rent();
    at('2027-02-06');
    const receipt = (await complete(id, '2027-01-05'))!;
    const data = await readJourneySnapshot();
    const row = data.plannedToday.find((r) => r.originDate === '2027-01-05')!;
    const legacyRow = { ...row, completionEventId: undefined };
    const single = { ...receipt, occurrenceId: undefined };
    const dated = todayView({ ...data, events: [single] }, '2027-02-06');
    expect(dated.completionOf(legacyRow)).toEqual(single);
    const ambiguous = todayView(
      { ...data, events: [{ ...single, occurrenceDate: undefined }] },
      '2027-02-06',
    );
    expect(ambiguous.completionOf(legacyRow)).toBeUndefined();
    const duplicate = todayView(
      { ...data, events: [single, { ...single, id: 'outro-recibo' }] },
      '2027-02-06',
    );
    expect(duplicate.completionOf(legacyRow)).toBeUndefined();
  });
  it.each([
    ['2027-01-05', '2027-02-05'],
    ['2027-02-05', '2027-01-05'],
  ])(
    'desfazer %s preserva a outra conclusão, de %s, e o saldo dela',
    async (target, other) => {
      const id = await rent();
      at('2027-02-06');
      const kept = (await complete(id, other))!;
      const undone = (await complete(id, target))!;
      const before = await view('2027-02-06');
      const row = before.planned.find((r) => r.originDate === target)!;
      expect(before.completionOf(row)?.id).toBe(undone.id);
      expect(
        before.completionOf({ ...row, completionEventId: kept.id }),
      ).toBeUndefined();
      await undoTask(id, undone.id);
      const after = await view('2027-02-06');
      expect(after.completedEvents.map((e) => e.id)).toEqual([kept.id]);
      expect(after.pending.map((r) => r.originDate)).toEqual([target]);
      expect((await db.profile.get(1))!.rewardDebt).toEqual(undone.reward);
      // Uma aba antiga não pode estornar uma nova conclusão da mesma data.
      const again = (await complete(id, target))!;
      const profile = await db.profile.get(1);
      await expect(undoTask(id, undone.id)).rejects.toThrow('conclusão mudou');
      expect(await db.profile.get(1)).toEqual(profile);
      expect((await db.occurrences.get(row.id))!.completionEventId).toBe(
        again.id,
      );
      expect(await db.executionRecords.count()).toBe(4);
    },
  );
  it('a próxima não apaga a anterior; cada uma é uma ocorrência com um recibo', async () => {
    const id = await rent();
    at('2027-03-10');
    await reconcileProductivity();
    expect(await planned('2027-03-10')).toEqual(
      expect.arrayContaining([
        ['2027-01-05', 'planned'],
        ['2027-02-05', 'planned'],
        ['2027-03-05', 'planned'],
      ]),
    );
    expect(await complete(id, '2027-01-05')).toBeTruthy();
    const after = await view('2027-03-10');
    expect(
      after.planned.map((row) => [row.originDate, row.status]).sort(),
    ).toEqual([
      ['2027-01-05', 'completed'],
      ['2027-02-05', 'planned'],
      ['2027-03-05', 'planned'],
    ]);
    expect(after.completed).toBe(1);
    await complete(id, '2027-03-05');
    expect((await view('2027-03-10')).completedEvents).toHaveLength(2);
    expect(await receipts(id)).toHaveLength(2);
    // No dia seguinte só resta o que está em aberto.
    at('2027-03-11');
    expect(await planned('2027-03-11')).toEqual([['2027-02-05', 'planned']]);
    await complete(id, '2027-02-05');
    at('2027-03-12');
    expect(await planned('2027-03-12')).toEqual([]);
  });
  it('repetir a conclusão não duplica registro nem recompensa', async () => {
    const id = await rent();
    at('2027-02-06');
    const row = await ensureOccurrence(id, '2027-01-05');
    const input = {
      requestId: 'uma-vez',
      occurrenceId: row.id,
      expectedRevision: row.revision,
      value: 1,
      executedAt: new Date().toISOString(),
    };
    await recordProgress(input);
    const profile = await db.profile.get(1);
    await recordProgress(input);
    await expect(
      recordProgress({ ...input, requestId: 'outra-aba' }),
    ).rejects.toThrow();
    expect(await db.profile.get(1)).toEqual(profile);
    expect(await receipts(id)).toHaveLength(1);
    expect(await db.executionRecords.count()).toBe(1);
  });
  it('a recompensa é a mesma de qualquer missão do mesmo esforço', async () => {
    const id = await rent();
    const single = await create({ kind: 'daily', startDate: '2027-01-05' });
    at('2027-01-05');
    const a = await complete(id, '2027-01-05');
    const b = await complete(single, '2027-01-05');
    expect(a!.reward.xp).toBe(b!.reward.xp);
    expect(a!.baseXp).toBe(b!.baseXp);
  });
  it('dispensar resolve; tirar de hoje só adia', async () => {
    const id = await rent();
    at('2027-02-06');
    const [current] = await currentOccurrences('2027-02-06', id);
    await changeToday({
      row: current,
      action: 'remove',
      day: '2027-02-06',
      requestId: 'tirar',
    });
    expect(await planned('2027-02-06')).toEqual([['2027-01-05', 'planned']]);
    const old = await ensureOccurrence(id, '2027-01-05');
    await changeOccurrence(
      old.id,
      old.revision,
      { status: 'discarded' },
      'dispensar',
    );
    at('2027-02-07');
    expect(await planned('2027-02-07')).toEqual([['2027-02-05', 'planned']]);
  });
  it('remarcada para depois da próxima, volta no dia escolhido', async () => {
    const id = await rent();
    at('2027-02-01');
    const [row] = await currentOccurrences('2027-02-01', id);
    await moveToDay(row, '2027-02-08', 'move');
    at('2027-02-05');
    await reconcileProductivity();
    expect(await planned('2027-02-05')).toEqual([['2027-02-05', 'planned']]);
    at('2027-02-08');
    expect(
      (await planned('2027-02-08')).map(([origin]) => origin).sort(),
    ).toEqual(['2027-01-05', '2027-02-05']);
  });
  it('mudar o dia ou a regra vale dali em diante', async () => {
    const id = await rent();
    at('2027-01-10');
    await edit(id, { title: 'Aluguel', recurrence: monthly(20, '2027-01-20') });
    expect((await db.tasks.get(id))!.missedPolicy).toBe('keep');
    expect(await origins(id, '2027-01-25')).toEqual([
      '2027-01-20',
      '2027-01-05',
    ]);
    at('2027-01-26');
    await edit(id, { missedPolicy: null });
    expect(await db.tasks.get(id)).not.toHaveProperty('missedPolicy');
    // As antigas seguem pendentes; as novas são substituídas como sempre.
    expect(await origins(id, '2027-03-21')).toEqual([
      '2027-03-20',
      '2027-01-05',
      '2027-01-20',
    ]);
  });
  it('editar só o título não mexe no padrão nem na regra', async () => {
    const id = await rent();
    const before = (await db.tasks.get(id))!;
    await edit(id, { title: 'Aluguel' });
    const after = (await db.tasks.get(id))!;
    expect(after.recurrence).toEqual(before.recurrence);
    expect(after.missedPolicy).toBe('keep');
    // A pendente, aberta desde antes da edição, mostra o nome corrigido.
    at('2027-02-10');
    await edit(id, { title: 'Aluguel e condomínio' });
    expect(
      (await currentOccurrences('2027-02-10', id)).map((row) => row.title),
    ).toEqual(['Aluguel e condomínio', 'Aluguel e condomínio']);
  });
  it('pausa e restauração: o período parado não gera pendência e as antigas voltam', async () => {
    const id = await rent();
    at('2027-01-10');
    const preview = await previewTaskRemoval(id);
    await removeTask(id, preview.token, 'arquivar', 'archive');
    expect(await origins(id, '2027-03-10')).toEqual([]);
    at('2027-03-10');
    await restoreArchivedTask(id, 'restaurar');
    expect(await origins(id, '2027-03-10')).toEqual(['2027-01-05']);
    expect(await origins(id, '2027-04-05')).toEqual([
      '2027-04-05',
      '2027-01-05',
    ]);
  });
  it('entrar numa rotina guarda a regra e sair dela a devolve', async () => {
    const id = await rent();
    const before = (await db.tasks.get(id))!;
    const base = {
      id: 'manha',
      name: 'Manhã',
      days: [1],
      startDate: '2027-01-01',
    };
    await saveRoutine({ ...base, entries: [{ taskId: id, time: null }] });
    const inside = (await db.tasks.get(id))!;
    expect(inside.recurrence!.kind).toBe('weekdays');
    expect(inside.missedPolicy).toBeUndefined();
    await saveRoutine({ ...base, entries: [], expectedRevision: 1 });
    const after = (await db.tasks.get(id))!;
    expect(after.recurrence).toEqual(before.recurrence);
    expect(after.missedPolicy).toBe('keep');
  });
  it('nada é inferido antes de a missão existir', async () => {
    at('2027-06-10');
    const id = await create(monthly(5, '2027-01-05'), { missedPolicy: 'keep' });
    expect(await origins(id, '2027-06-10')).toEqual([]);
  });
});

describe('repetição com fim (endDate)', () => {
  const end = async (id: number, endDate: string) =>
    edit(id, {
      recurrence: { ...(await db.tasks.get(id))!.recurrence!, endDate },
    });

  it('depois do fim nada novo aparece, em qualquer tipo', () => {
    const rules: TaskRecurrence[] = [
      { kind: 'daily', startDate: '2027-01-01' },
      { kind: 'weekdays', startDate: '2027-01-01', days: [1, 3] },
      monthly(10),
      { kind: 'interval', startDate: '2027-01-01', everyDays: 15 },
      goal(3),
    ];
    for (const rule of rules) {
      const kept = validateRecurrence({ ...rule, endDate: '2027-01-20' })!;
      expect(kept.endDate).toBe('2027-01-20');
      for (let day = 21; day <= 31; day++)
        expect(scheduledOn(bare(kept), `2027-01-${day}`)).toBe(false);
      expect(nextPlannedDate(bare(kept), '2027-01-20')).toBeNull();
    }
    expect(() =>
      validateRecurrence({ ...monthly(10), endDate: '2027-02-30' }),
    ).toThrow();
    expect(
      recurrenceLabel(bare({ ...monthly(10), endDate: '2027-01-20' })),
    ).toBe('Todo mês · dia 10 · até 20/01/2027');
  });

  it('o que ficou aberto continua aberto, sem data de validade', async () => {
    const kept = await create(monthly(10), { missedPolicy: 'keep' });
    const usual = await create({
      kind: 'weekdays',
      startDate: '2027-01-01',
      days: [1],
    });
    const habit = await create(
      { kind: 'daily', startDate: '2027-01-01' },
      { missedPolicy: 'expire' },
    );
    at('2027-02-12');
    for (const id of [kept, usual, habit]) await end(id, '2027-02-11');
    at('2027-06-01');
    expect((await origins(kept, '2027-06-01')).sort()).toEqual([
      '2027-01-10',
      '2027-02-10',
    ]);
    expect(await origins(usual, '2027-06-01')).toEqual(['2027-02-08']);
    expect(await origins(habit, '2027-06-01')).toEqual([]);
    await complete(usual, '2027-02-08');
    expect(await receipts(usual)).toHaveLength(1);
    expect((await planned('2027-06-02')).map(([day]) => day)).not.toContain(
      '2027-02-08',
    );
  });

  it('editar o título mantém o fim; o backup também', async () => {
    const id = await create(monthly(10));
    await end(id, '2027-01-20');
    await edit(id, { title: 'Outro nome' });
    const file = structuredClone(await createJourneyBackup());
    await restoreJourneyBackup(file);
    expect((await db.tasks.get(id))!.recurrence).toEqual({
      ...validateRecurrence(monthly(10)),
      endDate: '2027-01-20',
    });
    const daily = await create({ kind: 'daily', startDate: '2027-01-01' });
    await end(daily, '2027-01-20');
    const { backup, omitted } = await createPreviousVersionBackup();
    expect(omitted.recurrences).toBe(2);
    expect(
      (backup.data.tasks as Task[]).find((task) => task.id === daily),
    ).toMatchObject({ recurrence: null, planningPaused: true });
  });
});

describe('meta de X dias por semana', () => {
  // 3 de janeiro de 2027 é domingo.
  const goalOf = async (id: number, day: string, today = day) =>
    weekGoal(
      (await db.tasks.get(id))!,
      day,
      await db.occurrences.toArray(),
      await db.planVersions.toArray(),
      today,
    )!;
  it('não ocupa o dia nem a Semana até ser planejada, e nunca vira atraso', async () => {
    const id = await create(goal(3));
    at('2027-01-04');
    expect((await view('2027-01-04')).planned).toEqual([]);
    expect(await plannedOccurrences('2027-01-03', '2027-01-09', id)).toEqual(
      [],
    );
    await planTask(id, true);
    expect(await planned('2027-01-04')).toEqual([['2027-01-04', 'planned']]);
    // Planejada e não feita: no dia seguinte não há nada em atraso.
    await ensureOccurrence(id, '2027-01-04');
    at('2027-01-05');
    await reconcileProductivity();
    expect((await view('2027-01-05')).planned).toEqual([]);
    expect(nextPlannedDate((await db.tasks.get(id))!, '2027-01-05')).toBeNull();
  });
  it('um dia planejado adiante aparece nele e resiste a uma edição', async () => {
    const id = await create(goal(3));
    const row = makeOccurrence((await db.tasks.get(id))!, '2027-01-06');
    await db.occurrences.add(row);
    await edit(id, { title: 'Treinar' });
    const [stored] = await plannedOccurrences('2027-01-03', '2027-01-09', id);
    expect(stored).toMatchObject({ status: 'planned', title: 'Treinar' });
    at('2027-01-06');
    expect(await planned('2027-01-06')).toEqual([['2027-01-06', 'planned']]);
    // Trocar o dia troca qual ocorrência está planejada, sem duplicar.
    await moveToDay(
      (await db.occurrences.get(stored.id))!,
      '2027-01-08',
      'mover',
    );
    expect(
      (await db.occurrences.where('taskId').equals(id).toArray()).map(
        (row) => row.originDate,
      ),
    ).toEqual(['2027-01-08']);
  });
  it('conta dias, não execuções: repetir no mesmo dia não soma nem recompensa', async () => {
    const id = await create(goal(2));
    at('2027-01-04');
    expect(await completeTask(id)).toBeTruthy();
    expect(await completeTask(id)).toBeNull();
    expect(await goalOf(id, '2027-01-04')).toMatchObject({
      days: ['2027-01-04'],
      remaining: 1,
      met: false,
    });
    expect(await receipts(id)).toHaveLength(1);
  });
  it('cumprir a meta não concede nem bloqueia nada: cada dia vale como sempre', async () => {
    const id = await create(goal(2));
    const daily = await create({ kind: 'daily', startDate: '2027-01-01' });
    for (const day of ['2027-01-04', '2027-01-05', '2027-01-07']) {
      at(day);
      await completeTask(id);
      await completeTask(daily);
    }
    const value = (rows: Awaited<ReturnType<typeof receipts>>) =>
      rows.map((event) => [event.baseXp, event.occurrenceDate]).sort();
    expect(value(await receipts(id))).toEqual(value(await receipts(daily)));
    expect(await goalOf(id, '2027-01-07')).toMatchObject({
      remaining: 0,
      met: true,
    });
    const events = await db.activityEvents.toArray();
    expect(events.filter((event) => event.taskId === undefined)).toEqual([]);
  });
  it('mudar a meta não reescreve a semana anterior; semana nova recomeça', async () => {
    const id = await create(goal(2));
    for (const day of ['2027-01-04', '2027-01-06']) {
      at(day);
      await completeTask(id);
    }
    at('2027-01-11');
    await edit(id, { recurrence: goal(5) });
    expect(await goalOf(id, '2027-01-04', '2027-01-11')).toMatchObject({
      target: 2,
      met: true,
    });
    expect(await goalOf(id, '2027-01-11')).toMatchObject({
      target: 5,
      days: [],
      remaining: 5,
      partial: false,
    });
  });
  it('não vira sequência de dias seguidos nas conquistas', async () => {
    const id = await create(goal(1));
    for (const day of ['2027-01-04', '2027-01-12', '2027-01-20']) {
      at(day);
      await completeTask(id);
    }
    expect(
      (await readJourneySnapshot()).achievementStats!.recurringStreak,
    ).toBe(0);
  });
});

describe('backup', () => {
  async function seed() {
    const rent = await create(monthly(31, '2027-01-31', 2), {
      missedPolicy: 'keep',
    });
    await create({ kind: 'interval', startDate: '2027-01-01', everyDays: 15 });
    const gym = await create(goal(3));
    await create(
      { kind: 'weekdays', startDate: '2027-01-01', days: [1, 3] },
      { missedPolicy: 'expire' },
    );
    await completeTask(gym);
    at('2027-01-31');
    await complete(rent, '2027-01-31');
    return { rent, gym };
  }
  const tables = async () => ({
    tasks: await db.tasks.toArray(),
    versions: await db.planVersions.toArray(),
    occurrences: await db.occurrences.toArray(),
    events: await db.activityEvents.toArray(),
    records: await db.executionRecords.toArray(),
  });
  it('formato 5: exporta, importa num banco vazio e nada muda', async () => {
    await seed();
    const before = await tables();
    const file = JSON.parse(JSON.stringify(await createJourneyBackup()));
    expect(file.meta.formatVersion).toBe(5);
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) await table.clear();
    });
    await initializeJourney();
    await restoreJourneyBackup(file);
    const after = await tables();
    expect(JSON.parse(JSON.stringify(after))).toEqual(
      JSON.parse(JSON.stringify(before)),
    );
    // E importar de novo não duplica.
    await restoreJourneyBackup(file);
    expect(await db.activityEvents.count()).toBe(before.events.length);
    expect(await db.occurrences.count()).toBe(before.occurrences.length);
  });
  it('recusa padrão ou regra inválidos', async () => {
    const { rent } = await seed();
    const file = JSON.parse(JSON.stringify(await createJourneyBackup()));
    const changed = (patch: object) => ({
      ...file,
      data: {
        ...file.data,
        tasks: file.data.tasks.map((task: Task) =>
          task.id === rent ? { ...task, ...patch } : task,
        ),
      },
    });
    expect(() => validateBackup(changed({}))).not.toThrow();
    expect(() => validateBackup(changed({ missedPolicy: 'x' }))).toThrow(
      'regra da ocorrência não feita inválida',
    );
    expect(() => validateBackup(changed({ recurrence: monthly(40) }))).toThrow(
      'recorrência inválida',
    );
  });
  it('arquivo para o app anterior: a missão vai pausada, com o histórico, e é avisada', async () => {
    const { rent, gym } = await seed();
    const { backup, omitted } = await createPreviousVersionBackup();
    expect(omitted.recurrences).toBe(3);
    const tasks = backup.data.tasks as Task[];
    for (const id of [rent, gym])
      expect(tasks.find((task) => task.id === id)!).toMatchObject({
        recurrence: null,
        planningPaused: true,
      });
    expect(
      tasks.filter((task) => task.recurrence).map((t) => t.recurrence!.kind),
    ).toEqual(['weekdays']);
    expect((backup.data.activityEvents as unknown[]).length).toBe(
      await db.activityEvents.count(),
    );
    // O banco não foi tocado.
    expect((await db.tasks.get(rent))!.recurrence!.kind).toBe('monthly');
  });
});
