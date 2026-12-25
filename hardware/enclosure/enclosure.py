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
VERSION = "v19"          # 目前版本（只記在這裡和 README 的版本表，檔名不帶版本號）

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
GSR_BOARD = (21.6, 21.6)  # GSR 小板實測 21×20（v16），做成正方形兩個方向都放得進去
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
# v12：實際是用排針直接平焊（中間只隔排針的黑色塑膠 2.5 mm），不是插在排母上
SUPERMINI_STANDOFF = 2.5                # 排針塑膠
SUPERMINI_T = 1.0                       # SuperMini 板厚
USBC_H = 3.2                            # USB-C 母座高度
SUPERMINI_TOP = PCB_Z1 + SUPERMINI_STANDOFF + SUPERMINI_T + USBC_H   # 21.3
# ── 顯示組（螢幕面板、AMOLED、燈環、擴散罩、壓環）先在「顯示座標」裡建：
#    面板正面朝上、在 z = DECK_TOP。最後整組上下翻轉裝進上蓋（正面朝下）。
TOP_T = 2.0             # 面板厚
DECK_TOP = 46.0         # 顯示座標：面板正面
AMOLED_Z1 = DECK_TOP - TOP_T            # 44.0
AMOLED_Z0 = AMOLED_Z1 - AMOLED_T        # 29.5
DECK_R = R_IN - 0.3     # 面板／平台外半徑

# ── 實際高度 ────────────────────────────────────────
SENSE_Z0 = 41.5         # 感測平台底面（v16 再加高 6：指套扣著按扣頭要收得下，收納格 14 mm 深，格底 29.5 不變）
SENSE_Z1 = SENSE_Z0 + 2.0               # 43.5 感測平台頂面
Z_SPLIT = SENSE_Z1 + 2.0                # 45.5 上蓋／底殼分模面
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
CUFF_C, CUFF_SIZE, CUFF_DEPTH = (-20.5, 2.0), (32.0, 43.0), 14.0   # v16：8 → 14（指套 10＋按扣頭約 6，軟的會壓扁一點）
CUFF_ITEM = (30.0, 20.0, 10.0)   # 一個指套（x, y, 厚）
GSR_HOLE = (-20.5, 2.0)         # GSR 指套線從收納格底部中間出來
GSR_HOLE_D = 20.0               # v16：按扣頭（實測 Ø18）從底下穿上來，留 2 mm
PASS_ANG = (172, 200)           # 上蓋→底殼的線從鉸鏈旁邊穿過兩片平台
PASS_R = (40.5, 45.2)
MOTOR_XY = (37.0, -16.0)
BATT_C = (-17.5, 0.25)          # 電池口袋中心（v8 往內 0.5，角落離底部圓角遠一點）
BOOST_C = (0.0, -33.4)          # 升壓模組中心（USB-C 朝 −y 外牆）
GSR_C = (11.0, 19.0)            # v16：板子改成 21×20，位置挪開電池擋邊和 PCB 螺絲柱
USB_SUPERMINI = dict(ang=90, w=13.0, h=8.0, zc=PCB_Z1 + SUPERMINI_STANDOFF + SUPERMINI_T + USBC_H / 2)   # 中心 z 19.7
# v13：依實物修正——模組的 USB-C 不在板子正中間，從外面看偏右、偏低。
# 開口中心往右（外面看）移 2.5 mm、底邊降到底板面，寬 13、高 8
# v18：實物上 USB-C 還是被擋一半，開口往前（卡扣那側，+x）再加寬 4 mm，左緣不動
USB_BOOST = dict(ang=-90 + math.degrees(4.5 / R_IN), w=17.0, h=8.0, zc=FLOOR + 4.0)
SWITCH = dict(ang=110, w=7.5, h=3.2, zc=7.5)
WIRE_GUIDES = [20, -60, 180, 75]  # v6：13°→20°，離卡扣槽遠一點  # 牆上走線夾角度
CLAMP_SCREW_ANG = [-30, 90, 245]
CLAMP_SCREW_R = 40.0
LEG_ANG = [40, 130, -80]         # 螢幕背面壓片
USB_NOTCH = (190, 222)           # AMOLED USB-C 彎頭線出口（朝鉸鏈）
WIRE_NOTCH = (155, 190)          # 燈環焊點區（v15：實物焊點在 172°–200°，跟 USB-C 缺口連成一個開口）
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
Z_DOME = Z_SPLIT + 22.0   # 67.5 上蓋外頂高度（總高）
LID_OUT_PTS = [(0, Z_SPLIT), (R_RIM, Z_SPLIT), (R_RIM, Z_SPLIT + 7.0), (34.0, Z_DOME), (0, Z_DOME)]
LID_OUT_R = [0, 0, 12.0, 14.0, 0]
# 上蓋內腔：面板（到 z 43）需要直壁 R_IN，上面只剩螢幕和壓片，內腔跟著圓頂縮
LID_IN_PTS = [(0, Z_SPLIT - 1), (R_IN, Z_SPLIT - 1), (R_IN, Z_SPLIT + 9.5), (32.0, Z_TOP - 2.0), (0, Z_TOP - 2.0)]
LID_IN_R = [0, 0, 6.0, 8.0, 0]

