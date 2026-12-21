"""
變身器外殼（寶盒式翻蓋）參數化模型，CadQuery 2.x。
- 上蓋內側：圓形 AMOLED＋WS2812B 燈環（蓋上時朝下，打開後朝向使用者）
- 底殼上方：感測平台，PPG 手指放置處＋GSR 指套收納格（線從收納格底部出來）
- 底殼裡：PCB、電池、升壓、Grove GSR 板、震動馬達

執行：  python enclosure.py
輸出：  stl/*.stl、step/*.step（每個零件＋組合）

座標系統（CAD）：原點是 PCB 圓心正下方的底殼外底面，x 往右、y 往「上」、z 往上。
注意：PCB README 的座標是 y 往下（SuperMini USB-C 在 −y）。這裡 y 反過來，
所以 SuperMini 的 USB-C 開口在 CAD 的 +y（90°）方向。
角度：從 +x 逆時針（俯視）。
"""
import math
import os
import cadquery as cq

HERE = os.path.dirname(os.path.abspath(__file__))
VERSION = "v10"          # 目前版本（只記在這裡和 README 的版本表，檔名不帶版本號）

# ---------------------------------------------------------------- 參數
# ── 待量測（改這裡再重跑） ─────────────────────────────
RING_OD = 70.0          # WS2812B 16 燈環外徑
RING_ID = 52.0          # 燈環內徑（未確認！）
RING_T = 3.2            # 燈環 PCB 1.6 + LED 1.6
AMOLED_D = 48.0         # 圓形 AMOLED 外徑
AMOLED_T = 14.5         # AMOLED 厚度
AMOLED_WIN = 44.0       # 上蓋螢幕開孔（留 2 mm 唇邊擋住模組）
BATT = (31.0, 43.5)     # 503040 鋰電池含保護板的口袋 (x, y)
BOOST = (25.0, 21.0)    # 充電升壓模組口袋 (x, y)，型號未定
GSR_BOARD = (20.0, 40.0)  # Grove GSR 小板 (x, y)
C13_MAX_H = 12.5        # 1000 µF 允許最高（從 PCB 正面算）：用 10×12.5 低高度款或彎倒平躺

# ── 外形 ─────────────────────────────────────────────
PCB_D = 85.0
WALL = 3.0
R_IN = 46.0             # 殼內半徑：PCB 半徑 42.5 + 3.5 mm 走線溝
R_OUT = R_IN + WALL     # 49 → 外徑 98
FLOOR = 2.5             # 底板厚
# v8 貝殼造型：上下兩半外面都是圓弧，接合處最寬
R_RIM = 56.0            # 接合處外半徑 → 最大外徑 112

PCB_Z0 = 13.0           # PCB 底面高度
PCB_Z1 = PCB_Z0 + 1.6
SUPERMINI_TOP = PCB_Z1 + 13.0           # 27.6
# ── 顯示組（螢幕面板、AMOLED、燈環、擴散罩、壓環）先在「顯示座標」裡建：
#    面板正面朝上、在 z = DECK_TOP。最後整組上下翻轉裝進上蓋（正面朝下）。
TOP_T = 2.0             # 面板厚
DECK_TOP = 46.0         # 顯示座標：面板正面
AMOLED_Z1 = DECK_TOP - TOP_T            # 44.0
AMOLED_Z0 = AMOLED_Z1 - AMOLED_T        # 29.5
DECK_R = R_IN - 0.3     # 面板／平台外半徑

# ── 實際高度 ────────────────────────────────────────
SENSE_Z0 = 35.5         # 感測平台底面（v10 加高 5.5：指套收納格要 8 mm 深，格底 29.5 還在 SuperMini 27.6 上面）
SENSE_Z1 = SENSE_Z0 + 2.0               # 37.5 感測平台頂面
Z_SPLIT = SENSE_Z1 + 2.0                # 39.5 上蓋／底殼分模面
FACE_Z = Z_SPLIT + 0.5                  # 螢幕面板正面（朝下）
MIRROR_C = DECK_TOP + FACE_Z            # 顯示座標 z → 實際 z = MIRROR_C − z
Z_TOP = FACE_Z + 20.5                   # 60.5 上蓋內頂（螢幕壓片到上蓋頂板內面留 0.4）

# 燈環疊層（上蓋內）
DIFF_SKIN = 1.0                          # 擴散罩頂皮厚
RING_Z1 = 39.1                           # 燈環 PCB 頂面（LED 底）
RING_Z0 = RING_Z1 - 1.6                  # 37.5 燈環 PCB 底面
CLAMP_T = 2.0
CLAMP_Z0 = RING_Z0 - CLAMP_T             # 35.5（C13 20 mm → 34.6，留 0.9）
WIN_R0, WIN_R1 = 27.5, 33.5              # 頂板上的燈光窗
TUBE_R0, TUBE_R1 = AMOLED_D / 2 + 0.2, AMOLED_D / 2 + 1.8   # 螢幕定位筒
TUBE_Z0 = 38.5

# 鉸鏈（在 180°，左側）：軸平行 y，在殼外 2.5 mm、分模面高度
HINGE_ANG = 180
HINGE_X = -(R_RIM + 2.5)       # -58.5
HINGE_Z = Z_SPLIT
KNUCKLE_R = 3.0
PIN_D = 2.1                    # 1.75 mm 線材或 M2 螺絲當軸
HINGE_HALF = 17.0              # 鉸鏈總寬 34 mm
LID_KNUCKLE_HALF = 6.0
KNUCKLE_GAP = 0.3

# 卡扣（在 0°，右側，鉸鏈對面）
LATCH_ANG = 0
LATCH_W = 10.0
LATCH_T = 1.0
LATCH_HOOK = 0.6               # 卡勾突出量（和牆的干涉）
LATCH_Z0 = Z_SPLIT - 8.0       # 臂長約 11.5 mm，彎曲應變約 0.7%
LATCH_R0 = 44.2

