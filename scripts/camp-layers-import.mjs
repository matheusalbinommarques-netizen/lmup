// Importa para static/art/camp-layers/ só as camadas que a fatia da Serraria usa,
// a partir dos resultados versionados da prova 3D→2D (docs/poc-3d-2d/escala/camadas).
// Não renderiza nada: copia os WebP já aprovados e grava um manifesto filtrado.
// Uso: node scripts/camp-layers-import.mjs [variante=ermos]
import { copyFile, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const variant = process.argv[2] ?? 'ermos';
const SLOTS = { serraria: ['obra', 'n1', 'n2'], caseiro: ['parado'] };
const source = join('docs', 'poc-3d-2d', 'escala', 'camadas', variant);
const target = join('static', 'art', 'camp-layers', variant);

for (const camera of ['desktop', 'mobile']) {
  const from = join(source, camera);
  const to = join(target, camera);
  const manifest = JSON.parse(await readFile(join(from, 'manifest.json'), 'utf8'));
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  const out = {
    size: manifest.size,
    camera,
    variant,
    source: `docs/poc-3d-2d/escala/camadas/${variant}/${camera}`,
    bg: { file: manifest.bg.webp.file, bytes: manifest.bg.webp.bytes },
    slots: {},
  };
  await copyFile(join(from, out.bg.file), join(to, out.bg.file));
  for (const [slot, levels] of Object.entries(SLOTS)) {
    const entry = manifest.slots[slot];
    if (!entry) throw Error(`Vaga ausente no manifesto: ${slot}`);
    out.slots[slot] = { order: entry.order_distance, levels: {} };
    for (const level of levels) {
      const layers = entry.levels[level];
      if (!layers) throw Error(`Nível ausente: ${slot}/${level}`);
      out.slots[slot].levels[level] = {};
      for (const [kind, layer] of Object.entries(layers)) {
        const file = layer.files.webp.file;
        await copyFile(join(from, file), join(to, file));
        out.slots[slot].levels[level][kind] = {
          box: layer.box,
          file,
          bytes: layer.files.webp.bytes,
        };
      }
    }
  }
  await writeFile(join(to, 'manifest.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`${variant}/${camera}: camadas importadas`);
}
