<script lang="ts">
  import { tick } from 'svelte';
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
    hasCapacity,
    type DayFit,
  } from '$services/capacity';
  import { noDurationLabel, plannedLabel } from '$services/dayLoad';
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
  import Button from '$lib/ui/Button.svelte';
  import ApprovedIcon from '$lib/ui/ApprovedIcon.svelte';
  import CapacityMeter from '$lib/ui/CapacityMeter.svelte';
  import FitBadge from '$lib/ui/FitBadge.svelte';
  import DayPicker from './DayPicker.svelte';
  import DayTimeDialog from './DayTimeDialog.svelte';
  import ReplanDialog from './ReplanDialog.svelte';
  import UndoNotice from './UndoNotice.svelte';
  import WeekGoals from './WeekGoals.svelte';
  import { newPlanId, type PlanUndo } from './planUndo';
  import { todayView } from './todayView';
  import { weekGoals } from '$services/frequency';
  import { weekStart } from '$services/weeklyReview';

  // Missões › Semana (lote 5b, design P1 desktop e S1 mobile).
  let { snapshot }: { snapshot: JourneySnapshot } = $props();
  const INBOX_PREVIEW = 4;
  const today = dateKey();
  const start = $derived.by(() => {
    const date = calendarDate(page.url.searchParams.get('date') ?? '');
    return date ?? today;
  });
  let rows = $state.raw<Occurrence[]>([]),
    routines = $state.raw<Routine[]>([]),
    loaded = $state(false);
  let showRoutines = $state(false),
    reorder = $state(false),
    busy = $state(false),
    notice = $state(''),
    undo = $state<PlanUndo | null>(null),
    error = $state('');
  // Layout pela largura disponível: colunas com o Sem dia (design P1),
  // colunas sem ele, ou um dia por vez (design S1). Limites em rem: com
  // texto grande, as colunas precisam de mais espaço.
  let width = $state(0);
  const rem = $derived.by(() => {
    void width;
    return (
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    );
  });
  // Com o trilho da janela média (6D-2), sete colunas pedem mais espaço.
  const narrow = $derived(width > 0 && width < 52 * rem);
  const wide = $derived(width >= 72 * rem);
  let open = $state<string | null>(null);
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
    count: ahead.reduce((sum, day) => sum + day.load.count, 0),
    noDuration: ahead.reduce((sum, day) => sum + day.load.noDuration, 0),
    available: ahead.reduce((sum, day) => sum + (fitOf(day).available ?? 0), 0),
    known: ahead.filter((day) => fitOf(day).available !== null),
    over: ahead.filter((day) => fitOf(day).over > 0),
    space: ahead
      .filter((day) => fitOf(day).left >= 30)
      .sort((a, b) => fitOf(b).left - fitOf(a).left)
      .slice(0, 2),
  });
  const inKnown = $derived(
    week.known.reduce((sum, day) => sum + day.load.total, 0),
  );
  const ofTime = (fit: DayFit) =>
    fit.available ? `de ${minutesLabel(fit.available)}` : '(dia sem tempo)';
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
  // No celular, um dia aberto por vez; começa por hoje.
  $effect(() => {
    if (!open || !days.some((day) => day.date === open))
      open = days.some((day) => day.date === today) ? today : days[0].date;
  });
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
      root?.querySelector<HTMLElement>('.week-title')?.focus();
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
      <span class="item-time"
        >{#if item.done}✓ feita{:else if item.row.plannedTime}<span
            class="anchor"
            aria-hidden="true"
          ></span><strong>{item.row.plannedTime}</strong>{:else}sem hora{/if}</span
      >
      <a
        class="item-title"
        href={`/missao/${item.row.taskId}`}
        onkeydown={(event) => keys(event, day, item)}>{item.row.title}</a
      >{#if item.repeats && item.row.originDate < day.date}<span
          class="item-origin"
          >de {dayLabel(item.row.originDate, today).toLocaleLowerCase(
            'pt-BR',
          )}</span
        >{/if}
      <span class="item-minutes"
        >{itemMinutes(item) ?? '15 min*'}{#if !itemMinutes(item)}<span
            class="sr-only"
          >
            (sem duração, conta 15 min)</span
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
  {#if day.routines.length || day.recurring.length}
    {#if showRoutines}<ul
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
      </ul>{:else}<span class="week-chip"
        ><span aria-hidden="true">↻</span>
        {routinesLabel(day)} · {minutesLabel(day.load.routines.minutes)}</span
      >{/if}
  {/if}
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
  {#if !day.items.length && !day.routines.length && !day.recurring.length && day.date >= today}<p
      class="week-empty"
    >
      Livre
    </p>{/if}
{/snippet}

{#snippet dayTitle(day: WeekDay)}{dayName(
    day.date,
    '',
  )}{#if day.date === today}&nbsp;<span class="today-tag">hoje</span
    >{/if}{/snippet}

{#snippet dayAmount(day: WeekDay)}
  {@const fit = fitOf(day)}
  {#if day.date < today || fit.available === null}{daySummary(day)}{:else}<span
      class="amount"
      ><strong>{minutesLabel(day.load.total)}</strong>{#if narrow}&nbsp;{ofTime(
          fit,
        )}{:else}<button
          type="button"
          class="time-button"
          title="Mudar o tempo deste dia"
          aria-label={`${dayLabel(day.date, today)}: ${ofTime(fit)}. Mudar o tempo`}
          onclick={() => openTime(day.date)}>{ofTime(fit)}</button
        >{/if}</span
    >{/if}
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

{#snippet dayTools(day: WeekDay)}
  {@const fit = fitOf(day)}
  {@const own = narrow || (informed && fit.available === null)}
  {#if day.date >= today && (fit.over || fit.usedReserve || own)}<div
      class="day-tools"
    >
      {#if fit.over || fit.usedReserve}<button
          type="button"
          class="tool strong"
          aria-label={`Ver o que pode sair de ${dayLabel(day.date, today)}`}
          onclick={() => openReplan(day.date)}>Ver o que pode sair</button
        >{/if}
      {#if own}<button
          type="button"
          class="tool"
          aria-label={`${fit.available === null ? 'Definir' : 'Mudar'} tempo de ${dayLabel(day.date, today)}`}
          onclick={() => openTime(day.date)}
          >{fit.available === null ? 'Definir tempo' : 'Mudar tempo'}</button
        >{/if}
    </div>{/if}
{/snippet}

{#snippet weekSummary()}
  {#if ahead.length}<section class="week-load" aria-label="Carga da semana">
      <p class="load-main">
        <strong
          >{plannedLabel(week.total)}{week.known.length === ahead.length
            ? ` de ${minutesLabel(week.available)}`
            : ''}</strong
        >
        <span
          >{week.count === 1
            ? '1 atividade'
            : `${week.count} atividades`}{ahead.length < days.length
            ? ' de hoje em diante'
            : ''}</span
        >{#if week.noDuration}<span>{noDurationLabel(week.noDuration)}</span
          >{/if}
      </p>
      {#if week.known.length}{#if week.known.length < ahead.length}<p
            class="load-line"
          >
            <span
              >{week.known.length === 1
                ? 'No dia'
                : `Nos ${week.known.length} dias`} com tempo informado: {minutesLabel(
                inKnown,
              )} de {minutesLabel(week.available)}</span
            >
          </p>{/if}
        <p class="load-line">
          {#if week.over.length}<span class="load-group"
              ><span class="load-over"
                ><span aria-hidden="true">▲</span> Passam do tempo:</span
              >{#each week.over as day (day.date)}<button
                  type="button"
                  class="tool"
                  onclick={() => openReplan(day.date)}
                  >{dayName(day.date, '')}, {minutesLabel(
                    fitOf(day).over,
                  )}</button
                >{/each}</span
            >{:else}<span>Nenhum dia passa do tempo.</span>{/if}
          {#if week.space.length}<span
              >Mais espaço: {week.space
                .map(
                  (day) =>
                    `${dayName(day.date, '')}, ${minutesLabel(fitOf(day).left)}`,
                )
                .join(' · ')}</span
            >{/if}
        </p>{:else}<p class="load-line">
          <span>Diga quanto tempo tem por dia para ver o que cabe.</span><a
            class="day-link"
            href="/config#capacidade">Definir tempo por dia →</a
          >
        </p>{/if}
    </section>{/if}
{/snippet}

{#snippet undatedLink()}
  <a class="week-undated-link" href="/missoes?view=semdia"
    ><strong>Sem dia</strong><span
      >{undated.inbox.length} na caixa · {undated.someday.length} algum dia</span
    ><span class="open">Abrir ›</span></a
  >
{/snippet}

<div class="week" bind:this={root} bind:clientWidth={width}>
  <div class="week-head">
    <h2 class="week-title" tabindex="-1">
      {start === today ? 'Próximos 7 dias' : 'Semana'}
    </h2>
    <span class="week-range">{rangeLabel(start)}</span>
    <span class="week-spacer"></span>
    {#if narrow}<Button
        variant={reorder ? 'primary' : 'quiet'}
        size="s"
        aria-pressed={reorder}
        onclick={() => (reorder = !reorder)}
        >{reorder ? 'Pronto' : 'Reordenar'}</Button
      >{/if}
    <Button
      variant="quiet"
      size="s"
      aria-pressed={showRoutines}
      onclick={() => (showRoutines = !showRoutines)}>Mostrar rotinas</Button
    >
    <div class="week-nav">
      <Button
        variant="secondary"
        size="s"
        aria-label="Semana anterior"
        onclick={() => navigate(addCalendarDays(start, -7))}>‹</Button
      >
      <Button
        variant="secondary"
        size="s"
        disabled={start === today}
        onclick={() => navigate(null)}>Hoje</Button
      >
      <Button
        variant="secondary"
        size="s"
        aria-label="Próxima semana"
        onclick={() => navigate(addCalendarDays(start, 7))}>›</Button
      >
    </div>
  </div>
  {#if error}<p role="alert" class="week-error">{error}</p>{/if}
  <UndoNotice
    class="week-notice"
    bind:notice
    bind:undo
    onerror={(text) => (error = text)}
    onundone={() => (error = '')}
  />
  {#if loaded}{@render weekSummary()}
    <WeekGoals
      {snapshot}
      {today}
      week={firstWeek}
      onplaced={placed}
      onfail={(text) => (error = text)}
    />
    {#if secondWeek && secondGoals}<details class="next-goals">
        <summary>Metas da semana seguinte ({secondGoals})</summary>
        <WeekGoals
          {snapshot}
          {today}
          week={secondWeek}
          title="Semana seguinte"
          onplaced={placed}
          onfail={(text) => (error = text)}
        />
      </details>{/if}{/if}

  {#if !loaded}<p>Abrindo a semana…</p>{:else if narrow}
    {@render undatedLink()}
    {#if !reorder}<p class="week-tip">
        No ⋯ de cada item: escolher dia, Sem dia ou editar.
      </p>{/if}
    <div class="week-accordion">
      {#each days as day (day.date)}<section
          class="week-fold"
          data-day={day.date}
          class:today={day.date === today}
          aria-label={dayLabel(day.date, today)}
        >
          <h3>
            <button
              type="button"
              class="fold-toggle"
              aria-expanded={open === day.date}
              onclick={() => (open = open === day.date ? null : day.date)}
              ><span class="fold-name">{@render dayTitle(day)}</span><span
                class="fold-sum"
                >{@render dayAmount(day)}<FitBadge
                  small
                  fit={fitOf(day)}
                /></span
              ><span class="fold-caret" aria-hidden="true"
                >{open === day.date ? '▾' : '▸'}</span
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
          </h3>
          {#if open === day.date}<div class="fold-body">
              {@render dayMarks(day)}
              {@render dayTools(day)}
              {@render dayBody(day)}
              <a class="day-link" href={dayHref(day.date)}>Abrir o dia →</a>
            </div>{/if}
        </section>{/each}
    </div>
  {:else}
    {#if !wide}{@render undatedLink()}{/if}
    <div class="week-grid" class:with-inbox={wide}>
      {#if wide}<section class="week-inbox" aria-labelledby="week-inbox-title">
          <div class="inbox-head">
            <h3 id="week-inbox-title">Sem dia</h3>
            <span>{undated.inbox.length} na caixa</span>
          </div>
          <p class="inbox-tip">Arraste para um dia ou use “Escolher dia”.</p>
          <ul>
            {#each undated.inbox.slice(0, INBOX_PREVIEW) as entry (entry.task.id)}<li
                class="inbox-card"
                draggable="true"
                ondragstart={(event) =>
                  dragStart(event, { kind: 'task', task: entry.task })}
                ondragend={dragEnd}
              >
                <span class="inbox-title"
                  ><span class="grip" aria-hidden="true">⠿</span><a
                    href={`/missao/${entry.task.id}`}>{entry.task.title}</a
                  ></span
                >
                <span class="inbox-foot"
                  >{entry.task.estimatedMinutes
                    ? minutesLabel(entry.task.estimatedMinutes)
                    : 'sem duração'}<DayPicker
                    task={entry.task}
                    title={entry.task.title}
                    onchoose={(target) => scheduleTask(entry.task, target)}
                  /></span
                >
              </li>{/each}
          </ul>
          {#if !undated.inbox.length}<p class="inbox-tip">Caixa vazia.</p>{/if}
          <a class="day-link" href="/missoes?view=semdia"
            >{undated.inbox.length > INBOX_PREVIEW
              ? `Ver as ${undated.inbox.length} →`
              : 'Abrir Sem dia →'}</a
          >
        </section>{/if}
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
            <h3>
              <a href={dayHref(day.date)}>{@render dayTitle(day)}</a>
            </h3>
            <span class="day-sum">{@render dayAmount(day)}</span>
            <CapacityMeter
              thin
              planned={day.load.total}
              done={day.load.done}
              available={fitOf(day).available}
              reserve={fitOf(day).reserve}
              {scale}
            />
            <FitBadge small fit={fitOf(day)} />
            {#if day.load.noDuration && day.date >= today}<span class="day-sum"
                >{day.load.noDuration} sem duração*</span
              >{/if}
            {#if fitOf(day).source === 'date'}<span class="day-sum"
                >tempo só deste dia</span
              >{/if}
            {#if day.load.stalled}<span class="day-sum"
                >{day.load.stalled === 1
                  ? '1 parada fora da conta'
                  : `${day.load.stalled} paradas fora da conta`}</span
              >{/if}
            {@render dayMarks(day)}
            {@render dayTools(day)}
          </div>
          <div class="day-body">{@render dayBody(day)}</div>
        </section>{/each}
    </div>
    <p class="week-tip">
      {informed
        ? 'Na barra, o traço é o tempo disponível e o hachurado é o que passa dele. '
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
    gap: 14px;
    min-width: 0;
  }
  .week-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .week-title {
    margin: 0;
    font:
      500 2rem 'LMUP Cormorant',
      Georgia,
      serif;
    color: var(--lmu-heading, #fff1d6);
  }
  .week-title:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .week-range,
  .week-tip,
  .inbox-tip,
  .day-sum,
  .fold-sum,
  .item-time,
  .item-minutes,
  .block-meta,
  .week-empty {
    color: var(--lmu-muted, #a6b9a6);
  }
  .week-range {
    font-size: 0.875rem;
  }
  .week-spacer {
    flex: 1;
  }
  .week-nav {
    display: flex;
    gap: 6px;
  }
  .item-origin {
    flex-basis: 100%;
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.75rem;
  }
  .next-goals summary {
    min-height: 32px;
    color: var(--lmu-muted, #a6b9a6);
    font-size: 0.85rem;
    cursor: pointer;
  }
  .week-tip {
    margin: 0;
    font-size: 0.85rem;
  }
  .week :global(.week-notice),
  .week-error {
    margin: 0;
  }
  .week-error {
    color: var(--lmu-danger, #f0a093);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .week-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: auto auto;
    gap: 6px 10px;
  }
  .week-grid.with-inbox {
    grid-template-columns: minmax(170px, 210px) repeat(7, minmax(0, 1fr));
  }
  .week-inbox {
    grid-row: span 2;
    align-content: start;
    display: grid;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 10px;
    background: var(--lmu-surface, #101f23);
  }
  .inbox-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
  }
  .inbox-head h3 {
    margin: 0;
    font-size: 0.95rem;
  }
  .inbox-head span {
    font-size: 0.8rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .inbox-tip {
    margin: 0;
    font-size: 0.75rem;
  }
  .week-inbox ul {
    display: grid;
    gap: 8px;
  }
  .inbox-card {
    display: grid;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 8px;
    background: var(--lmu-bg, #0b181b);
    cursor: grab;
  }
  .inbox-title {
    display: flex;
    gap: 6px;
    font-size: 0.875rem;
    font-weight: 600;
    overflow-wrap: break-word;
  }
  .grip {
    color: #5d6f69;
  }
  .inbox-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .week-day {
    display: grid;
    gap: 6px;
    /* Cabeçalhos da mesma altura: as barras e as listas ficam alinhadas. */
    grid-row: span 2;
    grid-template-rows: subgrid;
    /* Sem isto, uma palavra longa alarga a coluna por cima da vizinha. */
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    padding: 2px;
    border-radius: 10px;
  }
  .day-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    align-content: start;
    min-height: 100px;
  }
  .time-button {
    min-height: 24px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    margin-left: 0.3em;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .time-button:hover {
    color: var(--lmu-text, #eee9db);
  }
  .time-button:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .week-day.drop-target {
    background: #b8e5dc0d;
  }
  .day-head {
    display: grid;
    gap: 3px;
    align-content: start;
    margin: 0;
    padding: 8px 10px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 8px;
    font-size: 0.875rem;
  }
  .day-head h3 {
    margin: 0;
    font-size: 0.95rem;
  }
  .today-tag {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid var(--lmu-control-line, #70868b);
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .amount strong {
    color: var(--lmu-text, #eee9db);
    font-size: 0.9rem;
  }
  .day-mark {
    display: grid;
    padding: 4px 8px;
    border-left: 2px solid #d8b35a;
    border-radius: 2px;
    background: #d8b35a14;
    color: #f1ead6;
    font-size: 0.8125rem;
    line-height: 1.4;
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
  .day-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
  }
  .tool {
    min-height: 28px;
    padding: 2px 0;
    border: 0;
    background: none;
    color: var(--lmu-link, #d6e2db);
    font: inherit;
    font-size: 0.75rem;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .tool.strong {
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
  }
  .tool:focus-visible {
    outline: 2px solid var(--lmu-focus, #b8e5dc);
    outline-offset: 2px;
  }
  .week-load {
    display: grid;
    gap: 4px;
    padding: 12px 14px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 10px;
    background: var(--lmu-surface, #101f23);
    font-size: 0.875rem;
  }
  .load-main,
  .load-line,
  .load-group {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 14px;
    margin: 0;
  }
  .load-group {
    gap: 2px 10px;
  }
  .load-main span,
  .load-line {
    color: var(--lmu-muted, #a6b9a6);
  }
  .load-main strong {
    font-size: 1.1rem;
  }
  .load-line .tool {
    font-size: 0.875rem;
  }
  .load-line .load-over {
    color: var(--lmu-danger, #ffb4a9);
    font-weight: 600;
  }
  .fold-meter {
    flex: 1 1 100%;
  }
  .week-fold .tool {
    min-height: 44px;
    font-size: 0.85rem;
  }
  .today .day-head {
    border-color: #73694a;
    background: var(--lmu-raised, #1d302d);
  }
  .day-head a {
    color: inherit;
    font-weight: 700;
    text-decoration: none;
  }
  .day-head a:hover,
  .day-head a:focus-visible {
    text-decoration: underline;
  }
  .day-sum {
    font-size: 0.75rem;
    font-weight: 400;
  }
  .past {
    opacity: 0.8;
  }
  .week-chip {
    justify-self: start;
    padding: 1px 8px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 999px;
    font-size: 0.75rem;
    color: var(--lmu-muted, #a6b9a6);
  }
  .week-blocks,
  .week-items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .week-block {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 7px 8px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 8px;
    background: var(--lmu-bg, #0b181b);
    font-size: 0.8rem;
  }
  .block-name {
    flex: 1 1 6rem;
    min-width: 0;
    font-weight: 600;
    overflow-wrap: break-word;
  }
  .block-meta {
    font-size: 0.75rem;
  }
  .week-item {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    padding: 7px 4px 7px 8px;
    border: 1px solid var(--lmu-raised, #1d302d);
    border-radius: 8px;
    background: var(--lmu-surface, #101f23);
    font-size: 0.8rem;
  }
  .week-item[draggable='true'] {
    cursor: grab;
  }
  .week-item.dragging {
    opacity: 0.5;
  }
  .item-body {
    display: grid;
    flex: 1;
    overflow-wrap: anywhere;
    gap: 2px;
    min-width: 0;
  }
  .item-time {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.75rem;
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
  .item-title {
    color: var(--lmu-text, #eee9db);
    font-weight: 600;
    line-height: 1.3;
    text-decoration: none;
    overflow-wrap: break-word;
  }
  .item-title:hover,
  .item-title:focus-visible {
    text-decoration: underline;
  }
  .done .item-title {
    text-decoration: line-through;
    color: var(--lmu-muted, #a6b9a6);
  }
  .item-minutes {
    font-size: 0.75rem;
  }
  .item-order {
    display: flex;
    gap: 4px;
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
    min-height: 56px;
    padding: 6px;
    border: 2px dashed var(--lmu-focus, #b8e5dc);
    border-radius: 8px;
    font-size: 0.75rem;
    color: var(--lmu-focus, #b8e5dc);
    text-align: center;
  }
  .week-empty {
    margin: 0;
    padding: 4px 10px;
    font-size: 0.75rem;
  }
  .day-link {
    font-size: 0.8rem;
    color: var(--lmu-link, #d6e2db);
  }
  .week-undated-link {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 48px;
    padding: 6px 12px;
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 10px;
    background: var(--lmu-surface, #101f23);
    color: var(--lmu-text, #eee9db);
    font-size: 0.875rem;
    text-decoration: none;
  }
  .week-undated-link span {
    color: var(--lmu-muted, #a6b9a6);
  }
  .week-undated-link .open {
    margin-left: auto;
    color: var(--lmu-link, #d6e2db);
  }
  .week-accordion {
    display: grid;
    gap: 8px;
  }
  .week-fold {
    border: 1px solid var(--lmu-line, #3b5047);
    border-radius: 10px;
  }
  .week-fold.today {
    border-color: #73694a;
  }
  .week-fold h3 {
    margin: 0;
  }
  .fold-toggle {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
    width: 100%;
    min-height: 52px;
    padding: 6px 12px;
    border: 0;
    background: none;
    color: var(--lmu-text, #eee9db);
    font: inherit;
    font-size: 0.95rem;
    font-weight: 600;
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
    align-items: baseline;
    gap: 0 10px;
    flex: 1 1 10rem;
    font-size: 0.8rem;
    font-weight: 400;
  }
  .fold-caret {
    margin-left: auto;
    color: var(--lmu-muted, #a6b9a6);
  }
  .fold-body {
    display: grid;
    gap: 8px;
    padding: 0 8px 10px;
  }
  .week-fold .week-item {
    font-size: 0.92rem;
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
