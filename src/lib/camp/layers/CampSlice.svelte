<script lang="ts">
  // Fatia da Serraria: cena em camadas + painel só com a Serraria. Carregado sob
  // demanda pelo Acampamento apenas em builds com VITE_CAMP_LAYERS.
  import type { Profile } from '$services/db';
  import CampLayers from './CampLayers.svelte';
  import CampBuildings from '../CampBuildings.svelte';

  let { profile }: { profile: Profile } = $props();
</script>

<CampLayers {profile} />
<CampBuildings {profile} only={['sawmill']} />
