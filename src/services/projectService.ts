import { db, type HeroProject, type HeroProjectStatus } from './db';
import { completeProjectIfReady } from './taskService';
import { closureMark, reopenProjectForWork } from './projectLifecycle';
import { calendarDate } from './calendar';
import {
  finiteActivities,
  mergeOrder,
  projectClosurePlan,
  sortProjects,
} from './projectRules';
import { grantReward, progressTransaction } from './rewardService';
import { buildHeroModifiersFromOwned } from './gearService';
import { setRoutineStatus } from './routineService';
import {
  archiveForClosure,
  isDropped,
  outcomeText,
  restoreDroppedProject,
  resumeProject,
} from './projectCycle';
export {
  getProjectBaseXp,
  getProjectDifficultyInfoForTasks,
} from './projectRules';
export type { ProjectDifficultyKey } from './projectRules';
export type { HeroProjectStatus } from './db';
export async function checkAndApplyProjectCompletionBonus(id: number) {
  await completeProjectIfReady(id);
}
export type CreateHeroProjectInput = {
  name: string;
  vision?: string | null;
  targetDate?: Date | string | null;
  color?: string | null;
  icon?: string | null;
  stages?: { id: string; title: string }[];
  /** Área opcional: 0 = Geral; null = sem área; ausente = não muda. */
  areaId?: number | null;
  /** Minutos que faltam além das atividades; null apaga; ausente = não muda. */
  extraEffort?: number | null;
  /** Data e entrega por etapa; ausente = não muda. */
  milestones?: HeroProject['milestones'];
  requestId?: string;
};
/** Teto da estimativa: 2.000 h. */
export const MAX_EXTRA_EFFORT = 120_000;
/** Só etapas que existem e têm algo preenchido; nenhum marco é obrigatório. */
function cleanMilestones(
  milestones: NonNullable<HeroProject['milestones']>,
  stages: { id: string }[],
) {
  const clean: NonNullable<HeroProject['milestones']> = {};
  for (const { id } of stages) {
    const date = calendarDate(milestones[id]?.date || null) ?? null;
    const deliverable = milestones[id]?.deliverable?.trim() ?? '';
    if (deliverable.length > 200)
      throw new Error('Diga o que fica pronto em até 200 caracteres.');
    if (date || deliverable) clean[id] = { date, deliverable };
  }
  return clean;
}
/** `at` marca de quando é a estimativa: o detalhado depois desconta dela. */
function estimateOf(extra: number | null) {
  if (
    extra !== null &&
    (!Number.isSafeInteger(extra) || extra < 0 || extra > MAX_EXTRA_EFFORT)
  )
    throw new Error('Estime até 2.000 horas para o que ainda falta detalhar.');
  return {
    effortLeft: extra ? { extra, at: new Date().toISOString() } : null,
  };
}
/**
 * Ajusta só a estimativa, a partir da conta: vale dali em diante, com as
 * atividades que já existem fora dela. Devolve a anterior, para desfazer.
 */
