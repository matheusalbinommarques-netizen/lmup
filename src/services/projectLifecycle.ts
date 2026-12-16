import { db, type HeroProject, type HeroProjectStatus } from './db';
import { revokeRewards } from './rewardService';
import { restoreArchivedTask } from './taskRemoval';

/** Marca gravada nas pendentes arquivadas por um encerramento (P4). */
export function closureMark(projectId: number, rewardRevision = 0) {
  return `${projectId}:${rewardRevision}`;
}

/**
 * Devolve ao planejamento só as missões arquivadas pelo encerramento daquela
 * revisão (P8). Missões arquivadas antes, sem a marca, ficam como estão.
 * A restauração segue `restoreArchivedTask`: data vencida vira "sem dia".
 */
async function restoreClosureArchive(
  projectId: number,
  rewardRevision: number,
) {
  const mark = closureMark(projectId, rewardRevision);
  const rows = (
    await db.tasks.where('projectId').equals(projectId).toArray()
  ).filter((task) => task.archived && task.archivedByClosure === mark);
  for (const task of rows)
    await restoreArchivedTask(task.id!, `closure-restore:${mark}:${task.id}`);
}

/**
 * Desfaz o encerramento de um projeto: estorna o recibo exato (P9), devolve
 * as pendentes arquivadas daquela revisão e sobe `rewardRevision`, para que
 * uma nova conclusão gere recibo novo. Sem `status`, pausado e arquivado
 * mantêm o estado e os demais voltam a "em andamento".
 * Bônus antigo sem `rewardEventId` não é tocado (P11).
 */
export async function reopenClosedProject(
  project: HeroProject,
  status?: HeroProjectStatus,
) {
  const id = project.id!;
  if (project.rewardGranted && !project.rewardEventId)
    throw new Error(
      'Este bônus é antigo e não permite estorno exato. Preserve o projeto e crie um novo para continuar.',
    );
  const rewardRevision = project.rewardRevision ?? 0;
  if (project.rewardGranted) await revokeRewards([project.rewardEventId!]);
  await restoreClosureArchive(id, rewardRevision);
  await db.projects.update(id, {
    status:
      status ??
      (['arquivado', 'pausado'].includes(project.status)
        ? project.status
        : 'em_andamento'),
    rewardGranted: false,
    rewardEventId: null,
    rewardRevision: rewardRevision + 1,
    closure: undefined,
    closedAt: undefined,
    updatedAt: new Date(),
    revision: (project.revision ?? 0) + 1,
  });
}

export async function reopenProjectForWork(id: number) {
  const project = await db.projects.get(id);
  if (!project) throw new Error('O projeto não está mais disponível.');
  if (project.status === 'arquivado')
    throw new Error('Restaure o projeto antes de associar missões.');
  if (project.status === 'concluido' || project.rewardGranted)
    await reopenClosedProject(project, 'em_andamento');
}
