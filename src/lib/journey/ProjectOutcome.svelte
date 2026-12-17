<script lang="ts">
  // O que ficou de um projeto encerrado: resultado e aprendizado, ou o motivo
  // de ter sido deixado de lado. Tudo opcional, e dá para escrever depois.
  import type { HeroProject } from '$services/db';
  import { isDropped, saveProjectOutcome } from '$services/projectCycle';
  import type { Objective } from '$lib/objectives/objectives';
  import Button from '$lib/ui/Button.svelte';
  import { guardUpdates, warnUnsaved } from './guardUpdates';
  let { project, objective }: { project: HeroProject; objective?: Objective } =
    $props();
  let editing = $state(false),
    result = $state(''),
    learned = $state(''),
    reason = $state(''),
    error = $state(''),
    busy = $state(false);
  guardUpdates(() => editing || busy);
  warnUnsaved(
    () =>
      editing &&
      !busy &&
      (result !== (project.outcome?.result ?? '') ||
        learned !== (project.outcome?.learned ?? '') ||
        reason !== (project.outcome?.reason ?? '')),
  );
  const dropped = $derived(isDropped(project));
  const notes = $derived(
    (dropped
      ? [['Por que parou', project.outcome?.reason]]
      : [
          ['O que resultou', project.outcome?.result],
          ['O que aprendi', project.outcome?.learned],
        ]
    ).filter(([, text]) => text),
  );
  function start() {
    result = project.outcome?.result ?? '';
    learned = project.outcome?.learned ?? '';
    reason = project.outcome?.reason ?? '';
    error = '';
    editing = true;
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    error = '';
    try {
      await saveProjectOutcome(
        project.id!,
        { result, learned, reason },
        project.revision ?? 0,
      );
      editing = false;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
</script>

<section class="outcome" aria-label="O que ficou deste projeto">
  {#if editing}<form onsubmit={save}>
      {#if dropped}<label class="journey-label"
          >Por que parou<textarea bind:value={reason} rows="3" maxlength="2000"
          ></textarea></label
        >{:else}<label class="journey-label"
          >O que resultou<textarea bind:value={result} rows="3" maxlength="2000"
          ></textarea></label
        ><label class="journey-label"
          >O que aprendi<textarea bind:value={learned} rows="3" maxlength="2000"
          ></textarea></label
        >{/if}
      {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
      <div class="line">
        <Button type="submit" size="s" variant="secondary" loading={busy}
          >Salvar</Button
        ><Button
          size="s"
          variant="quiet"
          disabled={busy}
          onclick={() => (editing = false)}>Cancelar</Button
        >
      </div>
    </form>{:else}
    {#each notes as [title, text] (title)}<h3>{title}</h3>
      <p>{text}</p>{/each}
    <div class="line">
      <Button size="s" variant="quiet" onclick={start}
        >{notes.length
          ? 'Editar'
          : dropped
            ? 'Anotar por que parou'
            : 'Anotar resultado e aprendizado'}</Button
      >{#if objective && !dropped}<a
          class="journey-link"
          href={`/evolucao?objetivo=${objective.id}`}
          >Avaliar o objetivo “{objective.name}”</a
        >{/if}
    </div>
  {/if}
</section>

<style>
  .outcome,
  form {
    display: grid;
    gap: 6px;
  }
  form {
    gap: 12px;
  }
  h3 {
    margin: 6px 0 0;
    font: 600 0.8125rem var(--lmu-font);
    color: var(--lmu-muted);
  }
  p {
    margin: 0;
    max-width: 68ch;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    align-items: center;
  }
</style>
