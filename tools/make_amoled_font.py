"""產生圓形 AMOLED 貝貝用的中文字型（firmware/amoled_beibei/beibei_font.h）

螢幕沒有內建中文字，所以把程式裡用到的字先轉成點陣圖存進韌體。
改了 amoled_beibei.ino 裡的台詞，或在 extra_chars.txt 加了字（例如暱稱用字）之後，重新執行一次：

    python3 tools/make_amoled_font.py              # 自動找系統中文字型
    python3 tools/make_amoled_font.py 字型檔.ttf    # 指定字型

需要 Pillow：pip install pillow
"""
import json
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKETCH = os.path.join(ROOT, 'firmware', 'amoled_beibei')
OUT = os.path.join(SKETCH, 'beibei_font.h')
EXTRA = os.path.join(SKETCH, 'extra_chars.txt')
WEB_OUT = os.path.join(ROOT, 'web', 'js', 'screen_glyphs.js')

CANDIDATES = [
    '/System/Library/Fonts/PingFang.ttc',                 # macOS
    '/System/Library/Fonts/STHeiti Medium.ttc',
    '/System/Library/Fonts/Hiragino Sans GB.ttc',
    'C:/Windows/Fonts/msjh.ttc',                          # Windows 微軟正黑體
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',       # Linux
]

# 字型大小（像素）：S 用在對話框與狀態，L 用在大數字，X 用在健康紀錄的心率
SIZES = {'S': 24, 'L': 36, 'X': 72}
ASCII = ''.join(chr(c) for c in range(0x20, 0x7F))
L_CHARS = '0123456789.-'


def find_font():
    if len(sys.argv) > 1:
        return sys.argv[1]
    for p in CANDIDATES:
        if os.path.exists(p):
            return p
    sys.exit('找不到中文字型，請用：python3 tools/make_amoled_font.py 字型檔路徑')


def used_chars():
    text = ''
    for name in os.listdir(SKETCH):
        if name.endswith(('.ino', '.h')) and name != 'beibei_font.h':
            with open(os.path.join(SKETCH, name), encoding='utf-8') as f:
                text += ''.join(re.findall(r'"((?:[^"\\]|\\.)*)"', f.read()))
    if os.path.exists(EXTRA):
        with open(EXTRA, encoding='utf-8') as f:
            text += ''.join(line for line in f if not line.startswith('#'))
    return sorted(set(c for c in text if ord(c) > 0x7F and not c.isspace()) | set(ASCII))


def render(font_path, size, chars):
    font = ImageFont.truetype(font_path, size)
    ascent, descent = font.getmetrics()
    h = ascent + descent
    glyphs = []
    for ch in chars:
        adv = max(1, round(font.getlength(ch)))
        if ch == ' ':
            adv = size // 3
        img = Image.new('L', (adv, h), 0)
        ImageDraw.Draw(img).text((0, 0), ch, font=font, fill=255)
        px = img.load()
        nib = [px[x, y] * 15 // 255 for y in range(h) for x in range(adv)]
        if len(nib) % 2:
            nib.append(0)
        data = bytes((nib[i] << 4) | nib[i + 1] for i in range(0, len(nib), 2))
        glyphs.append((ord(ch), adv, data))
    return h, glyphs


def main():
    font_path = find_font()
    chars = used_chars()
    out = ['// 自動產生，請勿手動修改：python3 tools/make_amoled_font.py',
           f'// 字型來源：{os.path.basename(font_path)}，共 {len(chars)} 字',
           '#pragma once', '#include <stdint.h>', '',
           'struct BbGlyph { uint32_t cp; uint8_t adv; uint32_t off; };',
           'struct BbFont { uint8_t h; uint16_t n; const BbGlyph *glyphs; const uint8_t *data; };', '']
    for name, size in SIZES.items():
        h, glyphs = render(font_path, size, chars if name == 'S' else sorted(set(L_CHARS + ' ')))
        blob, table, off = bytearray(), [], 0
        for cp, adv, data in glyphs:
            table.append(f'  {{0x{cp:X}, {adv}, {off}}},')
            blob += data
            off += len(data)
        out.append(f'static const BbGlyph BB_GLYPHS_{name}[] = {{')
        out += table
        out.append('};')
        out.append(f'static const uint8_t BB_DATA_{name}[] = {{')
        for i in range(0, len(blob), 24):
            out.append('  ' + ','.join(str(b) for b in blob[i:i + 24]) + ',')
        out.append('};')
        out.append(f'static const BbFont BB_FONT_{name} = {{{h}, {len(glyphs)}, BB_GLYPHS_{name}, BB_DATA_{name}}};')
        out.append('')
        print(f'字型 {name}：{size}px，高 {h}，{len(glyphs)} 字，{len(blob) / 1024:.1f} KB')
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out))
    print('已寫入', OUT)
    # 給網頁檢查暱稱用：螢幕上有哪些字
    glyphs = ''.join(c for c in chars if ord(c) > 0x7F)
    with open(WEB_OUT, 'w', encoding='utf-8') as f:
        f.write('// 自動產生，請勿手動修改：python3 tools/make_amoled_font.py\n')
        f.write('// 圓形螢幕字型裡有的中文字（英數字一定有），網頁用來檢查暱稱\n')
        f.write('export const SCREEN_GLYPHS = ' + json.dumps(glyphs, ensure_ascii=False) + ';\n')
    print('已寫入', WEB_OUT)


if __name__ == '__main__':
    main()
