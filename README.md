# Level Me Up

Aplicativo pessoal para organizar missões e projetos, acompanhar progresso e evoluir um herói e seus companheiros. Feito com SvelteKit, TypeScript e Dexie/IndexedDB.

O produto está sendo evoluído por etapas. A base reproduzível está descrita em [E1](docs/E1-base-reproduzivel.md), os contratos de progresso e recuperação em [E2](docs/E2-progresso-confiavel.md), a jornada diária com dados reais em [E4](docs/E4-jornada-real.md), projetos, revisões e esforço em [E5](docs/E5-projetos-revisoes.md), Refúgio, companheiros e coleção em [E6](docs/E6-refugio-colecao.md), e histórico, conforto global e backup em [E7](docs/E7-progresso-configuracoes.md).

O aplicativo abre em **Hoje**. **Semana** mostra a agenda. **Planejar** reúne Missões, Rotinas, Projetos e Objetivos. **Evolução** dá acesso a Resumo, Roda da Vida e Indicadores. A camada de jogo começa em **Discreta** nos perfis novos. **Jornada** reúne Herói, Acampamento, Mundo e Loja. Em **Configurações** (`/config`) ficam as preferências, o backup, a recuperação e o reinício.

Na captura rápida, **Mais detalhes** leva o planejamento da prévia ao formulário completo. Em Hoje, desfazer uma conclusão usa o recibo da ocorrência escolhida, inclusive quando duas datas da mesma missão foram concluídas no mesmo dia. Ganhos futuros compensam o estorno. Veja o [guia da Beta](docs/GUIA-DA-BETA.md) para os atalhos e cuidados com os dados.

O sistema visual e o piloto original estão em [E3](docs/E3-sistema-visual.md). `/laboratorio` e `/laboratorio?view=componentes` continuam sendo prévias com dados de exemplo em memória; não substituem a jornada real e não abrem o banco pessoal.

A conclusão de missões usa a [Recompensa Viva 0.1](docs/RECOMPENSA-VIVA-0.1.md), com recursos registrados, barras de progresso e destaques condicionais de nível e Refúgio. O documento reúne as capturas de desktop e celular e os detalhes de compatibilidade.

O organizador de [Missões e Organização Pessoal 1.0](docs/MISSOES-ORGANIZACAO-PESSOAL-1.0.md) reúne áreas personalizadas, planejamento por data, rotinas diárias e semanais e histórico por ocorrência, integrado à Recompensa Viva e disponível offline.

A [evolução de missões e produtividade](docs/MISSOES-PRODUTIVIDADE.md) acrescenta agenda diária/semanal, rotinas com horários, progresso proporcional, recuperação de ocorrências e sessões salvas. Correções geram débitos compensados com ganhos futuros, preservando níveis, investimentos e prêmios de estágio já alcançados.

O app instalado pelo Chrome recebe versões pela [sincronização isolada com o GitHub](docs/SINCRONIZACAO-GITHUB.md). O desenvolvimento ocorre em branches próprias e as alterações aprovadas entram por Pull Request na `main`. O sincronizador acompanha a `main` e só compila e publica a revisão autorizada pelo autor. Confira a situação do trabalho local e da versão instalada em [Estado atual](docs/ESTADO.md).

## Requisitos e instalação

Use Node.js 22.x a partir de 22.17.0 ou 24.x, conforme `package.json`. A integração contínua usa as séries 22 e 24.

```sh
npm ci
```

Usar o lockfile versionado. `npm ci` executa a preparação do Husky para os hooks locais; em ambientes de verificação sem hooks é possível usar `npm ci --ignore-scripts` e depois executar explicitamente as verificações abaixo.

## Desenvolvimento

```sh
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort
```

Abra `http://127.0.0.1:5180` para desenvolvimento. Reserve uma porta livre a partir de 5180 por prévia. A instância do usuário serve o build de produção em `http://127.0.0.1:5174`. Nunca use essa origem para desenvolvimento ou testes. O perfil do navegador, o protocolo, o host e a porta determinam o espaço de dados locais.

