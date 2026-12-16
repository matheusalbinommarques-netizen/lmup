import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayView } from '$lib/journey/todayView';
import { createJourneyBackup, restoreJourneyBackup } from './backupDataService';
import { db, type Task, type TaskRecurrence } from './db';
import { changeToday } from './dailyPlanningService';
import { dayLoad } from './dayLoad';
import { goalPlan, recentTally } from './frequency';
import { invalidateHeroModifiersCache } from './gearService';
import { readJourneySnapshot } from './journeyQuery';
import { planTask } from './journeyService';
import {
  currentOccurrences,
  ensureOccurrence,
  plannedOccurrences,
  recordProgress,
} from './occurrenceService';
import { reconcileProductivity } from './productivityLifecycle';
import { initializeJourney } from './profileService';
import {
  dismissOccurrence,
  endRecurrence,
  moveGoalDay,
  openRows,
  planGoalDay,
  resumeRecurrence,
} from './recurrenceActions';
import {
  draftRule,
  recurrenceDraft,
  recurrencePreview,
  sameRule,
  upcomingDates,
} from './recurrenceDraft';
import { undoReplan } from './replan';
import { saveTaskDefinition } from './taskDefinitionService';
import { moveToDay, weekView } from './week';

const at = (day: string) => vi.setSystemTime(new Date(`${day}T09:00:00`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2027-01-04'); // segunda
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
    plannedDate: recurrence.kind === 'frequency' ? null : recurrence.startDate,
    recurrence,
    ...extra,
  });
const rent = (startDate = '2027-01-04') =>
  create(
    { kind: 'monthly', startDate, monthDay: 10 },
    { missedPolicy: 'keep', title: 'Aluguel' },
  );
const goal = () =>
  create(
    { kind: 'frequency', startDate: '2027-01-04', daysPerWeek: 3 },
    { title: 'Treinar', estimatedMinutes: 40 },
  );
const open = async (id: number) => {
  const task = (await db.tasks.get(id))!;
  return openRows(await currentOccurrences(undefined, id), task);
};
const origins = async (id: number) =>
  (await open(id)).map((row) => row.originDate);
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
/** Tudo que é progresso, recompensa ou saldo. */
const ledger = async () => ({
  profile: await db.profile.toArray(),
  events: await db.activityEvents.toArray(),
  logs: await db.xpLogs.toArray(),
  records: await db.executionRecords.toArray(),
});
const plan = async (id: number, day: string) => {
  const { occurrences, versions, tasks } = await readJourneySnapshot();
  const today = new Date().toISOString().slice(0, 10);
  return goalPlan(
    tasks.find((task) => task.id === id)!,
    day,
    occurrences,
    versions,
    today,
  );
};