# 位置（CAD 座標）
H_HOLES = [(sx * 27.6, sy * 27.6) for sx in (-1, 1) for sy in (-1, 1)]
PPG_XY = (18.0, -14.0)          # 感測平台上的 PPG（下面零件 ≤ 11 mm）
# GSR 指套收納格（v10）：兩個指套各 20×30×10，並排放 → 內部 32×43、深 8（加上到螢幕面板的 2.5 = 10.5）
CUFF_C, CUFF_SIZE, CUFF_DEPTH = (-20.5, 2.0), (32.0, 43.0), 8.0
CUFF_ITEM = (30.0, 20.0, 10.0)   # 一個指套（x, y, 厚）
GSR_HOLE = (-20.5, 2.0)         # GSR 指套線從收納格底部中間出來
PASS_ANG = (172, 200)           # 上蓋→底殼的線從鉸鏈旁邊穿過兩片平台
PASS_R = (40.5, 45.2)
MOTOR_XY = (37.0, -16.0)
BATT_C = (-17.5, 0.25)          # 電池口袋中心（v8 往內 0.5，角落離底部圓角遠一點）
BOOST_C = (0.0, -33.4)          # 升壓模組中心（USB-C 朝 −y 外牆）
GSR_C = (9.0, 17.0)             # v6：往下移 3 mm，角落不要貼到牆（原本只差 0.11 mm）
USB_SUPERMINI = dict(ang=90, w=13.0, h=8.0, zc=PCB_Z1 + 10.5)
USB_BOOST = dict(ang=-90, w=12.5, h=7.0, zc=7.2)
SWITCH = dict(ang=110, w=7.5, h=3.2, zc=7.5)
WIRE_GUIDES = [20, -60, 180, 75]  # v6：13°→20°，離卡扣槽遠一點  # 牆上走線夾角度
CLAMP_SCREW_ANG = [-30, 90, 245]
CLAMP_SCREW_R = 40.0
LEG_ANG = [40, 130, -80]         # 螢幕背面壓片
USB_NOTCH = (190, 222)           # AMOLED USB-C 彎頭線出口（朝鉸鏈）
WIRE_NOTCH = (160, 180)          # 燈環三條線穿線槽
TIE_ANG = [172, 198]             # 面板背面束線座（靠鉸鏈）
DECK_SCREW_ANG = [45, 165, 285]  # 兩片平台各 3 顆 M2 螺絲
DECK_SCREW_R = 43.3
HALL_ANG, HALL_R = -15, 40.0     # 選配：開蓋偵測磁鐵／霍爾感測器位置


def polar(r, ang):
    a = math.radians(ang)
    return (r * math.cos(a), r * math.sin(a))


def cyl(r, z0, z1, xy=(0, 0)):
    return (cq.Workplane("XY").workplane(offset=z0).center(*xy)
            .circle(r).extrude(z1 - z0))


def ycyl(r, y0, y1, x=None, z=None):
    """沿 y 軸的圓柱（鉸鏈用）"""
    x = HINGE_X if x is None else x
    z = HINGE_Z if z is None else z
    return (cq.Workplane("XZ").workplane(offset=-y0).center(x, z)
            .circle(r).extrude(-(y1 - y0)))


def ring(r0, r1, z0, z1):
    return cyl(r1, z0, z1).cut(cyl(r0, z0 - 1, z1 + 1))


def box(cx, cy, cz, sx, sy, sz):
    return cq.Workplane("XY").box(sx, sy, sz).translate((cx, cy, cz))


def sector(r0, r1, a0, a1, z0, z1):
    """環形扇區 a0→a1（度，逆時針），用真圓弧"""
    am = (a0 + a1) / 2
    w = (cq.Workplane("XY").workplane(offset=z0)
         .moveTo(*polar(r1, a0)).threePointArc(polar(r1, am), polar(r1, a1))
         .lineTo(*polar(r0, a1)).threePointArc(polar(r0, am), polar(r0, a0))
         .close())
    return w.extrude(z1 - z0)


def radial_box(ang, r_mid, tang_w, rad_w, z0, z1):
    b = box(0, 0, 0, rad_w, tang_w, z1 - z0)
    return (b.rotate((0, 0, 0), (0, 0, 1), ang)
            .translate((*polar(r_mid, ang), (z0 + z1) / 2)))


def wall_opening(ang, w, h, zc, r_in=R_IN - 2, r_out=R_RIM + 2):
    """穿牆矩形開口"""
    # 直角矩形開口：平面和圓柱牆相交只會產生直線和圓弧，任何 CAD 都能乾淨匯入
    depth = r_out - r_in
    s = cq.Workplane("YZ").rect(w, h).extrude(depth).translate((r_in, 0, zc))
    return s.rotate((0, 0, 0), (0, 0, 1), ang)


def rounded_profile(pts, radii):
    """(r, z) 多邊形，每個角可以倒圓角（radii 對應每個點，0 = 尖角）→ XZ 平面上的封閉線，拿去 revolve。
    每段圓弧繞 z 軸轉一圈是「軸朝 +Z」的環面（v7 確認 Onshape 可以吃）。"""
    n = len(pts)
    segs = []          # 每個角：(進入點, 圓弧中點, 離開點) 或 (點,)
    for i in range(n):
        p = pts[i]
        r = radii[i]
        if r <= 0:
            segs.append((p,))
            continue
        a, b = pts[i - 1], pts[(i + 1) % n]
        u = (a[0] - p[0], a[1] - p[1]); lu = math.hypot(*u); u = (u[0] / lu, u[1] / lu)
        v = (b[0] - p[0], b[1] - p[1]); lv = math.hypot(*v); v = (v[0] / lv, v[1] / lv)
        th = math.acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1]))) / 2
        d = r / math.tan(th)
        t1 = (p[0] + u[0] * d, p[1] + u[1] * d)
        t2 = (p[0] + v[0] * d, p[1] + v[1] * d)
        bis = (u[0] + v[0], u[1] + v[1]); lb = math.hypot(*bis); bis = (bis[0] / lb, bis[1] / lb)
        k = r / math.sin(th) - r
        mid = (p[0] + bis[0] * k, p[1] + bis[1] * k)
        segs.append((t1, mid, t2))
    # 檢查：每段直線兩端的圓角加起來不能比線段長（不然剖面會自己交叉）
    for i in range(n):
        q0, q1 = pts[i], pts[(i + 1) % n]
        used = sum(math.dist(c, s_[0] if j else s_[-1]) for j, (c, s_) in
                   enumerate(((q0, segs[i]), (q1, segs[(i + 1) % n]))) if len(s_) > 1)
        assert used <= math.dist(q0, q1) + 1e-9, f"{q0}→{q1} 兩端的圓角太大"
    w = cq.Workplane("XZ").moveTo(*segs[0][-1])
    for sgm in segs[1:] + segs[:1]:
        if len(sgm) == 1:
            w = w.lineTo(*sgm[0])
        else:
            w = w.lineTo(*sgm[0]).threePointArc(sgm[1], sgm[2])
    return w.close()


def revolved(pts, radii):
    return rounded_profile(pts, radii).revolve(360, (0, 0, 0), (0, 1, 0))


