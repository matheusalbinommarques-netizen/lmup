import { expect, test, type Page } from '@playwright/test';
import { campData, campPoint, campReady, campSeed } from '../camp-flow';

// Fatia vertical da Serraria (build com VITE_CAMP_LAYERS e VITE_PREVIEW_TOOLS).
// Dados só sintéticos, semeados pelos serviços reais (tools/fatia/semear.html).
const MISSION = 'Arrumar a bancada de trabalho';

async function seed(page: Page, cenario: string) {
  await page.goto(`/semear.html?cenario=${cenario}`);
  await page.waitForURL(
    cenario === 'inicio' ? /\/$/ : /\/acampamento\?scene=obras$/,
    {
      timeout: 30_000,
    },
  );
}
const scene = (page: Page) => page.getByTestId('camp-layers');
const panel = (page: Page) => page.getByRole('region', { name: 'Construções' });
const sawmill = (page: Page) =>
  panel(page).getByRole('listitem', { name: 'Serraria' });
const receipts = async (page: Page, prefix: string) =>
  (await campData(page)).audit.filter((row: { id: string }) =>
    row.id.startsWith(prefix),
  );

async function noHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
}

test('missão → ouro → Serraria → cena muda → produção offline → coleta única', async ({
  page,
}, info) => {
  await seed(page, 'inicio');
  // 1. Conclui a missão no Hoje: o ouro vem da economia, com recibo da missão.
  const before = (await campData(page)).profile.gold;
  expect(before).toBeLessThan(150);
  await page.getByRole('button', { name: `Concluir ${MISSION}` }).click();
  await expect(page.locator('.undo-toast')).toContainText(
    `“${MISSION}” concluída.`,
  );
  const afterMission = (await campData(page)).profile.gold;
  expect(afterMission).toBeGreaterThanOrEqual(150);

  // 2. O Centro pintado continua com todos os acessos e ganha Obras; a cena
  // em camadas não fica mais empilhada nele.
  await page.goto('/acampamento');
  await campReady(page);
  await expect(page.getByTestId('camp-layers')).toHaveCount(0);
  for (const id of [
    'caretaker',
    'interior',
    'bestiary',
    'garden',
    'preparation',
    'obras',
  ])
    await expect(page.getByTestId('point-' + id)).toBeAttached();
  await campPoint(page, 'obras', 'Obras');
  await expect(page).toHaveURL(/scene=obras/);
  await expect(
    page.getByRole('heading', { name: 'Obras', level: 1 }),
  ).toBeVisible();
  await expect(scene(page)).toHaveAttribute('data-state', 'vazio');
  await expect(scene(page)).toHaveAttribute(
    'data-camera',
    info.project.name.includes('mobile') ? 'mobile' : 'desktop',
  );
  await expect(scene(page)).toHaveAttribute(
    'aria-label',
    /vaga da Serraria livre/,
  );
  await expect(page.getByTestId('camp-resources')).toContainText(
    `Ouro ${afterMission}`,
  );
  await expect(panel(page).getByRole('listitem')).toHaveCount(1);
  await expect(panel(page)).not.toContainText('Campo de caça');
  await noHorizontalScroll(page);

  // 3. Construir com clique duplo cobra uma vez; a cena passa pela obra e chega ao nível 1.
  await sawmill(page).getByRole('button', { name: 'Construir' }).dblclick();
  await expect(scene(page)).toHaveAttribute('data-state', 'obra');
  await expect(scene(page)).toHaveAttribute('data-state', 'n1');
  await expect(
    scene(page).locator('img[data-layer="serraria-sprite"]'),
  ).toHaveAttribute('src', /serraria-n1-sprite\.webp$/);
  await expect(sawmill(page)).toContainText('Nível 1');
  let data = await campData(page);
  expect(data.profile.gold).toBe(afterMission - 150);
  expect(await receipts(page, 'camp-building:sawmill:')).toHaveLength(1);

  // 4. Recarregar mantém a área Obras e mostra direto o estado real (sem repetir a obra).
  await page.reload();
  await expect(scene(page)).toHaveAttribute('data-state', 'n1');
  // Ida e volta: Centro e de novo Obras, sem perder o estado.
  await page.getByRole('button', { name: '‹ Voltar ao Centro' }).click();
  await campReady(page);
  await expect(page.getByTestId('camp-layers')).toHaveCount(0);
  await campPoint(page, 'obras', 'Obras');
  await expect(scene(page)).toHaveAttribute('data-state', 'n1');

  // 5. Produção offline: nada antes de 1 dia; a coleta credita uma vez.
  await expect(
    sawmill(page).getByRole('button', { name: 'Coletar 0 Madeira' }),
  ).toBeDisabled();
  const tools = page.getByText('Ferramentas da prévia · dados sintéticos');
  await tools.click();
  await page.getByRole('button', { name: 'Avançar 1 dia' }).click();
  await sawmill(page)
    .getByRole('button', { name: 'Coletar 10 Madeira' })
    .click();
  await expect(panel(page)).toContainText('+10 Madeira coletados.');
  await expect(
    sawmill(page).getByRole('button', { name: 'Coletar 0 Madeira' }),
  ).toBeDisabled();
  data = await campData(page);
  expect(data.profile.materials.wood).toBe(10);
  expect(await receipts(page, 'camp-production:sawmill:')).toHaveLength(1);
  await expect(page.getByTestId('camp-resources')).toContainText('Madeira 10');

  // 6. Teto de 60: sete dias depois só cabe o que falta no estoque.
  for (let day = 0; day < 7; day++)
    await page.getByRole('button', { name: 'Avançar 1 dia' }).click();
  await expect(
    sawmill(page).getByRole('button', { name: 'Coletar 50 Madeira' }),
  ).toBeEnabled();

  // 7. Saldo insuficiente: melhoria desligada, custo em falta destacado.
  await expect(
    sawmill(page).getByRole('button', { name: 'Melhorar' }),
  ).toBeDisabled();
  await expect(sawmill(page).locator('.missing').first()).toBeVisible();
});

