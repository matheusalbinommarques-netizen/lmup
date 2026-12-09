// §8.4: conclusão de projeto, bônus e estorno (P1–P11, E1–E3).
// Dados sintéticos; cada cenário fecha com saldo = recibos ativos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type HeroProject } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { saveRoutine } from './routineService';
import {
  changeProjectStatus,
  closeProjectWithResult,
  createHeroProject,
} from './projectService';
import { completeTask, previewTaskUndo, undoTask } from './taskService';
import { ordinaryReward } from './rewardService';
import { reconcileProductivity } from './productivityLifecycle';
import {
  previewTaskRemoval,
  removeTask,
  restoreArchivedTask,
} from './taskRemoval';
import { finiteActivities, closureLinks } from './projectRules';
import {
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';

const TODAY = '2026-11-02';
const day = (date: string) => vi.setSystemTime(new Date(`${date}T12:00:00`));
let baseline = { xp: 0, gold: 0, food: 0 };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  day(TODAY);
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
  const profile = (await db.profile.get(1))!;
  baseline = {
    xp: profile.totalXpEarned,
    gold: profile.gold,
    food: profile.food ?? 0,
  };
});
afterEach(() => vi.useRealTimers());

const project = (stages: { id: string; title: string }[] = []) =>
  createHeroProject({ name: 'Projeto sintético', stages });
const finite = (
  projectId: number,
  extra: Partial<Parameters<typeof saveTaskDefinition>[0]> = {},
) =>
  saveTaskDefinition({
    title: 'Atividade',
    requestId: crypto.randomUUID(),
    projectId,
    plannedDate: TODAY,
    ...extra,
  });
const recurring = (projectId: number | null, title = 'Recorrente') =>
  saveTaskDefinition({
    title,
    requestId: crypto.randomUUID(),
    projectId,
    plannedDate: TODAY,
    recurrence: { kind: 'daily', startDate: TODAY },
  });
/** Rotina criada fora do projeto e depois associada a ele (P6). */
async function routineTask(projectId: number, routineId = 'rotina') {
  const id = await saveTaskDefinition({
    title: 'Ler 20 minutos',
    requestId: crypto.randomUUID(),
    plannedDate: TODAY,
  });
  await saveRoutine({
    id: routineId,
    name: 'Rotina de leitura',
    days: [0, 1, 2, 3, 4, 5, 6],
    startDate: TODAY,
    entries: [{ taskId: id, time: null }],
  });
  const task = (await db.tasks.get(id))!;
  await saveTaskDefinition({
    title: task.title,
    requestId: crypto.randomUUID(),
    editId: id,
    expectedRevision: task.definitionRevision,
    projectId,
  });
  return id;
}
/** Uma finita feita e uma pendente, criadas antes da conclusão. */
async function doneAndPending(projectId: number) {
  const done = await finite(projectId);
  const pending = await finite(projectId, { title: 'Pendente' });
  const event = (await completeTask(done))!;
  return { done, pending, event };
}
const get = async (id: number) => (await db.projects.get(id))!;
const receipts = async (projectId: number) =>
  (await db.activityEvents.where('projectId').equals(projectId).toArray())
    .filter((event) => event.kind === 'project')
    .sort((a, b) => a.sequence - b.sequence);
const activeReceipts = async (projectId: number) =>
  (await receipts(projectId)).filter((event) => !event.reversedAt);

/** Saldo − débito = ocorrências devidas + recibos de projeto ativos. */
async function expectConsistent() {
  const profile = (await db.profile.get(1))!;
  const debt = profile.rewardDebt ?? { xp: 0, gold: 0, food: 0 };
  const owed = { xp: 0, gold: 0, food: 0 };
  for (const row of await db.occurrences.toArray())
    for (const key of ['xp', 'gold', 'food'] as const)
      owed[key] += row.due[key];
  const events = await db.activityEvents.toArray();
  for (const event of events) {
    owed.gold += event.milestoneGold ?? 0;
    if (event.kind === 'project' && !event.reversedAt) {
      const reward = ordinaryReward(event);
      for (const key of ['xp', 'gold', 'food'] as const)
        owed[key] += reward[key];
    }
  }
  expect(profile.totalXpEarned - debt.xp).toBe(baseline.xp + owed.xp);
  expect(profile.gold - debt.gold).toBe(baseline.gold + owed.gold);
  expect((profile.food ?? 0) - debt.food).toBe(baseline.food + owed.food);
  expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
  const active = events.filter(
    (event) => event.kind === 'project' && !event.reversedAt,
  );
  expect(new Set(active.map((event) => event.projectId)).size).toBe(
    active.length,
  );
}

