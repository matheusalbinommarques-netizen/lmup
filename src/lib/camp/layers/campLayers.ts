import type { CampBuildings } from '../buildings';

/**
 * Composição em camadas do Acampamento (arquitetura candidata, ver
 * docs/ARQUITETURA-ACAMPAMENTO-CAMADAS.md). Puro: nenhuma leitura de banco.
 * Cada vaga e nível tem até três camadas recortadas, compostas como
 * fundo × sombras + luzes, e depois os sprites do fundo para a frente.
 */
export type LayerKind = 'sombra' | 'luz' | 'sprite';
export type Box = [number, number, number, number];
export type Layer = { box: Box; file: string; bytes: number };
export type SlotLevels = Partial<Record<LayerKind, Layer>>;
export type CampManifest = {
  size: [number, number];
  camera: 'desktop' | 'mobile';
  variant: string;
  bg: { file: string; bytes: number };
  slots: Record<string, { order: number; levels: Record<string, SlotLevels> }>;
};
export type SceneState = Record<string, string | null>;
export type StackItem = {
  key: string;
  kind: LayerKind | 'fundo';
  file: string;
  box: Box;
  blend: 'normal' | 'multiply' | 'plus-lighter';
};

export const CAMP_LAYERS_VARIANT = 'ermos';
export const layersBase = (camera: CampManifest['camera']) =>
  `/art/camp-layers/${CAMP_LAYERS_VARIANT}/${camera}/`;
/** Abaixo desta largura do palco usa-se a câmera vertical do celular. */
export const MOBILE_BELOW = 700;
export const pickCamera = (width: number): CampManifest['camera'] =>
  width > 0 && width < MOBILE_BELOW ? 'mobile' : 'desktop';

const FILE = /^[a-z0-9-]+\.webp$/;
const isBox = (value: unknown): value is Box =>
  Array.isArray(value) &&
  value.length === 4 &&
  value.every((n) => Number.isSafeInteger(n) && n >= 0) &&
  value[2] > value[0] &&
  value[3] > value[1];

export function validateCampManifest(
  value: unknown,
): asserts value is CampManifest {
  const m = value as CampManifest | null;
  const fail = () => {
    throw Error('Manifesto da cena do acampamento inválido.');
  };
  if (!m || typeof m !== 'object') fail();
  if (
    !Array.isArray(m!.size) ||
    m!.size.length !== 2 ||
    !m!.size.every((n) => Number.isSafeInteger(n) && n > 0) ||
    !['desktop', 'mobile'].includes(m!.camera) ||
    !m!.bg ||
    !FILE.test(m!.bg.file) ||
    !m!.slots ||
    typeof m!.slots !== 'object'
  )
    fail();
  const [w, h] = m!.size;
  for (const slot of Object.values(m!.slots)) {
    if (!slot || !Number.isFinite(slot.order) || !slot.levels) fail();
    for (const layers of Object.values(slot.levels))
      for (const [kind, layer] of Object.entries(layers ?? {})) {
        if (!['sombra', 'luz', 'sprite'].includes(kind)) fail();
        if (!layer || !FILE.test(layer.file) || !isBox(layer.box)) fail();
        if (layer.box[2] > w || layer.box[3] > h) fail();
      }
  }
}

/**
 * Estado visual derivado só do estado real da construção (a mesma fonte do
 * painel e da economia). Nível 0 deixa a vaga livre; o caseiro fica parado no
 * pátio. 'obra' nunca vem daqui: é só a transição curta da tela.
 */
export function sceneState(buildings: CampBuildings | undefined): SceneState {
  const level = buildings?.sawmill?.level ?? 0;
  return {
    serraria: level >= 2 ? 'n2' : level === 1 ? 'n1' : null,
    caseiro: 'parado',
  };
}

const BLEND = {
  sombra: 'multiply',
  luz: 'plus-lighter',
  sprite: 'normal',
} as const;

/** Pilha ordenada: fundo, todas as sombras, todas as luzes, sprites do fundo para a frente. */
export function layerStack(
  manifest: CampManifest,
  state: SceneState,
): StackItem[] {
  const active = Object.entries(state)
    .filter(([slot, level]) => level && manifest.slots[slot]?.levels[level])
    .sort(([a], [b]) => manifest.slots[b].order - manifest.slots[a].order)
    .map(
      ([slot, level]) => [slot, manifest.slots[slot].levels[level!]] as const,
    );
  const [w, h] = manifest.size;
  const stack: StackItem[] = [
    {
      key: 'fundo',
      kind: 'fundo',
      file: manifest.bg.file,
      box: [0, 0, w, h],
      blend: 'normal',
    },
  ];
  for (const kind of ['sombra', 'luz', 'sprite'] as const)
    for (const [slot, layers] of active) {
      const layer = layers[kind];
      if (layer)
        stack.push({
          key: `${slot}-${kind}`,
          kind,
          file: layer.file,
          box: layer.box,
          blend: BLEND[kind],
        });
    }
  return stack;
}

/** Texto alternativo da cena: o estado de jogo que a imagem mostra. */
export function sceneLabel(state: SceneState) {
  const sawmill =
    state.serraria === 'obra'
      ? 'Serraria em obra'
      : state.serraria === 'n2'
        ? 'Serraria no nível 2'
        : state.serraria === 'n1'
          ? 'Serraria no nível 1'
          : 'vaga da Serraria livre';
  return `Acampamento: ${sawmill}; o caseiro no pátio.`;
}
