import { beforeEach, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { saveTaskDefinition } from './taskDefinitionService';
import { ensureOccurrence } from './occurrenceService';
import { readJourneySnapshot } from './journeyQuery';
import {
  createJourneyBackup,
  inspectJourneyBackup,
  restoreJourneyBackup,
} from './backupDataService';
import { completeTask } from './taskService';
import { exportRawDatabase } from './rawExport';
import { todayView } from '$lib/journey/todayView';
import { inboxView } from './inbox';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-02T15:00:00'));
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initializeJourney();
});

async function withInvalidTask() {
  const valid = await saveTaskDefinition({
    title: 'Válida',
    requestId: 'ok',
    plannedDate: '2026-11-02',
  });
  const invalid = await saveTaskDefinition({
    title: 'Inválida',
    requestId: 'bad',
    plannedDate: '2026-11-02',
  });
  // Prazo fora do formato: só por dado corrompido ou legado.
  await db.tasks.update(invalid, { deadline: '02/11/2026' } as never);
  await db.occurrences.clear();
  return { valid, invalid };
}

it('um cadastro inválido fica fora do plano e é avisado, sem derrubar a leitura nem o backup e sem ser alterado', async () => {
  const { valid, invalid } = await withInvalidTask();
  const stored = await db.tasks.get(invalid);
  const data = await readJourneySnapshot();
  expect(data.invalidTasks).toEqual([
    {
      id: invalid,
      title: 'Inválida',
      reason: 'Escolha um prazo final válido.',
    },
  ]);
  const today = data.plannedToday.map((row) => row.taskId);
  expect(today).toContain(valid);
  expect(today).not.toContain(invalid);
  expect(data.tasks.map((task) => task.id)).toContain(invalid);
  await expect(createJourneyBackup()).resolves.toBeTruthy();
  await expect(ensureOccurrence(invalid)).rejects.toThrow(
    'Escolha um prazo final válido.',
  );
  expect(await db.tasks.get(invalid)).toEqual(stored);
  expect(await db.occurrences.where('taskId').equals(invalid).count()).toBe(0);
});

it('cópia bruta guarda todos os registros como estão, inclusive o inválido, e não altera nada', async () => {
  const { invalid } = await withInvalidTask();
  const before = await db.tasks.get(invalid);
  const copy = await exportRawDatabase(new Date('2026-11-02T15:05:00'));
  expect(copy.format).toBe('lmup-copia-bruta');
  expect(copy.schema).toBe(db.verno);
  expect(copy.exportedAt).toBe(new Date('2026-11-02T15:05:00').toISOString());
  expect(Object.keys(copy.tables).sort()).toEqual(
    db.tables.map((table) => table.name).sort(),
  );
  expect(copy.tables.tasks).toContainEqual(before);
  const parsed = JSON.parse(JSON.stringify(copy));
  expect(
    parsed.tables.tasks.find((task: { id: number }) => task.id === invalid)
      .deadline,
  ).toBe('02/11/2026');
  expect(await db.tasks.get(invalid)).toEqual(before);
});

// Cenário real de recuperação (08/12): o navegador perde os dados e a pessoa
// só tem a cópia bruta (ou o backup comum) feita com um cadastro inválido.
// Antes, a importação recusava o arquivo inteiro por causa desse cadastro.
async function wipeBrowser() {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
}
it('recupera tudo a partir da cópia bruta num banco vazio, com o cadastro inválido intacto e fora do plano', async () => {
  const { valid, invalid } = await withInvalidTask();
  await completeTask(valid);
  const original = {
    tasks: await db.tasks.toArray(),
    events: await db.activityEvents.toArray(),
    profile: (await db.profile.get(1))!,
  };
  const raw = JSON.parse(JSON.stringify(await exportRawDatabase()));
  const summary = inspectJourneyBackup(raw);
  expect(summary.tasks).toBe(2);
  expect(summary.warnings).toContain(
    '1 missão tem um dado de planejamento inválido. Entra como está, fora do plano, até você abrir e salvar de novo.',
  );
  await wipeBrowser();
  expect(await db.tasks.count()).toBe(0);
  await restoreJourneyBackup(raw);
  expect(await db.tasks.get(invalid)).toEqual(
    original.tasks.find((task) => task.id === invalid),
  );
  expect(await db.tasks.get(valid)).toEqual(
    original.tasks.find((task) => task.id === valid),
  );
  expect(await db.activityEvents.toArray()).toEqual(original.events);
  expect(await db.profile.get(1)).toMatchObject({
    totalXpEarned: original.profile.totalXpEarned,
    gold: original.profile.gold,
    food: original.profile.food,
  });
  const data = await readJourneySnapshot();
  expect(data.invalidTasks.map((task) => task.id)).toEqual([invalid]);
  expect(data.plannedToday.map((row) => row.taskId)).not.toContain(invalid);
  // Importar de novo dá o mesmo estado (nada duplica).
  await restoreJourneyBackup(raw);
  expect(await db.tasks.count()).toBe(2);
  expect(await db.activityEvents.toArray()).toEqual(original.events);
});
it('o backup comum com cadastro inválido também volta; cópia de versão mais nova é recusada sem mexer no banco', async () => {
  const { invalid } = await withInvalidTask();
  const stored = await db.tasks.get(invalid);
  const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
  const raw = JSON.parse(JSON.stringify(await exportRawDatabase()));
  await wipeBrowser();
  await restoreJourneyBackup(backup);
  expect(await db.tasks.get(invalid)).toEqual(stored);
  const before = await createJourneyBackup();
  await expect(
    restoreJourneyBackup({ ...raw, schema: db.verno + 1 }),
  ).rejects.toThrow('versão mais nova');
  expect((await createJourneyBackup()).data).toEqual(before.data);
});