describe('P1 e P2: conclusão automática só por atividades finitas', () => {
  it('conclui com a finita feita e a rotina nunca feita; o bônus exclui a rotina', async () => {
    const id = await project();
    const routine = await routineTask(id);
    const task = await finite(id);
    const event = (await completeTask(task))!;
    const [receipt] = await activeReceipts(id);
    expect(receipt?.baseXp).toBe(Math.floor(event.baseXp! * 0.1));
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      closure: 'auto',
      rewardGranted: true,
      rewardEventId: receipt.id,
    });
    expect((await get(id)).closedAt).toBeTruthy();
    expect((await db.tasks.get(routine))?.completed).toBe(false);
    await expectConsistent();
  });

  it('projeto só com rotina nunca conclui nem gera bônus, mesmo depois de feita', async () => {
    const id = await project();
    const routine = await routineTask(id);
    const loose = await recurring(id);
    await completeTask(routine);
    await completeTask(loose);
    expect((await db.tasks.get(routine))?.completed).toBe(true);
    expect(await receipts(id)).toHaveLength(0);
    expect((await get(id)).status).toBe('planejando');
    await expect(changeProjectStatus(id, 'concluido')).rejects.toThrow(
      'Conclua todas as missões ativas',
    );
    expect(await receipts(id)).toHaveLength(0);
    await expectConsistent();
  });

  it('rotina feita não entra na base; a finita entra pelo primeiro recibo', async () => {
    const id = await project();
    const routine = await routineTask(id);
    await completeTask(routine);
    const first = await finite(id, { effort: 'small' });
    await completeTask(first);
    // A conclusão já aconteceu com uma finita só: base = 50 → bônus 5.
    expect((await activeReceipts(id))[0]?.baseXp).toBe(5);
    await changeProjectStatus(id, 'em_andamento');
    const second = await finite(id, { effort: 'small' });
    // Muda o XP da primeira depois de concluída: a base usa o recibo (50).
    await db.tasks.update(first, { xp: 250 });
    await completeTask(second);
    const active = await activeReceipts(id);
    expect(active).toHaveLength(1);
    expect(active[0].baseXp).toBe(10);
    expect(active[0].id).toBe(`project:${id}:1`);
    await expectConsistent();
  });

  it('etapa sem atividade finita (só com rotina) não conclui sozinha', async () => {
    const id = await project([
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' },
    ]);
    await finite(id, { projectStageId: 'a' }).then(completeTask);
    const routine = await routineTask(id);
    const task = (await db.tasks.get(routine))!;
    await saveTaskDefinition({
      title: task.title,
      requestId: crypto.randomUUID(),
      editId: routine,
      expectedRevision: task.definitionRevision,
      projectId: id,
      projectStageId: 'b',
    });
    // Fazer a rotina dispara a verificação, mas a etapa B não tem finita.
    await completeTask(routine);
    expect((await db.tasks.get(routine))?.completed).toBe(true);
    expect((await get(id)).status).not.toBe('concluido');
    expect(await receipts(id)).toHaveLength(0);
  });
});

