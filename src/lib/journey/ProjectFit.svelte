<script lang="ts">
  // "Cabe?" em palavras; o símbolo e o texto dizem tudo, a cor repete.
  import type { ProjectFit } from '$services/projectBoard';
  import { fitText } from './projectText';
  let { fit, brief = false }: { fit: ProjectFit; brief?: boolean } = $props();
  const text = $derived(fitText(fit));
  /** Na lista, só o que falta; o resto da conta abre ao lado. */
  const note = $derived(brief && text.tone !== 'short' ? '' : text.note);
</script>

{#if text.label}<span class={`project-fit ${text.tone}`}
    ><span class="label"
      >{#if text.tone === 'short'}<span aria-hidden="true"
          >▲
        </span>{:else if text.tone === 'unsure'}<span aria-hidden="true"
          >≈
        </span>{:else if text.tone !== 'quiet'}<span aria-hidden="true"
          >✓
        </span>{/if}{text.label}</span
    >{#if note}<span class="note">{note}</span>{/if}</span
  >{/if}

<style>
  .project-fit {
    display: flex;
    flex-wrap: wrap;
    gap: 0 6px;
    align-items: baseline;
    font-size: 0.8125rem;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }
  .label {
    font-weight: 600;
  }
  .label > span {
    margin-right: 5px;
  }
  .note,
  .quiet .label {
    color: var(--lmu-muted);
    font-weight: 400;
  }
  .ok .label {
    color: #9fd6c8;
  }
  .unsure .label,
  .reserve .label {
    color: var(--lmu-text);
  }
  .short .label {
    color: var(--lmu-danger);
  }
</style>
