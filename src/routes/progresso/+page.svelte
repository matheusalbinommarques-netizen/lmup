<script lang="ts">
  import Progress from '$lib/journey/Progress.svelte';
  import ProductivityIndicators from '$lib/journey/ProductivityIndicators.svelte';
  import { gameLayer } from '$services/gameLayer';
</script>

{#if $gameLayer === 'desligada'}<ProductivityIndicators />{:else}<Progress
  />{/if}
