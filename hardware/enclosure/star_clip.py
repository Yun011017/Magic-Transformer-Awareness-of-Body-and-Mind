"""
上蓋把手的立體星星：背面的凹槽直接套進上蓋前面的開蓋把手（楔形小舌頭），往裡推就卡緊，拉出來就拿下。
凹槽是用上蓋和底殼的模型（外擴 0.25 mm）直接挖出來的，所以和把手、殼面都不會撞到。
執行：python star_clip.py → stl/star_clip.stl（已經擺成列印方向：背面朝下、星星正面朝上）
"""
import math, os
import cadquery as cq
from OCP.gp import gp_GTrsf, gp_Mat
from OCP.BRepBuilderAPI import BRepBuilderAPI_GTransform
import enclosure as E

HERE = os.path.dirname(os.path.abspath(__file__))
R_OUT, R_IN_ = 17.5, 8.4      # 星星外接圓 / 內凹半徑（角尖圓角後實際約 27 mm 寬）
TIP_FILLET = 2.0              # 角尖圓角（圓潤一點）
BACK_R = 57.3                 # 星星背面的半徑位置（把手從 r 56 長到 r 61）
SLAB = 5.4                    # 背面到正面平台的厚度（要包住把手前端 r 61 再留 1.7）
PUFF = [(SLAB, 1.0), (SLAB + 1.6, 0.86), (SLAB + 2.8, 0.62), (SLAB + 3.5, 0.32)]
ZC = E.Z_SPLIT + 2.0          # 星星中心高度（把手中間）
GAP = 0.25                    # 和把手、殼面的間隙


def star_pts(R, r, scale=1.0, n=5):
    pts = []
    for i in range(2 * n):
        rr = (R if i % 2 == 0 else r) * scale
        a = math.radians(90 + i * 180 / n)
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    return pts


def star_wire(x, scale):
    """在 x = 常數 的平面畫圓角星星（y 左右、z 上下）"""
    pts = [cq.Vector(x, py, ZC + pz) for py, pz in star_pts(R_OUT, R_IN_, scale)]
    w = cq.Wire.makePolygon(pts, close=True)
    return w.fillet2D(TIP_FILLET * scale, w.Vertices())


def xy_scale(wp, k, dz=0.0):
    m = gp_GTrsf()
    m.SetVectorialPart(gp_Mat(k, 0, 0, 0, k, 0, 0, 0, 1))
    sh = BRepBuilderAPI_GTransform(wp.val().wrapped, m, True).Shape()
    return cq.Workplane("XY").add(cq.Shape.cast(sh)).translate((0, 0, dz))


def star_clip():
    w0 = star_wire(BACK_R, 1.0)
    body = cq.Workplane("XY").add(cq.Solid.extrudeLinear(cq.Face.makeFromWires(w0), cq.Vector(SLAB, 0, 0)))
    wires = [star_wire(BACK_R + w, s) for w, s in PUFF]
    puff = cq.Solid.makeLoft(wires, False)
    tipf = cq.Face.makeFromWires(wires[-1])
    body = body.union(cq.Workplane("XY").add(puff)).union(
        cq.Workplane("XY").add(cq.Solid.makeLoft([wires[-1], star_wire(BACK_R + PUFF[-1][0] + 0.01, PUFF[-1][1])], True)))
    lid, shell = E.top_lid(), E.bottom_shell()
    k = 1 + GAP / BACK_R
    for dz in (-GAP, 0, GAP):
        body = body.cut(xy_scale(lid, k, dz)).cut(xy_scale(shell, k, dz))
    return body


if __name__ == "__main__":
    b = star_clip()
    v = b.val()
    print("star valid", v.isValid(), "solids", len(b.solids().vals()), "vol", round(v.Volume(), 1))
    cq.exporters.export(b, os.path.join(HERE, "step", "star_clip.step"))
    p = b.rotate((0, 0, 0), (0, 1, 0), -90)          # 背面（-x）朝下
    bb = p.val().BoundingBox()
    p = p.translate((-(bb.xmin + bb.xmax) / 2, -(bb.ymin + bb.ymax) / 2, -bb.zmin))
    cq.exporters.export(p, os.path.join(HERE, "stl", "star_clip.stl"), tolerance=0.02, angularTolerance=0.15)
    bb = p.val().BoundingBox()
    print("bbox", [round(x, 1) for x in (bb.xlen, bb.ylen, bb.zlen)])
