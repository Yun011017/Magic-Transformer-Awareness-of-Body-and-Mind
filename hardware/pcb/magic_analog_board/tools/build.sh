#!/usr/bin/env bash
# 從 design.py 重新產生電路圖與 PCB（需要 KiCad 7 的 kicad-cli 與 pcbnew Python、Java、Freerouting）
# 用法：FREEROUTING_JAR=/path/freerouting-1.9.0.jar bash tools/build.sh
set -e
T=$(cd "$(dirname "$0")" && pwd); B="$T/.."; W=$(mktemp -d)
cd "$B"
python3 "$T/gen_sch.py" magic_analog_board.kicad_sch
kicad-cli sch export netlist --format kicadxml -o "$W/net.xml" magic_analog_board.kicad_sch
python3 "$T/check.py" "$W/net.xml"
python3 "$T/gen_pcb.py" magic_analog_board.kicad_pcb magic_analog_board.kicad_sch.uuids.json
python3 -c "import pcbnew;b=pcbnew.LoadBoard('magic_analog_board.kicad_pcb');pcbnew.ExportSpecctraDSN(b,'$W/board.dsn')"
# Freerouting 偶爾會卡住：每次最多 7 分鐘（-oit 2：最佳化改善少於 2% 就停），最多試 3 次
for try in 1 2 3; do
  rm -f "$W/board.ses"
  (cd "$W" && timeout 420 xvfb-run -a java -jar "$FREEROUTING_JAR" -de board.dsn -do board.ses -mp 20 -dct 0 -oit 2 2>&1 | grep -E "completed|ERROR" | grep -v VersionChecker) || true
  [ -s "$W/board.ses" ] && break
done
python3 "$T/ses_import.py" magic_analog_board.kicad_pcb "$W/board.ses" "$W/drc.rpt"
grep -E "^\*\*" "$W/drc.rpt"
# GND 縫合過孔＋用 KiCad 10 檢查熱焊盤（需要 Docker；沒有的話跳過，請自己在 KiCad 10 跑 DRC）
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then bash "$T/fix_k10.sh"; else python3 "$T/stitch.py" magic_analog_board.kicad_pcb; echo "沒有 Docker：已加縫合過孔，但沒用 KiCad 10 檢查"; fi
