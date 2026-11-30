# Prova 3D→2D, segunda etapa: escala (29/11/2026)

Resultados finais da segunda prova de viabilidade do Acampamento renderizado em 3D e entregue em 2D. Nada aqui faz parte do app nem do build: é registro de decisão.

- **Avaliação visual:** [`index.html`](index.html), com pranchas dos renders reais, compositor interativo, tabelas, inventário, limitações e recomendação.
  - Sirva por HTTP, por exemplo `python -m http.server 5198 --directory docs/poc-3d-2d/escala`, e abra `http://127.0.0.1:5198/`. Aberta como arquivo, a página não carrega as camadas do compositor.
- **Arquitetura candidata que sai daqui:** [`../../ARQUITETURA-ACAMPAMENTO-CAMADAS.md`](../../ARQUITETURA-ACAMPAMENTO-CAMADAS.md).
- **Scripts, cenas e construções:** [`tools/scene-poc/`](../../../tools/scene-poc/README.md).

## O que foi testado

1. **Cobertura:** serraria, campo de caça, pedreira e armazém, cada um em obra, nível 1 e nível 2, com kits CC0 da mesma família (Quaternius). O que os kits não têm (toras, serra, tenda, couros, blocos, guindaste) foi gerado por código, com as texturas dos próprios kits.
2. **Acampamento integrado:** uma cena com as quatro vagas em volta de um pátio, caminhos, encosta com nicho de pedreira e vegetação. Câmeras de desktop (1600×900) e celular (720×1280), variantes Ermos e Noite.
3. **Estados simultâneos:** composição em camadas (sombra, luz e sprite por construção e nível) comparada pixel a pixel com o render integral da mesma combinação.
4. **Personagem:** um caseiro reutilizável em 6 poses, plano médio, retratos, noite e 3 posições dentro do acampamento.
5. **Automação:** um comando gera tudo. Foram medidos adicionar uma construção, mudar um nível, mudar o ambiente e regenerar tudo.

## Números (medidos na Radeon RX 580, EEVEE)

- **Composto contra integral**, em 20 combinações (2 variantes × 2 câmeras × 5 combinações):
  - 0,20% a 2,96% dos pixels acima de 8/255;
  - erro médio de no máximo 0,91/255;
  - p99 de 1 a 20/255.

  Detalhes por combinação em [`relatorio.json`](relatorio.json).

- **O navegador compõe igual:** um canvas com `multiply`, `lighter` e `source-over`, a partir das camadas WebP, ficou a no máximo 3/255 do composto do Python.
- **Combinações:** quatro vagas com quatro estados cada (vazio, obra, nível 1, nível 2) dão **256 combinações** por câmera e variante. As poses do caseiro são uma camada à parte e não multiplicam esse número no render.
  - Por camadas, as 256 saem de um único conjunto: 3,5 a 4,9 min de render, 236 a 500 KB em WebP.
  - Por render integral, seriam 256 × cerca de 42 s, perto de 3,0 h por câmera e variante, refeitas a cada ajuste de arte.
- **Automação:**
  - lote completo (2 variantes × 2 câmeras, camadas, 20 integrais, comparações) em 34 min, sem passo manual;
  - adicionar uma construção numa vaga nova: 41 s de Blender, sem re-renderizar as outras, com o fundo idêntico pixel a pixel;
  - mudar um nível: 36 s;
  - mudar o ambiente: 4,6 min por câmera e variante, porque tudo é refeito;
  - regeneração final desta entrega: 46 min.

  Detalhes em [`medicoes-extras.json`](medicoes-extras.json).

- **Personagem:** montagem em 3 s; cada render leva de 4 a 6 s depois do primeiro.

## Correções desta revisão (30/11)

- **Número de combinações:** a versão anterior da página falava em 1.024 combinações e cerca de 12 h por câmera e variante, porque multiplicava pelas poses do caseiro. O certo para quatro vagas com quatro estados é **256**, com cerca de 3,0 h no método integral.
- **Limites de personagem:** a primeira versão dizia "um tipo de corpo masculino", o que estava errado. Reconferido no ZIP:
  - **Corpos e rostos** (Universal Base Characters, Standard, CC0): modelos **masculino e feminino**, os dois na proporção "Superhero". As proporções Regular e Teen estão no pacote pago. Há pele em dois tons (claro e escuro), olhos, 6 cabelos (inclusive barba), sobrancelhas masculina e feminina e 2 texturas de cabelo. Dá para variar sexo, tom de pele e cabelo; não dá para variar silhueta nem idade.
  - **Trajes** (Modular Character Outfits, Standard, CC0): o limite real está aqui. São só dois estilos, camponês e patrulheiro, cada um em versão masculina e feminina, em peças modulares, e o camponês tem uma segunda textura de cor. Ofícios distintos (ferreiro, caçador, comerciante) exigiriam o pacote pago, mistura de peças ou modelagem.

## Assets e licenças

Todos os pacotes são CC0 1.0. O texto de licença de cada um está em [`licencas/`](licencas/), e a origem, o tamanho, o SHA-256 do ZIP e os itens usados estão em [`inventario.json`](inventario.json):

- Medieval Village MegaKit, Stylized Nature MegaKit e Fantasy Props MegaKit;
- Universal Base Characters, Modular Character Outfits - Fantasy e Universal Animation Library (Quaternius);
- texturas e céus do Poly Haven.

Os binários (Blender, kits, renders em PNG) ficam fora do repositório, em `D:\Projetos\LMUP-poc`. Nada foi comprado e não houve retoque generativo.

## O que tem nesta pasta

| Caminho                        | Conteúdo                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `index.html`, `compositor.js`  | Página de avaliação e compositor em CSS                                                              |
| `img/`                         | Pranchas montadas dos renders reais (WebP)                                                           |
| `camadas/<variante>/<câmera>/` | Fundo e camadas sombra, luz e sprite de cada construção×nível e pose do caseiro, com `manifest.json` |
| `relatorio.json`               | Tempos, tamanhos e desvios do lote final                                                             |
| `medicoes-extras.json`         | Incremento (horta e serraria v2), mudança de ambiente, personagem e tempos da regeneração final      |
| `inventario.json`, `licencas/` | Assets usados, origem, hash e textos de licença                                                      |
