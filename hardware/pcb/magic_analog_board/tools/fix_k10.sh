#!/usr/bin/env bash
# 佈線後：加 GND 縫合過孔，再用 KiCad 10 DRC 找出熱焊盤有問題的 GND 焊盤改成實心，重複到沒有錯誤
set -e
T=$(cd "$(dirname "$0")" && pwd); B="$T/.."; cd "$B"
SOLID=""
for i in 1 2 3 4 5; do
  python3 "$T/stitch.py" magic_analog_board.kicad_pcb $SOLID
  bash "$T/drc_kicad10.sh" x /tmp/drc10.rpt >/dev/null
  NEW=$(grep -A4 starved_thermal /tmp/drc10.rpt | grep -oP 'PTH pad \S+ \[GND\] of \S+' | awk '{print $6"."$3}' | sort -u | tr '\n' ' ')
  [ -z "$NEW" ] && break
  SOLID="$SOLID $NEW"
done
bash "$T/drc_kicad10.sh" x /tmp/drc10.rpt
