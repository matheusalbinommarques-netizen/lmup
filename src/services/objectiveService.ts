// Serviço de objetivos (release N, §8.2). Toda gravação valida as referências
// na mesma transação, compara a revisão esperada (outra aba) e registra o
// requestId em productivityAudit (duplo clique não duplica).
import { objectiveReceipt } from './objectiveReceipts';
import { db } from './db';
import { calendarDate } from './calendar';
import {
  ASSESSMENTS,
  INDICATOR_DIRECTIONS,
  OBJECTIVE_INDICATOR_LIMIT,
  OBJECTIVE_KINDS,
  OBJECTIVE_NAME_LIMIT,
  OBJECTIVE_TEXT_LIMIT,
  type Assessment,
  type Objective,
  type ObjectiveIndicator,
  type ObjectiveKind,
  type ObjectiveLink,
  type ObjectiveLinkKind,
  type ObjectiveReview,
  type ObjectiveStatus,
} from './objectiveTypes';

export type ObjectiveInput = {
  name: string;
  kind?: ObjectiveKind | null;
  areaId?: number | null;
  why?: string;
  outcome?: string;
  successCheck?: string;
  targetDate?: string | null;
  indicators?: ObjectiveIndicator[];
};
export type ReviewInput = {
  date: string;
  assessment: Assessment | null;
  indicatorId?: string | null;
  value?: number | null;
  note?: string;
  adjustment?: string;
};

const tables = () => [
  db.objectives,
  db.objectiveLinks,
  db.objectiveReviews,
  db.productivityAudit,
  db.areas,
  db.projects,
  db.routines,
  db.tasks,
];
const STALE = 'O objetivo mudou em outra aba. Reabra para comparar.';

function optionalText(value: unknown, label: string) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new Error(`${label} inválido.`);
  const text = value.trim();
  if (text.length > OBJECTIVE_TEXT_LIMIT)
    throw new Error(`${label} precisa ter até 10 mil caracteres.`);
  return text;
}
function finite(value: unknown, label: string) {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new Error(`${label} precisa ser um número.`);
  return value;
}
function normalizeIndicators(list: ObjectiveIndicator[] = []) {
  if (!Array.isArray(list) || list.length > OBJECTIVE_INDICATOR_LIMIT)
    throw new Error(`Use até ${OBJECTIVE_INDICATOR_LIMIT} indicadores.`);
  const result = list.map((item) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!item?.id || typeof item.id !== 'string' || !name || name.length > 160)
      throw new Error('Dê um nome de até 160 caracteres a cada indicador.');
    if (
      item.direction != null &&
      !(INDICATOR_DIRECTIONS as readonly string[]).includes(item.direction)
    )
      throw new Error('Direção do indicador inválida.');
    const unit = item.unit == null ? null : String(item.unit).trim() || null;
    if (unit && unit.length > 40)
      throw new Error('A unidade precisa ter até 40 caracteres.');
    return {
      id: item.id,
      name,
      unit,
      start: finite(item.start, 'O valor inicial'),
      target: finite(item.target, 'A meta'),
      direction: item.direction ?? null,
    };
  });
  if (new Set(result.map((item) => item.id)).size !== result.length)
    throw new Error('Indicadores com identificadores repetidos.');
  return result;
}
async function requireArea(areaId: number | null | undefined) {
  if (areaId == null || areaId === 0) return;
  const area = Number.isSafeInteger(areaId)
    ? await db.areas.get(areaId)
    : undefined;
  if (!area || area.archived)
    throw new Error('A área escolhida não está mais disponível.');
}
async function priorRequest(requestId: string | undefined) {
  if (!requestId) return undefined;
  return db.productivityAudit.get(`objective:${requestId}`);
}
async function audit(
  requestId: string | undefined,
  entityId: string,
  action: string,
  reviewId?: string,
) {
  await db.productivityAudit.add({
    id: requestId ? `objective:${requestId}` : crypto.randomUUID(),
    entityId,
    action,
    recordedAt: new Date().toISOString(),
    before: null,
    after: reviewId ? { id: reviewId } : null,
  });
}

