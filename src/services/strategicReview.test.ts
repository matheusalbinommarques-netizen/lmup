import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type HeroProject } from './db';
import { initializeJourney } from './profileService';
import { createObjective } from '$lib/objectives/objectives';
import {
  NOTE_LIMIT,
  deleteNote,
  periodRange,
  periodResults,
  restoreNote,
  reviewDue,
  saveNote,
  setCadence,
  validateStrategicReview,
} from './strategicReview';
import { createJourneyBackup, restoreJourneyBackup } from './backupDataService';

const TODAY = '2026-11-16';
const state = async () => (await db.profile.get(1))!.strategicReview;
const note = (extra = {}) => ({
  id: 'n1',
  from: '2026-10-18',
  to: TODAY,
  text: 'Manter o estudo e largar o resto.',
  ...extra,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  await db.delete();
  await db.open();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

describe('notas', () => {
  it('guardar, corrigir pelo mesmo id, apagar e desfazer', async () => {
    const before = (await db.profile.get(1))!;
    await saveNote(note());
    await saveNote(note());
    expect((await state())!.notes).toHaveLength(1);
    await saveNote(note({ text: 'Outra decisão.' }));
    const [saved] = (await state())!.notes;
    expect(saved).toMatchObject({ id: 'n1', text: 'Outra decisão.' });
    expect(saved.editedAt).toBeTruthy();
    await deleteNote('n1');
    expect((await state())!.notes).toEqual([]);
    await restoreNote(saved);
    await restoreNote(saved);
    expect((await state())!.notes).toEqual([saved]);
    // Nenhum outro campo do perfil muda, nem saldo.
    const after = (await db.profile.get(1))!;
    delete after.strategicReview;
    expect(after).toEqual(before);
  });
  it('recusa vazia ou longa demais sem gravar', async () => {
    await expect(saveNote(note({ text: '  ' }))).rejects.toThrow('Escreva');
    await expect(
      saveNote(note({ text: 'a'.repeat(NOTE_LIMIT + 1) })),
    ).rejects.toThrow(String(NOTE_LIMIT));
    expect(await state()).toBeUndefined();
  });
});

describe('lembrete', () => {
  it('só aparece para quem pediu, depois do período, e some ao guardar', async () => {
    expect(reviewDue(undefined, TODAY)).toBe(false);
    await setCadence('month', TODAY);
    expect(reviewDue(await state(), '2026-12-15')).toBe(false);
    expect(reviewDue(await state(), '2026-12-16')).toBe(true);
    vi.setSystemTime(new Date('2026-12-20T10:00:00'));
    await saveNote(note({ to: '2026-12-20' }));
    expect(reviewDue(await state(), '2026-12-20')).toBe(false);
    expect(reviewDue(await state(), '2027-01-19')).toBe(true);
    await setCadence('quarter', '2026-12-20');
    expect(reviewDue(await state(), '2027-01-19')).toBe(false);
    await setCadence(null, '2026-12-20');
    expect(await state()).toEqual({
      version: 1,
      notes: [expect.objectContaining({ id: 'n1' })],
    });
    expect(reviewDue(await state(), '2028-01-01')).toBe(false);
  });
});

describe('resultados do período', () => {
  it('junta avaliações e projetos encerrados, do mais novo ao antigo', () => {
    const objective = {
      ...createObjective({ name: 'Dormir melhor' }, TODAY, 'o1'),
      entries: [
        { id: 'a', date: '2026-11-10', assessment: 'avancou' as const },
        { id: 'b', date: '2026-09-01', assessment: 'igual' as const },
      ],
    };
    const projects = [
      {
        id: 3,
        name: 'Quarto',
        status: 'concluido',
        closedAt: new Date('2026-11-12T10:00:00').toISOString(),
        outcome: {
          kind: 'result',
          at: new Date('2026-11-12T10:00:00').toISOString(),
          result: 'Pintado',
          learned: 'Medir antes',
        },
      },
      { id: 4, name: 'Aberto', status: 'em_andamento' },
    ] as HeroProject[];
    expect(
      periodResults([objective], projects, periodRange('month', TODAY)).map(
        (row) => [row.name, row.date, row.text],
      ),
    ).toEqual([
      ['Quarto', '2026-11-12', 'Pintado · Medir antes'],
      ['Dormir melhor', '2026-11-10', null],
    ]);
  });
});

describe('backup', () => {
  it('vai e volta no backup; campo inválido é recusado inteiro', async () => {
    await saveNote(note());
    await setCadence('quarter', TODAY);
    const saved = await state();
    const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
    await deleteNote('n1');
    await restoreJourneyBackup(backup);
    expect(await state()).toEqual(saved);
    backup.data.profile.strategicReview.notes[0].text = 3;
    await expect(restoreJourneyBackup(backup)).rejects.toThrow();
    expect(await state()).toEqual(saved);
  });
  it('validação recusa chaves e combinações desconhecidas', () => {
    for (const bad of [
      null,
      { version: 2, notes: [] },
      { version: 1, notes: [], extra: 1 },
      { version: 1, notes: [], cadence: 'month' },
      { version: 1, notes: [note(), note()] },
    ])
      expect(() => validateStrategicReview(bad)).toThrow('preservados');
  });
});
