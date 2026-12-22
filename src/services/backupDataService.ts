import { eachRow, refuseBackup } from './backupErrors';
import { validateCampSettlement } from '$lib/camp/cinematic/settlementState';
import { validateCampPreview } from '$lib/camp/cinematic/state';
import {
  mergePersonalDeletions,
  redactPersonalTasks,
  validPersonalDeletions,
} from './personalTaskDeletion';
import {
  closeSessionRecord,
  settleCompletedSessions,
} from './sessionLifecycle';
import { validateWorld } from '$lib/world/worldState';
import { validateCampState } from '$lib/camp/campState';
import { isTaskIconKey } from '$lib/content/visualAssets';
import {
  isWeekdayKind,
  validateMissedPolicy,
  validateRecurrence,
} from './recurrence';
import {
  db,
  LEGACY_STORES,
  type Profile,
  type Task,
  type HeroProject,
  type ActivityEvent,
  type RecoverySnapshot,
} from './db';
import { createDefaultProfile, initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { calendarDate } from './calendar';
import { isInvestmentGoal } from './investmentGoal';
import { validateLifeWheel } from './lifeWheelService';
import { validateWeeklyReview } from './weeklyReview';
import { validateStrategicReview } from './strategicReview';
import { isGameLayer } from './gameLayer';
import { isDayHours, isFirstUseState } from './firstUse';
import { isDayCapacity } from './capacity';
import { isDomainKey } from '$lib/content/domains';
import { MATERIALS, materialsFromReceipts } from './resourceLedger';
import { BUILDINGS, validateCampBuildings } from '$lib/camp/buildings';
import { effortDefinition, type Effort } from './effort';
import {
  validateProductivityBackup,
  invalidPlanning,
  PRODUCTIVITY_TABLES,
} from './productivityBackup';
import { objectiveReceipt } from './objectiveReceipts';
import type { ProductivityAudit } from './productivityTypes';
import { OBJECTIVE_TABLES } from './objectiveTypes';
import {
  objectivesWithMissingArea,
  orphanObjectiveLinks,
  validateObjectivesBackup,
} from './objectiveBackup';

export const BACKUP_LIMIT = 64 * 1024 * 1024;
const tableNames = [
  ...Object.keys(LEGACY_STORES),
  'activityEvents',
  ...PRODUCTIVITY_TABLES,
  ...OBJECTIVE_TABLES,
];
const stringIds = [
  'activityEvents',
  ...PRODUCTIVITY_TABLES,
  ...OBJECTIVE_TABLES,
];
/** Formato atual: 5 traz as tabelas de objetivos (schema 7). */
export const BACKUP_FORMAT = 5;
type Row = Record<string, any>;
export interface JourneyBackup {
  meta: { app: 'Level Me Up!'; formatVersion: number; exportedAt: string };
  data: { profile: Profile | null; [name: string]: unknown };
}

const fail: (message: string) => never = refuseBackup;
function calendar(value: unknown, label: string) {
  if (value == null) return;
  if (typeof value !== 'string' && !(value instanceof Date))
    fail(`${label} inválida.`);
  try {
    calendarDate(value as string | Date);
  } catch {
    fail(`${label} inválida.`);
  }
}
function object(value: unknown, label: string): Row {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    fail(`${label} precisa ser um objeto.`);
  return value as Row;
}
function integer(
  value: unknown,
  label: string,
  min = 0,
): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < min)
    fail(`${label} precisa ser um inteiro válido.`);
}
export const MAX_BACKUP_TITLE = 1000;
export const REGISTERED_TITLE_LIMIT = 160;
function text(
  value: unknown,
  label: string,
  max?: number,
): asserts value is string {
  if (typeof value !== 'string' || !value.trim())
    fail(`${label} está ausente.`);
  if (max !== undefined && value.length > max)
    fail(`${label} excede o limite de ${max} caracteres.`);
}
function date(value: unknown, label: string, optional = false) {
  if (optional && (value == null || value === '')) return;
  if (
    !(typeof value === 'string' || value instanceof Date) ||
    Number.isNaN(new Date(value).getTime())
  )
    fail(`${label} tem data inválida.`);
}
function safeTree(value: unknown, depth = 0) {
  if (depth > 40) fail('estrutura excessivamente profunda.');
  if (!value || typeof value !== 'object' || value instanceof Date) return;
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key))
      fail('contém uma chave reservada.');
    safeTree(child, depth + 1);
  }
}
function rows(value: unknown, label: string): Row[] {
  if (!Array.isArray(value)) fail(`${label} precisa ser uma lista.`);
  const seen = new Set();
  return value.map((entry) => {
    const row = object(entry, label);
    if (stringIds.includes(label)) text(row.id, `${label}.id`);
    else integer(row.id, `${label}.id`, 1);
    if (seen.has(row.id)) fail(`${label} tem IDs duplicados.`);
    seen.add(row.id);
    return row;
  });
}

/**
 * Cópia bruta (PRD-090, rawExport.ts) lida como backup: as tabelas do
 * backup saem dela como estão; o resto (cópias locais de recuperação) fica
 * de fora. A validação é a mesma de um backup comum.
 */
function fromRawCopy(input: unknown): unknown {
  if (
    !input ||
    typeof input !== 'object' ||
    (input as { format?: unknown }).format !== 'lmup-copia-bruta'
  )
    return input;
  const raw = input as {
    schema?: unknown;
    exportedAt?: unknown;
    tables?: unknown;
  };
  if (!Number.isSafeInteger(raw.schema) || (raw.schema as number) > db.verno)
    fail('cópia bruta de uma versão mais nova do app.');
  const tables = object(raw.tables, 'tabelas da cópia bruta');
  const profiles = tables.profile ?? [];
  if (!Array.isArray(profiles) || profiles.length > 1)
    fail('perfil da cópia bruta inválido.');
  return {
    meta: {
      app: 'Level Me Up!',
      formatVersion: BACKUP_FORMAT,
      exportedAt: raw.exportedAt,
    },
    data: {
      ...Object.fromEntries(
        tableNames
          .filter((name) => name !== 'profile')
          .map((name) => [name, tables[name] ?? []]),
      ),
      profile: profiles[0] ?? null,
    },
  };
}