// Em uma exclusão explícita, reduza também os recibos de versões antigas
// deste objetivo. A operação faz parte da mesma transação da exclusão.
async function minimizeReceipts(objectiveId: string) {
  const entries = await db.productivityAudit
    .where('entityId')
    .equals(objectiveId)
    .toArray();
  const receipts = entries
    .filter(
      (entry) =>
        typeof entry.action === 'string' &&
        entry.action.startsWith('objective-'),
    )
    .map(objectiveReceipt);
  if (receipts.length) await db.productivityAudit.bulkPut(receipts);
}

export async function saveObjective(
  input: ObjectiveInput,
  options: { id?: string; expectedRevision?: number; requestId?: string } = {},
): Promise<string> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > OBJECTIVE_NAME_LIMIT)
    throw new Error('Dê ao objetivo um nome de até 160 caracteres.');
  if (
    input.kind != null &&
    !(OBJECTIVE_KINDS as readonly string[]).includes(input.kind)
  )
    throw new Error('Escolha se o objetivo é finito ou contínuo.');
  const fields = {
    name,
    kind: input.kind ?? null,
    areaId: input.areaId ?? null,
    why: optionalText(input.why, 'O motivo'),
    outcome: optionalText(input.outcome, 'O resultado esperado'),
    successCheck: optionalText(input.successCheck, 'O critério'),
    targetDate: calendarDate(input.targetDate),
    indicators: normalizeIndicators(input.indicators),
  };
  return db.transaction('rw', tables(), async () => {
    const prior = await priorRequest(options.requestId);
    if (prior) return prior.entityId;
    const now = new Date().toISOString();
    if (options.id) {
      const current = await db.objectives.get(options.id);
      if (!current) throw new Error('O objetivo não está mais disponível.');
      if (current.revision !== options.expectedRevision) throw new Error(STALE);
      if (fields.areaId !== (current.areaId ?? null))
        await requireArea(fields.areaId);
      const next: Objective = {
        ...current,
        ...fields,
        revision: current.revision + 1,
        updatedAt: now,
      };
      await db.objectives.put(next);
      await audit(options.requestId, next.id, 'objective-edit');
      return next.id;
    }
    await requireArea(fields.areaId);
    const row: Objective = {
      id: crypto.randomUUID(),
      ...fields,
      status: 'ativo',
      archivedAt: null,
      archivedFrom: null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.objectives.add(row);
    await audit(options.requestId, row.id, 'objective-create');
    return row.id;
  });
}

/** Muda o estado; 'arquivado' guarda o estado anterior, e sair do arquivo volta a ele. */
export async function setObjectiveStatus(
  id: string,
  status: ObjectiveStatus | 'desarquivar',
  expectedRevision: number,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const current = await db.objectives.get(id);
    if (!current) throw new Error('O objetivo não está mais disponível.');
    if (current.revision !== expectedRevision) throw new Error(STALE);
    const now = new Date().toISOString();
    let patch: Partial<Objective>;
    if (status === 'desarquivar') {
      if (current.status !== 'arquivado') return;
      patch = {
        status: current.archivedFrom ?? 'ativo',
        archivedAt: null,
        archivedFrom: null,
      };
    } else if (status === 'arquivado') {
      if (current.status === 'arquivado') return;
      patch = { status, archivedAt: now, archivedFrom: current.status };
    } else {
      if (!['ativo', 'pausado', 'alcancado', 'deixado'].includes(status))
        throw new Error('Estado do objetivo inválido.');
      if (current.status === 'arquivado')
        throw new Error('Tire o objetivo do arquivo antes de mudar o estado.');
      patch = { status };
    }
    const next = {
      ...current,
      ...patch,
      revision: current.revision + 1,
      updatedAt: now,
    };
    await db.objectives.put(next);
    await audit(requestId, id, 'objective-status');
  });
}

/** Exclui o objetivo, seus vínculos e avaliações. Nunca toca em projeto, rotina ou missão. */
export async function deleteObjective(
  id: string,
  expectedRevision: number,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const current = await db.objectives.get(id);
    if (!current) return;
    if (current.revision !== expectedRevision) throw new Error(STALE);
    const links = await db.objectiveLinks
      .where('objectiveId')
      .equals(id)
      .toArray();
    const reviews = await db.objectiveReviews
      .where('objectiveId')
      .equals(id)
      .toArray();
    await db.objectiveLinks.bulkDelete(links.map((row) => row.id));
    await db.objectiveReviews.bulkDelete(reviews.map((row) => row.id));
    await db.objectives.delete(id);
    await minimizeReceipts(id);
    await audit(requestId, id, 'objective-delete');
  });
}

