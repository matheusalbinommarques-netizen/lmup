// Validação das tabelas de objetivos no backup formato 5 (§8.2.1 e §8.2.2).
// Recusa o que é estrutural; aceita, sem reparar, vínculo para alvo que não
// existe mais e objetivo cuja área sumiu (como o PRD-090) e os conta no aviso.
// A versão de schema 6 abre o banco 7 e não conhece objetivos: pode apagar a
// área ou o item de um objetivo sem atualizar o vínculo.
import { eachRow, refuseBackup } from './backupErrors';
import { calendarDate } from './calendar';
import {
  ASSESSMENTS,
  INDICATOR_DIRECTIONS,
  LINK_KINDS,
  OBJECTIVE_INDICATOR_LIMIT,
  OBJECTIVE_KINDS,
  OBJECTIVE_STATUSES,
  OBJECTIVE_TEXT_LIMIT,
} from './objectiveTypes';

type Row = Record<string, any>;
const BACKUP_NAME_LIMIT = 1000;

const fail: (message: string) => never = refuseBackup;
function requireThat(condition: unknown, message: string) {
  if (!condition) fail(message);
}
const isText = (value: unknown, max: number) =>
  typeof value === 'string' && value.length <= max;
const optionalText = (value: unknown) =>
  value == null || isText(value, OBJECTIVE_TEXT_LIMIT);
const isDate = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
function isCalendar(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    return calendarDate(value) === value;
  } catch {
    return false;
  }
}
const optionalNumber = (value: unknown) =>
  value == null || (typeof value === 'number' && Number.isFinite(value));

export function validateObjectivesBackup(lists: Record<string, Row[]>) {
  const objectiveIds = new Set<string>();
  for (const row of eachRow('objectives', lists.objectives)) {
    requireThat(
      isText(row.name, BACKUP_NAME_LIMIT) && row.name.trim(),
      'objetivo sem nome válido.',
    );
    requireThat(
      (OBJECTIVE_STATUSES as readonly string[]).includes(row.status),
      'estado de objetivo inválido.',
    );
    requireThat(
      row.kind == null ||
        (OBJECTIVE_KINDS as readonly string[]).includes(row.kind),
      'tipo de objetivo inválido.',
    );
    requireThat(
      row.areaId == null || Number.isSafeInteger(row.areaId),
      'área de objetivo inválida.',
    );
    requireThat(
      optionalText(row.why) &&
        optionalText(row.outcome) &&
        optionalText(row.successCheck),
      'texto de objetivo inválido.',
    );
    requireThat(
      row.targetDate == null || isCalendar(row.targetDate),
      'data-alvo de objetivo inválida.',
    );
    const indicators = row.indicators ?? [];
    requireThat(
      Array.isArray(indicators) &&
        indicators.length <= OBJECTIVE_INDICATOR_LIMIT &&
        indicators.every(
          (item: Row) =>
            item &&
            isText(item.id, 120) &&
            item.id &&
            isText(item.name, BACKUP_NAME_LIMIT) &&
            item.name.trim() &&
            (item.unit == null || isText(item.unit, 40)) &&
            optionalNumber(item.start) &&
            optionalNumber(item.target) &&
            (item.direction == null ||
              (INDICATOR_DIRECTIONS as readonly string[]).includes(
                item.direction,
              )),
        ) &&
        new Set(indicators.map((item: Row) => item.id)).size ===
          indicators.length,
      'indicadores de objetivo inválidos.',
    );
    requireThat(
      (row.status === 'arquivado') === isDate(row.archivedAt),
      'arquivamento de objetivo inconsistente.',
    );
    requireThat(
      row.archivedFrom == null ||
        (row.status === 'arquivado' &&
          OBJECTIVE_STATUSES.filter((value) => value !== 'arquivado').includes(
            row.archivedFrom,
          )),
      'estado anterior ao arquivo inválido.',
    );
    requireThat(
      Number.isSafeInteger(row.revision) && row.revision >= 1,
      'revisão de objetivo inválida.',
    );
    requireThat(
      isDate(row.createdAt) && isDate(row.updatedAt),
      'datas de objetivo inválidas.',
    );
    objectiveIds.add(row.id);
  }
  const targets = new Set<string>();
  for (const link of eachRow('objectiveLinks', lists.objectiveLinks)) {
    requireThat(
      objectiveIds.has(link.objectiveId),
      'vínculo para objetivo inexistente.',
    );
    requireThat(
      (LINK_KINDS as readonly string[]).includes(link.kind),
      'tipo de vínculo desconhecido.',
    );
    requireThat(
      link.kind === 'routine'
        ? isText(link.targetId, 120) && link.targetId
        : Number.isSafeInteger(link.targetId) && link.targetId >= 1,
      'alvo de vínculo inválido.',
    );
    const key = `${link.kind}:${link.targetId}`;
    requireThat(!targets.has(key), 'dois vínculos para o mesmo item.');
    targets.add(key);
    requireThat(isDate(link.createdAt), 'data de vínculo inválida.');
  }
  for (const review of eachRow('objectiveReviews', lists.objectiveReviews)) {
    requireThat(
      objectiveIds.has(review.objectiveId),
      'avaliação de objetivo inexistente.',
    );
    requireThat(isCalendar(review.date), 'data de avaliação inválida.');
    requireThat(
      review.assessment === null ||
        (ASSESSMENTS as readonly string[]).includes(review.assessment),
      'avaliação inválida.',
    );
    requireThat(
      (review.indicatorId == null || isText(review.indicatorId, 120)) &&
        optionalNumber(review.value) &&
        optionalText(review.note) &&
        optionalText(review.adjustment),
      'conteúdo de avaliação inválido.',
    );
    requireThat(
      isDate(review.recordedAt) &&
        Number.isSafeInteger(review.revision) &&
        review.revision >= 1,
      'registro de avaliação inválido.',
    );
  }
}

/** Objetivos cuja área não está no backup: aceitos como estão, contados no aviso. */
export function objectivesWithMissingArea(data: Record<string, unknown>) {
  const areas = new Set(((data.areas as Row[]) ?? []).map((row) => row.id));
  return ((data.objectives as Row[]) ?? []).filter(
    (row) => row.areaId != null && row.areaId !== 0 && !areas.has(row.areaId),
  ).length;
}

/** Vínculos cujo alvo não está no backup: aceitos como estão, contados no aviso. */
export function orphanObjectiveLinks(data: Record<string, unknown>) {
  const ids = (name: string) =>
    new Set(((data[name] as Row[]) ?? []).map((row) => row.id));
  const present = {
    project: ids('projects'),
    routine: ids('routines'),
    task: ids('tasks'),
  } as Record<string, Set<unknown>>;
  return ((data.objectiveLinks as Row[]) ?? []).filter(
    (link) => !present[link.kind]?.has(link.targetId),
  ).length;
}
