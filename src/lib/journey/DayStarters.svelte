<script lang="ts">
  import {
    missionStarters,
    type MissionStarter,
  } from '$lib/content/experience';
  import Icon from '$lib/ui/Icon.svelte';
  let { onpick }: { onpick: (starter: MissionStarter) => void } = $props();
</script>

<section class="starters" aria-labelledby="day-ideas">
  <div class="copy">
    <h3 id="day-ideas">Comece com uma ideia</h3>
    <p>Escolha um exemplo e ajuste os passos antes de salvar.</p>
    <div class="choices">
      {#each missionStarters as item (item.key)}
        <button
          type="button"
          aria-haspopup="dialog"
          onclick={() => onpick(item)}
        >
          <Icon
            size={19}
            name={item.key === 'study'
              ? 'book'
              : item.key === 'project'
                ? 'projects'
                : 'house'}
          />
          <span>{item.label}</span>
          <Icon name="arrow" size={16} />
        </button>
      {/each}
    </div>
  </div>
</section>

<style>
  .starters {
    margin-top: 14px;
    overflow: hidden;
    border: 1px solid var(--lmu-line);
    border-radius: 16px;
    background:
      linear-gradient(90deg, #0c2029f5 0%, #0b2029ec 33%, #0a1e2730 76%),
      url('/art/ui/mesa-do-cartografo.webp') right center / cover no-repeat,
      var(--lmu-surface);
    container-type: inline-size;
  }
  .copy {
    padding: clamp(20px, 4cqi, 36px);
    max-width: 23rem;
  }
  h3 {
    font: 650 1.7rem/1.12 var(--lmu-display);
    margin: 0;
    color: #fff0d6;
  }
  p {
    font-size: 0.9375rem;
    line-height: 1.45;
    color: #c0d1d4;
    margin: 8px 0 20px;
    max-width: 28ch;
  }
  .choices {
    display: grid;
    gap: 8px;
    max-width: 17rem;
  }
  button {
    min-width: 0;
    min-height: 46px;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 9px 13px;
    font: 550 0.9375rem/1.35 var(--lmu-font);
    text-align: left;
    color: #f8f2e8;
    background: #102830ed;
    border: 1px solid #55727b;
    border-radius: 10px;
    cursor: pointer;
  }
  button span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  button :global(svg) {
    color: #92d9c7;
    flex: none;
  }
  button :global(svg:last-child) {
    color: #c0d5d6;
  }
  button:hover,
  button:focus-visible {
    border-color: var(--lmu-positive);
    background: #203e45;
  }
  @container (max-width: 30rem) {
    .copy {
      background: linear-gradient(90deg, #0b2029e6, #0b202977);
      padding: 18px 16px;
    }
    .choices {
      max-width: none;
    }
    button {
      min-height: 44px;
      gap: 8px;
    }
    p {
      margin-bottom: 14px;
    }
  }
  :global(
      :root:is(
        [data-neuro-focus='true'],
        [data-neuro-low-stimulus='true'],
        [data-game-layer='desligada']
      )
    )
    .starters {
    background: var(--lmu-surface);
  }
</style>
