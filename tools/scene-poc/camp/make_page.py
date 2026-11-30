"""Gera out/v4/avaliacao/index.html a partir dos dados medidos (relatorio.json, inventario.json, incremento.json,
tempos do personagem) e das pranchas. Os textos de análise ficam em analise.json (escritos à parte), para que a
página nunca invente número: todo número vem de um arquivo de medição.
Uso: python make_page.py <out/v4>"""
import sys, os, json, html

V4 = sys.argv[1]
av = os.path.join(V4, 'avaliacao')
rel = json.load(open(os.path.join(V4, 'lote', 'relatorio.json'), encoding='utf-8'))
inv = json.load(open(os.path.join(V4, 'inventario.json'), encoding='utf-8'))
inc = json.load(open(os.path.join(V4, 'incremento.json'), encoding='utf-8')) if os.path.exists(os.path.join(V4, 'incremento.json')) else {}
an = json.load(open(os.path.join(av, 'analise.json'), encoding='utf-8'))
pr = json.load(open(os.path.join(av, 'pranchas.json'), encoding='utf-8'))
pt = json.load(open(os.path.join(V4, 'personagem', 'tempos-personagem.json'), encoding='utf-8'))
e = html.escape


def kb(b): return f'{b / 1024:,.0f} KB'.replace(',', '.')
def mb(b): return f'{b / 1048576:,.1f} MB'.replace('.', ',')
def num(x, d=2): return f'{x:.{d}f}'.replace('.', ',')


def fig(src, cap, cls=''):
    return f'<figure class="{cls}"><a href="{src}" target="_blank"><img src="{src}" alt="{e(cap)}" loading="lazy"></a><figcaption>{cap}</figcaption></figure>'


rows = []
for ex in rel['execucoes']:
    for n, c in ex.get('comparacoes', {}).items():
        p, w, wp = c['png_vs_integral'], c['webp_vs_integral_webp'], c['webp_vs_integral_png']
        rows.append(f"<tr><td>{ex['variante']}</td><td>{ex['camera']}</td><td>{n}</td><td>{num(p['pct_over_thr'])}%</td><td>{num(p['mean_abs'])}</td>"
                    f"<td>{num(p['p99'], 0)}</td><td>{num(w['pct_over_thr'])}%</td><td>{num(w['mean_abs'])}</td><td>{num(c['integral_s'], 0)} s</td><td>{num(c['composicao_s'])} s</td></tr>")
comp_table = ''.join(rows)
camrows = ''.join(f"<tr><td>{x['variante']}</td><td>{x['camera']}</td><td>{num(x['camadas_s'], 0)} s</td><td>{x['camadas']['arquivos_por_formato']}</td>"
                  f"<td>{mb(x['camadas']['bytes']['png'])}</td><td>{kb(x['camadas']['bytes']['webp'])}</td><td>{kb(x['camadas']['bg_bytes']['webp'])}</td>"
                  f"<td>{num(x['webp_fundo_vs_png']['mean_abs'])}</td></tr>" for x in rel['execucoes'])
invrows = ''.join(f"<tr><td>{e(r['pacote'])}</td><td>{e(r.get('autor', ''))}</td><td>{e(r.get('licenca', ''))}"
                  f"{' ✔' if r.get('licenca_confere') else ''}</td><td>{('<a href=\"' + e(r['origem']) + '\">origem</a>') if r.get('origem') else ''}</td>"
                  f"<td>{mb(r['zip_bytes']) if r.get('zip_bytes') else '—'}</td><td>{len(r.get('usados', []))}</td>"
                  f"<td class=small>{e(', '.join(r.get('usados', [])))}</td></tr>" for r in inv)
increm = ''.join(f"<tr><td>{e(k)}</td><td>{e(str(v))}</td></tr>" for k, v in inc.items())
poses = sorted(f for f in os.listdir(os.path.join(V4, 'personagem')) if f.endswith('.png') and not f.endswith('-alpha.png') and not f.startswith('teste'))
pose_figs = ''.join(fig(f'../personagem/{f}', f[:-4].split('-', 1)[1].replace('-', ' '), 'pose') for f in poses)
alpha = sorted(f for f in os.listdir(os.path.join(V4, 'personagem')) if f.endswith('-alpha.png'))
alpha_figs = ''.join(fig(f'../personagem/{f}', f[:-10].split('-', 1)[1].replace('-', ' ') + ' (fundo transparente)', 'pose alpha') for f in alpha)
sections = an['secoes']


