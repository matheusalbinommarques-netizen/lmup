import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type Task } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { saveRoutine } from './routineService';
import {
  currentOccurrences,
  ensureOccurrence,
  plannedOccurrences,
  recordProgress,
} from './occurrenceService';
import { completeTask } from './taskService';
import { changeToday } from './dailyPlanningService';
import { readJourneySnapshot } from './journeyQuery';
import { readDayPlans } from './dayLoads';
import { dayLoad, stalledRows } from './dayLoad';
import { projectBoard } from './projectBoard';
import { createHeroProject } from './projectService';
import type { EvolutionInput } from './evolution';
import { saveWeekCapacity } from './capacity';
import { setTaskDay } from './inbox';
import { moveToDay } from './week';
import { replanTask, skipOnDay, undoReplan } from './replan';
import { rescheduleSuggestions } from './weeklyReview';
import { createJourneyBackup, validateBackup } from './backupDataService';
import { todayView } from '$lib/journey/todayView';
import { boardOf } from '$lib/journey/projectBoardData';

// Segunda, 14 de dezembro de 2026.
const TODAY = '2026-12-14';
const FRIDAY = '2026-12-18';
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T09:00:00`));
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

const create = (
  title: string,
  extra: Partial<Parameters<typeof saveTaskDefinition>[0]> = {},
) =>
  saveTaskDefinition({
    title,
    requestId: crypto.randomUUID(),
    planToday: false,
    ...extra,
  });
const rowOf = async (taskId: number, date: string) =>
  [
    ...(await plannedOccurrences(date, date, taskId)),
    ...(date === TODAY ? await currentOccurrences(TODAY, taskId) : []),
  ][0];
const plan = async (date: string) =>
  (await readDayPlans()).find((day) => day.date === date)!;
const balances = async () => {
  const profile = (await db.profile.get(1))!;
  return {
    profile: [profile.gold, profile.totalXpEarned, profile.food],
    events: await db.activityEvents.toArray(),
    records: await db.executionRecords.toArray(),
  };
};

describe('carga do dia', () => {
  it('soma rotinas, projetos e avulsas sem contar duas vezes', async () => {
    const project = (await db.projects.add({
      name: 'Reforma',
      status: 'em_andamento',
      stages: [],
      createdAt: TODAY,
    } as never)) as number;
    const both = await create('Medir a sala', {
      estimatedMinutes: 40,
      projectId: project,
    });
    await saveRoutine({
      id: 'casa',
      name: 'Casa',
      days: [1],
      startDate: TODAY,
      entries: [{ taskId: both, time: null }],
    });
    await create('Comprar tinta', {
      plannedDate: TODAY,
      estimatedMinutes: 30,
      projectId: project,
    });
    await create('Ligar para o banco', { plannedDate: TODAY });
    await create('Sem dia');
    const { load } = await plan(TODAY);
    expect(load).toMatchObject({
      count: 3,
      total: 85,
      pending: 85,
      noDuration: 1,
      routines: { count: 1, minutes: 40 },
      projects: { count: 1, minutes: 30 },
      single: { count: 1, minutes: 15 },
    });
  });

  it('separa o planejado do que falta e do registrado', async () => {
    const done = await create('Responder e-mails', {
      plannedDate: TODAY,
      estimatedMinutes: 30,
    });
    const half = await create('Ler', {
      plannedDate: TODAY,
      estimatedMinutes: 60,
      tracking: { method: 'quantity', target: 20, unit: 'páginas' },
    });
    await completeTask(done, { minutes: 50 });
    const row = await ensureOccurrence(half, TODAY);
    await recordProgress({
      occurrenceId: row.id,
      expectedRevision: row.revision,
      value: 5,
      executedAt: new Date().toISOString(),
      requestId: 'part',
    });
    const { load } = await plan(TODAY);
    expect(load).toMatchObject({
      total: 90,
      pending: 45,
      done: 45,
      doneCount: 1,
      recorded: 50,
    });
  });

  it('o mesmo dia tem o mesmo total no Hoje, na Semana e nos seletores', async () => {
    await create('Meditar', {
      plannedDate: TODAY,
      estimatedMinutes: 10,
      recurrence: { kind: 'daily', startDate: TODAY },
    });
    await create('Dentista', {
      plannedDate: TODAY,
      plannedTime: '16:00',
      estimatedMinutes: 60,
    });
    const stuck = await create('Arrumar o armário', {
      plannedDate: '2026-11-20',
    });
    await db.tasks.update(stuck, {
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    });
    await saveWeekCapacity({ week: { 1: 60 } });
    const snapshot = await readJourneySnapshot();
    const rows = todayView(snapshot, TODAY).planned;
    const home = dayLoad(rows, {
      tasks: snapshot.tasks,
      date: TODAY,
      records: snapshot.executionRecords,
      stalled: stalledRows(
        rows,
        snapshot.tasks,
        TODAY,
        snapshot.occurrences,
        snapshot.executionRecords,
      ),
    });
    const picker = await plan(TODAY);
    expect(picker.load).toEqual(home);
    expect(home).toMatchObject({ total: 70, stalled: 1 });
    expect(picker.fit).toMatchObject({ state: 'over', over: 10 });
    expect((await plan('2026-12-15')).load.total).toBe(10);
  });
});

describe('o que falta num projeto', () => {
  it('usa o restante do que começou e conta cada missão uma vez', async () => {
    const projectId = await createHeroProject({ name: 'Projeto' });
    const partial = await create('Ler', {
      projectId,
      estimatedMinutes: 40,
      plannedDate: TODAY,
      tracking: { method: 'time', target: 40 },
    });
    await create('Escrever', {
      projectId,
      estimatedMinutes: 30,
      plannedDate: FRIDAY,
    });
    await create('Sem dia', { projectId });
    const row = await ensureOccurrence(partial, TODAY);
    await recordProgress({
      occurrenceId: row.id,
      value: 10,
      minutes: 10,
      executedAt: new Date().toISOString(),
      requestId: 'ler-parcial',
      expectedRevision: row.revision,
    });
    const plans = await readDayPlans(TODAY, 28);
    const board = projectBoard(
      {
        profile: (await db.profile.get(1))!,
        areas: [],
        tasks: await db.tasks.toArray(),
        events: [],
        routines: [],
        occurrences: await db.occurrences.toArray(),
        projects: await db.projects.toArray(),
        executionRecords: await db.executionRecords.toArray(),
        plannedToday: [],
      } as EvolutionInput,
      plans,
      TODAY,
    );
    expect(board.active[0].effort).toMatchObject({
      count: 3,
      total: 30 + 30 + 15,
      week: 60,
      undated: 15,
      noDuration: 1,
    });
    // A conta fecha com a Semana: os mesmos dias, com os mesmos totais.
    expect(board.active[0].effort.week).toBe(
      plans
        .slice(0, 7)
        .reduce((sum, day) => sum + day.load.projects.minutes, 0) - 10, // o que já foi feito hoje conta no dia, não no que falta
    );
  });

  it('o que passa do dia é o mesmo na Semana e na central', async () => {
    await saveWeekCapacity({ week: { '1': 60, '2': 60, '5': 60 } });
    const projectId = await createHeroProject({
      name: 'Projeto',
      targetDate: FRIDAY,
    });
    await create('Escrever', {
      projectId,
      estimatedMinutes: 50,
      plannedDate: FRIDAY,
    });
    await create('Consulta', { estimatedMinutes: 40, plannedDate: FRIDAY });
    const snapshot = await readJourneySnapshot();
    const board = boardOf(snapshot, await readDayPlans(TODAY, 84), TODAY);
    expect((await plan(FRIDAY)).fit.over).toBe(30);
    expect(board.active[0].fit).toMatchObject({
      state: 'fits',
      displaced: 30,
      crowded: [FRIDAY],
    });
    // Ler a conta não muda nada de lugar.
    expect((await plan(FRIDAY)).load.total).toBe(90);
  });
});

describe('repetições', () => {
  it('só mudam de dia dentro do próprio ciclo', async () => {
    const daily = await create('Meditar', {
      plannedDate: TODAY,
      recurrence: { kind: 'daily', startDate: TODAY },
    });
    await expect(
      moveToDay(await rowOf(daily, TODAY), '2026-12-15', 'd1'),
    ).rejects.toThrow('já tem a próxima repetição');
    const weekly = await create('Natação', {
      plannedDate: '2026-12-16',
      recurrence: { kind: 'weekly', startDate: TODAY, days: [3] },
    });
    const row = await rowOf(weekly, '2026-12-16');
    await expect(moveToDay(row, TODAY, 'w1')).rejects.toThrow(
      'antes da data desta repetição',
    );
    await expect(moveToDay(row, '2026-12-23', 'w2')).rejects.toThrow(
      'já tem a próxima repetição',
    );
    expect(await db.occurrences.where('taskId').equals(weekly).count()).toBe(0);
    await moveToDay(row, FRIDAY, 'w3');
    expect((await plan(FRIDAY)).load.count).toBe(2);
  });

  it('pular um dia futuro guarda a regra e pode ser desfeito', async () => {
    const id = await create('Meditar', {
      plannedDate: TODAY,
      estimatedMinutes: 10,
      recurrence: { kind: 'daily', startDate: TODAY },
    });
    const before = await db.tasks.get(id);
    await skipOnDay(await rowOf(id, '2026-12-15'), '2026-12-15', 'skip');
    await skipOnDay(await rowOf(id, '2026-12-16'), '2026-12-15', 'skip');
    expect((await plan('2026-12-15')).load.count).toBe(0);
    expect((await plan('2026-12-16')).load.count).toBe(1);
    expect(await db.tasks.get(id)).toEqual(before);
    // No próprio dia ela aparece em "Fora de hoje", para ser devolvida.
    vi.setSystemTime(new Date('2026-12-15T09:00:00'));
    const snapshot = await readJourneySnapshot();
    expect(todayView(snapshot, '2026-12-15').removed).toHaveLength(1);
    await undoReplan('skip');
    expect((await plan('2026-12-15')).load.count).toBe(1);
  });
});

describe('desfazer', () => {
  const taskState = (task?: Task) => ({
    plannedDate: task?.plannedDate ?? null,
    someday: task?.someday,
    skippedDate: task?.skippedDate ?? null,
    updatedAt: task?.updatedAt,
  });

  it('devolve a avulsa ao dia anterior, mesmo já passado, e o selo de parada', async () => {
    const id = await create('Renovar CNH', { plannedDate: '2026-12-10' });
    await db.tasks.update(id, { updatedAt: '2026-11-20T10:00:00.000Z' });
    const before = taskState(await db.tasks.get(id));
    const money = await balances();
    for (const target of [{ day: FRIDAY }, 'inbox', 'someday'] as const) {
      const key = `move-${JSON.stringify(target).replace(/\W/g, '')}`;
      await setTaskDay(id, target, key);
      expect(taskState(await db.tasks.get(id))).not.toEqual(before);
      await undoReplan(key);
      await undoReplan(key);
      expect(taskState(await db.tasks.get(id))).toEqual(before);
    }
    expect((await plan(TODAY)).load.count).toBe(1);
    expect(await balances()).toEqual(money);
  });

  it('devolve a ocorrência aberta com ordem e dia', async () => {
    const id = await create('Pagar a conta', { plannedDate: TODAY });
    const row = await ensureOccurrence(id, TODAY);
    await db.occurrences.update(row.id, { dayOrder: { day: TODAY, rank: 30 } });
    const before = (await db.occurrences.get(row.id))!;
    await moveToDay(before, FRIDAY, 'open');
    expect((await db.occurrences.get(row.id))!.plannedDate).toBe(FRIDAY);
    await undoReplan('open');
    const after = (await db.occurrences.get(row.id))!;
    expect({ ...after, revision: 0, definitionRevision: 0 }).toEqual({
      ...before,
      revision: 0,
      definitionRevision: 0,
    });
  });

  it('devolve repetição remarcada sem prender a data nem contar remarcação', async () => {
    const id = await create('Natação', {
      plannedDate: TODAY,
      recurrence: { kind: 'weekly', startDate: TODAY, days: [1] },
    });
    for (const n of [1, 2, 3, 4]) {
      await moveToDay(await rowOf(id, TODAY), FRIDAY, `again-${n}`);
      vi.advanceTimersByTime(10_000);
      await undoReplan(`again-${n}`);
      vi.advanceTimersByTime(10_000);
    }
    const row = (await db.occurrences.toArray())[0];
    expect(row).toMatchObject({ originDate: TODAY, plannedDate: TODAY });
    const snapshot = await readJourneySnapshot();
    expect(
      rescheduleSuggestions(
        {
          ...snapshot,
          rows: [],
          audits: await db.productivityAudit.toArray(),
        },
        '2026-12-13',
        TODAY,
      ),
    ).toEqual([]);
  });

  it('cobre "tirar de hoje" para avulsa, repetição e progresso parcial', async () => {
    const single = await create('Comprar presente', { plannedDate: TODAY });
    const habit = await create('Alongar', {
      plannedDate: TODAY,
      recurrence: { kind: 'daily', startDate: TODAY },
    });
    const partial = await create('Ler', {
      plannedDate: TODAY,
      tracking: { method: 'quantity', target: 20, unit: 'páginas' },
    });
    const open = await ensureOccurrence(partial, TODAY);
    await recordProgress({
      occurrenceId: open.id,
      expectedRevision: open.revision,
      value: 5,
      executedAt: new Date().toISOString(),
      requestId: 'p',
    });
    const money = await balances();
    for (const id of [single, habit, partial]) {
      await changeToday({
        row: await rowOf(id, TODAY),
        action: 'remove',
        day: TODAY,
        acknowledged: true,
        requestId: `out-${id}`,
      });
      expect((await plan(TODAY)).load.count).toBe(2);
      await undoReplan(`out-${id}`);
      expect((await plan(TODAY)).load.count).toBe(3);
    }
    expect((await db.occurrences.get(open.id))!.value).toBe(5);
    expect(await balances()).toEqual(money);
  });

  it('recusa quando a atividade mudou depois, sem mexer em nada', async () => {
    const id = await create('Pagar a conta', { plannedDate: TODAY });
    await replanTask(id, FRIDAY, 'first');
    await replanTask(id, '2026-12-17', 'second');
    await expect(undoReplan('first')).rejects.toThrow('mudou depois');
    expect((await db.tasks.get(id))!.plannedDate).toBe('2026-12-17');
    await undoReplan('second');
    await undoReplan('first');
    expect((await db.tasks.get(id))!.plannedDate).toBe(TODAY);
    await replanTask(id, TODAY, 'third');
    await completeTask(id);
    await expect(undoReplan('third')).rejects.toThrow('mudou depois');
    await expect(undoReplan('nada')).rejects.toThrow('Não há mudança');
  });

  it('o histórico com desfeitos continua um backup válido', async () => {
    const id = await create('Pagar a conta', { plannedDate: TODAY });
    await replanTask(id, FRIDAY, 'a');
    await undoReplan('a');
    const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
    expect(() => validateBackup(backup)).not.toThrow();
  });
});
