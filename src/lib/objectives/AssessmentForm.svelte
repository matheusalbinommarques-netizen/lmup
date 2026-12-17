<script lang="ts">
  // Avaliar resultado: a mesma ficha na página do objetivo e na revisão
  // semanal. Nada é deduzido do esforço; só grava o que a pessoa escolhe.
  import Button from '$lib/ui/Button.svelte';
  import { guardUpdates, warnUnsaved } from '$lib/journey/guardUpdates';
  import { ASSESSMENTS, type Assessment, type Objective } from './objectives';
  import { storeError, updateObjective } from './store';
  const uid = $props.id();
  let {
    objective,
    today,
    title = 'Avaliar resultado',
    onsaved,
    oncancel,
  }: {
    objective: Objective;
    today: string;
    title?: string;
    onsaved: (assessment: Assessment | null) => void;
    oncancel: () => void;
  } = $props();
  let assessment = $state<Assessment | ''>(''),
    value = $state(''),
    note = $state(''),
    adjustment = $state(''),
    saving = $state(false),
    error = $state('');
  // Um valor só por ficha: repetir o envio não cria duas avaliações.
  const entryId = crypto.randomUUID();
  const filled = () =>
    !!(assessment || value.trim() || note.trim() || adjustment.trim());
  guardUpdates(() => saving || filled());
  warnUnsaved(() => !saving && filled());
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (saving) return;
    const typed = value.trim();
    const number = Number(typed.replace(',', '.'));
    if (!assessment && !note.trim() && !typed && !adjustment.trim()) {
      error = 'Escolha como está o resultado ou escreva uma nota.';
      return;
    }
    if (typed && !Number.isFinite(number)) {
      error = 'Escreva o valor só com números, como 7 ou 7,5.';
      return;
    }
    saving = true;
    const saved = await updateObjective(objective.id, (o) => ({
      ...o,
      entries: [
        ...o.entries,
        {
          id: entryId,
          date: today,
          assessment: assessment || null,
          value: typed ? number : null,
          note: note.trim(),
          adjustment: adjustment.trim(),
        },
      ],
    }));
    saving = false;
    if (saved) onsaved(assessment || null);
    else error = $storeError || 'Não foi possível guardar. Nada foi alterado.';
  }
</script>

<form class="assess" onsubmit={save} aria-labelledby={`${uid}-title`}>
  <h2 id={`${uid}-title`}>{title}</h2>
  <fieldset class="assess-choices">
    <legend>Como está o resultado?</legend>
    {#each ASSESSMENTS as option (option.value)}<label
        class:chosen={assessment === option.value}
        ><input
          type="radio"
          name={`${uid}-assessment`}
          bind:group={assessment}
          value={option.value}
        />{option.label}</label
      >{/each}
  </fieldset>
  {#if objective.indicator?.kind === 'quantitativo'}<div
      class="assess-field assess-short"
    >
      <label for={`${uid}-value`}
        >Valor atual ({objective.indicator.unit})</label
      ><input id={`${uid}-value`} inputmode="decimal" bind:value />
    </div>{/if}
  <div class="assess-field">
    <label for={`${uid}-note`}
      >O que você percebeu <small>(opcional)</small></label
    ><textarea
      id={`${uid}-note`}
      rows="2"
      bind:value={note}
      placeholder="Ex.: os simulados subiram, mas a parte de redes ainda trava"
    ></textarea>
  </div>
  <div class="assess-field">
    <label for={`${uid}-adjustment`}
      >O que muda a partir daqui <small>(opcional)</small></label
    ><input
      id={`${uid}-adjustment`}
      bind:value={adjustment}
      placeholder="Ex.: trocar a revisão de sábado por um simulado"
    />
  </div>
  {#if error}<p class="assess-error" role="alert">{error}</p>{/if}
  <div class="assess-actions">
    <Button type="submit" disabled={saving}
      >{saving ? 'Salvando…' : 'Registrar avaliação'}</Button
    >
    <Button variant="quiet" disabled={saving} onclick={oncancel}
      >Cancelar</Button
    >
  </div>
</form>

<style>
  .assess {
    display: grid;
    gap: 14px;
    padding: 18px 20px;
    border: 1px solid var(--lmu-border);
    border-radius: 10px;
    background: var(--lmu-surface);
  }
  .assess h2 {
    margin: 0;
    font: 500 1.5rem var(--lmu-display);
    color: #f1ead6;
  }
  .assess-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .assess-choices legend {
    width: 100%;
    margin-bottom: 8px;
    padding: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .assess-choices label {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-height: 40px;
    padding: 4px 14px;
    border: 1px solid var(--lmu-line);
    border-radius: 999px;
    cursor: pointer;
  }
  .assess-choices label.chosen {
    border-color: var(--lmu-positive);
    background: #7bc4b11a;
  }
  .assess-choices label:focus-within {
    outline: 2px solid var(--lmu-focus);
    outline-offset: 2px;
  }
  .assess-field {
    display: grid;
    gap: 6px;
    min-width: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .assess-short {
    max-width: 220px;
  }
  .assess-field small {
    font-weight: 400;
    color: var(--lmu-muted);
  }
  .assess-field input,
  .assess-field textarea {
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 8px 12px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 8px;
    font: 400 0.9375rem var(--lmu-font);
  }
  .assess-field input::placeholder,
  .assess-field textarea::placeholder {
    color: var(--lmu-muted);
    opacity: 1;
  }
  .assess-error {
    margin: 0;
    color: var(--lmu-danger, #f2a7a7);
  }
  .assess-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  @media (max-width: 760px) {
    .assess h2 {
      font: 600 1.0625rem var(--lmu-font);
      color: var(--lmu-text);
    }
    .assess-choices label {
      min-height: 44px;
    }
    .assess-actions :global(.lmu-button) {
      min-height: 44px;
    }
  }
</style>
