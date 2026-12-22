# Level Me Up — Beta local

Esta Beta organiza missões, rotinas, projetos, objetivos e revisões e registra seu progresso neste navegador. Não há sincronização com a nuvem. O guia acompanha o código do pacote. Confira **Sobre esta versão** na instalação em uso antes de contar com as opções e os limites descritos aqui.

## Abrir a cópia local

Se o app já está aberto ou instalado no PC de desenvolvimento, continue usando http://127.0.0.1:5174. Não inicie outro servidor nessa porta.

O pacote contém arquivos estáticos e um servidor local simples. Use Node.js 22.x a partir de 22.17.0 ou 24.x. Na pasta do pacote extraído, execute o comando abaixo.

```sh
node iniciar.mjs
```

Mantenha esse processo aberto e acesse http://127.0.0.1:5174. O servidor só escuta neste PC. O comando não abre abas nem instala nada automaticamente. Para parar o servidor iniciado por você, use Ctrl+C na janela que executa o comando. Se a porta já estiver ocupada, confira a instância existente; não encerre processos desconhecidos.

Instalar pelo menu do navegador cria o acesso do app. A primeira preparação offline precisa de conexão com o servidor. Depois de preparada, a jornada essencial pode abrir sem ele; para buscar novas versões, o servidor precisa estar disponível. Novas imagens não visitadas podem usar alternativas em texto.

## Usar a jornada

1. Use **Hoje** para executar e **Semana** para ver a agenda. Em **Planejar**, escolha Missões, Rotinas, Projetos ou Objetivos. No celular, **Planejar** fica na barra inferior. **Evolução** reúne Resumo, Roda da Vida e Indicadores.
2. Em Hoje, escolha **Adicionar missão**, toque em **+** no celular ou pressione **N** com o atalho ativo e fora de um campo de texto. Digite, por exemplo, `Estudar amanhã às 9h 45min`. Confira a prévia. A data escrita tem prioridade sobre o destino padrão. Para manter a frase inteira como título, escolha **Usar só o texto**.
3. Pressione **Enter** para salvar ou escolha **Mais detalhes** para editar antes de criar. O formulário recebe o destino, horário, duração, repetição, tratamento das pendências e projeto indicados na prévia. Você também pode guardar uma missão sem data em **Algum dia**.
4. Se concluir duas ocorrências da mesma missão em Hoje, confira a data de origem na linha antes de escolher **Desfazer**. O app estorna só aquela conclusão. Se o registro mudou em outra aba, confira a lista atualizada. Conclusões antigas sem recibo suficiente não admitem estorno exato.

Nos menus **⋯**, use as setas para cima e para baixo para percorrer as ações, **Home** e **End** para ir aos extremos e **Esc** para fechar.

Perfis novos começam na camada **Discreta**. Abra **Jornada** no rodapé da lateral ou pelo ícone de montanha no topo do celular para acessar Herói, Acampamento, Mundo e Loja. Ganhos futuros compensam o débito de uma conclusão desfeita. A camada **Desligada** oculta o jogo e os avisos de recompensa sem apagar o progresso.

## Atualizar e identificar a revisão

Em Configurações, use Verificar atualização. Quando houver uma revisão pronta, conclua formulários e gravações nas abas abertas e use Atualizar aplicativo ou Atualizar agora. A troca aguarda as outras abas; uma aba antiga sem resposta pode precisar ser fechada. Não apague dados do site para atualizar.

Em Uso offline e instalação, abra Sobre esta versão para conferir a revisão que está em uso na janela. Ela pode ser diferente da revisão nova que aguarda ativação. O arquivo build/release.json identifica o conteúdo deste pacote; integrity.json registra seus arquivos e hashes. Para conferir o pacote extraído, execute:

```sh
node scripts/verify-package.mjs .
```

Isso verifica arquivos ausentes, extras ou alterados. Não é uma assinatura digital e não autentica um remetente. A cópia distribuída não inclui o progresso pessoal; ele fica no navegador.

## Preservar a jornada

Em **Configurações → Dados e cópias**, use **Exportar dados** e confira o arquivo na pasta de downloads. O backup normal é um JSON de até **64 MiB** no formato 5. Guarde uma cópia privada fora do navegador antes de atualizar, importar, reiniciar ou trocar de computador. O perfil do navegador e o endereço determinam onde os dados ficam. `localhost` e `127.0.0.1` abrem espaços separados, assim como portas diferentes. O lembrete de backup aparece após 14 dias com conteúdo, mesmo que você só tenha objetivos.

### Manter duas cópias em uma pasta

Em navegadores compatíveis, como Chrome ou Edge no computador, use **Cópia automática em pasta → Escolher pasta**. Escolha uma pasta privada. Quem tiver acesso poderá ler nomes, notas, avaliações e histórico. O app grava a primeira cópia e, enquanto estiver aberto e autorizado, respeita um intervalo mínimo de 30 minutos entre cópias automáticas.

