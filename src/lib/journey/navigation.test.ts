import { describe, expect, it } from 'vitest';
import {
  activeDestination,
  captureHidden,
  destinationGroups,
  evolutionTab,
  journeyTab,
} from './navigation';

const url = (path: string) => new URL(path, 'http://127.0.0.1');

describe('navegação em Fazer, Planejar e Acompanhar', () => {
  it('deixa cada destino a um clique, em três grupos', () => {
    expect(
      destinationGroups('completa').map((group) => [
        group.label,
        group.links.map((link) => link.label),
      ]),
    ).toEqual([
      ['Fazer', ['Hoje', 'Semana']],
      ['Planejar', ['Missões', 'Rotinas', 'Projetos', 'Objetivos']],
      ['Acompanhar', ['Evolução', 'Jornada']],
    ]);
  });

  it('todo destino marca a si mesmo como atual', () => {
    for (const { links } of destinationGroups('completa'))
      for (const { href } of links)
        expect(activeDestination(url(href))).toBe(href);
  });

  it.each([
    ['/missoes?view=agenda&mode=day&date=2026-12-18', '/missoes?view=agenda'],
    ['/missoes?view=semdia', '/missoes'],
    ['/missoes?view=areas', '/missoes'],
    ['/missao/4', '/missoes'],
    ['/executar/abc', '/missoes'],
    ['/revisoes', '/missoes'],
    ['/projetos/3', '/projetos'],
    ['/evolucao?objetivo=a', '/evolucao?view=objetivos'],
    ['/roda', '/evolucao'],
    ['/progresso', '/evolucao'],
    ['/indicadores', '/evolucao'],
    ['/revisao-semanal', '/evolucao'],
    ['/revisao-estrategica', '/evolucao'],
    ['/inventario', '/perfil'],
    ['/aposentos', '/perfil'],
    ['/mundo/campanha', '/perfil'],
    ['/loja', '/perfil'],
    ['/config', '/config'],
    ['/cla', null],
    ['/missoesx', null],
  ])('%s marca %s', (path, expected) => {
    expect(activeDestination(url(path))).toBe(expected);
  });

  it.each([
    ['/evolucao', '/evolucao'],
    ['/roda', '/roda'],
    ['/indicadores', '/indicadores'],
    ['/evolucao?view=objetivos', null],
    ['/evolucao?objetivo=a', null],
    ['/revisao-semanal', null],
    ['/progresso', null],
    ['/', null],
  ])('%s abre na aba %s da Evolução', (path, expected) => {
    expect(evolutionTab(url(path))).toBe(expected);
  });

  it.each([
    ['/trofeus', '/perfil'],
    ['/aposentos', '/acampamento'],
    ['/mundo/campanha', '/mundo'],
    ['/bestiario', '/mundo'],
    ['/loja', '/loja'],
    ['/roda', null],
  ])('aba da Jornada de %s é %s', (path, expected) => {
    expect(journeyTab(path)).toBe(expected);
  });

  it('a Jornada só fica entre os destinos na camada Completa', () => {
    const labels = (layer: Parameters<typeof destinationGroups>[0]) =>
      destinationGroups(layer).flatMap((group) =>
        group.links.map((link) => link.label),
      );
    expect(labels('completa')).toContain('Jornada');
    expect(labels('discreta')).not.toContain('Jornada');
    expect(labels('desligada')).not.toContain('Jornada');
  });

  it.each([
    ['/', false],
    ['/projetos/3', false],
    ['/perfil', false],
    ['/executar/abc', true],
    ['/acampamento', true],
    ['/mundo/campanha', true],
  ])('campo de adicionar em %s: escondido = %s', (path, hidden) => {
    expect(captureHidden(path)).toBe(hidden);
  });
});
