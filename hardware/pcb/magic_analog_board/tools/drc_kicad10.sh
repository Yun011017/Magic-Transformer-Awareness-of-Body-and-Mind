#!/usr/bin/env bash
# 用 KiCad 10（Docker 映像 kicad/kicad:10.0）重新鋪銅後跑 DRC，報告存到 $2（預設 /tmp/drc10.rpt）
# 需要 Docker。KiCad 10 鋪銅結果和 KiCad 7 不同，下單前以這個結果為準。
set -e
B=$(cd "$(dirname "$0")/.." && pwd); OUT=${2:-/tmp/drc10.rpt}; W=$(mktemp -d); N=magic_analog_board
cp "$B/$N.kicad_pcb" "$B/$N.kicad_pro" "$W/"; chmod -R 777 "$W"
docker run --rm -v "$W":/w -w /w kicad/kicad:10.0 kicad-cli pcb drc --refill-zones --format report -o drc.rpt $N.kicad_pcb >/dev/null
cp "$W/drc.rpt" "$OUT"
grep "^\[" "$OUT" | grep -v lib_footprint_mismatch | sed 's/(.*//' | sort | uniq -c
grep -E "^\*\*|Found" "$OUT" | head -4
