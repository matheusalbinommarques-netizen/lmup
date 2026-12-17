/** De onde a pessoa abriu uma missão (PRD-056): "Voltar" devolve para lá. */
export type BackLink = { href: string; label: string };

export const MISSIONS_BACK: BackLink = {
  href: '/missoes',
  label: 'Voltar às missões',
};

/** Rótulo da tela de origem; `null` quando ela não é um lugar para voltar. */
export function backLinkFor(url: URL): BackLink | null {
  const href = url.pathname + url.search;
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (path === '/') return { href, label: 'Voltar ao Hoje' };
  if (path === '/missoes')
    return url.searchParams.get('view') === 'agenda'
      ? { href, label: 'Voltar à Semana' }
      : { href, label: MISSIONS_BACK.label };
  if (path === '/evolucao')
    return url.searchParams.has('objetivo')
      ? { href, label: 'Voltar ao objetivo' }
      : url.searchParams.get('view') === 'objetivos'
        ? { href, label: 'Voltar aos objetivos' }
        : { href, label: 'Voltar à Evolução' };
  if (path === '/projetos') return { href, label: 'Voltar aos projetos' };
  if (/^\/projetos\/[^/]+$/.test(path))
    return { href, label: 'Voltar ao projeto' };
  if (path === '/roda') return { href, label: 'Voltar à Roda da Vida' };
  if (path === '/progresso') return { href, label: 'Voltar ao progresso' };
  if (path === '/revisao-semanal') return { href, label: 'Voltar à revisão' };
  return null;
}

let last: { taskId: number; link: BackLink } | undefined;

/**
 * Ir da missão para a execução e voltar não apaga a origem; abrir outra missão
 * por um caminho sem volta (ou recarregar) usa a lista de missões.
 */
export function rememberBack(taskId: number, from: URL | undefined): BackLink {
  const link = from ? backLinkFor(from) : null;
  if (link) last = { taskId, link };
  return last?.taskId === taskId ? last.link : MISSIONS_BACK;
}
