<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { Profile } from '$services/db';
  import {
    layerStack,
    layersBase,
    pickCamera,
    sceneLabel,
    sceneState,
    validateCampManifest,
    type CampManifest,
    type SceneState,
  } from './campLayers';

  let { profile }: { profile: Profile } = $props();
  let stageEl = $state<HTMLDivElement>();
  let width = $state(0);
  let reduced = $state(false);
  let failed = $state(false);
  let manifests = $state<Partial<Record<CampManifest['camera'], CampManifest>>>(
    {},
  );
  let announcement = $state('');

  const camera = $derived(pickCamera(width));
  const manifest = $derived(manifests[camera]);
  const level = $derived(profile.campBuildings?.sawmill?.level ?? 0);
  // Estado mostrado: sempre o real, exceto pela obra durante a transição curta.
  let shown = $state<SceneState>(
    untrack(() => sceneState(profile.campBuildings)),
  );
  let lastLevel = untrack(() => level);
  $effect(() => {
    const now = level;
    if (now === lastLevel) {
      shown = sceneState(profile.campBuildings);
      return;
    }
    const from = lastLevel;
    lastLevel = now;
    const real = sceneState(profile.campBuildings);
    announcement =
      now === 0
        ? 'A vaga da Serraria está livre.'
        : `A Serraria agora está no nível ${now}.`;
    if (from === 0 && now === 1 && !reduced) {
      shown = { ...real, serraria: 'obra' };
      const timer = setTimeout(() => (shown = real), 900);
      return () => {
        clearTimeout(timer);
        shown = real;
      };
    }
    shown = real;
  });
  const stack = $derived(manifest ? layerStack(manifest, shown) : []);
  const stateKey = $derived(`${camera}:${shown.serraria ?? 'vazio'}`);
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;

  async function load(target: CampManifest['camera']) {
    if (manifests[target]) return;
    try {
      const response = await fetch(layersBase(target) + 'manifest.json');
      if (!response.ok) throw Error(String(response.status));
      const data: unknown = await response.json();
      validateCampManifest(data);
      manifests = { ...manifests, [target]: data };
    } catch {
      failed = true;
    }
  }
  $effect(() => {
    if (width > 0) void load(camera);
  });
  onMount(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduced = motion.matches;
    const onMotion = () => (reduced = motion.matches);
    motion.addEventListener('change', onMotion);
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
    });
    if (stageEl) observer.observe(stageEl.parentElement ?? stageEl);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', onMotion);
    };
  });
</script>

<section class="camp-layers" aria-labelledby="camp-layers-title">
  <h2 id="camp-layers-title">Seu acampamento</h2>
  <div
    class="stage"
    class:portrait={camera === 'mobile'}
    bind:this={stageEl}
    style:aspect-ratio={manifest
      ? `${manifest.size[0]} / ${manifest.size[1]}`
      : '16 / 9'}
    role="img"
    aria-label={sceneLabel(shown)}
    data-testid="camp-layers"
    data-camera={camera}
    data-state={shown.serraria ?? 'vazio'}
  >
    {#if manifest}
      {#key stateKey}
        <div class="stack" transition:fade={{ duration: reduced ? 0 : 350 }}>
          {#each stack as item (item.key)}
            <img
              src={layersBase(camera) + item.file}
              alt=""
              draggable="false"
              data-layer={item.key}
              style:left={pct(item.box[0], manifest.size[0])}
              style:top={pct(item.box[1], manifest.size[1])}
              style:width={pct(item.box[2] - item.box[0], manifest.size[0])}
              style:height={pct(item.box[3] - item.box[1], manifest.size[1])}
              style:mix-blend-mode={item.blend}
            />
          {/each}
        </div>
      {/key}
    {:else if failed}
      <p class="fallback">
        A cena não pôde ser carregada agora. As construções continuam
        funcionando no painel abaixo.
      </p>
    {/if}
  </div>
  <p class="resources" data-testid="camp-resources">
    <span>Ouro <strong>{profile.gold}</strong></span>
    <span>Madeira <strong>{profile.materials?.wood ?? 0}</strong></span>
    <span>Pedra <strong>{profile.materials?.stone ?? 0}</strong></span>
  </p>
  <p class="sr-only" aria-live="polite">{announcement}</p>
</section>

<style>
  .camp-layers {
    box-sizing: border-box;
    width: 100%;
    display: grid;
    gap: 8px;
    max-width: 960px;
    margin: 16px auto 0;
    padding: 0 16px;
    color: #ece4d0;
  }
  h2 {
    margin: 0;
    font: 500 1.55rem var(--lmu-display, serif);
  }
  .stage {
    position: relative;
    width: 100%;
    overflow: hidden;
    isolation: isolate;
    border-radius: 10px;
    border: 1px solid #5f6f6a66;
    background: #0c1b1e;
  }
  .stage.portrait {
    max-width: 480px;
    justify-self: center;
  }
  .stack {
    position: absolute;
    inset: 0;
    isolation: isolate;
  }
  .stack img {
    position: absolute;
    display: block;
    user-select: none;
    pointer-events: none;
  }
  .fallback {
    margin: 0;
    padding: 24px;
    font-size: 0.9rem;
  }
  .resources {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    margin: 0;
    font-size: 0.92rem;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
