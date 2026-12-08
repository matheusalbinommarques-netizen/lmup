// Objetivos como entidade própria (DT-1 = B, docs/ADMINISTRACAO-PESSOAL.md §8.2).
// Três tabelas do schema 7; nada fica no perfil.

export const OBJECTIVE_STATUSES = [
  'ativo',
  'pausado',
  'alcancado',
  'deixado',
  'arquivado',
] as const;
export type ObjectiveStatus = (typeof OBJECTIVE_STATUSES)[number];
export const OBJECTIVE_KINDS = ['finito', 'continuo'] as const;
export type ObjectiveKind = (typeof OBJECTIVE_KINDS)[number];
export const INDICATOR_DIRECTIONS = ['aumentar', 'reduzir', 'manter'] as const;
export type IndicatorDirection = (typeof INDICATOR_DIRECTIONS)[number];
export const ASSESSMENTS = ['alcancado', 'avancou', 'igual', 'recuou'] as const;
export type Assessment = (typeof ASSESSMENTS)[number];
export const LINK_KINDS = ['project', 'routine', 'task'] as const;
export type ObjectiveLinkKind = (typeof LINK_KINDS)[number];

export interface ObjectiveIndicator {
  id: string;
  name: string;
  unit?: string | null;
  start?: number | null;
  target?: number | null;
  direction?: IndicatorDirection | null;
}

export interface Objective {
  id: string;
  name: string;
  status: ObjectiveStatus;
  kind?: ObjectiveKind | null;
  /** 0 = Geral; ausente ou null = sem área. */
  areaId?: number | null;
  why?: string;
  outcome?: string;
  successCheck?: string;
  /** YYYY-MM-DD; nunca obrigatória. */
  targetDate?: string | null;
  indicators?: ObjectiveIndicator[];
  /** Presente só quando status = 'arquivado'. */
  archivedAt?: string | null;
  /** Estado a que o objetivo volta ao sair do arquivo. */
  archivedFrom?: Exclude<ObjectiveStatus, 'arquivado'> | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/** Um vínculo por alvo: índice único [kind+targetId] (N : 0..1). */
export interface ObjectiveLink {
  id: string;
  objectiveId: string;
  kind: ObjectiveLinkKind;
  /** Número para projeto e missão; texto para rotina. */
  targetId: number | string;
  createdAt: string;
}

export interface ObjectiveReview {
  id: string;
  objectiveId: string;
  /** YYYY-MM-DD do dia avaliado. */
  date: string;
  /** null = só anotação (prévia 07359b1). */
  assessment: Assessment | null;
  indicatorId?: string | null;
  value?: number | null;
  note?: string;
  adjustment?: string;
  recordedAt: string;
  revision: number;
}

export const OBJECTIVE_TABLES = [
  'objectives',
  'objectiveLinks',
  'objectiveReviews',
] as const;
export const OBJECTIVE_NAME_LIMIT = 160;
export const OBJECTIVE_TEXT_LIMIT = 10000;
export const OBJECTIVE_INDICATOR_LIMIT = 10;
