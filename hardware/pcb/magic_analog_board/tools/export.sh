#!/usr/bin/env bash
# 產生打樣檔與預覽圖：Gerber＋鑽孔 zip、EasyEDA 匯入用 zip、電路圖 PDF、PCB／電路圖 PNG
# 需要 KiCad 7 kicad-cli、pdftoppm（poppler-utils）、python3 cairosvg
set -e
T=$(cd "$(dirname "$0")" && pwd); B="$T/.."; W=$(mktemp -d); N=magic_analog_board
cd "$B"
mkdir -p "$W/gerber"
kicad-cli pcb export gerbers --layers F.Cu,B.Cu,F.Mask,B.Mask,F.SilkS,B.SilkS,Edge.Cuts -o "$W/gerber/" $N.kicad_pcb
kicad-cli pcb export drill --format excellon -o "$W/gerber/" $N.kicad_pcb
rm -f fabrication/${N}_gerber.zip fabrication/${N}_kicad_for_easyeda.zip
(cd "$W/gerber" && zip -q -X "$B/fabrication/${N}_gerber.zip" *)
zip -q -X fabrication/${N}_kicad_for_easyeda.zip $N.kicad_pro $N.kicad_sch $N.kicad_pcb
kicad-cli sch export pdf -o ${N}_schematic.pdf $N.kicad_sch
pdftoppm -r 100 -png -singlefile ${N}_schematic.pdf images/schematic
kicad-cli pcb export svg --layers F.Cu,F.SilkS,Edge.Cuts --page-size-mode 2 --exclude-drawing-sheet -o "$W/top.svg" $N.kicad_pcb
kicad-cli pcb export svg --layers B.Cu,B.SilkS,Edge.Cuts --mirror --page-size-mode 2 --exclude-drawing-sheet -o "$W/bottom.svg" $N.kicad_pcb
python3 -c "
import cairosvg,sys
for n in ('top','bottom'): cairosvg.svg2png(url=sys.argv[1]+'/'+n+'.svg',write_to='images/pcb_'+n+'.png',output_width=1400,background_color='white')" "$W"
python3 "$T/dim_drawing.py" $N.kicad_pcb images/dimensions.png
ls -la fabrication images
