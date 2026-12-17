<script lang="ts">
  /**
   * Barra de um dia: o que está planejado contra o tempo disponível. É só o
   * desenho; o texto ao lado sempre diz o mesmo. Com tempo informado, a barra
   * vai até o disponível e para ali: o que passa fica no texto ao lado
   * ("passa 3h42", "+3h42"), e a ponta da barra muda de cor.
   */
  let {
    planned,
    done = 0,
    add = 0,
    available = null,
    reserve = 0,
    scale = 0,
    thin = false,
  }: {
    planned: number;
    /** Parte já feita do planejado. */
    done?: number;
    /** O que a escolha em andamento somaria ao dia. */
    add?: number;
    /** null = não informado: a barra não tem limite. */
    available?: number | null;
    reserve?: number;
    /** Escala comum em minutos, para comparar dias (o disponível de cada um). */
    scale?: number;
    thin?: boolean;
  } = $props();
  const sum = $derived(planned + add);
  const max = $derived(Math.max(scale, available ?? sum, 1));
  const at = (minutes: number) => `${(minutes / max) * 100}%`;
  const limit = $derived(available ?? Infinity);
</script>

<span class="meter" class:thin class:full={sum > limit} aria-hidden="true">
  {#if available !== null}<span class="track" style:width={at(available)}
    ></span>{#if reserve}<span
        class="reserve"
        style:left={at(available - reserve)}
        style:width={at(reserve)}
      ></span>{/if}{:else}<span class="track open"></span>{/if}
  <span class="planned" style:width={at(Math.min(planned, limit))}></span>
  {#if done}<span class="done" style:width={at(Math.min(done, limit))}
    ></span>{/if}
  {#if add && planned < limit}<span
      class="add"
      style:left={at(planned)}
      style:width={at(Math.min(sum, limit) - planned)}
    ></span>{/if}
  {#if available !== null}<span class="limit" style:left={at(available)}
    ></span>{/if}
</span>

<style>
  .meter {
    position: relative;
    display: block;
    height: 8px;
    margin: 3px 2px 3px 0;
  }
  .meter.thin {
    height: 6px;
  }
  .meter > span {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    border-radius: 3px;
  }
  .track {
    background: color-mix(
      in srgb,
      var(--lmu-control-line, #70868b) 30%,
      transparent
    );
  }
  .track.open {
    width: 100%;
    background: none;
    border-bottom: 1px solid var(--lmu-line, #3b5047);
  }
  .reserve {
    background: repeating-linear-gradient(
      135deg,
      var(--lmu-control-line, #70868b) 0 1.5px,
      transparent 1.5px 6px
    );
  }
  .planned {
    background: #42766b;
  }
  .done,
  .add {
    background: var(--lmu-positive, #7bc4b1);
  }
  .add {
    box-shadow: inset 2px 0 0 var(--lmu-bg, #071114);
  }
  .meter > .limit {
    top: -2px;
    bottom: -2px;
    width: 2px;
    margin-left: -1px;
    border-radius: 0;
    background: var(--lmu-text, #eee9db);
  }
  /* Passou do disponível: a ponta fica terracota; o quanto, o texto diz. */
  .full > .limit {
    width: 4px;
    margin-left: -4px;
    background: var(--lmu-over, #d98b74);
  }
  @media (forced-colors: active) {
    .meter > span {
      forced-color-adjust: none;
    }
  }
</style>
