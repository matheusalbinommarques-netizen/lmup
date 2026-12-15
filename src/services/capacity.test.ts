import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { initializeJourney } from './profileService';
import {
  amountLabel,
  availableOn,
  durationText,
  fitDay,
  fitLabel,
  isDayCapacity,
  parseDuration,
  saveDateCapacity,
  saveWeekCapacity,
  saveWeekdayCapacity,
} from './capacity';
import {
  createJourneyBackup,
  restoreJourneyBackup,
  validateBackup,
} from './backupDataService';
import { saveDayHours } from './firstUse';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T09:00:00'));
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  await initializeJourney();
});
afterEach(() => vi.useRealTimers());
const profile = () => db.profile.get(1);

describe('tempo disponível', () => {
  it('distingue não informado, zero, dia da semana e exceção', async () => {
    expect(availableOn(await profile(), '2026-12-14')).toBeNull();
    await saveWeekCapacity({ week: { 1: 240, 2: 0, 3: null } });
    // 14/12/2026 é segunda.
    expect(availableOn(await profile(), '2026-12-14')).toEqual({
      minutes: 240,
      source: 'week',
      reserve: 0,
    });
    expect(availableOn(await profile(), '2026-12-15')!.minutes).toBe(0);
    expect(availableOn(await profile(), '2026-12-16')).toBeNull();

    await saveDateCapacity('2026-12-21', 60);
    expect(availableOn(await profile(), '2026-12-21')).toMatchObject({
      minutes: 60,
      source: 'date',
    });
    expect(availableOn(await profile(), '2026-12-14')!.minutes).toBe(240);
    // Mudar a semana não apaga a exceção; null devolve ao dia da semana.
    await saveWeekCapacity({ week: { 1: 120 } });
    expect(availableOn(await profile(), '2026-12-21')!.minutes).toBe(60);
    await saveDateCapacity('2026-12-21', null);
    expect(availableOn(await profile(), '2026-12-21')!.minutes).toBe(120);
  });

  it('mudar o dia da semana a partir de uma data tira só a exceção dela', async () => {
    await saveWeekCapacity({ week: { 2: 60 }, reserve: 10 });
    await saveDateCapacity('2026-12-14', 30);
    await saveDateCapacity('2026-12-21', 45);
    await saveWeekdayCapacity('2026-12-14', 240);
    expect((await profile())!.dayCapacity).toEqual({
      week: { 1: 240, 2: 60 },
      dates: { '2026-12-21': 45 },
      reserve: 10,
    });
  });

  it('não é calculado a partir do início e do fim do dia', async () => {
    await saveDayHours({ start: '08:00', end: '18:00' });
    expect(availableOn(await profile(), '2026-12-14')).toBeNull();
    await saveWeekCapacity({ week: { 1: 60 } });
    expect((await profile())!.dayHours).toEqual({
      start: '08:00',
      end: '18:00',
    });
  });

  it('limpar tudo volta ao perfil sem o campo', async () => {
    await saveWeekCapacity({ week: { 1: 60 }, reserve: 10 });
    await saveWeekCapacity({ week: {} });
    expect((await profile())!.dayCapacity).toBeUndefined();
  });

  it('recusa tempo fora de 0 a 24 h sem gravar', async () => {
    await expect(saveWeekCapacity({ week: { 1: 1500 } })).rejects.toThrow(
      '0 e 24 horas',
    );
    await expect(saveDateCapacity('2026-02-31', 10)).rejects.toThrow();
    expect((await profile())!.dayCapacity).toBeUndefined();
  });
});