describe('P3, P4 e E2: encerrar com resultado alcançado', () => {
  it('concede bônus só sobre as concluídas e arquiva as pendentes com a marca', async () => {
    const id = await project([
      { id: 'a', title: 'A' },
      { id: 'vazia', title: 'Vazia' },
    ]);
    const done = await finite(id, { projectStageId: 'a' });
    const pending = await finite(id, { title: 'Pendente' });
    const event = (await completeTask(done))!;
    const result = await closeProjectWithResult(id, {
      requestId: 'encerrar-1',
    });
    const [receipt] = await activeReceipts(id);
    expect(receipt.baseXp).toBe(Math.floor(event.baseXp! * 0.1));
    expect(result).toEqual({ rewardEventId: receipt.id, archived: [pending] });
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      closure: 'result',
      rewardGranted: true,
      rewardEventId: `project:${id}:0`,
    });
    const archived = (await db.tasks.get(pending))!;
    expect(archived).toMatchObject({
      archived: true,
      archivedByClosure: `${id}:0`,
      completed: false,
    });
    expect(
      await db.activityEvents.where('taskId').equals(pending).count(),
    ).toBe(0);
    const audit = await db.productivityAudit.get('encerrar-1');
    expect(audit).toMatchObject({
      action: 'project-closure',
      entityId: `project:${id}`,
    });
    await expectConsistent();
  });

  it('com zero finitas concluídas encerra sem recibo; vale para pausado', async () => {
    const id = await project([{ id: 'vazia', title: 'Vazia' }]);
    await finite(id);
    await changeProjectStatus(id, 'pausado');
    await closeProjectWithResult(id, { requestId: 'sem-bonus' });
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      closure: 'result',
      rewardGranted: false,
      rewardEventId: null,
    });
    expect(await receipts(id)).toHaveLength(0);
    await expectConsistent();
  });

  it('recusa projeto arquivado e bônus antigo sem recibo, sem alterar nada (P11)', async () => {
    const archived = await project();
    await changeProjectStatus(archived, 'arquivado');
    await expect(
      closeProjectWithResult(archived, { requestId: 'arq' }),
    ).rejects.toThrow('Restaure o projeto');
    const legacy = await db.projects.add({
      name: 'Antigo',
      status: 'pausado',
      createdAt: new Date(),
    });
    const pending = await finite(legacy);
    await db.projects.update(legacy, { rewardGranted: true });
    const before = await get(legacy);
    await expect(
      closeProjectWithResult(legacy, { requestId: 'legado' }),
    ).rejects.toThrow('Este bônus é antigo');
    await expect(changeProjectStatus(legacy, 'em_andamento')).rejects.toThrow(
      'Este bônus é antigo',
    );
    expect(await get(legacy)).toEqual(before);
    expect((await db.tasks.get(pending))?.archived).toBeFalsy();
    expect(await db.productivityAudit.get('legado')).toBeUndefined();
  });
});

