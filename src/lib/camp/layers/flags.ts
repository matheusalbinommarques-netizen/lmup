// Fatia vertical da Serraria: opt-in só de build. Um build normal (o que vai
// para a instalação) não liga nenhuma das duas; ver scripts/fatia-preview.mjs.
/** Cena do Acampamento em camadas + painel de construções (só a Serraria). */
export const CAMP_LAYERS = import.meta.env.VITE_CAMP_LAYERS === 'true';
/** Ferramentas da prévia (avançar o tempo de produção). Nunca sem CAMP_LAYERS. */
export const PREVIEW_TOOLS =
  CAMP_LAYERS && import.meta.env.VITE_PREVIEW_TOOLS === 'true';