export function validateBackup(input: unknown): JourneyBackup {
  safeTree(input);
  input = fromRawCopy(input);
  const envelope = object(input, 'arquivo');
  const meta = object(envelope.meta, 'meta');
  if (
    meta.app !== 'Level Me Up!' ||
    ![1, 2, 3, 4, 5].includes(meta.formatVersion)
  )
    fail(
      'aplicativo ou versão não reconhecidos. Se o arquivo veio de uma versão mais nova, atualize o app antes de importar.',
    );
  date(meta.exportedAt, 'meta.exportedAt');
  const data = object(envelope.data, 'data');
  if (!Object.hasOwn(data, 'profile')) fail('perfil ausente.');
  const lists: Record<string, Row[]> = {};
  const required = ['areas', 'tasks', 'companions', 'xpLogs'];
  for (const name of tableNames.filter((key) => key !== 'profile')) {
    const needed =
      required.includes(name) ||
      meta.formatVersion >=
        ((OBJECTIVE_TABLES as readonly string[]).includes(name)
          ? 5
          : PRODUCTIVITY_TABLES.includes(name)
            ? 4
            : 3);
    lists[name] = rows(data[name] ?? (needed ? undefined : []), name);
  }
  const profile = data.profile == null ? null : object(data.profile, 'profile');
  if (profile) {
    if (profile.campSettlement != null) {
      validateCampSettlement(profile.campSettlement);
      const init = lists.productivityAudit.find(
        (row) => row.id === 'camp-settlement:init',
      );
      const built = lists.productivityAudit.find(
        (row) => row.id === 'camp-settlement:built',
      );
      if (!init || profile.campSettlement.residenceBuilt !== !!built)
        fail('acampamento cinematográfico sem recibos compatíveis.');
      if (
        built &&
        (!built.after ||
          !['legacy', 'purchase'].includes(built.after.source) ||
          built.after.cost !== (built.after.source === 'purchase' ? 50 : 0))
      )
        fail('recibo de construção inválido.');
    }
    if (profile.campPreview != null) {
      validateCampPreview(profile.campPreview);
      if (
        !lists.productivityAudit.some(
          (row) => row.id === 'camp-preview:provision',
        ) ||
        (profile.campPreview.residenceBuilt &&
          !lists.productivityAudit.some(
            (row) => row.id === 'camp-preview:residence:built',
          ))
      )
        fail('demonstração sem recibos de provisão ou construção.');
    }
    if (
      profile.generalAreaIconKey != null &&
      !isTaskIconKey(profile.generalAreaIconKey)
    )
      fail('ícone de Geral inválido.');
    if (
      profile.personalTaskDeletions !== undefined &&
      !validPersonalDeletions(profile.personalTaskDeletions)
    )
      fail('registro de exclusões pessoais inválido.');
    {
      // Wave E: each level built needs its paid receipt, and vice versa.
      if (profile.campBuildings !== undefined)
        validateCampBuildings(profile.campBuildings);
      for (const def of BUILDINGS) {
        const level = profile.campBuildings?.[def.id]?.level ?? 0;
        const paid = lists.productivityAudit
          .filter((row) => row.id.startsWith(`camp-building:${def.id}:`))
          .map((row) => Number(row.id.split(':')[2]))
          .sort((a, b) => a - b);
        if (
          paid.length !== level ||
          paid.some((value, index) => value !== index + 1)
        )
          fail('construções diferem dos recibos.');
      }
    }
    for (const field of ['materials', 'materialDebt'] as const) {
      const value = profile[field];
      if (value === undefined) continue;
      const row = object(value, `profile.${field}`);
      if (
        !Object.keys(row).every((key) =>
          (MATERIALS as readonly string[]).includes(key),
        )
      )
        fail('materiais inválidos.');
      for (const key of MATERIALS)
        integer(row[key] ?? 0, `profile.${field}.${key}`);
    }
    {
      const implied = materialsFromReceipts(lists.productivityAudit);
      for (const key of MATERIALS)
        if (
          (profile.materials?.[key] ?? 0) -
            (profile.materialDebt?.[key] ?? 0) !==
          implied[key]
        )
          fail('materiais diferem dos recibos.');
    }
    if (profile.lifeWheel !== undefined) validateLifeWheel(profile.lifeWheel);
    if (profile.weeklyReview !== undefined)
      validateWeeklyReview(profile.weeklyReview);
    if (profile.strategicReview !== undefined)
      validateStrategicReview(profile.strategicReview);
    if (profile.gameLayer !== undefined && !isGameLayer(profile.gameLayer))
      fail('camada de jogo inválida.');
    if (profile.firstUse !== undefined && !isFirstUseState(profile.firstUse))
      fail('primeiro uso inválido.');
    if (profile.dayHours !== undefined && !isDayHours(profile.dayHours))
      fail('horários do dia inválidos.');
    if (
      profile.dayCapacity !== undefined &&
      !isDayCapacity(profile.dayCapacity)
    )
      fail('tempo disponível inválido.');
    if (
      profile.generalAreaDomain != null &&
      !isDomainKey(profile.generalAreaDomain)
    )
      fail('domínio de Geral inválido.');
    if (
      profile.investmentGoal !== undefined &&
      !isInvestmentGoal(profile.investmentGoal)
    )
      fail('objetivo de investimento inválido.');
    if (profile.world != null) validateWorld(profile.world);
    if (profile.camp != null) {
      validateCampState(profile.camp);
      if (
        !lists.productivityAudit.some(
          (row) => row.id === `camp:${profile.camp.worldId}:init`,
        )
      )
        fail('acampamento sem registro de provisão.');
    }
    if (profile.id !== 1) fail('o perfil deve ter ID 1.');
    text(profile.name, 'profile.name');
    for (const field of [
      'level',
      'xpCurrent',
      'xpNext',
      'totalXpEarned',
      'gold',
      'currentStreak',
    ])
      integer(profile[field], `profile.${field}`);
    if (profile.level < 1 || profile.level > 30)
      fail('nível do perfil fora da progressão suportada.');
    if (profile.food != null) integer(profile.food, 'profile.food');
    if (profile.avatarUrl != null && typeof profile.avatarUrl !== 'string')
      fail('avatar inválido.');
    if (profile.rpgPilot != null) {
      const pilot = object(profile.rpgPilot, 'profile.rpgPilot');
      integer(pilot.scene, 'profile.rpgPilot.scene');
      if (pilot.scene > 6) fail('cena do piloto inválida.');
      if (pilot.choice != null && !['help', 'follow'].includes(pilot.choice))
        fail('escolha do piloto inválida.');
      if (pilot.scene === 6 && !pilot.choice)
        fail('piloto concluído sem decisão.');
      if (pilot.chapterOneEndXp != null)
        integer(pilot.chapterOneEndXp, 'profile.rpgPilot.chapterOneEndXp');
      if (
        pilot.chapterTwoUnlocked != null &&
        typeof pilot.chapterTwoUnlocked !== 'boolean'
      )
        fail('desbloqueio de capítulo inválido.');
      if (pilot.chapterTwoScene != null) {
        integer(pilot.chapterTwoScene, 'profile.rpgPilot.chapterTwoScene');
        if (pilot.chapterTwoScene > 3) fail('cena do capítulo 2 inválida.');
        if (!pilot.chapterTwoUnlocked)
          fail('capítulo 2 avançado sem desbloqueio.');
      }
      if (pilot.chapterTwoUnlocked && pilot.chapterOneEndXp == null)
        fail('capítulo 2 sem marco de XP.');
    }
    date(profile.lastCompletionDate, 'profile.lastCompletionDate', true);
    if (profile.ecoGoldClaimedUpToStage != null) {
      integer(
        profile.ecoGoldClaimedUpToStage,
        'profile.ecoGoldClaimedUpToStage',
        1,
      );
      if (profile.ecoGoldClaimedUpToStage > 4) fail('estágio inválido.');
    }
    if (
      profile.activeCompanionId != null &&
      ![1, 2, 3, 4, ...lists.companions.map((row) => row.id)].includes(
        profile.activeCompanionId,
      )
    )
      fail('companheiro ativo não encontrado.');
  }
  for (const area of eachRow('areas', lists.areas)) {
    text(area.nome, 'areas.nome', MAX_BACKUP_TITLE);
    if (area.descricao != null && typeof area.descricao !== 'string')
      fail('descrição de área inválida.');
    if (area.iconKey != null && !isTaskIconKey(area.iconKey))
      fail('ícone de área inválido.');
    if (area.iconConflict != null && typeof area.iconConflict !== 'boolean')
      fail('indicação de ícones conflitantes inválida.');
    if (area.domain != null && !isDomainKey(area.domain))
      fail('domínio de área inválido.');
  }
  const areaIds = new Set([0, ...lists.areas.map((row) => row.id)]);
  const projectIds = new Set(lists.projects.map((row) => row.id));
  for (const task of eachRow('tasks', lists.tasks)) {
    if (task.iconKey != null && !isTaskIconKey(task.iconKey))
      fail('ícone de missão inválido.');
    text(task.title, 'tasks.title', MAX_BACKUP_TITLE);
    if (task.recurrence != null) {
      try {
        validateRecurrence(task.recurrence);
      } catch {
        fail('recorrência inválida.');
      }
      if (task.reviewEnabled)
        fail('uma missão não pode misturar rotina e revisão espaçada.');
    }
    try {
      validateMissedPolicy(task.missedPolicy, task.recurrence);
    } catch {
      fail('regra da ocorrência não feita inválida.');
    }
    for (const key of [
      'occurrenceSession',
      'lastOccurrenceDate',
      'skippedDate',
    ])
      calendar(task[key], `tasks.${key}`);
    integer(task.xp, 'tasks.xp', 1);
    date(task.createdAt, 'tasks.createdAt');
    if (
      task.source !== undefined &&
      !['personal', 'story'].includes(task.source)
    )
      fail('origem de missão inválida.');
    if (!['common', 'rare', 'epic', 'legendary'].includes(task.rarity))
      fail('raridade de missão inválida.');
    if (
      task.status != null &&
      !['available', 'todo', 'completed'].includes(task.status)
    )
      fail('status de missão inválido.');
    if (task.areaId != null && !areaIds.has(task.areaId))
      fail('missão referencia área inexistente.');
    if (task.projectId != null && !projectIds.has(task.projectId))
      fail('missão referencia projeto inexistente.');
    for (const key of ['completed', 'archived', 'reviewEnabled'])
      if (task[key] != null && typeof task[key] !== 'boolean')
        fail(`tasks.${key} inválido.`);
    if (task.description != null && typeof task.description !== 'string')
      fail('descrição de missão inválida.');
    if (
      task.subtasks != null &&
      (!Array.isArray(task.subtasks) ||
        task.subtasks.some((step: unknown) => typeof step !== 'string'))
    )
      fail('passos inválidos.');
    if (task.completionRevision != null)
      integer(task.completionRevision, 'tasks.completionRevision');
    if (task.notesRevision != null)
      integer(task.notesRevision, 'tasks.notesRevision');
    if (task.definitionRevision != null)
      integer(task.definitionRevision, 'tasks.definitionRevision');
    for (const key of ['reviewDueDate', 'lastReviewDate'])
      calendar(task[key], `tasks.${key}`);
    if (task.effort != null) {
      if (!['micro', 'small', 'medium', 'large', 'deep'].includes(task.effort))
        fail('esforço inválido.');
      const definition = effortDefinition(task.effort as Effort);
      if (task.xp !== definition.xp || task.rarity !== definition.rarity)
        fail('esforço e recompensa não correspondem.');
    }
    if (task.projectStageId != null) {
      const project = lists.projects.find((item) => item.id === task.projectId);
      if (
        !Array.isArray(project?.stages) ||
        !project.stages.some((stage: Row) => stage.id === task.projectStageId)
      )
        fail('etapa de projeto inexistente.');
    }
    if (
      task.executionNotes != null &&
      (typeof task.executionNotes !== 'string' ||
        task.executionNotes.length > 20000)
    )
      fail('notas de execução inválidas.');
    if (
      task.executionState != null &&
      !['idle', 'active', 'paused'].includes(task.executionState)
    )
      fail('estado de execução inválido.');
    if (task.pinned != null && typeof task.pinned !== 'boolean')
      fail('destaque inválido.');
    if (
      task.plannedDate != null &&
      (typeof task.plannedDate !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(task.plannedDate))
    )
      fail('data do plano inválida.');
    if (
      task.someday != null &&
      (typeof task.someday !== 'boolean' ||
        (task.someday && (task.plannedDate != null || task.recurrence != null)))
    )
      fail('marcação "algum dia" inválida.');
    if (
      task.creationKey != null &&
      (typeof task.creationKey !== 'string' ||
        !task.creationKey ||
        task.creationKey.length > 100)
    )
      fail('identificador de criação inválido.');
    if (
      task.reviewSession != null &&
      (typeof task.reviewSession !== 'string' ||
        task.reviewSession.length > 160)
    )
      fail('identificador de sessão inválido.');
    if (
      task.completedSubtasks != null &&
      (!Array.isArray(task.completedSubtasks) ||
        task.completedSubtasks.some(
          (index: unknown) =>
            !Number.isSafeInteger(index) ||
            (index as number) < 0 ||
            (index as number) >= (task.subtasks?.length ?? 0),
        ))
    )
      fail('progresso de passos inválido.');
    if (task.reviewIntervalDays != null)
      integer(task.reviewIntervalDays, 'tasks.reviewIntervalDays', 1);
    // §8.4: marca do encerramento por resultado, só em missão arquivada.
    if (
      task.archivedByClosure != null &&
      (task.archived !== true ||
        typeof task.archivedByClosure !== 'string' ||
        !/^\d+:\d+$/.test(task.archivedByClosure) ||
        task.archivedByClosure.split(':')[0] !== String(task.projectId))
    )
      fail('marca de encerramento de projeto inválida.');
    if (task.waiting != null) {
      const waiting = object(task.waiting, 'espera');
      text(waiting.for, 'tasks.waiting', 160);
      calendar(waiting.until, 'tasks.waiting.until');
    }
    for (const key of ['completedAt', 'updatedAt', 'reviewStartedAt'])
      date(task[key], `tasks.${key}`, true);
  }
  for (const project of eachRow('projects', lists.projects)) {
    text(project.name, 'projects.name', MAX_BACKUP_TITLE);
    date(project.createdAt, 'projects.createdAt');
    if (
      ![
        'planejando',
        'em_andamento',
        'concluido',
        'pausado',
        'arquivado',
      ].includes(project.status)
    )
      fail('status de projeto inválido.');
    date(project.targetDate, 'projects.targetDate', true);
    calendar(project.targetDate, 'projects.targetDate');
    if (project.areaId != null && !areaIds.has(project.areaId))
      fail('área de projeto inexistente.');
    if (project.revision != null)
      integer(project.revision, 'projects.revision');
    if (project.rewardPolicy != null && project.rewardPolicy !== 'effort-v1')
      fail('política de projeto desconhecida.');
    if (
      project.creationKey != null &&
      (typeof project.creationKey !== 'string' ||
        !project.creationKey ||
        project.creationKey.length > 100)
    )
      fail('identificador de projeto inválido.');
    if (project.stages != null) {
      if (!Array.isArray(project.stages) || project.stages.length > 50)
        fail('etapas inválidas.');
      const ids = new Set();
      for (const raw of project.stages) {
        const stage = object(raw, 'etapa');
        text(stage.id, 'etapa.id');
        text(stage.title, 'etapa.title', MAX_BACKUP_TITLE);
        if (ids.has(stage.id)) fail('etapas duplicadas.');
        ids.add(stage.id);
      }
    }
    if (
      project.rewardGranted != null &&
      typeof project.rewardGranted !== 'boolean'
    )
      fail('recompensa de projeto inválida.');
    if (project.rewardRevision != null)
      integer(project.rewardRevision, 'projects.rewardRevision');
    if (
      project.closure != null &&
      !['auto', 'result'].includes(project.closure)
    )
      fail('encerramento de projeto inválido.');
    date(project.closedAt, 'projects.closedAt', true);
    // Ordem e estimativa da pessoa (lote 4A), opcionais.
    if (project.rank != null) integer(project.rank, 'projects.rank', 1);
    if (project.effortLeft != null) {
      const estimate = object(project.effortLeft, 'estimativa do projeto');
      integer(estimate.extra, 'projects.effortLeft', 1);
      date(estimate.at, 'projects.effortLeft.at');
    }
    // Ciclo de vida (lote 4B), opcional. Etapa ou missão que não existe mais é
    // aceita: uma versão anterior pode tê-la removido sem conhecer o campo.
    const note = (value: unknown, limit: number, name: string) => {
      if (value != null && (typeof value !== 'string' || value.length > limit))
        fail(`${name} inválido.`);
    };
    if (project.milestones != null)
      for (const raw of Object.values(
        object(project.milestones, 'marcos do projeto'),
      )) {
        const milestone = object(raw, 'marco');
        calendar(milestone.date, 'projects.milestones.date');
        note(milestone.deliverable, 200, 'marco do projeto');
      }
    if (project.pause != null) {
      const pause = object(project.pause, 'pausa do projeto');
      date(pause.at, 'projects.pause.at');
      calendar(pause.resumeOn, 'projects.pause.resumeOn');
      if (!Array.isArray(pause.moved)) fail('pausa do projeto inválida.');
      for (const raw of pause.moved as unknown[]) {
        const move = object(raw, 'atividade pausada');
        integer(move.taskId, 'projects.pause.taskId', 1);
        calendar(move.day, 'projects.pause.day');
        if (!move.day || !['inbox', 'someday'].includes(move.to as string))
          fail('atividade pausada inválida.');
      }
      if (
        pause.routines != null &&
        (!Array.isArray(pause.routines) ||
          pause.routines.some((id: unknown) => typeof id !== 'string'))
      )
        fail('rotinas pausadas inválidas.');
    }
    if (project.outcome != null) {
      const outcome = object(project.outcome, 'resultado do projeto');
      if (!['result', 'dropped'].includes(outcome.kind as string))
        fail('resultado do projeto inválido.');
      date(outcome.at, 'projects.outcome.at');
      for (const key of ['result', 'learned', 'reason'])
        note(outcome[key], 2000, 'resultado do projeto');
    }
  }
  for (const pet of eachRow('companions', lists.companions)) {
    text(pet.name, 'companions.name');
    if (pet.careHistory != null) {
      if (!Array.isArray(pet.careHistory) || pet.careHistory.length > 10000)
        fail('histórico de cuidado inválido.');
      const ids = new Set();
      let invested = 0;
      for (const raw of pet.careHistory) {
        const entry = object(raw, 'cuidado');
        text(entry.id, 'cuidado.id');
        date(entry.occurredAt, 'cuidado.data');
        integer(entry.amount, 'cuidado.comida', 1);
        if (
          ids.has(entry.id) ||
          ![1, 2, 3].includes(entry.fromStage) ||
          ![1, 2, 3].includes(entry.toStage) ||
          entry.toStage < entry.fromStage
        )
          fail('recibo de cuidado inválido.');
        ids.add(entry.id);
        invested += entry.amount;
      }
      if (invested > (pet.foodInvested ?? 0))
        fail('histórico excede investimento do companheiro.');
    }
    if (pet.foodInvested != null)
      integer(pet.foodInvested, 'companions.foodInvested');
    if (pet.evolutionStage != null && ![1, 2, 3].includes(pet.evolutionStage))
      fail('estágio de companheiro inválido.');
    if (pet.requiredLevel != null)
      integer(pet.requiredLevel, 'companions.requiredLevel', 1);
    if (pet.unlocked != null && typeof pet.unlocked !== 'boolean')
      fail('desbloqueio de companheiro inválido.');
  }
  for (const name of ['inventory', 'shopItems'])
    for (const row of eachRow(name, lists[name])) {
      text(row.key, `${name}.key`);
      text(row.name, `${name}.name`);
      if (
        ![
          'frame',
          'avatar',
          'background',
          'aura',
          'weapon-skin',
          'gear',
        ].includes(row.type)
      )
        fail('tipo de item inválido.');
      if (name === 'shopItems') integer(row.price, 'shopItems.price');
      else if (typeof row.owned !== 'boolean') fail('posse de item inválida.');
    }
  for (const row of eachRow('ownedShopItems', lists.ownedShopItems)) {
    integer(row.itemId, 'ownedShopItems.itemId', 1);
    date(row.acquiredAt, 'ownedShopItems.acquiredAt');
    if (typeof row.equipped !== 'boolean') fail('equipamento inválido.');
    if (row.price != null) integer(row.price, 'ownedShopItems.price');
  }
  if (
    new Set(lists.ownedShopItems.map((row) => row.itemId)).size !==
    lists.ownedShopItems.length
  )
    fail('itens comprados duplicados.');
  for (const item of eachRow('items', lists.items)) {
    text(item.titulo, 'items.titulo');
    if (item.xp != null) integer(item.xp, 'items.xp');
  }
  const events = lists.activityEvents;
  const byId = new Map(events.map((event) => [event.id, event]));
  const sequence = new Set<number>();
  for (const event of eachRow('activityEvents', events)) {
    if (
      !['task', 'review', 'project', 'adjustment', 'reversal'].includes(
        event.kind,
      )
    )
      fail('tipo de evento inválido.');
    integer(event.sequence, 'activityEvents.sequence', 1);
    if (sequence.has(event.sequence)) fail('ordem de eventos duplicada.');
    sequence.add(event.sequence);
    date(event.occurredAt, 'activityEvents.occurredAt');
    date(event.date, 'activityEvents.date');
    date(event.reversedAt, 'activityEvents.reversedAt', true);
    if (
      event.reviewOutcome != null &&
      !['recalled', 'partial', 'again'].includes(event.reviewOutcome)
    )
      fail('resultado da revisão inválido.');
    if (event.reviewStateBefore != null) {
      const state = object(event.reviewStateBefore, 'reviewStateBefore');
      if (typeof state.completed !== 'boolean')
        fail('estado anterior da revisão inválido.');
      if (
        state.status != null &&
        !['available', 'todo', 'completed'].includes(state.status)
      )
        fail('status anterior inválido.');
      for (const key of ['completedAt', 'reviewStartedAt'])
        date(state[key], `reviewStateBefore.${key}`, true);
      for (const key of ['reviewDueDate', 'lastReviewDate'])
        calendar(state[key], `reviewStateBefore.${key}`);
      if (state.completionEventId != null) {
        const prior = byId.get(state.completionEventId);
        if (
          !prior ||
          prior.taskId !== event.taskId ||
          !['task', 'review'].includes(prior.kind)
        )
          fail('origem anterior da revisão inválida.');
      }
    }
    if (!Number.isSafeInteger(event.baseXp))
      fail('XP base de evento inválido.');
    if (event.deletedPersonalTask !== undefined) {
      if (
        !profile?.personalTaskDeletions?.some(
          (entry: Row) => entry.key === event.deletedPersonalTask,
        ) ||
        [
          'taskId',
          'occurrenceId',
          'occurrenceDate',
          'taskTitle',
          'areaName',
          'areaId',
          'reviewStateBefore',
          'reviewOutcome',
        ].some((field) => event[field] !== undefined)
      )
        fail('recibo desvinculado inválido.');
    }
    if (event.occurrenceDate !== undefined) {
      calendar(event.occurrenceDate, 'activityEvents.occurrenceDate');
      if (
        !['task', 'reversal'].includes(event.kind) ||
        (event.kind === 'task' &&
          !event.occurrenceId &&
          event.occurrenceDate !== event.date)
      )
        fail('data de ocorrência inválida.');
    }
    if (event.areaId !== undefined)
      integer(event.areaId, 'activityEvents.areaId');
    for (const key of ['taskTitle', 'areaName'])
      if (event[key] !== undefined) text(event[key], `activityEvents.${key}`);
    const reward = object(event.reward, 'activityEvents.reward');
    if (event.progress !== undefined) {
      const progress = object(event.progress, 'activityEvents.progress');
      integer(progress.before, 'activityEvents.progress.before');
      integer(progress.after, 'activityEvents.progress.after');
      if (
        !['task', 'review', 'project'].includes(event.kind) ||
        progress.after - progress.before !== reward.xp
      )
        fail('progresso do recibo inválido.');
    }
    for (const resource of ['xp', 'gold', 'food']) {
      if (!Number.isSafeInteger(reward[resource])) fail('recompensa inválida.');
      if (
        ['task', 'review', 'project'].includes(event.kind) &&
        reward[resource] < 0
      )
        fail('recompensa de execução negativa.');
    }
    const modifiers = object(event.modifiers, 'activityEvents.modifiers');
    for (const key of ['xpMultiplier', 'goldMultiplier', 'foodMultiplier'])
      if (!Number.isFinite(modifiers[key]) || modifiers[key] < 0)
        fail('modificador inválido.');
    if (
      !Array.isArray(event.awardedStages) ||
      event.awardedStages.some(
        (stage: unknown) => ![1, 2, 3, 4].includes(stage as number),
      )
    )
      fail('estágios de evento inválidos.');
    integer(event.ecoClaimedBefore, 'activityEvents.ecoClaimedBefore', 1);
    integer(event.protectionDays, 'activityEvents.protectionDays');
    if (event.streakBefore) {
      integer(event.streakBefore.currentStreak, 'activityEvents.streakBefore');
      date(
        event.streakBefore.lastCompletionDate,
        'activityEvents.streakBefore.date',
        true,
      );
    }
    if (event.kind === 'reversal') {
      const source = byId.get(event.sourceEventId);
      if (!source || source.kind === 'reversal' || !source.reversedAt)
        fail('estorno sem evento de origem.');
      if (!event.debtAdded)
        for (const key of ['xp', 'gold', 'food'])
          if (reward[key] !== -source.reward?.[key])
            fail('estorno difere da recompensa original.');
    }
  }
  const occurrences = new Set<string>();
  for (const event of events.filter(
    (entry) =>
      entry.kind === 'task' &&
      entry.occurrenceDate &&
      !entry.occurrenceId &&
      !entry.reversedAt,
  )) {
    const key = `${event.taskId}:${event.occurrenceDate}`;
    if (occurrences.has(key)) fail('ocorrência com recompensas duplicadas.');
    occurrences.add(key);
  }
  for (const task of eachRow('tasks', lists.tasks)) {
    if (
      task.lastOccurrenceDate != null &&
      !events.some(
        (event) =>
          event.taskId === task.id &&
          event.kind === 'task' &&
          !event.reversedAt &&
          (event.occurrenceDate ?? event.date) === task.lastOccurrenceDate,
      )
    )
      fail('conclusão da rotina sem recibo válido.');
  }
  const paidUpTo = events
    .filter((event) => event.kind !== 'reversal' && !event.reversedAt)
    .reduce(
      (max, event) =>
        event.awardedStages.reduce(
          (highest: number, stage: number) => Math.max(highest, stage),
          max,
        ),
      1,
    );
  if ((profile?.ecoGoldClaimedUpToStage ?? 1) < paidUpTo)
    fail('marcos recebidos não correspondem ao perfil.');
  const reversals = events.filter((event) => event.kind === 'reversal');
  const reversedIds = new Set(reversals.map((event) => event.sourceEventId));
  if (reversedIds.size !== reversals.length) fail('estornos duplicados.');
  for (const event of events.filter((entry) => entry.reversedAt))
    if (!reversedIds.has(event.id))
      fail('evento estornado sem registro de reversão.');
  const logged = new Set<string>();
  for (const log of eachRow('xpLogs', lists.xpLogs)) {
    date(log.date, 'xpLogs.date');
    if (!Number.isSafeInteger(log.amount))
      fail('quantidade de XP do histórico inválida.');
    if (log.eventId != null) {
      const event = byId.get(log.eventId);
      if (
        !event ||
        logged.has(log.eventId) ||
        event.reward.xp !== log.amount ||
        event.reward.gold !== log.goldDelta ||
        event.reward.food !== log.foodDelta
      )
        fail('histórico não corresponde ao evento.');
      logged.add(log.eventId);
    }
  }
  if (events.some((event) => !logged.has(event.id)))
    fail('evento sem histórico de XP.');
  for (const task of eachRow('tasks', lists.tasks))
    if (task.completionEventId != null) {
      const event = byId.get(task.completionEventId);
      if (
        !event ||
        event.taskId !== task.id ||
        !['task', 'review'].includes(event.kind) ||
        event.reversedAt ||
        !task.completed
      )
        fail('conclusão não corresponde à missão.');
    }
  for (const project of eachRow('projects', lists.projects))
    if (project.rewardEventId != null) {
      const event = byId.get(project.rewardEventId);
      if (
        !event ||
        event.projectId !== project.id ||
        event.kind !== 'project' ||
        event.reversedAt ||
        !project.rewardGranted
      )
        fail('bônus não corresponde ao projeto.');
    }
  validateProductivityBackup(lists, profile);
  validateObjectivesBackup(lists);
  // Restaura os pedidos antigos sem reintroduzir versões passadas dos textos.
  lists.productivityAudit = (
    lists.productivityAudit as ProductivityAudit[]
  ).map(objectiveReceipt);
  return structuredClone({
    meta: {
      app: 'Level Me Up!',
      formatVersion: BACKUP_FORMAT,
      exportedAt: meta.exportedAt,
    },
    data: { ...lists, profile: profile as Profile | null },
  });
}