export async function saveExtraEffort(
  id: number,
  estimate: number | null | HeroProject['effortLeft'],
): Promise<HeroProject['effortLeft']> {
  const next =
    estimate && typeof estimate === 'object'
      ? { effortLeft: estimate }
      : estimateOf(estimate ?? null);
  return db.transaction('rw', db.projects, async () => {
    const project = await db.projects.get(id);
    if (!project) throw new Error('O projeto não está mais disponível.');
    await db.projects.update(id, {
      ...next,
      updatedAt: new Date(),
      revision: (project.revision ?? 0) + 1,
    });
    return project.effortLeft ?? null;
  });
}
export async function saveHeroProject(
  input: CreateHeroProjectInput,
  id?: number,
  expectedRevision = 0,
): Promise<number> {
  const name = input.name.trim(),
    vision = input.vision?.trim() ?? '';
  if (!name || name.length > 160)
    throw new Error('Escolha um nome de até 160 caracteres.');
  if (vision.length > 10000)
    throw new Error('O objetivo precisa ter até 10 mil caracteres.');
  const targetDate = calendarDate(input.targetDate);
  const stages = (input.stages ?? []).map((stage) => ({
    id: stage.id,
    title: stage.title.trim(),
  }));
  if (
    stages.length > 50 ||
    stages.some(
      (stage) => !stage.id || !stage.title || stage.title.length > 160,
    ) ||
    new Set(stages.map((stage) => stage.id)).size !== stages.length
  )
    throw new Error(
      'Use até 50 etapas com nomes preenchidos e identificadores distintos.',
    );
  const marks =
    input.milestones === undefined
      ? {}
      : { milestones: cleanMilestones(input.milestones, stages) };
  const estimate =
    input.extraEffort === undefined ? {} : estimateOf(input.extraEffort);
  return db.transaction('rw', db.tables, async () => {
    const current = id ? await db.projects.get(id) : undefined;
    if (id && !current) throw new Error('O projeto não está mais disponível.');
    if (current && (current.revision ?? 0) !== expectedRevision)
      throw new Error(
        'O projeto mudou em outra aba. Reabra a edição para comparar suas alterações.',
      );
    const areaId = input.areaId === undefined ? current?.areaId : input.areaId;
    if (areaId != null && areaId !== current?.areaId) {
      const area = areaId === 0 ? true : await db.areas.get(areaId);
      if (
        !Number.isSafeInteger(areaId) ||
        !area ||
        (area !== true && area.archived)
      )
        throw new Error('A área escolhida não está mais disponível.');
    }
    if (!id && input.requestId) {
      const prior = await db.projects
        .filter((project) => project.creationKey === input.requestId)
        .first();
      if (prior?.id) return prior.id;
    }
    if (current) {
      const tasks = await db.tasks.where('projectId').equals(id!).toArray();
      if (
        tasks.some(
          (task) =>
            task.projectStageId &&
            !stages.some((stage) => stage.id === task.projectStageId),
        )
      )
        throw new Error(
          'Uma etapa removida ainda tem missões. Mova as missões antes de removê-la.',
        );
      await db.projects.update(id!, {
        name,
        vision,
        targetDate,
        stages,
        areaId: areaId ?? null,
        ...estimate,
        ...marks,
        updatedAt: new Date(),
        revision: (current.revision ?? 0) + 1,
      });
      return id!;
    }
    return db.projects.add({
      name,
      vision,
      targetDate,
      stages,
      areaId: areaId ?? null,
      ...estimate,
      ...marks,
      status: 'planejando',
      createdAt: new Date(),
      updatedAt: new Date(),
      rewardGranted: false,
      rewardPolicy: 'effort-v1',
      revision: 1,
      creationKey: input.requestId,
      color: input.color ?? null,
      icon: input.icon ?? null,
    });
  });
}
export async function createHeroProject(input: CreateHeroProjectInput) {
  return saveHeroProject(input);
}
/**
 * Grava a ordem escolhida pela pessoa. Só `rank` muda: não mexe em revisão,
 * estado, missões nem recompensa, e repetir a mesma ordem não grava nada.
 * Devolve a ordem anterior dos mesmos projetos, para desfazer.
 */
export async function saveProjectOrder(ids: number[]): Promise<number[]> {
  return db.transaction('rw', db.projects, async () => {
    const projects = await db.projects.toArray();
    const before = sortProjects(projects)
      .map((project) => project.id!)
      .filter((id) => ids.includes(id));
    const order = mergeOrder(projects, ids);
    for (const [index, id] of order.entries())
      if (projects.find((project) => project.id === id)?.rank !== index + 1)
        await db.projects.update(id, { rank: index + 1 });
    return before;
  });
}
export async function changeProjectStatus(
  id: number,
  status: HeroProjectStatus,
) {
  await db.transaction('rw', db.tables, async () => {
    const project = await db.projects.get(id);
    if (!project) throw new Error('O projeto não está mais disponível.');
    // Com bônus já pago o caminho é o da reabertura, que estorna o recibo.
    if (status === 'em_andamento' && !project.rewardGranted) {
      // Voltar de uma pausa ou do "deixado de lado" devolve o que eles mudaram.
      if (project.status === 'pausado')
        return resumeProject(id, crypto.randomUUID());
      if (isDropped(project))
        return restoreDroppedProject(id, crypto.randomUUID());
    }
    if (status === 'concluido') {
      if (project.rewardGranted) return;
      const finite = finiteActivities(
        await db.tasks.where('projectId').equals(id).toArray(),
      );
      if (
        project.stages?.some(
          (stage) => !finite.some((task) => task.projectStageId === stage.id),
        )
      )
        throw new Error(
          'Há etapas vazias. Associe missões ou remova as etapas que não fazem mais sentido antes de concluir.',
        );
      const result = await completeProjectIfReady(id);
      if (!result)
        throw new Error(
          'Conclua todas as missões ativas antes de encerrar o projeto. Projetos vazios, pausados ou arquivados não concedem bônus.',
        );
      return;
    }
    if (
      project.status === 'arquivado' &&
      status === 'em_andamento' &&
      (project.rewardGranted || project.closure)
    ) {
      await db.projects.update(id, {
        status: 'concluido',
        revision: (project.revision ?? 0) + 1,
      });
      return;
    }
    // Reabrir estorna o recibo exato e devolve as pendentes daquela revisão (P8).
    if (
      (status === 'em_andamento' || status === 'planejando') &&
      (project.rewardGranted || project.status === 'concluido')
    )
      await reopenProjectForWork(id);
    await db.projects.update(id, {
      status,
      updatedAt: new Date(),
      revision: (project.revision ?? 0) + 1,
    });
  });
}
export type ClosureChoice = 'keep' | 'close';
type ClosureAudit = {
  closure: 'result';
  rewardRevision: number;
  rewardEventId: string | null;
  archived: number[];
  choices: { key: string; choice: ClosureChoice }[];
};
/**
 * "Encerrar com resultado alcançado" (§8.4, P3–P5). Vale para projeto
 * planejando, em andamento ou pausado, mesmo com pendentes ou etapas vazias.
 * As finitas pendentes são arquivadas com a marca da revisão, sem conclusão
 * nem recompensa; o bônus usa a mesma fórmula, só sobre as finitas feitas.
 * Rotinas e recorrentes seguem a escolha do usuário (padrão: manter ativa).
 * Idempotente por `requestId`; outra aba encontra o projeto já encerrado.
 */
