"""
檢查 step/*.step 能不能乾淨地匯入其他 CAD（Onshape、Fusion）。
執行：  python check_step.py
每個檔案印出：OCC 幾何檢查是否通過、實體數量、可疑的極小／極細面數量（應該是 0）。
極小面（< 0.5 mm²）或極細面（寬 < 0.2 mm）通常是兩個形狀幾乎相切、或 fillet 留下的細條，
Onshape 匯入時會把整個零件標成有問題。
"""
import glob
import os
import cadquery as cq
from OCP.BRepCheck import BRepCheck_Analyzer

HERE = os.path.dirname(os.path.abspath(__file__))
ok_all = True
for f in sorted(glob.glob(os.path.join(HERE, "step", "*.step"))):
    shp = cq.importers.importStep(f)
    v = cq.Compound.makeCompound(shp.vals())
    valid = BRepCheck_Analyzer(v.wrapped).IsValid()
    bad = []
    for face in v.Faces():
        bb = face.BoundingBox()
        dims = sorted([bb.xlen, bb.ylen, bb.zlen])
        if face.Area() < 0.5 or dims[1] < 0.2:
            c = face.Center()
            bad.append((round(face.Area(), 3), round(c.x, 1), round(c.y, 1), round(c.z, 1)))
    bspl = sum(1 for e in v.Edges() if e.geomType() == "BSPLINE")
    ok_all &= valid and not bad
    print(f"{os.path.basename(f):22s} valid={valid} solids={len(v.Solids())} "
          f"suspicious_faces={len(bad)} bspline_edges={bspl} {bad[:4]}")
print("ALL OK" if ok_all else "HAS PROBLEMS")