describe('P4/E1 e P8: rotinas na escolha do usuário e reabertura', () => {
  it('"Manter ativa" é o padrão; "Encerrar junto" pausa a rotina e reabrir não a reativa', async () => {
    const id = await project();
    await doneAndPending(id);
    const kept = await routineTask(id, 'mantida');
    const closedRoutineTask = await routineTask(id, 'encerrada');
    const loose = await recurring(id, 'Revisar anotações');
    const links = closureLinks(
      await db.tasks.where('projectId').equals(id).toArray(),
      await db.routines.toArray(),
    );
    expect(links.map((link) => link.key).sort()).toEqual(
      ['routine:encerrada', 'routine:mantida', `task:${loose}`].sort(),
    );
    await closeProjectWithResult(id, {
      requestId: 'com-escolha',
      choices: { 'routine:encerrada': 'close', [`task:${loose}`]: 'close' },
    });
    expect((await db.routines.get('mantida'))?.status).toBe('active');
    expect((await db.routines.get('encerrada'))?.status).toBe('paused');
    expect(await db.tasks.get(loose)).toMatchObject({ archived: true });
    expect((await db.tasks.get(loose))?.archivedByClosure).toBeUndefined();
    expect((await db.tasks.get(kept))?.archived).toBeFalsy();
    expect((await db.tasks.get(closedRoutineTask))?.planningPaused).toBe(true);
    const audit = (await db.productivityAudit.get('com-escolha'))!;
    expect((audit.after as { choices: unknown[] }).choices).toEqual(
      expect.arrayContaining([
        { key: 'routine:mantida', choice: 'keep' },
        { key: 'routine:encerrada', choice: 'close' },
        { key: `task:${loose}`, choice: 'close' },
      ]),
    );
    await changeProjectStatus(id, 'em_andamento');
    expect((await db.routines.get('encerrada'))?.status).toBe('paused');
    expect((await db.tasks.get(loose))?.archived).toBe(true);
    await expectConsistent();
  });

  it('recusa escolha para rotina que não está ligada ao projeto', async () => {
    const id = await project();
    await expect(
      closeProjectWithResult(id, {
        requestId: 'escolha-velha',
        choices: { 'routine:outra': 'close' },
      }),
    ).rejects.toThrow('As rotinas do projeto mudaram');
    expect((await get(id)).status).toBe('planejando');
  });

  it('reabrir estorna o recibo exato e restaura só as pendentes daquela revisão, sem data vencida', async () => {
    const id = await project();
    const done = await finite(id);
    const before = await finite(id, { title: 'Arquivada antes' });
    const preview = await previewTaskRemoval(before);
    await removeTask(before, preview.token, 'arquivo-manual', 'archive');
    const overdue = await finite(id, { title: 'Vencida' });
    const future = await finite(id, {
      title: 'Futura',
      plannedDate: '2026-11-20',
    });
    const undated = await finite(id, { title: 'Sem dia', plannedDate: null });
    await completeTask(done);
    await closeProjectWithResult(id, { requestId: 'encerrar-reabrir' });
    const receipt = (await activeReceipts(id))[0];
    day('2026-11-05');
    const debtBefore = (await db.profile.get(1))!.rewardDebt ?? {
      xp: 0,
      gold: 0,
      food: 0,
    };
    await changeProjectStatus(id, 'em_andamento');
    const reopened = await get(id);
    expect(reopened).toMatchObject({
      status: 'em_andamento',
      rewardGranted: false,
      rewardEventId: null,
      rewardRevision: 1,
    });
    expect(reopened.closure).toBeUndefined();
    expect(reopened.closedAt).toBeUndefined();
    expect((await db.activityEvents.get(receipt.id))?.reversedAt).toBeTruthy();
    const debt = (await db.profile.get(1))!.rewardDebt!;
    const exact = ordinaryReward(receipt);
    expect(debt.xp - debtBefore.xp).toBe(exact.xp);
    expect(debt.gold - debtBefore.gold).toBe(exact.gold);
    expect(debt.food - debtBefore.food).toBe(exact.food);
    for (const task of [overdue, future, undated]) {
      const row = (await db.tasks.get(task))!;
      expect(row.archived).toBe(false);
      expect(row.archivedByClosure).toBeUndefined();
      expect(row.completed).toBe(false);
    }
    expect((await db.tasks.get(overdue))?.plannedDate).toBeNull();
    expect((await db.tasks.get(future))?.plannedDate).toBe('2026-11-20');
    expect((await db.tasks.get(before))?.archived).toBe(true);
    await expectConsistent();
  });

  it('desfazer uma finita de projeto encerrado por resultado também devolve as pendentes', async () => {
    const id = await project();
    const { done, pending, event } = await doneAndPending(id);
    await closeProjectWithResult(id, { requestId: 'encerrar-desfazer' });
    await undoTask(done, event.id);
    expect(await get(id)).toMatchObject({
      status: 'em_andamento',
      rewardGranted: false,
      rewardRevision: 1,
    });
    expect((await db.tasks.get(pending))?.archived).toBe(false);
    expect(await activeReceipts(id)).toHaveLength(0);
    await expectConsistent();
  });
});

describe('P5: idempotência', () => {
  it('duplo encerramento, requestId repetido e outra aba geram um único recibo', async () => {
    const id = await project();
    await doneAndPending(id);
    const input = { requestId: 'mesmo-pedido' };
    const [a, b] = await Promise.all([
      closeProjectWithResult(id, input),
      closeProjectWithResult(id, input),
    ]);
    expect(a).toEqual(b);
    await closeProjectWithResult(id, input);
    await closeProjectWithResult(id, { requestId: 'outra-aba' });
    expect(await receipts(id)).toHaveLength(1);
    await expect(closeProjectWithResult(id + 1, input)).rejects.toThrow(
      'Identificador de operação já utilizado',
    );
    await expectConsistent();
  });

  it('abas concorrentes com pedidos diferentes não duplicam', async () => {
    const id = await project();
    await doneAndPending(id);
    await Promise.all([
      closeProjectWithResult(id, { requestId: 'aba-1' }),
      closeProjectWithResult(id, { requestId: 'aba-2' }),
    ]);
    expect(await receipts(id)).toHaveLength(1);
    await expectConsistent();
  });

  it('pendente restaurada depois de reabrir gera recibo com revisão nova', async () => {
    const id = await project();
    const { pending } = await doneAndPending(id);
    await closeProjectWithResult(id, { requestId: 'rev-0' });
    await changeProjectStatus(id, 'em_andamento');
    await completeTask(pending);
    const all = await receipts(id);
    expect(all.map((event) => event.id)).toEqual([
      `project:${id}:0`,
      `project:${id}:1`,
    ]);
    expect(all[0].reversedAt).toBeTruthy();
    expect(all[1].reversedAt).toBeFalsy();
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      closure: 'auto',
      rewardEventId: `project:${id}:1`,
    });
    await expectConsistent();
  });

  it('concluir depois uma atividade de projeto encerrado não gera complemento', async () => {
    const withReceipt = await project();
    const { pending: a } = await doneAndPending(withReceipt);
    await closeProjectWithResult(withReceipt, { requestId: 'com-recibo' });
    const withoutReceipt = await project();
    const b = await finite(withoutReceipt, { title: 'Pendente B' });
    await closeProjectWithResult(withoutReceipt, { requestId: 'sem-recibo' });
    // Restaurar à mão (sem reabrir) limpa a marca e não reabre o projeto.
    await restoreArchivedTask(a, 'restaurar-a');
    await restoreArchivedTask(b, 'restaurar-b');
    expect((await db.tasks.get(a))?.archivedByClosure).toBeUndefined();
    await completeTask(a);
    await completeTask(b);
    expect(await receipts(withReceipt)).toHaveLength(1);
    expect(await receipts(withoutReceipt)).toHaveLength(0);
    expect((await get(withoutReceipt)).status).toBe('concluido');
    await expectConsistent();
  });
});

