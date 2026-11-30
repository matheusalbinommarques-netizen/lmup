"""Escreve out/v4/avaliacao/analise.json: os textos da avaliação, com números calculados dos arquivos de medição.
Uso: python gen_analise.py <out/v4>"""
import sys, os, json, re

V4 = sys.argv[1]
rel = json.load(open(f'{V4}/lote/relatorio.json', encoding='utf-8'))
amb = json.load(open(f'{V4}/ambiente2/relatorio.json', encoding='utf-8'))
inc_h = json.load(open(f'{V4}/incremento/raw/meta-horta.json', encoding='utf-8'))
inc_s = json.load(open(f'{V4}/incremento/raw/meta-serraria.json', encoding='utf-8'))
inc_d = json.load(open(f'{V4}/incremento/desvio-com-horta.json', encoding='utf-8'))
bg_eq = json.load(open(f'{V4}/incremento/bg-igual.json', encoding='utf-8'))
pd = json.load(open(f'{V4}/personagem/tempos-dia.json', encoding='utf-8'))
pn = json.load(open(f'{V4}/personagem/tempos-noite.json', encoding='utf-8'))
final_log = open(f'{V4}/final.log', encoding='utf-8').read()
T = dict(re.findall(r'^(\S+) (\d+)s$', final_log, re.M))
f = lambda x, d=1: f'{x:.{d}f}'.replace('.', ',')
comps = [(e['variante'], e['camera'], n, c) for e in rel['execucoes'] for n, c in e['comparacoes'].items()]
png = [c['png_vs_integral'] for *_, c in comps]; web = [c['webp_vs_integral_webp'] for *_, c in comps]
pmin, pmax = min(p['pct_over_thr'] for p in png), max(p['pct_over_thr'] for p in png)
mmax = max(p['mean_abs'] for p in png)
wmin, wmax = min(p['pct_over_thr'] for p in web), max(p['pct_over_thr'] for p in web)
lay_s = [e['camadas_s'] for e in rel['execucoes']]
web_kb = [e['camadas']['bytes']['webp'] / 1024 for e in rel['execucoes']]
png_mb = [e['camadas']['bytes']['png'] / 1048576 for e in rel['execucoes']]
int_s = [c['integral_s'] for *_, c in comps]; cmp_s = [c['composicao_s'] for *_, c in comps]
rend = [r['seconds'] for e in [inc_h, inc_s] for r in e['renders'] if r['label'] != 'bg']
lote_min = int(T.get('lote', 0)) / 60
total_min = int(T.get('TOTAL', 0)) / 60
N_COMB = 4 ** 4  # 4 vagas × 4 estados cada (vazio, obra, n1, n2) = 256; as poses do caseiro são uma camada à parte

A = {'titulo': 'Prova 3D→2D, segunda etapa: escala',
     'subtitulo': ('Quatro construções em três níveis, acampamento integrado, estados simultâneos por camadas, caseiro reutilizável e '
                   'pipeline de um comando. Renders reais do Blender 4.5 (EEVEE), sem retoque nem IA. Feito em 29/11/2026 em '
                   '<code>D:\\Projetos\\LMUP-poc</code>; nada no app, na <code>main</code> ou na instalação 5174 foi alterado. '
                   '<span class="tag fato">fato</span> medido · <span class="tag subj">subjetivo</span> julgamento · '
                   '<span class="tag hip">hipótese</span> não verificado.'),
     'secoes': {}}
