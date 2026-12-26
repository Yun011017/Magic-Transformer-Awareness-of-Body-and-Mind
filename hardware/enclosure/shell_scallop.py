"""
試做：底殼外表面換成和 lid_scallop.py 同一組扇貝肋條（只換外表面）。
內腔、銅柱、走線夾、開孔、鉸鏈、收線溝都沿用 enclosure.py，最大外徑和高度不變。
執行：  python shell_scallop.py      輸出：  trial/bottom_shell_scallop.stl、.step

肋頂往外推（和 v21 波浪一樣最多 2.2 mm），溝再往內刻；往內刻的量依各高度的牆厚決定。
"""
import math
import os
import cadquery as cq
import enclosure as E
import lid_scallop as L

NANG = 540
ROW = 0.8                 # 剖面方向取點間隔
CREST = E.WAVE_A          # 肋頂往外
ZS = E.Z_SPLIT


def crest(z):
    """肋頂往外推多少：底邊長出來、到接合處收回正圓"""
    return CREST * E.smoothstep(3.5, 10.0, z) * (1 - E.smoothstep(ZS - 14.0, ZS - 0.3, z))


def carve(z):
    """溝底比原本的圓面往內多少：下段牆薄先不刻，中段 1.8，收線溝旁（z ≥ 41）最多 0.9"""
    d = 1.8 * E.smoothstep(9.0, 20.0, z)
    d += (0.9 - 1.8) * E.smoothstep(34.0, 41.0, z)
    return d * (1 - E.smoothstep(ZS - 3.0, ZS - 0.3, z))


def offset(x, y, z):
    dx, dy = x - L.UMBO[0], y - L.UMBO[1]
    phi = math.degrees(math.atan2(dy, dx))
    fan = 1 - E.smoothstep(74.0, 88.0, abs(phi))
    rib = L.rib_shape(phi)
    return fan * (crest(z) * rib - carve(z) * (1 - rib))


def grid():
    prof = E.profile_polyline(E.SHELL_OUT_PTS, E.SHELL_OUT_R, step=0.05)
    keep = [r > 38.0 and (z < ZS - 1e-6 or r > E.R_RIM - 0.01) for r, z in prof]
    i0 = keep.index(False)
    prof, keep = prof[i0:] + prof[:i0], keep[i0:] + keep[:i0]
    seg = [p for p, k in zip(prof, keep) if k]
    acc = [0.0]
    for a, b in zip(seg, seg[1:]):
        acc.append(acc[-1] + math.dist(a, b))
    n = int(acc[-1] / ROW) + 1
    rows, k = [], 0
    for i in range(n):
        want = acc[-1] * i / (n - 1)
        while k < len(seg) - 2 and acc[k + 1] < want:
            k += 1
        a, b = seg[max(k - 2, 0)], seg[min(k + 3, len(seg) - 1)]
        q = seg[-1] if i == n - 1 else seg[k]
        ln = math.dist(a, b)
        rows.append((*q, (b[1] - a[1]) / ln, -(b[0] - a[0]) / ln))
    out = []
    for j in range(NANG):
        c, s = math.cos(2 * math.pi * j / NANG), math.sin(2 * math.pi * j / NANG)
        row = []
        for r, z, nr, nz in rows:
            d = offset(r * c, r * s, z)
            row.append(((r + nr * d) * c, (r + nr * d) * s, z + nz * d))
        out.append(row)
    return out


def min_walls(pts):
    """外表面到內腔、到收線溝外壁的最短距離"""
    inner = [p for p in E.profile_polyline(E.SHELL_IN_PTS, E.SHELL_IN_R) if p[0] > 1 and p[1] < ZS]
    wall = min((min(math.hypot(math.hypot(x, y) - a, z - b) for a, b in inner), z)
               for row in pts[::3] for x, y, z in row)
    trench = min((math.hypot(max(math.hypot(x, y) - E.GSR_CH_R[1], 0), max(E.GSR_CH_Z0 - z, 0)), z)
                 for j, row in enumerate(pts) for x, y, z in row
                 if any(a <= j * 360 / NANG <= b for a, b in E.GSR_CH_ARCS))
    return wall, trench


def bottom_shell_scallop(pts=None):
    return E.bottom_shell(L.surface_solid(pts or grid()))


if __name__ == "__main__":
    out = os.path.join(E.HERE, "trial")
    os.makedirs(out, exist_ok=True)
    pts = grid()
    w, t = min_walls(pts)
    print("最薄外牆 %.2f mm（z %.1f）；收線溝外壁最薄 %.2f mm（z %.1f）" % (*w, *t), flush=True)
    s = bottom_shell_scallop(pts)
    v, bb = s.val(), s.val().BoundingBox()
    print(f"實體 {len(s.solids().vals())}  valid={v.isValid()}  體積 {v.Volume() / 1000:.1f} cm3  "
          f"x {bb.xmin:.1f}..{bb.xmax:.1f}  y {bb.ymin:.1f}..{bb.ymax:.1f}  z {bb.zmin:.1f}..{bb.zmax:.1f}", flush=True)
    cq.exporters.export(s, os.path.join(out, "bottom_shell_scallop.step"))
    cq.exporters.export(s, os.path.join(out, "bottom_shell_scallop.stl"), tolerance=0.01, angularTolerance=0.1)
