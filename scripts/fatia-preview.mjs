// Prévia isolada da fatia vertical da Serraria (dados sintéticos, nunca a instalação).
// build: compila com VITE_CAMP_LAYERS e VITE_PREVIEW_TOOLS em <raiz>/build e
//        acrescenta a página de semeadura (tools/fatia/semear.html) e as camadas
//        da cena (tools/fatia/camp-layers), que não existem em nenhum outro build.
// serve: serve esse build na porta LMU_PREVIEW_PORT (5192 por padrão).
// A raiz padrão é build-fatia/ (fora do Git); LMU_FATIA_ROOT a troca.
import { spawn } from 'node:child_process';
import { copyFile, cp, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const mode = process.argv[2] ?? 'build';
if (!['build', 'serve'].includes(mode)) throw Error('Use build ou serve.');
const output = resolve(process.env.LMU_FATIA_ROOT ?? join(root, 'build-fatia'));
const build = join(output, 'build');
const port = process.env.LMU_PREVIEW_PORT ?? '5192';
if (port === '5174') throw Error('A porta 5174 é da instalação pessoal.');
const env = {
  ...process.env,
  VITE_CAMP_LAYERS: 'true',
  VITE_PREVIEW_TOOLS: 'true',
  LMU_FATIA_OUTPUT: build,
  LMU_BUILD_DIR: build,
  LMU_INSTALLATION_PROJECT: output,
  LMU_PREVIEW_PORT: port,
};
function run(file, args = []) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [file, ...args], {
      cwd: root,
      env,
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', fail);
    child.on('exit', (code) =>
      code === 0 ? done() : fail(Error('Prévia da fatia encerrou com código ' + code)),
    );
  });
}
if (mode === 'build') {
  await run('node_modules/vite/bin/vite.js', ['build']);
  await copyFile(join(root, 'tools', 'fatia', 'semear.html'), join(build, 'semear.html'));
  // Camadas da cena: só neste build (fora de static/, o build padrão não as leva).
  await cp(join(root, 'tools', 'fatia', 'camp-layers'), join(build, 'art', 'camp-layers'), {
    recursive: true,
  });
  await run('scripts/build-pwa.mjs');
} else {
  await stat(join(build, '200.html'));
  await run('scripts/serve-static.mjs');
}
