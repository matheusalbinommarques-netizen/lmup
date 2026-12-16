<script lang="ts">
  import MissionActions from './MissionActions.svelte';
  import { beginTask } from '$services/journeyService';
  import { reconcileProductivity } from '$services/productivityLifecycle';
  import { timePicker } from '$lib/ui/timePicker';
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { liveQuery } from 'dexie';
  import { db } from '$services/db';
  import {
    recordProgress,
    previewProgress,
    changeOccurrence,
    type ProgressInput,
  } from '$services/occurrenceService';
  import { fraction, progressTarget } from '$services/productivityRules';
  import type {
    Occurrence,
    Planning,
    ExecutionRecord,
    ProductivityAudit,
  } from '$services/productivityTypes';
  import { justifyPause } from '$services/routineService';
  import { guardUpdates } from './guardUpdates';
  import Button from '$lib/ui/Button.svelte';
  import { dateKey } from '$services/rewardService';
  import { plannedMinutes } from '$services/dayLoad';
  import { isFrequencyGoal } from '$services/recurrence';
  import { moveBlock, MOVE_BLOCK_TEXT } from '$services/operationalPlanning';
  import type { Task } from '$services/db';
  import DayHint from './DayHint.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import PlanningDetails from './PlanningDetails.svelte';
  import { EFFORTS } from '$services/effort';
  let {
    id,
    onBusyChange,
    sessionId,
  }: {
    id: string;
    sessionId?: string;
    onBusyChange?: (busy: boolean) => void;
  } = $props();
  let undo = $state<PlanUndo | null>(null),
    ownTask = $state.raw<Task>();
  let archived = $state(false),
    recurring = $state(false);
  let row = $state<Occurrence>();
  let history = $state<ExecutionRecord[]>([]),
    changes = $state<ProductivityAudit[]>([]),
    historyLimit = $state(10);
  let error = $state(''),
    notice = $state('');
  let value = $state(0),
    minutes = $state<number | undefined>(),
    actual = $state(''),
    selected = $state<number[]>([]);
  let correction = $state(false),
    config = $state(false),
    planning = $state<Planning>({}),
    xp = $state(100);
  let preview = $state<Awaited<ReturnType<typeof previewProgress>>>();
  let saving = $state(false),
    date = $state(''),
    time = $state(''),
    reason = $state('');
  let payload: ProgressInput | undefined;
  let loaded = '',
    draftRevision = 0;
  const draftDirty = $derived(
    !!row &&
      (value !== row.value ||
        selected.join(',') !== row.checkedSteps.join(',') ||
        minutes !== undefined ||
        (config &&
          (xp !== row.baseXp ||
            JSON.stringify(planning) !== JSON.stringify(row)))),
  );
  guardUpdates(() => saving || !!preview || draftDirty);
  $effect(() => onBusyChange?.(saving || !!preview || draftDirty));
  beforeNavigate(({ cancel }) => {
    if (saving || draftDirty) {
      cancel();
      error = 'Salve ou descarte as alterações não salvas antes de sair.';
    }
  });
  function sync(next: Occurrence) {
    loaded = next.id + ':' + next.revision;
    draftRevision = next.revision;
    value = next.value;
    selected = [...next.checkedSteps];
    actual = localNow();
    date = next.plannedDate;
    time = next.plannedTime ?? '';
    planning = { ...next };
    xp = next.baseXp;
    minutes = undefined;
  }
  $effect(() => {
    void value;
    void actual;
    void minutes;
    void selected;
    void correction;
    void planning;
    void xp;
    preview = undefined;
    payload = undefined;
  });
  function localNow() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  }
  onMount(() => {
    let started = false;
    void reconcileProductivity().catch(
      () => (error = 'Não foi possível atualizar as missões.'),
    );
    const sub = liveQuery(async () => ({
      occurrence: await db.occurrences.get(id),
      tasks: await db.tasks.toArray(),
      records: await db.executionRecords
        .where('occurrenceId')
        .equals(id)
        .toArray(),
      audit: await db.productivityAudit.where('entityId').equals(id).toArray(),
    })).subscribe({
      next: (data) => {
        history = data.records.sort((a, b) => b.revision - a.revision);
        changes = data.audit;
        const next = data.occurrence;
        const task = data.tasks.find((task) => task.id === next?.taskId);
        if (
          !started &&
          next &&
          task &&
          !task.recurrence &&
          !task.plannedDate &&
          !task.completed &&
          !next.supersededBy &&
          !next.skipped
        ) {
          started = true;
          void beginTask(task.id!).catch(
            () => (error = 'Não foi possível iniciar a missão.'),
          );
        }
        ownTask = task;
        archived = !!data.tasks.find((task) => task.id === next?.taskId)
          ?.archived;
        recurring = !!data.tasks.find((task) => task.id === next?.taskId)
          ?.recurrence;
        if (next?.supersededBy) {
          sync(next);
          preview = undefined;
          payload = undefined;
          error = '';
        }
        const dirty = draftDirty;
        row = next;
        if (next && loaded !== next.id + ':' + next.revision) {
          if (dirty && !saving && loaded) {
            error =
              'A ocorrência mudou em outra aba. Seu rascunho foi preservado; reabra para comparar.';
          } else sync(next);
        }
      },
      error: () => (error = 'Não foi possível abrir a ocorrência.'),
    });
    return () => sub.unsubscribe();
  });
  const target = $derived(row ? progressTarget(row) : 1);
  // Uma repetição só muda de dia dentro do próprio ciclo, como na Semana.
  const blocked = $derived(
    row && date && date !== row.plannedDate
      ? isFrequencyGoal(ownTask)
        ? 'goal'
        : moveBlock(ownTask, row.originDate, date)
      : null,
  );
  async function reschedule() {
    const undoId = newPlanId();
    const text = 'Missão remarcada; histórico preservado.';
    await run(
      () =>
        changeOccurrence(
          row!.id,
          row!.revision,
          { plannedDate: date, plannedTime: time || null },
          undoId,
        ),
      text,
    );
    if (notice === text) undo = { id: undoId, text };
  }
  function input(): ProgressInput {
    if (!row) throw new Error('Reabra a ocorrência.');
    return {
      requestId: crypto.randomUUID(),
      sessionId,
      occurrenceId: row.id,
      expectedRevision: draftRevision,
      value,
      checkedSteps: [...selected],
      executedAt: new Date(actual).toISOString(),
      minutes: minutes ?? null,
      correction,
      configuration:
        correction && config
          ? { ...$state.snapshot(planning), baseXp: xp, steps: row.steps }
          : undefined,
    };
  }
  async function run(work: () => Promise<unknown>, message: string) {
    if (saving) return;
    saving = true;
    error = '';
    notice = '';
    try {
      await work();
      const latest = await db.occurrences.get(id);
      if (latest && latest.revision !== draftRevision) sync(latest);
      if (message) notice = message;
    } catch (cause) {
      error =
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar. Seus dados foram preservados.';
    } finally {
      saving = false;
    }
  }
  async function prepare() {
    await run(async () => {
      payload = input();
      const result = await previewProgress(payload!);
      payload = {
        ...payload!,
        expectedDue: result.due,
        expectedProjectDebt: result.projectDebt,
      };
      preview = result;
    }, 'Confira os valores antes de confirmar.');
  }
  async function save() {
    await run(async () => {
      const receipt = await recordProgress(payload ?? input());
      preview = undefined;
      payload = undefined;
      if (receipt) {
        const gross = receipt.grossReward ?? receipt.reward;
        notice = `Bruto: ${gross.xp} XP, ${gross.gold} ouro, ${gross.food} comida. Compensado: ${receipt.compensation?.xp ?? 0} XP, ${receipt.compensation?.gold ?? 0} ouro, ${receipt.compensation?.food ?? 0} comida. Líquido: ${receipt.reward.xp} XP, ${receipt.reward.gold} ouro, ${receipt.reward.food} comida.`;
      }
    }, '');
  }
