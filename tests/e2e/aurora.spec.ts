import { expect, test } from '@playwright/test';

test('o exemplo é editável e fechar sem salvar mantém o dia vazio', async ({
  page,
}) => {
  await page.goto('/');
  const idea = page.getByRole('button', {
    name: 'Estudar uma ideia',
    exact: true,
  });
  await expect(idea).toBeVisible();
  await idea.focus();
  await page.keyboard.press('Enter');
  const title = page.getByLabel('O que você quer fazer?');
  await expect(title).toHaveValue('Ler duas páginas e anotar uma ideia');
  await expect(title).toBeEditable();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page
    .locator('.today-hero')
    .getByRole('button', { name: 'Nova missão' })
    .click();
  await expect(title).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(idea).toBeVisible();
  await expect(page.locator('.day-row')).toHaveCount(0);
});

test('a ilustração de Védria acompanha o horário local e mantém a ação visível', async ({
  page,
}) => {
  for (const [time, image] of [
    ['05:59', 'vedria-luar.webp'],
    ['06:00', 'vedria-banner.webp'],
    ['18:00', 'vedria-luar.webp'],
  ] as const) {
    await page.clock.setFixedTime(new Date(`2026-12-21T${time}:00-03:00`));
    await page.goto('/');
    const hero = page.locator('.today-hero');
    await expect(
      hero.getByRole('button', { name: 'Nova missão' }),
    ).toBeInViewport();
    await expect
      .poll(() =>
        hero
          .locator('img[fetchpriority="high"]')
          .evaluate((img: HTMLImageElement) =>
            img.naturalWidth ? img.currentSrc.split('/').pop() : '',
          ),
      )
      .toBe(image);
  }
});

test('a seleção da área não muda o nome acessível do botão', async ({
  page,
}) => {
  await page.goto('/');
  const area = page.getByRole('button', { name: 'Saúde', exact: true });
  await area.click();
  await expect(area).toHaveAttribute('aria-pressed', 'true');
  await area.click();
  await expect(area).toHaveAttribute('aria-pressed', 'false');
});

test('a navegação ativa e as conquistas cabem mesmo com o texto ampliado', async ({
  page,
}) => {
  const mobile = page.viewportSize()!.width <= 760;
  if (mobile) {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/evolucao?view=objetivos');
    const active = page
      .getByRole('navigation', { name: 'Planejar', exact: true })
      .getByRole('link', { name: 'Objetivos' });
    await expect(active).toBeInViewport({ ratio: 1 });
  }
  await page.goto('/perfil');
  await expect(
    page.getByRole('heading', { name: 'Herói', level: 1 }),
  ).toBeVisible();
  await page.addStyleTag({ content: 'html {font-size: 200% !important}' });
  await expect(page.locator('.gear')).toBeVisible();
  await expect(page.locator('.achievements')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '.gear, .portrait, .emblems li, .xp, .level-row',
      ),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className),
  );
  expect(overflow).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
});
