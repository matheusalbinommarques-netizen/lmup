import { expect, test } from '@playwright/test';
import { campBuy, campReady, campSeed } from './camp-flow';

// Onda E: a lógica das construções existe, mas a interface (painel e cena em
// camadas) fica atrás da flag VITE_CAMP_LAYERS, desligada no build normal. A
// jornada completa é testada no build da fatia (tests/e2e/fatia/).
test('sem a flag, o acampamento construído não mostra construções, cena em camadas nem ferramentas da prévia', async ({
  page,
}) => {
  await page.goto('/acampamento');
  await campReady(page);
  await campSeed(page, { gold: 600 });
  await campReady(page);
  await campBuy(page);
  await expect(page.getByRole('region', { name: 'Construções' })).toHaveCount(
    0,
  );
  await expect(page.getByTestId('camp-layers')).toHaveCount(0);
  await expect(page.getByText('Ferramentas da prévia')).toHaveCount(0);
  // A semeadura sintética da prévia não existe neste build.
  const seed = await page.request.get('/semear.html');
  expect(await seed.text()).not.toContain('Semeando a prévia da Serraria');
  expect(await page.evaluate(() => '__lmuFatiaSeed' in window)).toBe(false);
  // Sem a flag não há área Obras: nem ponto no Centro, nem pela URL.
  await expect(page.getByTestId('point-obras')).toHaveCount(0);
  await page.goto('/acampamento?scene=obras');
  await expect(page.getByTestId('camp-scene')).toHaveAttribute(
    'data-scene',
    'center',
  );
});
