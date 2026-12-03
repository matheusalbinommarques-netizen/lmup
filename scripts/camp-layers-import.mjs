// Importa para tools/fatia/camp-layers/ só as camadas que a fatia da Serraria usa.
// Não renderiza nada: copia WebP já gerados pelo pipeline da prova
// (tools/scene-poc/camp/compose.py extract) e grava um manifesto filtrado.
// Esses arquivos ficam fora de static/: só o build da fatia os copia
// (scripts/fatia-preview.mjs), então o build padrão não cresce.
//
// Uso: node scripts/camp-layers-import.mjs <desktop|mobile> [pasta_origem] [variante=ermos]
//   pasta_origem padrão: docs/poc-3d-2d/escala/camadas/<variante>/<câmera>
import { copyFile, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const camera = process.argv[2];
if (!['desktop', 'mobile'].includes(camera)) throw Error('Use desktop ou mobile.');
const variant = process.argv[4] ?? 'ermos';
const from =
  process.argv[3] ?? join('docs', 'poc-3d-2d', 'escala', 'camadas', variant, camera);
const SLOTS = { serraria: ['obra', 'n1', 'n2'], caseiro: ['parado'] };
const to = join('tools', 'fatia', 'camp-layers', variant, camera);

const manifest = JSON.parse(await readFile(join(from, 'manifest.json'), 'utf8'));
await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
const out = {
  size: manifest.size,
  camera,
  variant,
  source: manifest.camera ? `câmera ${manifest.camera} da cena camp.json` : from,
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
console.log(`${variant}/${camera}: camadas importadas de ${from}`);