def sec(k):
    s = sections[k]
    body = s['html']
    import re
    body = re.sub(r'\{\{FIG:([\w-]+)\|([^}]+)\}\}', lambda m: fig('img/' + pr[m.group(1)], m.group(2)) if m.group(1) in pr else f'<p class=small>[falta a prancha {m.group(1)}]</p>', body)
    body = body.replace('{{TABELA_COMP}}', comp_table).replace('{{TABELA_CAMADAS}}', camrows).replace('{{TABELA_INV}}', invrows)
    body = body.replace('{{TABELA_INC}}', increm).replace('{{POSES}}', pose_figs).replace('{{POSES_ALPHA}}', alpha_figs)
    body = body.replace('{{T_PERSONAGEM}}', e(json.dumps(pt, ensure_ascii=False)))
    return f'<section id="{k}"><h2>{e(s["titulo"])}</h2>{body}</section>'


nav = ''.join(f'<a href="#{k}">{e(v["titulo"])}</a>' for k, v in sections.items())
page = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prova 3D→2D: escala</title><style>
:root{{--bg:#16130f;--fg:#ece3d3;--mut:#a89c88;--ac:#e6b25a;--ln:#3a3227;--card:#1f1a14}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,Segoe UI,sans-serif}}
header{{padding:28px 16px 8px;max-width:1240px;margin:auto}}h1{{font-size:28px;margin:0 0 6px}}header p{{color:var(--mut);margin:0}}
nav{{position:sticky;top:0;background:#16130fee;border-bottom:1px solid var(--ln);padding:8px 16px;display:flex;gap:14px;overflow-x:auto;z-index:20}}
nav a{{color:var(--ac);text-decoration:none;white-space:nowrap;font-size:14px}}main{{max-width:1240px;margin:auto;padding:0 16px 80px}}
section{{border-bottom:1px solid var(--ln);padding:28px 0}}h2{{font-size:22px;margin:0 0 12px}}h3{{font-size:17px;margin:18px 0 8px}}
figure{{margin:12px 0}}figure img{{width:100%;height:auto;display:block;border-radius:6px;background:#000}}figcaption{{color:var(--mut);font-size:14px;margin-top:4px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}}.grid2{{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px}}
.alpha img{{background:repeating-conic-gradient(#555 0 25%,#777 0 50%) 50%/20px 20px}}
table{{border-collapse:collapse;width:100%;font-size:14px;margin:8px 0}}th,td{{border-bottom:1px solid var(--ln);padding:5px 6px;text-align:left;vertical-align:top}}
th{{color:var(--mut);font-weight:600}}.tw{{overflow-x:auto}}.small{{font-size:12px;color:var(--mut)}}.tag{{display:inline-block;padding:1px 7px;border-radius:9px;font-size:12px;margin-right:4px}}
.fato{{background:#2b4a2b}}.subj{{background:#4a3b22}}.hip{{background:#2b3a4a}}.card{{background:var(--card);border:1px solid var(--ln);border-radius:8px;padding:14px 16px;margin:12px 0}}
#compositor .controles{{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0}}#compositor select{{background:#2a231b;color:var(--fg);border:1px solid var(--ln);border-radius:4px;padding:3px}}
#compositor .palco{{position:relative;width:100%;isolation:isolate;overflow:hidden;border-radius:6px;background:#000;margin:auto}}#compositor .info{{color:var(--mut);font-size:14px}}
@media (max-width:600px){{.grid2{{grid-template-columns:1fr}}}}
</style></head><body><header><h1>{e(an['titulo'])}</h1><p>{an['subtitulo']}</p></header><nav>{nav}</nav><main>
{''.join(sec(k) for k in sections)}
</main><script src="compositor.js"></script></body></html>"""
open(os.path.join(av, 'index.html'), 'w', encoding='utf-8').write(page)
print('ok', len(page))
