// Objetivos reais (Fase 2b): lê as tabelas do schema 7 por liveQuery e grava
// só pelo objectiveService (transação, revisão esperada e requestId). A forma
// usada pelas telas (`Objective` de ./objectives) vem da prévia aprovada; este
// arquivo traduz entre ela e os registros.
import { liveQuery } from 'dexie';
import { get, readable, writable } from 'svelte/store';
import {
  addObjectiveReview,
  deleteObjective as removeObjective,
  deleteObjectiveReview,
  linkObjective,
  objectivesSnapshot,
  saveObjective as storeObjective,
  setObjectiveStatus,
  unlinkObjective,
  updateObjectiveReview,
  type ObjectiveInput,
  type ReviewInput,
} from '$services/objectiveService';
import type {
  Objective as ObjectiveRow,
  ObjectiveLink,
  ObjectiveReview,
} from '$services/objectiveTypes';
import { db } from '$services/db';
import type { Indicator, Objective, ObjectiveEntry } from './objectives';

type Source = {
  row: ObjectiveRow;
  links: ObjectiveLink[];
  reviews: ObjectiveReview[];
};
const sources = new Map<string, Source>();
export const storeError = writable('');
export const objectivesReady = writable(false);

function indicatorOf(row: ObjectiveRow): Indicator | null {
  const first = row.indicators?.[0];
  if (!first) return null;
  return first.unit
    ? {
        kind: 'quantitativo',
        unit: first.unit,
        start: first.start ?? null,
        target: first.target ?? null,
      }
    : { kind: 'qualitativo' };
}

