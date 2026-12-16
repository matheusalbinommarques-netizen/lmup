<script lang="ts">
  // A estimativa do que ainda não virou atividade, ajustada ali mesmo: quanto
  // era, o que já saiu dela e o novo valor, sem abrir o projeto inteiro.
  import type { HeroProject } from '$services/db';
  import type { ProjectEffort } from '$services/projectBoard';
  import { saveExtraEffort } from '$services/projectService';
  import { minutesLabel } from '$services/capture';
  import Button from '$lib/ui/Button.svelte';
  import Field from '$lib/ui/Field.svelte';
  let { project, effort }: { project: HeroProject; effort: ProjectEffort } =
    $props();
  let open = $state(false),
    hours = $state(''),
    busy = $state(false),
    error = $state(''),
    before = $state.raw<{ value: HeroProject['effortLeft'] } | null>(null);
  const asHours = (minutes: number) =>
    String(Math.round(minutes / 6) / 10).replace('.', ',');
  const estimated = $derived(project.effortLeft?.extra ?? 0);
  function start() {
    hours = effort.extra ? asHours(effort.extra) : '';
    error = '';
    open = true;
  }
  async function save(value: number | null | HeroProject['effortLeft']) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const previous = await saveExtraEffort(project.id!, value);
      // Desfazer repõe a estimativa inteira, com a data que ela tinha.
      before = value && typeof value === 'object' ? null : { value: previous };
      open = false;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível ajustar.';
    } finally {
      busy = false;
    }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault();
    const value = Number(hours.trim().replace(',', '.'));
    if (!(value >= 0)) {
      error = 'Escreva em horas, por exemplo 12 ou 1,5.';
      return;
    }
    void save(Math.round(value * 60) || null);
  }
</script>

{#if open}<form onsubmit={submit}>
    <Field
      label="Horas que ainda faltam, além das atividades"
      inputmode="decimal"
      maxlength={6}
      bind:value={hours}
    />
    {#if effort.detailed && estimated}<p>
        O que você criou depois da estimativa já saiu dela. Se era trabalho a
        mais, a estimativa volta a valer inteira.
      </p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div>
      <Button type="submit" size="s" variant="secondary" loading={busy}
        >Salvar</Button
      >{#if effort.detailed && estimated}<Button
          size="s"
          variant="quiet"
          disabled={busy}
          onclick={() => save(estimated)}
          >Voltar a {minutesLabel(estimated)}</Button
        >{/if}<Button
        size="s"
        variant="quiet"
        disabled={busy}
        onclick={() => (open = false)}>Cancelar</Button
      >
    </div>
  </form>{:else}<div class="line">
    <button type="button" onclick={start}
      >{estimated
        ? 'Ajustar a estimativa'
        : 'Estimar o que falta detalhar'}</button
    >{#if before}<span role="status">Estimativa ajustada.</span><button
        type="button"
        disabled={busy}
        onclick={() => save(before!.value ?? null).then(() => (before = null))}
        >Desfazer ajuste</button
      >{/if}{#if error}<p role="alert">{error}</p>{/if}
  </div>{/if}

<style>
  form {
    display: grid;
    gap: 8px;
    max-width: 22rem;
  }
  form > div,
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 14px;
  }
  .line button {
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    color: #9fd6c8;
    font: 600 0.8125rem var(--lmu-font);
    cursor: pointer;
  }
  .line button:hover {
    text-decoration: underline;
  }
  .line span,
  p {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #c9d3cc;
  }
  @media (pointer: coarse) {
    .line button {
      min-height: 44px;
    }
  }
</style>