# 底殼外形：平底 → 斜面往外擴 → 接合處最寬（R_RIM），角都倒大圓角
SHELL_OUT_PTS = [(0, 0), (47.5, 0), (R_RIM, Z_SPLIT - 10.0), (R_RIM, Z_SPLIT), (0, Z_SPLIT)]
SHELL_OUT_R = [0, 8.0, 12.0, 0, 0]
# 底殼內腔：直壁 R_IN，底部轉角 R4（讓外面的大圓角有空間）
SHELL_IN_PTS = [(0, FLOOR), (R_IN, FLOOR), (R_IN, Z_SPLIT + 1), (0, Z_SPLIT + 1)]
SHELL_IN_R = [0, 4.0, 0, 0]
# 上蓋外形：接合處一小段直邊 → 大圓頂
Z_DOME = Z_SPLIT + 22.0   # 61.5 上蓋外頂高度（總高）
LID_OUT_PTS = [(0, Z_SPLIT), (R_RIM, Z_SPLIT), (R_RIM, Z_SPLIT + 7.0), (34.0, Z_DOME), (0, Z_DOME)]
LID_OUT_R = [0, 0, 12.0, 14.0, 0]
# 上蓋內腔：面板（到 z 43）需要直壁 R_IN，上面只剩螢幕和壓片，內腔跟著圓頂縮
LID_IN_PTS = [(0, Z_SPLIT - 1), (R_IN, Z_SPLIT - 1), (R_IN, Z_SPLIT + 9.5), (32.0, Z_TOP - 2.0), (0, Z_TOP - 2.0)]
LID_IN_R = [0, 0, 6.0, 8.0, 0]

# 貝殼紋路：從鉸鏈那一側（殼頂）放射出去的凸起肋條，上蓋、底殼都有
RIB_UMBO = (-50.0, 0.0)          # 紋路的放射中心（扇貝的殼頂）
RIB_ANGS = [7.5 + i * 15.0 for i in range(-5, 5)]   # 10 條，往前面扇開（v10：中間不放，避開上蓋頂的中心點和前面的把手）
RIB_HALF = 2.4                   # 每條半寬（度）
RIB_H = 1.2                      # 凸出高度
RIB_UMBO_R = 26.0                # 殼頂附近留平滑的一塊（v10：12→26，太靠近殼頂的紋路太窄，倒不了圓角）
RIB_ROUND = 0.7                  # v10：紋路兩條長頂邊倒圓角，看起來比較平滑


def offset_profile(pts, radii, offs):
    """把剖面的每一邊往外推 offs[i]（第 i 邊 = pts[i]→pts[i+1]；剖面要逆時針；負數往內），圓角半徑也跟著改"""
    n = len(pts)
    lines = []
    for i in range(n):
        (x0, z0), (x1, z1) = pts[i], pts[(i + 1) % n]
        L = math.hypot(x1 - x0, z1 - z0)
        nx, nz = (z1 - z0) / L, -(x1 - x0) / L
        d = offs[i]
        lines.append(((x0 + nx * d, z0 + nz * d), (x1 - x0, z1 - z0)))
    new = []
    for i in range(n):
        (p, u), (q, v) = lines[i - 1], lines[i]
        den = u[0] * v[1] - u[1] * v[0]
        s = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den
        new.append((p[0] + u[0] * s, p[1] + u[1] * s))
    new_r = [r + (max if offs[i - 1] + offs[i] >= 0 else min)(offs[i - 1], offs[i]) if r > 0 else 0
             for i, r in enumerate(radii)]
    return new, new_r


def smooth_layer_top(pts, radii, zlo, zhi):
    """把（往外推過的）外形剖面 zlo–zhi 那一段換成一條平滑的 spline 再轉一圈。
    這樣紋路頂面是一整片曲面，不會在直線／圓弧接縫被切成好幾片，倒圓角才乾淨。"""
    edges = rounded_profile(pts, radii).val().Edges()
    ring = []
    cur = edges.pop(0)
    fwd = True
    while True:                                         # 照順序把邊接起來取點
        n = max(2, int(cur.Length() / 0.8))
        ps = [cur.positionAt(i / n) for i in range(n + 1)]
        ps = ps if fwd else ps[::-1]
        ring += ps[:-1]
        end = ps[-1]
        if not edges:
            break
        k = min(range(len(edges)), key=lambda j: min((edges[j].startPoint() - end).Length,
                                                      (edges[j].endPoint() - end).Length))
        cur = edges.pop(k)
        fwd = (cur.startPoint() - end).Length < (cur.endPoint() - end).Length
    ring = [(p.x, p.z) for p in ring]
    keep = [zlo <= z <= zhi and x > 0.5 for (x, z) in ring]
    i0 = keep.index(False)                              # 從一個不要的點開始繞，留下的點才會連成一段
    ring, keep = ring[i0:] + ring[:i0], keep[i0:] + keep[:i0]
    seg = [p for p, k in zip(ring, keep) if k]
    if seg[0][1] > seg[-1][1]:
        seg = seg[::-1]                                 # 由下往上
    top_on_axis = zhi > max(z for _, z in ring) - 1e-6
    if top_on_axis:                                     # 上蓋：最後一點落在軸上，切線水平
        seg.append((0.0, seg[-1][1]))
    vs = [cq.Vector(x, 0, z) for x, z in seg]
    if top_on_axis:
        sp = cq.Edge.makeSpline(vs, tangents=[vs[1] - vs[0], cq.Vector(-1, 0, 0)])
        edges = [sp, cq.Edge.makeLine(vs[-1], cq.Vector(0, 0, vs[0].z)), cq.Edge.makeLine(cq.Vector(0, 0, vs[0].z), vs[0])]
    else:
        sp = cq.Edge.makeSpline(vs)
        edges = [sp, cq.Edge.makeLine(vs[-1], cq.Vector(0, 0, vs[-1].z)),
                 cq.Edge.makeLine(cq.Vector(0, 0, vs[-1].z), cq.Vector(0, 0, vs[0].z)),
                 cq.Edge.makeLine(cq.Vector(0, 0, vs[0].z), vs[0])]
    face = cq.Face.makeFromWires(cq.Wire.assembleEdges(edges))
    return cq.Workplane("XY").add(cq.Solid.revolve(face, 360, cq.Vector(0, 0, 0), cq.Vector(0, 0, 1)))


def mesh_closed(shape, tol=0.02, ang=0.15):
    """用和匯出 STL 一樣的精度三角化，檢查網格是不是封閉的（每條邊剛好兩個三角形）。
    圓角面偶爾會在某個半徑下三角化出小縫，切片軟體會抱怨，所以換一個半徑。"""
    from collections import Counter
    vs, tris = shape.tessellate(tol, ang)
    key = [(round(v.x, 4), round(v.y, 4), round(v.z, 4)) for v in vs]
    c = Counter()
    for t in tris:
        for i, j in ((0, 1), (1, 2), (2, 0)):
            a, b = key[t[i]], key[t[j]]
            if a != b:
                c[(a, b) if a < b else (b, a)] += 1
    return all(n == 2 for n in c.values())


