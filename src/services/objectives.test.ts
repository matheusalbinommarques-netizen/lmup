// Release N (§8.2.3): schema 7, serviços de objetivos e backup formato 5.
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, LevelMeUpDB, LEGACY_STORES } from './db';
import { get } from 'svelte/store';
import { dbConnection } from './dbLifecycle';
import { initializeJourney } from './profileService';
import { saveTaskDefinition } from './taskDefinitionService';
import { saveHeroProject } from './projectService';
import { saveRoutine } from './routineService';
import { saveArea, deleteArea } from './areaService';
import { erasePersonalTask } from './personalTaskDeletion';
import { readFileSync } from 'node:fs';
import {
  BACKUP_FORMAT,
  createJourneyBackup,
  inspectJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
  preMigrationBackup,
  createPreviousVersionBackup,
  latestRecoveryBackup,
} from './backupDataService';
import {
  addObjectiveReview,
  deleteObjective,
  deleteObjectiveReview,
  linkObjective,
  objectiveForTarget,
  objectivesSnapshot,
  saveObjective,
  setObjectiveStatus,
  unlinkObjective,
  updateObjectiveReview,
} from './objectiveService';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-02T15:00:00'));
  dbConnection.set('ok');
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initializeJourney();
});
afterEach(() => dbConnection.set('ok'));

async function world() {
  const projectId = await saveHeroProject({ name: 'Maratona', requestId: 'p' });
  const routineTask = await saveTaskDefinition({
    title: 'Correr',
    requestId: 'rt',
  });
  const routineId = await saveRoutine({
    id: 'rotina-corrida',
    name: 'Corrida',
    days: [1, 3, 5],
    startDate: '2026-11-02',
    entries: [{ taskId: routineTask, time: null }],
  });
  const loose = await saveTaskDefinition({
    title: 'Marcar consulta',
    requestId: 'loose',
  });
  const inProject = await saveTaskDefinition({
    title: 'Inscrição',
    requestId: 'ip',
    projectId,
  });
  const objectiveId = await saveObjective(
    {
      name: 'Correr 10 km',
      kind: 'finito',
      why: 'Saúde',
      indicators: [{ id: 'km', name: 'Distância', unit: 'km', target: 10 }],
    },
    { requestId: 'o1' },
  );
  await linkObjective(objectiveId, 'project', projectId, 'l1');
  await linkObjective(objectiveId, 'routine', routineId, 'l2');
  await linkObjective(objectiveId, 'task', loose, 'l3');
  await addObjectiveReview(
    objectiveId,
    {
      date: '2026-11-02',
      assessment: 'avancou',
      indicatorId: 'km',
      value: 5,
      note: 'Primeira semana',
    },
    'r1',
  );
  return { projectId, routineId, routineTask, loose, inProject, objectiveId };
}

const fingerprint = async () =>
  JSON.stringify(
    await Promise.all(
      db.tables
        .filter((table) => table.name !== 'recoverySnapshots')
        .map(async (table) => [table.name, await table.toArray()]),
    ),
  );