// Verificação final do PRD-090 (08/12). A importação só tolera o que o app
// isola: campos de planejamento de um cadastro (os de validatePlanning), que
// as projeções deixam de fora e a execução recusa com o motivo. O resto da
// validação continua igual.
const brokenPlanning: Record<string, Record<string, unknown>> = {
  prazo: { deadline: '02/11/2026' },
  hora: { plannedTime: '25:00' },
  duração: { estimatedMinutes: -5 },
  importância: { importance: 'urgente' },
  'meta sem valor': { tracking: { method: 'time' } },
  'etapas sem passos': { tracking: { method: 'steps' }, subtasks: [] },
};
async function backupWith(change: (data: Record<string, any[]>) => void) {
  const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
  change(backup.data);
  return backup;
}
it.each(Object.entries(brokenPlanning))(
  'planejamento inválido (%s): volta igual, fora do plano, sem execução nem recompensa',
  async (_, broken) => {
    const id = await saveTaskDefinition({
      title: 'Alvo',
      requestId: 'alvo',
      plannedDate: '2026-11-02',
    });
    await db.occurrences.clear();
    const backup = await backupWith((data) => {
      Object.assign(
        data.tasks.find((task) => task.id === id),
        broken,
      );
    });
    const expected = backup.data.tasks.find(
      (task: { id: number }) => task.id === id,
    );
    await wipeBrowser();
    await restoreJourneyBackup(backup);
    expect(await db.tasks.get(id)).toEqual(expected);
    const data = await readJourneySnapshot();
    expect(data.invalidTasks.map((task) => task.id)).toEqual([id]);
    expect(todayView(data, '2026-11-02').planned).toHaveLength(0);
    expect(() => inboxView(data, '2026-11-02')).not.toThrow();
    const profile = await db.profile.get(1);
    await expect(completeTask(id)).rejects.toThrow();
    expect(await db.activityEvents.count()).toBe(0);
    expect(await db.profile.get(1)).toEqual(profile);
    expect(await db.tasks.get(id)).toEqual(expected);
  },
);
it('continua recusando o que não é planejamento de cadastro, sem tocar no banco', async () => {
  const { invalid } = await withInvalidTask();
  await completeTask(
    (await db.tasks.toArray()).find((task) => task.id !== invalid)!.id!,
  );
  const before = await createJourneyBackup();
  const cases: [string, (data: Record<string, any[]>) => void][] = [
    [
      'ocorrência com planejamento inválido',
      (data) => (data.occurrences[0].deadline = '02/11/2026'),
    ],
    ['saldo negativo', (data) => ((data as any).profile.gold = -1)],
    [
      'recorrência inválida',
      (data) => (data.tasks[0].recurrence = { kind: 'nunca' }),
    ],
    ['área inexistente', (data) => (data.tasks[0].areaId = 999)],
    ['recibo sem missão', (data) => (data.activityEvents[0].taskId = 999)],
    ['IDs duplicados', (data) => data.tasks.push({ ...data.tasks[0] })],
  ];
  for (const [name, change] of cases) {
    const backup = await backupWith(change);
    // A mensagem da ocorrência vem crua de validatePlanning (PRD-064 trata
    // o texto das recusas); o que importa aqui é recusar sem gravar nada.
    await expect(restoreJourneyBackup(backup), name).rejects.toThrow();
    expect((await createJourneyBackup()).data, name).toEqual(before.data);
  }
  // A cópia bruta passa pela mesma validação.
  const raw = JSON.parse(JSON.stringify(await exportRawDatabase()));
  raw.tables.profile[0].gold = -1;
  await expect(restoreJourneyBackup(raw)).rejects.toThrow('Backup inválido');
  expect((await createJourneyBackup()).data).toEqual(before.data);
});
it('falha no meio da gravação desfaz a importação inteira', async () => {
  await withInvalidTask();
  const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
  await saveTaskDefinition({ title: 'Só no banco atual', requestId: 'atual' });
  const before = await createJourneyBackup();
  const failure = () => {
    throw new Error('Falha simulada');
  };
  db.occurrences.hook('creating', failure);
  db.tasks.hook('creating', failure);
  try {
    await expect(restoreJourneyBackup(backup)).rejects.toThrow(
      'Falha simulada',
    );
  } finally {
    db.occurrences.hook('creating').unsubscribe(failure);
    db.tasks.hook('creating').unsubscribe(failure);
  }
  expect((await createJourneyBackup()).data).toEqual(before.data);
});