def shell_ribs(pts, radii, offs, z0, z1):
    """外形往外長 RIB_H 的那一層，只留下放射狀的肋條（z0–z1 之間），每條的兩條長頂邊倒圓角"""
    from OCP.BRepExtrema import BRepExtrema_DistShapeShape
    opts, orad = offset_profile(pts, radii, offs)
    base = revolved(pts, radii)
    layer = smooth_layer_top(opts, orad, z0 - 2, z1 + 2).cut(base)
    base = base.val().wrapped
    ribs = []
    for a in RIB_ANGS:
        L = 200.0
        p1 = (RIB_UMBO[0] + L * math.cos(math.radians(a - RIB_HALF)),
              RIB_UMBO[1] + L * math.sin(math.radians(a - RIB_HALF)))
        p2 = (RIB_UMBO[0] + L * math.cos(math.radians(a + RIB_HALF)),
              RIB_UMBO[1] + L * math.sin(math.radians(a + RIB_HALF)))
        w = (cq.Workplane("XY").workplane(offset=z0).polyline([RIB_UMBO, p1, p2]).close()
             .extrude(z1 - z0).cut(cyl(RIB_UMBO_R, z0 - 1, z1 + 1, RIB_UMBO)))
        for r in layer.intersect(w).solids().vals():
            es = []
            for e in r.Edges():
                if e.Length() < RIB_H * 1.6:
                    continue
                m = e.positionAt(0.5)
                if BRepExtrema_DistShapeShape(cq.Vertex.makeVertex(*m.toTuple()).wrapped, base).Value() < RIB_H / 2:
                    continue
                t = e.tangentAt(0.5)
                rx, ry = m.x - RIB_UMBO[0], m.y - RIB_UMBO[1]
                rl = math.hypot(rx, ry)
                if abs(-t.x * ry / rl + t.y * rx / rl) < 0.3:     # 沿著放射方向 = 長邊
                    es.append(e)
            ribs.append((a, r, es))
    out = []
    for a, r, es in ribs:
        for rr in (RIB_ROUND, RIB_ROUND - 0.05, RIB_ROUND + 0.05, RIB_ROUND - 0.1):
            try:
                f = r.fillet(rr, es)
                if f.isValid() and mesh_closed(f):
                    out.append(f)
                    break
            except Exception:
                pass
        else:
            raise RuntimeError(f"{a}° 紋路倒不了圓角")
    return cq.Workplane("XY").add(cq.Compound.makeCompound(out))


# GSR 指套線收納溝：在底殼加厚的上緣挖一圈（蓋上時被上蓋邊緣蓋住）
GSR_CH_R = (48.0, 53.0)
GSR_CH_Z0 = Z_SPLIT - 12.0
GSR_CH_ARCS = [(15, 78), (102, 152), (208, 345)]   # 避開卡扣 0°、USB 90°、鉸鏈 180°
GSR_CH_LINK = 210                                    # 平台到收納溝的過線缺口
LID_TAB_W, LID_TAB_L = 16.0, 5.0                     # 上蓋前面的開蓋把手


