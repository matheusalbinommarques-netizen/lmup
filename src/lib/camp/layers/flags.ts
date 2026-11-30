// Fatia vertical da Serraria: opt-in só de build (vite.config.js `define`). Um
// build normal (o que vai para a instalação) não liga nenhuma das duas, e o
// código atrás delas nem entra no pacote; ver scripts/fatia-preview.mjs.
/** Cena do Acampamento em camadas + painel de construções (só a Serraria). */
export const CAMP_LAYERS: boolean = __LMU_CAMP_LAYERS__;
/** Ferramentas da prévia (semeadura e avanço do tempo). Nunca sem CAMP_LAYERS. */
export const PREVIEW_TOOLS: boolean = __LMU_PREVIEW_TOOLS__;