export async function closeProjectWithResult(
  id: number,
  input: {
    requestId: string;
    choices?: Record<string, ClosureChoice>;
    /** "O que resultou" e "O que aprendi", opcionais. */
    result?: string;
    learned?: string;
  },
): Promise<{ rewardEventId: string | null; archived: number[] }> {
  if (!/^[\w:-]{1,80}$/.test(input.requestId))
    throw new Error('Reabra a confirmação para tentar novamente.');
  const choices = input.choices ?? {};
  const result = outcomeText(input.result),
    learned = outcomeText(input.learned);
  if (
    Object.values(choices).some((value) => !['keep', 'close'].includes(value))
  )
    throw new Error('Escolha manter ativa ou encerrar junto cada rotina.');
  return progressTransaction(async () => {
    const prior = await db.productivityAudit.get(input.requestId);
    if (prior) {
      if (
        prior.action !== 'project-closure' ||
        prior.entityId !== `project:${id}`
      )
        throw new Error('Identificador de operação já utilizado.');
      const after = prior.after as ClosureAudit;
      return { rewardEventId: after.rewardEventId, archived: after.archived };
    }
    const project = await db.projects.get(id);
    if (!project) throw new Error('O projeto não está mais disponível.');
    if (project.status === 'concluido')
      return { rewardEventId: project.rewardEventId ?? null, archived: [] };
    if (project.status === 'arquivado')
      throw new Error('Restaure o projeto antes de encerrá-lo.');
    if (project.rewardGranted && !project.rewardEventId)
      throw new Error(
        'Este bônus é antigo e não permite estorno exato. Preserve o projeto e crie um novo para continuar.',
      );
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    const mods = await buildHeroModifiersFromOwned();
    const plan = projectClosurePlan(
      tasks,
      await db.routines.toArray(),
      await db.activityEvents.toArray(),
      mods.projectBonusExtraFraction,
    );
    if (
      Object.keys(choices).some(
        (key) => !plan.links.some((link) => link.key === key),
      )
    )
      throw new Error(
        'As rotinas do projeto mudaram. Reabra a confirmação para revisar.',
      );
    const rewardRevision = project.rewardRevision ?? 0;
    const mark = closureMark(id, rewardRevision);
    for (const task of plan.pending) {
      await archiveForClosure(
        task.id!,
        `closure:${input.requestId}:${task.id}`,
      );
      await db.tasks.update(task.id!, { archivedByClosure: mark });
    }
    for (const link of plan.links) {
      if (choices[link.key] !== 'close') continue;
      if (link.routineId) {
        const routine = await db.routines.get(link.routineId);
        if (routine?.status === 'active')
          await setRoutineStatus(routine.id, 'paused', routine.revision);
      } else
        await archiveForClosure(
          link.taskId!,
          `closure:${input.requestId}:${link.taskId}`,
        );
    }
    let rewardEventId = project.rewardGranted
      ? (project.rewardEventId ?? null)
      : null;
    if (!project.rewardGranted && plan.bonusBaseXp > 0)
      rewardEventId = (
        await grantReward({
          id: `project:${id}:${rewardRevision}`,
          kind: 'project',
          projectId: id,
          baseXp: plan.bonusBaseXp,
        })
      ).event.id;
    const now = new Date();
    await db.projects.update(id, {
      status: 'concluido',
      closure: 'result',
      closedAt: now.toISOString(),
      ...(result || learned
        ? {
            outcome: {
              kind: 'result' as const,
              at: now.toISOString(),
              result,
              learned,
            },
          }
        : {}),
      pause: null,
      rewardGranted: !!rewardEventId,
      rewardEventId,
      updatedAt: now,
      revision: (project.revision ?? 0) + 1,
    });
    const archived = plan.pending.map((task) => task.id!);
    await db.productivityAudit.add({
      id: input.requestId,
      entityId: `project:${id}`,
      action: 'project-closure',
      recordedAt: now.toISOString(),
      before: project,
      after: {
        closure: 'result',
        rewardRevision,
        rewardEventId,
        archived,
        choices: plan.links.map((link) => ({
          key: link.key,
          choice: choices[link.key] ?? 'keep',
        })),
      } satisfies ClosureAudit,
    });
    return { rewardEventId, archived };
  });
}
// Kept for older callers; archiving preserves task links and reward provenance.
export async function deleteHeroProject(id: number) {
  await changeProjectStatus(id, 'arquivado');
}