# 貝殼波浪：殼面本身高低起伏，像扇貝一樣從鉸鏈那一側（殼頂）放射出去（v11，取代 v9–v10 的凸條）
# 做法：在旋轉外形的每一點，沿法線往外推 WAVE_A·(½+½cos) 的量，再用整張點陣內插成「一片」B-spline 曲面。
# 只往外推，所以牆不會變薄；接合處、殼頂、鉸鏈那側和上蓋頂中心都慢慢收平。
WAVE_UMBO = (-50.0, 0.0)         # 波浪的放射中心（扇貝的殼頂）
WAVE_A = 2.2                     # 波峰高度
WAVE_PITCH = 15.0                # 波峰間隔（度，從殼頂看）
WAVE_CREST0 = 7.5                # 波峰角度：±7.5、±22.5 …（0° 是波谷，正好是前面的把手）
WAVE_UMBO_FADE = (20.0, 34.0)    # 離殼頂這段距離內從平滑慢慢長出波浪
WAVE_FAN_FADE = (72.0, 88.0)     # 往鉸鏈兩側的角度慢慢收平


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def wave_height(x, y):
    dx, dy = x - WAVE_UMBO[0], y - WAVE_UMBO[1]
    rho = math.hypot(dx, dy)
    phi = math.degrees(math.atan2(dy, dx))
    w = 0.5 + 0.5 * math.cos(math.radians((phi - WAVE_CREST0) * 360.0 / WAVE_PITCH))
    return WAVE_A * w * smoothstep(*WAVE_UMBO_FADE, rho) * (1 - smoothstep(*WAVE_FAN_FADE, abs(phi)))


def profile_polyline(pts, radii, step=0.25):
    """倒好圓角的剖面，照順序取點 [(r, z)]（逆時針）"""
    edges = rounded_profile(pts, radii).val().Edges()
    ring = []
    cur = edges.pop(0)
    fwd = True
    while True:
        n = max(2, int(cur.Length() / step))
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
    return [(p.x, p.z) for p in ring]


def wavy_revolved(pts, radii, keep, fade, row_step=1.0, nang=360):
    """把旋轉外形換成有波浪的實體。keep(r, z)：剖面上哪一段要做成波浪面（其餘兩端必須是水平面上的圓，
    會變成平的蓋子）；fade(x, y, z)：0–1，波浪在哪裡收平（兩端一定要是 0）。"""
    from OCP.TColgp import TColgp_Array2OfPnt
    from OCP.gp import gp_Pnt, gp_Pln, gp_Dir
    from OCP.GeomAPI import GeomAPI_PointsToBSplineSurface
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_Sewing, BRepBuilderAPI_MakeSolid
    from OCP.TopoDS import TopoDS
    prof = profile_polyline(pts, radii)
    k = [keep(r, z) for r, z in prof]
    i0 = k.index(False)
    prof, k = prof[i0:] + prof[:i0], k[i0:] + k[:i0]
    seg = [p for p, kk in zip(prof, k) if kk]
    rows, acc = [], 0.0
    for i, (r, z) in enumerate(seg):
        if i:
            acc += math.dist(seg[i - 1], (r, z))
        if 0 < i < len(seg) - 1 and acc < row_step:
            continue
        acc = 0.0
        a, b = seg[max(i - 1, 0)], seg[min(i + 1, len(seg) - 1)]
        L = math.dist(a, b)
        rows.append((r, z, (b[1] - a[1]) / L, -(b[0] - a[0]) / L))     # 往外的法向量
    arr = TColgp_Array2OfPnt(1, nang, 1, len(rows))
    for j in range(nang):
        c, sn = math.cos(2 * math.pi * j / nang), math.sin(2 * math.pi * j / nang)
        for i, (r, z, nr, nz) in enumerate(rows):
            x, y = r * c, r * sn
            d = wave_height(x, y) * fade(x, y, z)
            arr.SetValue(j + 1, i + 1, gp_Pnt(x + nr * c * d, y + nr * sn * d, z + nz * d))
    api = GeomAPI_PointsToBSplineSurface()
    api.Interpolate(arr, True)                                           # 繞一圈是週期的，沒有接縫折線
    face = cq.Face(BRepBuilderAPI_MakeFace(api.Surface(), 1e-6).Face())
    faces = [face]
    for e in face.Edges():
        if e.IsClosed():                                                 # 兩端的圓 → 平的蓋子（高度用剖面上的精確值）
            zb = e.BoundingBox().zmin
            z0 = min((rows[0][1], rows[-1][1]), key=lambda z: abs(z - zb))
            faces.append(cq.Face(BRepBuilderAPI_MakeFace(gp_Pln(gp_Pnt(0, 0, z0), gp_Dir(0, 0, 1)),
                                                         cq.Wire.assembleEdges([e]).wrapped, True).Face()))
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


