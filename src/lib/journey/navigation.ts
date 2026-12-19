/**
 * Navegação (lote 6D-2): tudo o que se usa no dia fica a um clique. "Fazer",
 * "Planejar" e "Acompanhar" são só rótulos de grupo, nunca um passo. Os
 * endereços são os de sempre; Semana, Rotinas e Objetivos são vistas de telas
 * que já existiam.
 */
import type { GameLayer } from '$services/gameLayer';

export type Destination = {
  href: string;
  label: string;
  icon: string;
};
export type DestinationGroup = { label: string; links: Destination[] };

const TODAY: Destination = { href: '/', label: 'Hoje', icon: 'today' };
const WEEK: Destination = {
  href: '/missoes?view=agenda',
  label: 'Semana',
  icon: 'semana',
};
const EVOLUTION: Destination = {
  href: '/evolucao',
  label: 'Evolução',
  icon: 'evolucao',
};
export const JOURNEY: Destination = {
  href: '/perfil',
  label: 'Jornada',
  icon: 'mundo',
};
export const SETTINGS: Destination = {
  href: '/config',
  label: 'Configurações',
  icon: 'opcoes',
};
/** As quatro listas de "Planejar": lateral, folha e faixa do celular. */
export const planDestinations: Destination[] = [
  { href: '/missoes', label: 'Missões', icon: 'missions' },
  { href: '/missoes?view=routines', label: 'Rotinas', icon: 'rotina' },
  { href: '/projetos', label: 'Projetos', icon: 'projetos_navegacao' },
  { href: '/evolucao?view=objetivos', label: 'Objetivos', icon: 'meta' },
];

/**
 * Grupos da lateral por camada de jogo: a Jornada fica com os destinos só na
 * Completa. Na Discreta ela vai para o rodapé da lateral e para o topo do
 * celular; na Desligada some do menu.
 */
export function destinationGroups(layer: GameLayer): DestinationGroup[] {
  return [
    { label: 'Fazer', links: [TODAY, WEEK] },
    { label: 'Planejar', links: planDestinations },
    {
      label: 'Acompanhar',
      links: layer === 'completa' ? [EVOLUTION, JOURNEY] : [EVOLUTION],
    },
  ];
}

/** Barra do celular: "+" e "Planejar" entram entre estes destinos. */
export const barDestinations = { before: [TODAY, WEEK], after: [EVOLUTION] };

export const journeyTabs: { href: string; label: string }[] = [
  { href: '/perfil', label: 'Herói' },
  { href: '/acampamento', label: 'Acampamento' },
  { href: '/mundo', label: 'Mundo' },
  { href: '/loja', label: 'Loja' },
];

/** Telas da Evolução (lote 6D-4); o resto abre a partir delas. */
export const evolutionTabs: { href: string; label: string }[] = [
  { href: '/evolucao', label: 'Resumo' },
  { href: '/roda', label: 'Roda da Vida' },
  { href: '/indicadores', label: 'Indicadores' },
];

const under = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(prefix + '/'));

const tabRoutes: Record<string, string[]> = {
  '/perfil': ['/perfil', '/inventario', '/trofeus'],
  '/acampamento': ['/acampamento', '/aposentos', '/refugio', '/santuario'],
  '/mundo': ['/mundo', '/aventura', '/bestiario'],
  '/loja': ['/loja'],
};

/** Aba da Jornada da rota, ou null fora da Jornada. */
export function journeyTab(path: string): string | null {
  for (const [tab, routes] of Object.entries(tabRoutes))
    if (under(path, routes)) return tab;
  return null;
}

/** Aba da Evolução da tela; null nos objetivos e nas outras telas. */
export function evolutionTab(
  url: Pick<URL, 'pathname'> & {
    searchParams: Pick<URLSearchParams, 'get' | 'has'>;
  },
): string | null {
  if (activeDestination(url) !== EVOLUTION.href) return null;
  return (
    evolutionTabs.find((tab) => under(url.pathname, [tab.href]))?.href ?? null
  );
}

/** Destino marcado como atual para o endereço, ou null. */
export function activeDestination(
  url: Pick<URL, 'pathname'> & {
    searchParams: Pick<URLSearchParams, 'get' | 'has'>;
  },
): string | null {
  const path = url.pathname;
  const view = url.searchParams.get('view');
  if (path === '/') return TODAY.href;
  if (path === '/missoes' && view === 'agenda') return WEEK.href;
  if (path === '/missoes' && view === 'routines')
    return '/missoes?view=routines';
  if (
    under(path, [
      '/missoes',
      '/arquivo/missoes',
      '/revisoes',
      '/sessoes',
      '/sessao',
      '/missao',
      '/ocorrencia',
      '/executar',
    ])
  )
    return '/missoes';
  if (under(path, ['/projetos'])) return '/projetos';
  if (
    path === '/evolucao' &&
    (view === 'objetivos' || url.searchParams.has('objetivo'))
  )
    return '/evolucao?view=objetivos';
  if (
    under(path, [
      '/evolucao',
      '/roda',
      '/progresso',
      '/indicadores',
      '/revisao-semanal',
      '/revisao-estrategica',
    ])
  )
    return EVOLUTION.href;
  if (journeyTab(path)) return JOURNEY.href;
  return path === SETTINGS.href ? SETTINGS.href : null;
}

/**
 * Onde o campo de adicionar aparece: em qualquer tela, menos na execução
 * (tela de foco) e nas cenas de tela cheia do jogo.
 */
export const captureHidden = (path: string) =>
  under(path, ['/executar', '/acampamento', '/aposentos', '/mundo/campanha']);