async function readTables(): Promise<Record<string, unknown[]>> {
  const result: Record<string, unknown[]> = {};
  for (const name of tableNames) result[name] = await db.table(name).toArray();
  return result;
}

function envelope(data: Record<string, unknown[]>): JourneyBackup {
  return {
    meta: {
      app: 'Level Me Up!',
      formatVersion: BACKUP_FORMAT,
      exportedAt: new Date().toISOString(),
    },
    data: {
      ...data,
      ...Object.fromEntries(
        [...PRODUCTIVITY_TABLES, ...OBJECTIVE_TABLES].map((name) => [
          name,
          data[name] ?? [],
        ]),
      ),
      productivityAudit: (
        (data.productivityAudit ?? []) as ProductivityAudit[]
      ).map(objectiveReceipt),
      activityEvents: data.activityEvents ?? [],
      profile: (data.profile[0] as Profile) ?? null,
    },
  };
}

const hasNewRecurrence = (task: any) =>
  task.recurrence != null &&
  (!isWeekdayKind(task.recurrence.kind) || task.recurrence.endDate != null);
/**
 * Formato 4, o que o app de schema 6 importa: as mesmas tabelas, sem as de
 * objetivos. Serve só para voltar à versão anterior (§8.2.3).
 */
function previousFormat(data: Record<string, unknown[]>): JourneyBackup {
  const backup = envelope(data);
  for (const name of OBJECTIVE_TABLES) delete backup.data[name];
  // O app anterior recusa o arquivo inteiro se vir um tipo de repetição que não
  // conhece (e ignoraria o fim de uma encerrada): a missão vai pausada e sem repetição, com o histórico intacto.
  backup.data.tasks = (backup.data.tasks as any[]).map((task) =>
    hasNewRecurrence(task)
      ? { ...task, recurrence: null, planningPaused: true }
      : task,
  );
  backup.meta.formatVersion = 4;
  return backup;
}
const hasObjectiveTables = (data: Record<string, unknown[]>) =>
  OBJECTIVE_TABLES.some((name) => Object.hasOwn(data, name));