</script>

<section class="rpg-theme occurrence-execution rpg-frame">
  {#if error}<p role="alert" class="journey-error">{error}</p>{/if}
  {#if draftDirty || error.includes('outra aba')}<Button
      variant="quiet"
      onclick={async () => {
        const current = await db.occurrences.get(id);
        if (current) sync(current);
        preview = undefined;
        payload = undefined;
        error = '';
      }}>Descartar alterações não confirmadas</Button
    >{/if}
  <UndoNotice
    bind:notice
    bind:undo
    onerror={(text) => (error = text)}
    class=""
  />
  {#if row}
    <h2>{row.title}</h2>
    {#if row.supersededBy}<p class="journey-banner">
        Execução substituída. Progresso confirmado e recompensas foram
        preservados no histórico. <a href="/missoes">Abrir missões vigentes</a>
      </p>{:else if row.skipped}<p class="journey-banner">
        Missão pulada. Nenhuma recompensa foi concedida pelo pulo.
      </p>{/if}
    <MissionActions
      {row}
      {recurring}
      disabled={saving || draftDirty || !!preview}
    />
    <progress
      max="100"
      value={Math.round(fraction(row) * 100)}
      aria-label="Progresso da ocorrência"
    ></progress>
    <p>
      {Math.round(fraction(row) * 100)}% · {row.status === 'completed'
        ? 'Concluída'
        : row.status === 'partial'
          ? 'Parcialmente realizada'
          : row.status === 'excused'
            ? 'Pausa justificada'
            : ['discarded', 'excused'].includes(row.status)
              ? 'Fora do planejamento ativo'
              : 'Em planejamento'}
    </p>
    {#if archived}<p class="journey-banner">
        Missão arquivada. Os registros abaixo estão preservados para consulta.
      </p>{/if}
    {#if !archived && !row.supersededBy && !row.skipped && !['excused', 'discarded'].includes(row.status)}
      <fieldset disabled={saving || !!preview} class="progress-controls">
        <legend class="sr-only">Registrar execução</legend>
        <div class="execution-fields">
          {#if row.tracking?.method === 'steps'}
            <fieldset>
              <legend>Etapas realizadas</legend
              >{#each row.steps as step, index (index)}<label class="step"
                  ><input
                    type="checkbox"
                    checked={selected.includes(index)}
                    onchange={(e) => {
                      selected = e.currentTarget.checked
                        ? [...selected, index]
                        : selected.filter((item) => item !== index);
                      value = selected.length;
                      preview = undefined;
                      payload = undefined;
                    }}
                  />{step}</label
                >{/each}
            </fieldset>
          {:else if row.tracking?.method === 'direct' || !row.tracking}<label
              >Conclusão<select bind:value
                ><option value={0}>Pendente</option><option value={1}
                  >Concluída</option
                ></select
              ></label
            >
          {:else}<label
              >{row.tracking.method === 'time'
                ? 'Minutos acumulados realizados'
                : row.tracking.method === 'quantity'
                  ? `Quantidade acumulada (${row.tracking.unit ?? 'unidades'})`
                  : 'Porcentagem realizada'}<input
                type="number"
                min="0"
                step="any"
                bind:value
              />
              <small
                >Meta: {target}{row.tracking.method === 'time'
                  ? ' minutos'
                  : ''}</small
              ></label
            >{/if}
          <label
            >Quando você executou<input
              type="datetime-local"
              bind:value={actual}
            /></label
          >
          {#if row.tracking?.method !== 'time'}<label
              >{correction
                ? 'Tempo total corrigido (minutos)'
                : 'Minutos desta execução (opcional)'}<input
                type="number"
                min="0"
                step="any"
                bind:value={minutes}
              /></label
            >{/if}
        </div>
        <label class="step"
          ><input
            type="checkbox"
            bind:checked={correction}
            onchange={() => {
              preview = undefined;
              payload = undefined;
            }}
          />Corrigir registro anterior</label
        >
        {#if correction}<p class="lmu-hint">
            A correção preserva recursos já disponíveis e pode gerar débitos
            compensados por ganhos futuros.
          </p>
          <label class="step"
            ><input type="checkbox" bind:checked={config} />Corrigir também a
            configuração desta ocorrência</label
          >{#if config}<PlanningDetails bind:value={planning} /><label
              >Dificuldade desta ocorrência<select bind:value={xp}
                >{#if !EFFORTS.some((effort) => effort.xp === row?.baseXp)}<option
                    value={row.baseXp}
                    >Manter recompensa legada ({row.baseXp} XP)</option
                  >{/if}{#each EFFORTS as effort (effort.key)}<option
                    value={effort.xp}
                    >{effort.label} · {effort.xp} XP-base</option
                  >{/each}</select
              ></label
            >{/if}{/if}
      </fieldset>
      {#if preview}<div class="rpg-frame impact" role="status">
          <h3>Impacto da alteração</h3>
          <p>
            Diferença bruta: {preview.delta.xp} XP · {preview.delta.gold} ouro · {preview
              .delta.food} comida.
          </p>
          <p>
            Débito: {preview.debt.xp} XP · {preview.debt.gold} ouro · {preview
              .debt.food} comida.
          </p>
          {#if Object.values(preview.projectDebt).some((amount) => amount > 0)}<p
            >
              Débito adicional ao reabrir o projeto: {preview.projectDebt.xp} XP ·
              {preview.projectDebt.gold} ouro · {preview.projectDebt.food} comida.
            </p>{/if}
          <Button disabled={saving} onclick={save}>Confirmar registro</Button
          ><Button
            variant="quiet"
            onclick={() => {
              preview = undefined;
              payload = undefined;
            }}>Voltar</Button
          >
        </div>
      {:else}<div class="journey-actions">
          <Button disabled={saving} onclick={prepare}
            >{correction ? 'Revisar correção' : 'Registrar parte'}</Button
          ><Button
            variant="secondary"
            disabled={saving}
            onclick={() =>
              run(
                () =>
                  changeOccurrence(
                    row!.id,
                    row!.revision,
                    { status: 'paused' },
                    crypto.randomUUID(),
                  ),
                'Progresso preservado. Você pode retomar depois.',
              )}>Pausar</Button
          >
        </div>{/if}
    {/if}
    {#if !archived && !row.supersededBy && !row.skipped}<details>
        <summary>Remarcar e organizar</summary>
        <div class="execution-fields">
          <label>Nova data<input type="date" bind:value={date} /></label><label
            >Novo início desejado<input
              type="time"
              use:timePicker
              bind:value={time}
            /></label
          >
        </div>
        {#if date && date !== row.plannedDate}<p class="lmu-hint">
            {#if blocked === 'goal'}O dia de uma meta muda na Semana, no ⋯ da
              atividade.{:else if blocked}Esse dia {blocked === 'before'
                ? 'fica '
                : ''}{MOVE_BLOCK_TEXT[blocked]}. Escolha outro.{:else if date >= dateKey()}<DayHint
                {date}
                minutes={plannedMinutes(row)}
                taskId={row.taskId}
              />{/if}
          </p>{/if}
        <Button
          variant="secondary"
          disabled={saving || !date || !!blocked}
          onclick={reschedule}>Remarcar</Button
        >
        {#if row.status === 'discarded'}<Button
            variant="quiet"
            onclick={() =>
              run(
                () =>
                  changeOccurrence(
                    row!.id,
                    row!.revision,
                    { status: 'planned' },
                    crypto.randomUUID(),
                  ),
                'Missão restaurada.',
              )}>Restaurar</Button
          >{:else if row.value === 0 && row.status !== 'excused'}<Button
            variant="quiet"
            onclick={() =>
              run(
                () =>
                  changeOccurrence(
                    row!.id,
                    row!.revision,
                    { status: 'discarded' },
                    crypto.randomUUID(),
                  ),
                'Removida do planejamento ativo; histórico preservado.',
              )}>Descartar do planejamento ativo</Button
          ><label
            >Motivo da pausa justificada<input
              maxlength="500"
              bind:value={reason}
            /></label
          ><Button
            variant="quiet"
            onclick={() =>
              run(
                () => justifyPause([row!.id], reason, crypto.randomUUID()),
                'Pausa registrada sem recompensa.',
              )}>Justificar pausa</Button
          >{/if}
      </details>
    {/if}
    <details>
      <summary>Histórico desta ocorrência</summary>
      <p>
        {(row.actualMinutes ?? 0).toLocaleString('pt-BR', {
          maximumFractionDigits: 1,
        })} minutos realizados registrados · {changes.filter(
          (entry) => entry.action === 'reschedule',
        ).length} reagendamentos.
      </p>
      {#each history.slice(0, historyLimit) as record (record.id)}<p>
          <strong>{record.correction ? 'Correção' : 'Execução'}</strong> · {record.localDate}
          às {record.localTime} · {record.timezone}<br />Progresso: {record.before}
          → {record.after}{record.minutes !== null
            ? ' · Tempo: ' + record.minutes + ' min'
            : ''}
        </p>{/each}
      {#if history.length > historyLimit}<Button
          variant="quiet"
          onclick={() => (historyLimit += 10)}>Mostrar mais registros</Button
        >{/if}
      {#each changes.filter((entry) => entry.action === 'reschedule') as entry (entry.id)}{@const before =
          entry.before as Occurrence}{@const after = entry.after as Occurrence}
        <p>
          Planejamento: {before.plannedDate}
          {before.plannedTime ?? 'flexível'} → {after.plannedDate}
          {after.plannedTime ?? 'flexível'}.
        </p>{/each}
    </details>
    <a class="journey-link" href={'/missao/' + row.taskId}
      >Abrir definição da missão →</a
    >
  {:else}<p>Abrindo ocorrência…</p>{/if}
</section>

<style>
  .occurrence-execution {
    padding: 1.25rem;
    max-width: 900px;
    margin: 1rem auto;
    display: grid;
    gap: 0.85rem;
  }
  .progress-controls {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  h2 {
    font: 500 1.8rem var(--lmu-display);
    color: #efd59c;
  }
  p {
    color: #c6cfbf;
  }
  progress {
    width: 100%;
    accent-color: #cfaa60;
  }
  .execution-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 1rem;
  }
  label {
    display: grid;
    gap: 0.35rem;
    color: #e3dbc9;
  }
  input,
  select {
    background: #17221f;
    color: #eee4cf;
    border: 1px solid #8d7147;
    border-radius: 0.4rem;
    padding: 0.6rem;
    max-width: 100%;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0.5rem 0;
  }
  .impact {
    padding: 1rem;
  }
  details {
    border-top: 1px solid #a27c4355;
    padding-top: 1rem;
  }
  summary {
    cursor: pointer;
    margin-bottom: 0.7rem;
  }
</style>