S = A['secoes']
S['veredito'] = {'titulo': 'Veredito', 'html': f'''
<div class="card"><p><b>A abordagem escala, com uma condição de arquitetura.</b> O caminho viável é <b>vagas fixas + camadas por construção e nível</b>,
compostas em tempo de execução. Renderizar cada combinação inteira não serve: 4 vagas × 4 estados já são 256 combinações por câmera e variante.</p><ul>
<li><span class="tag fato">fato</span> <b>Cobertura:</b> as 4 construções saíram reconhecíveis e diferentes entre si em 3 níveis, com kits CC0 da mesma família (Quaternius) e peças simples
geradas por código para o que falta (toras, serra, tenda, couros, blocos, guindaste). Nenhuma usa a casa genérica.</li>
<li><span class="tag fato">fato</span> <b>Composição:</b> nas 20 combinações medidas (2 variantes × 2 câmeras × 5 combinações), o composto difere do render integral
em {f(pmin, 2)}% a {f(pmax, 2)}% dos pixels (limiar 8/255), com erro médio de no máximo {f(mmax, 2)}/255.
As diferenças se concentram em sombras de uma construção sobre outra e em geometria mais fina que um pixel.</li>
<li><span class="tag fato">fato</span> <b>Custo:</b> um conjunto completo de camadas (fundo + 4 construções × 3 níveis + 3 poses do caseiro) por câmera e variante:
{f(min(lay_s) / 60)} a {f(max(lay_s) / 60)} min de render, {f(min(web_kb), 0)} a {f(max(web_kb), 0)} KB em WebP.
Esses conjuntos cobrem as {N_COMB} combinações de estados das 4 construções (4 vagas × 4 estados), e ainda as 3 poses do caseiro, sem render extra. Uma combinação integral custa {f(min(int_s), 0)} a {f(max(int_s), 0)} s.</li>
<li><span class="tag fato">fato</span> <b>Automação:</b> um comando gerou tudo (2 variantes × 2 câmeras, camadas, 20 integrais, métricas, manifesto) em {f(lote_min, 0)} min, sem passo manual.
Adicionar uma construção numa vaga nova custou {f(inc_h["total_s"], 0)} s de Blender, sem re-renderizar as outras.</li>
<li><span class="tag fato">fato</span> <b>Personagem:</b> o mesmo modelo serviu para 6 poses de corpo, plano médio, 2 retratos, noite e 3 posições dentro do acampamento,
a 4 a 6 s por imagem depois da primeira.</li>
<li><span class="tag subj">subjetivo</span> <b>Estética:</b> o resultado é low-poly estilizado coerente, legível em desktop e em celular. Não é pintura.
De perto aparecem limites: lona lisa, couro simples e a rocha procedural da pedreira, mais limpa que o resto.</li></ul>
<p><b>Recomendação</b> (detalhes no fim): seguir para um protótipo de integração isolado, sem tocar no app, com vagas fixas, camadas WebP e manifesto.
Só se a validação com pessoas mostrar que o RPG motiva o uso do app.</p></div>'''}
S['geral'] = {'titulo': 'Visão geral do acampamento', 'html': '''
<p>Cena única: quatro vagas fixas em volta de um pátio, caminhos de terra, encosta com nicho de pedreira, pinheiros perto da serraria, vegetação distribuída com semente fixa, céu HDRI.
Abaixo, renders integrais com todas as construções no nível 2 e o caseiro no pátio.</p>
<div class="grid2">{{fig:geral-ermos-desktop|Ermos, desktop (1600×900)}}{{fig:geral-noite-desktop|Noite, desktop: janelas, fogueira, lampião e tochas iluminam o entorno}}</div>
<div class="grid2" style="max-width:820px">{{fig:geral-ermos-mobile|Ermos, celular (720×1280)}}{{fig:geral-noite-mobile|Noite, celular}}</div>
<h3>Plano de detalhe (mesma cena, outra câmera)</h3>
<div class="grid2">{{fig:detalhe-ermos|Serraria nível 2 com o caseiro, ermos}}{{fig:detalhe-noite|O mesmo à noite}}</div>'''}
S['cobertura'] = {'titulo': '1. Cobertura das construções', 'html': '''
<p>Cada construção tem identidade própria e progride em três níveis, sempre dentro da mesma vaga. Recortes dos renders integrais, sem retoque:</p>
{{fig:cobertura|Serraria, campo de caça, pedreira e armazém: obra, nível 1, nível 2}}
<div class="tw"><table><tr><th>Construção</th><th>Identidade</th><th>Do kit CC0</th><th>Gerado por código (primitivas simples, texturas dos kits)</th></tr>
<tr><td>Serraria</td><td>telheiro aberto, tora em cavaletes, serra de traçar, pó de serra, toras e tábuas</td><td>machado, bancada, barril, balde, cabideiro</td><td>esteios, vigas, telhado de tábuas, toras e pilhas, tábuas, cavaletes, serra, monte de pó</td></tr>
<tr><td>Campo de caça</td><td>tendas de lona, couros em quadros, varal de carne, fogueira, alvo, lanças</td><td>suporte de armas, gaiola, mesa, barris, estandarte</td><td>tendas, quadros de couro, varal, fogueira, alvo, lanças, arco</td></tr>
<tr><td>Pedreira</td><td>degraus de rocha cortada num nicho da encosta, blocos, tripé e depois guindaste</td><td>picareta, balde, tijolos soltos, bancada, rebolo, pedras naturais</td><td>bancadas de rocha, blocos, tripé, guindaste com sarilho, andaime, entulho; o nicho é do relevo do ambiente</td></tr>
<tr><td>Armazém</td><td>depósito aberto cheio de mercadoria; depois galpão de pedra com portão em arco, plataforma e lança de carga</td><td>paredes de pedra, cantos, portas, janelas, pisos, sacas, barris, caixotes</td><td>esteios, telhado de tábuas, empenas, plataforma, rampa, lança de carga</td></tr></table></div>
<p><span class="tag fato">fato</span> O Fantasy Props MegaKit gratuito não tem serra, toras, couros, tendas nem blocos.
O que deu identidade às construções foi a combinação de peças do kit com primitivas por código. Por isso ficou dentro da família visual: as primitivas usam as texturas do próprio kit.
<span class="tag subj">subjetivo</span> Serraria, campo de caça e armazém leem bem já na vista geral. A pedreira lê pelo guindaste e pelos blocos; a rocha procedural é mais limpa que o resto.
Duas correções foram necessárias e estão registradas nas limitações: o armazém nível 1 parecia casa e a primeira rocha parecia muralha.</p>
<h3>Uma 5ª construção acrescentada depois (teste de automação)</h3>{{fig:incremento|A horta entrou numa vaga nova e a serraria nível 2 foi alterada, sem re-renderizar as demais camadas}}'''}
S['estados'] = {'titulo': '2 e 3. Estados simultâneos', 'html': '''
<p>Cada imagem abaixo é <b>composta só das camadas</b>, nenhuma é render integral. As cinco combinações misturam níveis diferentes ao mesmo tempo.</p>
{{fig:estados-ermos|Ermos, desktop: 5 combinações a partir do mesmo conjunto de camadas}}
{{fig:estados-noite|Noite, desktop: a luz de cada construção soma corretamente (janelas, fogueira, tochas)}}'''}
S['composicao'] = {'titulo': 'Composição em camadas: método e desvios', 'html': f'''
<p><b>Método.</b> Para cada vaga e nível, o Blender renderiza na mesma sessão três passes:</p><ul>
<li>o fundo com só essa construção;</li>
<li>o mesmo com a construção invisível à câmera (estima o chão sob as bordas);</li>
<li>a cobertura (máscara, com o ambiente recortando a construção).</li></ul>
<p>Daí saem três camadas recortadas:</p><ul>
<li><b>sombra</b> (multiplicar), que inclui oclusão e luz indireta perdida;</li>
<li><b>luz</b> (somar): fogo, janelas, brilho;</li>
<li><b>sprite</b> (sobrepor).</li></ul>
<p>A composição é <code>fundo × Π sombras + Σ luzes</code> e depois os sprites, do fundo para a frente.
Funciona com CSS puro (<code>mix-blend-mode: multiply</code> e <code>plus-lighter</code>) e foi testada no compositor interativo abaixo.</p>
{{fig:camadas|As três camadas da serraria nível 2, como a web as recebe}}
<p><span class="tag fato">fato</span> <b>O navegador compõe igual:</b> a combinação A (ermos, desktop), composta num canvas do navegador com <code>multiply</code>, <code>lighter</code> e <code>source-over</code>
a partir das camadas WebP, ficou a no máximo 3/255 do composto do Python (0% dos pixels acima de 8/255; arredondamento), medido nesta página.</p>
<p><span class="tag fato">fato</span> <b>Primeira versão errada, corrigida:</b> a sombra tirada do passe com a construção invisível saía clara demais,
porque o EEVEE perde a oclusão e a GI de tela de objetos invisíveis à câmera. A correção usa a própria imagem integral onde a construção não cobre o pixel.
Numa vaga isolada, o erro caiu de 1,25% para 0,09% dos pixels.</p>
<h3>Composto contra render integral, mesma combinação</h3>
<div class="tw"><table><tr><th>Variante</th><th>Câmera</th><th>Combinação</th><th>PNG: px &gt; 8/255</th><th>PNG: erro médio</th><th>PNG: p99</th><th>WebP vs integral WebP: px &gt; 8</th><th>WebP: erro médio</th><th>Integral</th><th>Composição</th></tr>{{{{TABELA_COMP}}}}</table></div>
<p class="small">Erros na escala 0–255 (maior canal). "WebP" compara o composto feito das camadas WebP (q85) com o integral também em WebP q85. A diferença extra vem quase toda da compressão do fundo, não da composição.</p>
{{fig:zoom|Onde estão os desvios: sombra que outra construção projeta (pedreira), luz indireta de tela (telhado da serraria), bordas finas e fogo (campo de caça)}}
<h3>Exemplos lado a lado</h3>
<div>{{fig:comp-ermos-desktop-A-misto|Ermos desktop, combinação A}}{{fig:comp-noite-desktop-C-tudo-n2|Noite desktop, tudo no nível 2}}{{fig:comp-ermos-mobile-B-misto|Ermos celular, combinação B}}</div>
<h3>Leitura dos desvios</h3><ul>
<li><span class="tag fato">fato</span> <b>Sombra cruzada:</b> o sprite de cada construção é renderizado sem as vizinhas, então a sombra de uma sobre a outra se perde.
É a maior mancha (pedreira). <span class="tag hip">hipótese</span> Duas regras de layout eliminam quase tudo: espaçar as vagas na direção da luz,
ou renderizar pares de vagas vizinhas que se sombreiam (custo linear, não combinatório).</li>
<li><span class="tag fato">fato</span> <b>Luz indireta e reflexo de tela:</b> o EEVEE calcula GI e reflexos em espaço de tela, então eles mudam um pouco conforme o que está na imagem.
Diferenças pequenas (p99 de {f(min(p["p99"] for p in png), 0)} a {f(max(p["p99"] for p in png), 0)}/255).</li>
<li><span class="tag fato">fato</span> <b>Geometria subpixel:</b> cordas, estacas e varas dão os erros máximos (até {f(max(p["max"] for p in png), 0)}/255) em poucas centenas de pixels.
A máscara (32 amostras) e o integral (64) cobrem essas linhas de forma diferente.</li>
<li><span class="tag subj">subjetivo</span> Lado a lado, na tela inteira, não percebi diferença sem o mapa de desvio. Com zoom, nota-se a sombra cruzada na pedreira.</li></ul>
<h3>Alternativas consideradas</h3><ul>
<li><b>Render integral de cada combinação</b>: {N_COMB} combinações × {f(sum(int_s) / len(int_s), 0)} s ≈ {f(N_COMB * sum(int_s) / len(int_s) / 3600)} h por câmera e variante.
Uma 5ª vaga multiplica por 4, e cada ajuste de arte obriga a refazer tudo. Inviável como base, viável só para poucas cenas fixas.</li>
<li><b>Integral sob demanda com cache</b>, quando o jogador atinge uma combinação nova: precisa de um Blender rodando em algum lugar. Não serve a um app local e offline.</li>
<li><b>Camadas</b> (testado): custo linear no número de vagas e níveis, desvio medido acima. É a única que escala.</li></ul>'''}
S['compositor'] = {'titulo': 'Compositor interativo (navegador, só CSS)', 'html': '''
<p>Troque os níveis: o navegador empilha fundo, sombras, luzes e sprites do manifesto, sem render novo. Funciona igual em WebP e PNG.</p>
<div id="compositor"><div class="controles"></div><div class="palco"></div><p class="info"></p></div>'''}
S['personagem'] = {'titulo': '4. Personagem: o caseiro', 'html': f'''
<p>Montado só com peças CC0 do mesmo autor dos kits:</p><ul>
<li>traje de camponês (Modular Character Outfits);</li>
<li>cabeça, olhos, cabelo e barba (Universal Base Characters);</li>
<li>poses de quadros parados da Universal Animation Library, transferidas osso a osso por script.</li></ul>
<p>Sem animação, como pedido.</p>
{{fig:caseiro-poses|Mesmo modelo: parado, falando, andando, sentado, ajoelhado, trabalhando na bancada}}
{{fig:caseiro-retratos|Plano médio, retrato 3/4, retrato frontal, noite junto à fogueira, retrato noturno}}
<div class="grid">{{{{POSES_ALPHA}}}}</div>
<h3>No acampamento (renders integrais, câmera de desktop)</h3>{{fig:caseiro-acampamento|O mesmo caseiro como camada em três posições e poses}}
<ul><li><span class="tag fato">fato</span> <b>Consistência:</b> é sempre o mesmo modelo, então a identidade não varia entre poses, câmeras ou dia e noite. Esse foi o problema que matou as vinhetas por IA.</li>
<li><span class="tag fato">fato</span> <b>Custo:</b> montagem em {f(pd["assemble_s"])} s; renders de {f(min(t for _, t in pd["renders"][1:]))} a {f(max(t for _, t in pd["renders"][1:]))} s depois do primeiro ({f(pd["renders"][0][1])} s com compilação).
Prancha completa do dia em {f(pd["total_s"], 0)} s, noite em {f(pn["total_s"], 0)} s.</li>
<li><span class="tag fato">fato</span> <b>Reuso:</b> no acampamento ele é uma camada como as construções (sombra, luz, sprite), em 3 posições. Uma pose nova numa posição nova custa 3 renders (cerca de 15 s).</li>
<li><span class="tag subj">subjetivo</span> <b>Estilo:</b> coerente com os kits (mesmo autor e mesma geração). O rosto tem proporções de "herói" do pacote-base, um pouco genérico.
Os retratos são utilizáveis como ícone ou diálogo, mas não têm a expressividade de um retrato pintado.</li>
<li><span class="tag fato">fato</span> <b>Corpos e rostos (Universal Base Characters, Standard, CC0):</b> há modelo <b>masculino e feminino</b>, os dois na proporção "Superhero"
(as proporções Regular e Teen ficam no pacote pago). Pele em dois tons (claro e escuro), olhos, 6 cabelos (inclusive barba), sobrancelhas masculina e feminina e 2 texturas de cabelo.
Isso permite variar sexo, tom de pele e cabelo; não permite variar a silhueta do corpo nem a idade.</li>
<li><span class="tag fato">fato</span> <b>Trajes (Modular Character Outfits, Standard, CC0):</b> o limite real está aqui. São só dois estilos, camponês e patrulheiro, cada um em versão masculina e feminina,
em peças modulares (braços, tronco, pernas, pés, capuz, ombreira), e o camponês tem uma segunda textura de cor. Personagens com ofícios distintos
(ferreiro, caçador, comerciante) exigiriam o pacote pago, mistura de peças ou modelagem.</li>
<li><span class="tag fato">fato</span> Alguns quadros da animação deixam o olhar baixo; corrigi por script, girando cabeça e pescoço.</li></ul>'''}
S['automacao'] = {'titulo': '5. Automação: tempo, tamanho, esforço', 'html': f'''
<p>Um comando, <code>python tools/camp/pipeline.py scenes/camp.json out/v4/lote</code>, faz tudo:</p><ul>
<li>monta a cena a partir de JSON;</li>
<li>renderiza as camadas e os integrais;</li>
<li>extrai, recorta, converte para WebP;</li>
<li>grava o <code>manifest.json</code> (caixa, arquivo, bytes e hash de cada camada; ordem de profundidade) e as métricas.</li></ul>
<p>Construções e níveis são arquivos JSON em <code>scenes/prefabs/</code>.</p>
<h3>Conjunto completo por variante e câmera</h3>
<div class="tw"><table><tr><th>Variante</th><th>Câmera</th><th>Render das camadas</th><th>Arquivos</th><th>PNG</th><th>WebP</th><th>Fundo WebP</th><th>Erro médio WebP do fundo</th></tr>{{{{TABELA_CAMADAS}}}}</table></div>
<h3>Operações medidas</h3>
<div class="tw"><table><tr><th>Operação</th><th>Medido</th><th>Intervenção humana</th></tr>
<tr><td>Gerar tudo do zero (2 variantes × 2 câmeras, camadas, 20 integrais, comparações)</td><td>{f(lote_min, 0)} min</td><td>nenhuma</td></tr>
<tr><td>Adicionar uma construção (horta) numa vaga nova</td><td>{f(inc_h["total_s"], 0)} s de Blender ({f(inc_h["setup_s"], 0)} s montagem + renders; o fundo foi renderizado de novo só para provar que não mudou: diferença {f(bg_eq["max"], 0)}) + extração</td><td>escrever o JSON da construção e conferir a imagem</td></tr>
<tr><td>Modificar um nível (serraria nível 2: tábuas, barril, saca)</td><td>{f(inc_s["total_s"], 0)} s, só essa vaga</td><td>editar 3 linhas de JSON</td></tr>
<tr><td>Alterar o ambiente (árvore, pedra, cercas)</td><td>{f(amb["execucoes"][0]["camadas_s"] / 60)} min por câmera e variante: tudo é refeito, porque sombras e sprites dependem do fundo</td><td>editar o JSON</td></tr>
<tr><td>Composição de uma combinação (Python, PNG)</td><td>{f(min(cmp_s), 2)} a {f(max(cmp_s), 2)} s</td><td>nenhuma; no navegador é instantâneo</td></tr>
<tr><td>Regeneração final desta entrega (lote + incremento + ambiente + personagem + detalhes)</td><td>{f(total_min, 0)} min</td><td>nenhuma</td></tr></table></div>
{{fig:ambiente2|Mudança de ambiente: exige re-renderizar a variante e a câmera inteiras}}
<ul><li><span class="tag fato">fato</span> Duas execuções idênticas dão os mesmos pixels. O hash do arquivo PNG muda pelos metadados, então o cache deve usar hash dos pixels.</li>
<li><span class="tag fato">fato</span> Peso típico na web de uma combinação: fundo WebP de 27 a 147 KB, mais 10 a 60 KB por construção visível.</li>
<li><span class="tag subj">subjetivo</span> O esforço humano real está em <b>desenhar</b> cada construção e nível (posicionar peças em JSON e iterar com prévias de 40 s).
Nesta prova, isso levou a maior parte do tempo do agente: cerca de 6 iterações de layout e 3 correções de identidade.</li></ul>'''}
S['inventario'] = {'titulo': 'Inventário de assets e licenças', 'html': '''
<div class="tw"><table><tr><th>Pacote</th><th>Autor</th><th>Licença</th><th>Origem</th><th>Download</th><th>Itens usados</th><th>Quais</th></tr>{{TABELA_INV}}</table></div>
<p class="small">✔ = texto CC0 conferido no arquivo de licença do próprio pacote. Os quatro pacotes novos foram baixados gratuitamente e ficam em <code>D:\\Projetos\\LMUP-poc\\downloads</code>.
Hash SHA-256 de cada ZIP em <code>out/v4/inventario.json</code>. Nada foi comprado; nenhum retoque generativo.</p>'''}
S['limitacoes'] = {'titulo': '6. Limitações', 'html': '''<ul>
<li><b>Estilo:</b> low-poly estilizado, não pintura. Se a identidade do LMUP exigir o visual pintado atual, esta abordagem não o entrega. Precisaria de pós-processamento NPR, já testado na 1ª prova, ou de outro estilo para o RPG.</li>
<li><b>Peças por código:</b> lona, couro e a rocha da pedreira são materiais simples. A rocha procedural é mais limpa que o resto, e de perto as peças denunciam a origem.
A primeira textura de madeira pegava as faixas de pedra e metal da folha de recortes; corrigi com UVs na faixa de madeira.</li>
<li><b>Correções de identidade feitas no caminho:</b> o armazém nível 1 parecia casa (refeito como depósito aberto); a rocha com textura de blocos parecia muralha (trocada).
Desenhar cada nível com identidade exige julgamento e iteração.</li>
<li><b>Composição:</b> sombra de uma construção sobre outra se perde. Mudar o ambiente exige refazer tudo da variante e da câmera.
Cada câmera nova é outro conjunto completo, e o enquadramento fica fixo (sem zoom livre).</li>
<li><b>Vagas fixas:</b> a vegetação e o chão batido sob as vagas fazem parte do fundo. Acrescentar uma vaga que limpe o terreno muda o fundo e obriga a refazer tudo.
Por isso as vagas devem ser reservadas desde o início.</li>
<li><b>Personagem:</b> corpos masculino e feminino numa só proporção (Superhero), com variação de pele e cabelo; trajes limitados a camponês e patrulheiro; rosto um pouco genérico; sem animação.</li>
<li><b>Hardware:</b> medido numa Radeon RX 580 com EEVEE. Outras máquinas terão outros tempos.</li>
<li><b>Não testado:</b> integração real no app (Svelte, carregamento, PWA, cache), acessibilidade, tamanhos intermediários de tela e a validação com pessoas.</li></ul>'''}
S['recomendacao'] = {'titulo': 'Recomendação arquitetural', 'html': f'''
<div class="card"><p><b>Arquitetura recomendada, se o RPG seguir com 3D→2D:</b></p><ol>
<li><b>Vagas fixas reservadas desde o início</b>, com a posição, o recorte do terreno e a ordem de profundidade definidos no ambiente. Nada de posicionamento livre.</li>
<li><b>Fonte em dados:</b> ambiente, vagas, construções e níveis em JSON versionado, mais os scripts deste diretório. Os assets CC0 ficam fora do repositório, com inventário e hash.</li>
<li><b>Build offline</b> (não no app): um comando gera, por variante e câmera, o fundo e as camadas sombra, luz e sprite de cada construção×nível e de cada pose do caseiro,
recortadas, em WebP, mais o <code>manifest.json</code>. O cache usa hash dos pixels.</li>
<li><b>Composição no app em tempo de execução:</b> pilha de imagens com <code>multiply</code> e <code>plus-lighter</code> (ou canvas), lida do manifesto.
Trocar um nível troca 3 imagens. Os assets da combinação pesam cerca de 0,1 a 0,4 MB.</li>
<li><b>Duas câmeras</b> (desktop e celular) e, no máximo, duas variantes (dia e noite). Cada uma é um conjunto à parte, então o número de câmeras e variantes é o principal custo de manutenção.</li>
<li><b>Retratos e cenas de diálogo</b> renderizados do mesmo personagem, como peças fixas.</li></ol>
<p><b>Próximo passo sugerido, se você aprovar:</b> um protótipo de integração <i>isolado</i>, em prévia, sem merge, que carregue o manifesto e mostre o acampamento composto num cartão do app.
Ele mediria carregamento, peso e comportamento offline. Ainda <b>antes</b> disso, vale a validação com pessoas (X0 do estudo): esta prova mostra que dá para fazer, não que vale a pena.</p>
<p><b>Decisões que são suas:</b> aceitar o estilo low-poly estilizado (Ermos ou Noite como base); quantas câmeras e variantes manter; se a pedreira e as peças por código
precisam de mais acabamento antes de qualquer integração.</p></div>'''}
for k, s in S.items():
    s['html'] = re.sub(r'\{\{?fig:([\w-]+)\|([^}]+)\}\}?', lambda m: '{{FIG:' + m.group(1) + '|' + m.group(2) + '}}', s['html'])
json.dump(A, open(f'{V4}/avaliacao/analise.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print('ok')
