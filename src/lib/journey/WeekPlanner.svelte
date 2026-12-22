<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { liveQuery } from 'dexie';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { JourneySnapshot } from '$services/journeyQuery';
  import type { Task } from '$services/db';
  import { db } from '$services/db';
  import type { Occurrence, Routine } from '$services/productivityTypes';
  import { plannedOccurrences } from '$services/occurrenceService';
  import { addCalendarDays, calendarDate } from '$services/calendar';
  import { dateKey } from '$services/rewardService';
  import { moveId, saveDayOrder } from '$services/dayOrder';
  import {
    availableOn,
    fitDay,
    fitLabel,
    hasCapacity,
    type DayFit,
  } from '$services/capacity';
  import { noDurationLabel } from '$services/dayLoad';
  import { moveGoalDay } from '$services/recurrenceActions';
  import { inboxView, setTaskDay } from '$services/inbox';
  import { milestonesOf } from '$services/projectRules';
  import { dayLabel, minutesLabel, sentence } from '$services/capture';
  import {
    dayName,
    daySummary,
    moveToDay,
    rangeLabel,
    routinesLabel,
    weekView,
    type WeekDay,
    type WeekItem,
  } from '$services/week';
  import { countLabel } from '$lib/plural';
  import Button from '$lib/ui/Button.svelte';
  import Icon from '$lib/ui/Icon.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import FitBadge from '$lib/ui/FitBadge.svelte';
  import DayPicker from './DayPicker.svelte';
  import DayTimeDialog from './DayTimeDialog.svelte';
  import ListHeading from './ListHeading.svelte';
  import { captureRequest } from './captureRequest';
  import ReplanDialog from './ReplanDialog.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import WeekGoals from './WeekGoals.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import { todayView } from './todayView';
  import { weekGoals } from '$services/frequency';
  import { weekStart } from '$services/weeklyReview';

  // Semana (lote 5b; cabeçalho, dias e fichas do lote 6D-3).
  let {
    snapshot,
    notices,
  }: {
    snapshot: JourneySnapshot;
    /** Avisos da tela que hospeda a Semana, logo abaixo do título. */
    notices?: Snippet;
  } = $props();
  const today = dateKey();
  const start = $derived.by(() => {
    const date = calendarDate(page.url.searchParams.get('date') ?? '');
    return date ?? today;
  });
  let rows = $state.raw<Occurrence[]>([]),
    routines = $state.raw<Routine[]>([]),
    loaded = $state(false);
  let showRoutines = $state(false),
    showUndated = $state(false),
    reorder = $state(false),
    busy = $state(false),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state('');
  // Layout pela largura disponível: a semana numa linha, em duas, ou um dia
  // por vez. Limites em rem: com texto grande, as colunas precisam de mais
  // espaço. O Sem dia, quando aberto, ocupa a primeira coluna.
  let width = $state(0);
  const rem = $derived.by(() => {
    void width;
    return (
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    );
  });
  // Com o trilho da janela média (6D-2), sete colunas pedem mais espaço.
  const narrow = $derived(width > 0 && width < 52 * rem);
  const columns = $derived(
    showUndated ? (width >= 72 * rem ? 8 : 4) : width >= 58 * rem ? 7 : 4,
  );
  // Uma semana nova abre no dia de hoje ou no primeiro da faixa. A escolha
  // manual, inclusive recolher todos, dura enquanto a faixa não mudar.
  let open = $derived<string | null>(
    start <= today && today <= addCalendarDays(start, 6) ? today : start,
  );
  let dragging = $state<
    { kind: 'row'; item: WeekItem; date: string } | { kind: 'task'; task: Task }
  >();
  let dropDate = $state<string | null>(null),
    dropBefore = $state<string | null>(null);
  let focusAfter = $state<{ id: string; date: string } | null>(null);
  let root = $state<HTMLElement>();

  $effect(() => {
    const from = start;
    const sub = liveQuery(async () => ({
      rows: await plannedOccurrences(from, addCalendarDays(from, 6)),
      routines: await db.routines.toArray(),
    })).subscribe({
      next: (data) => {
        rows = data.rows;
        routines = data.routines;
        loaded = true;
        error = '';
      },
      error: (cause) =>
        (error =
          cause instanceof Error
            ? cause.message
            : 'Não foi possível ler a semana.'),
    });
    return () => sub.unsubscribe();
  });
  const days = $derived(
    weekView({
      start,
      today,
      rows,
      todayRows: todayView(snapshot, today).planned,
      tasks: snapshot.tasks,
      routines,
      occurrences: snapshot.occurrences,
      records: snapshot.executionRecords,
    }),
  );
  // Capacidade: a mesma carga do Hoje e dos seletores, comparada com o tempo
  // de cada dia. Dias passados mostram só o que foi feito.
  const informed = $derived(hasCapacity(snapshot.profile));
  const fits = $derived(
    new Map(
      days.map((day) => [
        day.date,
        fitDay(
          day.load.total,
          day.date < today ? null : availableOn(snapshot.profile, day.date),
        ),
      ]),
    ),
  );
  const fitOf = (day: WeekDay): DayFit => fits.get(day.date)!;
  // Marcos dos projetos ativos: uma marca no dia, fora da carga.
  const milestones = $derived(
    snapshot.projects
      .filter((project) =>
        ['planejando', 'em_andamento'].includes(project.status),
      )
      .flatMap((project) =>
        milestonesOf(project, snapshot.tasks)
          .filter((mark) => mark.date && !mark.done)
          .map((mark) => ({ ...mark, project })),
      ),
  );
  // Escala comum: a mesma largura vale o mesmo tempo em todos os dias.
  const scale = $derived(
    Math.max(
      60,
      ...days.map((day) => Math.max(day.load.total, fitOf(day).available ?? 0)),
    ),
  );
  const ahead = $derived(days.filter((day) => day.date >= today));
  const week = $derived({
    total: ahead.reduce((sum, day) => sum + day.load.total, 0),
    available: ahead.reduce((sum, day) => sum + (fitOf(day).available ?? 0), 0),
    known: ahead.filter((day) => fitOf(day).available !== null),
    over: ahead.filter((day) => fitOf(day).over > 0).length,
  });
  const inKnown = $derived(
    week.known.reduce((sum, day) => sum + day.load.total, 0),
  );
  const ofTime = (fit: DayFit) =>
    fit.available ? `de ${minutesLabel(fit.available)}` : '(dia sem tempo)';
  /** O dia passa do tempo ou usa a reserva: há o que decidir. */
  const tight = (day: WeekDay) =>
    day.date >= today && (!!fitOf(day).over || !!fitOf(day).usedReserve);
  /** O que explica a conta do dia, no menu dele. */
  const notesOf = (day: WeekDay) =>
    [
      day.date >= today ? noDurationLabel(day.load.noDuration) : '',
      day.load.stalled
        ? `${countLabel(day.load.stalled, 'parada', 'paradas')} fora da conta`
        : '',
      fitOf(day).source === 'date' ? 'Tempo informado só para este dia' : '',
    ].filter(Boolean);
  let timeOpen = $state(false),
    timeDate = $state(today),
    replanOpen = $state(false),
    replanDate = $state(today);
  function openTime(date: string) {
    timeDate = date;
    timeOpen = true;
  }
  function openReplan(date: string) {
    replanDate = date;
    replanOpen = true;
  }
  const undated = $derived(inboxView(snapshot, today));
  function addOn(date: string) {
    $captureRequest = date === today ? 'today' : date;
  }
  // Depois de mover, o foco volta à linha (ela é redesenhada).
  $effect(() => {
    void days;
    if (!focusAfter || !root) return;
    const target = root.querySelector<HTMLElement>(
      `[data-day="${focusAfter.date}"] [data-row="${CSS.escape(focusAfter.id)}"] .item-title`,
    );
    if (target) {
      target.focus();
      focusAfter = null;
    }
  });

  // Metas são por semana de domingo a sábado; os 7 dias da tela podem tocar
  // duas. A segunda começa recolhida.
  const firstWeek = $derived(weekStart(start));
  const secondWeek = $derived(
    start === firstWeek ? null : addCalendarDays(firstWeek, 7),
  );
  const secondGoals = $derived(
    secondWeek ? weekGoals(snapshot, secondWeek, today).length : 0,
  );
  function placed(text: string, id: string) {
    error = '';
    notice = text;
    undo = id ? { id, text } : null;
  }
  async function leaveDay(item: WeekItem) {
    await run(
      (undoId) => moveGoalDay(item.row, null, undoId),
      `${item.row.title} saiu deste dia. A meta da semana continua.`,
    );
  }
  function navigate(date: string | null) {
    const url = new URL(page.url.href);
    url.searchParams.set('view', 'agenda');
    url.searchParams.delete('mode');
    if (date && date !== today) url.searchParams.set('date', date);
    else url.searchParams.delete('date');
    void goto(url.pathname + url.search, { reset: false });
  }
  const dayHref = (date: string) =>
    `/missoes?view=agenda&mode=day&date=${date}`;
  const itemMinutes = (item: WeekItem) =>
    item.row.estimatedMinutes ? minutesLabel(item.row.estimatedMinutes) : null;

  async function run(
    work: (undoId: string) => Promise<unknown>,
    message: string,
    undoable = true,
  ) {
    if (busy) return false;
    busy = true;
    error = '';
    try {
      const undoId = newPlanId();
      await work(undoId);
      notice = message;
      undo = undoable ? { id: undoId, text: message } : null;
      return true;
    } catch (cause) {
      error =
        cause instanceof Error ? cause.message : 'Não foi possível mover.';
      return false;
    } finally {
      busy = false;
    }
  }
  async function moveItem(item: WeekItem, target: string) {
    if (target === item.row.plannedDate) return;
    if (
      await run(
        (undoId) => moveToDay(item.row, target, undoId),
        sentence(`${item.row.title} foi para ${dayLabel(target, today)}`),
      )
    ) {
      if (narrow) open = target;
      focusAfter = { id: item.row.id, date: target };
    }
  }
  async function toInbox(item: WeekItem) {
    if (
      await run(
        (undoId) => setTaskDay(item.row.taskId, 'inbox', undoId),
        `${item.row.title} voltou para a Caixa de entrada.`,
      )
    ) {
      await tick();
      root?.querySelector<HTMLElement>('h1')?.focus();
    }
  }
  async function scheduleTask(task: Task, target: string) {
    await run(
      (undoId) => setTaskDay(task.id!, { day: target }, undoId),
      sentence(`${task.title} foi para ${dayLabel(target, today)}`),
    );
  }
  // A ordem muda dentro da lista visível (avulsas ou recorrentes); as
  // outras linhas do dia ficam onde estão.
  const listOf = (day: WeekDay, item: WeekItem) =>
    (day.items.some((entry) => entry.row.id === item.row.id)
      ? day.items
      : day.recurring
    ).map((entry) => entry.row.id);
  async function reorderTo(day: WeekDay, list: string[], item: WeekItem) {
    const members = new Set(list);
    let next = 0;
    const byId = new Map(day.rows.map((row) => [row.id, row]));
    const ordered = day.rows
      .map((row) => (members.has(row.id) ? list[next++] : row.id))
      .map((id) => byId.get(id)!);
    const position = list.indexOf(item.row.id) + 1;
    if (
      await run(
        () => saveDayOrder(day.date, ordered),
        `${item.row.title}: posição ${position} de ${list.length}.`,
        false,
      )
    )
      focusAfter = { id: item.row.id, date: day.date };
  }
  function shift(day: WeekDay, item: WeekItem, delta: number) {
    const list = listOf(day, item);
    const moved = moveId(list, item.row.id, delta);
    if (moved !== list) void reorderTo(day, moved, item);
  }
  function keys(event: KeyboardEvent, day: WeekDay, item: WeekItem) {
    if (!event.altKey || !item.movable) return;
    const delta = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (delta) {
      event.preventDefault();
      shift(day, item, delta);
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const target = addCalendarDays(day.date, step);
    if (target < today) {
      notice = 'A Semana não leva missões para dias que já passaram.';
      return;
    }
    void moveItem(item, target);
  }

  // Arrastar (desktop): entre dias muda o dia; no mesmo dia, a ordem.
  function dragStart(event: DragEvent, payload: NonNullable<typeof dragging>) {
    dragging = payload;
    event.dataTransfer?.setData('text/plain', 'lmup-week');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  function dragEnd() {
    dragging = undefined;
    dropDate = null;
    dropBefore = null;
  }
  function dragOver(event: DragEvent, date: string, before: string | null) {
    if (!dragging || date < today) return;
    event.preventDefault();
    dropDate = date;
    dropBefore = before;
  }
  async function drop(event: DragEvent, day: WeekDay) {
    event.preventDefault();
    const payload = dragging,
      before = dropBefore;
    dragEnd();
    if (!payload || day.date < today) return;
    if (payload.kind === 'task') return scheduleTask(payload.task, day.date);
    if (payload.date !== day.date) return moveItem(payload.item, day.date);
    const ids = listOf(day, payload.item).filter(
      (id) => id !== payload.item.row.id,
    );
    const at = before ? ids.indexOf(before) : -1;
    ids.splice(at < 0 ? ids.length : at, 0, payload.item.row.id);
    await reorderTo(day, ids, payload.item);
  }
</script>

{#snippet itemCard(day: WeekDay, item: WeekItem, index: number, count: number)}
  {#if dragging?.kind === 'row' && dropDate === day.date && dropBefore === item.row.id && dragging.item.row.id !== item.row.id}<li
      class="week-drop"
      aria-hidden="true"
    >
      Solte aqui
    </li>{/if}
  <li
    class="week-item"
    class:done={item.done}
    class:dragging={dragging?.kind === 'row' &&
      dragging.item.row.id === item.row.id}
    data-row={item.row.id}
    draggable={item.movable && !narrow}
    ondragstart={(event) =>
      dragStart(event, { kind: 'row', item, date: day.date })}
    ondragend={dragEnd}
    ondragover={(event) => dragOver(event, day.date, item.row.id)}
  >
    <div class="item-body">
      <a
        class="item-title"
        href={`/missao/${item.row.taskId}`}
        onkeydown={(event) => keys(event, day, item)}>{item.row.title}</a
      >
      <span class="item-meta"
        >{#if item.done}<span>✓ feita</span>{:else if item.row.plannedTime}<span
            class="item-time"
            ><span class="anchor" aria-hidden="true"></span><strong
              >{item.row.plannedTime}</strong
            ></span
          >{/if}<span
          >{itemMinutes(item) ?? '15 min*'}{#if !itemMinutes(item)}<span
              class="sr-only"
            >
              (sem duração, conta 15 min)</span
            >{/if}</span
        >{#if item.repeats && item.row.originDate < day.date}<span
            >de {dayLabel(item.row.originDate, today).toLocaleLowerCase(
              'pt-BR',
            )}</span
          >{/if}</span
      >
    </div>
    {#if item.movable}
      {#if reorder && narrow}<div class="item-order">
          <button
            type="button"
            aria-label={`Subir ${item.row.title}`}
            disabled={busy || index === 0}
            onclick={() => shift(day, item, -1)}>▲</button
          ><button
            type="button"
            aria-label={`Descer ${item.row.title}`}
            disabled={busy || index === count - 1}
            onclick={() => shift(day, item, 1)}>▼</button
          >
        </div>{:else}<DayPicker
          task={snapshot.tasks.find((task) => task.id === item.row.taskId)}
          row={item.row}
          current={day.date}
          title={item.row.title}
          text="⋯"
          label={`Mais ações para ${item.row.title}`}
          onchoose={(target) => moveItem(item, target)}
        >
          {#snippet extra()}
            {#if item.toInbox}<button
                type="button"
                class="menu-action"
                onclick={() => toInbox(item)}>Sem dia</button
              >{/if}{#if item.goal}<button
                type="button"
                class="menu-action"
                onclick={() => leaveDay(item)}>Tirar deste dia</button
              >{/if}
            <button
              type="button"
              class="menu-action"
              onclick={() => goto(`/missao/${item.row.taskId}`)}>Editar</button
            >
          {/snippet}
        </DayPicker>{/if}
    {/if}
  </li>
{/snippet}

{#snippet dayBody(day: WeekDay)}
  {@const repeated = !!day.routines.length || !!day.recurring.length}
  {#if repeated && showRoutines}<ul
      class="week-blocks"
      aria-label="Rotinas e recorrentes"
    >
      {#each day.routines as block (block.id)}<li class="week-block">
          <ApprovedIcon name="rotina" size={18} /><span class="block-name"
            >{block.name}</span
          ><span class="block-meta"
            >{block.time ?? ''}{block.time ? ' · ' : ''}{minutesLabel(
              block.minutes,
            )} · {block.count === 1
              ? '1 item'
              : `${block.count} itens`}{block.done
              ? ` · ${block.done} feitos`
              : ''}</span
          >
        </li>{/each}
      {#each day.recurring as item, index (item.row.id)}{@render itemCard(
          day,
          item,
          index,
          day.recurring.length,
        )}{/each}
    </ul>{/if}
  <ul class="week-items" aria-label={`Missões de ${dayLabel(day.date, today)}`}>
    {#each day.items as item, index (item.row.id)}{@render itemCard(
        day,
        item,
        index,
        day.items.length,
      )}{/each}
    {#if dragging && dropDate === day.date && !dropBefore}<li
        class="week-drop"
        aria-hidden="true"
      >
        Solte aqui{day.date > today ? ' · entra no fim do dia' : ''}
      </li>{/if}
  </ul>
  {#if repeated && !showRoutines}<p class="week-chip">
      <span aria-hidden="true">↻</span>
      {routinesLabel(day)} · {minutesLabel(day.load.routines.minutes)}
    </p>{/if}
  {#if !day.items.length && !repeated && day.date >= today}
    <button
      type="button"
      class="week-empty"
      aria-label={`Adicionar em ${dayLabel(day.date, today)}`}
      onclick={() => addOn(day.date)}
    >
      <Icon name="plus" size={16} />Adicionar
    </button>
  {/if}
{/snippet}

{#snippet dayTitle(day: WeekDay)}
  <time datetime={day.date}>{dayName(day.date, '')}</time>
  {#if day.date === today}<span class="today-tag">hoje</span>{/if}
{/snippet}

{#snippet dayAmount(day: WeekDay)}
  {@const fit = fitOf(day)}
  {#if day.date < today || fit.available === null}{daySummary(day)}{:else}<span
      class="amount"
      ><strong>{minutesLabel(day.load.total)}</strong>&nbsp;{ofTime(fit)}</span
    >{/if}
{/snippet}

{#snippet dayFit(day: WeekDay)}
  {#if tight(day)}<button
      type="button"
      class="fit-button"
      class:over={!!fitOf(day).over}
      aria-label={`${fitLabel(fitOf(day))}. Ver o que pode sair de ${dayLabel(day.date, today)}`}
      title="Ver o que pode sair"
      onclick={() => openReplan(day.date)}
      >{#if fitOf(day).over}<span class="mark" aria-hidden="true">▲</span
        >{/if}{fitLabel(fitOf(day))}</button
    >{:else}<FitBadge small fit={fitOf(day)} />{/if}
{/snippet}

{#snippet dayMenu(day: WeekDay)}
  {@const notes = notesOf(day)}
  <ContextMenu label={`Opções de ${dayLabel(day.date, today)}`}>
    <a href={dayHref(day.date)}>Abrir o dia</a>
    {#if day.date >= today}
      {#if tight(day)}<Button
          variant="quiet"
          onclick={() => openReplan(day.date)}>Ver o que pode sair</Button
        >{/if}
      <Button variant="quiet" onclick={() => openTime(day.date)}
        >{fitOf(day).available === null
          ? 'Definir tempo'
          : 'Mudar tempo'}</Button
      >
      <Button variant="quiet" onclick={() => addOn(day.date)}
        >Adicionar neste dia</Button
      >{/if}
    {#if notes.length}<ul class="day-notes">
        {#each notes as note (note)}<li>{note}</li>{/each}
      </ul>{/if}
  </ContextMenu>
{/snippet}

{#snippet dayMarks(
  day: WeekDay,
)}{#each milestones.filter((mark) => mark.date === day.date) as mark (mark.stageId)}<a
      class="day-mark"
      href={`/projetos/${mark.project.id}`}
      ><span>Marco: {mark.deliverable || mark.stage}</span><small
        >{mark.project.name}</small
      ></a
    >{/each}{/snippet}

{#snippet summary()}<span>{rangeLabel(start)}</span>{#if ahead.length}<span
      ><strong>{minutesLabel(week.total)}</strong>
      {week.known.length === ahead.length
        ? `de ${minutesLabel(week.available)}`
        : 'no total'}</span
    >{#if week.known.length && week.known.length < ahead.length}<span
        >{minutesLabel(inKnown)} de {minutesLabel(week.available)}
        {week.known.length === 1 ? 'no dia' : `nos ${week.known.length} dias`} com
        tempo informado</span
      >{:else if !week.known.length}<span
        ><a href="/config#capacidade">Definir tempo por dia</a></span
      >{/if}{#if week.over}<span class="over"
        ><span aria-hidden="true">▲</span>
        {week.over === 1
          ? '1 dia passa do tempo'
          : `${week.over} dias passam do tempo`}</span
      >{/if}{/if}{/snippet}

{#snippet headActions()}
  <Button
    variant="secondary"
    size="s"
    aria-pressed={showUndated}
    aria-label={`Mostrar Sem dia, ${undated.inbox.length} na caixa`}
    onclick={() => (showUndated = !showUndated)}
    >Sem dia <small class="week-count">{undated.inbox.length}</small></Button
  >
  <Button
    variant="secondary"
    size="s"
    aria-pressed={showRoutines}
    aria-label="Mostrar rotinas"
    onclick={() => (showRoutines = !showRoutines)}>Rotinas</Button
  >
  {#if narrow}<Button
      variant="secondary"
      size="s"
      aria-pressed={reorder}
      onclick={() => (reorder = !reorder)}
      >{reorder ? 'Pronto' : 'Reordenar'}</Button
    >{/if}
  <div class="week-nav">
    <Button
      variant="secondary"
      size="s"
      aria-label="Semana anterior"
      onclick={() => navigate(addCalendarDays(start, -7))}
      ><Icon name="back" size={17} /></Button
    >
    {#if !narrow || start !== today}<Button
        variant="secondary"
        size="s"
        disabled={start === today}
        onclick={() => navigate(null)}>Hoje</Button
      >{/if}
    <Button
      variant="secondary"
      size="s"
      aria-label="Próxima semana"
      onclick={() => navigate(addCalendarDays(start, 7))}
      ><Icon name="arrow" size={17} /></Button
    >
  </div>
{/snippet}

{#snippet undatedDock()}
  <section class="week-inbox" aria-labelledby="week-inbox-title">
    <div class="inbox-head">
      <h2 id="week-inbox-title">Sem dia</h2>
      <a class="day-link" href="/missoes?view=semdia">Abrir tudo</a>
    </div>
    {#if undated.inbox.length}<p class="inbox-tip">
        {narrow ? 'Escolha o dia no ⋯.' : 'Arraste para um dia ou use o ⋯.'}
      </p>
      <ul>
        {#each undated.inbox as entry (entry.task.id)}<li
            class="week-item"
            draggable={!narrow}
            ondragstart={(event) =>
              dragStart(event, { kind: 'task', task: entry.task })}
            ondragend={dragEnd}
          >
            <div class="item-body">
              <a class="item-title" href={`/missao/${entry.task.id}`}
                >{entry.task.title}</a
              ><span class="item-meta"
                >{entry.task.estimatedMinutes
                  ? minutesLabel(entry.task.estimatedMinutes)
                  : 'sem duração'}</span
              >
            </div>
            <DayPicker
              task={entry.task}
              title={entry.task.title}
              text="⋯"
              label={`Escolher dia para ${entry.task.title}`}
              onchoose={(target) => scheduleTask(entry.task, target)}
            />
          </li>{/each}
      </ul>{:else}<p class="inbox-tip">Caixa vazia.</p>{/if}
    {#if undated.someday.length}<p class="inbox-tip">
        {undated.someday.length} em Algum dia.
      </p>{/if}
  </section>
{/snippet}

<div
  class="week"
  class:narrow
  class:tight={columns === 8}
  style:--week-columns={columns}
  bind:this={root}
  bind:clientWidth={width}
>
  <ListHeading
    title="Semana"
    sub={loaded ? summary : undefined}
    actions={headActions}
  />
  {@render notices?.()}
  {#if error}<p role="alert" class="week-error">{error}</p>{/if}
  <UndoNotice
    class="week-notice"
    bind:notice
    bind:undo
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
  {#if loaded}<div class="goal-strip">
      <WeekGoals
        compact
        level={2}
        {snapshot}
        {today}
        week={firstWeek}
        onplaced={placed}
        onfail={(text) => (error = text)}
      />
      {#if secondWeek && secondGoals}<details class="next-goals">
          <summary>Metas da semana seguinte ({secondGoals})</summary>
          <WeekGoals
            compact
            level={2}
            {snapshot}
            {today}
            week={secondWeek}
            title="Semana seguinte"
            onplaced={placed}
            onfail={(text) => (error = text)}
          />
        </details>{/if}
    </div>{/if}

  {#if !loaded}<p>Abrindo a semana…</p>{:else if narrow}
    {#if showUndated}{@render undatedDock()}{/if}
    <div class="week-accordion">
      {#each days as day (day.date)}<section
          class="week-fold"
          data-day={day.date}
          class:today={day.date === today}
          aria-label={dayLabel(day.date, today)}
        >
          <div class="fold-head">
            <h2>
              <button
                type="button"
                class="fold-toggle"
                aria-expanded={open === day.date}
                onclick={() => (open = open === day.date ? null : day.date)}
                ><span class="fold-caret" aria-hidden="true"></span><span
                  class="fold-name">{@render dayTitle(day)}</span
                ><span class="fold-sum"
                  >{@render dayAmount(day)}<FitBadge
                    small
                    fit={fitOf(day)}
                  /></span
                >{#if day.load.count || fitOf(day).available !== null}<span
                    class="fold-meter"
                    ><CapacityMeter
                      thin
                      planned={day.load.total}
                      done={day.load.done}
                      available={fitOf(day).available}
                      reserve={fitOf(day).reserve}
                      {scale}
                    /></span
                  >{/if}</button
              >
            </h2>
            {@render dayMenu(day)}
          </div>
          {#if open === day.date}<div class="fold-body">
              {@render dayMarks(day)}
              {@render dayBody(day)}
            </div>{/if}
        </section>{/each}
    </div>
    {#if !reorder}<p class="week-tip">
        No ⋯ de cada item: escolher dia, Sem dia ou editar.
      </p>{/if}
  {:else}
    <div class="week-grid">
      {#if showUndated}{@render undatedDock()}{/if}
      {#each days as day (day.date)}<section
          class="week-day"
          data-day={day.date}
          class:today={day.date === today}
          class:past={day.date < today}
          class:drop-target={dragging && dropDate === day.date}
          aria-label={dayLabel(day.date, today)}
          ondragover={(event) => dragOver(event, day.date, null)}
          ondragleave={(event) => {
            if (
              !(event.currentTarget as HTMLElement).contains(
                event.relatedTarget as Node,
              )
            )
              dropDate = null;
          }}
          ondrop={(event) => drop(event, day)}
        >
          <div class="day-head">
            <div class="day-name">
              <h2>
                <a href={dayHref(day.date)}>{@render dayTitle(day)}</a>
              </h2>
              {@render dayMenu(day)}
            </div>
            <CapacityMeter
              thin
              planned={day.load.total}
              done={day.load.done}
              available={fitOf(day).available}
              reserve={fitOf(day).reserve}
              {scale}
            />
            <span class="day-sum">{@render dayAmount(day)}</span>
            {@render dayFit(day)}
          </div>
          <div class="day-body">
            {@render dayMarks(day)}
            {@render dayBody(day)}
          </div>
        </section>{/each}
    </div>
    <p class="week-tip">
      {informed
        ? 'Na barra, o traço é o tempo disponível e o vermelho é o que passa dele. '
        : 'A barra compara a carga dos dias. '}* Sem duração conta 15 min.
      Arraste entre os dias ou use o ⋯ de cada item. No teclado, Alt + ←/→ muda
      o dia e Alt + ↑/↓ muda a ordem. Itens sem hora entram no fim do dia; horas
      fixas ficam na hora.
    </p>
  {/if}
</div>
<DayTimeDialog
  bind:open={timeOpen}
  date={timeDate}
  profile={snapshot.profile}
  onsaved={(text) => (notice = text)}
/>
<ReplanDialog bind:open={replanOpen} date={replanDate} {snapshot} />

<style>
  .week {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .week > :global(.list-heading) {
    margin-bottom: 0;
  }
  .week :global(.list-heading p strong) {
    color: var(--lmu-text, #eee9db);
  }
  .over {
    color: var(--lmu-danger, #ffb4a9);
    font-weight: 600;
  }
  .goal-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 28px;
  }
  .goal-strip:empty {
    display: none;
  }
  .next-goals[open] {
    flex-basis: 100%;
  }
  .week :global([aria-pressed='true']) {
    border-color: var(--lmu-positive, #7bc4b1);
    background: var(--lmu-raised, #1d302d);
  }
  .week-tip,
  .inbox-tip,
  .day-sum,
  .fold-sum,
  .item-meta,
  .block-meta,
  .week-empty,
  .week-chip {
    color: var(--lmu-muted, #a6b9a6);
  }
  .week-nav {
    display: flex;
    gap: 6px;
  }
  .next-goals summary {
    min-height: 28px;
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.8125rem;
    cursor: pointer;
  }
  .week-tip {
    margin: 4px 0 0;
    max-width: 100ch;
    font-size: 0.8125rem;
    line-height: 1.6;
    text-wrap: pretty;
  }
  .week :global(.week-notice),
  .week-error {
    margin: 0;
  }
  .week-error {
    color: var(--lmu-danger, #f0a093);
  }
  h2 {
    margin: 0;
    font: 600 0.9375rem var(--lmu-font);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .week-grid {
    display: grid;
    grid-template-columns: repeat(var(--week-columns), minmax(0, 1fr));
    grid-template-rows: auto auto;
    column-gap: 7px;
  }
  .week-day {
    display: grid;
    /* Cabeçalhos da mesma altura: as barras e as listas ficam alinhadas. */
    grid-row: span 2;
    grid-template-rows: subgrid;
    /* Sem isto, uma palavra longa alarga a coluna por cima da vizinha. */
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    margin-bottom: 7px;
    padding: 8px;
    border: 1px solid var(--lmu-line);
    border-radius: 12px;
    background:
      linear-gradient(var(--lmu-surface), transparent 17rem),
      color-mix(in srgb, var(--lmu-bg) 65%, var(--lmu-surface));
  }
  .tight .week-grid {
    column-gap: 5px;
  }
  .tight .week-day,
  .tight .week-inbox {
    padding-inline: 5px;
  }
  .narrow :global(.list-heading .lmu-button) {
    padding-inline: 10px;
    font-size: 0.875rem;
  }
  .week-count {
    display: inline-grid;
    place-items: center;
    min-width: 1.4rem;
    padding: 0 4px;
    border-radius: 20px;
    color: var(--lmu-positive);
    background: color-mix(in srgb, var(--lmu-positive) 12%, transparent);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .week-day.today,
  .week-fold.today {
    border-color: color-mix(in srgb, var(--lmu-action) 74%, var(--lmu-bg));
    background:
      linear-gradient(160deg, #e9bf7217, transparent 9rem), var(--lmu-surface);
  }
  .today time {
    color: var(--lmu-action);
  }
  .day-name a,
  .fold-name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 5px;
  }
  time {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .day-name time {
    font-size: 1.0625rem;
  }
  .week-day.drop-target {
    outline: 2px dashed var(--lmu-focus, #b8e5dc);
  }
  .past {
    background: var(--lmu-bg);
    color: var(--lmu-muted);
  }
  .day-head {
    display: grid;
    gap: 5px;
    align-content: start;
    margin-bottom: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--lmu-line, #3b5047);
  }
  .day-name {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 2px;
  }
  .day-name a {
    color: inherit;
    text-decoration: none;
  }
  .day-name a:hover,
  .day-name a:focus-visible {
    text-decoration: underline;
  }
  .day-name :global(.context-trigger),
  .week-item :global(.context-trigger) {
    min-width: 28px;
    min-height: 30px;
    font-size: 1.05rem;
    line-height: 1;
  }
  .day-sum {
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .day-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    align-content: start;
    min-height: 100px;
  }
  .today-tag {
    display: inline-block;
    font: 600 0.75rem/1.45 var(--lmu-font);
    color: var(--lmu-action);
    white-space: nowrap;
  }
  .amount strong {
    color: var(--lmu-text, #eee9db);
  }
  .fit-button {
    justify-self: start;
    min-height: 24px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--lmu-text, #eee9db);
    font: 600 0.8125rem var(--lmu-font);
    text-align: left;
    text-decoration: underline;
    text-decoration-color: #ffffff55;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .fit-button.over {
    color: var(--lmu-danger, #ffb4a9);
  }
  .mark {
    margin-right: 5px;
  }
  .fit-button:hover {
    text-decoration-color: currentColor;
  }
  .fit-button:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .day-head :global(.fit.small) {
    font-size: 0.8125rem;
  }
  .day-notes {
    padding: 6px 12px 4px;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--lmu-muted, #a6b9a6);
  }
  .day-mark {
    display: grid;
    padding: 5px 7px;
    border-left: 3px solid #d8b35a;
    border-radius: 6px;
    background: #2a2416;
    color: #f1ead6;
    font-size: 0.8125rem;
    line-height: 1.35;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .day-mark:hover span {
    text-decoration: underline;
  }
  .day-mark span {
    font-weight: 600;
  }
  .day-mark small {
    font-weight: 400;
    font-size: 0.75rem;
    color: #c9d3cc;
  }
  .week-chip {
    margin: 2px 0 0;
    font-size: 0.75rem;
    line-height: 1.4;
  }
  .week-blocks,
  .week-items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .week-block {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 6px;
    padding: 5px 7px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 6px;
    font-size: 0.8125rem;
  }
  .block-name {
    flex: 1 1 4rem;
    min-width: 0;
    overflow-wrap: break-word;
  }
  .block-meta {
    font-size: 0.75rem;
  }
  .week-item {
    display: flex;
    align-items: flex-start;
    border-radius: 6px;
    background: color-mix(in srgb, var(--lmu-raised) 75%, var(--lmu-surface));
    box-shadow: inset 0 1px 0 #ffffff0b;
    overflow-wrap: anywhere;
    font-size: 0.8125rem;
    line-height: 1.3;
  }
  .week-item.done {
    background: color-mix(in srgb, var(--lmu-positive) 7%, var(--lmu-bg));
  }
  .week-item:hover,
  .week-item:focus-within {
    background: var(--lmu-raised, #1d302d);
  }
  .week-item[draggable='true'] {
    cursor: grab;
  }
  .week-item.dragging {
    opacity: 0.5;
  }
  .item-body {
    flex: 1;
    min-width: 0;
    padding: 8px 0 8px 8px;
    overflow-wrap: anywhere;
  }
  .item-title {
    display: block;
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .item-title:hover,
  .item-title:focus-visible {
    text-decoration: underline;
  }
  .done .item-title {
    text-decoration: line-through;
    color: var(--lmu-muted, #a6b9a6);
  }
  .item-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 6px;
    margin-top: 4px;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .item-time {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .item-time strong {
    color: var(--lmu-text, #eee9db);
  }
  .anchor {
    width: 6px;
    height: 6px;
    background: var(--lmu-text, #eee9db);
    transform: rotate(45deg);
  }
  .item-order {
    display: flex;
    gap: 4px;
    padding: 4px;
  }
  .item-order button {
    width: 44px;
    height: 44px;
    border: 1px solid var(--lmu-control-line, #70868b);
    border-radius: 6px;
    background: var(--lmu-surface, #101f23);
    color: var(--lmu-text, #eee9db);
  }
  .item-order button:disabled {
    opacity: 0.4;
  }
  .menu-action {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 6px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--lmu-text, #eee9db);
    font: inherit;
    font-size: 0.92rem;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .menu-action:hover,
  .menu-action:focus-visible {
    background: var(--lmu-raised, #1d302d);
  }
  .week-drop {
    display: grid;
    place-items: center;
    min-height: 48px;
    padding: 6px;
    border: 2px dashed var(--lmu-focus, #b8e5dc);
    border-radius: 6px;
    font-size: 0.75rem;
    color: var(--lmu-focus, #b8e5dc);
    text-align: center;
  }
  .week-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 4px;
    min-height: 44px;
    padding: 4px;
    font: 500 0.8125rem var(--lmu-font);
    border: 1px dashed var(--lmu-control-line);
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
  }
  .week-empty:hover,
  .week-empty:focus-visible {
    background: var(--lmu-raised);
    color: var(--lmu-text);
    border-color: var(--lmu-positive);
  }
  .day-link {
    font-size: 0.8125rem;
    color: var(--lmu-link, #d6e2db);
  }
  .week-inbox {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 6px;
    min-width: 0;
    margin-bottom: 7px;
    padding: 7px;
    border: 1px dashed var(--lmu-control-line, #70868b);
    border-radius: 8px;
    overflow: auto;
  }
  /* A altura vem dos dias: a lista rola, em vez de esticar a semana. */
  .week-grid .week-inbox {
    grid-row: span 2;
    contain: size;
    min-height: 20rem;
  }
  .week-inbox ul {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .inbox-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 2px 8px;
  }
  .inbox-tip {
    margin: 0;
    font-size: 0.75rem;
  }
  .week-accordion {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .week-fold {
    border: 1px solid var(--lmu-line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--lmu-surface) 64%, var(--lmu-bg));
  }
  .week-fold:has(.fold-toggle[aria-expanded='true']):not(.today) {
    background: var(--lmu-surface);
    border-color: var(--lmu-control-line);
  }
  .fold-head {
    display: flex;
    align-items: flex-start;
    padding-right: 2px;
  }
  .fold-head h2 {
    flex: 1;
    min-width: 0;
  }
  .fold-toggle {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    width: 100%;
    min-height: 48px;
    padding: 7px 4px 7px 10px;
    border: 0;
    background: none;
    color: var(--lmu-text, #eee9db);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .fold-toggle:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: -2px;
  }
  .fold-sum {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0 10px;
    font-variant-numeric: tabular-nums;
    margin-left: auto;
    font-size: 0.8125rem;
    font-weight: 400;
  }
  .fold-sum :global(.fit.small) {
    font-size: 0.8125rem;
  }
  .fold-caret {
    width: 7px;
    height: 7px;
    border: solid var(--lmu-muted);
    border-width: 0 2px 2px 0;
    transform: rotate(-45deg);
  }
  .fold-toggle[aria-expanded='true'] .fold-caret {
    transform: rotate(45deg);
  }
  .fold-meter {
    flex: 1 1 100%;
  }
  .fold-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 0 8px 8px;
  }
  .narrow .fold-head :global(.context-trigger),
  .narrow .week-item :global(.context-trigger) {
    min-width: 44px;
    min-height: 44px;
    font-size: 1.35rem;
  }
  .narrow .week-item {
    font-size: 0.9375rem;
  }
  .narrow .item-title {
    font-weight: 600;
  }
  .narrow .item-body {
    padding-block: 7px;
  }
  .narrow .item-meta {
    font-size: 0.8125rem;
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
