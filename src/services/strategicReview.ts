import { db, type HeroProject } from './db';
import { addCalendarDays, calendarDate } from './calendar';
import type { Objective, ObjectiveEntry } from '$lib/objectives/objectives';

/**
 * Revisão estratégica (Fase 5, lote 5D): opcional, aberta quando a pessoa
 * quiser ou lembrada uma vez por mês ou por trimestre. Guarda só uma nota
 * curta em `profile.strategicReview`, campo opcional do perfil: sem schema
 * novo, sem recompensa e sem contagem de atraso.
 */

export type Cadence = 'month' | 'quarter';
export type StrategicNote = {
  id: string;
  at: string;
  /** Período olhado, em datas locais. */
  from: string;
  to: string;
  text: string;
  editedAt?: string;
};
export type StrategicReviewState = {
  version: 1;
  /** Ausente = só quando a pessoa abrir. */
  cadence?: Cadence;
  /** Dia em que a cadência foi escolhida: o primeiro lembrete conta daqui. */
  cadenceSince?: string;
  notes: StrategicNote[];
};

export const NOTE_LIMIT = 600;
export const MAX_NOTES = 200;
export const CADENCE_DAYS: Record<Cadence, number> = { month: 30, quarter: 90 };
const EMPTY: StrategicReviewState = { version: 1, notes: [] };

const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  try {
    return calendarDate(value) === value;
  } catch {
    return false;
  }
};
const isInstant = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

export function validateStrategicReview(
  value: unknown,
): asserts value is StrategicReviewState {
  const only = (row: object, allowed: string[]) =>
    Object.keys(row).every((key) => allowed.includes(key));
  const state = value as Record<string, unknown> | null;
  const ok =
    !!state &&
    typeof state === 'object' &&
    only(state, ['version', 'cadence', 'cadenceSince', 'notes']) &&
    state.version === 1 &&
    (state.cadence === undefined ||
      state.cadence === 'month' ||
      state.cadence === 'quarter') &&
    (state.cadence === undefined) === (state.cadenceSince === undefined) &&
    (state.cadenceSince === undefined || isDay(state.cadenceSince)) &&
    Array.isArray(state.notes) &&
    state.notes.length <= MAX_NOTES &&
    new Set(state.notes.map((row) => row?.id)).size === state.notes.length &&
    state.notes.every(
      (row) =>
        !!row &&
        typeof row === 'object' &&
        only(row, ['id', 'at', 'from', 'to', 'text', 'editedAt']) &&
        typeof row.id === 'string' &&
        !!row.id &&
        row.id.length <= 80 &&
        isInstant(row.at) &&
        isDay(row.from) &&
        isDay(row.to) &&
        row.from <= row.to &&
        typeof row.text === 'string' &&
        !!row.text.trim() &&
        row.text.length <= NOTE_LIMIT &&
        (row.editedAt === undefined || isInstant(row.editedAt)),
    );
  if (!ok)
    throw new Error(
      'Revisão estratégica inválida. Os dados foram preservados.',
    );
}

async function update(change: (state: StrategicReviewState) => void) {
  return db.transaction('rw', db.profile, async () => {
    const profile = await db.profile.get(1);
    if (!profile) throw new Error('Abra sua jornada primeiro.');
    const state = structuredClone(profile.strategicReview ?? EMPTY);
    change(state);
    validateStrategicReview(state);
    await db.profile.update(1, { strategicReview: state });
    return state;
  });
}

export const setCadence = (cadence: Cadence | null, today: string) =>
  update((state) => {
    if ((state.cadence ?? null) === cadence) return;
    if (cadence) {
      state.cadence = cadence;
      state.cadenceSince = today;
    } else {
      delete state.cadence;
      delete state.cadenceSince;
    }
  });

/** Guarda a nota. O mesmo `id` de novo corrige o texto, não duplica. */
export async function saveNote(input: {
  id: string;
  from: string;
  to: string;
  text: string;
}) {
  const text = input.text.trim();
  if (!text) throw new Error('Escreva a nota antes de guardar.');
  if (text.length > NOTE_LIMIT)
    throw new Error(`Use até ${NOTE_LIMIT} caracteres.`);
  return update((state) => {
    const now = new Date().toISOString();
    const current = state.notes.find((row) => row.id === input.id);
    if (current) {
      if (current.text === text) return;
      current.text = text;
      current.editedAt = now;
      return;
    }
    if (state.notes.length >= MAX_NOTES)
      throw new Error('Você chegou ao limite de notas. Apague uma antiga.');
    state.notes.push({
      id: input.id,
      at: now,
      from: input.from,
      to: input.to,
      text,
    });
  });
}

export const deleteNote = (id: string) =>
  update((state) => {
    state.notes = state.notes.filter((row) => row.id !== id);
  });
/** Desfaz a exclusão, no mesmo lugar e com as mesmas datas. */
export const restoreNote = (note: StrategicNote) =>
  update((state) => {
    if (state.notes.some((row) => row.id === note.id)) return;
    state.notes = [...state.notes, structuredClone(note)].sort((a, b) =>
      a.at.localeCompare(b.at),
    );
  });

/** Dia local de um instante gravado. */
const localDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/** A última nota, ou null. */
export const latestNote = (state: StrategicReviewState | undefined) =>
  [...(state?.notes ?? [])].sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;

/**
 * Só diz se é hora de lembrar, nunca há quanto tempo passou. Conta da última
 * nota ou do dia em que a pessoa pediu para ser lembrada.
 */
export function reviewDue(
  state: StrategicReviewState | undefined,
  today: string,
): boolean {
  if (!state?.cadence || !state.cadenceSince) return false;
  const last = latestNote(state);
  const since = [state.cadenceSince, ...(last ? [localDay(last.at)] : [])]
    .sort()
    .at(-1)!;
  return addCalendarDays(since, CADENCE_DAYS[state.cadence]) <= today;
}

export const periodRange = (cadence: Cadence, today: string) => ({
  from: addCalendarDays(today, 1 - CADENCE_DAYS[cadence]),
  to: today,
});

export type PeriodResult = {
  key: string;
  date: string;
  name: string;
  href: string;
  entry: ObjectiveEntry | null;
  text: string | null;
};

/** O que a pessoa registrou como resultado no período, do mais novo ao antigo. */
export function periodResults(
  objectives: Objective[],
  projects: HeroProject[],
  range: { from: string; to: string },
): PeriodResult[] {
  const within = (date: string | null) =>
    !!date && date >= range.from && date <= range.to;
  return [
    ...objectives.flatMap((objective) =>
      objective.entries
        .filter((entry) => within(entry.date))
        .map((entry) => ({
          key: `o:${objective.id}:${entry.id}`,
          date: entry.date,
          name: objective.name,
          href: `/evolucao?objetivo=${encodeURIComponent(objective.id)}`,
          entry,
          text: entry.note?.trim() || null,
        })),
    ),
    ...projects.flatMap((project) => {
      const at = project.outcome?.at ?? project.closedAt;
      if (!at || !['concluido', 'arquivado'].includes(project.status))
        return [];
      const date = localDay(at);
      if (!within(date)) return [];
      return [
        {
          key: `p:${project.id}`,
          date,
          name: project.name,
          href: `/projetos/${project.id}`,
          entry: null,
          text:
            [project.outcome?.result, project.outcome?.learned]
              .map((part) => part?.trim())
              .filter(Boolean)
              .join(' · ') || null,
        },
      ];
    }),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
