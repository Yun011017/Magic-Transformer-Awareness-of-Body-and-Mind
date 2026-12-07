#!/usr/bin/env python3
"""把 web/ 網頁複製到韌體的 data/ 資料夾，並把較大的檔案 gzip 壓縮。

用法（在 repo 根目錄）：
    python tools/build_web_data.py

之後在 Arduino IDE 用「Upload LittleFS to Pico/ESP8266/ESP32」把 data/ 上傳到 ESP32。
ESPAsyncWebServer 看到 xxx.js.gz 會自動送出壓縮版本，瀏覽器會自己解壓。
"""
import gzip
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "web"
DST = ROOT / "firmware" / "magic_transformer" / "data"
GZIP_EXT = {".js", ".css", ".glb", ".json", ".svg"}
SKIP = {"README.md", "THREE_LICENSE.txt"}


def main():
    if DST.exists():
        shutil.rmtree(DST)
    total = 0
    for f in sorted(SRC.rglob("*")):
        if f.is_dir() or f.name in SKIP or f.name.startswith("."):
            continue
        rel = f.relative_to(SRC)
        out = DST / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        if f.suffix in GZIP_EXT:
            out = out.with_name(out.name + ".gz")
            with open(f, "rb") as src, open(out, "wb") as raw:
                with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
                    shutil.copyfileobj(src, gz)
        else:
            shutil.copy2(f, out)
        size = out.stat().st_size
        total += size
        print(f"{str(out.relative_to(DST)):55s} {size / 1024:8.1f} KB")
    print(f"{'合計':53s} {total / 1024:8.1f} KB（LittleFS 分割區約 1.5 MB）")


if __name__ == "__main__":
    main()
