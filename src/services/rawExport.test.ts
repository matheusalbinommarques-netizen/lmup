import { beforeEach, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { saveTaskDefinition } from './taskDefinitionService';
import { ensureOccurrence } from './occurrenceService';
import { readJourneySnapshot } from './journeyQuery';
import { createJourneyBackup } from './backupDataService';
import { exportRawDatabase } from './rawExport';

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
