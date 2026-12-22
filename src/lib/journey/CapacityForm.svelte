<script lang="ts">
  // Configurações: tempo disponível por dia da semana, margem e exceções.
  import type { Profile } from '$services/db';
  import {
    capacityOf,
    durationText,
    parseDuration,
    RESERVE_OPTIONS,
    saveDateCapacity,
    saveWeekCapacity,
    WEEKDAY_KEYS,
    type WeekdayKey,
  } from '$services/capacity';
  import { minutesLabel } from '$services/capture';
  import { dateKey } from '$services/rewardService';
  import { WEEKDAYS } from '$services/recurrence';
  import Button from '$lib/ui/Button.svelte';
  let {
    profile,
    onsaved,
  }: {
    profile?: Pick<Profile, 'dayCapacity'> | null;
    onsaved?: (text: string) => void;
  } = $props();
  const uid = $props.id();
  // svelte-ignore state_referenced_locally
  const saved = capacityOf(profile);
  let text = $state<Record<WeekdayKey, string>>(
    Object.fromEntries(
      WEEKDAY_KEYS.map((key) => [key, durationText(saved.week?.[key])]),
    ) as Record<WeekdayKey, string>,
  );
  let reserve = $state(saved.reserve ?? 0),
    busy = $state(false),
    error = $state('');
  const nameOf = (key: WeekdayKey) =>
    WEEKDAYS.find((day) => String(day.value) === key)!.label;
  const read = $derived(
    Object.fromEntries(
      WEEKDAY_KEYS.map((key) => [key, parseDuration(text[key])]),
    ) as Record<WeekdayKey, number | null | undefined>,
  );
  const invalid = $derived(
    WEEKDAY_KEYS.filter((key) => read[key] === undefined),
  );
  const total = $derived(
    WEEKDAY_KEYS.reduce((sum, key) => sum + (read[key] ?? 0), 0),
  );
  const informed = $derived(
    WEEKDAY_KEYS.filter((key) => typeof read[key] === 'number').length,
  );
  const longest = $derived(
    Math.max(60, ...WEEKDAY_KEYS.map((key) => read[key] ?? 0)),
  );
  const reserveChoices = $derived(
    [...new Set([0, ...RESERVE_OPTIONS, reserve])].sort((a, b) => a - b),
  );
  const exceptions = $derived(
    Object.entries(capacityOf(profile).dates ?? {})
      .filter(([date]) => date >= dateKey())
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  function copy(from: WeekdayKey, where: string) {
    const target =
      where === 'all' ? WEEKDAY_KEYS : (['1', '2', '3', '4', '5'] as const);
    for (const key of target) text[key] = text[from];
  }
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (invalid.length) {
      error = `Confira ${nameOf(invalid[0]).toLocaleLowerCase('pt-BR')}: use 4h, 4h30 ou 90min, até 24 horas.`;
      document.getElementById(`${uid}-${invalid[0]}`)?.focus();
      return;
    }
    busy = true;
    error = '';
    try {
      await saveWeekCapacity({
        week: read as Record<WeekdayKey, number | null>,
        reserve,
      });
      for (const key of WEEKDAY_KEYS) text[key] = durationText(read[key]);
      onsaved?.(
        informed
          ? 'Tempo disponível salvo.'
          : 'Tempo disponível não informado. Os dias deixam de ser comparados.',
      );
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
  async function dropException(date: string) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await saveDateCapacity(date, null);
      onsaved?.('Exceção removida.');
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
</script>

<form class="capacity-form" onsubmit={save} novalidate>
  <ul class="week">
    {#each WEEKDAY_KEYS as key (key)}<li>
        <label for={`${uid}-${key}`}>{nameOf(key)}</label>
        <input
          id={`${uid}-${key}`}
          autocomplete="off"
          placeholder="Ex. 2h30"
          bind:value={text[key]}
          aria-invalid={read[key] === undefined ? 'true' : undefined}
          aria-describedby={read[key] === null
            ? undefined
            : `${uid}-${key}-read`}
        />
        <span
          class="read"
          class:empty={read[key] === null}
          id={`${uid}-${key}-read`}
          >{#if read[key] === undefined}use 4h, 4h30 ou 90min{:else if read[key] === 0}sem
            tempo neste dia{:else if read[key] !== null}<span
              class="track"
              aria-hidden="true"
              ><span
                class="bar"
                style:width={`${(read[key]! / longest) * 100}%`}
              ></span></span
            ><span class="time">{minutesLabel(read[key]!)}</span>{/if}</span
        >
        <select
          aria-label={`Copiar ${nameOf(key)} para`}
          disabled={!text[key] || read[key] === undefined}
          value=""
          onchange={(event) => {
            copy(key, event.currentTarget.value);
            event.currentTarget.value = '';
          }}
        >
          <option value="" disabled>Copiar para…</option>
          <option value="work">Segunda a sexta</option>
          <option value="all">Todos os dias</option>
        </select>
      </li>{/each}
  </ul>
  <p class="lmu-hint" role="status">
    {informed
      ? `${minutesLabel(total)} na semana, em ${informed === 1 ? '1 dia informado' : `${informed} dias informados`}.`
      : 'Nenhum dia informado: nada é comparado.'}
  </p>
  <fieldset>
    <legend>Margem para imprevistos</legend>
    <p class="lmu-hint">
      Reserve parte do dia. Se o plano avançar sobre a margem, você verá quanto
      usou.
    </p>
    <div class="reserve">
      {#each reserveChoices as option (option)}<label
          ><input type="radio" value={option} bind:group={reserve} />{option
            ? `${option}%`
            : 'Sem margem'}</label
        >{/each}
    </div>
  </fieldset>
  {#if error}<p class="lmu-field-error" role="alert">{error}</p>{/if}
  <div class="journey-actions">
    <Button type="submit" size="s" loading={busy}>Salvar tempo por dia</Button>
  </div>
  {#if exceptions.length}<div class="exceptions">
      <h3>Datas com tempo próprio</h3>
      <ul>
        {#each exceptions as [date, minutes] (date)}<li>
            <span
              >{new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
                weekday: 'short',
                day: '2-digit',
                month: 'short',
              })}: <strong>{minutesLabel(minutes)}</strong></span
            ><Button
              size="s"
              variant="quiet"
              disabled={busy}
              aria-label={`Remover o tempo próprio de ${date.split('-').reverse().join('/')}`}
              onclick={() => dropException(date)}>Remover</Button
            >
          </li>{/each}
      </ul>
    </div>{/if}
</form>

<style>
  .capacity-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    container-type: inline-size;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .week {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .week li {
    display: grid;
    grid-template-columns: 5.5rem 7.5rem minmax(0, 1fr) 10rem;
    align-items: center;
    gap: 4px 12px;
  }
  input:not([type='radio']),
  select {
    min-height: 40px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--lmu-control-line);
    border-radius: 6px;
    background: var(--lmu-bg);
    color: var(--lmu-text);
    font: 400 0.875rem var(--lmu-font);
    font-variant-numeric: tabular-nums;
  }
  input::placeholder {
    color: var(--lmu-muted);
    font-size: 0.85rem;
  }
  input[aria-invalid='true'] {
    border-color: var(--lmu-danger);
  }
  select:disabled {
    opacity: 0.5;
  }
  .read {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: var(--lmu-muted);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .track {
    flex: 1;
    height: 6px;
    border-radius: 8px;
    background: var(--lmu-line);
  }
  .bar {
    display: block;
    height: 6px;
    border-radius: 3px;
    background: var(--lmu-positive);
  }
  .time {
    min-width: 3.5rem;
    white-space: nowrap;
  }
  fieldset {
    margin: 0;
    padding: 0;
    min-width: 0;
    border: 0;
  }
  legend {
    padding: 0;
    font-weight: 600;
  }
  .lmu-hint {
    margin: 0;
  }
  .reserve {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .reserve label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 6px 12px;
    border: 1px solid var(--lmu-line);
    border-radius: 8px;
    cursor: pointer;
    font-size: 0.875rem;
  }
  .reserve label:has(:checked) {
    border-color: var(--lmu-positive);
    background: color-mix(in srgb, var(--lmu-positive) 8%, transparent);
  }
  .reserve input {
    accent-color: var(--lmu-positive);
  }
  .exceptions h3 {
    margin: 0 0 4px;
    font: 600 0.9375rem var(--lmu-font);
  }
  .exceptions li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-top: 1px solid var(--lmu-line);
  }
  @container (max-width: 35rem) {
    .week li {
      grid-template-columns: 4.75rem minmax(0, 1fr) minmax(0, 7.5rem);
      gap: 6px;
    }
    .week label {
      font-size: 0.875rem;
    }
    .week input,
    .week select {
      min-height: 44px;
      padding-inline: 7px;
    }
    .read {
      grid-column: 1/-1;
      grid-row: 2;
    }
    .read.empty {
      display: none;
    }
  }
  @container (max-width: 18.5rem) {
    .week li {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      padding-bottom: 8px;
      border-bottom: 1px solid var(--lmu-line);
    }
    .week label {
      grid-column: 1/-1;
    }
    .read {
      grid-row: 3;
    }
  }
  @container (max-width: 13rem) {
    .week li {
      grid-template-columns: minmax(0, 1fr);
    }
    .read {
      grid-row: 4;
    }
  }
</style>
