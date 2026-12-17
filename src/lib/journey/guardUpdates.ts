import { onMount } from 'svelte';
import { beforeNavigate } from '$app/navigation';
import { registerUpdateGuard } from '$services/updateSafety';
export function guardUpdates(pending: () => boolean) {
  onMount(() => registerUpdateGuard(pending));
}
/**
 * Há algo escrito que ainda não foi guardado (PRD-069): recarregar ou fechar
 * a aba mostra o aviso do navegador, e trocar de tela pergunta antes.
 * `keeps` diz quando a navegação não fecha o formulário (só muda o endereço).
 */
export function warnUnsaved(
  unsaved: () => boolean,
  keeps: (to: URL) => boolean = () => false,
) {
  beforeNavigate((navigation) => {
    if (navigation.type === 'leave' || !unsaved()) return;
    if (navigation.to && keeps(navigation.to.url)) return;
    if (!confirm('O que você escreveu ainda não foi guardado. Sair mesmo?'))
      navigation.cancel();
  });
  onMount(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  });
}