# ---------------------------------------------------------------- 底殼
def bottom_shell():
    # v7：外殼本體用「剖面旋轉」做，底部 R2 圓角是軸朝 +Z 的環面。
    # v6 以前用 fillet() 做圓角，產生的環面軸朝 −Z，Onshape（Parasolid）匯入會把整個底殼標成有錯
    # （連只有外殼本體、沒有任何其他特徵的測試件都是紅的；上蓋的圓角軸朝 +Z 就沒事）。
    # 2026-12-12 在 Onshape 比較 5 種做法確認：revolve 正常，fillet 是紅的。
    # v8：外形、內腔各自用剖面旋轉做，再相減
    s = revolved(SHELL_OUT_PTS, SHELL_OUT_R).cut(revolved(SHELL_IN_PTS, SHELL_IN_R))
    # 貝殼紋路（斜面上 z 7 到分模面下 6：避開底角圓角和前面的手指凹口）
    s = s.union(shell_ribs(SHELL_OUT_PTS, SHELL_OUT_R, [0, RIB_H, RIB_H, 0, 0], 7.0, Z_SPLIT - 6.0))
    # PCB 銅柱（M3 熱熔螺母 Ø4.0×6）
    for xy in H_HOLES:
        s = s.union(cyl(3.5, FLOOR - 0.1, PCB_Z0, xy))
        s = s.cut(cyl(2.0, PCB_Z0 - 6, PCB_Z0 + 1, xy))

    # 震動馬達（1027 Ø10 扁平）口袋，貼外牆、靠近握持手指
    s = s.union(cyl(6.5, FLOOR - 0.1, FLOOR + 2.2, MOTOR_XY).intersect(cyl(R_IN + 0.5, 0, 50)))
    s = s.cut(cyl(5.3, FLOOR, FLOOR + 3, MOTOR_XY))
    # 馬達線出口
    s = s.cut(radial_box(math.degrees(math.atan2(MOTOR_XY[1], MOTOR_XY[0])),
                         math.hypot(*MOTOR_XY) - 5.5, 2.5, 3, FLOOR + 0.6, FLOOR + 3))

    # 電池口袋：四角 L 形擋邊
    def corner_ribs(c, size, h, t=1.2, leg=6.0):
        cx, cy = c
        sx, sy = size
        out = None
        for dx in (-1, 1):
            for dy in (-1, 1):
                x = cx + dx * (sx / 2 + t / 2)
                y = cy + dy * (sy / 2 + t / 2)
                a = box(x, cy + dy * (sy / 2 - leg / 2 + t), FLOOR + h / 2 - 0.05, t, leg, h)
                b = box(cx + dx * (sx / 2 - leg / 2 + t), y, FLOOR + h / 2 - 0.05, leg, t, h)
                piece = a.union(b)
                out = piece if out is None else out.union(piece)
        return out

    s = s.union(corner_ribs(BATT_C, BATT, 3.0))
    s = s.union(corner_ribs(GSR_C, GSR_BOARD, 2.5))
    # 升壓模組：兩側墊高導軌 1.5 mm
    for dx in (-1, 1):
        s = s.union(box(BOOST_C[0] + dx * (BOOST[0] / 2 + 0.6), BOOST_C[1] + 1, FLOOR + 1.5,
                        1.2, BOOST[1] - 6, 3.0))
        s = s.union(box(BOOST_C[0] + dx * (BOOST[0] / 2 - 2), BOOST_C[1] + 1, FLOOR + 0.75,
                        4.0, BOOST[1] - 6, 1.5))

    # 側牆開口
    for o in (USB_SUPERMINI, USB_BOOST):
        s = s.cut(wall_opening(o["ang"], o["w"], o["h"], o["zc"]))
    s = s.cut(wall_opening(SWITCH["ang"], SWITCH["w"], SWITCH["h"], SWITCH["zc"]))
    # 開關本體內側凹座（8.8×4.2，深 1）
    s = s.cut(radial_box(SWITCH["ang"], R_IN - 0.3, 9.0, 1.6, SWITCH["zc"] - 2.2, SWITCH["zc"] + 2.2))
    # v8 外牆變厚：開關外面挖一個凹槽，手指才撥得到
    s = s.cut(radial_box(SWITCH["ang"], (R_IN + 1.0 + R_RIM + 2) / 2, 12.0, R_RIM + 1 - R_IN, SWITCH["zc"] - 3.0,
                         SWITCH["zc"] + 4.0))

    # 牆上走線夾：兩條直肋，頂端有勾，線塞在中間（PCB 外緣與牆之間 3.5 mm 溝）
    for ang in WIRE_GUIDES:
        for side in (-1, 1):
            off = math.degrees(3.6 / R_IN) * side
            s = s.union(radial_box(ang + off, R_IN - 1.1, 1.2, 2.4, FLOOR, SENSE_Z0))
        # 兩條肋之間的橫樑（線從中間穿過去），兩端完整埋進肋裡
        for zc in (9, 20, 31):
            # v6：平面方塊（內面比兩條肋再往內 0.8 mm，避免兩個面只差 0.3 mm）
            s = s.union(radial_box(ang, (R_IN - 3.1 + R_IN - 1.2) / 2, 2 * 3.6, 1.9, zc, zc + 2))

    # 感測平台的螺絲柱（貼牆，頂面 = 平台底面，M2 自攻 Ø1.8）
    for a in DECK_SCREW_ANG:
        xy = polar(DECK_SCREW_R, a)
        # 方塊螺絲柱＋下方 45° 斜撐，全部是平面（不用 loft 圓錐，避免圓錐和牆面相交出 B-spline 曲線）
        r0 = DECK_SCREW_R - 3.0
        p = (cq.Workplane("XZ")
             .polyline([(r0, SENSE_Z0), (R_IN + 1.0, SENSE_Z0), (R_IN + 1.0, SENSE_Z0 - 6 - (R_IN + 1.0 - r0)),
                        (r0, SENSE_Z0 - 6)]).close()
             .extrude(3.0, both=True)
             .rotate((0, 0, 0), (0, 0, 1), a))
        s = s.union(p)
        s = s.cut(cyl(0.9, SENSE_Z0 - 6, SENSE_Z0 + 1, xy))

    # 鉸鏈：先挖出上蓋關節的空間，再加底殼兩個關節（兩側）
    # （用方塊而不是圓柱，避免圓柱和牆面相交出 B-spline 曲線）
    clr = KNUCKLE_R + 0.4
    s = s.cut(box(HINGE_X, 0, HINGE_Z, 2 * clr, 2 * (LID_KNUCKLE_HALF + KNUCKLE_GAP), 2 * clr))
    for sgn in (-1, 1):
        y0, y1 = sorted((sgn * (LID_KNUCKLE_HALF + KNUCKLE_GAP), sgn * HINGE_HALF))
        zb = HINGE_Z - 7.0
        blk = box((HINGE_X - 44.0) / 2, (y0 + y1) / 2, (zb + HINGE_Z) / 2,
                  abs(HINGE_X + 44.0), y1 - y0, HINGE_Z - zb)
        # 下方斜撐
        gus = (cq.Workplane("XZ").workplane(offset=-y0)
               .polyline([(HINGE_X, zb), (-44.0, zb), (-44.0, zb - 7.5)]).close()
               .extrude(-(y1 - y0)))
        k = ycyl(KNUCKLE_R, y0, y1).union(blk).union(gus)
        k = k.cut(cyl(R_IN, FLOOR, 60))
        s = s.union(k)
    s = s.cut(ycyl(PIN_D / 2, -HINGE_HALF - 1, HINGE_HALF + 1))

    # GSR 指套線收納溝（上緣一圈，分三段避開卡扣、USB、鉸鏈）＋平台過來的缺口
    for a0, a1 in GSR_CH_ARCS:
        s = s.cut(sector(GSR_CH_R[0], GSR_CH_R[1], a0, a1, GSR_CH_Z0, Z_SPLIT + 1))
    s = s.cut(radial_box(GSR_CH_LINK, (R_IN - 2 + GSR_CH_R[0] + 1) / 2, 5.0, GSR_CH_R[0] + 1 - R_IN + 2,
                         SENSE_Z1 - 1.0, Z_SPLIT + 1))

    # 卡扣凹槽（上蓋卡勾卡進來）＋外側拇指凹口
    s = s.cut(radial_box(LATCH_ANG, R_IN + 0.6, LATCH_W + 2, 2.4, LATCH_Z0 + 0.2, LATCH_Z0 + 2.8))
    # 拇指凹口：平面斜切（不用橢圓柱）
    thumb = (cq.Workplane("XZ")
             .polyline([(R_RIM - 2.5, Z_SPLIT + 1), (R_RIM + 1, Z_SPLIT + 1),
                        (R_RIM + 1, Z_SPLIT - 5.0)]).close()
             .extrude(LID_TAB_W / 2, both=True)
             .rotate((0, 0, 0), (0, 0, 1), LATCH_ANG))
    s = s.cut(thumb)

    # 底部止滑腳
    for a in (55, 145, 215, 305):
        s = s.union(cyl(4.0, -1.2, 0.5, polar(36, a)))

    # 方向記號：底板內側一個箭頭指向 SuperMini USB-C 開口
    arrow = (cq.Workplane("XY").workplane(offset=FLOOR - 0.1)
             .polyline([(-3, 2), (3, 2), (0, 7)]).close().extrude(0.7)
             .translate((-25, 30, 0)))
    s = s.union(arrow)
    return s