function toView(source: Source): Objective {
  const { row, links, reviews } = source;
  return {
    id: row.id,
    name: row.name,
    status: row.status === 'deixado' ? 'encerrado' : (row.status as never),
    horizon: row.kind ?? null,
    areaId: row.areaId ?? null,
    reason: row.why ?? '',
    expected: row.outcome ?? '',
    criterion: row.successCheck ?? '',
    deadline: row.targetDate ?? null,
    indicator: indicatorOf(row),
    projectIds: links
      .filter((link) => link.kind === 'project')
      .map((link) => link.targetId as number),
    routineIds: links
      .filter((link) => link.kind === 'routine')
      .map((link) => link.targetId as string),
    taskIds: links
      .filter((link) => link.kind === 'task')
      .map((link) => link.targetId as number),
    entries: [...reviews]
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.recordedAt.localeCompare(b.recordedAt),
      )
      .map((review) => ({
        id: review.id,
        date: review.date,
        assessment: review.assessment,
        value: review.value ?? null,
        note: review.note ?? '',
        adjustment: review.adjustment ?? '',
      })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Objetivos não arquivados, no formato das telas. */
export const objectives = readable<Objective[]>([], (set) => {
  const subscription = liveQuery(objectivesSnapshot).subscribe({
    next: (snapshot) => {
      sources.clear();
      for (const row of snapshot.objectives)
        sources.set(row.id, {
          row,
          links: snapshot.links.filter((link) => link.objectiveId === row.id),
          reviews: snapshot.reviews.filter(
            (review) => review.objectiveId === row.id,
          ),
        });
      set(
        [...sources.values()]
          .filter((source) => source.row.status !== 'arquivado')
          .sort((a, b) => a.row.createdAt.localeCompare(b.row.createdAt))
          .map(toView),
      );
      objectivesReady.set(true);
    },
    error: () =>
      storeError.set(
        'Não foi possível ler os objetivos. Seus outros dados continuam disponíveis.',
      ),
  });
  return () => subscription.unsubscribe();
});

function toInput(view: Objective, row?: ObjectiveRow): ObjectiveInput {
  const existing = row?.indicators?.[0];
  const indicator = view.indicator;
  return {
    name: view.name,
    kind: view.horizon ?? null,
    areaId: view.areaId ?? null,
    why: view.reason ?? '',
    outcome: view.expected ?? '',
    successCheck: view.criterion ?? '',
    targetDate: view.deadline || null,
    indicators: !indicator
      ? []
      : [
          {
            ...(existing ?? {}),
            id: existing?.id ?? 'principal',
            name:
              existing?.name ??
              (indicator.kind === 'quantitativo' ? 'Medida' : 'Avaliação'),
            ...(indicator.kind === 'quantitativo'
              ? {
                  unit: indicator.unit,
                  start: indicator.start ?? null,
                  target: indicator.target ?? null,
                }
              : { unit: undefined, start: null, target: null }),
          },
        ],
  };
}

function reviewInput(entry: ObjectiveEntry, row: ObjectiveRow): ReviewInput {
  const value = entry.value ?? null;
  return {
    date: entry.date,
    assessment: entry.assessment,
    indicatorId: value == null ? null : (row.indicators?.[0]?.id ?? null),
    value,
    note: entry.note ?? '',
    adjustment: entry.adjustment ?? '',
  };
}

const message = (cause: unknown) =>
  cause instanceof Error
    ? cause.message
    : 'Não foi possível guardar. Nada foi alterado.';

/** Cria e devolve o id gravado, ou null se não gravou (erro em storeError). */
export async function saveObjective(objective: Objective) {
  try {
    const id = await storeObjective(toInput(objective), {
      requestId: `criar:${objective.id}`,
    });
    for (const projectId of objective.projectIds)
      await linkObjective(id, 'project', projectId);
    for (const routineId of objective.routineIds)
      await linkObjective(id, 'routine', routineId);
    for (const taskId of objective.taskIds)
      await linkObjective(id, 'task', taskId);
    storeError.set('');
    return id;
  } catch (cause) {
    storeError.set(message(cause));
    return null;
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const FIELDS = [
  'name',
  'horizon',
  'areaId',
  'reason',
  'expected',
  'criterion',
  'deadline',
  'indicator',
] as const;
const revisionOf = async (id: string) =>
  (await db.objectives.get(id))?.revision ?? -1;

/**
 * Aplica a mudança feita na forma das telas, comparando com o que a tela viu.
 * A primeira gravação usa a revisão vista (detecta outra aba); as seguintes,
 * do mesmo gesto, relêem a revisão. Devolve false e preenche storeError em erro.
 */
export async function updateObjective(
  id: string,
  change: (objective: Objective) => Objective,
) {
  const current = get(objectives).find((row) => row.id === id);
  const source = sources.get(id);
  if (!current || !source) {
    storeError.set('O objetivo não está mais disponível.');
    return false;
  }
  const next = change(structuredClone(current));
  let seen: number | null = source.row.revision;
  const revision = async () => {
    const value = seen ?? (await revisionOf(id));
    seen = null;
    return value;
  };
  try {
    if (FIELDS.some((key) => !same(current[key], next[key])))
      await storeObjective(toInput(next, source.row), {
        id,
        expectedRevision: await revision(),
      });
    if (next.status !== current.status)
      await setObjectiveStatus(
        id,
        next.status === 'encerrado' ? 'deixado' : next.status,
        await revision(),
      );
    for (const projectId of next.projectIds)
      if (!current.projectIds.includes(projectId))
        await linkObjective(id, 'project', projectId);
    for (const projectId of current.projectIds)
      if (!next.projectIds.includes(projectId))
        await unlinkObjective('project', projectId);
    for (const routineId of next.routineIds)
      if (!current.routineIds.includes(routineId))
        await linkObjective(id, 'routine', routineId);
    for (const routineId of current.routineIds)
      if (!next.routineIds.includes(routineId))
        await unlinkObjective('routine', routineId);
    for (const taskId of next.taskIds)
      if (!current.taskIds.includes(taskId))
        await linkObjective(id, 'task', taskId);
    for (const taskId of current.taskIds)
      if (!next.taskIds.includes(taskId)) await unlinkObjective('task', taskId);
    const row = (await db.objectives.get(id)) ?? source.row;
    for (const entry of next.entries) {
      const before = source.reviews.find((review) => review.id === entry.id);
      if (!before)
        await addObjectiveReview(id, reviewInput(entry, row), entry.id);
      else {
        const previous = current.entries.find((item) => item.id === entry.id);
        if (!same(previous, entry))
          await updateObjectiveReview(
            entry.id,
            reviewInput(entry, row),
            before.revision,
          );
      }
    }
    for (const review of source.reviews)
      if (!next.entries.some((entry) => entry.id === review.id))
        await deleteObjectiveReview(review.id, review.revision);
    storeError.set('');
    return true;
  } catch (cause) {
    storeError.set(message(cause));
    return false;
  }
}

export async function deleteObjective(id: string) {
  const source = sources.get(id);
  if (!source) return false;
  try {
    await removeObjective(id, source.row.revision);
    storeError.set('');
    return true;
  } catch (cause) {
    storeError.set(message(cause));
    return false;
  }
}

/** Vincula um projeto, rotina ou missão avulsa; um item serve a um objetivo por vez. */
export async function linkTarget(
  objectiveId: string,
  kind: 'project' | 'routine' | 'task',
  targetId: number | string,
) {
  try {
    await linkObjective(objectiveId, kind, targetId);
    storeError.set('');
    return true;
  } catch (cause) {
    storeError.set(message(cause));
    return false;
  }
}
