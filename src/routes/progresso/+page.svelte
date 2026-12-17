<script lang="ts">
  import Progress from '$lib/journey/Progress.svelte';
  import Indicators from '$lib/journey/Indicators.svelte';
  import { gameLayer } from '$services/gameLayer';
</script>

{#if $gameLayer === 'desligada'}<Indicators />{:else}<Progress />{/if}