describe('schema 7', () => {
  it('o app e o controlador offline anunciam o schema do banco', () => {
    // Sem isso, a publicação aceitaria um build que migra o banco sem a
    // trava de "migração explícita" (local-release-store.mjs).
    const schemaIn = (file: string, pattern: RegExp) =>
      Number(readFileSync(file, 'utf8').match(pattern)?.[1]);
    expect(db.verno).toBe(7);
    expect(schemaIn('src/services/pwaService.ts', /APP_SCHEMA = (\d+)/)).toBe(
      db.verno,
    );
    expect(schemaIn('pwa/worker.js', /const SCHEMA = (\d+)/)).toBe(db.verno);
  });

  it('o upgrade de um banco 6 sintético preserva todas as tabelas e guarda uma cópia migration-v6', async () => {
    const name = 'UpgradeV6';
    const v6 = new Dexie(name);
    v6.version(6).stores({
      ...LEGACY_STORES,
      xpLogs: '++id, date, areaId, createdAt, eventId',
      activityEvents:
        'id, sequence, kind, taskId, projectId, sourceEventId, date',
      recoverySnapshots: 'id, createdAt, reason',
      occurrences: 'id, taskId, originDate, plannedDate, routineId, status',
      routines: 'id, status',
      planVersions: 'id, taskId, effectiveFrom',
      executionRecords: 'id, occurrenceId, localDate, recordedAt',
      productivityAudit: 'id, entityId, recordedAt',
      savedMissionSessions: 'id, status',
      achievementReceipts: 'id, earnedAt',
    });
    // Copia o banco de teste atual (perfil inicial + um mundo de dados) para o v6.
    await world();
    const source: Record<string, unknown[]> = {};
    for (const table of db.tables)
      if (
        !['objectives', 'objectiveLinks', 'objectiveReviews'].includes(
          table.name,
        )
      )
        source[table.name] = await table.toArray();
    await v6.open();
    await v6.transaction('rw', v6.tables, async () => {
      for (const table of v6.tables)
        if (source[table.name]?.length)
          await table.bulkAdd(source[table.name] as never[]);
    });
    const before = Object.fromEntries(
      await Promise.all(
        v6.tables.map(async (t) => [t.name, JSON.stringify(await t.toArray())]),
      ),
    );
    v6.close();
    const upgraded = new LevelMeUpDB(name);
    await upgraded.open();
    for (const [table, rows] of Object.entries(before))
      if (table !== 'recoverySnapshots')
        expect(JSON.stringify(await upgraded.table(table).toArray())).toBe(
          rows,
        );
    const snapshot = await upgraded.recoverySnapshots.get('migration-v6');
    expect(snapshot?.reason).toBe('migration-v6');
    expect(JSON.stringify(snapshot?.data.tasks)).toBe(before.tasks);
    expect(await upgraded.objectives.count()).toBe(0);
    upgraded.close();
    await Dexie.delete(name);
  });

  it('a aba antiga fecha a conexão e pede atualização quando outra abre um schema mais novo', async () => {
    const name = 'TwoTabs';
    const oldTab = new LevelMeUpDB(name);
    await oldTab.open();
    const newer = new Dexie(name);
    newer.version(8).stores({ futureTable: 'id' });
    await newer.open();
    expect(get(dbConnection)).toBe('outdated');
    expect(oldTab.isOpen()).toBe(false);
    await expect(oldTab.tasks.count()).rejects.toThrow();
    newer.close();
    await Dexie.delete(name);
  });

  it('a aba nova avisa quando uma aba antiga segura o banco e conclui ao ela fechar', async () => {
    const name = 'Blocked';
    const native = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 60);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('profile', {
          keyPath: 'id',
          autoIncrement: true,
        });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tab = new LevelMeUpDB(name);
    const opening = tab.open();
    await vi.waitFor(() => expect(get(dbConnection)).toBe('blocked'));
    native.close();
    await opening;
    expect(tab.verno).toBe(7);
    tab.close();
    await Dexie.delete(name);
  });
});

