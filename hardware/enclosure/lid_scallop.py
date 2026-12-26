"""
試做：完整圓弧＋扇貝紋路的上蓋（只換外表面）。內腔、鉸鏈、螺絲柱、把手、接合處都沿用 enclosure.py。
執行：  python lid_scallop.py          輸出 trial/top_lid_scallop.stl、.step（和 v21 同高）
        python lid_scallop.py puffy    輸出 trial/top_lid_scallop_puffy.stl、.step（圓頂加高 8 mm，更澎）

外表面＝一整片圓弧面（肋條頂端的包絡面），溝從這個面往內刻。
接合處外徑和原本一樣，所以兩款都可以直接換到現有的底殼上。
"""
import math
import os
import sys
import cadquery as cq
import enclosure as E

PUFFY = "puffy" in sys.argv[1:]
H = E.Z_DOME + E.WAVE_A - E.Z_SPLIT   # 接合面到最高點 24.2 mm（和 v21 含波浪的總高相同）
if PUFFY:
    H += 8.0
DOME_N = 2.15 if PUFFY else 2.6                          # 圓弧飽滿度：2 = 橢圓，越大肩膀越飽滿（內部螢幕模組需要的空間決定）
PITCH, CREST0 = E.WAVE_PITCH, E.WAVE_CREST0   # 和底殼波浪對齊
UMBO = E.WAVE_UMBO                    # 肋條放射中心（靠鉸鏈）
DEPTH = 3.4 if PUFFY else 3.0                           # 靠邊緣的溝深
DEPTH_TOP = 2.8 if PUFFY else 1.2                       # 內腔頂角上方（r≈30）的溝深，留牆厚
VALLEY = 0.28                         # 溝底圓滑程度（越小溝越窄、肋條越圓胖）
POLE = (-42.0, 0.0)                   # 曲面網格的極點，放在還沒長出肋條的平滑殼頂
POLE_R = 0.8
NANG, NROW = 480, 90


def dome_z(r):
    q = min(1.0, r / E.R_RIM)
    return E.Z_SPLIT + H * (1 - q ** DOME_N) ** (1 / DOME_N)


def rib_shape(phi):
    """從殼頂看的角度 → 1 = 肋頂、0 = 溝底（底殼 shell_scallop.py 也用同一條，上下才對得起來）"""
    c = abs(math.cos(math.radians((phi - CREST0) * 180.0 / PITCH)))
    return (math.sqrt(c * c + VALLEY ** 2) - VALLEY) / (math.sqrt(1 + VALLEY ** 2) - VALLEY)


def groove(x, y, z):
    """往內刻的深度"""
    dx, dy = x - UMBO[0], y - UMBO[1]
    rho, phi = math.hypot(dx, dy), math.degrees(math.atan2(dy, dx))
    rib = rib_shape(phi)
    r = math.hypot(x, y)
    top = DEPTH_TOP + 0.9 * (1 - E.smoothstep(8.0, 27.0, r))
    depth = top + (DEPTH - top) * E.smoothstep(31.0, 43.0, r)
    depth = min(depth, 0.19 * rho * math.radians(PITCH) * 1.6)           # 靠殼頂肋條窄，溝跟著變淺
    fan = 1 - E.smoothstep(76.0, 90.0, abs(phi))
    rim = E.smoothstep(E.Z_SPLIT + 0.3, E.Z_SPLIT + 4.3, z)              # 接合處收成正圓，和底殼對齊
    return depth * (1 - rib) * fan * rim * E.smoothstep(7.5, 20.0, rho)


def surface_point(x, y, z=None):
    r = math.hypot(x, y)
    z = dome_z(r) if z is None else z
    q, h = r / E.R_RIM, (z - E.Z_SPLIT) / H
    nr, nz = q ** (DOME_N - 1) / E.R_RIM, max(h, 0.0) ** (DOME_N - 1) / H
    L = math.hypot(nr, nz)
    d = groove(x, y, z)
    k = nr / L * d / r if r > 1e-9 else 0.0
    return (x - x * k, y - y * k, z - nz / L * d)


def grid():
    """從 POLE 往外放射、終點落在接合處正圓上的點陣"""
    r0 = math.hypot(*POLE)
    q, h = r0 / E.R_RIM, (dome_z(r0) - E.Z_SPLIT) / H
    slope = -(q ** (DOME_N - 1) / E.R_RIM) / (h ** (DOME_N - 1) / H)     # 極點的切平面 dz/dr
    ux, uy = POLE[0] / r0, POLE[1] / r0
    out = []
    for j in range(NANG):
        t = 2 * math.pi * j / NANG
        c, s = math.cos(t), math.sin(t)
        b = POLE[0] * c + POLE[1] * s
        tmax = -b + math.sqrt(b * b - r0 * r0 + E.R_RIM ** 2)
        # 沿放射線等弧長取點（靠邊緣很陡，用 1−(1−u)² 加密）
        fine = []
        for i in range(601):
            u = i / 600
            d = POLE_R + (tmax - POLE_R) * (1 - (1 - u) ** 2)
            x, y = POLE[0] + d * c, POLE[1] + d * s
            fine.append((x, y, E.Z_SPLIT if i == 600 else dome_z(math.hypot(x, y)), d))
        acc = [0.0]
        for a, b_ in zip(fine, fine[1:]):
            acc.append(acc[-1] + math.dist(a[:3], b_[:3]))
        row, k = [], 0
        for i in range(NROW):
            want = acc[-1] * i / (NROW - 1)
            while k < 599 and acc[k + 1] < want:
                k += 1
            f = min(1.0, max(0.0, (want - acc[k]) / (acc[k + 1] - acc[k])))
            x, y, z, d = (fine[k][m] + f * (fine[k + 1][m] - fine[k][m]) for m in range(4))
            if i == NROW - 1:
                x, y, z = fine[-1][:3]
            p = surface_point(x, y, z)
            plane_z = dome_z(r0) + slope * ((x - POLE[0]) * ux + (y - POLE[1]) * uy)
            w = E.smoothstep(POLE_R, POLE_R + 1.4, d)                    # 極點小圓片是平的，慢慢接回圓弧
            row.append(tuple(a + (b_ - a) * w for a, b_ in zip((x, y, plane_z), p)))
        out.append(row)
    return out