Antes de trocar de navegador, origem ou computador, exporte um backup pelo aplicativo. O LMU atual não sincroniza os dados com a nuvem. Não use o perfil pessoal do navegador nos testes automatizados.

## Verificações

```sh
npm run verify
npm run audit:security
```

`verify` executa lint, checagem de tipos/Svelte, testes sem modo de observação, testes da publicação local, testes da política de auditoria (`test:audit`) e build. Para rodar separadamente:

```sh
npm run lint
npm run check
npm run test:run
npm run test:publication
npm run build
```

Os testes de serviço usam IndexedDB em memória e não acessam o banco do usuário. `npm test` mantém o modo de observação para desenvolvimento.

## Testes da versão de produção

Depois de `npm run build`:

```sh
npx playwright install chromium
npm run test:e2e
```

Os testes iniciam e encerram um servidor de arquivos na porta 4174, servindo somente `build/`, sem o runtime do SvelteKit. A instância do usuário na porta 5174 permanece separada. São usados contextos descartáveis e dados sintéticos, sem sincronização ou limpeza do perfil pessoal.

No Windows, para usar o Chrome já instalado em vez de baixar o Chromium:

```powershell
$env:LMU_BROWSER_CHANNEL = 'chrome'
npm run test:e2e
```

Os testes verificam as rotas principais, projetos com etapas, criação/edição/recarga, conclusão simultânea em duas abas, estorno, notas, revisões em dias distintos, datas em três fusos, esforço, coleção, compra concorrente, equipamento, cuidado, evolução e recusa de backup inválido em desktop e viewport móvel. A suíte separada `npm run test:pwa` usa service workers reais na porta 4274 e confere offline e atualização entre abas. Não certifica aparelhos físicos ou instalação nativa no sistema operacional.