# ---------------------------------------------------------------- 上蓋（外面素面，裡面裝螢幕面板）
def top_lid():
    # v8：圓頂外形、內腔都用剖面旋轉做
    s = revolved(LID_OUT_PTS, LID_OUT_R).cut(revolved(LID_IN_PTS, LID_IN_R))
    # 貝殼紋路（圓頂上，接合處 3 mm 不長）
    s = s.union(shell_ribs(LID_OUT_PTS, LID_OUT_R, [0, RIB_H, RIB_H, RIB_H, 0], Z_SPLIT + 3.0, Z_DOME + 5))
    # 前面的開蓋把手（貝殼盒那種小舌頭），和底殼的拇指凹口對齊
    tab = (cq.Workplane("XZ")
           .polyline([(R_RIM - 3.0, Z_SPLIT), (R_RIM + LID_TAB_L, Z_SPLIT),
                      (R_RIM + LID_TAB_L, Z_SPLIT + 2.0), (R_RIM - 3.0, Z_SPLIT + 6.0)]).close()
           .extrude(LID_TAB_W / 2, both=True)
           .rotate((0, 0, 0), (0, 0, 1), LATCH_ANG))
    s = s.union(tab)

    # 面板螺絲柱（從上蓋頂板內面往下，底面 = 面板背面，M2 自攻 Ø1.8）
    for a in DECK_SCREW_ANG:
        xy = polar(DECK_SCREW_R, a)
        # v8：方柱（圓柱柱子和內腔上緣的圓弧會幾乎相切）
        post = radial_box(a, (DECK_SCREW_R - 3 + R_IN + 1.5) / 2, 6, R_IN + 1.5 - DECK_SCREW_R + 3,
                          FACE_Z + TOP_T, Z_TOP - 1.9)
        # v8：伸進牆裡 1.5 mm（內腔上緣是圓弧，只伸 0.5 會和圓弧幾乎相切）
        s = s.union(post.intersect(cyl(R_IN + 1.5, 0, 80)).intersect(revolved(LID_OUT_PTS, LID_OUT_R)))
        s = s.cut(cyl(0.9, FACE_Z + TOP_T - 1, FACE_Z + TOP_T + 6, xy))

    # 鉸鏈：上蓋中間關節
    blk = box((HINGE_X - 44.0) / 2, 0, (HINGE_Z + HINGE_Z + 7) / 2,
              abs(HINGE_X + 44.0), 2 * LID_KNUCKLE_HALF, 7)
    # 先接關節圓柱、再接切過內腔的方塊（v8 先合起來再接會讓 OCC 算出無效實體）
    s = s.union(ycyl(KNUCKLE_R, -LID_KNUCKLE_HALF, LID_KNUCKLE_HALF))
    s = s.union(blk.cut(revolved(LID_IN_PTS, LID_IN_R)))
    for sgn in (-1, 1):   # 讓開底殼關節
        y0, y1 = sorted((sgn * LID_KNUCKLE_HALF, sgn * (HINGE_HALF + 1)))
        # 用方塊讓位（圓柱讓位在 v8 圓頂上會和分模面相切，OCC 算出無效實體）
        clr = KNUCKLE_R + 0.4
        # 往殼內多切到 x = −52，切口才會乾淨地穿過圓弧外緣（不留細條）
        x1 = -52.0
        s = s.cut(box((HINGE_X - clr + x1) / 2, (y0 + y1) / 2, HINGE_Z, x1 - HINGE_X + clr, y1 - y0, 2 * clr))
    s = s.cut(ycyl(PIN_D / 2, -HINGE_HALF - 1, HINGE_HALF + 1))

    # 卡扣：彈性臂從上蓋內牆（面板上方）垂下，穿過兩片平台邊的缺口，卡勾扣住底殼內牆
    half_w = LATCH_W / 2
    root_z0 = FACE_Z + TOP_T + 1.0
    s = s.union(radial_box(LATCH_ANG, (LATCH_R0 + R_IN + 1.5) / 2, LATCH_W, R_IN + 1.5 - LATCH_R0,
                           root_z0 - 0.7, root_z0 + 2.3))
    arm = radial_box(LATCH_ANG, LATCH_R0 + LATCH_T / 2, LATCH_W, LATCH_T, LATCH_Z0, root_z0 + 0.1)
    r_a = LATCH_R0 + LATCH_T
    hook = (cq.Workplane("XZ")
            .polyline([(r_a - 0.5, LATCH_Z0), (R_IN + LATCH_HOOK, LATCH_Z0 + 1.2),
                       (R_IN + LATCH_HOOK, LATCH_Z0 + 1.8), (r_a - 0.5, LATCH_Z0 + 3.0)]).close()
            .extrude(half_w, both=True)
            .rotate((0, 0, 0), (0, 0, 1), LATCH_ANG))
    s = s.union(arm).union(hook)
    return s


# ---------------------------------------------------------------- 螢幕平台
def display_deck():
    s = cyl(DECK_R, AMOLED_Z1, DECK_TOP)
    s = s.faces(">Z").edges().chamfer(0.6)
    # 螢幕開孔與定位筒
    s = s.cut(cyl(AMOLED_WIN / 2, AMOLED_Z1 - 1, DECK_TOP + 1))
    s = s.union(ring(TUBE_R0, TUBE_R1, TUBE_Z0, AMOLED_Z1 + 0.1))
    s = s.cut(cyl(TUBE_R0, TUBE_Z0 - 1, AMOLED_Z1))
    # 燈光窗（4 條細支架連接內外）
    win = ring(WIN_R0, WIN_R1, AMOLED_Z1 - 1, DECK_TOP + 1)
    for a in (45, 135, 225, 315):
        win = win.cut(radial_box(a, (WIN_R0 + WIN_R1) / 2, 2.4, 10, AMOLED_Z1 - 2, DECK_TOP + 2))
    s = s.cut(win)
    # 燈環壓環螺絲柱（M2 自攻 Ø1.8）
    for a in CLAMP_SCREW_ANG:
        xy = polar(CLAMP_SCREW_R, a)
        s = s.union(cyl(3.0, RING_Z0, AMOLED_Z1 + 0.1, xy))
        s = s.cut(cyl(0.9, RING_Z0 - 1, RING_Z0 + 6, xy))
    # 鎖到底殼的 3 個沉頭孔
    for a in DECK_SCREW_ANG:
        xy = polar(DECK_SCREW_R, a)
        s = s.cut(cyl(1.2, AMOLED_Z1 - 1, DECK_TOP + 1, xy))
        s = s.cut(cyl(2.2, DECK_TOP - 1.0, DECK_TOP + 1, xy))
    # 讓上蓋卡扣臂通過的缺口
    s = s.cut(sector(LATCH_R0 - 0.8, DECK_R + 1, LATCH_ANG - 8.5, LATCH_ANG + 8.5,
                     AMOLED_Z1 - 1, DECK_TOP + 1))
    # 燈環線、AMOLED 線穿過面板的槽（靠鉸鏈）
    s = s.cut(sector(PASS_R[0], PASS_R[1], PASS_ANG[0], PASS_ANG[1], AMOLED_Z1 - 1, DECK_TOP + 1))
    # 束線座（面板背面，束線帶橫穿）
    for a in TIE_ANG:
        s = s.union(radial_box(a, 38.0, 6.0, 3.0, AMOLED_Z1 - 4.0, AMOLED_Z1 + 0.1))
        s = s.cut(radial_box(a, 38.0, 8.0, 1.6, AMOLED_Z1 - 3.0, AMOLED_Z1 - 1.5))
    # 選配：開蓋偵測磁鐵（Ø6×2）凹槽，在面板背面
    s = s.cut(cyl(3.1, AMOLED_Z1 - 1, AMOLED_Z1 + 1.2, polar(HALL_R, HALL_ANG)))
    return s