/**
 * Os dados exatamente como estavam antes do upgrade para o schema 7 (cópia
 * migration-v6), em formato 4. Não contém nada feito depois do upgrade.
 */
export async function preMigrationBackup(): Promise<JourneyBackup | null> {
  const record = await db.recoverySnapshots.get('migration-v6');
  return record ? previousFormat(record.data) : null;
}

/**
 * Os dados atuais em formato 4, para o app de schema 6. Objetivos, vínculos e
 * avaliações não cabem nesse formato: ficam de fora e são contados, para a
 * tela avisar e pedir também um backup normal (formato 5).
 */
export async function createPreviousVersionBackup() {
  return db.transaction('r', db.tables, async () => {
    const data = await readTables();
    return {
      backup: previousFormat(data),
      omitted: {
        objectives: data.objectives.length,
        links: data.objectiveLinks.length,
        reviews: data.objectiveReviews.length,
        recurrences: data.tasks.filter(hasNewRecurrence).length,
      },
    };
  });
}

export async function createJourneyBackup(): Promise<JourneyBackup> {
  return db.transaction('r', db.tables, async () =>
    envelope(await readTables()),
  );
}

async function saveRecovery(reason: RecoverySnapshot['reason']) {
  await db.recoverySnapshots.add({
    id: crypto.randomUUID(),
    reason,
    createdAt: new Date().toISOString(),
    data: await readTables(),
  });
  // Cada entrada é uma jornada inteira. A rotação só precisa das chaves.
  const recent = new Set(
    await db.recoverySnapshots
      .where('reason')
      .anyOf('before-import', 'before-reset')
      .primaryKeys(),
  );
  if (recent.size <= 5) return;
  const ids = await db.recoverySnapshots.orderBy('createdAt').primaryKeys();
  const removable = ids.filter((id) => recent.has(id)).slice(0, -5);
  if (removable.length) await db.recoverySnapshots.bulkDelete(removable);
}

