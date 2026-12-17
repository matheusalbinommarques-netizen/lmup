import { expect, test } from 'vitest';
import { backLinkFor, MISSIONS_BACK, rememberBack } from './backLink';

const url = (path: string) => new URL(path, 'http://127.0.0.1:5180');

test('cada tela de origem tem o próprio nome e guarda o endereço inteiro', () => {
  expect(backLinkFor(url('/'))).toEqual({ href: '/', label: 'Voltar ao Hoje' });
  expect(backLinkFor(url('/missoes?view=agenda&date=2026-12-18'))).toEqual({
    href: '/missoes?view=agenda&date=2026-12-18',
    label: 'Voltar à Semana',
  });
  expect(backLinkFor(url('/missoes'))).toEqual(MISSIONS_BACK);
  expect(backLinkFor(url('/projetos/3'))?.label).toBe('Voltar ao projeto');
  expect(backLinkFor(url('/evolucao?objetivo=a'))?.label).toBe(
    'Voltar ao objetivo',
  );
  expect(backLinkFor(url('/executar/7'))).toBeNull();
  expect(backLinkFor(url('/missao/7'))).toBeNull();
});

test('a origem sobrevive à ida e volta da execução e não passa para outra missão', () => {
  expect(rememberBack(7, undefined)).toEqual(MISSIONS_BACK);
  expect(rememberBack(7, url('/projetos/3')).href).toBe('/projetos/3');
  expect(rememberBack(7, url('/executar/7%3A2026-12-17')).href).toBe(
    '/projetos/3',
  );
  expect(rememberBack(8, url('/missao/7'))).toEqual(MISSIONS_BACK);
});
