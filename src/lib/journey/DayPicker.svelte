<script lang="ts">
  import type { Snippet } from 'svelte';
  import ContextMenu from '$lib/ui/ContextMenu.svelte';
  import type { Task } from '$services/db';
  import type { Occurrence } from '$services/productivityTypes';
  import DayOptions from './DayOptions.svelte';

  // "Escolher dia" (design P2): os dias com carga e tempo disponível, num menu.
  let {
    task,
    row,
    current,
    title,
    text = 'Escolher dia ▾',
    label,
    extra,
    dates,
    reasonOf,
    onchoose,
  }: {
    task?: Task;
    row?: Pick<Occurrence, 'originDate' | 'estimatedMinutes'>;
    current?: string | null;
    /** Missão, para o nome acessível do menu. */
    title: string;
    text?: string;
    /** Nome acessível do menu; padrão: o texto do botão e a missão. */
    label?: string;
    /** Ações depois dos dias (o ⋯ da Semana). */
    extra?: Snippet;
    /** Só estes dias, em vez dos próximos 7 e de "Outro dia". */
    dates?: string[];
    /** Por que um dia não serve; vazio quando serve. */
    reasonOf?: (day: string) => string;
    onchoose: (day: string) => void;
  } = $props();
  let open = $state(false);
</script>

<ContextMenu
  wide
  label={label ??
    (text.startsWith('Escolher dia')
      ? `Escolher dia para ${title}`
      : `${text.replace(/\s*▾$/, '')}: ${title}`)}
  {text}
  onopen={(value) => (open = value)}
>
  <DayOptions
    active={open}
    {task}
    {row}
    {current}
    {dates}
    {reasonOf}
    {onchoose}
  />
  {#if extra}<div class="day-extra">{@render extra()}</div>{/if}
</ContextMenu>

<style>
  .day-extra {
    display: grid;
    gap: 2px;
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px solid var(--lmu-line, #3b5047);
  }
</style>
