// §8.7.3 (lote 5B): o que andou nos projetos, o único sinal de área e a
// próxima semana. Dados sintéticos; leitura pura.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import { invalidateHeroModifiersCache } from './gearService';
import { saveTaskDefinition } from './taskDefinitionService';
import { completeTask } from './taskService';
import { createHeroProject } from './projectService';
import { readJourneySnapshot } from './journeyQuery';
import { readDayPlans } from './dayLoads';
import { saveWeekCapacity } from './capacity';
import { setFocus } from './lifeWheelService';
import { boardOf } from '$lib/journey/projectBoardData';
import {
  aheadRange,
  focusNote,
  projectsWeek,
  projectWeekText,
  silentFocus,
  weekAhead,
} from './reviewDirection';

// Segunda, 16/11/2026: a semana revisada vai de 8 a 14.
const TODAY = '2026-11-16',
  WEEK = '2026-11-08';
const day = (date: string) => vi.setSystemTime(new Date(`${date}T12:00:00`));
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  day('2026-10-01');
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  invalidateHeroModifiersCache();
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());

type Extra = Partial<Parameters<typeof saveTaskDefinition>[0]>;
const add = (title: string, extra: Extra = {}) =>
  saveTaskDefinition({
    title,
    requestId: crypto.randomUUID(),
    plannedDate: null,
    tracking: { method: 'direct' },
    ...extra,
  });

describe('projetos na semana', () => {
  it('conta só o que foi concluído entre domingo e sábado', async () => {
    const projectId = Number(await createHeroProject({ name: 'Certificação' }));
    const before = await add('Inscrição', { projectId });
    const one = await add('Ler o capítulo 3', { projectId });
    const two = await add('Fazer o resumo', { projectId });
    await add('Simulado', { projectId });
    const other = await add('Lavar o carro');
    day('2026-11-07');
    await completeTask(before);
    day('2026-11-08');
    await completeTask(one);
    day('2026-11-14');
    await completeTask(two);
    await completeTask(other);
    day(TODAY);
    const data = await readJourneySnapshot();
    const board = boardOf(data, await readDayPlans(TODAY, 84), TODAY);
    const [row] = projectsWeek(board, data, WEEK);
    expect(row).toMatchObject({
      name: 'Certificação',
      count: 2,
      done: ['Ler o capítulo 3', 'Fazer o resumo'],
    });
    expect(projectWeekText(row)).toBe(
      '2 concluídas: Ler o capítulo 3 e Fazer o resumo',
    );
    expect(projectWeekText({ ...row, count: 0, done: [], minutes: 0 })).toBe(
      'Nada registrado nesta semana.',
    );
    expect(
      projectWeekText({ ...row, count: 4, done: ['A', 'B', 'C'], minutes: 70 }),
    ).toBe('4 concluídas: A, B e mais 1 · 1h10 de tempo medido');
  });
});

describe('área em foco sem registro', () => {
  const setup = async () => {
    await db.areas.put({
      id: 6,
      nome: 'Casa',
      domain: 'home',
      ordem: 1,
    } as never);
    return add('Trocar a lâmpada', { areaId: 6 });
  };
  const silent = async () => silentFocus(await readJourneySnapshot(), TODAY);

  it('só aparece para área em foco e com algo aberto', async () => {
    const id = await setup();
    day(TODAY);
    expect(await silent()).toEqual([]);
    day('2026-10-28');
    await setFocus('home', true);
    day(TODAY);
    // Conta do dia em que virou foco: 19 dias.
    expect(await silent()).toEqual([
      { key: 'home', label: expect.any(String), days: 19 },
    ]);
    day('2026-11-10');
    await completeTask(id);
    day(TODAY);
    expect(await silent()).toEqual([]);
  });

  it('sem nada aberto não há sinal, mesmo depois de muitos dias', async () => {
    const id = await setup();
    await setFocus('home', true);
    day('2026-10-02');
    await completeTask(id);
    day(TODAY);
    expect(await silent()).toEqual([]);
  });

  it('13 dias ainda não aparecem', async () => {
    await setup();
    day('2026-11-03');
    await setFocus('home', true);
    day(TODAY);
    expect(await silent()).toEqual([]);
  });
});

describe('a próxima semana', () => {
  it('começa hoje quando a semana já começou', () => {
    expect(aheadRange(WEEK, TODAY)).toEqual({
      from: TODAY,
      to: '2026-11-21',
      days: 6,
    });
    // No sábado, a próxima semana inteira.
    expect(aheadRange(WEEK, '2026-11-14')).toEqual({
      from: '2026-11-15',
      to: '2026-11-21',
      days: 7,
    });
  });

  it('soma o que falta, o disponível e os dias que passam', async () => {
    day(TODAY);
    await add('Relatório', {
      plannedDate: '2026-11-18',
      estimatedMinutes: 150,
    });
    await add('Sem duração', { plannedDate: '2026-11-19' });
    const range = aheadRange(WEEK, TODAY);
    const read = async () =>
      weekAhead(await readDayPlans(range.from, range.days))!;
    expect(await read()).toMatchObject({
      planned: 165,
      available: null,
      overTotal: 0,
      noDuration: 1,
    });
    await saveWeekCapacity({ week: { '3': 60, '4': 60 } });
    expect(await read()).toMatchObject({
      available: 120,
      plannedKnown: 165,
      unknownDays: 4,
      over: [{ date: '2026-11-18', minutes: 90 }],
      overTotal: 0,
    });
    await saveWeekCapacity({
      week: { '0': 0, '1': 0, '2': 0, '3': 60, '4': 60, '5': 0, '6': 0 },
    });
    const full = await read();
    expect(full).toMatchObject({
      available: 120,
      unknownDays: 0,
      overTotal: 45,
    });
    expect(focusNote(3, full)).toContain('3 áreas em foco, e a próxima semana');
    expect(focusNote(3, full)).toContain('passa 45 min');
  });

  it('a frase de focos não impõe número', () => {
    expect(focusNote(5, null)).toBe(
      '5 áreas em foco. Não há número certo: o que limita é o tempo da semana.',
    );
    expect(focusNote(0, null)).toContain('ou nenhuma');
  });
});
