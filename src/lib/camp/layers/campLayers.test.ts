// Fatia da Serraria: composição em camadas, estado visual derivado do estado real.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  layerStack,
  pickCamera,
  sceneLabel,
  sceneState,
  validateCampManifest,
  type CampManifest,
} from './campLayers';

const real = (camera: string) =>
  JSON.parse(
    readFileSync(
      `tools/fatia/camp-layers/ermos/${camera}/manifest.json`,
      'utf8',
    ),
  ) as CampManifest;

describe('manifesto', () => {
  it('os manifestos importados da prova são válidos e têm os níveis da fatia', () => {
    for (const camera of ['desktop', 'mobile']) {
      const manifest = real(camera);
      expect(() => validateCampManifest(manifest)).not.toThrow();
      expect(Object.keys(manifest.slots.serraria.levels)).toEqual([
        'obra',
        'n1',
        'n2',
      ]);
      expect(Object.keys(manifest.slots.caseiro.levels)).toEqual(['parado']);
      for (const level of Object.values(manifest.slots.serraria.levels))
        expect(level.sprite).toBeTruthy();
    }
  });
  it('recusa manifesto malformado, caixa fora da imagem e arquivo suspeito', () => {
    const base = real('desktop');
    expect(() => validateCampManifest(null)).toThrow();
    expect(() => validateCampManifest({ ...base, camera: 'tv' })).toThrow();
    const outside = structuredClone(base);
    outside.slots.serraria.levels.n1.sprite!.box = [0, 0, 1700, 900];
    expect(() => validateCampManifest(outside)).toThrow();
    const path = structuredClone(base);
    path.slots.serraria.levels.n1.sprite!.file = '../../segredo.webp';
    expect(() => validateCampManifest(path)).toThrow();
  });
});

describe('estado visual', () => {
  it('vem só do nível real da Serraria; obra nunca é estado persistido', () => {
    expect(sceneState(undefined)).toEqual({
      serraria: null,
      caseiro: 'parado',
    });
    expect(sceneState({ version: 1 }).serraria).toBeNull();
    const at = '2026-11-30T10:00:00.000Z';
    expect(
      sceneState({
        version: 1,
        sawmill: { level: 1, builtAt: at, collectedAt: at },
      }).serraria,
    ).toBe('n1');
    expect(
      sceneState({
        version: 1,
        sawmill: { level: 2, builtAt: at, collectedAt: at },
      }).serraria,
    ).toBe('n2');
    // O campo de caça existe na lógica, mas não tem camada nesta fatia.
    expect(
      Object.keys(
        sceneState({
          version: 1,
          hunting: { level: 1, builtAt: at, collectedAt: at },
        }),
      ),
    ).toEqual(['serraria', 'caseiro']);
  });
  it('rótulo descreve o estado para leitor de tela', () => {
    expect(sceneLabel({ serraria: null })).toContain('vaga da Serraria livre');
    expect(sceneLabel({ serraria: 'obra' })).toContain('em obra');
    expect(sceneLabel({ serraria: 'n2' })).toContain('nível 2');
  });
  it('câmera do celular abaixo de 700 px de palco', () => {
    expect(pickCamera(390)).toBe('mobile');
    expect(pickCamera(699)).toBe('mobile');
    expect(pickCamera(700)).toBe('desktop');
    expect(pickCamera(0)).toBe('desktop');
  });
});

describe('pilha', () => {
  it('fundo, sombras, luzes e sprites do fundo para a frente, com a mistura certa', () => {
    const manifest = real('desktop');
    const stack = layerStack(manifest, { serraria: 'n1', caseiro: 'parado' });
    expect(stack[0]).toMatchObject({
      kind: 'fundo',
      file: 'bg.webp',
      blend: 'normal',
    });
    const kinds = stack.slice(1).map((item) => item.kind);
    const lastShadow = kinds.lastIndexOf('sombra');
    const firstLight = kinds.indexOf('luz');
    const firstSprite = kinds.indexOf('sprite');
    expect(lastShadow).toBeLessThan(firstSprite);
    if (firstLight >= 0) expect(firstLight).toBeLessThan(firstSprite);
    expect(
      stack
        .filter((i) => i.kind === 'sombra')
        .every((i) => i.blend === 'multiply'),
    ).toBe(true);
    expect(
      stack
        .filter((i) => i.kind === 'luz')
        .every((i) => i.blend === 'plus-lighter'),
    ).toBe(true);
    // A serraria está mais longe da câmera que o caseiro: o sprite dela vem antes.
    const sprites = stack.filter((i) => i.kind === 'sprite').map((i) => i.key);
    expect(sprites).toEqual(['serraria-sprite', 'caseiro-sprite']);
    expect(stack.some((i) => i.file.startsWith('serraria-n1-'))).toBe(true);
    expect(stack.some((i) => i.file.startsWith('serraria-n2-'))).toBe(false);
  });
  it('vaga livre mostra só fundo e caseiro; nível desconhecido é ignorado', () => {
    const manifest = real('mobile');
    const empty = layerStack(manifest, { serraria: null, caseiro: 'parado' });
    expect(empty.some((i) => i.key.startsWith('serraria'))).toBe(false);
    expect(empty.some((i) => i.key === 'caseiro-sprite')).toBe(true);
    const unknown = layerStack(manifest, { serraria: 'n9', caseiro: 'parado' });
    expect(unknown.some((i) => i.key.startsWith('serraria'))).toBe(false);
  });
});
