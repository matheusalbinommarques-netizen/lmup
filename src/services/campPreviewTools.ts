import { db } from './db';
import {
  DAY_MS,
  validateCampBuildings,
  type BuildingId,
} from '$lib/camp/buildings';
import { PREVIEW_TOOLS } from '$lib/camp/layers/flags';

/**
 * Ferramenta da prévia da fatia da Serraria: simula a passagem de um dia de
 * produção recuando o início da contagem (`collectedAt`) em 24 h. Não credita
 * nada: a coleta continua pelo razão, com o recibo de sempre. Só existe em
 * builds com VITE_CAMP_LAYERS e VITE_PREVIEW_TOOLS; em qualquer outro build
 * recusa, para nunca mexer no tempo de um banco de uso real.
 */
export async function advanceProductionDay(
  id: BuildingId,
  enabled = PREVIEW_TOOLS,
) {
  if (!enabled) throw Error('Ferramenta disponível só na prévia.');
  return db.transaction('rw', db.profile, async () => {
    const profile = await db.profile.get(1);
    if (!profile?.campBuildings)
      throw Error('Esta construção ainda não existe.');
    validateCampBuildings(profile.campBuildings);
    const current = profile.campBuildings[id];
    if (!current) throw Error('Esta construção ainda não existe.');
    const collectedAt = new Date(
      Date.parse(current.collectedAt) - DAY_MS,
    ).toISOString();
    await db.profile.update(1, {
      campBuildings: {
        ...profile.campBuildings,
        [id]: { ...current, collectedAt },
      },
    });
    return collectedAt;
  });
}

export type PreviewScenario = 'inicio' | 'serraria-2-dias' | 'serraria-n2';
export const PREVIEW_SCENARIOS: PreviewScenario[] = [
  'inicio',
  'serraria-2-dias',
  'serraria-n2',
];
/** Missão sintética do cenário inicial: 50 XP rendem 25 ouro (floor(XP × 0,5)). */
export const PREVIEW_MISSION = {
  id: 9601,
  title: 'Arrumar a bancada de trabalho',
  xp: 50,
};
/** Ouro inicial do cenário: com a residência paga (50), sobram 125; a missão completa os 150. */
const START_GOLD = 175;

const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Prepara um cenário sintético da prévia usando os próprios serviços do app
 * (residência, construção e créditos passam pelo razão, com recibos), para que
 * o estado semeado obedeça às mesmas regras e validações do uso real. O único
 * valor posto direto é o ouro inicial do cenário. Recusa fora da prévia.
 */
export async function seedPreviewScenario(
  scenario: PreviewScenario,
  enabled = PREVIEW_TOOLS,
  now = new Date(),
) {
  if (!enabled) throw Error('Ferramenta disponível só na prévia.');
  if (!PREVIEW_SCENARIOS.includes(scenario))
    throw Error('Cenário desconhecido.');
  const { initializeJourney } = await import('./profileService');
  const settlement = await import('./campSettlementService');
  const { buildOrUpgrade, collectProduction } =
    await import('./campBuildingsService');
  const { creditMaterials } = await import('./resourceLedger');
  await initializeJourney();
  // Pessoa que já usa o app, na camada Completa (como o helper existingUser dos testes).
  await db.transaction('rw', db.profile, async () => {
    const profile = (await db.profile.get(1))!;
    delete profile.firstUse;
    delete profile.gameLayer;
    await db.profile.put({ ...profile, gold: START_GOLD });
  });
  await settlement.ensureCampSettlement();
  const met = await settlement.meetCampCaretaker();
  await settlement.constructCampSettlement(met.campSettlement!);
  await db.tasks.put({
    id: PREVIEW_MISSION.id,
    title: PREVIEW_MISSION.title,
    source: 'personal',
    xp: PREVIEW_MISSION.xp,
    effort: 'small',
    rarity: 'common',
    completed: false,
    status: 'available',
    productivityVersion: 1,
    tracking: { method: 'direct' },
    recurrence: null,
    createdAt: now.toISOString(),
    plannedDate: localDay(now),
  } as never);
  if (scenario === 'inicio') return;
  // Ritmo de alguns dias de missões, resumido: ouro para a melhoria e uma caixa
  // de suprimentos sintética (recibo de crédito de materiais).
  await db.profile.update(1, {
    gold: ((await db.profile.get(1))!.gold ?? 0) + 1125,
  });
  const twoDaysAgo = new Date(now.getTime() - 2 * DAY_MS);
  await buildOrUpgrade('sawmill', 0, twoDaysAgo);
  await db.transaction('rw', db.profile, db.productivityAudit, () =>
    creditMaterials({
      requestId: 'previa-fatia:caixa:1',
      entityId: 'previa-fatia',
      amount: { wood: 20, stone: 20 },
      details: { synthetic: true },
    }),
  );
  if (scenario === 'serraria-2-dias') return;
  await collectProduction('sawmill', now);
  await buildOrUpgrade('sawmill', 1, now);
}

/** Expõe a semeadura para tools/fatia/semear.html, só no build da prévia. */
export function exposePreviewSeed(enabled = PREVIEW_TOOLS) {
  if (!enabled) return;
  (
    window as unknown as { __lmuFatiaSeed?: typeof seedPreviewScenario }
  ).__lmuFatiaSeed = seedPreviewScenario;
}
