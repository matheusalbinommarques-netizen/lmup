<script lang="ts">
  import Artwork from '$lib/ui/Artwork.svelte';
  import type { HeroSlot } from './heroSlots';
  let {
    slots,
    selectedKey = '',
    onselect,
    children,
  }: {
    slots: HeroSlot[];
    selectedKey?: string;
    onselect: (key: string) => void;
    children?: import('svelte').Snippet;
  } = $props();
  const byKey = $derived(Object.fromEntries(slots.map((s) => [s.key, s])));
  const left = ['helm', 'armor', 'ring'],
    right = ['amulet', 'weapon', 'bag'];
</script>

{#snippet silhouette(key: string)}
  <svg
    class="silhouette"
    viewBox="0 0 48 48"
    width="48"
    height="48"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linejoin="round"
    stroke-linecap="round"
    aria-hidden="true"
    focusable="false"
  >
    {#if key === 'helm'}
      <path
        d="M10 21C10 12 16 7 24 7s14 5 14 14l2 14-11 7V29l6-5-9 2-2 9-2-9-9-2 6 5v13L8 35z"
      />
      <path
        d="M10 21l10 1 4 2 4-2 10-1M21 17 22 5l2-2 2 2 1 12M13 31l-1 3 3 2m20-5 1 3-3 2"
      />
    {:else if key === 'armor'}
      <path
        d="M18 6q6 7 12 0l7 3q-7 8 0 14l-4 8 1 8-10 5-10-5 1-8-4-8q7-6 0-14z"
      />
      <path
        d="M11 9Q6 9 3 19l8 4m26-14q5 0 8 10l-8 4M16 13l8 6 8-6m-8 6v8M12 24l12 6 12-6M15 32l9 4 9-4"
      />
    {:else if key === 'ring'}
      <path d="M15 17a16 16 0 1 0 18 0M20 21a11 11 0 1 0 8 0" />
      <path
        d="M12 11l6-7h12l6 7-12 12zM12 11h24M24 4l-5 7 5 12 5-12zM7 7v6m-3-3h6m30 3v5m-2.5-2.5h5"
      />
    {:else if key === 'amulet'}
      <path
        d="M4 5c6 9 12 12 17 14M44 5c-6 9-12 12-17 14M9 4q8 9 15 10 7-1 15-10"
      />
      <circle cx="24" cy="18" r="3" />
      <path
        d="M24 21l11 9-11 14-11-14zM24 26l6 5-6 8-6-8zM24 26v13M10 25v6m-3-3h6m25-3v6m-3-3h6"
      />
    {:else if key === 'weapon'}
      <path d="M15 27 33 7l11-3-3 11-20 18zM18 30 38 10" />
      <path
        d="M6 23l7 1 11 11 1 7-5-3-1-4-6-6-4-1zM13 30l-7 7 5 5 7-7M7 38l-4 2 5 5 2-4M10 34l4 4"
      />
    {:else if key === 'bag'}
      <path d="M18 8q0-5 6-5t6 5M13 9h22q6 0 6 6v4l-17 6-17-6v-4q0-6 6-6z" />
      <path
        d="M9 20v18q0 4 5 4h20q5 0 5-4V20M9 24H4v12h5m30-12h5v12h-5M15 31h18v7H15zM15 14v12m18-12v12"
      />
      <rect x="21" y="21" width="6" height="7" rx="1" fill="var(--lmu-bg)" />
    {/if}
  </svg>
{/snippet}

{#snippet slotButton(key: string)}
  {@const slot = byKey[key]}
  {#if slot}<button
      type="button"
      class="slot"
      class:filled={!!slot.item}
      class:active={selectedKey === key}
      aria-pressed={selectedKey === key}
      aria-label={slot.label + ': ' + (slot.item?.name ?? 'vazio')}
      onclick={() => onselect(key)}
    >
      {#if slot.item?.iconSrc}<Artwork
          src={slot.item.iconSrc}
          alt=""
          sizes="72px"
          class="slot-art"
        />{:else if !slot.item}{@render silhouette(key)}{/if}
      <span class="slot-label" aria-hidden="true">{slot.label}</span>
    </button>{/if}
{/snippet}

<div class="gear">
  <div class="col">
    {#each left as key (key)}{@render slotButton(key)}{/each}
  </div>
  <div class="center">{@render children?.()}</div>
  <div class="col">
    {#each right as key (key)}{@render slotButton(key)}{/each}
  </div>
</div>

<style>
  .gear {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    min-width: 0;
    gap: clamp(0.5rem, 1.6vw, 1.5rem);
    align-items: center;
  }
  .col {
    display: grid;
    gap: 0.75rem;
  }
  .center {
    display: grid;
    place-items: center;
  }
  .slot {
    position: relative;
    width: clamp(5rem, 7.4vw, 6.4rem);
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    padding: 0.3rem;
    border-radius: 0.6rem;
    color: inherit;
    cursor: pointer;
  }
  /* Ocupado: moldura sólida em dourado envelhecido e fundo mais claro. */
  .slot.filled {
    border: 1px solid #c9a45f;
    background: #12282acc;
    box-shadow:
      inset 0 0 0 2px #02090c,
      inset 0 0 0 3px #b08d5240,
      0 2px 6px #0008;
  }
  /* Vazio: tracejado discreto, sem dourado. */
  .slot:not(.filled) {
    border: 1px dashed #63827f;
    background: radial-gradient(ellipse at 50% 35%, #183437ee, #061115ed);
    color: #91b7b0;
    align-content: center;
    gap: 0.4rem;
  }
  .slot:not(.filled):hover {
    border-color: var(--lmu-positive);
    color: var(--lmu-positive);
  }
  .slot.active {
    color: var(--lmu-action);
    outline: 2px solid var(--lmu-action);
    outline-offset: 2px;
  }
  .slot:focus-visible {
    outline: 2px solid var(--rpg-gold-bright, #ffe0a0);
    outline-offset: 3px;
  }
  .slot :global(.slot-art) {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .silhouette {
    width: min(60%, 3rem);
    height: auto;
    filter: drop-shadow(0 2px 2px #0006);
    pointer-events: none;
  }
  .slot-label {
    min-width: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.18;
    overflow-wrap: anywhere;
    text-align: center;
    color: var(--lmu-text);
  }
  .filled .slot-label {
    display: none;
  }
  @container hero-stage (max-width: 30rem) {
    .gear {
      gap: 0.5rem;
    }
    .col {
      gap: 0.55rem;
    }
    .slot {
      width: clamp(4.375rem, 21cqi, 5.5rem);
      padding: 0.125rem;
    }
    .silhouette {
      width: 54%;
    }
    .slot-label {
      font-size: 0.75rem;
    }
  }
  @container hero-stage (max-width: 20rem) {
    .gear {
      grid-template-columns: minmax(0, 1fr);
    }
    .col {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      justify-items: center;
    }
    .center {
      order: -1;
    }
    .slot {
      width: min(5.5rem, 100%);
      min-width: 0;
      min-height: 44px;
      aspect-ratio: auto;
      padding-block: 0.5rem;
    }
    .slot.filled {
      padding: 0.2rem;
      aspect-ratio: 1;
    }
    .silhouette {
      width: min(2.5rem, 65%);
    }
  }
  @container hero-stage (max-width: 14rem) {
    .gear {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      justify-items: center;
    }
    .center {
      grid-column: 1 / -1;
      width: 100%;
    }
    .col {
      display: contents;
    }
  }
</style>
