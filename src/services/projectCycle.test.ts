// §8.6.3 (lote 4B): pausar, retomar, esperar, marcar e deixar de lado.
// Dados sintéticos; nenhum destes caminhos pode tocar recibos ou saldos.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { saveRoutine } from './routineService';
import { completeTask } from './taskService';
import { setTaskDay } from './inbox';
import { ensureOccurrence, occurrenceId } from './occurrenceService';
import { nextActivity } from './projectRules';
import { readJourneySnapshot } from './journeyQuery';
import { todayView } from '$lib/journey/todayView';
import {
  changeProjectStatus,
  closeProjectWithResult,
  createHeroProject,
  saveHeroProject,
} from './projectService';
import {
  dropProject,
  isDropped,
  pausePlan,
  pauseProject,
  restoreDroppedProject,
  resumeProject,
  saveProjectOutcome,
  setWaiting,
  undoProjectChange,
  type PauseInput,
} from './projectCycle';
import {
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';

const TODAY = '2026-11-02';
const SOON = '2026-11-05';
const LATER = '2026-11-20';
const day = (date: string) => vi.setSystemTime(new Date(`${date}T12:00:00`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  day(TODAY);
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

type Extra = Partial<Parameters<typeof saveTaskDefinition>[0]>;
const add = (projectId: number, title: string, extra: Extra = {}) =>
  saveTaskDefinition({
    title,
    requestId: crypto.randomUUID(),
    projectId,
    ...extra,
  });
const repeat = (projectId: number, title = 'Repetição') =>
  add(projectId, title, {
    plannedDate: TODAY,
    recurrence: { kind: 'daily', startDate: TODAY },
  });
const pause = (id: number, input: Partial<PauseInput> = {}) =>
  pauseProject(id, { requestId: 'pausa', to: 'inbox', ...input });
const task = async (id: number) => (await db.tasks.get(id))!;
const project = async (id: number) => (await db.projects.get(id))!;
const planOf = async (id: number) => {
  const row = await task(id);
  return row.plannedDate ?? (row.someday ? 'algum dia' : 'sem dia');
};
/** Tudo o que rende ou gasta: precisa ser idêntico antes e depois. */
const money = async () => {
  const { gold, food, totalXpEarned, level } = (await db.profile.get(1))!;
  return JSON.stringify([
    { gold, food, totalXpEarned, level },
    await db.activityEvents.toArray(),
    await db.xpLogs.toArray(),
  ]);
};

/** Um projeto com de tudo: com dia, sem dia, com prazo, feita e repetição. */
async function scene() {
  const id = await createHeroProject({ name: 'Curso sintético' });
  const free = await add(id, 'Com dia', { plannedDate: SOON });
  const loose = await add(id, 'Sem dia', { plannedDate: null });
  const due = await add(id, 'Com prazo', {
    plannedDate: SOON,
    deadline: `${LATER}T18:00`,
  });
  const done = await add(id, 'Feita', { plannedDate: TODAY });
  await completeTask(done);
  const daily = await repeat(id);
  return { id, free, loose, due, done, daily };
}

describe('pausar', () => {
  it('separa o que pode mudar do que tem prazo, começou ou se repete', async () => {
    const { id, free, due, daily } = await scene();
    const plan = pausePlan(id, {
      tasks: await db.tasks.toArray(),
      routines: [],
      occurrences: await db.occurrences.toArray(),
      sessions: [],
    });
    expect(plan.movable.map((row) => row.id)).toEqual([free]);
    expect(plan.withDeadline.map((row) => row.id)).toEqual([due]);
    expect(plan.repeats.map((row) => row.taskId)).toEqual([daily]);
    expect(plan.started).toEqual([]);
  });

  it('tira do dia só as comuns; prazo, repetição e feita ficam', async () => {
    const { id, free, loose, due, done, daily } = await scene();
    const before = [await task(due), await task(done), await task(daily)];
    const wallet = await money();
    await pause(id, { resumeOn: LATER });
    expect(await planOf(free)).toBe('sem dia');
    expect(await planOf(loose)).toBe('sem dia');
    expect([await task(due), await task(done), await task(daily)]).toEqual(
      before,
    );
    expect(await project(id)).toMatchObject({
      status: 'pausado',
      pause: {
        resumeOn: LATER,
        moved: [{ taskId: free, day: SOON, to: 'inbox' }],
      },
    });
    expect(await money()).toBe(wallet);
  });

  it('a com prazo só sai do dia quando a pessoa marca', async () => {
    const { id, due } = await scene();
    await pause(id, { to: 'someday', withDeadline: [due] });
    expect(await planOf(due)).toBe('algum dia');
    expect((await task(due)).deadline).toBe(`${LATER}T18:00`);
  });

  it('"Manter nos dias" não mexe em nenhuma', async () => {
    const { id, free, due } = await scene();
    await pause(id, { to: 'keep', withDeadline: [due] });
    expect([await planOf(free), await planOf(due)]).toEqual([SOON, SOON]);
    expect((await project(id)).pause?.moved).toEqual([]);
  });

  it('atividade começada fica no dia dela, com o progresso', async () => {
    const { id, free } = await scene();
    const key = occurrenceId(await task(free), '');
    await db.occurrences.put({
      ...(await db.occurrences.toArray())[0],
      id: key,
      taskId: free,
      originDate: '',
      plannedDate: SOON,
      value: 1,
      status: 'partial',
    });
    await pause(id);
    expect(await planOf(free)).toBe(SOON);
    expect((await db.occurrences.get(key))?.value).toBe(1);
  });

  it('atividade de hoje, já aberta e sem progresso, sai do Hoje e volta', async () => {
    const id = await createHeroProject({ name: 'Hoje' });
    const now = await add(id, 'De hoje', { plannedDate: TODAY });
    await ensureOccurrence(now, (await task(now)).plannedDate!);
    const today = async () =>
      todayView(await readJourneySnapshot(), TODAY).planned.map(
        (row) => row.taskId,
      );
    expect(await today()).toEqual([now]);
    await pause(id);
    expect(await today()).toEqual([]);
    await resumeProject(id, 'volta');
    expect(await today()).toEqual([now]);
    await undoProjectChange('volta');
    expect(await today()).toEqual([]);
  });

  it('rotina só para quando marcada, e volta na retomada', async () => {
    const id = await createHeroProject({ name: 'Com rotina' });
    const inRoutine = await add(id, 'Treino');
    const routineId = 'rotina-manha';
    await saveRoutine({
      id: routineId,
      startDate: TODAY,
      name: 'Manhã',
      description: '',
      days: [1],
      status: 'active',
      entries: [{ taskId: inRoutine, time: null }],
    });
    await pause(id);
    expect((await db.routines.get(routineId))?.status).toBe('active');
    await resumeProject(id, 'volta');
    await pause(id, { requestId: 'pausa-2', routines: [routineId] });
    expect((await db.routines.get(routineId))?.status).toBe('paused');
    await resumeProject(id, 'volta-2');
    expect((await db.routines.get(routineId))?.status).toBe('active');
  });

  it('repetir o pedido não faz nada; pausar de novo é recusado', async () => {
    const { id } = await scene();
    await pause(id);
    const state = await project(id);
    await pause(id);
    expect(await project(id)).toEqual(state);
    await expect(pause(id, { requestId: 'outra' })).rejects.toThrow('ativo');
  });

  it('lembrete no passado ou escolha que não existe é recusado sem mudar nada', async () => {
    const { id, free } = await scene();
    await expect(pause(id, { resumeOn: TODAY })).rejects.toThrow('futuro');
    await expect(pause(id, { withDeadline: [free] })).rejects.toThrow('aba');
    await expect(pause(id, { routines: ['x'] })).rejects.toThrow('aba');
    expect(await planOf(free)).toBe(SOON);
    expect((await project(id)).status).not.toBe('pausado');
  });
});

describe('retomar e desfazer', () => {
  it('devolve só o que a pausa mudou e ninguém mexeu depois', async () => {
    const id = await createHeroProject({ name: 'Volta' });
    const [back, moved, finished, archived, loose] = await Promise.all(
      ['Volta', 'Remarcada', 'Concluída', 'Arquivada'].map((title) =>
        add(id, title, { plannedDate: SOON }),
      ),
    ).then(async (ids) => [...ids, await add(id, 'Solta')]);
    await pause(id);
    await setTaskDay(moved, { day: LATER }, 'mudou');
    await completeTask(finished);
    await db.tasks.update(archived, { archived: true });
    await resumeProject(id, 'volta');
    expect(await planOf(back)).toBe(SOON);
    expect(await planOf(moved)).toBe(LATER);
    expect(await planOf(archived)).toBe('sem dia');
    expect(await planOf(loose)).toBe('sem dia');
    expect((await task(finished)).completed).toBe(true);
    expect(await project(id)).toMatchObject({
      status: 'em_andamento',
      pause: null,
    });
  });

  it('data que passou não volta: fica sem dia', async () => {
    const { id, free } = await scene();
    await pause(id, { to: 'someday' });
    day('2026-11-10');
    await resumeProject(id, 'volta');
    expect(await planOf(free)).toBe('sem dia');
  });

  it('a que foi para outro projeto fica onde está', async () => {
    const { id, free } = await scene();
    await pause(id);
    const other = await createHeroProject({ name: 'Outro' });
    await db.tasks.update(free, { projectId: other });
    await resumeProject(id, 'volta');
    expect(await planOf(free)).toBe('sem dia');
  });

  it('desfazer a pausa devolve tudo de uma vez, sem tocar saldos', async () => {
    const { id, free, due } = await scene();
    const state = await project(id);
    const wallet = await money();
    await pause(id, { withDeadline: [due] });
    await undoProjectChange('pausa');
    expect([await planOf(free), await planOf(due)]).toEqual([SOON, SOON]);
    const after = await project(id);
    expect(after.status).toBe(state.status);
    expect(after.pause).toBeNull();
    await undoProjectChange('pausa');
    expect(await project(id)).toEqual(after);
    expect(await money()).toBe(wallet);
  });

  it('desfazer é recusado inteiro quando uma atividade mudou depois', async () => {
    const { id, free, due } = await scene();
    await pause(id, { withDeadline: [due] });
    await setTaskDay(due, { day: LATER }, 'mudou');
    await expect(undoProjectChange('pausa')).rejects.toThrow('mudou depois');
    expect(await planOf(free)).toBe('sem dia');
    expect((await project(id)).status).toBe('pausado');
  });

  it('desfazer a retomada volta à pausa com o que ela guardava', async () => {
    const { id, free } = await scene();
    await pause(id, { resumeOn: LATER });
    const paused = (await project(id)).pause;
    await resumeProject(id, 'volta');
    await undoProjectChange('volta');
    expect(await project(id)).toMatchObject({
      status: 'pausado',
      pause: paused!,
    });
    expect(await planOf(free)).toBe('sem dia');
  });

  it('o caminho antigo de retomar também devolve os dias', async () => {
    const { id, free } = await scene();
    await pause(id);
    await changeProjectStatus(id, 'em_andamento');
    expect(await planOf(free)).toBe(SOON);
  });

  it('pausa feita por versão anterior, sem registro, retoma sem erro', async () => {
    const { id, free } = await scene();
    await db.projects.update(id, { status: 'pausado' });
    await resumeProject(id, 'volta');
    expect((await project(id)).status).toBe('em_andamento');
    expect(await planOf(free)).toBe(SOON);
  });
});

describe('deixar de lado', () => {
  it('arquiva as pendentes sem concluir nem premiar, e guarda o motivo', async () => {
    const { id, free, loose, due, done, daily } = await scene();
    const wallet = await money();
    await dropProject(id, { requestId: 'larga', reason: ' Mudei de rumo ' });
    const row = await project(id);
    expect(isDropped(row)).toBe(true);
    expect(row.outcome).toMatchObject({
      kind: 'dropped',
      reason: 'Mudei de rumo',
    });
    expect(row.rewardGranted).toBeFalsy();
    expect(row.closure).toBeUndefined();
    for (const key of [free, loose, due])
      expect(await task(key)).toMatchObject({ archived: true });
    expect((await task(free)).completed).toBeFalsy();
    expect((await task(done)).archived).toBeFalsy();
    expect((await task(daily)).archived).toBeFalsy();
    expect(await money()).toBe(wallet);
  });

  it('com todas as atividades feitas continua sem bônus', async () => {
    const id = await createHeroProject({
      name: 'Quase',
      stages: [
        { id: 'a', title: 'Feita' },
        { id: 'b', title: 'Vazia' },
      ],
    });
    await completeTask(await add(id, 'Única', { projectStageId: 'a' }));
    const wallet = await money();
    await dropProject(id, { requestId: 'larga' });
    expect(await money()).toBe(wallet);
    expect((await project(id)).rewardEventId ?? null).toBeNull();
  });

  it('voltar restaura só as que ele arquivou, e os saldos seguem iguais', async () => {
    const { id, free, due } = await scene();
    const before = await add(id, 'Já arquivada');
    await db.tasks.update(before, { archived: true });
    const wallet = await money();
    await dropProject(id, { requestId: 'larga' });
    await restoreDroppedProject(id, 'volta');
    await restoreDroppedProject(id, 'volta');
    expect(await project(id)).toMatchObject({ status: 'em_andamento' });
    expect([await planOf(free), await planOf(due)]).toEqual([SOON, SOON]);
    expect((await task(before)).archived).toBe(true);
    expect(await money()).toBe(wallet);
  });

  it('projeto pausado pode ser deixado de lado; encerrado não', async () => {
    const { id } = await scene();
    await pause(id);
    await dropProject(id, { requestId: 'larga' });
    expect((await project(id)).pause).toBeNull();
    await expect(dropProject(id, { requestId: 'de-novo' })).rejects.toThrow(
      'aberto',
    );
  });
});

describe('resultado, espera e marcos', () => {
  it('encerrar guarda o que resultou e o que se aprendeu, e o bônus não muda', async () => {
    const close = async (text: { result?: string; learned?: string }) => {
      const id = await createHeroProject({ name: 'Encerrar' });
      await completeTask(await add(id, 'Feita'));
      await add(id, 'Pendente');
      await closeProjectWithResult(id, {
        requestId: crypto.randomUUID(),
        ...text,
      });
      const row = await project(id);
      const event = await db.activityEvents.get(row.rewardEventId ?? '');
      return { row, xp: event?.baseXp };
    };
    const plain = await close({});
    const told = await close({ result: 'Site no ar', learned: 'Pedir antes' });
    expect(plain.row.outcome).toBeUndefined();
    expect(told.row.outcome).toMatchObject({
      kind: 'result',
      result: 'Site no ar',
      learned: 'Pedir antes',
    });
    expect(told.xp).toBe(plain.xp);
  });

  it('dá para escrever depois, sem mudar o encerramento', async () => {
    const { id } = await scene();
    await dropProject(id, { requestId: 'larga' });
    const { revision } = await project(id);
    await saveProjectOutcome(id, { reason: 'Custo alto' }, revision!);
    expect((await project(id)).outcome).toMatchObject({
      kind: 'dropped',
      reason: 'Custo alto',
    });
    await expect(
      saveProjectOutcome(id, { reason: 'Outra aba' }, revision!),
    ).rejects.toThrow('outra aba');
  });

  it('a que espera deixa de ser a próxima ação e mantém o dia', async () => {
    const id = await createHeroProject({ name: 'Reforma' });
    const first = await add(id, 'Receber orçamento', { plannedDate: SOON });
    const second = await add(id, 'Comprar tinta');
    await setWaiting(first, { for: 'o pedreiro', until: LATER });
    const rows = () => db.tasks.where('projectId').equals(id).toArray();
    expect(nextActivity(await project(id), await rows())?.id).toBe(second);
    expect(await planOf(first)).toBe(SOON);
    // Editar a missão não apaga a espera.
    await saveTaskDefinition({
      editId: first,
      expectedRevision: (await task(first)).definitionRevision,
      requestId: 'edita',
      title: 'Receber o orçamento',
      projectId: id,
    });
    expect((await task(first)).waiting?.for).toBe('o pedreiro');
    await setWaiting(first, null);
    expect(nextActivity(await project(id), await rows())?.id).toBe(first);
  });

  it('espera sem texto, em repetição ou em concluída é recusada', async () => {
    const { free, done, daily } = await scene();
    await expect(setWaiting(free, { for: ' ' })).rejects.toThrow('espera');
    await expect(setWaiting(daily, { for: 'x' })).rejects.toThrow('Rotinas');
    await expect(setWaiting(done, { for: 'x' })).rejects.toThrow('concluída');
  });

  it('marco é opcional, segue a etapa e some com ela', async () => {
    const stages = [
      { id: 'a', title: 'Rascunho' },
      { id: 'b', title: 'Entrega' },
    ];
    const id = await saveHeroProject({
      name: 'Monografia',
      stages,
      milestones: { a: { date: '' }, b: { date: SOON, deliverable: ' PDF ' } },
    });
    expect((await project(id)).milestones).toEqual({
      b: { date: SOON, deliverable: 'PDF' },
    });
    // Quem não manda marcos não os apaga.
    await saveHeroProject(
      { name: 'Monografia', stages },
      id,
      (await project(id)).revision,
    );
    expect((await project(id)).milestones?.b?.date).toBe(SOON);
    await saveHeroProject(
      {
        name: 'Monografia',
        stages: [stages[0]],
        milestones: { b: { date: SOON } },
      },
      id,
      (await project(id)).revision,
    );
    expect((await project(id)).milestones).toEqual({});
  });
});

describe('backup', () => {
  it('leva e traz pausa, marcos, espera e resultado', async () => {
    const { id, free } = await scene();
    await setWaiting(free, { for: 'resposta', until: LATER });
    await db.projects.update(id, {
      milestones: { some: { date: SOON, deliverable: 'PDF' } },
    });
    await pause(id, { resumeOn: LATER });
    const left = await createHeroProject({ name: 'Largado' });
    await dropProject(left, { requestId: 'larga', reason: 'Sem tempo' });
    const rows = [await db.projects.toArray(), await db.tasks.toArray()];
    const file = JSON.parse(JSON.stringify(await createJourneyBackup()));
    await db.projects.clear();
    await restoreJourneyBackup(file);
    expect(
      JSON.stringify([await db.projects.toArray(), await db.tasks.toArray()]),
    ).toBe(JSON.stringify(rows));
    await resumeProject(id, 'volta');
    expect(await planOf(free)).toBe(SOON);
  });

  it('recusa campos malformados', async () => {
    const { id, free } = await scene();
    await pause(id);
    const file = JSON.parse(JSON.stringify(await createJourneyBackup()));
    const broken = (change: (data: typeof file.data) => void) => {
      const copy = structuredClone(file);
      change(copy.data);
      return () => validateBackup(copy);
    };
    expect(broken(() => {})).not.toThrow();
    const p = (data: typeof file.data) =>
      data.projects.find((r: { id: number }) => r.id === id);
    const t = (data: typeof file.data) =>
      data.tasks.find((r: { id: number }) => r.id === free);
    for (const change of [
      (d: typeof file.data) => (p(d).pause.moved = 'x'),
      (d: typeof file.data) => (p(d).pause.moved[0].to = 'lixo'),
      (d: typeof file.data) => (p(d).outcome = { kind: 'venceu', at: TODAY }),
      (d: typeof file.data) => (p(d).milestones = { a: { date: 'ontem' } }),
      (d: typeof file.data) => (t(d).waiting = { for: '' }),
    ])
      expect(broken(change)).toThrow();
  });
});
