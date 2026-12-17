<script lang="ts">
  // Cronômetro ligado em outra tela (PRD-013): mostra o tempo e leva de volta.
  import {
    elapsedMs,
    formatElapsed,
    type TimerState,
  } from '$lib/journey/executionTimer';
  let {
    timer,
    title,
    onopen,
  }: { timer: TimerState; title: string; onopen?: () => void } = $props();
  let now = $state(new Date());
  const running = $derived(!!timer.runningSince);
  $effect(() => {
    now = new Date();
    if (!timer.runningSince) return;
    const clock = setInterval(() => (now = new Date()), 1000);
    return () => clearInterval(clock);
  });
</script>

<button
  type="button"
  aria-label={`Cronômetro ${running ? 'contando' : 'pausado'}: voltar para ${title}`}
  onclick={onopen}
  >Cronômetro {running ? 'contando' : 'pausado'}<span aria-hidden="true"
    >{` · ${formatElapsed(elapsedMs(timer, now))}`}</span
  ></button
>

<style>
  button {
    min-height: 24px;
    padding: 0 8px;
    border: 1px solid #9fd6c866;
    border-radius: 999px;
    background: none;
    color: #9fd6c8;
    font: 600 0.8rem var(--lmu-font);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  button:hover {
    text-decoration: underline;
  }
</style>
