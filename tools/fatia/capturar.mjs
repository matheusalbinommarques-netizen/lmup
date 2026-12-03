// Capturas da prévia da fatia da Serraria: desktop e celular, estados vazio, nível 1 e nível 2.
// Requer a prévia servindo (npm run preview:fatia, porta 5192 por padrão).
// Uso: node tools/fatia/capturar.mjs <pasta_saida> [url_base=http://127.0.0.1:5192]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const out = process.argv[2];
const base = process.argv[3] ?? 'http://127.0.0.1:5192';
if (!out) throw Error('Informe a pasta de saída.');
if (base.includes(':5174')) throw Error('A porta 5174 é da instalação pessoal.');
await mkdir(out, { recursive: true });
const states = { vazio: 'inicio', n1: 'serraria-2-dias', n2: 'serraria-n2' };
const devices = {
  desktop: { viewport: { width: 1440, height: 1000 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const browser = await chromium.launch();
for (const [device, options] of Object.entries(devices)) {
  for (const [state, scenario] of Object.entries(states)) {
    const context = await browser.newContext({ ...options, locale: 'pt-BR', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`${base}/semear.html?cenario=${scenario}`);
    await page.waitForURL(scenario === 'inicio' ? /\/$/ : /scene=obras$/, { timeout: 30000 });
    if (scenario === 'inicio') await page.goto(`${base}/acampamento?scene=obras`);
    const scene = page.getByTestId('camp-layers');
    await scene.waitFor();
    await page.waitForFunction(
      (want) => {
        const el = document.querySelector('[data-testid=camp-layers]');
        return el?.getAttribute('data-state') === want && [...el.querySelectorAll('img')].every((i) => i.complete && i.naturalWidth);
      },
      state,
      { timeout: 15000 },
    );
    const section = page.locator('.obras-stage');
    await section.scrollIntoViewIfNeeded();
    await section.screenshot({ path: `${out}/${device}-${state}.png` });
    console.log(device, state, 'câmera', await scene.getAttribute('data-camera'));
    if (state === 'vazio') {
      // Centro pintado com o acesso às Obras (cena antiga preservada).
      await page.getByRole('button', { name: '‹ Voltar ao Centro' }).click();
      await page.getByTestId('point-caretaker').waitFor({ state: 'attached' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${out}/${device}-centro.png` });
    }
    await context.close();
  }
}
await browser.close();
