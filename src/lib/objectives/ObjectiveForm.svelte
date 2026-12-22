<script lang="ts">
  // Prévia de objetivos: só o nome é obrigatório; o resto fica em "Mais
  // detalhes" e pode ser preenchido depois (profundidade opcional).
  import { warnUnsaved } from '$lib/journey/guardUpdates';
  import { onMount, untrack } from 'svelte';
  import type { Area } from '$services/db';
  import type { Objective } from './objectives';
  import Button from '$lib/ui/Button.svelte';
  const uid = $props.id();
  let {
    areas,
    objective,
    compact = false,
    focusName = false,
    submitLabel = 'Criar objetivo',
    onsubmit,
    oncancel,
  }: {
    areas: Area[];
    objective?: Objective;
    /** Criação rápida: detalhes recolhidos até a pessoa pedir. */
    compact?: boolean;
    /** Aberto por um botão: o foco começa no nome. */
    focusName?: boolean;
    submitLabel?: string;
    onsubmit: (value: Partial<Objective> & { name: string }) => void;
    oncancel?: () => void;
  } = $props();
  // Valores iniciais do formulário; editar o objetivo não reinicia o rascunho.
  const initial = untrack(() => objective);
  const startCompact = untrack(() => compact);
  let name = $state(initial?.name ?? ''),
    areaId = $state(initial?.areaId != null ? String(initial.areaId) : ''),
    horizon = $state(initial?.horizon ?? ''),
    reason = $state(initial?.reason ?? ''),
    expected = $state(initial?.expected ?? ''),
    criterion = $state(initial?.criterion ?? ''),
    deadline = $state(initial?.deadline ?? ''),
    indicatorKind = $state(initial?.indicator?.kind ?? ''),
    unit = $state(
      initial?.indicator?.kind === 'quantitativo' ? initial.indicator.unit : '',
    ),
    start = $state(
      initial?.indicator?.kind === 'quantitativo' &&
        initial.indicator.start != null
        ? String(initial.indicator.start)
        : '',
    ),
    target = $state(
      initial?.indicator?.kind === 'quantitativo' &&
        initial.indicator.target != null
        ? String(initial.indicator.target)
        : '',
    ),
    details = $state(!startCompact),
    error = $state('');
  const typed = () =>
    JSON.stringify([name, reason, expected, criterion, deadline, unit, target]);
  const typedBefore = typed();
  warnUnsaved(() => typed() !== typedBefore);
  let nameInput = $state<HTMLInputElement>();
  onMount(() => {
    if (focusName) nameInput?.focus();
  });
  const number = (value: string) => {
    const parsed = Number(value.replace(',', '.'));
    return value.trim() && Number.isFinite(parsed) ? parsed : null;
  };
  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim()) {
      error = 'Dê um nome ao objetivo. O resto é opcional.';
      return;
    }
    if (indicatorKind === 'quantitativo' && !unit.trim()) {
      error = 'Diga o que o número mede (ex.: pontos, kg, R$).';
      return;
    }
    error = '';
    onsubmit({
      name: name.trim(),
      areaId: areaId ? Number(areaId) : null,
      horizon: horizon === 'continuo' || horizon === 'finito' ? horizon : null,
      reason: reason.trim(),
      expected: expected.trim(),
      criterion: criterion.trim(),
      deadline: deadline || null,
      indicator:
        indicatorKind === 'quantitativo'
          ? {
              kind: 'quantitativo',
              unit: unit.trim(),
              start: number(start),
              target: number(target),
            }
          : indicatorKind === 'qualitativo'
            ? { kind: 'qualitativo' }
            : null,
    });
    if (!objective) {
      name = '';
      reason = expected = criterion = deadline = unit = start = target = '';
      details = !compact;
    }
  }
</script>

