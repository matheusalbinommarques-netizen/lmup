// Compositor no navegador: monta o acampamento só com as camadas do manifesto e CSS.
// sombra: mix-blend-mode multiply; luz: plus-lighter; sprite: normal, do fundo para a frente.
(function () {
  const BASE = 'camadas';
  const NOMES = {
    armazem: 'Armazém',
    caca: 'Campo de caça',
    serraria: 'Serraria',
    pedreira: 'Pedreira',
    caseiro: 'Caseiro',
  };
  const root = document.getElementById('compositor');
  if (!root) return;
  const stage = root.querySelector('.palco');
  const ctrl = root.querySelector('.controles');
  const info = root.querySelector('.info');
  let man = null,
    estado = { variante: 'ermos', camera: 'desktop', fmt: 'webp' };
  const escolha = {
    armazem: 'n2',
    caca: 'n1',
    serraria: 'obra',
    pedreira: 'n2',
    caseiro: 'parado',
  };

  function sel(label, opts, val, on) {
    const w = document.createElement('label');
    w.textContent = label + ' ';
    const s = document.createElement('select');
    opts.forEach((o) => {
      const e = document.createElement('option');
      e.value = o;
      e.textContent = o;
      if (o === val) e.selected = true;
      s.appendChild(e);
    });
    s.onchange = () => on(s.value);
    w.appendChild(s);
    return w;
  }

  async function carregar() {
    const t0 = performance.now();
    const r = await fetch(
      `${BASE}/${estado.variante}/${estado.camera}/manifest.json`,
    );
    man = await r.json();
    construirControles();
    desenhar();
    info.dataset.manifesto = Math.round(performance.now() - t0) + ' ms';
  }

  function construirControles() {
    ctrl.innerHTML = '';
    ctrl.appendChild(
      sel('Variante', ['ermos', 'noite'], estado.variante, (v) => {
        estado.variante = v;
        carregar();
      }),
    );
    ctrl.appendChild(
      sel('Câmera', ['desktop', 'mobile'], estado.camera, (v) => {
        estado.camera = v;
        carregar();
      }),
    );
    ctrl.appendChild(
      sel('Formato', ['webp'], estado.fmt, (v) => {
        estado.fmt = v;
        desenhar();
      }),
    );
    Object.keys(man.slots).forEach((s) => {
      const niveis = ['vazio', ...Object.keys(man.slots[s].levels)];
      if (!niveis.includes(escolha[s])) escolha[s] = niveis[niveis.length - 1];
      ctrl.appendChild(
        sel(NOMES[s] || s, niveis, escolha[s], (v) => {
          escolha[s] = v;
          desenhar();
        }),
      );
    });
  }

  function img(file, box, blend, z) {
    const [W, H] = man.size;
    const e = document.createElement('img');
    e.src = `${BASE}/${estado.variante}/${estado.camera}/${file}`;
    e.alt = '';
    Object.assign(e.style, {
      position: 'absolute',
      left: (box[0] / W) * 100 + '%',
      top: (box[1] / H) * 100 + '%',
      width: ((box[2] - box[0]) / W) * 100 + '%',
      height: ((box[3] - box[1]) / H) * 100 + '%',
      mixBlendMode: blend,
      zIndex: z,
    });
    return e;
  }

  function desenhar() {
    const [W, H] = man.size;
    stage.innerHTML = '';
    stage.style.aspectRatio = W + ' / ' + H;
    stage.style.maxWidth = estado.camera === 'mobile' ? '420px' : '100%';
    stage.appendChild(img(man.bg[estado.fmt].file, [0, 0, W, H], 'normal', 0));
    const ativos = Object.keys(escolha)
      .filter(
        (s) =>
          man.slots[s] &&
          escolha[s] !== 'vazio' &&
          man.slots[s].levels[escolha[s]],
      )
      .sort(
        (a, b) => man.slots[b].order_distance - man.slots[a].order_distance,
      );
    let bytes = man.bg[estado.fmt].bytes,
      n = 1;
    ativos.forEach((s) => {
      const L = man.slots[s].levels[escolha[s]];
      if (L.sombra) {
        stage.appendChild(
          img(L.sombra.files[estado.fmt].file, L.sombra.box, 'multiply', 1),
        );
        bytes += L.sombra.files[estado.fmt].bytes;
        n++;
      }
    });
    ativos.forEach((s) => {
      const L = man.slots[s].levels[escolha[s]];
      if (L.luz) {
        stage.appendChild(
          img(L.luz.files[estado.fmt].file, L.luz.box, 'plus-lighter', 2),
        );
        bytes += L.luz.files[estado.fmt].bytes;
        n++;
      }
    });
    ativos.forEach((s, i) => {
      const L = man.slots[s].levels[escolha[s]];
      if (L.sprite) {
        stage.appendChild(
          img(L.sprite.files[estado.fmt].file, L.sprite.box, 'normal', 3 + i),
        );
        bytes += L.sprite.files[estado.fmt].bytes;
        n++;
      }
    });
    info.textContent =
      `${n} imagens, ${(bytes / 1024).toFixed(0)} KB nesta combinação (${estado.fmt.toUpperCase()}, ${W}×${H}). ` +
      `Nenhum render novo: cada troca de nível só troca 3 imagens.`;
  }
  carregar();
})();
