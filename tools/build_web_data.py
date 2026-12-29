#!/usr/bin/env python3
"""把 web/ 網頁複製到韌體的 data/ 資料夾，並把較大的檔案 gzip 壓縮。

用法（在 repo 根目錄）：
    python tools/build_web_data.py

之後在 Arduino IDE 用「Upload LittleFS to Pico/ESP8266/ESP32」把 data/ 上傳到 ESP32。
ESPAsyncWebServer 看到 xxx.js.gz 會自動送出壓縮版本，瀏覽器會自己解壓。

ESP32 只放得下約 1.4 MB，所以：
  - 只放主頁（index.html）和角色頁（pets.html）用到的檔案；3D 列印平台、低多邊形試做頁留在 GitHub Pages
  - 太大的背景圖會縮小再放進 data/（web/ 的原圖不變），需要 Pillow：pip install pillow
"""
import gzip
import io
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "web"
DST = ROOT / "firmware" / "magic_transformer" / "data"
GZIP_EXT = {".js", ".css", ".glb", ".json", ".svg"}
SKIP = {"README.md", "THREE_LICENSE.txt"}
# 主頁和角色頁沒用到的檔案（相對於 web/，資料夾以 / 結尾）
SKIP_PATHS = (
    "print.html", "print-guide.html", "print.css", "guide.css", "guide/", "js/print/",
    "vendor/manifold/", "vendor/addons/lines/",
    "pets-lowpoly.html", "js/pets/lowpoly/",
    "sound-lab.html", "sound-lab.css", "js/sound/lab.js", "js/sound/screen_view.js", "js/sound/classic.js",   # 聲音試聽室：選版用
    "js/screen_sim.js",          # 主頁「看會動的樣子」：太大，只放公開網頁
    "screen.html", "screen.css", "screen/", "js/screen_page.js",   # 圓形螢幕動作預覽頁也要用到它
)
IMG_LIMIT = 36 * 1024      # 超過這個大小的 JPG 才縮小
IMG_MAX_SIDE = 900         # 縮小後的最長邊（px）
FS_SIZE = 0x160000         # Default 4MB with spiffs 的 LittleFS 分割區
FS_BLOCK = 4096
FS_RESERVE = 64 * 1024     # 留給 /settings.json 和檔案系統本身


def shrink_jpg(path):
    """把大張背景圖縮到 IMG_LIMIT 以內，回傳 JPG 內容。"""
    try:
        from PIL import Image
    except ImportError:
        sys.exit("需要 Pillow 來縮小背景圖，請先執行：pip install pillow")
    img = Image.open(path).convert("RGB")
    img.thumbnail((IMG_MAX_SIDE, IMG_MAX_SIDE), Image.LANCZOS)
    for quality in range(85, 40, -5):
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality, optimize=True, progressive=True)
        if buf.tell() <= IMG_LIMIT:
            break
    return buf.getvalue()


def main():
    if DST.exists():
        shutil.rmtree(DST)
    total = used = 0
    for f in sorted(SRC.rglob("*")):
        if f.is_dir() or f.name in SKIP or f.name.startswith("."):
            continue
        rel = f.relative_to(SRC)
        if rel.as_posix().startswith(SKIP_PATHS):
            continue
        out = DST / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        if f.suffix in GZIP_EXT:
            out = out.with_name(out.name + ".gz")
            with open(f, "rb") as src, open(out, "wb") as raw:
                with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
                    shutil.copyfileobj(src, gz)
        elif f.suffix == ".jpg" and f.stat().st_size > IMG_LIMIT:
            out.write_bytes(shrink_jpg(f))
        else:
            shutil.copy2(f, out)
        size = out.stat().st_size
        total += size
        used += -(-size // FS_BLOCK) * FS_BLOCK  # 每個檔案佔整數個區塊
        print(f"{str(out.relative_to(DST)):55s} {size / 1024:8.1f} KB")
    used += sum(2 * FS_BLOCK for d in DST.rglob("*") if d.is_dir())
    print(f"{'合計':53s} {total / 1024:8.1f} KB（在 LittleFS 約佔 {used // 1024} KB，分割區 {FS_SIZE // 1024} KB）")
    if used > FS_SIZE - FS_RESERVE:
        sys.exit("放不進 ESP32 的 LittleFS：請縮小圖片，或把用不到的檔案加進 SKIP_PATHS")


if __name__ == "__main__":
    main()
