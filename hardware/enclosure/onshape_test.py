"""
Onshape 匯入測試檔：找出底殼為什麼在 Onshape 會被標成有錯。
執行：  python onshape_test.py
輸出 onshape_test/bs_test_{VERSION}.step，一個檔裡排了兩排零件：

前排：完整底殼，只有「外殼本體」的做法不同（其他特徵全部一樣）
  1_revolve   剖面旋轉（v7 正式版用這個）
  2_flipped   照上蓋的做法做好再翻過來（上蓋匯入沒問題）
  3_chamfer   底部改成 1.5 mm 倒角
  4_plain     底部不倒圓角
  5_fillet    v6 以前的做法（對照組，預期是紅的）
後排：只有外殼本體，同樣五種做法

匯入後看哪幾個不是紅字。只要有一個完整底殼不紅，就可以直接用那一個。
"""
import os
import cadquery as cq
import enclosure as E

BASES = ["revolve", "flipped", "chamfer", "plain", "fillet"]
OUT = os.path.join(E.HERE, "onshape_test")

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    asm = cq.Assembly()
    for i, b in enumerate(BASES):
        full = E.bottom_shell("H", base=b)
        body = E.bottom_shell("A", base=b)
        print(b, "full faces", len(full.val().Faces()), full.val().isValid(),
              "body valid", body.val().isValid())
        asm.add(full.translate((i * 110, 0, 0)), name=f"{i + 1}_{b}", color=cq.Color("gray"))
        asm.add(body.translate((i * 110, 120, 0)), name=f"{i + 1}_{b}_body", color=cq.Color("gray"))
    asm.save(os.path.join(OUT, f"bs_test_{E.VERSION}.step"))