describe('rascunho do formulário', () => {
  const today = '2027-01-31';
  it('sugere pela data e monta cada tipo', () => {
    const draft = recurrenceDraft(null, today);
    expect(draft).toMatchObject({
      kind: 'none',
      monthDay: 31,
      nth: -1,
      weekday: 0,
    });
    expect(draftRule(draft, today)).toBeNull();
    expect(draftRule({ ...draft, kind: 'monthly' }, today)).toEqual({
      kind: 'monthly',
      startDate: today,
      monthDay: 31,
    });
    expect(
      draftRule({ ...draft, kind: 'monthly', monthlyBy: 'weekday' }, today),
    ).toEqual({ kind: 'monthly', startDate: today, weekday: 0, nth: -1 });
    expect(() =>
      draftRule({ ...draft, kind: 'interval', everyDays: 0 }, today),
    ).toThrow();
    for (const kind of ['interval', 'frequency', 'daily'] as const) {
      const rule = draftRule({ ...draft, kind }, today)!;
      expect(draftRule(recurrenceDraft(rule, '2027-05-05'), today)).toEqual(
        rule,
      );
    }
  });
  it('a prévia mostra as mesmas datas do plano e explica o dia 31', () => {
    const rule: TaskRecurrence = {
      kind: 'monthly',
      startDate: today,
      monthDay: 31,
    };
    expect(upcomingDates(rule, today, 4)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    expect(recurrencePreview(rule, today)).toBe(
      'Todo mês · dia 31. Nos meses mais curtos, no último dia. Próximas: 31/01/2027, 28/02/2027, 31/03/2027.',
    );
    expect(sameRule(rule, { ...rule, endDate: '2027-06-01' })).toBe(true);
    expect(sameRule(rule, { ...rule, monthDay: 30 })).toBe(false);
  });
});

describe('dispensar uma ocorrência', () => {
  it('resolve só aquela, guarda o motivo e se desfaz, sem tocar em saldos', async () => {
    const id = await rent();
    at('2027-02-12');
    expect(await origins(id)).toEqual(['2027-01-10', '2027-02-10']);
    const before = await ledger();
    const [january] = await open(id);
    await dismissOccurrence(january, 'dispensar', ' Pago em dinheiro ');
    await dismissOccurrence(january, 'dispensar');
    expect(await origins(id)).toEqual(['2027-02-10']);
    expect((await db.productivityAudit.get('dispensar'))!.after).toMatchObject({
      reason: 'Pago em dinheiro',
    });
    await undoReplan('dispensar');
    await undoReplan('dispensar');
    expect(await origins(id)).toEqual(['2027-01-10', '2027-02-10']);
    expect(await ledger()).toEqual(before);
    // Restaurada, ainda pode ser concluída, com um recibo só.
    await complete(id, '2027-01-10');
    expect(await origins(id)).toEqual(['2027-02-10']);
    expect(await db.activityEvents.count()).toBe(before.events.length + 1);
  });
  it('recusa o que já foi resolvido', async () => {
    const id = await rent();
    at('2027-01-10');
    const [row] = await open(id);
    await complete(id, row.originDate);
    await expect(dismissOccurrence(row, 'tarde')).rejects.toThrow(/resolvida/);
  });
});

describe('encerrar e retomar a repetição', () => {
  it('mantém as pendentes abertas e não cria outras', async () => {
    const id = await rent();
    at('2027-02-12');
    expect(await endRecurrence(id, 'keep', 'fim')).toBe(2);
    expect(await endRecurrence(id, 'keep', 'fim')).toBe(2);
    at('2027-06-20');
    expect(await origins(id)).toEqual(['2027-01-10', '2027-02-10']);
    expect(await plannedOccurrences('2027-06-20', '2027-12-31', id)).toEqual(
      [],
    );
    await expect(endRecurrence(id, 'keep', 'outra')).rejects.toThrow(/já foi/);
    // Retomar: os meses parados não viram pendência.
    await resumeRecurrence(id, 'volta');
    at('2027-07-11');
    expect(await origins(id)).toEqual([
      '2027-01-10',
      '2027-02-10',
      '2027-07-10',
    ]);
  });
  it('dispensa as pendentes quando pedido e desfaz tudo de uma vez', async () => {
    const id = await rent();
    at('2027-02-10');
    const before = await ledger();
    expect(await endRecurrence(id, 'dismiss', 'fim')).toBe(0);
    expect(await origins(id)).toEqual([]);
    expect((await db.tasks.get(id))!.recurrence!.endDate).toBe('2027-02-09');
    await undoReplan('fim');
    expect(await origins(id)).toEqual(['2027-01-10', '2027-02-10']);
    expect((await db.tasks.get(id))!.recurrence!.endDate).toBeUndefined();
    expect(await ledger()).toEqual(before);
    at('2027-03-10');
    expect(await origins(id)).toHaveLength(3);
  });
  it('a ocorrência de hoje feita conta como último dia', async () => {
    const id = await create({ kind: 'daily', startDate: '2027-01-04' });
    await complete(id, '2027-01-04');
    await endRecurrence(id, 'dismiss', 'fim');
    expect((await db.tasks.get(id))!.recurrence!.endDate).toBe('2027-01-04');
    expect(
      (await plannedOccurrences('2027-01-05', '2027-01-20', id)).length,
    ).toBe(0);
    at('2027-01-05');
    await expect(planTask(id, true)).rejects.toThrow(/encerrada/);
  });
  it('mudar para "sem repetição" não deixa pendentes sumirem', async () => {
    const id = await rent();
    at('2027-02-12');
    const save = async () =>
      saveTaskDefinition({
        title: 'Aluguel',
        requestId: crypto.randomUUID(),
        editId: id,
        expectedRevision: (await db.tasks.get(id))!.definitionRevision,
        recurrence: null,
      });
    await expect(save()).rejects.toThrow(/Encerrar a repetição/);
    expect(await origins(id)).toHaveLength(2);
    for (const row of await open(id))
      await dismissOccurrence(row, `ok:${row.originDate}`);
    await save();
    expect((await db.tasks.get(id))!.recurrence).toBeNull();
  });
});

describe('mudar uma vez ou dali em diante', () => {
  const rows = async (id: number, from: string, to: string) =>
    (await plannedOccurrences(from, to, id)).map((row) => [
      row.originDate,
      row.plannedDate,
    ]);
  const change = async (id: number, recurrence: TaskRecurrence) =>
    saveTaskDefinition({
      title: 'Missão',
      requestId: crypto.randomUUID(),
      editId: id,
      expectedRevision: (await db.tasks.get(id))!.definitionRevision,
      recurrence,
    });

  it('remarcar uma ocorrência não muda a rotina', async () => {
    const id = await create({
      kind: 'weekly',
      startDate: '2027-01-04',
      days: [3],
    });
    const before = (await db.tasks.get(id))!.recurrence;
    const [first] = await plannedOccurrences('2027-01-04', '2027-01-10', id);
    await moveToDay(first, '2027-01-08', 'mover');
    expect(await rows(id, '2027-01-04', '2027-01-24')).toEqual([
      ['2027-01-06', '2027-01-08'],
      ['2027-01-13', '2027-01-13'],
      ['2027-01-20', '2027-01-20'],
    ]);
    expect((await db.tasks.get(id))!.recurrence).toEqual(before);
    await undoReplan('mover');
    expect((await rows(id, '2027-01-04', '2027-01-10'))[0]).toEqual([
      '2027-01-06',
      '2027-01-06',
    ]);
  });

  it('mudar a regra vale de hoje em diante e não inventa pendência', async () => {
    for (const missedPolicy of ['keep', undefined] as const) {
      at('2027-01-04');
      const id = await create(
        { kind: 'monthly', startDate: '2027-01-04', monthDay: 10 },
        { missedPolicy },
      );
      at('2027-01-10');
      await complete(id, '2027-01-10');
      const before = await ledger();
      const versions = await db.planVersions.where('taskId').equals(id).count();
      at('2027-01-16');
      // Dia 12 já passou neste mês: não vira atraso.
      await change(id, {
        kind: 'monthly',
        startDate: '2027-01-04',
        monthDay: 12,
      });
      expect(await origins(id)).toEqual([]);
      expect(await ledger()).toEqual(before);
      expect(await db.planVersions.where('taskId').equals(id).count()).toBe(
        versions + 1,
      );
      expect(
        (await rows(id, '2027-01-16', '2027-03-31')).map(([origin]) => origin),
      ).toEqual(['2027-02-12', '2027-03-12']);
      at('2027-02-12');
      expect(await origins(id)).toEqual(['2027-02-12']);
    }
  });
});

describe('meta de X dias por semana', () => {
  it('planejar, mover, tirar e desfazer não duplica nem mexe em saldos', async () => {
    const id = await goal();
    const before = await ledger();
    expect(await plan(id, '2027-01-04')).toMatchObject({
      planned: [],
      missing: 3,
      minutes: 120,
      partial: true,
    });
    expect(await planGoalDay(id, '2027-01-06', 'qua')).toBe(true);
    expect(await planGoalDay(id, '2027-01-06', 'qua')).toBe(true);
    expect(await planGoalDay(id, '2027-01-06', 'qua-2')).toBe(false);
    const [row] = await plannedOccurrences('2027-01-04', '2027-01-10', id);
    await moveToDay(row, '2027-01-08', 'sex');
    const days = async () =>
      (await plannedOccurrences('2027-01-04', '2027-01-10', id)).map(
        (item) => item.originDate,
      );
    expect(await days()).toEqual(['2027-01-08']);
    expect(await plan(id, '2027-01-04')).toMatchObject({
      planned: ['2027-01-08'],
      missing: 2,
      minutes: 80,
    });
    await undoReplan('sex');
    expect(await days()).toEqual(['2027-01-06']);
    const [back] = await plannedOccurrences('2027-01-04', '2027-01-10', id);
    await moveGoalDay(back, null, 'tirar');
    expect(await days()).toEqual([]);
    await undoReplan('tirar');
    expect(await days()).toEqual(['2027-01-06']);
    await undoReplan('qua');
    expect(await days()).toEqual([]);
    expect(await ledger()).toEqual(before);
  });

  it('mover para um dia já marcado é recusado sem mudar nada', async () => {
    const id = await goal();
    await planGoalDay(id, '2027-01-06', 'a');
    await planGoalDay(id, '2027-01-08', 'b');
    const [first] = await plannedOccurrences('2027-01-04', '2027-01-10', id);
    await expect(moveToDay(first, '2027-01-08', 'c')).rejects.toThrow(
      /já está/,
    );
    expect(
      await plannedOccurrences('2027-01-04', '2027-01-10', id),
    ).toHaveLength(2);
  });

  it('a meta só entra na carga quando planejada; concluir conta o dia', async () => {
    const id = await goal();
    const load = async () => {
      const data = await readJourneySnapshot();
      const { planned } = todayView(data, '2027-01-04', new Date());
      return dayLoad(planned, { tasks: data.tasks, date: '2027-01-04' });
    };
    expect((await load()).total).toBe(0);
    await planTask(id, true);
    expect((await load()).total).toBe(40);
    await complete(id, '2027-01-04');
    expect(await plan(id, '2027-01-04')).toMatchObject({
      days: ['2027-01-04'],
      remaining: 2,
      missing: 2,
    });
    // O que foi feito fica no dia em que foi feito.
    const done = (await db.occurrences.toArray())[0];
    await expect(moveGoalDay(done, '2027-01-06', 'x')).rejects.toThrow(
      /progresso/,
    );
    // Semana encerrada: só o resultado, sem dias faltando distribuir.
    at('2027-01-12');
    expect(await plan(id, '2027-01-04')).toMatchObject({
      met: false,
      missing: 0,
    });
  });

  it('tirar de hoje devolve o dia à meta', async () => {
    const id = await goal();
    await planGoalDay(id, '2027-01-04', 'hoje');
    const [row] = await currentOccurrences('2027-01-04', id);
    expect(
      await changeToday({
        row,
        action: 'remove',
        day: '2027-01-04',
        requestId: 'fora',
      }),
    ).toBe('goal');
    expect(await plan(id, '2027-01-04')).toMatchObject({
      planned: [],
      missing: 3,
    });
    // Planejar de novo traz a mesma ocorrência.
    await planGoalDay(id, '2027-01-04', 'volta');
    expect(await db.occurrences.where('taskId').equals(id).count()).toBe(1);
    expect((await plan(id, '2027-01-04'))!.planned).toEqual(['2027-01-04']);
  });
});

describe('Semana e acompanhamento', () => {
  it('mostra contas, intervalos e dias de meta junto das avulsas', async () => {
    await rent();
    const training = await goal();
    await create(
      { kind: 'interval', startDate: '2027-01-05', everyDays: 15 },
      { title: 'Filtro' },
    );
    await create({ kind: 'daily', startDate: '2027-01-04' }, { title: 'Ler' });
    await planGoalDay(training, '2027-01-05', 'ter');
    const data = await readJourneySnapshot();
    const days = weekView({
      start: '2027-01-04',
      today: '2027-01-04',
      rows: await plannedOccurrences('2027-01-04', '2027-01-10'),
      todayRows: todayView(data, '2027-01-04', new Date()).planned,
      tasks: data.tasks,
      routines: [],
    });
    const names = (day: number) =>
      days[day].items.map((item) => item.row.title).sort();
    expect(names(0)).toEqual([]);
    expect(names(1)).toEqual(['Filtro', 'Treinar']);
    expect(names(6)).toEqual(['Aluguel']);
    expect(days[1].recurring.map((item) => item.row.title)).toEqual(['Ler']);
    expect(days[1].items.find((item) => item.goal)!.row.title).toBe('Treinar');
  });

  it('o hábito mostra as últimas datas previstas, sem quebra', async () => {
    const id = await create(
      { kind: 'weekdays', startDate: '2027-01-04', days: [1, 2, 3, 4, 5] },
      { missedPolicy: 'expire' },
    );
    for (const day of ['04', '05', '07']) {
      at(`2027-01-${day}`);
      await complete(id, `2027-01-${day}`);
    }
    at('2027-01-11');
    const tally = async () => {
      const data = await readJourneySnapshot();
      return recentTally(
        data.tasks.find((task) => task.id === id) as Task,
        data.occurrences,
        data.versions,
        '2027-01-11',
      );
    };
    // Segunda passada a sexta; a de hoje ainda não conta.
    expect(await tally()).toEqual({ done: 3, total: 5 });
    await complete(id, '2027-01-11');
    expect(await tally()).toEqual({ done: 4, total: 6 });
  });

  it('o backup leva planos, dispensas e fim, e volta igual', async () => {
    const id = await rent();
    const training = await goal();
    await planGoalDay(training, '2027-01-06', 'qua');
    at('2027-02-12');
    await dismissOccurrence((await open(id))[0], 'dispensar');
    await endRecurrence(id, 'keep', 'fim');
    const tables = ['tasks', 'occurrences', 'planVersions'] as const;
    const read = async () =>
      Promise.all(tables.map((name) => db.table(name).toArray()));
    // A abertura fecha o dia de meta que passou; daí em diante é o mesmo dado.
    await reconcileProductivity();
    const before = await read();
    await restoreJourneyBackup(structuredClone(await createJourneyBackup()));
    expect(await read()).toEqual(before);
    expect(await origins(id)).toEqual(['2027-02-10']);
  });
});
