// §8.7.2 (lote 5A): voltar depois de uma ausência, arrumar em lote e dividir
// em passo menor. Dados sintéticos; nada aqui pode tocar recibos ou saldos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { completeTask } from './taskService';
import { setTaskStep } from './journeyService';
import { readJourneySnapshot } from './journeyQuery';
import { todayView } from '$lib/journey/todayView';
import { awayFrom, leftovers } from './comeback';
import { catchUp, undoCatchUp } from './catchUp';
import { nextStep, splitTask, undoSplit } from './taskSteps';
import { ensureOccurrence } from './occurrenceService';
import {
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';

const BEFORE = '2026-11-02';
const TODAY = '2026-11-23';
const day = (date: string) => vi.setSystemTime(new Date(`${date}T12:00:00`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  day(BEFORE);
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

type Extra = Partial<Parameters<typeof saveTaskDefinition>[0]>;
const add = (title: string, extra: Extra = {}) =>
  saveTaskDefinition({
    title,
    requestId: crypto.randomUUID(),
    plannedDate: BEFORE,
    tracking: { method: 'direct' },
    ...extra,
  });
const left = async () => {
  const data = await readJourneySnapshot();
  return leftovers(todayView(data, TODAY).planned, data, TODAY);
};
const money = async () =>
  JSON.stringify([
    await db.profile.toArray().then(([p]) => [p.gold, p.food, p.totalXpEarned]),
    await db.activityEvents.toArray(),
    await db.xpLogs.toArray(),
  ]);
const taskOf = async (id: number) => (await db.tasks.get(id))!;

describe('ausência', () => {
  const away = async (today = TODAY) =>
    awayFrom(await readJourneySnapshot(), today);

  it('conta desde o último registro e só a partir de sete dias', async () => {
    const id = await add('Lavar a louça');
    await completeTask(id);
    expect(await away('2026-11-08')).toBeNull();
    expect(await away('2026-11-09')).toEqual({ since: BEFORE, days: 7 });
    day(TODAY);
    expect(await away()).toEqual({ since: BEFORE, days: 21 });
  });

  it('arrumar hoje não encerra a volta; concluir hoje encerra', async () => {
    const id = await add('Trocar a lâmpada');
    await add('Pagar a conta');
    day(TODAY);
    const [item] = (await left()).tasks;
    await catchUp([item.row], 'someday', 'lote-a');
    expect(await away()).toEqual({ since: BEFORE, days: 21 });
    await completeTask(id === item.task.id ? id + 1 : id);
    expect(await away()).toBeNull();
  });

  it('perfil sem nenhum registro não está voltando', async () => {
    await db.tasks.clear();
    expect(await away()).toBeNull();
  });
});

describe('o que ficou', () => {
  it('lista avulsas sem progresso e datas pendentes; o resto fica no dia', async () => {
    const loose = await add('Lavar o carro');
    const part = await add('Ler o relatório', {
      tracking: { method: 'percentage' },
    });
    const keep = await add('Pagar o aluguel', {
      recurrence: { kind: 'monthly', startDate: BEFORE, monthDay: 2 } as never,
      missedPolicy: 'keep',
    });
    await add('Ideia sem dia', { plannedDate: null });
    await add('Futura', { plannedDate: '2026-12-10' });
    const row = await ensureOccurrence(part, BEFORE);
    await db.occurrences.update(row.id, { value: 40 });
    day(TODAY);
    const found = await left();
    expect(found.tasks.map(({ task }) => task.id)).toEqual([loose]);
    expect(found.dates.map(({ task, since }) => [task.id, since])).toEqual([
      [keep, BEFORE],
    ]);
  });
});

describe('arrumar em lote', () => {
  it.each(['someday', 'inbox', 'archive'] as const)(
    '%s muda todas, não repete e se desfaz inteiro',
    async (action) => {
      const ids = [await add('Uma'), await add('Duas'), await add('Três')];
      await ensureOccurrence(ids[1], BEFORE);
      // Cadastro antigo, sem data de edição: também volta como estava.
      await db.tasks.update(ids[2], { updatedAt: undefined });
      day(TODAY);
      const start = await Promise.all(ids.map(taskOf));
      const planBefore = todayView(
        await readJourneySnapshot(),
        TODAY,
      ).planned.map((row) => row.taskId);
      const cash = await money();
      const items = (await left()).tasks.map((item) => item.row);
      await catchUp(items, action, 'lote-b');
      const audits = await db.productivityAudit.count();
      await catchUp(items, action, 'lote-b');
      expect(await db.productivityAudit.count()).toBe(audits);
      for (const id of ids) {
        const task = await taskOf(id);
        if (action === 'archive') expect(task.archived).toBe(true);
        else {
          expect(task.plannedDate).toBeNull();
          expect(!!task.someday).toBe(action === 'someday');
        }
      }
      await undoCatchUp('lote-b');
      await undoCatchUp('lote-b');
      for (const [index, id] of ids.entries()) {
        const task = await taskOf(id);
        expect(task.plannedDate).toBe(BEFORE);
        expect(!!task.someday).toBe(false);
        expect(!!task.archived).toBe(false);
        expect(task.updatedAt).toEqual(start[index].updatedAt);
      }
      expect(
        todayView(await readJourneySnapshot(), TODAY).planned.map(
          (row) => row.taskId,
        ),
      ).toEqual(planBefore);
      expect(await money()).toBe(cash);
    },
  );

  it('dispensa as datas marcadas e devolve todas', async () => {
    await add('Regar as plantas', {
      recurrence: {
        kind: 'weekdays',
        startDate: BEFORE,
        days: [1],
      } as never,
      missedPolicy: 'keep',
    });
    day(TODAY);
    const dates = (await left()).dates;
    expect(dates.map((item) => item.since)).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
    ]);
    await catchUp(
      dates.slice(0, 2).map((item) => item.row),
      'dismiss',
      'lote-c',
    );
    expect((await left()).dates.map((item) => item.since)).toEqual([
      '2026-11-16',
    ]);
    await undoCatchUp('lote-c');
    expect((await left()).dates).toHaveLength(3);
  });

  it('se uma não pode mudar, nenhuma muda; desfazer também é tudo ou nada', async () => {
    const one = await add('Uma'),
      two = await add('Duas');
    day(TODAY);
    const items = (await left()).tasks.map((item) => item.row);
    await completeTask(two);
    await expect(catchUp(items, 'someday', 'lote-d')).rejects.toThrow(
      /“Duas”.*Nada foi mudado/,
    );
    expect((await taskOf(one)).plannedDate).toBe(BEFORE);

    const rows = (await left()).tasks.map((item) => item.row);
    const three = await add('Três', { plannedDate: BEFORE });
    await catchUp(
      [...rows, (await left()).tasks.find((i) => i.task.id === three)!.row],
      'someday',
      'lote-e',
    );
    await saveTaskDefinition({
      editId: three,
      title: 'Três',
      requestId: crypto.randomUUID(),
      expectedRevision: (await taskOf(three)).definitionRevision,
      plannedDate: '2026-12-01',
    });
    await expect(undoCatchUp('lote-e')).rejects.toThrow();
    expect((await taskOf(one)).someday).toBe(true);
  });

  it('o backup leva o lote e a volta dele', async () => {
    await add('Uma');
    await add('Duas');
    day(TODAY);
    const items = (await left()).tasks.map((item) => item.row);
    await catchUp(items, 'archive', 'lote-f');
    await undoCatchUp('lote-f');
    const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
    validateBackup(backup);
    const tasks = await db.tasks.toArray();
    await restoreJourneyBackup(backup);
    expect(JSON.stringify(await db.tasks.toArray())).toBe(
      JSON.stringify(tasks),
    );
  });
});

describe('dividir em passo menor', () => {
  const next = async (id: number) => {
    const data = await readJourneySnapshot();
    const row = todayView(data, BEFORE).planned.find((r) => r.taskId === id)!;
    return nextStep(await taskOf(id), row, BEFORE);
  };

  it('entra antes do primeiro não feito e leva as marcas junto', async () => {
    const id = await add('Arrumar o quarto', {
      steps: ['Juntar a roupa', 'Guardar os livros', 'Varrer'],
    });
    await ensureOccurrence(id, BEFORE);
    await setTaskStep(id, 0, true);
    await setTaskStep(id, 2, true);
    const cash = await money();
    const undo = await splitTask(id, ['Abrir a janela', '  ', 'Pegar a caixa']);
    let task = await taskOf(id);
    expect(task.subtasks).toEqual([
      'Juntar a roupa',
      'Abrir a janela',
      'Pegar a caixa',
      'Guardar os livros',
      'Varrer',
    ]);
    expect(task.completedSubtasks).toEqual([0, 4]);
    expect(task.tracking?.method).toBe('direct');
    expect(await next(id)).toEqual({
      label: 'Abrir a janela',
      done: 2,
      total: 5,
    });
    await undoSplit(undo);
    task = await taskOf(id);
    expect(task.subtasks).toHaveLength(3);
    expect(task.completedSubtasks).toEqual([0, 2]);
    expect(await money()).toBe(cash);
  });

  it('sem passos antes, continua concluindo direto e volta a não ter', async () => {
    const id = await add('Ligar para o banco', { estimatedMinutes: 20 });
    const undo = await splitTask(id, ['Achar o número']);
    expect((await taskOf(id)).estimatedMinutes).toBe(20);
    expect((await taskOf(id)).plannedDate).toBe(BEFORE);
    await undoSplit(undo);
    expect((await taskOf(id)).subtasks).toEqual([]);
    await splitTask(id, ['Achar o número']);
    expect(await completeTask(id)).toBeTruthy();
  });

  it('desfazer recusa depois que o passo novo foi feito', async () => {
    const id = await add('Organizar as fotos', {
      steps: ['Copiar do celular'],
    });
    const undo = await splitTask(id, ['Achar o cabo']);
    await setTaskStep(id, 0, true);
    await expect(undoSplit(undo)).rejects.toThrow('mudaram depois');
    expect((await taskOf(id)).subtasks).toHaveLength(2);
  });

  it('repetição: as marcas de outro dia não contam como feitas', async () => {
    const id = await add('Limpar a cozinha', {
      steps: ['Pia', 'Chão'],
      recurrence: { kind: 'daily', startDate: BEFORE } as never,
    });
    await setTaskStep(id, 0, true);
    day('2026-11-03');
    await splitTask(id, ['Tirar o lixo']);
    expect((await taskOf(id)).subtasks).toEqual([
      'Tirar o lixo',
      'Pia',
      'Chão',
    ]);
  });

  it('recusa passo vazio, missão concluída e missão arquivada', async () => {
    const id = await add('Feita');
    await expect(splitTask(id, [' '])).rejects.toThrow('pelo menos um passo');
    await completeTask(id);
    await expect(splitTask(id, ['x'])).rejects.toThrow('já foi concluída');
  });
});