# ---------------------------------------------------------------- 感測平台
def sensor_deck():
    s = cyl(DECK_R, SENSE_Z0, SENSE_Z1)
    s = s.faces(">Z").edges().chamfer(0.6)
    # PPG：手指槽（18 寬、1 深、往右下邊緣延伸）＋Ø13 窗＋背面口袋放 Pulse Sensor
    ang = math.degrees(math.atan2(PPG_XY[1], PPG_XY[0]))
    boss = cyl(10.0, SENSE_Z1 - 5.2, SENSE_Z0 + 0.1, PPG_XY)
    s = s.union(boss)
    trough = (cq.Workplane("XY").workplane(offset=SENSE_Z1 - 1.0).slot2D(30, 18).extrude(2)
              .rotate((0, 0, 0), (0, 0, 1), ang)
              .translate((PPG_XY[0] + 7 * math.cos(math.radians(ang)),
                          PPG_XY[1] + 7 * math.sin(math.radians(ang)), 0)))
    s = s.cut(trough)
    s = s.cut(cyl(6.5, SENSE_Z1 - 2, SENSE_Z1 + 1, PPG_XY))          # 窗
    s = s.cut(cyl(8.3, SENSE_Z1 - 6, SENSE_Z1 - 1.6, PPG_XY))         # 感測器口袋（留 0.6 唇）
    s = s.cut(radial_box(ang + 180, 9.0, 4.0, 6.0, SENSE_Z1 - 6, SENSE_Z1 - 3))  # 出線缺口

    # GSR 指套收納格＋出線孔＋束線帶孔
    cuff = (cq.Workplane("XY").workplane(offset=SENSE_Z1 - CUFF_DEPTH)
            .center(*CUFF_C).rect(*CUFF_SIZE).extrude(CUFF_DEPTH + 1)
            .edges("|Z").fillet(3))
    wall = (cq.Workplane("XY").workplane(offset=SENSE_Z1 - CUFF_DEPTH - 1.2)
            .center(*CUFF_C).rect(CUFF_SIZE[0] + 2.4, CUFF_SIZE[1] + 2.4)
            .extrude(CUFF_DEPTH + 1.2).edges("|Z").fillet(4.2))
    s = s.union(wall).cut(cuff)
    s = s.cut(cyl(2.6, 0, 60, GSR_HOLE))
    for dx in (-4.5, 4.5):
        s = s.cut(box(GSR_HOLE[0] + dx, GSR_HOLE[1], SENSE_Z1 - CUFF_DEPTH - 0.6, 1.6, 3.5, 3))
    # 指尖取出凹口（每個指套一個）
    for dy in (-CUFF_SIZE[1] / 4, CUFF_SIZE[1] / 4):
        s = s.cut(cyl(5, SENSE_Z1 - CUFF_DEPTH + 2.0, SENSE_Z1 + 1, (CUFF_C[0] + CUFF_SIZE[0] / 2, CUFF_C[1] + dy)))

    # 上蓋線穿過的槽（靠鉸鏈，正下方是 J8 和走線夾 180°）
    s = s.cut(sector(PASS_R[0], PASS_R[1], PASS_ANG[0], PASS_ANG[1], SENSE_Z0 - 1, SENSE_Z1 + 1))
    # 鎖到底殼的 3 個沉頭孔
    for a in DECK_SCREW_ANG:
        xy = polar(DECK_SCREW_R, a)
        s = s.cut(cyl(1.2, SENSE_Z0 - 1, SENSE_Z1 + 1, xy))
        s = s.cut(cyl(2.2, SENSE_Z1 - 1.0, SENSE_Z1 + 1, xy))
    # 卡扣臂缺口
    s = s.cut(sector(LATCH_R0 - 0.8, DECK_R + 1, LATCH_ANG - 8.5, LATCH_ANG + 8.5,
                     SENSE_Z0 - 1, SENSE_Z1 + 1))
    # 撬口
    s = s.cut(sector(DECK_R - 1.5, DECK_R + 1, 250, 256, SENSE_Z1 - 1.2, SENSE_Z1 + 1))
    # 選配：霍爾感測器凹座（平台底面，正上方是上蓋面板背面的磁鐵）
    s = s.cut(radial_box(HALL_ANG, HALL_R, 5.0, 4.0, SENSE_Z0 - 1, SENSE_Z0 + 1.2))
    return s


# ---------------------------------------------------------------- 擴散罩
def diffuser():
    z_flange = AMOLED_Z1 - 0.6
    body = ring(26.2, 34.8, RING_Z1, z_flange)                 # 下方寬裙＋凸緣
    plug = ring(WIN_R0 + 0.2, WIN_R1 - 0.2, z_flange - 0.01, DECK_TOP)  # 嵌入窗口
    d = body.union(plug)
    d = d.cut(ring(27.4, 33.6, RING_Z1 - 1, z_flange - 0.6))    # 掏空下方（LED 通道）
    d = d.cut(ring(WIN_R0 + 1.2, WIN_R1 - 1.2, z_flange - 1, DECK_TOP - DIFF_SKIN))
    for a in (45, 135, 225, 315):                               # 讓開頂板支架
        d = d.cut(radial_box(a, (WIN_R0 + WIN_R1) / 2, 2.8, 10, AMOLED_Z1 - 0.01, DECK_TOP + 1))
    return d


