# Plano: fatia vertical jogável da Serraria

30/11/2026. **Aprovado pelo autor em 30/11 com as decisões D1–D6 abaixo; implementado na branch `feat/fatia-serraria` e em avaliação na prévia (porta 5192). Integração à `main` só depois da avaliação.** O objetivo é validar, numa prévia isolada e com dados sintéticos, se o circuito missão → recurso → construção → mudança visual → produção → melhoria funciona e motiva.

A fatia é a experiência funcional que a validação com pessoas vai usar.

## 1. Escopo

**Dentro:** só a Serraria, níveis 0 (vaga livre), 1 e 2, sobre a economia V0.2 aprovada, com a cena do Acampamento em camadas (arquitetura candidata, `docs/ARQUITETURA-ACAMPAMENTO-CAMADAS.md`). Uma variante e duas câmeras (desktop e celular).

**Fora:**

- outras construções (o campo de caça existe na lógica, mas fica sem interface);
- personagens novos, narrativa, storylets, crônica;
- níveis acima de 2 (ferro);
- mudanças nos números da V0.2;
- arte nova além dos renders da Serraria;
- integração na produção.

## 2. O que já existe e é reaproveitado

Branch `feat/e1-sawmill` (`7718fdf`, 12/11, 11 arquivos, +788 linhas). Ela parte de `b1026a8`, 68 commits atrás da `main` atual.

**Evidência (30/11):** o commit aplicado sobre `origin/main` (`bdd1b6c`) numa worktree descartável, sem commit:

- entra **sem conflito**;
- `campBuildings.test.ts` (5 testes) e `economyFuzz.test.ts` passam (6 de 6, 6 s);
- `npm run check` dá 0 erros em 965 arquivos;
- ESLint limpo nos arquivos tocados.

| Parte                                                                                                                                                 | Arquivo                            | Uso na fatia                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------- |
| Definição: Serraria 150 ouro → 10 madeira/dia; nível 2 por 900 ouro + 40 madeira + 20 pedra → 15/dia; teto de 60                                      | `src/lib/camp/buildings.ts`        | **igual**                                                       |
| Produção offline (unidades inteiras, sem produção negativa com relógio para trás, limitada pelo estoque)                                              | `pendingProduction`                | **igual**                                                       |
| Construir e melhorar com recibo determinístico `camp-building:<id>:<nível>`; melhorar coleta antes; trava de nível esperado (outra aba, clique duplo) | `campBuildingsService.ts`          | **igual**                                                       |
| Coleta com recibo `camp-production:<id>:<início>`                                                                                                     | idem                               | **igual**                                                       |
| Estado em `profile.campBuildings` (opcional, sem mudar o esquema 6 do Dexie); backup confere nível × recibos                                          | `db.ts`, `backupDataService.ts`    | **igual**                                                       |
| Crédito de comida (só o campo de caça usa)                                                                                                            | `resourceLedger.ts`                | entra, mas sem uso visível                                      |
| Painel "Construções" (lista com Construir/Coletar)                                                                                                    | `CampBuildings.svelte`             | **adaptado**: mostra só a Serraria quando a flag estiver ligada |
| Teste de estresse econômico com construir e coletar                                                                                                   | `economyFuzz.test.ts`              | **igual**                                                       |
| E2E do painel                                                                                                                                         | `tests/e2e/camp-buildings.spec.ts` | **igual** (valida o painel atual)                               |

**Fora da branch, já na `main`:**

- missões creditam ouro e XP com recibo;
- caixas de suprimentos (uma a cada 400 XP) creditam madeira, pedra e minério;
- a residência do acampamento (50 ouro) é pré-requisito;
- a camada de jogo Completa, Discreta ou Desligada controla a Jornada.

**Conclusão:** a lógica da fatia está pronta. O trabalho novo é a ponte visual (camadas), a prévia isolada com dados sintéticos e o teste da jornada inteira.

## 3. A jornada da fatia

| #   | Passo                      | Sistema                                            | O que a pessoa vê                                                                             |
| --- | -------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1   | Conclui uma missão no Hoje | `completeTask` (existente)                         | recibo com ouro e XP                                                                          |
| 2   | Recebe recursos            | razão (existente)                                  | no Acampamento: ouro, madeira e pedra                                                         |
| 3   | Constrói a Serraria        | `buildOrUpgrade` (branch)                          | botão "Construir · 150 ouro"; débito único                                                    |
| 4   | O Acampamento muda         | **novo**: camadas                                  | a vaga livre vira obra (transição curta) e depois Serraria nível 1, sem recarregar            |
| 5   | A Serraria produz          | `pendingProduction` + `collectProduction` (branch) | "Coletar 10 madeira" depois de 1 dia                                                          |
| 6   | Investe na melhoria        | `buildOrUpgrade` (branch)                          | 900 ouro + 40 madeira + 20 pedra → nível 2, imagem nova; o nível 3 mostra o bloqueio do ferro |

**Ritmo real (V0.2):** o perfil equilibrado com 6 a 10 missões por dia ganha cerca de 359 ouro por dia, e a madeira para a melhoria leva 4 dias. Numa sessão guiada isso não cabe; por isso a prévia tem cenários e uma ferramenta para avançar o tempo (seção 6). A produção não fica mais rápida.

