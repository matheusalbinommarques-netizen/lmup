<script lang="ts">
  import ProductivityProgress from './ProductivityProgress.svelte';
</script>

<!-- Camada Desligada (D-03): só os indicadores de produtividade. Nível,
     saldos e movimentos do jogo continuam guardados, sem aparecer. -->
<svelte:head><title>Indicadores · Level Me Up</title></svelte:head>
<header class="journey-heading collection-heading">
  <div>
    <h1>Indicadores</h1>
    <p>
      Planejado e realizado, tempo, rotinas e áreas. A camada de jogo está
      desligada; o que é do jogo continua guardado, sem aparecer.
    </p>
  </div>
  <a class="journey-link" href="/config">Configurações e backup →</a>
</header>
<ProductivityProgress />