export async function restoreJourneyBackup(input: unknown): Promise<void> {
  let backup = validateBackup(input);
  await db.transaction('rw', db.tables, async () => {
    const closedSessions = (await db.savedMissionSessions.toArray()).filter(
      (session) => session.status === 'ended' || session.closedAt,
    );
    const deletions = mergePersonalDeletions(
      (await db.profile.get(1))?.personalTaskDeletions,
      backup.data.profile?.personalTaskDeletions,
    );
    if (deletions.length)
      backup = validateBackup({
        ...backup,
        data: redactPersonalTasks(backup.data, deletions),
      });
    await saveRecovery('before-import');
    for (const name of tableNames) await db.table(name).clear();
    for (const name of tableNames.filter((name) => name !== 'profile')) {
      const data = backup.data[name] as Row[];
      if (data.length) await db.table(name).bulkPut(data);
    }
    const restored = { ...(backup.data.profile ?? createDefaultProfile()) };
    if (deletions.length) restored.personalTaskDeletions = deletions;
    if (restored.world)
      restored.world = { ...restored.world, epoch: crypto.randomUUID() };
    if (restored.camp)
      restored.camp = { ...restored.camp, epoch: crypto.randomUUID() };
    if (restored.campSettlement)
      restored.campSettlement = {
        ...restored.campSettlement,
        epoch: crypto.randomUUID(),
      };
    if (restored.campPreview)
      restored.campPreview = {
        ...restored.campPreview,
        epoch: crypto.randomUUID(),
      };
    await db.profile.put(restored);
    for (const closed of closedSessions) {
      const imported = await db.savedMissionSessions.get(closed.id);
      await closeSessionRecord(
        {
          ...closed,
          revision: Math.max(closed.revision, imported?.revision ?? 0),
        },
        closed.closedReason ?? 'ended',
      );
    }
    await settleCompletedSessions();
    await initializeJourney();
  });
  invalidateHeroModifiersCache();
}