## 4. Arquitetura

1. **Branch:** `feat/fatia-serraria` a partir de `origin/main`, em worktree própria.
   - O 1º commit é o cherry-pick de `7718fdf`, preservando autoria e histórico.
   - Os commits seguintes trazem a fatia.
2. **Flag de build `VITE_CAMP_LAYERS`** (padrão desligado), no mesmo padrão de `VITE_CAMP_PREVIEW`.
   - Desligada, o app fica **idêntico ao atual**; a única exceção é o painel "Construções" da branch, que só aparece com o acampamento construído (ver decisão D5).
   - Ligada, que é só o build da prévia, o `/acampamento` mostra a cena em camadas acima do painel.
3. **Assets:**
   - **Geração:** o pipeline da PoC (`tools/scene-poc/camp/`) gera só a vaga da Serraria (obra, n1, n2), o fundo e opcionalmente o caseiro parado, nas câmeras de desktop e celular, na variante escolhida pelo autor. Isso dá cerca de 3 min de render.
   - **Repositório:** só os WebP recortados e o `manifest.json`, em `tools/fatia/camp-layers/<variante>/<camera>/` (fora de `static/`; só o build da fatia os copia para `art/camp-layers/`). A estimativa é de no máximo 0,6 MB, a medir.
   - **Fontes:** continuam no D:.
4. **Código novo:**
   - `src/lib/camp/layers/campLayers.ts`: puro e testável.
     - Tipo e validação do manifesto.
     - `visualState(campBuildings)` → `{ serraria: 'vazio' | 'n1' | 'n2' }`.
     - `layerStack(manifest, estado)` → lista ordenada (sombras, luzes, sprites por profundidade).
   - `src/lib/camp/layers/CampLayers.svelte`:
     - pilha de `<img>` em porcentagem com `multiply`, `plus-lighter` e normal, dentro de `isolation: isolate`;
     - câmera escolhida pela largura do contêiner;
     - texto alternativo do estado ("Serraria, nível 1") e anúncio em `aria-live` quando muda;
     - transição vazio → obra → n1 com crossfade de cerca de 1,2 s, desligado com `prefers-reduced-motion`.
   - `CampBuildings.svelte`: filtro para mostrar só a Serraria com a flag ligada.
   - Ferramenta da prévia "Avançar 1 dia": só existe com a flag. Ela recua `collectedAt` da Serraria em 24 h, como o E2E da branch já faz, e só no banco da prévia.
5. **Dados:** nenhuma mudança de esquema. Os recibos e a validação de backup da branch valem como estão.
6. **PWA:** com a flag ligada, `scripts/local-precache.mjs` acrescenta os arquivos de `camp-layers`. Desligada, a lista fica igual, com teste que garante.

## 5. Proteções

- **Produção:** flag desligada por padrão, nenhum merge sem a sua aprovação. A instalação 5174 não é tocada.
- **Isolamento:**
  - a prévia roda em porta própria (**5192**), que é outra origem e portanto outro IndexedDB;
  - os dados vêm só de `semear.html` com cenários sintéticos;
  - o serviço da branch já recusa operar no banco da demonstração.
- **Recursos pesados:**
  - os renders e o Blender continuam no D:;
  - o repositório recebe só os WebP finais;
  - nenhum asset comprado.

## 6. Dados sintéticos (`semear.html?cenario=...`)

| Cenário           | Estado                                                                                                                                                                                                                   | Serve para                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `inicio`          | jornada criada, camada Completa, residência construída, sem Serraria; uma missão de hoje pronta. O ouro inicial é calibrado para que **essa missão** complete os 150 (valor fixado no teste a partir da recompensa real) | passos 1 a 4                         |
| `serraria-2-dias` | Serraria nível 1 construída há 2 dias (20 madeira para coletar), mais ouro e pedra suficientes para a melhoria depois de coletar                                                                                         | passos 5 e 6                         |
| `serraria-n2`     | Serraria nível 2                                                                                                                                                                                                         | revisão visual e bloqueio do nível 3 |

Na sessão guiada, a pessoa começa em `inicio` e usa "Avançar 1 dia" para ver a produção. O cenário `serraria-2-dias` garante os passos 5 e 6 sem depender do ritmo real.

## 7. Critérios de aceitação

1. **Flag desligada:** `/acampamento` e as specs E2E atuais passam sem mudança, e o pré-cache não muda.
2. **Missão:** concluir a missão semeada credita o ouro com recibo, e o saldo aparece no Acampamento.
3. **Construir:**
   - "Construir" debita 150 ouro **uma vez**: clique duplo e duas abas não cobram duas vezes;
   - a cena passa de vaga livre a nível 1 sem recarregar;
   - o leitor de tela anuncia a mudança.
4. **Produzir:**
   - depois de 1 dia, "Coletar 10 madeira" credita 10 com recibo;
   - o teto de 60 vale;
   - relógio para trás não gera produção.
