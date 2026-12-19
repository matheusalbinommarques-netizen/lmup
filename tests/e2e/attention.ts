import type { Page } from '@playwright/test';

/**
 * "Projetos que pedem atenção" fica no Hoje, nas duas larguras. A Evolução
 * deixou de repetir a lista no lote 6D-4.
 */
export const openAttention = (page: Page) => page.goto('/');