export async function resetJourney(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    const old = await db.profile.get(1);
    await saveRecovery('before-reset');
    for (const name of tableNames) await db.table(name).clear();
    const profile = createDefaultProfile();
    if (old) {
      profile.name = old.name;
      profile.avatarUrl = old.avatarUrl;
      profile.gameLayer = old.gameLayer;
      profile.dayHours = old.dayHours;
      profile.dayCapacity = old.dayCapacity;
      if (old.weeklyReview?.sundays)
        profile.weeklyReview = { version: 1, sundays: true, reviews: [] };
      if (old.strategicReview?.cadence) {
        const { cadence, cadenceSince } = old.strategicReview;
        profile.strategicReview = {
          version: 1,
          cadence,
          cadenceSince,
          notes: [],
        };
      }
      profile.personalTaskDeletions = old.personalTaskDeletions;
    }
    await db.profile.put(profile);
    await initializeJourney();
  });
  invalidateHeroModifiersCache();
}

export async function latestRecoveryBackup(): Promise<JourneyBackup | null> {
  const record = await db.recoverySnapshots.orderBy('createdAt').last();
  if (!record) return null;
  // Cópia feita antes do schema 7: sai no formato que ela tinha (4).
  return hasObjectiveTables(record.data)
    ? envelope(record.data)
    : previousFormat(record.data);
}