## Build e hospedagem estática

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 5181 --strictPort
```

A saída está em `build/`. As rotas fixas têm shell pré-renderizado. Projetos são criados no navegador; seus IDs não existem durante o build. O host precisa servir `200.html` para caminhos que não correspondem a arquivos, preservando a URL solicitada.

Para verificar exclusivamente os arquivos estáticos com o fallback previsto, use `npm run serve:build` em vez do preview. Esse servidor de teste escuta apenas em `127.0.0.1:4174` e não é destinado à exposição pública. Não devolve HTML para assets inexistentes.

Exemplo de regra para hosts que suportam arquivo `_redirects`: `/* /200.html 200`. Configure a regra equivalente no host escolhido; não publique sem testar um acesso direto a `/projetos/1` e sua recarga.

JavaScript é necessário para acessar o progresso local. `npm run preview` é para verificação, não um servidor de produção público. Nenhum instalador `.exe` é produzido por esses comandos.

## Estrutura

- `src/routes`: telas e carregamento de rotas.
- `src/lib`: componentes de interface.
- `src/services`: banco e regras de progresso, equipamentos, projetos e backup.
- `src/test`: preparação do banco em memória.
- `tests/e2e`: verificações de produção com Playwright.
- `static`: artes e ícones de instalação.
- `docs`: decisões, evidências resumidas e limitações por etapa.

`.svelte-kit/`, `build/`, relatórios e dependências são gerados localmente e não devem ser versionados.

## Dados e segurança

O banco `LevelMeUpDB` usa o **schema 7**. O backup normal usa o **formato 5**, com objetivos, vínculos e avaliações. O leitor aceita os formatos 1 a 5. A importação e a exportação normal admitem até **64 MiB** por arquivo JSON. A exportação para o aplicativo anterior (schema 6, formato 4) tem limite de **25 MiB** e perde informações. Use outro navegador para essa versão. Nunca abra o banco atualizado com código antigo.

Em **Configurações → Dados e cópias**, a importação validada e o reinício guardam o estado anterior antes de substituir a jornada. O navegador mantém até cinco recuperações recentes, além das cópias de migração. Reiniciar preserva nome, avatar, camada de jogo, horários, disponibilidade, lembretes de revisão e preferências de leitura. Os registros de exclusão definitiva de missões pessoais também são preservados.

Em navegadores compatíveis, a cópia automática em pasta mantém `lmup-backup.json` e, quando os dados mudam, `lmup-backup-anterior.json`. Se a exportação normal falhar, a cópia bruta permite resgatar os registros sem validar o conteúdo. Ela pode conter dados excluídos e não há garantia de que seja importável. Consulte o [guia de recuperação](docs/GUIA-DA-BETA.md#preservar-a-jornada) antes de trocar de versão, reiniciar ou apagar dados do site.

Os avisos de dependências restantes e seu alcance estão documentados em [E1](docs/E1-base-reproduzivel.md). A política da auditoria da CI e as exceções temporárias vigentes estão em [AUDITORIA-SEGURANCA](docs/AUDITORIA-SEGURANCA.md). Não use `npm audit fix --force` sem revisar as migrações propostas e repetir as verificações pertinentes.

## Offline e instalação

A [entrega E8](docs/E8-offline-producao.md) descreve cache, atualização e limitações. `npm run build` gera também `sw.js`, manifesto e `release.json`. Configurações mostra preparação offline, atualização, instalação quando oferecida pelo navegador e proteção opcional do armazenamento. A primeira preparação precisa de rede. Instalar não sincroniza nem substitui backup externo.

## Beta e personalidade provisória

A [rodada inicial da E9](docs/E9-personalidade-beta.md) aplica voz compartilhada e exemplos opcionais à primeira missão. Um exemplo abre um rascunho editável; cancelar não cria dados. A tela Hoje distingue retomada, revisão futura e ausência de missões ativas. A Beta ainda aguarda sessões reais com participantes e os ajustes decorrentes delas.

## Candidato técnico local

Depois de `npm run build`, execute `npm run package:beta` para gerar uma pasta em `dist/` com os arquivos estáticos, servidor local, guia e manifesto de integridade. A identidade do pacote considera revisão, origem do código e hashes dos arquivos. `npm run test:package` confere o pacote e recusa alterações, arquivos ausentes, extras e caminhos inválidos. A conferência detecta corrupção; não é assinatura digital.

O [guia da Beta](docs/GUIA-DA-BETA.md) explica instalação, atualização, backup e recuperação. A pasta gerada contém `iniciar.mjs`; executar `node iniciar.mjs` mantém a origem `127.0.0.1:5174`. Não inicie um segundo servidor nessa porta se a instância já estiver aberta. Não há dependências npm dentro do pacote, mas Node.js é necessário para o servidor local incluído. A avaliação com participantes continua pendente.

## Perfil integrado

A [rodada de Perfil e equipamentos](docs/E9-perfil-integrado.md) substitui a Taverna em `/perfil`, preservando a rota, os dados e os atalhos. Equipamentos e bônus são lidos de forma reativa, usando as regras canônicas. A companhia inicial compartilha a ilustração de Hoje; o restante da evolução usa as artes existentes. A validação final com participantes permanece pendente.

## Marcos do Refúgio

A [rodada de marcos e paisagens](docs/E9-refugio-marcos.md) separa ambiente alcançado de prêmio recebido, mantém recibos de estorno e permite explorar prévias sem alterar a jornada. Os antigos endereços `/santuario` e `/refugio` redirecionam para `/acampamento`. Importações incoerentes entre recibos de marco e contador de prêmio são recusadas antes da substituição dos dados.

Veja também [os cuidados e prévias dos companheiros](docs/E9-companheiros-cuidados.md).

A Beta tem [escopo congelado para avaliação](docs/CONGELAMENTO-DA-BETA.md), com lista fechada de acabamento e critérios para correções.

## Estado da versão publicada

Comece pelo [estado atual](docs/ESTADO.md). Registros anteriores: [estado da Beta](docs/BETA-ATUAL.md), o [roadmap](docs/planejamento/ROADMAP-Level-Me-Up.md) e o [backlog](docs/planejamento/BACKLOG-Level-Me-Up.md). O escopo funcional está congelado para avaliação; a V1 ainda não foi encerrada.