async function targetExists(
  kind: ObjectiveLinkKind,
  targetId: number | string,
) {
  if (kind === 'routine') {
    if (typeof targetId !== 'string') return false;
    const routine = await db.routines.get(targetId);
    return !!routine && routine.status !== 'archived';
  }
  if (!Number.isSafeInteger(targetId)) return false;
  if (kind === 'project') {
    const project = await db.projects.get(targetId as number);
    return !!project && project.status !== 'arquivado';
  }
  const task = await db.tasks.get(targetId as number);
  if (!task || task.archived) return false;
  // DT-3: vínculo direto só para missão avulsa; a de projeto ou rotina herda.
  if (task.projectId || task.routineId)
    throw new Error(
      'Esta missão já serve ao objetivo pelo projeto ou pela rotina dela.',
    );
  return true;
}

/** Liga um alvo a um objetivo. Um alvo serve a um objetivo só: ligar a outro move o vínculo. */
export async function linkObjective(
  objectiveId: string,
  kind: ObjectiveLinkKind,
  targetId: number | string,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const objective = await db.objectives.get(objectiveId);
    if (!objective || objective.status === 'arquivado')
      throw new Error('O objetivo não está disponível para vínculos.');
    if (!['project', 'routine', 'task'].includes(kind))
      throw new Error('Tipo de vínculo inválido.');
    if (!(await targetExists(kind, targetId)))
      throw new Error('O item escolhido não está mais disponível.');
    const existing = await db.objectiveLinks
      .where('[kind+targetId]')
      .equals([kind, targetId])
      .first();
    if (existing?.objectiveId === objectiveId) return;
    if (existing) await db.objectiveLinks.delete(existing.id);
    const link: ObjectiveLink = {
      id: crypto.randomUUID(),
      objectiveId,
      kind,
      targetId,
      createdAt: new Date().toISOString(),
    };
    await db.objectiveLinks.add(link);
    await audit(requestId, objectiveId, 'objective-link');
  });
}

export async function unlinkObjective(
  kind: ObjectiveLinkKind,
  targetId: number | string,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const existing = await db.objectiveLinks
      .where('[kind+targetId]')
      .equals([kind, targetId])
      .first();
    if (!existing) return;
    await db.objectiveLinks.delete(existing.id);
    await audit(requestId, existing.objectiveId, 'objective-unlink');
  });
}

/**
 * Remove os vínculos de um alvo que deixa de existir. Chamado dentro da
 * transação que exclui o alvo (exclusão definitiva de missão pessoal).
 */
export async function removeLinksForTarget(
  kind: ObjectiveLinkKind,
  targetId: number | string,
) {
  const rows = await db.objectiveLinks
    .where('[kind+targetId]')
    .equals([kind, targetId])
    .toArray();
  if (rows.length)
    await db.objectiveLinks.bulkDelete(rows.map((row) => row.id));
}

function normalizeReview(input: ReviewInput, objective: Objective) {
  const date = calendarDate(input.date);
  if (!date) throw new Error('Escolha a data da avaliação.');
  if (
    input.assessment !== null &&
    !(ASSESSMENTS as readonly string[]).includes(input.assessment)
  )
    throw new Error('Escolha uma avaliação válida.');
  const indicatorId = input.indicatorId ?? null;
  if (
    indicatorId &&
    !objective.indicators?.some((item) => item.id === indicatorId)
  )
    throw new Error('O indicador escolhido não existe mais neste objetivo.');
  const value = finite(input.value, 'O valor medido');
  if (value !== null && !indicatorId)
    throw new Error('Escolha o indicador do valor medido.');
  const note = optionalText(input.note, 'A anotação');
  const adjustment = optionalText(input.adjustment, 'O ajuste');
  if (input.assessment === null && !note && value === null)
    throw new Error('Escolha uma avaliação ou escreva uma anotação.');
  return {
    date,
    assessment: input.assessment,
    indicatorId,
    value,
    note,
    adjustment,
  };
}

