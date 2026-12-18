import { writable } from 'svelte/store';
import type { CaptureFallback } from '$services/capture';

/**
 * Uma tela pede a janela de adicionar já com o destino dela, como "Adicionar
 * neste dia" na Semana. A janela consome o pedido ao abrir.
 */
export const captureRequest = writable<CaptureFallback | null>(null);