describe('P6, P7 e P9: estorno', () => {
  it('desfazer a única ocorrência de rotina num projeto concluído não estorna (P6)', async () => {
    const id = await project();
    const routine = await routineTask(id);
    const occurrence = (await completeTask(routine))!;
    await finite(id).then(completeTask);
    const [receipt] = await activeReceipts(id);
    const preview = await previewTaskUndo(routine, occurrence.id);
    expect(preview.xp).toBe(occurrence.reward.xp);
    await undoTask(routine, occurrence.id, preview);
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      rewardGranted: true,
      rewardEventId: receipt.id,
    });
    expect((await db.activityEvents.get(receipt.id))?.reversedAt).toBeFalsy();
    await expectConsistent();
  });

  it('associar rotina, editar recorrente e transformar atividade em rotina não estornam (P6)', async () => {
    const id = await project();
    const done = await finite(id);
    await completeTask(done);
    const [receipt] = await activeReceipts(id);
    const loose = await recurring(null, 'Caminhar');
    let task = (await db.tasks.get(loose))!;
    await saveTaskDefinition({
      title: task.title,
      requestId: crypto.randomUUID(),
      editId: loose,
      expectedRevision: task.definitionRevision,
      projectId: id,
    });
    task = (await db.tasks.get(loose))!;
    await saveTaskDefinition({
      title: 'Caminhar 30 minutos',
      requestId: crypto.randomUUID(),
      editId: loose,
      expectedRevision: task.definitionRevision,
      projectId: id,
    });
    await routineTask(id);
    const doneTask = (await db.tasks.get(done))!;
    await saveTaskDefinition({
      title: doneTask.title,
      requestId: crypto.randomUUID(),
      editId: done,
      expectedRevision: doneTask.definitionRevision,
      projectId: id,
      recurrence: { kind: 'daily', startDate: TODAY },
    });
    expect(await get(id)).toMatchObject({
      status: 'concluido',
      rewardEventId: receipt.id,
    });
    expect(await activeReceipts(id)).toHaveLength(1);
    await expectConsistent();
  });

  it('desfazer uma finita estorna exatamente o recibo (P7)', async () => {
    const id = await project();
    const done = await finite(id);
    const event = (await completeTask(done))!;
    const [receipt] = await activeReceipts(id);
    const preview = await previewTaskUndo(done, event.id);
    const exact = ordinaryReward(receipt);
    expect(preview.xp).toBe(event.reward.xp + exact.xp);
    await undoTask(done, event.id, preview);
    expect((await db.activityEvents.get(receipt.id))?.reversedAt).toBeTruthy();
    expect(
      (await db.activityEvents.get(`reversal:${receipt.id}`))?.debtAdded,
    ).toEqual(exact);
    expect(await get(id)).toMatchObject({
      status: 'em_andamento',
      rewardRevision: 1,
    });
    await expectConsistent();
  });

  it('associar uma finita pendente a projeto concluído reabre e estorna (P7)', async () => {
    const id = await project();
    await finite(id).then(completeTask);
    const loose = await saveTaskDefinition({
      title: 'Nova entrega',
      requestId: crypto.randomUUID(),
    });
    const task = (await db.tasks.get(loose))!;
    await saveTaskDefinition({
      title: task.title,
      requestId: crypto.randomUUID(),
      editId: loose,
      expectedRevision: task.definitionRevision,
      projectId: id,
    });
    expect(await get(id)).toMatchObject({
      status: 'em_andamento',
      rewardGranted: false,
    });
    expect(await activeReceipts(id)).toHaveLength(0);
    await expectConsistent();
  });

  it('o estorno devolve o valor do recibo mesmo depois de mudar a base (P9)', async () => {
    const id = await project();
    const done = await finite(id);
    await completeTask(done);
    const [receipt] = await activeReceipts(id);
    await db.tasks.update(done, { xp: 250 });
    await routineTask(id).then(completeTask);
    await changeProjectStatus(id, 'em_andamento');
    expect(
      (await db.activityEvents.get(`reversal:${receipt.id}`))?.debtAdded,
    ).toEqual(ordinaryReward(receipt));
    await expectConsistent();
  });
});