5. **Melhorar:**
   - com 900 ouro + 40 madeira + 20 pedra, a Serraria vai ao nível 2;
   - o pendente é coletado antes;
   - a cena muda para o nível 2;
   - o nível 3 mostra o bloqueio do ferro.
6. **Persistência:** recarregar e reabrir mantém estado e imagem; backup e restauração preservam (teste da branch).
7. **Telas e texto:**
   - desktop e celular (375 px) sem rolagem horizontal, cada um com a sua câmera;
   - texto a 200% sem sobreposição no painel.
8. **Peso e offline:** imagens novas com no máximo 0,7 MB no total; com a flag ligada, a cena abre offline na prévia.
9. **Camada de jogo:** na Discreta e na Desligada nada novo aparece fora da Jornada.

## 8. Testes

| Camada | O quê                                                                                                                                                                                                                                                       |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L0/L1  | `campBuildings.test.ts` e `economyFuzz.test.ts` (branch); **novos** `campLayers.test.ts` (validação do manifesto, mapeamento de estado, ordem das camadas, manifesto ausente ou inválido não quebra a página); `npm run check`; ESLint nos arquivos tocados |
| L2     | `npm run build` com a flag; **novo** `tests/e2e/camp-slice.spec.ts`, desktop e celular, com a jornada 1→6 e verificação das imagens trocadas (`src` da camada) e dos recibos no banco                                                                       |
| L3     | as specs `camp-*` atuais nos dois projetos com a flag desligada; `npm run test:pwa` (o pré-cache muda com a flag); capturas para a prévia                                                                                                                   |
| L4     | CI obrigatória. A spec da fatia precisa de build com a flag: usar uma configuração própria do Playwright, no modelo de `playwright.camp-modular.config.ts`. Colocá-la na CI é a decisão D6                                                                  |

## 9. Prévia navegável

- Entrada `lmup-fatia-serraria` no `.claude/launch.json`, porta 5192, com build `VITE_CAMP_LAYERS=true`.
- Links semeados `http://127.0.0.1:5192/semear.html?cenario=inicio`, `serraria-2-dias` e `serraria-n2`.
- Para a avaliação: capturas da jornada em desktop e celular. Você revisa a prévia antes de qualquer PR.

## 10. Depois da fatia: validação com pessoas (não faz parte deste lote)

Sessão guiada de cerca de 20 min com 5 ou 6 pessoas, na prévia, a partir do cenário `inicio`, pensando em voz alta. Medidas:

- se a pessoa entende sozinha a relação missão → recurso → construção;
- tempo até a primeira construção;
- vontade de voltar para coletar e melhorar (escala de 1 a 5);
- onde trava.

Opcional: 3 a 5 dias de uso real num build isolado, sem a ferramenta de tempo. O protocolo vem num documento próprio, se você aprovar.

## 11. Esforço e riscos

- **Esforço [E]:** 1 lote, de uma a duas sessões. Renders de cerca de 3 min.
- **Riscos:**
  - estilo low-poly convivendo com as cenas pintadas na mesma página;
  - o ritmo real da melhoria (dias) contra a sessão guiada, que depende da ferramenta de tempo;
  - a sombra cruzada não aparece com uma vaga só, então não será testada aqui.

## 12. Decisões suas antes de implementar

- **D1.** Variante da cena: Ermos (recomendo para dia) ou Noite.
- **D2.** Incluir o caseiro parado na cena (1 camada extra) ou não.
- **D3.** Usar o render "obra" como transição curta entre a vaga livre e o nível 1 (recomendo) ou trocar direto.
- **D4.** Campo de caça: manter a lógica da branch sem interface (recomendo, porque o código já é testado) ou retirá-lo da fatia.
- **D5.** O painel "Construções" da branch aparece também com a flag desligada (é a Onda E já planejada) ou fica atrás da flag até a validação. Recomendo atrás da flag, para nada mudar na produção.
- **D6.** Colocar a spec da fatia (build com a flag) na CI agora ou rodar só localmente até a decisão de integrar.

## Decisões do autor (30/11)

- D1: Ermos; os recursos da Noite ficam preservados em `docs/poc-3d-2d/escala/camadas/noite/` e no D:.
- D2: caseiro incluído com o modelo e a pose existentes (camada `caseiro-parado`).
- D3: obra como transição visual curta (0,9 s) antes do nível 1, sem espera artificial; desligada com movimento reduzido.
- D4: campo de caça só na lógica, sem interface.
- D5: painel e cena atrás de `VITE_CAMP_LAYERS`, desligada por padrão.
- D6: specs da fatia na CI existente: o job `build (24)` gera `build-fatia/` e o Playwright tem os projetos `fatia-desktop` e `fatia-mobile`.
- Ajuste de 30/11 (autorizado): câmera de celular própria da fatia (`mobile-fatia` na cena da prova), porque a câmera vertical da prova cortava a Serraria. Só as 13 imagens da câmera móvel foram renderizadas de novo (84 s); o desktop não mudou. As camadas saíram de `static/` e as ferramentas passaram a ser eliminadas do build padrão (constantes de build e import dinâmico). Auditoria da cena pintada em `docs/AUDITORIA-ACAMPAMENTO-CENAS.md`.
