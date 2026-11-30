# Auditoria: cena pintada do Acampamento × cena em camadas da fatia

> **Decisão do autor (30/11): opção A**, como solução transitória, não como decisão de manter duas identidades artísticas. A cena em camadas e o painel da Serraria passam para a área **Obras**, aberta por um ponto no Centro pintado e protegida pela flag. O vazamento do `VITE_CAMP_PREVIEW` ficou registrado como dívida técnica de baixa prioridade em `docs/ESTADO.md`.

30/11/2026. Branch `feat/fatia-serraria`. **Só proposta: nada da cena antiga foi removido nem alterado.**

## Situação na prévia

Com a flag `VITE_CAMP_LAYERS`, o `/acampamento` mostra, nesta ordem:

1. a cena pintada atual (`CampCinematic` + `SceneViewport`), com os pontos clicáveis;
2. a cena em camadas "Seu acampamento", com o saldo;
3. o painel "Construções" (só a Serraria);
4. os cartões "Seu objetivo" e "Suprimentos" (`CampSupplies`).

São dois lugares desenhados em estilos diferentes, empilhados, e nada diz ao jogador como se relacionam. Com a flag desligada (produção), só existem o 1 e o 4, como hoje.

## Inventário da cena antiga

| #   | Função                                                                                                                                                                     | Onde                                                     | Lê / grava                                | Testes que a cobrem                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| 1   | **Centro**: cena pintada com o caseiro, os Aposentos, o Bestiário, o Jardim da Árvore e "Outras áreas"                                                                     | `scenes.ts` (`center`), `SceneViewport.svelte`           | lê `campSettlement`, `totalXpEarned`      | `camp-integrated`, `pwa/camp-offline`                                 |
| 2   | **Construir o acampamento** pelo diálogo do caseiro (50 ouro, um recibo `camp-settlement:built`); terreno vazio antes                                                      | `CampCinematic.construct`, `campSettlementService`       | grava `campSettlement`, ouro, recibo      | `camp-integrated`, `camp-buildings`, testes de unidade do acampamento |
| 3   | **Caseiro** depois de construído: fala e "Entrar nos Aposentos"                                                                                                            | diálogo `caretaker`                                      | lê o estágio da árvore                    | `camp-integrated`                                                     |
| 4   | **Jardim e Árvore de Evolução**: 4 estágios pintados pelo XP total. O estágio dá **bônus real de XP** (1,00 → 1,05 → 1,10 → 1,20) e **ouro único ao entrar** (`ecoConfig`) | `garden`, painel `tree`, `ecoConfig.ts`, `rewardService` | lê XP; o bônus entra nas recompensas      | `evolution`, `refuge-milestones`, `rpg-rules`                         |
| 5   | **Registros do ambiente** (marcos da árvore)                                                                                                                               | painel `milestones` → `Refuge embedded`                  | lê o histórico                            | `refuge-milestones`                                                   |
| 6   | **Aposentos**: Registros, Troféus, Equipamentos, Coleção                                                                                                                   | cena `interior`, rota `/aposentos`                       | lê progresso, conquistas, inventário      | `collection`, `progress`, `hero-sheet`                                |
| 7   | **Bestiário**: companheiros descobertos                                                                                                                                    | cena `bestiary`                                          | lê `companions`                           | `companions-care`                                                     |
| 8   | **Outras áreas** (região em preparação) e **Voltar ao Mundo**                                                                                                              | cena `preparation`, link para `/mundo`                   | navegação                                 | `world-exploration`, `pwa/world-camp-integration`                     |
| 9   | **Navegação no celular** "Acessos da cena" e "Voltar ao Centro"                                                                                                            | `SceneViewport`                                          | navegação                                 | specs `camp-*` no projeto mobile                                      |
| 10  | **Redirecionamentos antigos** `/refugio`, `/santuario`, `/refugio/acampamento`                                                                                             | `RedirectToCamp`                                         | navegação                                 | `camp-redirects`, `pwa/camp-redirects`                                |
| 11  | **Faixa de saldo** "N ouro · N comida"                                                                                                                                     | topo do `CampCinematic`                                  | lê o perfil                               | `camp-*`                                                              |
| 12  | **Offline**: as artes do acampamento estão no pré-cache (`campModularAssets`)                                                                                              | `scripts/local-precache.mjs`                             | —                                         | `pwa/camp-offline`, `pwa/visual-offline`                              |
| 13  | **Modo demonstração** (`VITE_CAMP_PREVIEW`: banco próprio, simular árvore, reiniciar)                                                                                      | `campPreviewService`, `previewMode.ts`                   | banco de demonstração                     | `tests/camp-modular`                                                  |
| 14  | `CampSupplies`: objetivo de investimento e caixas de suprimentos (madeira, pedra, minério)                                                                                 | abaixo da cena                                           | lê e grava recibos de caixas e o objetivo | `supply-boxes`, `investment-goal`                                     |

**O que a cena em camadas cobre hoje:** só a vaga da Serraria (vazia, obra, nível 1, nível 2), o caseiro parado (sem diálogo) e o saldo de ouro, madeira e pedra.

Ela **não** representa os itens 1 a 10: residência e Aposentos, Bestiário, Jardim e Árvore com os 4 estágios e o bônus, Outras áreas, nem o diálogo do caseiro.

**Achado lateral (anterior à fatia, fora do escopo):** o código do modo demonstração (`VITE_CAMP_PREVIEW`) entra no build padrão como código morto. Na fatia, isso foi evitado com constantes de build e import dinâmico (ver seção Verificações).

## Opções de integração

