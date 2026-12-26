"""把網頁上九隻角色的台詞（web/js/pets/data.js）轉成圓形螢幕用的 firmware/amoled_beibei/pet_lines.h

網頁改了台詞之後執行，再重新產生字型：

    python3 tools/make_pet_lines.py
    python3 tools/make_amoled_font.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'web', 'js', 'pets', 'data.js')
OUT = os.path.join(ROOT, 'firmware', 'amoled_beibei', 'pet_lines.h')
MOODS = {'calm': 3, 'alert': 3, 'happy': 3, 'comfort': 3, 'sleep': 1, 'poke': 3}  # 順序同 PetLines


def main():
    with open(SRC, encoding='utf-8') as f:
        text = f.read()
    pets = re.findall(r"\bid: '(\w+)', no: '\d+', name: '([^']+)'.*?lines: \{(.*?)\n    \}", text, re.S)
    out = ['// 自動產生，請勿手動修改：python3 tools/make_pet_lines.py',
           '// 同步角色的台詞，來源是 web/js/pets/data.js，順序和網頁的 PETS 相同',
           '#pragma once', '',
           'struct PetLines { const char *' + ', *'.join(f'{m}[{n}]' for m, n in MOODS.items()) + '; };',
           'const PetLines PET_LINES[] = {']
    for pid, name, body in pets:
        out.append(f'  {{  // {pid} {name}')
        for mood, n in MOODS.items():
            found = re.search(rf"\b{mood}: \[(.*?)\]", body, re.S)
            lines = re.findall(r"'([^']*)'", found.group(1)) if found else []
            if len(lines) != n:
                sys.exit(f'{name} 的 {mood} 應該有 {n} 句，找到 {len(lines)} 句')
            out.append('    {' + ', '.join(f'"{s}"' for s in lines) + '},')
        out.append('  },')
    out += ['};', 'const int PET_COUNT = sizeof(PET_LINES) / sizeof(PET_LINES[0]);', '']
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out))
    print(f'已寫入 {OUT}（{len(pets)} 隻角色）')


if __name__ == '__main__':
    main()
