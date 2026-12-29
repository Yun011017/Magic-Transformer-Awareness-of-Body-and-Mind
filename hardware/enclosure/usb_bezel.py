"""
ESP32（SuperMini）USB-C 孔的外貼修飾片：蓋住修大的孔，中間只留 Type-C 線插孔。
背面照底殼外面的波浪曲面做（同一個 shell_outer()），貼上去會服貼。
執行：python usb_bezel.py  → stl/usb_bezel.stl、step/usb_bezel.step
位置和插孔尺寸改下面的參數就好（等實測）。
"""
import math
import os
import cadquery as cq
from OCP.gp import gp_GTrsf, gp_Mat
from OCP.BRepBuilderAPI import BRepBuilderAPI_GTransform
import enclosure as E

HERE = os.path.dirname(os.path.abspath(__file__))

# ---- 參數（實測：修過的大孔 寬 18 × 高 16 mm，Type-C 插頭塑膠殼 寬 12 × 厚 8 mm）----
# 位置照使用者的照片量（大孔 18×16 當比例尺）：
#   Type-C 母座比原本 13×8 孔的中心高約 6.6 mm、往右約 1.3 mm（從外面看），所以才要挖大；
#   母座在大孔中心的上方約 3 mm、右方約 1 mm。
ANG = 90.0 + math.degrees(1.3 / 55.0)   # Type-C 母座中心的角度（從外面看往右 1.3 mm）
ZC = E.USB_SUPERMINI["zc"] + 6.6         # Type-C 母座中心高度（約 z 31.3）
PLUG_W, PLUG_H = 12.8, 8.8   # 插孔：插頭殼 12×8，每邊留 0.4
HOLE_L, HOLE_R = 9.9, 8.1    # 大孔：從母座中心往左 9.9、往右 8.1（共 18）
HOLE_D, HOLE_U = 11.1, 4.9   # 大孔：往下 11.1、往上 4.9（共 16）
MARGIN = 4.0                 # 大孔外圍多蓋 4 mm 才有地方上膠
THICK = 1.2                  # 片厚（6 層 0.2，太薄印不起來也容易斷）
CORNER = 4.0                 # 外框圓角
R_SURF = 55.0                # 那一段殼面的大約半徑（換算角度用）


def radial_scale(wp, k):
    m = gp_GTrsf()
    m.SetVectorialPart(gp_Mat(k, 0, 0, 0, k, 0, 0, 0, 1))
    sh = BRepBuilderAPI_GTransform(wp.val().wrapped, m, True).Shape()
    return cq.Workplane("XY").add(cq.Shape.cast(sh))


def frame(ang, w, h, zc, r0=40.0, r1=75.0, fillet=0.0):
    """沿徑向擠出的圓角矩形柱，中心在 (ang, zc)"""
    s = cq.Workplane("YZ").rect(w, h)
    s = (cq.Workplane("YZ").sketch().rect(w, h).vertices().fillet(fillet).finalize() if fillet else s)
    s = s.extrude(r1 - r0).translate((r0, 0, zc))
    return s.rotate((0, 0, 0), (0, 0, 1), ang)


def usb_bezel():
    outer = E.shell_outer()
    r_here = 54.0
    thick_shell = radial_scale(outer, (r_here + THICK) / r_here)
    # 從外面看，右邊 = 角度變大
    w = HOLE_L + HOLE_R + 2 * MARGIN
    h = HOLE_D + HOLE_U + 2 * MARGIN
    ang_plate = ANG + math.degrees((HOLE_R - HOLE_L) / 2 / R_SURF)
    zc_plate = ZC + (HOLE_U - HOLE_D) / 2
    plate = frame(ang_plate, w, h, zc_plate, fillet=CORNER)
    b = thick_shell.intersect(plate).cut(outer)
    b = b.cut(frame(ANG, PLUG_W, PLUG_H, ZC, fillet=2.5))
    return b


if __name__ == "__main__":
    b = usb_bezel()
    v = b.val()
    print("usb_bezel valid", v.isValid(), "solids", len(b.solids().vals()), "vol", round(v.Volume(), 1))
    # 列印方向：照它在殼上的方向直立印（層紋和殼一樣），底邊貼平台，建議加 brim
    bb0 = b.val().BoundingBox()
    p = b.rotate((0, 0, 0), (0, 0, 1), -ANG - 90)
    bb = p.val().BoundingBox()
    p = p.translate((-(bb.xmin + bb.xmax) / 2, -(bb.ymin + bb.ymax) / 2, -bb.zmin))
    bb = p.val().BoundingBox()
    cq.exporters.export(p, os.path.join(HERE, "stl", "usb_bezel.stl"), tolerance=0.02, angularTolerance=0.15)
    cq.exporters.export(b, os.path.join(HERE, "step", "usb_bezel.step"))
    print("bbox", [round(x, 1) for x in (bb.xlen, bb.ylen, bb.zlen)])