def surface_solid(pts):
    """點陣（NANG 圈向 × 任意列）→ 一片 B-spline 曲面，兩端用平面封起來變實體"""
    from OCP.TColgp import TColgp_Array2OfPnt
    from OCP.gp import gp_Pnt, gp_Pln, gp_Dir, gp_Vec
    from OCP.Geom import Geom_BSplineSurface
    from OCP.TColStd import TColStd_Array1OfReal, TColStd_Array1OfInteger
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_Sewing, BRepBuilderAPI_MakeSolid
    from OCP.TopoDS import TopoDS
    nang, nrow = len(pts), len(pts[0])
    arr = TColgp_Array2OfPnt(1, nang, 1, nrow)
    for j, row in enumerate(pts):
        for i, p in enumerate(row):
            arr.SetValue(j + 1, i + 1, gp_Pnt(*p))
    # 點陣直接當控制點（均勻三次 B-spline）：點很密，和點的誤差只有百分之幾 mm，而且不會像內插那樣在極點附近震盪
    def knots(n, end):
        k, m = TColStd_Array1OfReal(1, n), TColStd_Array1OfInteger(1, n)
        for i in range(1, n + 1):
            k.SetValue(i, float(i - 1))
            m.SetValue(i, end if i in (1, n) else 1)
        return k, m
    uk, um = knots(nang + 1, 1)                                          # 繞一圈：週期
    vk, vm = knots(nrow - 2, 4)                                          # 極點 → 接合處：兩端夾住
    surf = Geom_BSplineSurface(arr, uk, vk, um, vm, 3, 3, True, False)
    face = cq.Face(BRepBuilderAPI_MakeFace(surf, 1e-6).Face())
    faces = [face]
    for e in face.Edges():
        if e.IsClosed():                                                 # 兩端是平面上的圓 → 平的蓋子
            a, b, c = (e.positionAt(t).toPnt() for t in (0.0, 0.33, 0.67))
            pln = gp_Pln(a, gp_Dir(gp_Vec(a, b).Crossed(gp_Vec(a, c))))
            faces.append(cq.Face(BRepBuilderAPI_MakeFace(pln, cq.Wire.assembleEdges([e]).wrapped, True).Face()))
    assert len(faces) == 3
    sew = BRepBuilderAPI_Sewing(1e-3)
    for f in faces:
        sew.Add(f.wrapped)
    sew.Perform()
    sol = cq.Solid(BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(sew.SewedShape())).Solid()).fix()
    if sol.Volume() < 0:
        sol = cq.Solid(sol.wrapped.Reversed())
    assert sol.isValid()
    return cq.Workplane("XY").add(sol)


def min_wall(pts):
    """外表面每個取樣點到內腔剖面的最短距離（分模面 3 mm 以上）"""
    prof = [p for p in E.profile_polyline(E.LID_IN_PTS, E.LID_IN_R) if p[1] > E.Z_SPLIT and p[0] > 0.01]
    prof += [(r / 2, E.Z_TOP - 2.0) for r in range(0, 60)]
    best = min((min(math.hypot(math.hypot(x, y) - a, z - b) for a, b in prof), x, y, z)
               for row in pts[::2] for x, y, z in row[::2] if z > E.Z_SPLIT + 3)
    return best


def top_lid_scallop(pts=None):
    skin = E.revolved([(0, E.Z_SPLIT), (55.0, E.Z_SPLIT), (55.0, E.Z_SPLIT + 5.0), (34.0, E.Z_DOME - 3.0),
                       (0, E.Z_DOME - 3.0)], [0, 0, 3.0, 6.0, 0])
    return E.top_lid(surface_solid(pts or grid()), skin)


if __name__ == "__main__":
    out = os.path.join(E.HERE, "trial")
    os.makedirs(out, exist_ok=True)
    name = "top_lid_scallop_puffy" if PUFFY else "top_lid_scallop"
    pts = grid()
    print("最薄牆厚 %.2f mm，位置 (%.1f, %.1f, %.1f)" % min_wall(pts))
    lid = top_lid_scallop(pts)
    v, bb = lid.val(), lid.val().BoundingBox()
    print(f"實體 {len(lid.solids().vals())}  valid={v.isValid()}  體積 {v.Volume() / 1000:.1f} cm3  "
          f"x {bb.xmin:.1f}..{bb.xmax:.1f}  y {bb.ymin:.1f}..{bb.ymax:.1f}  z {bb.zmin:.1f}..{bb.zmax:.1f}")
    cq.exporters.export(lid, os.path.join(out, name + ".step"))
    cq.exporters.export(lid.rotate((0, 0, 0), (1, 0, 0), 180), os.path.join(out, name + ".stl"),
                        tolerance=0.03, angularTolerance=0.12)
