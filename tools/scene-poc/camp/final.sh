#!/usr/bin/env bash
# Regeneração final: lote completo, incremento (horta + serraria v2), mudança de ambiente, personagem, detalhes.
set -e
R=D:/Projetos/LMUP-poc; O=$R/out/v4; cd $R
T0=$(date +%s)
rm -rf $O/lote $O/incremento $O/ambiente2
s=$(date +%s); python tools/camp/pipeline.py "$R/scenes/camp.json" "$O/lote" > $O/lote.log 2>&1; echo "lote $(( $(date +%s)-s ))s"
I=$O/incremento; mkdir -p $I; cp -r $O/lote/raw/ermos/desktop $I/raw
s=$(date +%s); tools/run-blender.sh tools/camp/build_camp.py "$R/scenes/camp-incremento.json" ermos desktop layers "$I/raw" vagas=horta:n1 > $I/horta.log 2>&1; echo "horta $(( $(date +%s)-s ))s"
python tools/camp/compose.py compare $I/raw/bg.png $O/lote/raw/ermos/desktop/bg.png > $I/bg-igual.json
s=$(date +%s); tools/run-blender.sh tools/camp/build_camp.py "$R/scenes/camp-incremento.json" ermos desktop layers "$I/raw" vagas=serraria:n2 bg=0 > $I/serraria.log 2>&1; echo "serraria-v2 $(( $(date +%s)-s ))s"
s=$(date +%s); python tools/camp/compose.py extract $I/raw $I/camadas > /dev/null; echo "extracao $(( $(date +%s)-s ))s"
python tools/camp/compose.py combine $I/camadas armazem:n2,caca:n2,serraria:n2,pedreira:n2,caseiro:falando,horta:n1 $I/composto-com-horta.png
s=$(date +%s); tools/run-blender.sh tools/camp/build_camp.py "$R/scenes/camp-incremento.json" ermos desktop full "$I/integral-com-horta.png" estados=armazem:n2,caca:n2,serraria:n2,pedreira:n2,caseiro:falando,horta:n1 > $I/int.log 2>&1; echo "integral-horta $(( $(date +%s)-s ))s"
python tools/camp/compose.py compare $I/composto-com-horta.png $I/integral-com-horta.png $I/desvio-com-horta.png > $I/desvio-com-horta.json
s=$(date +%s); python tools/camp/pipeline.py "$R/scenes/camp-ambiente2.json" "$O/ambiente2" variantes=ermos cameras=desktop so_camadas=1 > $O/ambiente2.log 2>&1; echo "ambiente2 $(( $(date +%s)-s ))s"
python tools/camp/compose.py combine $O/ambiente2/camadas/ermos/desktop armazem:n2,caca:n1,serraria:obra,pedreira:n2,caseiro:parado $O/ambiente2/composto-A.png
rm -f $O/personagem/*.png
s=$(date +%s); tools/run-blender.sh tools/camp/char_sheet.py "$R/scenes/camp.json" ermos "$O/personagem" "$R/scenes/caseiro-poses.json" samples=64 > $O/personagem.log 2>&1; cp $O/personagem/tempos-personagem.json $O/personagem/tempos-dia.json; echo "personagem $(( $(date +%s)-s ))s"
s=$(date +%s); tools/run-blender.sh tools/camp/char_sheet.py "$R/scenes/camp.json" noite "$O/personagem" "$R/scenes/caseiro-poses-noite.json" samples=64 > $O/personagem-noite.log 2>&1; cp $O/personagem/tempos-personagem.json $O/personagem/tempos-noite.json; echo "personagem-noite $(( $(date +%s)-s ))s"
for v in ermos noite; do s=$(date +%s); tools/run-blender.sh tools/camp/build_camp.py "$R/scenes/camp.json" $v detalhe full "$O/detalhe-$v.png" estados=armazem:n2,caca:n2,serraria:n2,pedreira:n2,caseiro:na-serraria > $O/detalhe-$v.log 2>&1; echo "detalhe-$v $(( $(date +%s)-s ))s"; done
echo "TOTAL $(( $(date +%s)-T0 ))s"