export async function addObjectiveReview(
  objectiveId: string,
  input: ReviewInput,
  requestId?: string,
): Promise<string> {
  return db.transaction('rw', tables(), async () => {
    const prior = await priorRequest(requestId);
    if (prior) {
      const reviewId = (prior.after as { id?: string } | null)?.id;
      if (
        prior.action !== 'objective-review' ||
        prior.entityId !== objectiveId ||
        !reviewId
      )
        throw new Error('Este pedido já foi usado em outra ação.');
      return reviewId;
    }
    const objective = await db.objectives.get(objectiveId);
    if (!objective || objective.status === 'arquivado')
      throw new Error('O objetivo não está disponível para avaliação.');
    const row: ObjectiveReview = {
      id: crypto.randomUUID(),
      objectiveId,
      ...normalizeReview(input, objective),
      recordedAt: new Date().toISOString(),
      revision: 1,
    };
    await db.objectiveReviews.add(row);
    await audit(requestId, objectiveId, 'objective-review', row.id);
    return row.id;
  });
}

export async function updateObjectiveReview(
  id: string,
  input: ReviewInput,
  expectedRevision: number,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const current = await db.objectiveReviews.get(id);
    if (!current) throw new Error('A avaliação não está mais disponível.');
    if (current.revision !== expectedRevision)
      throw new Error('A avaliação mudou em outra aba. Reabra para comparar.');
    const objective = await db.objectives.get(current.objectiveId);
    if (!objective) throw new Error('O objetivo não está mais disponível.');
    const next: ObjectiveReview = {
      ...current,
      ...normalizeReview(input, objective),
      revision: current.revision + 1,
    };
    await db.objectiveReviews.put(next);
    await audit(requestId, current.objectiveId, 'objective-review-edit');
  });
}

export async function deleteObjectiveReview(
  id: string,
  expectedRevision: number,
  requestId?: string,
) {
  await db.transaction('rw', tables(), async () => {
    if (await priorRequest(requestId)) return;
    const current = await db.objectiveReviews.get(id);
    if (!current) return;
    if (current.revision !== expectedRevision)
      throw new Error('A avaliação mudou em outra aba. Reabra para comparar.');
    await db.objectiveReviews.delete(id);
    await minimizeReceipts(current.objectiveId);
    await audit(requestId, current.objectiveId, 'objective-review-delete');
  });
}

/**
 * Leitura consolidada. Vínculos para alvos que não existem mais (de uma versão
 * anterior que excluiu o alvo sem conhecer objectiveLinks) são ignorados e
 * contados, sem reparo.
 */
export async function objectivesSnapshot() {
  return db.transaction(
    'r',
    [
      db.objectives,
      db.objectiveLinks,
      db.objectiveReviews,
      db.projects,
      db.routines,
      db.tasks,
    ],
    async () => {
      const [objectives, links, reviews] = await Promise.all([
        db.objectives.toArray(),
        db.objectiveLinks.toArray(),
        db.objectiveReviews.toArray(),
      ]);
      const projectIds = new Set(
        (await db.projects.toCollection().primaryKeys()) as number[],
      );
      const routineIds = new Set(
        (await db.routines.toCollection().primaryKeys()) as string[],
      );
      const taskIds = new Set(
        (await db.tasks.toCollection().primaryKeys()) as number[],
      );
      const exists = (link: ObjectiveLink) =>
        link.kind === 'project'
          ? projectIds.has(link.targetId as number)
          : link.kind === 'routine'
            ? routineIds.has(link.targetId as string)
            : taskIds.has(link.targetId as number);
      const valid = links.filter(exists);
      return {
        objectives,
        links: valid,
        orphanLinks: links.length - valid.length,
        reviews: reviews.sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            b.recordedAt.localeCompare(a.recordedAt),
        ),
      };
    },
  );
}

/** Objetivo a que um projeto, rotina ou missão serve (missão herda do projeto ou da rotina). */
export async function objectiveForTarget(
  kind: ObjectiveLinkKind,
  targetId: number | string,
): Promise<Objective | undefined> {
  return db.transaction(
    'r',
    [db.objectives, db.objectiveLinks, db.tasks],
    async () => {
      let link = await db.objectiveLinks
        .where('[kind+targetId]')
        .equals([kind, targetId])
        .first();
      if (!link && kind === 'task') {
        const task = await db.tasks.get(targetId as number);
        if (task?.projectId)
          link = await db.objectiveLinks
            .where('[kind+targetId]')
            .equals(['project', task.projectId])
            .first();
        else if (task?.routineId)
          link = await db.objectiveLinks
            .where('[kind+targetId]')
            .equals(['routine', task.routineId])
            .first();
      }
      return link ? db.objectives.get(link.objectiveId) : undefined;
    },
  );
}
