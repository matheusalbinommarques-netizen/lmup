// Lote 4A: ordem e estimativa gravadas no projeto, e a ida e volta do backup.
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import {
  changeProjectStatus,
  createHeroProject,
  saveExtraEffort,
  saveHeroProject,
  saveProjectOrder,
} from './projectService';
import {
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';

beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
});
const create = async (...names: string[]) => {
  const ids: number[] = [];
  for (const name of names) ids.push(await createHeroProject({ name }));
  return ids;
};
const ranks = async () =>
  Object.fromEntries(
    (await db.projects.toArray()).map((row) => [row.name, row.rank]),
  );

describe('ordem dos projetos', () => {
  it('grava só o lugar, devolve a anterior e repetir não muda nada', async () => {
    const [a, b, c] = await create('A', 'B', 'C');
    const profile = await db.profile.get(1);
    const before = await db.projects.toArray();
    expect(await saveProjectOrder([c, a, b])).toEqual([a, b, c]);
    expect(await ranks()).toEqual({ A: 2, B: 3, C: 1 });
    const after = await db.projects.toArray();
    expect(after.map(({ rank, ...row }) => (void rank, row))).toEqual(before);
    expect(await saveProjectOrder([c, a, b])).toEqual([c, a, b]);
    expect(await db.projects.toArray()).toEqual(after);
    // Desfazer é gravar a anterior.
    await saveProjectOrder([a, b, c]);
    expect(await ranks()).toEqual({ A: 1, B: 2, C: 3 });
    expect(await db.profile.get(1)).toEqual(profile);
    expect(await db.activityEvents.count()).toBe(0);
  });

  it('não invalida uma edição aberta, e editar ou pausar conserva o lugar', async () => {
    const [a, b] = await create('A', 'B');
    await saveProjectOrder([b, a]);
    await saveHeroProject({ name: 'B novo' }, b, 1);
    await changeProjectStatus(b, 'pausado');
    expect(await db.projects.get(b)).toMatchObject({ rank: 1, name: 'B novo' });
  });
});

describe('estimativa do que falta', () => {
  it('grava, conserva quando não é informada e apaga com null', async () => {
    const id = await createHeroProject({ name: 'A', extraEffort: 600 });
    const saved = (await db.projects.get(id))!;
    expect(saved.effortLeft?.extra).toBe(600);
    await saveHeroProject({ name: 'A2' }, id, 1);
    expect((await db.projects.get(id))!.effortLeft).toEqual(saved.effortLeft);
    await saveHeroProject({ name: 'A2', extraEffort: null }, id, 2);
    expect((await db.projects.get(id))!.effortLeft).toBeNull();
    for (const extraEffort of [-1, 1.5, 120_001])
      await expect(
        createHeroProject({ name: 'X', extraEffort }),
      ).rejects.toThrow('2.000 horas');
  });

  it('ajustar pela conta muda só a estimativa, e dá para voltar atrás', async () => {
    const id = await createHeroProject({
      name: 'A',
      extraEffort: 600,
      targetDate: '2027-01-10',
    });
    const before = (await db.projects.get(id))!;
    const previous = await saveExtraEffort(id, 300);
    expect(previous).toEqual(before.effortLeft);
    const changed = (await db.projects.get(id))!;
    expect(changed.effortLeft?.extra).toBe(300);
    expect({ ...changed, effortLeft: 0, updatedAt: 0, revision: 0 }).toEqual({
      ...before,
      effortLeft: 0,
      updatedAt: 0,
      revision: 0,
    });
    // Volta inteira, com a data da primeira estimativa.
    await saveExtraEffort(id, previous);
    expect((await db.projects.get(id))!.effortLeft).toEqual(before.effortLeft);
    // Uma edição aberta em outra aba não passa por cima do ajuste.
    await expect(saveHeroProject({ name: 'B' }, id, 1)).rejects.toThrow(
      'outra aba',
    );
    await expect(saveExtraEffort(id, -5)).rejects.toThrow('2.000 horas');
  });
});

describe('backup', () => {
  it('leva e traz ordem e estimativa, sem mudar o formato', async () => {
    const [a, b] = await create('A', 'B');
    await saveHeroProject({ name: 'A', extraEffort: 90 }, a, 1);
    await saveProjectOrder([b, a]);
    const file = await createJourneyBackup();
    expect(file.meta.formatVersion).toBe(5);
    const before = await db.projects.toArray();
    await db.projects.clear();
    await restoreJourneyBackup(JSON.parse(JSON.stringify(file)));
    const after = await db.projects.toArray();
    expect(after.map((row) => [row.name, row.rank, row.effortLeft])).toEqual(
      before.map((row) => [row.name, row.rank, row.effortLeft]),
    );
  });

  it('recusa lugar ou estimativa fora do formato', async () => {
    await create('A');
    const file = JSON.parse(JSON.stringify(await createJourneyBackup()));
    for (const bad of [
      { rank: 0 },
      { rank: 'x' },
      { effortLeft: { extra: 0, at: '2026-12-10T10:00:00.000Z' } },
      { effortLeft: { extra: 60, at: 'ontem' } },
      { effortLeft: 60 },
    ]) {
      const copy = structuredClone(file);
      Object.assign(copy.data.projects[0], bad);
      expect(() => validateBackup(copy)).toThrow();
    }
  });
});