def shell_outer():
    """底殼外形（有波浪）：底面 r ≤ 38 是平的蓋子，波浪在 z 4–9 長出來、分模面下 9–5 收平（上緣的溝、卡扣、拇指凹口都在平的那段）"""
    return wavy_revolved(SHELL_OUT_PTS, SHELL_OUT_R,
                         lambda r, z: r > 38.0 and (z < Z_SPLIT - 1e-6 or r > R_RIM - 0.01),
                         lambda x, y, z: smoothstep(4.0, 9.0, z) * (1 - smoothstep(Z_SPLIT - 9.0, Z_SPLIT - 5.0, z)))


def lid_outer():
    """上蓋外形（有波浪）：頂上 r ≤ 4 是平的小圓片，波浪在分模面上 1–4 長出來、頂中心 r 4–18 慢慢收平"""
    return wavy_revolved(LID_OUT_PTS, LID_OUT_R,
                         lambda r, z: r > 4.0 and (z > Z_SPLIT + 1e-6 or r > R_RIM - 0.01),
                         lambda x, y, z: smoothstep(Z_SPLIT + 1.0, Z_SPLIT + 4.0, z) * smoothstep(4.0, 18.0, math.hypot(x, y)))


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
    s = shell_outer().cut(revolved(SHELL_IN_PTS, SHELL_IN_R))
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
    for o in (USB_BOOST,):   # v19：SuperMini 燒錄孔不開（實物墊得比較高對不準），燒程式要開蓋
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
        for zc in (9, 20, 31, 37):   # v16 平台加高，多一根橫樑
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

    # v17：拿掉底部 4 個止滑腳，底面整片平的（要止滑可以貼矽膠腳墊）

    # 方向記號：底板內側一個箭頭指向 SuperMini USB-C 開口
    arrow = (cq.Workplane("XY").workplane(offset=FLOOR - 0.1)
             .polyline([(-3, 2), (3, 2), (0, 7)]).close().extrude(0.7)
             .translate((-25, 30, 0)))
    s = s.union(arrow)
    return s


# ---------------------------------------------------------------- 上蓋（外面素面，裡面裝螢幕面板）
def top_lid():
    # v8：圓頂外形、內腔都用剖面旋轉做
    s = lid_outer().cut(revolved(LID_IN_PTS, LID_IN_R))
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
        # 用比外形小一圈的旋轉體切齊（埋在牆裡），不要和有波浪的外表面剛好重合
        inner_skin = [(0, Z_SPLIT), (R_RIM - 1.0, Z_SPLIT), (R_RIM - 1.0, Z_SPLIT + 7.0), (34.0, Z_DOME - 1.0), (0, Z_DOME - 1.0)]
        s = s.union(post.intersect(cyl(R_IN + 1.5, 0, 80)).intersect(revolved(inner_skin, LID_OUT_R)))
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
    s = s.cut(cyl(GSR_HOLE_D / 2, 0, 80, GSR_HOLE))
    # 束線帶孔：放在大孔右邊，兩個孔夾住從格底下面走過來的線（線在格底下面綁住，拉力不會傳到按扣）
    for dy in (-3.0, 3.0):
        s = s.cut(box(GSR_HOLE[0] + GSR_HOLE_D / 2 + 3.0, GSR_HOLE[1] + dy, SENSE_Z1 - CUFF_DEPTH - 0.6, 3.5, 1.6, 3))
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
    # v15：燈環焊點區直接開到外緣，和 USB-C 缺口連成一個 155°–222° 的大缺口（壓環變 C 形，3 顆螺絲照樣壓住）
    c = c.cut(sector(20, 45, WIRE_NOTCH[0], USB_NOTCH[0] + 1, CLAMP_Z0 - 1, RING_Z0 + 1))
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
    h = SUPERMINI_TOP - PCB_Z1
    d["supermini"] = box(0, 25, PCB_Z1 + h / 2, 18, 24, h)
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
