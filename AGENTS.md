# LMUP — Instruções para agentes de programação

Este arquivo complementa o [README](README.md); não substitui as regras de segurança nele descritas. Comece pela seção **Agora** do [estado atual](docs/ESTADO.md).

## Antes de implementar

- Leia apenas o contexto necessário à tarefa: arquivos afetados, interfaces e testes correspondentes. Amplie a investigação se houver evidência de dependências.
- Preserve SvelteKit, TypeScript, Dexie/IndexedDB e a arquitetura existente; não faça refatorações ou upgrades fora do escopo.
- Prefira uma alteração pequena, com comportamento observável e critérios de aceite explícitos. Se a tarefa for grande, implemente um incremento funcional por vez.
- Não trate nomes, artes e lore provisórios como decisões definitivas.

## Ciclo de feedback

- Durante a implementação, execute primeiro o teste de serviço pertinente: `npx vitest run caminho/do/teste.test.ts`; quando apropriado, `npx vitest run --changed origin/main`.
- Execute `npm run check` para alterações Svelte/TypeScript e `npx eslint caminho/do/arquivo` para os arquivos alterados. Amplie a cobertura se a mudança afetar várias áreas.
- Para interface, priorize desktop na prévia e valide a jornada em mobile antes do PR; use filtros por arquivo/projeto do Playwright. Testes E2E de produção dependem de build prévio, conforme README.
- Não alegue que testes ou experiência visual passaram sem executá-los. Os testes selecionados não substituem as verificações obrigatórias do PR.
- Não execute `npm run verify` e as suítes completas repetidamente por rotina a cada edição; rode-as quando o risco pedir e mantenha a CI obrigatória na integração.

## Testes por camada

Suba de camada só quando a anterior passar. A CI completa não muda e continua obrigatória.

| Camada | Quando          | O que rodar                                                                                                                                |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| L0     | A cada ajuste   | `npx eslint <arquivo>`; `npx vitest run <caminho>`                                                                                         |
| L1     | Antes da prévia | `npm run check`; `npx vitest run`                                                                                                          |
| L2     | Com a prévia    | `npm run build`; `npx playwright test <spec> --project=desktop`                                                                            |
| L3     | Antes do PR     | Specs afetadas nos dois projetos. Se tocar worker, pré-cache ou rotas: `npm run test:pwa`. Se tocar publicação: `npm run test:publication` |
| L4     | PR              | CI obrigatória                                                                                                                             |

- **Olhe as telas antes da suíte completa final.** Quando o lote muda interface, confira a prévia em desktop e 390 px e corrija o que aparecer; só então rode a suíte inteira. Ajuste visual depois dela obriga a repeti-la.
- **Estabilizar não é deixar de testar.** Para teste intermitente, espere a tela ou o endereço que prova a ação. `reducedMotion: 'reduce'` só na spec em que a animação não é o assunto; o teste de animação ou interação relevante continua com ela ligada.

## Branches, worktrees e PRs

- Parta de `origin/main` em um worktree próprio: `git worktree add .claude/worktrees/<lote> -b <branch> origin/main`. Não desenvolva no checkout principal.
- Use `npm ci` no worktree. Se usar junção de `node_modules`, apague-a com `rmdir` antes de `git worktree remove`, para não alcançar o diretório real.
- Prévias em portas próprias (5180 em diante), nunca na 5174.
- Um assunto por PR, revisável em uma sessão. É princípio, não limite rígido de tamanho. Mantenha poucos PRs abertos: a `main` exige branch atualizada, e cada merge obriga os demais a rodar a CI de novo.
- Agrupe ajustes relacionados e peça avaliação em lote; não abra PR a cada detalhe de prototipagem.
- Preencha o modelo de PR só com o que foi medido. Ao concluir, atualize `docs/ESTADO.md` se algo nele mudou.

## Integração e publicação

- O autor decide em três portões: escopo do lote, prévia (quando houver interface) e "integrar e publicar" o PR num SHA exato do HEAD. Exceções de segurança, migração de dados, mudanças no agente instalado, rollback e exclusões continuam exigindo aprovação específica.
- Depois de "integrar e publicar #PR SHA", siga sem novas confirmações e pare em qualquer falha: espere a CI verde nesse SHA; `gh pr merge <PR> --merge --match-head-commit <SHA>`; na pasta da instalação, `npm run app:aprovar -- --pr <PR> --head <SHA> --aguardar`; relate a versão publicada ou a falha. Se o HEAD mudar (inclusive para atualizar a branch), o novo SHA volta ao autor.
- O sincronizador recebe a `main` sozinho, mas só compila e publica o commit autorizado ([detalhes](docs/SINCRONIZACAO-GITHUB.md#autorização-de-publicação)). Pausá-lo é sempre permitido; reativá-lo, não.

## Melhoria contínua da velocidade

- Enquanto implementa, identifique gargalos observáveis (leitura de código, testes, build, ferramentas, retrabalho). Priorize concluir o comportamento pedido.
- Se uma melhoria for pequena, segura, diretamente relacionada e reduzir trabalho repetido, implemente-a na tarefa; mantenha o diff mínimo e valide o comportamento.
- Para gargalos recorrentes, prefira mecanismos reutilizáveis (componentes, funções, scripts ou orientação curta) a soluções copiadas. Não antecipe abstrações sem segundo caso de uso ou necessidade clara.
- Não interrompa a entrega para refatorações extensas, mudanças arriscadas ou otimizações sem evidência; registre-as separadamente com custo e benefício esperados.
- Evite gastar mais tempo otimizando o processo do que o benefício plausível para as próximas entregas. Se a otimização aumentar o escopo, finalize primeiro a tarefa principal.
- Quando houver medidas reais, registre tempo de investigação, implementação, testes e CI separadamente. Não confunda tempo de execução de um teste com duração total da tarefa nem invente economia futura.
- Documente apenas aprendizados reutilizáveis e relevantes, sem repetir regras existentes. Proteções e testes obrigatórios permanecem inalterados.

## Proteções inegociáveis

- Trabalhe em branch própria; não faça push direto na `main` nem modifique a origem instalada `http://127.0.0.1:5174`.
- Use dados sintéticos nos testes. Não importe, reinicie ou manipule o banco pessoal do navegador.
- Toda mudança em saldos, recompensa, persistência ou migração exige testes de consistência, duplicação, atualização e reversão relevantes.
- Não enfraqueça CI, testes PWA, auditoria de segurança ou proteção de branch para acelerar uma entrega.

## Memória entre sessões

- O que vale para qualquer agente fica no repositório: seção **Agora** do `docs/ESTADO.md` (estado atual, curto), decisões em `docs/` e lições na coluna "Lição reutilizável" das entregas.
- Procedimentos repetidos ficam em skills de `.claude/skills/` (`lote-lmup`, `claude-design-lmup`); só o nome e a descrição entram no contexto até a skill ser usada. Outros agentes podem ler os mesmos arquivos como guia.
- Ao abrir, fechar ou mudar de lote, atualize a seção **Agora** no mesmo PR. Ao aprender algo reutilizável, registre uma linha; poda: se tirar a linha não causaria erro, ela sai.
- Nada pessoal do autor nos arquivos versionados: o repositório é público.

## Relatório final enxuto

Informe: comportamento entregue, arquivos modificados, testes efetivamente executados, resultados/limitações e pendências. Separe tempo de investigação, implementação, testes locais e espera por CI/publicação **se essas medições estiverem disponíveis**; não invente durações.
