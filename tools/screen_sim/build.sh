#!/bin/bash
# 把 firmware/amoled_beibei 編成網頁用的 web/js/screen_sim.js（主頁「看會動的樣子」跑的就是螢幕那份程式）。
# 改了螢幕韌體之後要重跑一次，網頁預覽才會一樣。
#
# 需要：Emscripten（emcc，3.1.64 試過）、arduino-cli（裝好 esp32 核心和螢幕韌體用到的程式庫；沒有也可以）
# 用法：tools/screen_sim/build.sh
#   ARDUINO_ARGS 可以加 arduino-cli 的參數，例如 --libraries 路徑
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd)
fw="$root/firmware/amoled_beibei"; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

# 解壓縮用的 miniz（ESP32 核心內建，電腦上要另外拿）
if [ ! -f "$here/miniz/miniz.c" ]; then
  mkdir -p "$here/miniz"
  curl -fsSL -o "$tmp/miniz.zip" https://github.com/richgel999/miniz/releases/download/3.0.2/miniz-3.0.2.zip
  unzip -qjo "$tmp/miniz.zip" miniz.c miniz.h -d "$here/miniz"
fi

# .ino → .cpp（Arduino 會自動補函式宣告），再加上「快轉時不畫圖」的開關
# 沒有 arduino-cli 時只補 Arduino.h：螢幕程式的函式都先宣告過，編出來一樣能用（少了宣告時 em++ 會報錯）
cli=${ARDUINO_CLI:-arduino-cli}
preprocess() {
  if command -v "$cli" > /dev/null; then
    "$cli" compile --preprocess ${ARDUINO_ARGS:-} -b "esp32:esp32:esp32s3:FlashSize=8M,PartitionScheme=huge_app,PSRAM=opi,CDCOnBoot=cdc" "$fw"
  else echo '#include <Arduino.h>'; cat "$fw/amoled_beibei.ino"; fi
}
preprocess | grep -v '^#line' | sed 's/^  drawFrame(now);$/  if (!simSkip) drawFrame(now);/' > "$tmp/ino.cpp"
grep -q simSkip "$tmp/ino.cpp"

api=boot,step,rgba,touch,btn,board,frame,data,serial,load,bright,out,skip,move,state,msg,fresh,page
list=_malloc,_free; for f in ${api//,/ }; do list+=",_sim_$f"; done
emcc -O2 -w -c "$here/miniz/miniz.c" -o "$tmp/miniz.o"
em++ -O3 -w -I"$tmp" -I"$here" -I"$here/miniz" -I"$fw" "$here/sim.cpp" "$tmp/miniz.o" -o "$tmp/screen_sim.js" \
  -sWASM=0 -sMODULARIZE -sEXPORT_NAME=makeSim -sINITIAL_MEMORY=25165824 -sSTACK_SIZE=262144 -sENVIRONMENT=web -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=$list -sEXPORTED_RUNTIME_METHODS=ccall,UTF8ToString,HEAPU8
{ echo '// 自動產生，不要直接改：來源是 firmware/amoled_beibei，用 tools/screen_sim/build.sh 重新產生'; cat "$tmp/screen_sim.js"; } > "$root/web/js/screen_sim.js"
ls -l "$root/web/js/screen_sim.js"