describe('P10: sem efeito retroativo', () => {
  it('projeto concluído antes mantém recibo e estado; aberto só conclui no próximo gatilho', async () => {
    const old = await project();
    await finite(old).then(completeTask);
    // Simula um projeto concluído antes da regra: sem `closure`.
    await db.projects.update(old, { closure: undefined, closedAt: undefined });
    const routineOld = await routineTask(old, 'antiga');
    expect(routineOld).toBeTruthy();
    const snapshot = await get(old);
    const open = await project();
    const task = await finite(open);
    await routineTask(open, 'aberta');
    // Antes da regra a rotina nunca feita bloqueava: concluída fica aberta.
    await db.tasks.update(task, { completed: true, status: 'completed' });
    await initializeJourney();
    await reconcileProductivity();
    expect(await get(old)).toEqual(snapshot);
    expect((await activeReceipts(old))[0]?.id).toBe(snapshot.rewardEventId);
    expect((await get(open)).status).toBe('planejando');
    expect(await receipts(open)).toHaveLength(0);
    await changeProjectStatus(open, 'concluido');
    expect((await get(open)).closure).toBe('auto');
  });
});

describe('dados e backup', () => {
  it('finiteActivities separa finitas de rotina, recorrência e revisão', () => {
    const base = { xp: 10, rarity: 'common' as const, createdAt: TODAY };
    const rows = [
      { ...base, id: 1, title: 'finita' },
      { ...base, id: 2, title: 'rotina', routineId: 'r' },
      {
        ...base,
        id: 3,
        title: 'recorrente',
        recurrence: { kind: 'daily' as const, startDate: TODAY },
      },
      { ...base, id: 4, title: 'revisão', reviewEnabled: true },
      { ...base, id: 5, title: 'arquivada', archived: true },
    ];
    expect(finiteActivities(rows).map((task) => task.id)).toEqual([1]);
  });

  it('ida e volta com closure e archivedByClosure; recusa valores inválidos', async () => {
    const id = await project();
    const { pending } = await doneAndPending(id);
    await closeProjectWithResult(id, { requestId: 'backup' });
    const copy = JSON.parse(JSON.stringify(await createJourneyBackup()));
    expect(() => validateBackup(copy)).not.toThrow();
    await restoreJourneyBackup(copy);
    expect(await get(id)).toMatchObject({ closure: 'result' });
    expect((await get(id)).closedAt).toBeTruthy();
    expect((await db.tasks.get(pending))?.archivedByClosure).toBe(`${id}:0`);
    // Depois de recarregar, repetir o encerramento não duplica.
    await closeProjectWithResult(id, { requestId: 'backup' });
    await closeProjectWithResult(id, { requestId: 'depois-de-recarregar' });
    expect(await receipts(id)).toHaveLength(1);
    await expectConsistent();
    const bad = structuredClone(copy);
    (bad.data.projects as HeroProject[])[0].closure = 'x' as never;
    expect(() => validateBackup(bad)).toThrow('encerramento de projeto');
    const loose = structuredClone(copy);
    const row = loose.data.tasks.find(
      (task: { id: number }) => task.id === pending,
    );
    row.archived = false;
    expect(() => validateBackup(loose)).toThrow('marca de encerramento');
    const date = structuredClone(copy);
    (date.data.projects as HeroProject[])[0].closedAt = 'ontem';
    expect(() => validateBackup(date)).toThrow('closedAt');
  });
});