describe('comparação', () => {
  const time = (minutes: number, reserve = 0) => ({
    minutes,
    reserve,
    source: 'week' as const,
  });
  it('sem capacidade não compara', () => {
    const fit = fitDay(300, null);
    expect(fit.state).toBe('unknown');
    expect(fitLabel(fit)).toBe('');
  });
  it('desconta a reserva uma vez só', () => {
    // 4 h com 30 min de reserva: 3h30 livres.
    expect(fitDay(180, time(240, 30))).toMatchObject({
      state: 'fits',
      left: 30,
      usedReserve: 0,
      over: 0,
    });
    expect(fitDay(225, time(240, 30))).toMatchObject({
      state: 'reserve',
      left: 0,
      usedReserve: 15,
      over: 0,
    });
    // 4h40 de 4 h: passa 40 min, não 1h10.
    expect(fitDay(280, time(240, 30))).toMatchObject({
      state: 'over',
      usedReserve: 30,
      over: 40,
    });
  });
  it('diz o estado em palavras', () => {
    expect(fitLabel(fitDay(190, time(240)))).toBe('sobram 50 min');
    expect(fitLabel(fitDay(240, time(240)))).toBe('no limite');
    expect(fitLabel(fitDay(280, time(240)))).toBe('passa 40 min');
    expect(fitLabel(fitDay(225, time(240, 30)))).toBe('usa 15 min da reserva');
    expect(fitLabel(fitDay(0, time(240)))).toBe('4 h livres');
    expect(fitLabel(fitDay(0, time(0)))).toBe('sem tempo neste dia');
    expect(fitLabel(fitDay(15, time(0)))).toBe('passa 15 min');
  });
  it('mostra o planejado contra o disponível', () => {
    expect(amountLabel(fitDay(190, time(240)))).toBe('3h10 de 4 h');
    expect(amountLabel(fitDay(67, time(0)))).toBe('1h07, dia sem tempo');
    expect(amountLabel(fitDay(67, null))).toBe('1h07');
  });
  it('a margem é uma parte do disponível, arredondada a 5 min', async () => {
    await saveWeekCapacity({ week: { 1: 230, 2: 0 }, reserve: 10 });
    expect(availableOn(await profile(), '2026-12-14')!.reserve).toBe(25);
    expect(availableOn(await profile(), '2026-12-15')!.reserve).toBe(0);
  });
});

it.each([
  ['', null],
  ['0', 0],
  ['0h', 0],
  ['4', 240],
  ['4h', 240],
  ['4 h', 240],
  ['4h30', 270],
  ['4:30', 270],
  ['1 h 15 min', 75],
  ['2,5', 150],
  ['90min', 90],
  ['90 min', 90],
  ['4h75', undefined],
  ['25h', undefined],
  ['muito', undefined],
])('lê "%s"', (text, minutes) => {
  expect(parseDuration(text)).toBe(minutes);
});
it('o texto do campo volta ao mesmo valor', () => {
  for (const minutes of [0, 5, 60, 90, 240, 1440])
    expect(parseDuration(durationText(minutes))).toBe(minutes);
  expect(parseDuration(durationText(null))).toBeNull();
});

describe('backup', () => {
  it('vai e volta igual num banco vazio', async () => {
    await saveWeekCapacity({ week: { 0: 0, 1: 240 }, reserve: 20 });
    await saveDateCapacity('2026-12-24', 0);
    const saved = (await profile())!.dayCapacity;
    const backup = JSON.parse(JSON.stringify(await createJourneyBackup()));
    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) await table.clear();
    });
    await restoreJourneyBackup(validateBackup(backup));
    expect((await profile())!.dayCapacity).toEqual(saved);
  });
  it('recusa valor fora das regras e aceita backup sem o campo', async () => {
    const backup = await createJourneyBackup();
    expect('dayCapacity' in backup.data.profile!).toBe(false);
    expect(() => validateBackup(structuredClone(backup))).not.toThrow();
    const bad = structuredClone(backup);
    bad.data.profile!.dayCapacity = { week: { 1: -5 } };
    expect(() => validateBackup(bad)).toThrow('tempo disponível inválido');
  });
  it('valida a forma', () => {
    expect(isDayCapacity({})).toBe(true);
    for (const bad of [
      null,
      [],
      { week: { 7: 10 } },
      { week: { 1: 1.5 } },
      { dates: { '2026-13-01': 10 } },
      { reserve: 80 },
      { outro: 1 },
    ])
      expect(isDayCapacity(bad)).toBe(false);
  });
});