| Opção                                                      | Visual                                                                                                                                                                                                                                                             | Funcional                                                                                                                                                            | Custo                                                                           | Risco                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **A. Duas cenas, um lugar só de cada vez**                 | A cena em camadas vira uma cena própria do Acampamento, "Obras" (`?scene=obras`), aberta por um ponto novo no Centro pintado ("Obras", ao lado de "Outras áreas") e pela navegação do celular. Não fica mais empilhada: cada estilo aparece sozinho, com transição | Centro, Aposentos, Bestiário, Jardim e todos os diálogos ficam como estão. Painel "Construções" e saldo de materiais vão junto com "Obras"; "Voltar ao Centro" volta | 1 lote pequeno (cena nova no `scenes.ts`, ponto no Centro, spec), sem arte nova | Baixo. A diferença de estilo continua, mas como dois lugares (o refúgio pintado e a área de obras) |
| **B. Cena em camadas como Centro, com pontos sobrepostos** | A cena em camadas passa a ser o Centro. O caseiro, a Serraria e as vagas ganham pontos clicáveis posicionados pela caixa de cada camada (já está no manifesto)                                                                                                     | Aposentos, Bestiário e Jardim continuam como cenas pintadas, abertas a partir de pontos na cena em camadas, mas sem prédio correspondente nela                       | 1 lote, sem arte nova                                                           | Médio: o jogador clica num terreno vazio para entrar numa casa pintada; incoerente                 |
| **C. Migração completa para camadas**                      | Residência (a casa da 1ª prova), Bestiário e a Árvore em 4 estágios (árvores do kit Nature) entram como vagas na mesma cena, com os pontos atuais. As cenas internas (Aposentos, Bestiário) podem seguir pintadas                                                  | Mesma lógica de hoje; troca só a apresentação do Centro e do Jardim                                                                                                  | 2 a 3 lotes, **com arte nova** (vagas, níveis e câmeras)                        | Alto agora: contraria "sem nova rodada artística" e depende da validação com pessoas               |

## Recomendação

**A agora, C só depois da validação com pessoas.**

- **A** resolve o empilhamento sem tocar em nenhuma função existente e sem arte nova. Mantém a experiência da fatia inteira (missão → Obras → construir → produzir → melhorar) e dá à pessoa testada um lugar claro para "as obras do acampamento".
- **C** só vale se a fatia mostrar que o circuito motiva. Aí a decisão de estilo (pintado × camadas) se toma com evidência.
- **B** não é recomendada: mistura metáforas (prédios pintados acessados por um terreno 3D vazio).

### Detalhe da opção A, para aprovar antes de implementar

- Cena `obras` no `scenes.ts`, só com a flag ligada e o acampamento construído.
- Conteúdo da cena: a cena em camadas, o painel da Serraria e o saldo, com o mesmo título e o mesmo "Voltar ao Centro" das demais cenas.
- Ponto "Obras" no Centro pintado (posição livre perto de "Outras áreas") e item em "Acessos da cena" no celular. A cena pintada não muda além desse ponto.
- `?scene=obras` por URL, como as outras cenas. Sem a flag, `resolveCampScene` cai no Centro.
- Com a flag desligada, nada muda.
- **Testes:**
  - a spec da fatia passa a entrar por "Obras";
  - uma spec garante que Centro, Aposentos, Bestiário, Jardim, Outras áreas e Voltar ao Mundo seguem iguais com a flag ligada;
  - as specs `camp-*` atuais rodam sem mudança.

## Verificações pedidas (30/11)

| Verificação                                          | Resultado                                                                                                                                                                                                          | Evidência                                                                                                                                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Semeadura e avanço do tempo ausentes do build padrão | **Ausentes.** Antes do ajuste estavam como código morto num chunk. Com as constantes de build (`define`) e o import dinâmico de `CampSlice` e `campPreviewTools`, nenhum texto ou função deles aparece em `build/` | busca por `__lmuFatiaSeed`, `Avançar 1 dia`, `seedPreviewScenario`, `advanceProductionDay`, `Seu acampamento`, `camp-layers` no `build/`: só sobra `buildings.ts` (lógica da onda E, usada pela validação de backup) |
| Assets experimentais não aumentam o build padrão     | **Não aumentam.** As camadas saíram de `static/` para `tools/fatia/camp-layers/` e só o build da fatia as copia                                                                                                    | build padrão da branch contra o da `main` (`b78b265`): os mesmos 660 arquivos, +1.776 bytes (a lógica da onda E); pré-cache com os mesmos 312 arquivos                                                               |
| Flag desligada por padrão                            | **Sim.** `VITE_CAMP_LAYERS` só é ligada por `scripts/fatia-preview.mjs`; não há `.env`. Vitest e build padrão compilam com as constantes em `false`                                                                | `vite.config.js`, `vitest.config.js`; spec `camp-buildings` (sem flag)                                                                                                                                               |
| Campo de caça sem efeito econômico                   | **Sem efeito.** A interface só chama construir e coletar para a Serraria; o ciclo inteiro da fatia não cria estado, recibo nem comida do campo de caça                                                             | teste `o ciclo da fatia não cria estado, recibo nem comida do campo de caça`; estresse econômico da branch (que inclui o campo de caça) segue verde                                                                  |
| Serraria consistente após backup e restauração       | **Consistente.** Nível, `collectedAt`, produção pendente, materiais, ouro, recibos e estado visual voltam iguais; backup com nível sem recibo é recusado                                                           | teste `backup e restauração mantêm a Serraria, a produção pendente e o estado visual`                                                                                                                                |