# ---------------------------------------------------------------- 燈環壓環＋螢幕壓片
def ring_clamp():
    c = ring(AMOLED_D / 2 + 0.4, 37.0, CLAMP_Z0, RING_Z0)
    for a in CLAMP_SCREW_ANG:
        xy = polar(CLAMP_SCREW_R, a)
        c = c.union(cyl(3.2, CLAMP_Z0, RING_Z0, xy))
        c = c.union(radial_box(a, 37.5, 5.6, 3, CLAMP_Z0, RING_Z0))
        c = c.cut(cyl(1.15, CLAMP_Z0 - 1, RING_Z0 + 1, xy))
        c = c.cut(cyl(2.1, CLAMP_Z0 - 1, CLAMP_Z0 + 1.0, xy))     # 螺絲頭沉孔
    c = c.cut(sector(20, 45, USB_NOTCH[0], USB_NOTCH[1], CLAMP_Z0 - 1, RING_Z0 + 1))
    # 燈環線穿線槽（封閉長孔，內外圈保留，壓環才不會斷成兩段）
    c = c.cut(sector(28.0, 33.5, WIRE_NOTCH[0], WIRE_NOTCH[1], CLAMP_Z0 - 1, RING_Z0 + 1))
    # 往下的腳＋壓住螢幕背面的壓片
    for a in LEG_ANG:
        r_mid = AMOLED_D / 2 + 0.4 + 0.75
        c = c.union(radial_box(a, r_mid, 6, 1.5, AMOLED_Z0, CLAMP_Z0 + 0.1))
        c = c.union(radial_box(a, (20.5 + r_mid + 0.75) / 2, 6, r_mid + 0.75 - 20.5,
                               AMOLED_Z0 - 1.6, AMOLED_Z0))
    return c


# ---------------------------------------------------------------- 顯示組翻轉進上蓋
def to_lid(shape):
    """顯示座標（正面朝上 z=DECK_TOP）→ 上蓋內（正面朝下 z=FACE_Z）"""
    return shape.mirror("XY", basePointVector=(0, 0, MIRROR_C / 2))


# ---------------------------------------------------------------- 參考零件（只給預覽，不列印）
def dummies():
    d = {}
    pcb = cyl(PCB_D / 2, PCB_Z0, PCB_Z1)
    for xy in H_HOLES:
        pcb = pcb.cut(cyl(1.6, PCB_Z0 - 1, PCB_Z1 + 1, xy))
    d["pcb"] = pcb
    # SuperMini（PCB 座標 y 往下 → CAD y 往上）
    d["supermini"] = box(0, 25, PCB_Z1 + 6.5, 18, 24, 13)
    d["c13"] = cyl(5, PCB_Z1, PCB_Z1 + C13_MAX_H, (-29, -18))
    d["amoled"] = to_lid(cyl(AMOLED_D / 2, AMOLED_Z0, AMOLED_Z1))
    led_r = (RING_ID + RING_OD) / 4
    d["ring"] = to_lid(ring(RING_ID / 2, RING_OD / 2, RING_Z0, RING_Z1).union(
        ring(led_r - 2.5, led_r + 2.5, RING_Z1 - 0.1, RING_Z1 + 1.6)))
    d["battery"] = box(BATT_C[0], BATT_C[1], FLOOR + 3, BATT[0] - 1, BATT[1] - 1, 6)
    d["boost"] = box(BOOST_C[0], BOOST_C[1], FLOOR + 1.5 + 2.5, BOOST[0] - 1, BOOST[1] - 1, 5)
    d["gsr"] = box(GSR_C[0], GSR_C[1], FLOOR + 3, GSR_BOARD[0] - 1, GSR_BOARD[1] - 1, 6)
    d["ppg"] = cyl(8, SENSE_Z1 - 1.6 - 3.4, SENSE_Z1 - 1.6, PPG_XY)
    d["motor"] = cyl(5, FLOOR, FLOOR + 2.7, MOTOR_XY)
    z_c = SENSE_Z1 - CUFF_DEPTH + CUFF_ITEM[2] / 2 + 0.01
    d["cuffs"] = box(CUFF_C[0], CUFF_C[1] - 10.6, z_c, *CUFF_ITEM).union(box(CUFF_C[0], CUFF_C[1] + 10.6, z_c, *CUFF_ITEM))
    return d


PARTS = {
    "bottom_shell": bottom_shell,
    "sensor_deck": sensor_deck,
    "top_lid": top_lid,
    "display_deck": lambda: to_lid(display_deck()),
    "diffuser": lambda: to_lid(diffuser()),
    "ring_clamp": lambda: to_lid(ring_clamp()),
}
LID_PARTS = {"top_lid", "display_deck", "diffuser", "ring_clamp"}

# 列印方向（STL）：上蓋、感測平台翻過來頂面朝下；螢幕面板、擴散罩在上蓋裡本來就是正面朝下
PRINT_FLIP = {"top_lid", "sensor_deck"}


def build_all():
    return {k: f() for k, f in PARTS.items()}


if __name__ == "__main__":
    parts = build_all()
    os.makedirs(os.path.join(HERE, "stl"), exist_ok=True)
    os.makedirs(os.path.join(HERE, "step"), exist_ok=True)
    asm = cq.Assembly()
    colors = {"bottom_shell": "gray", "sensor_deck": "gray", "top_lid": "gray",
              "display_deck": "gray", "diffuser": "white", "ring_clamp": "black"}
    for name, shape in parts.items():
        cq.exporters.export(shape, os.path.join(HERE, "step", f"{name}.step"))
        out = shape
        if name in PRINT_FLIP:
            out = shape.rotate((0, 0, 0), (1, 0, 0), 180)
        cq.exporters.export(out, os.path.join(HERE, "stl", f"{name}.stl"),
                            tolerance=0.02, angularTolerance=0.15)
        asm.add(shape, name=name, color=cq.Color(colors[name]))
        bb = shape.val().BoundingBox()
        print(f"{name:13s} {bb.xlen:6.1f} x {bb.ylen:6.1f} x {bb.zlen:5.1f} mm  "
              f"volume {shape.val().Volume() / 1000:6.1f} cm3  valid={shape.val().isValid()}")
    # 鉸鏈軸（參考用：實際用 1.75 mm 線材或 M2×35 螺絲，不用印）
    pin = ycyl(0.875, -HINGE_HALF - 1, HINGE_HALF + 1)
    asm.add(pin, name="hinge_pin_ref", color=cq.Color("orange"))
    asm.save(os.path.join(HERE, "step", "assembly.step"))

    # 翻開 100° 的組合，方便在 Onshape 看翻蓋的樣子
    def opened(sh, ang=100):
        return sh.rotate((HINGE_X, 0, HINGE_Z), (HINGE_X, 1, HINGE_Z), -ang)
    asm_open = cq.Assembly()
    for name, shape in parts.items():
        asm_open.add(opened(shape) if name in LID_PARTS else shape,
                     name=name, color=cq.Color(colors[name]))
    asm_open.add(pin, name="hinge_pin_ref", color=cq.Color("orange"))
    asm_open.save(os.path.join(HERE, "step", "assembly_open.step"))
