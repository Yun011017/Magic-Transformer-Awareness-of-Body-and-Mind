"""
Onshape 匯入測試檔：找出底殼哪一組特徵讓 Onshape 轉檔出錯。
執行：  python onshape_test.py
輸出到 onshape_test/：
  bs_test_{VERSION}.step         一個檔裡有 8 個零件 A…H，每個比前一個多一組特徵，排成一排
                                 匯入後看「第一個變紅的字母」就知道是哪一組特徵出問題
  bottom_shell_{VERSION}_ap203.step      同一個完整底殼，用 AP203 格式輸出
  bottom_shell_{VERSION}_nopcurve.step   同一個完整底殼，不寫曲面上的參數曲線（等同 FreeCAD 的 write surface curve 關掉）
"""
import os
import cadquery as cq
from OCP.STEPControl import STEPControl_Writer, STEPControl_AsIs
from OCP.Interface import Interface_Static
import enclosure as E

STAGES = {
    "A": "A_shell",
    "B": "B_posts_ribs",
    "C": "C_wall_holes",
    "D": "D_wire_clips",
    "E": "E_deck_posts",
    "F": "F_hinge",
    "G": "G_latch_thumb",
    "H": "H_full",
}
OUT = os.path.join(E.HERE, "onshape_test")


def write_step(shape, path, schema="AP214CD", pcurves=True):
    Interface_Static.SetCVal_s("write.step.schema", schema)
    w = STEPControl_Writer()
    Interface_Static.SetIVal_s("write.surfacecurve.mode", 1 if pcurves else 0)
    Interface_Static.SetIVal_s("write.precision.mode", 0)
    Interface_Static.SetCVal_s("xstep.cascade.unit", "MM")
    Interface_Static.SetCVal_s("write.step.unit", "MM")
    w.Transfer(shape.wrapped, STEPControl_AsIs)
    assert w.Write(path) == 1, path
    Interface_Static.SetCVal_s("write.step.schema", "AP214CD")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    asm = cq.Assembly()
    for i, (st, name) in enumerate(STAGES.items()):
        s = E.bottom_shell(st).translate((i * 110, 0, 0))
        asm.add(s, name=name, color=cq.Color("gray"))
        print(st, "faces", len(s.val().Faces()), "valid", s.val().isValid())
    asm.save(os.path.join(OUT, f"bs_test_{E.VERSION}.step"))
    full = E.bottom_shell().val()
    write_step(full, os.path.join(OUT, f"bottom_shell_{E.VERSION}_ap203.step"), schema="AP203")
    write_step(full, os.path.join(OUT, f"bottom_shell_{E.VERSION}_nopcurve.step"), pcurves=False)
