// Ponte entre as telas de objetivos e o objectiveService: cada gesto da tela
// vira gravação real, com revisão esperada, e erro não altera o banco.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { db } from '$services/db';
import { initializeJourney } from '$services/profileService';
import { saveHeroProject } from '$services/projectService';
import { saveTaskDefinition } from '$services/taskDefinitionService';
import { saveRoutine } from '$services/routineService';
import { saveArea } from '$services/areaService';
import {
  deleteObjective,
  linkTarget,
  objectives,
  saveObjective,
  storeError,
  updateObjective,
} from './store';
import {
  createObjective,
  linkProject,
  linkRoutine,
  linkTask,
} from './objectives';

let stop: () => void = () => {};
async function settle() {
  // liveQuery entrega a próxima leitura de forma assíncrona.
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
}
async function start() {
  stop();
  stop = objectives.subscribe(() => {});
  await settle();
}
const current = (id: string) => get(objectives).find((row) => row.id === id)!;

beforeEach(async () => {
  stop();
  vi.useRealTimers();
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initializeJourney();
  storeError.set('');
});

async function world() {
  const projectId = await saveHeroProject({ name: 'Maratona', requestId: 'p' });
  const routineTask = await saveTaskDefinition({
    title: 'Correr',
    requestId: 'r',
  });
  const routineId = await saveRoutine({
    id: 'rotina-corrida',
    name: 'Corrida',
    days: [1, 3, 5],
    startDate: '2026-11-02',
    entries: [{ taskId: routineTask, time: null }],
  });
  const areaId = await saveArea('Saúde');
  await start();
  const id = (await saveObjective(
    createObjective(
      {
        name: 'Correr 10 km',
        areaId,
        horizon: 'finito',
        indicator: { kind: 'quantitativo', unit: 'km', start: 3, target: 10 },
      },
      '2026-11-02T10:00:00.000Z',
      'tela-1',
    ),
  ))!;
  await settle();
  return { projectId, routineId, areaId, id };
}

describe('store de objetivos sobre o schema 7', () => {
  it('criar grava a linha real e a tela recebe pela leitura ao vivo', async () => {
    const w = await world();
    const row = (await db.objectives.get(w.id))!;
    expect(row).toMatchObject({
      name: 'Correr 10 km',
      kind: 'finito',
      areaId: w.areaId,
      status: 'ativo',
      revision: 1,
    });
    expect(row.indicators).toEqual([
      expect.objectContaining({
        id: 'principal',
        unit: 'km',
        start: 3,
        target: 10,
      }),
    ]);
    expect(current(w.id)).toMatchObject({
      horizon: 'finito',
      indicator: { kind: 'quantitativo', unit: 'km', start: 3, target: 10 },
    });
  });

  it('missão avulsa vincula e desvincula; a de projeto é recusada com motivo', async () => {
    const w = await world();
    const free = await saveTaskDefinition({
      title: 'Comprar tênis',
      requestId: 'm1',
    });
    const inProject = await saveTaskDefinition({
      title: 'Inscrição',
      projectId: w.projectId,
      requestId: 'm2',
    });
    expect(await updateObjective(w.id, (o) => linkTask(o, free))).toBe(true);
    await settle();
    expect(current(w.id).taskIds).toEqual([free]);
    expect(await updateObjective(w.id, (o) => linkTask(o, inProject))).toBe(
      false,
    );
    expect(get(storeError)).toContain('pelo projeto');
    expect(await db.objectiveLinks.count()).toBe(1);
    await updateObjective(w.id, (o) => linkTask(o, free, false));
    await settle();
    expect(current(w.id).taskIds).toEqual([]);
  });

  it('vincular, avaliar, pausar e desvincular viram gravações reais com revisão', async () => {
    const w = await world();
    expect(
      await updateObjective(w.id, (o) =>
        linkRoutine(linkProject(o, w.projectId), w.routineId),
      ),
    ).toBe(true);
    await settle();
    expect(current(w.id).projectIds).toEqual([w.projectId]);
    expect(current(w.id).routineIds).toEqual([w.routineId]);
    expect(await db.objectiveLinks.count()).toBe(2);

    await updateObjective(w.id, (o) => ({
      ...o,
      entries: [
        ...o.entries,
        {
          id: 'av-1',
          date: '2026-11-09',
          assessment: 'avancou',
          value: 5,
          note: 'Corri 5 km',
          adjustment: 'Mais um treino longo',
        },
      ],
    }));
    await settle();
    const review = (await db.objectiveReviews.toArray())[0];
    expect(review).toMatchObject({
      objectiveId: w.id,
      assessment: 'avancou',
      indicatorId: 'principal',
      value: 5,
      adjustment: 'Mais um treino longo',
    });

    await updateObjective(w.id, (o) => ({ ...o, status: 'encerrado' }));
    await settle();
    expect((await db.objectives.get(w.id))!.status).toBe('deixado');
    expect(current(w.id).status).toBe('encerrado');

    await updateObjective(w.id, (o) => linkProject(o, w.projectId, false));
    await settle();
    expect(current(w.id).projectIds).toEqual([]);
    expect(await db.projects.get(w.projectId)).toBeTruthy();
    expect(await db.objectiveReviews.count()).toBe(1);
  });

  it('mesma avaliação enviada duas vezes (clique duplo) grava uma só', async () => {
    const w = await world();
    const entry = {
      id: 'av-dup',
      date: '2026-11-09',
      assessment: 'igual' as const,
      value: null,
      note: '',
      adjustment: '',
    };
    const add = (o: ReturnType<typeof current>) => ({
      ...o,
      entries: [...o.entries, entry],
    });
    await Promise.all([updateObjective(w.id, add), updateObjective(w.id, add)]);
    await settle();
    expect(await db.objectiveReviews.count()).toBe(1);
  });

  it('trocar o objetivo de um projeto move o vínculo (um objetivo por item)', async () => {
    const w = await world();
    await linkTarget(w.id, 'project', w.projectId);
    const other = (await saveObjective(
      createObjective(
        { name: 'Dormir melhor' },
        '2026-11-02T10:00:00.000Z',
        'tela-2',
      ),
    ))!;
    await linkTarget(other, 'project', w.projectId);
    await settle();
    expect(current(w.id).projectIds).toEqual([]);
    expect(current(other).projectIds).toEqual([w.projectId]);
    expect(await db.objectiveLinks.count()).toBe(1);
  });

  it('excluir o objetivo remove vínculos e avaliações, nunca o projeto', async () => {
    const w = await world();
    await linkTarget(w.id, 'project', w.projectId);
    await settle();
    expect(await deleteObjective(w.id)).toBe(true);
    await settle();
    expect(get(objectives)).toEqual([]);
    expect(await db.objectiveLinks.count()).toBe(0);
    expect(await db.projects.get(w.projectId)).toBeTruthy();
  });

  it('nome vazio: erro na tela e banco intacto', async () => {
    const w = await world();
    const before = JSON.stringify(await db.objectives.get(w.id));
    expect(await updateObjective(w.id, (o) => ({ ...o, name: '  ' }))).toBe(
      false,
    );
    expect(get(storeError)).toContain('nome');
    expect(JSON.stringify(await db.objectives.get(w.id))).toBe(before);
  });
});