<form class="objective-form" class:compact onsubmit={submit} novalidate>
  <div class="objective-name-row">
    <div class="objective-field objective-name">
      <label for={`${uid}-name`}>Nome do objetivo</label>
      <input
        id={`${uid}-name`}
        bind:this={nameInput}
        bind:value={name}
        maxlength="160"
        placeholder="Ex.: Passar na certificação em nuvem"
        aria-invalid={error && !name.trim() ? 'true' : undefined}
        aria-describedby={error ? `${uid}-error` : undefined}
      />
    </div>
    {#if compact}<Button type="submit">{submitLabel}</Button>{/if}
  </div>
  {#if compact}<button
      type="button"
      class="objective-disclosure"
      aria-expanded={details}
      aria-controls={details ? `${uid}-details` : undefined}
      onclick={() => (details = !details)}
      >{details ? 'Menos detalhes' : 'Mais detalhes (opcional)'}</button
    >{/if}
  {#if details}<div class="objective-details" id={`${uid}-details`}>
      <div class="objective-field">
        <label for={`${uid}-area`}>Área</label>
        <select id={`${uid}-area`} bind:value={areaId}>
          <option value="">Sem área</option>
          {#each areas as area (area.id)}<option value={String(area.id)}
              >{area.nome}</option
            >{/each}
        </select>
      </div>
      <fieldset class="objective-field objective-horizon">
        <legend>Tipo</legend>
        <label
          ><input type="radio" bind:group={horizon} value="finito" />Tem um
          ponto de chegada</label
        >
        <label
          ><input type="radio" bind:group={horizon} value="continuo" />Contínuo
          (manter ou melhorar)</label
        >
        <label
          ><input type="radio" bind:group={horizon} value="" />Não sei</label
        >
      </fieldset>
      <div class="objective-field objective-wide">
        <label for={`${uid}-reason`}>Por que importa</label>
        <textarea
          id={`${uid}-reason`}
          rows="2"
          bind:value={reason}
          placeholder="O que muda na sua vida se isso acontecer"
        ></textarea>
      </div>
      <div class="objective-field">
        <label for={`${uid}-expected`}>Resultado esperado</label>
        <input
          id={`${uid}-expected`}
          bind:value={expected}
          placeholder="Ex.: mudar para a equipe de nuvem"
        />
      </div>
      <div class="objective-field">
        <label for={`${uid}-criterion`}>Como vou saber que chegou</label>
        <input
          id={`${uid}-criterion`}
          bind:value={criterion}
          placeholder="Ex.: aprovado na prova"
        />
      </div>
      <div class="objective-field">
        <label for={`${uid}-deadline`}>Prazo <small>(opcional)</small></label>
        <input id={`${uid}-deadline`} type="date" bind:value={deadline} />
      </div>
      <div class="objective-field">
        <label for={`${uid}-indicator`}
          >Indicador <small>(opcional)</small></label
        >
        <select id={`${uid}-indicator`} bind:value={indicatorKind}>
          <option value="">Nenhum</option>
          <option value="quantitativo">Um número que eu acompanho</option>
          <option value="qualitativo">Minha avaliação, sem número</option>
        </select>
      </div>
      {#if indicatorKind === 'quantitativo'}<div
          class="objective-indicator objective-wide"
        >
          <div class="objective-field">
            <label for={`${uid}-unit`}>O que mede</label>
            <input
              id={`${uid}-unit`}
              bind:value={unit}
              placeholder="pontos no simulado"
            />
          </div>
          <div class="objective-field">
            <label for={`${uid}-start`}>Valor de partida</label>
            <input id={`${uid}-start`} inputmode="decimal" bind:value={start} />
          </div>
          <div class="objective-field">
            <label for={`${uid}-target`}>Meta <small>(opcional)</small></label>
            <input
              id={`${uid}-target`}
              inputmode="decimal"
              bind:value={target}
            />
          </div>
        </div>{/if}
    </div>{/if}
  {#if error}<p id={`${uid}-error`} class="objective-error" role="alert">
      {error}
    </p>{/if}
  {#if !compact}<div class="objective-form-actions">
      <Button type="submit">{submitLabel}</Button>
      {#if oncancel}<Button variant="quiet" onclick={oncancel}>Cancelar</Button
        >{/if}
    </div>{/if}
</form>

<style>
  /* D-12: controles na fonte de interface, nunca Cormorant pequeno. */
  .objective-form :global(.lmu-button.lmu-button) {
    font-family: var(--lmu-font);
    font-weight: 600;
  }
  .objective-form {
    display: grid;
    gap: 12px;
  }
  .objective-name-row {
    display: flex;
    gap: 12px;
    align-items: end;
  }
  .objective-name {
    flex: 1;
  }
  .objective-field label {
    font-weight: 600;
  }
  .objective-field {
    display: grid;
    gap: 6px;
    min-width: 0;
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .objective-field small {
    font-weight: 400;
    color: var(--lmu-muted);
  }
  .objective-field input:not([type='radio']),
  .objective-field select,
  .objective-field textarea {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 8px 12px;
    color: var(--lmu-text);
    background: var(--lmu-bg);
    border: 1px solid var(--lmu-border);
    border-radius: 8px;
    font: 400 0.9375rem var(--lmu-font);
  }
  .objective-field textarea {
    resize: vertical;
  }
  .objective-field input::placeholder,
  .objective-field textarea::placeholder {
    color: var(--lmu-muted);
    opacity: 1;
  }
  .objective-field input[aria-invalid='true'] {
    border-color: var(--lmu-danger);
  }
  .objective-details {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 16px;
    padding-top: 4px;
  }
  .objective-wide {
    grid-column: 1 / -1;
  }
  .objective-horizon {
    border: 0;
    padding: 0;
  }
  .objective-horizon legend {
    padding: 0;
    margin-bottom: 6px;
  }
  .objective-horizon label {
    display: flex;
    gap: 8px;
    align-items: center;
    min-height: 28px;
    font-weight: 400;
  }
  .objective-indicator {
    display: grid;
    grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr));
    gap: 14px 16px;
  }
  .objective-disclosure {
    justify-self: start;
    min-height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text);
    font: 600 0.875rem var(--lmu-font);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .objective-disclosure:hover {
    color: var(--lmu-text);
  }
  .objective-error {
    margin: 0;
    color: var(--lmu-danger);
    font-size: 0.875rem;
  }
  .objective-form-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  @media (max-width: 760px) {
    .objective-disclosure {
      min-height: 44px;
    }
    .objective-name-row {
      flex-direction: column;
      align-items: stretch;
    }
    .objective-details,
    .objective-indicator {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
