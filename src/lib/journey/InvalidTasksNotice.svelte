<script lang="ts">
  /**
   * Cadastros cujo planejamento salvo não passa nas regras (dado corrompido
   * ou legado) ficam fora do plano para não derrubar a tela (PRD-090). Nada
   * foi alterado: o aviso leva à missão para o usuário corrigir.
   */
  let { tasks }: { tasks: { id: number; title: string; reason: string }[] } =
    $props();
</script>

{#if tasks.length}<div class="journey-error invalid-tasks" role="status">
    <p>
      {tasks.length === 1
        ? '1 missão tem um dado de planejamento inválido e ficou fora do plano.'
        : `${tasks.length} missões têm dados de planejamento inválidos e ficaram fora do plano.`}
      Nada foi alterado. Abra e salve de novo para corrigir:
    </p>
    <ul>
      {#each tasks as task (task.id)}<li>
          <a href={`/missao/${task.id}`}>{task.title}</a> — {task.reason}
        </li>{/each}
    </ul>
  </div>{/if}

<style>
  .invalid-tasks p {
    margin: 0 0 4px;
  }
  .invalid-tasks ul {
    margin: 0;
    padding-left: 20px;
  }
</style>