test('melhoria: coleta, paga pelo razão, cena vai ao nível 2 e o nível 3 espera o ferro', async ({
  page,
}) => {
  await seed(page, 'serraria-2-dias');
  await expect(scene(page)).toHaveAttribute('data-state', 'n1');
  await sawmill(page)
    .getByRole('button', { name: 'Coletar 20 Madeira' })
    .click();
  await expect(page.getByTestId('camp-resources')).toContainText('Madeira 40');
  const gold = (await campData(page)).profile.gold;
  await sawmill(page).getByRole('button', { name: 'Melhorar' }).dblclick();
  await expect(scene(page)).toHaveAttribute('data-state', 'n2');
  await expect(sawmill(page)).toContainText('Nível 2');
  await expect(sawmill(page)).toContainText('ferro');
  const data = await campData(page);
  expect(data.profile.gold).toBe(gold - 900);
  expect(data.profile.materials).toMatchObject({ wood: 0, stone: 0 });
  expect(
    (await receipts(page, 'camp-building:sawmill:'))
      .map((r: { id: string }) => r.id)
      .sort(),
  ).toEqual(['camp-building:sawmill:1', 'camp-building:sawmill:2']);
  await page.reload();
  await expect(scene(page)).toHaveAttribute('data-state', 'n2');
  await expect(scene(page)).toHaveAttribute('aria-label', /nível 2/);
  await noHorizontalScroll(page);
});

test('camadas Discreta e Desligada: a missão continua creditando e nada da fatia aparece no Hoje', async ({
  page,
}) => {
  await seed(page, 'inicio');
  for (const layer of ['discreta', 'desligada'] as const) {
    await campSeed(page, { gameLayer: layer });
    await page.goto('/');
    await expect(page.getByTestId('camp-layers')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Construções' })).toHaveCount(
      0,
    );
    // Jornada só fica na navegação principal na camada Completa.
    await expect(
      page
        .getByRole('navigation')
        .first()
        .getByRole('link', { name: 'Jornada', exact: true }),
    ).toHaveCount(0);
  }
  const gold = (await campData(page)).profile.gold;
  await page.getByRole('button', { name: `Concluir ${MISSION}` }).click();
  await expect(page.locator('.undo-toast')).toContainText('concluída');
  expect((await campData(page)).profile.gold).toBeGreaterThan(gold);
});