describe('serviço de objetivos', () => {
  it('cria com identificador estável, liga projeto, rotina e missão avulsa e herda o objetivo nas missões', async () => {
    const w = await world();
    const snapshot = await objectivesSnapshot();
    expect(snapshot.objectives).toHaveLength(1);
    expect(snapshot.objectives[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(snapshot.links).toHaveLength(3);
    expect(snapshot.reviews[0]).toMatchObject({
      assessment: 'avancou',
      value: 5,
      indicatorId: 'km',
    });
    expect((await objectiveForTarget('task', w.inProject))?.id).toBe(
      w.objectiveId,
    );
    expect((await objectiveForTarget('task', w.routineTask))?.id).toBe(
      w.objectiveId,
    );
    expect((await objectiveForTarget('task', w.loose))?.id).toBe(w.objectiveId);
  });

  it('missão de projeto ou de rotina não recebe vínculo próprio (DT-3)', async () => {
    const w = await world();
    await expect(
      linkObjective(w.objectiveId, 'task', w.inProject),
    ).rejects.toThrow('pelo projeto ou pela rotina');
  });

  it('um alvo serve a um objetivo só: ligar a outro move o vínculo', async () => {
    const w = await world();
    const other = await saveObjective({ name: 'Outro' });
    await linkObjective(other, 'project', w.projectId);
    const links = (await objectivesSnapshot()).links.filter(
      (link) => link.kind === 'project',
    );
    expect(links).toEqual([expect.objectContaining({ objectiveId: other })]);
    await unlinkObjective('project', w.projectId);
    expect(await objectiveForTarget('project', w.projectId)).toBeUndefined();
  });

  it('recusa revisão desatualizada (outra aba) e não duplica com requestId repetido', async () => {
    const w = await world();
    await saveObjective(
      { name: 'Correr 12 km' },
      { id: w.objectiveId, expectedRevision: 1, requestId: 'e1' },
    );
    await expect(
      saveObjective(
        { name: 'Correr 15 km' },
        { id: w.objectiveId, expectedRevision: 1, requestId: 'e2' },
      ),
    ).rejects.toThrow('outra aba');
    // Repetir o mesmo pedido não grava de novo nem acusa conflito.
    await saveObjective(
      { name: 'Correr 12 km' },
      { id: w.objectiveId, expectedRevision: 1, requestId: 'e1' },
    );
    expect((await db.objectives.get(w.objectiveId))?.revision).toBe(2);
    const first = await addObjectiveReview(
      w.objectiveId,
      { date: '2026-11-03', assessment: 'igual' },
      'dup',
    );
    const again = await addObjectiveReview(
      w.objectiveId,
      { date: '2026-11-03', assessment: 'igual' },
      'dup',
    );
    expect(again).toBe(first);
    expect(await db.objectiveReviews.count()).toBe(2);
    await updateObjectiveReview(
      first,
      { date: '2026-11-03', assessment: 'recuou' },
      1,
    );
    await expect(
      updateObjectiveReview(
        first,
        { date: '2026-11-03', assessment: 'igual' },
        1,
      ),
    ).rejects.toThrow('outra aba');
  });

  it('arquivar guarda o estado e preserva vínculos e avaliações; desarquivar volta ao estado anterior', async () => {
    const w = await world();
    await setObjectiveStatus(w.objectiveId, 'pausado', 1);
    await setObjectiveStatus(w.objectiveId, 'arquivado', 2);
    const archived = await db.objectives.get(w.objectiveId);
    expect(archived).toMatchObject({
      status: 'arquivado',
      archivedFrom: 'pausado',
    });
    expect(archived?.archivedAt).toBeTruthy();
    expect((await objectivesSnapshot()).links).toHaveLength(3);
    await expect(
      addObjectiveReview(w.objectiveId, {
        date: '2026-11-04',
        assessment: 'igual',
      }),
    ).rejects.toThrow();
    await setObjectiveStatus(w.objectiveId, 'desarquivar', 3);
    expect((await db.objectives.get(w.objectiveId))?.status).toBe('pausado');
  });

  it('excluir o objetivo apaga vínculos e avaliações, nunca projeto, rotina ou missão', async () => {
    const w = await world();
    const before = {
      projects: await db.projects.count(),
      routines: await db.routines.count(),
      tasks: await db.tasks.count(),
    };
    await deleteObjective(w.objectiveId, 1);
    expect(await db.objectives.count()).toBe(0);
    expect(await db.objectiveLinks.count()).toBe(0);
    expect(await db.objectiveReviews.count()).toBe(0);
    expect({
      projects: await db.projects.count(),
      routines: await db.routines.count(),
      tasks: await db.tasks.count(),
    }).toEqual(before);
  });

  it('excluir uma área leva os objetivos dela para o destino; excluir a missão avulsa remove o vínculo dela', async () => {
    const w = await world();
    const area = await saveArea('Saúde');
    await saveObjective(
      { name: 'Correr 10 km', areaId: area },
      { id: w.objectiveId, expectedRevision: 1 },
    );
    await deleteArea(area, 0);
    expect((await db.objectives.get(w.objectiveId))?.areaId).toBe(0);
    const task = (await db.tasks.get(w.loose))!;
    await db.transaction('rw', db.tables, () => erasePersonalTask(task));
    const kinds = (await db.objectiveLinks.toArray()).map((link) => link.kind);
    expect(kinds.sort()).toEqual(['project', 'routine']);
  });

  it('vínculo para alvo que não existe mais é ignorado na leitura e contado, sem reparo', async () => {
    const w = await world();
    await db.tasks.delete(w.loose); // como faria uma versão sem objectiveLinks
    const snapshot = await objectivesSnapshot();
    expect(snapshot.links).toHaveLength(2);
    expect(snapshot.orphanLinks).toBe(1);
    expect(await db.objectiveLinks.count()).toBe(3);
  });
});

describe('backup formato 5', () => {
  it('ida e volta com objetivos, vínculos e avaliações, inclusive num banco sem eles; importar de novo dá o mesmo estado', async () => {
    await world();
    const backup = await createJourneyBackup();
    expect(backup.meta.formatVersion).toBe(BACKUP_FORMAT);
    const before = await fingerprint();
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    await initializeJourney();
    expect(await db.objectives.count()).toBe(0);
    await restoreJourneyBackup(backup);
    expect(await fingerprint()).toBe(before);
    await restoreJourneyBackup(backup);
    expect(await fingerprint()).toBe(before);
  });

  it('backups dos formatos 3 e 4 continuam aceitos, com as tabelas novas vazias', async () => {
    await saveTaskDefinition({ title: 'Antiga', requestId: 'a' });
    const current = await createJourneyBackup();
    for (const formatVersion of [3, 4]) {
      const old = structuredClone(current) as typeof current;
      old.meta.formatVersion = formatVersion;
      delete old.data.objectives;
      delete old.data.objectiveLinks;
      delete old.data.objectiveReviews;
      if (formatVersion === 3)
        for (const name of [
          'occurrences',
          'routines',
          'planVersions',
          'executionRecords',
          'productivityAudit',
          'savedMissionSessions',
          'achievementReceipts',
        ])
          delete old.data[name];
      const parsed = validateBackup(old);
      expect(parsed.data.objectives).toEqual([]);
      expect(parsed.data.objectiveLinks).toEqual([]);
    }
  });

  it('formato 5 sem as tabelas de objetivos é recusado', async () => {
    const backup = await createJourneyBackup();
    delete backup.data.objectives;
    expect(() => validateBackup(backup)).toThrow('objectives precisa ser');
  });

  const broken: [string, (data: Record<string, any>) => void][] = [
    [
      'vínculo para objetivo inexistente',
      (d) => (d.objectiveLinks[0].objectiveId = 'x'),
    ],
    [
      'tipo de vínculo desconhecido',
      (d) => (d.objectiveLinks[0].kind = 'area'),
    ],
    ['IDs duplicados', (d) => d.objectives.push({ ...d.objectives[0] })],
    [
      'dois vínculos para o mesmo item',
      (d) => d.objectiveLinks.push({ ...d.objectiveLinks[0], id: 'novo' }),
    ],
    [
      'avaliação de objetivo inexistente',
      (d) => (d.objectiveReviews[0].objectiveId = 'x'),
    ],
    [
      'avaliação inválida',
      (d) => (d.objectiveReviews[0].assessment = 'piorou'),
    ],
    ['estado de objetivo inválido', (d) => (d.objectives[0].status = 'feito')],
    ['área de objetivo inválida', (d) => (d.objectives[0].areaId = 'Saúde')],
    [
      'arquivamento inconsistente',
      (d) => (d.objectives[0].archivedAt = '2026-11-02T10:00:00.000Z'),
    ],
  ];
  it.each(broken)(
    'recusa backup com %s, sem tocar no banco',
    async (_label, corrupt) => {
      await world();
      const backup = await createJourneyBackup();
      corrupt(backup.data as Record<string, any>);
      const before = await fingerprint();
      await expect(restoreJourneyBackup(backup)).rejects.toThrow(
        'Backup inválido',
      );
      expect(await fingerprint()).toBe(before);
    },
  );

  it('vínculo para alvo ausente no arquivo entra como está e é avisado', async () => {
    const w = await world();
    const backup = await createJourneyBackup();
    // Alvo excluído por uma versão que não conhece objectiveLinks.
    const links = backup.data.objectiveLinks as { targetId: unknown }[];
    links.find((link) => link.targetId === w.loose)!.targetId = 9999;
    const report = inspectJourneyBackup(backup);
    expect(report.warnings.join(' ')).toContain(
      '1 vínculo de objetivo aponta para um item que não existe mais',
    );
    await restoreJourneyBackup(backup);
    expect(await db.objectiveLinks.count()).toBe(3);
    expect((await objectivesSnapshot()).orphanLinks).toBe(1);
  });

  it('área apagada pela versão 6 (que não conhece objetivos) não bloqueia backup nem edição', async () => {
    const w = await world();
    const area = await saveArea('Saúde');
    await saveObjective(
      { name: 'Correr 10 km', areaId: area },
      { id: w.objectiveId, expectedRevision: 1 },
    );
    // A versão 6 abre o banco 7 e apaga a área sem atualizar o objetivo.
    await db.areas.delete(area);
    const backup = await createJourneyBackup();
    expect(inspectJourneyBackup(backup).warnings.join(' ')).toContain(
      '1 objetivo aponta para uma área que não existe mais',
    );
    const before = await fingerprint();
    await restoreJourneyBackup(backup);
    expect(await fingerprint()).toBe(before);
    expect((await db.objectives.get(w.objectiveId))?.areaId).toBe(area);
    await saveObjective(
      { name: 'Correr 12 km', areaId: area },
      { id: w.objectiveId, expectedRevision: 2 },
    );
    expect((await db.objectives.get(w.objectiveId))?.name).toBe('Correr 12 km');
  });

  it('a cópia bruta do schema 7 volta com os objetivos', async () => {
    await world();
    const { exportRawDatabase } = await import('./rawExport');
    const raw = await exportRawDatabase();
    const before = await fingerprint();
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    await initializeJourney();
    await restoreJourneyBackup(raw);
    expect(await fingerprint()).toBe(before);
  });
});

describe('volta para o schema 6 (arquivos em formato 4)', () => {
  const objectiveKeys = ['objectives', 'objectiveLinks', 'objectiveReviews'];

  it('a cópia de antes da atualização sai em formato 4, idêntica à cópia migration-v6', async () => {
    await saveTaskDefinition({ title: 'Antes', requestId: 'antes' });
    const before = await createJourneyBackup();
    const data = Object.fromEntries(
      Object.entries(before.data)
        .filter(([name]) => !objectiveKeys.includes(name))
        .map(([name, rows]) => [name, name === 'profile' ? [rows] : rows]),
    ) as Record<string, unknown[]>;
    await db.recoverySnapshots.add({
      id: 'migration-v6',
      reason: 'migration-v6',
      createdAt: '2026-11-02T10:00:00.000Z',
      data,
    });
    // Depois do upgrade, o usuário continua usando o app.
    await saveTaskDefinition({ title: 'Depois', requestId: 'depois' });
    await world();
    const copy = (await preMigrationBackup())!;
    expect(copy.meta.formatVersion).toBe(4);
    for (const key of objectiveKeys) expect(copy.data).not.toHaveProperty(key);
    const titles = (copy.data.tasks as { title: string }[]).map((t) => t.title);
    expect(titles).toEqual(['Antes']);
    expect(() => validateBackup(copy)).not.toThrow();
    // A recuperação mais recente que é cópia pré-schema 7 também sai em formato 4.
    expect((await latestRecoveryBackup())!.meta.formatVersion).toBe(4);
  });

  it('os dados atuais para a versão anterior saem em formato 4, sem objetivos e com a contagem do que ficou de fora', async () => {
    await world();
    const { backup, omitted } = await createPreviousVersionBackup();
    expect(omitted).toEqual({
      objectives: 1,
      links: 3,
      reviews: 1,
      recurrences: 0,
    });
    expect(backup.meta.formatVersion).toBe(4);
    for (const key of objectiveKeys)
      expect(backup.data).not.toHaveProperty(key);
    const before = JSON.stringify(
      await Promise.all(
        db.tables
          .filter(
            (t) =>
              t.name !== 'recoverySnapshots' && !objectiveKeys.includes(t.name),
          )
          .map(async (t) => [t.name, await t.toArray()]),
      ),
    );
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    await initializeJourney();
    await restoreJourneyBackup(backup);
    const after = JSON.stringify(
      await Promise.all(
        db.tables
          .filter(
            (t) =>
              t.name !== 'recoverySnapshots' && !objectiveKeys.includes(t.name),
          )
          .map(async (t) => [t.name, await t.toArray()]),
      ),
    );
    expect(after).toBe(before);
    expect(await db.objectives.count()).toBe(0);
  });
});

it('excluir não replica o texto nos recibos, nem nos formatos 4 e 5', async () => {
  const name = 'sigilo-objetivo';
  const note = 'sigilo-avaliacao';
  const input = { date: '2026-11-02', assessment: null, note };
  const id = await saveObjective({ name }, { requestId: 'obj' });
  const review = await addObjectiveReview(id, input, 'av');
  await db.productivityAudit.update('objective:av', {
    after: { id: review, note },
  });
  await db.productivityAudit.update('objective:obj', { after: { id, name } });
  const old = await createJourneyBackup();
  expect(JSON.stringify(old.data.productivityAudit)).not.toContain('sigilo-');
  expect(JSON.stringify(old.data.objectives)).toContain(name);
  expect(JSON.stringify(old.data.objectiveReviews)).toContain(note);
  await deleteObjectiveReview(review, 1, 'remover');
  expect(await addObjectiveReview(id, input, 'av')).toBe(review);
  expect(await db.objectiveReviews.count()).toBe(0);
  expect(JSON.stringify(await createJourneyBackup())).not.toContain(note);
  await addObjectiveReview(id, input, 'outra');
  await deleteObjective(id, 1, 'excluir');
  await deleteObjective(id, 1, 'excluir');
  expect(JSON.stringify(await db.productivityAudit.toArray())).not.toContain(
    'sigilo-',
  );
  const backup = await createJourneyBackup();
  expect(JSON.stringify(backup)).not.toContain('sigilo-');
  expect(
    JSON.stringify((await createPreviousVersionBackup()).backup),
  ).not.toContain('sigilo-');
  // Recibos antigos com cópias do texto não voltam numa restauração.
  const rows = backup.data.productivityAudit as {
    id: string;
    before: unknown;
  }[];
  rows.find((row) => row.id === 'objective:excluir')!.before = {
    objective: { name },
    reviews: [{ note }],
  };
  await restoreJourneyBackup(backup);
  expect(JSON.stringify(await db.productivityAudit.toArray())).not.toContain(
    'sigilo-',
  );
  expect(await db.objectives.count()).toBe(0);
  expect(await db.objectiveReviews.count()).toBe(0);
  expect(await saveObjective({ name }, { requestId: 'obj' })).toBe(id);
  expect(await db.objectives.count()).toBe(0);
});
