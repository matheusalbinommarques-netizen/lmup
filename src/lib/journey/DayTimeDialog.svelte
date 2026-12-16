<script lang="ts">
  // Tempo disponível de uma data: só nela (exceção) ou em todo dia da semana.
  import type { Profile } from '$services/db';
  import {
    availableOn,
    capacityOf,
    durationText,
    hasCapacity,
    parseDuration,
    saveDateCapacity,
    saveWeekdayCapacity,
    weekdayKey,
  } from '$services/capacity';
  import { minutesLabel } from '$services/capture';
  import { WEEKDAYS } from '$services/recurrence';
  import Button from '$lib/ui/Button.svelte';
  import Dialog from '$lib/ui/Dialog.svelte';
  let {
    open = $bindable(false),
    date,
    profile,
    onsaved,
  }: {
    open?: boolean;
    date: string;
    profile?: Profile | null;
    onsaved?: (text: string) => void;
  } = $props();
  const uid = $props.id();
  let text = $state(''),
    scope = $state<'date' | 'week'>('date'),
    busy = $state(false),
    error = $state('');
  const key = $derived(weekdayKey(date));
  const weekday = $derived(
    WEEKDAYS.find((day) => String(day.value) === key)?.label ?? '',
  );
  const day = $derived(weekday.toLocaleLowerCase('pt-BR'));
  const every = $derived(
    `${key === '0' || key === '6' ? 'Todo' : 'Toda'} ${day}`,
  );
  const short = $derived(`${date.slice(8, 10)}/${date.slice(5, 7)}`);
  const usual = $derived(capacityOf(profile).week?.[key]);
  const exception = $derived(capacityOf(profile).dates?.[date]);
  let loaded = $state('');
  $effect(() => {
    const token = open ? date : '';
    if (token === loaded) return;
    loaded = token;
    if (!token) return;
    text = durationText(availableOn(profile, date)?.minutes);
    // A primeira vez costuma ser o tempo de sempre; depois, a exceção.
    scope = hasCapacity(profile) && usual !== undefined ? 'date' : 'week';
    error = '';
  });
  const minutes = $derived(parseDuration(text));
  async function save(value: number | null, where: 'date' | 'week') {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await (where === 'date' ? saveDateCapacity : saveWeekdayCapacity)(
        date,
        value,
      );
      open = false;
      onsaved?.(
        value === null
          ? where === 'date' && usual !== undefined
            ? `${short} voltou ao tempo de ${every.toLocaleLowerCase('pt-BR')}: ${minutesLabel(usual)}.`
            : `Tempo disponível de ${where === 'date' ? short : day} não informado.`
          : `Tempo disponível ${where === 'date' ? `em ${short}` : `de ${every.toLocaleLowerCase('pt-BR')}`}: ${minutesLabel(value)}.`,
      );
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível salvar.';
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title={`Tempo disponível · ${day}, ${short}`}>
  <form
    class="day-time"
    onsubmit={(event) => {
      event.preventDefault();
      if (minutes === undefined) {
        error = 'Use um tempo como 4h, 4h30 ou 90min, até 24 horas.';
        return;
      }
      void save(minutes, scope);
    }}
  >
    <label class="journey-label lmu-field" for={`${uid}-time`}
      >Quanto tempo você tem para as atividades do dia?<input
        id={`${uid}-time`}
        data-initial-focus
        inputmode="text"
        autocomplete="off"
        placeholder="Ex.: 4h30"
        bind:value={text}
        aria-invalid={minutes === undefined ? 'true' : undefined}
        aria-describedby={`${uid}-help`}
      /></label
    >
    <p id={`${uid}-help`} class="lmu-hint">
      {minutes === undefined
        ? 'Não entendi. Use 4h, 4h30 ou 90min.'
        : minutes === null
          ? 'Vazio: não informado, e o dia não é comparado.'
          : minutes === 0
            ? 'Zero: dia sem tempo para atividades.'
            : `Entendido: ${minutesLabel(minutes)}.`}
    </p>
    <fieldset>
      <legend>Vale para</legend>
      <label
        ><input type="radio" value="date" bind:group={scope} />Só {short}</label
      >
      <label
        ><input type="radio" value="week" bind:group={scope} />{every}{usual !==
        undefined
          ? ` (hoje: ${minutesLabel(usual)})`
          : ''}</label
      >
    </fieldset>
    {#if error}<p class="lmu-field-error" role="alert">{error}</p>{/if}
    <div class="journey-actions">
      <Button type="submit" loading={busy}>Salvar</Button>
      {#if exception !== undefined}<Button
          variant="quiet"
          disabled={busy}
          onclick={() => save(null, 'date')}
          >{usual !== undefined
            ? `Voltar a ${minutesLabel(usual)}`
            : 'Tirar esta exceção'}</Button
        >{/if}
      <a class="journey-link" href="/config#capacidade">Definir a semana toda</a
      >
    </div>
  </form>
</Dialog>

<style>
  .day-time {
    display: grid;
    gap: 12px;
  }
  fieldset {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    padding: 0;
    font-weight: 600;
  }
  fieldset label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
  }
  .lmu-hint {
    margin: 0;
  }
</style>
