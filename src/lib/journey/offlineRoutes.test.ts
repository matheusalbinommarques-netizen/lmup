import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Rota nova fora da lista do worker abre com rede e falha sem ela (lote 5C).
describe('rotas sem rede', () => {
  it('toda página fixa do app está na lista do service worker', () => {
    const source = readFileSync('pwa/worker.js', 'utf8');
    const [, pattern] = source.match(/const route =\s*\/(.+)\/;/)!;
    const route = new RegExp(pattern);
    const pages = readdirSync('src/routes', { recursive: true })
      .map((file) => String(file).replaceAll('\\', '/'))
      .filter((file) => file.endsWith('+page.svelte') && !file.includes('['))
      .map((file) => '/' + file.replace(/\/?\+page\.svelte$/, ''));
    expect(pages.length).toBeGreaterThan(10);
    expect(pages.filter((page) => !route.test(page))).toEqual([]);
  });
});
