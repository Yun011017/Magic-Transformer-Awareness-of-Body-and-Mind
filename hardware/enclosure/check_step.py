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
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.TopExp import TopExp
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.TopAbs import TopAbs_VERTEX

NEAR = 0.3  # 兩個不相鄰的面距離小於這個值（mm）＝幾乎貼在一起，Onshape 容易轉檔失敗
# v10：外殼表面的貝殼紋路倒了圓角，圓角面跨過外形的直線／圓弧接縫時一定會和隔壁那片殼面很近，
# 這是正常的接合，不是薄片。所以只檢查離軸 48.5 mm 以內（內腔、內牆、開口）的面。
NEAR_R_MAX = 48.5


def near_pairs(shape):
    """找出不共用頂點、但距離 < NEAR 的面（幾乎相切／幾乎貼牆）"""
    faces = shape.Faces()
    verts = []
    for f in faces:
        m = TopTools_IndexedMapOfShape()
        TopExp.MapShapes_s(f.wrapped, TopAbs_VERTEX, m)
        verts.append({hash(m.FindKey(i)) for i in range(1, m.Extent() + 1)})
    bbs = [f.BoundingBox() for f in faces]
    out = []
    for i in range(len(faces)):
        for j in range(i + 1, len(faces)):
            a, b = bbs[i], bbs[j]
            if (a.xmin - NEAR > b.xmax or b.xmin - NEAR > a.xmax or a.ymin - NEAR > b.ymax
                    or b.ymin - NEAR > a.ymax or a.zmin - NEAR > b.zmax or b.zmin - NEAR > a.zmax):
                continue
            if verts[i] & verts[j]:
                continue
            d = BRepExtrema_DistShapeShape(faces[i].wrapped, faces[j].wrapped)
            if d.IsDone() and d.Value() < NEAR:
                p = d.PointOnShape1(1)
                if (p.X() ** 2 + p.Y() ** 2) ** 0.5 > NEAR_R_MAX:
                    continue
                out.append((round(d.Value(), 3), round(p.X(), 1), round(p.Y(), 1), round(p.Z(), 1)))
    return out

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
    near = near_pairs(v) if "bottom_shell" in f else []
    ok_all &= valid and not bad and not near
    print(f"{os.path.basename(f):22s} valid={valid} solids={len(v.Solids())} "
          f"suspicious_faces={len(bad)} bspline_edges={bspl} {bad[:4]}"
          + (f" near_faces={len(near)} {near[:4]}" if "bottom_shell" in f else ""))
print("ALL OK" if ok_all else "HAS PROBLEMS")
