// Fatia da Serraria: ferramentas da prévia (só no build da prévia) e cenários sintéticos.
import { beforeEach, expect, it } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import {
  advanceProductionDay,
  PREVIEW_MISSION,
  seedPreviewScenario,
} from './campPreviewTools';
import { buildingViews } from './campBuildingsService';
import { materialsFromReceipts, MATERIALS } from './resourceLedger';
import { createJourneyBackup, validateBackup } from './backupDataService';

const NOW = new Date('2026-11-30T12:00:00.000Z');

beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
});
const profile = async () => (await db.profile.get(1))!;
async function reconciles() {
  const p = await profile();
  const implied = materialsFromReceipts(await db.productivityAudit.toArray());
  for (const key of MATERIALS)
    expect((p.materials?.[key] ?? 0) - (p.materialDebt?.[key] ?? 0)).toBe(
      implied[key],
    );
}

it('fora do build da prévia as ferramentas recusam e não mexem em nada', async () => {
  await expect(advanceProductionDay('sawmill')).rejects.toThrow('só na prévia');
  await expect(seedPreviewScenario('inicio')).rejects.toThrow('só na prévia');
  expect((await profile()).campBuildings).toBeUndefined();
});

it('cenário inicio: acampamento pago pelo razão, sem Serraria, missão de hoje fecha os 150', async () => {
  await seedPreviewScenario('inicio', true, NOW);
  const p = await profile();
  expect(p.campSettlement?.residenceBuilt).toBe(true);
  expect(await db.productivityAudit.get('camp-settlement:built')).toBeTruthy();
  expect(p.campBuildings).toBeUndefined();
  expect(p.gold).toBe(125);
  expect(p.gameLayer).toBeUndefined(); // pessoa antiga = camada Completa
  const task = await db.tasks.get(PREVIEW_MISSION.id);
  expect(task?.completed).toBe(false);
  expect(p.gold + Math.floor(PREVIEW_MISSION.xp * 0.5)).toBeGreaterThanOrEqual(
    150,
  );
  expect(p.gold).toBeLessThan(150);
  const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
  expect(() => validateBackup(backup)).not.toThrow();
});

it('cenário serraria-2-dias: nível 1 com 20 de madeira pendente e recursos para melhorar', async () => {
  await seedPreviewScenario('serraria-2-dias', true, NOW);
  const p = await profile();
  expect(p.campBuildings?.sawmill?.level).toBe(1);
  expect(
    await db.productivityAudit.get('camp-building:sawmill:1'),
  ).toBeTruthy();
  const [view] = buildingViews(p, NOW.getTime());
  expect(view.pending).toBe(20);
  expect(p.materials).toMatchObject({ wood: 20, stone: 20 });
  expect(p.gold).toBeGreaterThanOrEqual(900);
  await reconciles();
  const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
  expect(() => validateBackup(backup)).not.toThrow();
});

it('cenário serraria-n2: melhoria paga pelo razão', async () => {
  await seedPreviewScenario('serraria-n2', true, NOW);
  const p = await profile();
  expect(p.campBuildings?.sawmill?.level).toBe(2);
  expect(
    await db.productivityAudit.get('camp-building:sawmill:2'),
  ).toBeTruthy();
  expect(p.materials?.wood).toBe(0);
  await reconciles();
});

it('avançar 1 dia só recua o início da produção; a coleta continua pelo razão', async () => {
  await seedPreviewScenario('serraria-2-dias', true, NOW);
  const before = (await profile()).campBuildings!.sawmill!.collectedAt;
  const audit = await db.productivityAudit.count();
  await advanceProductionDay('sawmill', true);
  const after = (await profile()).campBuildings!.sawmill!.collectedAt;
  expect(Date.parse(before) - Date.parse(after)).toBe(24 * 60 * 60 * 1000);
  expect(await db.productivityAudit.count()).toBe(audit);
  expect((await profile()).materials?.wood).toBe(20);
  expect(buildingViews(await profile(), NOW.getTime())[0].pending).toBe(30);
});

it('avançar sem Serraria construída recusa', async () => {
  await seedPreviewScenario('inicio', true, NOW);
  await expect(advanceProductionDay('sawmill', true)).rejects.toThrow(
    'ainda não existe',
  );
});