export function inspectJourneyBackup(input: unknown) {
  return describeValidatedBackup(validateBackup(input));
}

export function describeValidatedBackup(backup: JourneyBackup) {
  const profile = backup.data.profile;
  const events = (backup.data.activityEvents as ActivityEvent[]).length;
  const warnings: string[] = [];
  if (
    profile &&
    (profile.totalXpEarned > 0 ||
      profile.gold > 0 ||
      (profile.food ?? 0) > 0) &&
    events === 0 &&
    (backup.data.xpLogs as unknown[]).length === 0
  )
    warnings.push(
      'Este arquivo tem XP, ouro ou comida, mas nenhum registro de progresso que os explique. Os valores serão mantidos como estão, sem recalcular.',
    );
  const long = [
    ...(backup.data.tasks as Task[]).map((task) => task.title),
    ...(backup.data.projects as HeroProject[]).map((project) => project.name),
  ].filter((title) => title.length > REGISTERED_TITLE_LIMIT).length;
  if (long)
    warnings.push(
      `${long} título(s) passam de ${REGISTERED_TITLE_LIMIT} caracteres, o limite atual de cadastro. Serão mantidos.`,
    );
  const invalid = (backup.data.tasks as Task[]).filter(
    (task) => task.productivityVersion && invalidPlanning(task),
  ).length;
  if (invalid)
    warnings.push(
      `${invalid === 1 ? '1 missão tem' : `${invalid} missões têm`} um dado de planejamento inválido. Entra${invalid === 1 ? '' : 'm'} como está${invalid === 1 ? '' : 'ão'}, fora do plano, até você abrir e salvar de novo.`,
    );
  const orphans = orphanObjectiveLinks(backup.data);
  if (orphans)
    warnings.push(
      `${orphans === 1 ? '1 vínculo de objetivo aponta' : `${orphans} vínculos de objetivo apontam`} para um item que não existe mais. Entra${orphans === 1 ? '' : 'm'} como está${orphans === 1 ? '' : 'ão'} e fica${orphans === 1 ? '' : 'm'} fora das telas.`,
    );
  const arealess = objectivesWithMissingArea(backup.data);
  if (arealess)
    warnings.push(
      `${arealess === 1 ? '1 objetivo aponta' : `${arealess} objetivos apontam`} para uma área que não existe mais. Entra${arealess === 1 ? '' : 'm'} como está${arealess === 1 ? '' : 'ão'} e aparece${arealess === 1 ? '' : 'm'} sem área.`,
    );
  return {
    tasks: (backup.data.tasks as Task[]).length,
    projects: (backup.data.projects as HeroProject[]).length,
    events,
    name: profile?.name ?? 'Novo herói',
    warnings,
  };
}