- `lmup-backup.json` guarda a cópia mais recente.
- `lmup-backup-anterior.json` recebe a cópia anterior quando a jornada muda. Guarde arquivos separados se quiser manter outras datas.

Se aparecer um aviso de falha, confira a pasta. Use **Reautorizar pasta** se solicitado ou **Copiar agora** para tentar de novo. Se o app não puder conferir um arquivo existente, preserve-o em outro local antes de repetir. Enquanto isso, use **Exportar dados**. A opção **Desligar** interrompe as cópias automáticas e mantém os arquivos já gravados.

### Restaurar ou reiniciar

Use **Importar backup**, confira o resumo e confirme só se quiser substituir a jornada atual. A importação valida o arquivo antes da troca. Se houver erro, conserve o arquivo e tente outra cópia. Se faltar espaço, mantenha o rascunho aberto e copie as notas ainda não salvas.

**Reiniciar a jornada** pede que você digite `REINICIAR`. Remove missões, projetos, objetivos, avaliações, notas de revisão, histórico, itens e progresso dos companheiros. Permanecem nome, avatar, camada de jogo, horários, disponibilidade, lembretes de revisão e preferências de leitura.

Antes de importar ou reiniciar, o app guarda uma recuperação local. Para voltar ao estado anterior, use **Recuperação local → Exportar recuperação mais recente** e importe esse arquivo. O navegador mantém até cinco recuperações recentes, além das cópias de migração quando disponíveis. Apagar os dados do site remove todas elas.

Excluir um objetivo remove suas avaliações e vínculos da jornada atual. As missões, rotinas e projetos vinculados permanecem. Os novos recibos de objetivos guardam identificadores, ação e data, sem duplicar os textos. A exclusão também reduz os recibos antigos daquele objetivo. Arquivos e recuperações anteriores podem conservar os dados excluídos e restaurá-los ao importar.

### Resgatar dados se a exportação falhar

Use **Resgatar uma cópia bruta → Baixar cópia bruta**. Se o app não abrir os dados, a tela de erro oferece **Baixar cópia bruta dos dados**. Confira o download e preserve o navegador de origem. O arquivo inclui todas as tabelas, inclusive recuperações locais e possíveis registros antigos ou excluídos. Guarde-o em local privado.

A cópia bruta sai sem validação. **Importar backup** ainda verifica os dados e o limite de 64 MiB. Arquivos maiores ou inválidos podem servir para resgate, mas não entram diretamente no app. As recuperações incluídas na cópia bruta ficam no arquivo e não são transferidas.

### Levar os dados à versão anterior

O banco atual está na versão 7. Nunca o abra com um aplicativo que só conheça a versão 6 do banco. Guarde primeiro um backup normal e use **Voltar para a versão anterior do app**. Os arquivos de compatibilidade usam o formato 4 e têm limite de **25 MiB**. Importe o arquivo em outro navegador com a versão anterior, lembrando que a importação substitui os dados de destino.

- **Baixar cópia de antes da atualização**, quando disponível, recupera o estado anterior à migração, sem as mudanças posteriores.
- **Exportar dados atuais para a versão anterior** deixa de fora objetivos, vínculos e avaliações. Missões com repetição mensal, por intervalo, com meta semanal ou data de término vão pausadas e sem a regra de repetição. Os dados no navegador de origem permanecem intactos.

### Editar o perfil em mais de uma aba

O perfil mantém um rascunho enquanto está aberto. Se outra aba mudar o mesmo nome ou avatar, a edição é recusada para evitar sobrescrita silenciosa: copie o que quiser manter e reabra o formulário. XP, saldos e alterações em outros campos são preservados.

## Créditos do pacote

Os ícones de linha usam o conjunto Lucide. O aviso acompanha o pacote em `LUCIDE-LICENSE.txt`. A licença da fonte Cormorant Garamond fica em `build/fonts/cormorant-garamond/OFL.txt`.

## Limitações desta Beta

PC com Chrome e viewports móveis têm verificações automatizadas; a instalação no PC foi confirmada pelo autor. Android/iOS físicos, suspensão e pressão real de armazenamento não foram certificados. A narrativa ainda será revisada e as sessões com participantes estão pendentes. O Clã é demonstrativo, sem conexão social ativa. Não há instalador Windows próprio ou hospedagem pública incluídos.

Na tela de Companheiros, Ver evoluções abre uma prévia sem gasto ou troca de seleção. A confirmação de cuidado mostra o saldo restante; se investimento ou saldo mudar em outra aba, confira a prévia atualizada antes de confirmar. Cuidar de uma companhia não a torna ativa automaticamente.

Esta Beta está em congelamento de funcionalidades para avaliação. As novas artes dos companheiros são apresentadas também em jornadas antigas, sem alterar saldo ou investimento. A exploração das doze evoluções pode usar miniaturas preparadas para offline.
