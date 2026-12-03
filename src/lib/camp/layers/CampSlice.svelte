<script lang="ts">
  // Fatia da Serraria: área Obras do Acampamento (solução transitória, opção A
  // de docs/AUDITORIA-ACAMPAMENTO-CENAS.md). Carregada sob demanda pelo
  // Acampamento apenas em builds com VITE_CAMP_LAYERS.
  import type { Profile } from '$services/db';
  import CampLayers from './CampLayers.svelte';
  import CampBuildings from '../CampBuildings.svelte';

  let {
    profile,
    title,
    subtitle,
    onCenter,
  }: {
    profile: Profile;
    title: string;
    subtitle: string;
    onCenter: () => void;
  } = $props();
</script>

<section
  class="obras-stage"
  aria-labelledby="obras-title"
  data-testid="camp-scene"
  data-scene="obras"
>
  <header class="obras-heading">
    <h1 id="obras-title" tabindex="-1">{title}</h1>
    <p>{subtitle}</p>
    <button onclick={onCenter}>‹ Voltar ao Centro</button>
  </header>
  <CampLayers {profile} />
  <CampBuildings {profile} only={['sawmill']} />
</section>

<style>
  /* Fluxo normal: num grid, a cena e o painel (margin auto) encolheriam. */
  .obras-stage {
    display: block;
    padding-bottom: 8px;
  }
  .obras-heading {
    display: grid;
    justify-items: center;
    gap: 6px;
    max-width: 960px;
    width: 100%;
    margin: 16px auto 0;
    padding: 0 16px;
    text-align: center;
    color: #ece4d0;
  }
  .obras-heading h1 {
    margin: 0;
    font: 500 2rem var(--lmu-display, serif);
  }
  .obras-heading p {
    margin: 0;
  }
  .obras-heading button {
    min-height: 44px;
    padding: 8px 14px;
    border: 1px solid #c9a35c88;
    border-radius: 8px;
    background: #0c1b1e;
    color: #ece4d0;
    font: inherit;
    cursor: pointer;
  }
</style>
