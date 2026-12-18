import { expect, test } from '@playwright/test';

// D03: escala de botões em Hoje, Missões e revisão semanal. Dados sintéticos.
test('botões migrados seguem a escala s/m/l, com a mesma família e toque de 44 px no celular', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Hoje', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('LevelMeUpDB');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('tasks', 'readwrite');
          const today = new Date().toLocaleDateString('sv-SE');
          for (const id of [930, 931])
            tx.objectStore('tasks').put({
              id,
              title: 'Missão da escala ' + id,
              xp: 50,
              effort: 'small',
              rarity: 'common',
              status: 'available',
              completed: false,
              // Uma sem dia: a lista oferece "Hoje" na própria linha.
              plannedDate: id === 930 ? today : null,
              createdAt: new Date().toISOString(),
            });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  const mobile = info.project.name === 'mobile';
  const expected = { s: mobile ? 44 : 36, m: 44, l: 48 };
  // Hoje (6D-2) e Missões (6D-3) ficaram na escala m; o botão grande segue
  // nos passos da revisão semanal.
  for (const [path, main, small] of [
    ['/', '.next-start .lmu-button--m', true],
    ['/missoes', 'main .lmu-button--m', true],
    ['/revisao-semanal', 'main .lmu-button--l', false],
  ] as const) {
    await page.goto(path);
    await expect(page.locator(main).first()).toBeVisible();
    // Each list has at least one small button once its data has loaded.
    if (small)
      await expect(page.locator('main .lmu-button--s').first()).toBeVisible();
    const sized = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'main :is(.lmu-button--s, .lmu-button--m, .lmu-button--l)',
        ),
      ]
        .filter((node) => node.getClientRects().length)
        .map((node) => ({
          size: (node.className.match(/lmu-button--([sml])\b/) ?? [])[1],
          height: node.getBoundingClientRect().height,
          family: getComputedStyle(node).fontFamily,
        })),
    );
    expect(sized.length, path).toBeGreaterThanOrEqual(small ? 2 : 1);
    expect(new Set(sized.map((row) => row.family)).size, path).toBe(1);
    for (const row of sized)
      expect(row.height, `${path} ${row.size}`).toBeGreaterThanOrEqual(
        expected[row.size as keyof typeof expected] - 0.5,
      );
  }
});
