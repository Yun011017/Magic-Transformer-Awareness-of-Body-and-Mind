"""
變身器外殼（寶盒式翻蓋：螢幕和燈環在底殼的平台上，打開上蓋才看得到）參數化模型，CadQuery 2.x。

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
C13_MAX_H = 20.0        # 1000 µF 允許最高（從 PCB 正面算）

# ── 外形 ─────────────────────────────────────────────
PCB_D = 85.0
WALL = 3.0
R_IN = 46.0             # 殼內半徑：PCB 半徑 42.5 + 3.5 mm 走線溝
R_OUT = R_IN + WALL     # 49 → 外徑 98
FLOOR = 2.5             # 底板厚

PCB_Z0 = 13.0           # PCB 底面高度
PCB_Z1 = PCB_Z0 + 1.6
SUPERMINI_TOP = PCB_Z1 + 13.0           # 27.6
TOP_T = 2.0             # 螢幕平台板厚
DECK_TOP = 46.0         # 螢幕平台頂面（螢幕、擴散罩在這一面）
AMOLED_Z1 = DECK_TOP - TOP_T            # 44.0
AMOLED_Z0 = AMOLED_Z1 - AMOLED_T        # 29.5（SuperMini 頂端上方留 1.9 mm）
Z_SPLIT = 48.0          # 上蓋／底殼分模面（平台上方留 2 mm）
LID_T = 3.0             # 素面上蓋厚
Z_TOP = Z_SPLIT + LID_T                 # 51 總高
DECK_R = R_IN - 0.3     # 平台外半徑

# 燈環疊層（上蓋內）
DIFF_SKIN = 1.0                          # 擴散罩頂皮厚
RING_Z1 = 39.1                           # 燈環 PCB 頂面（LED 底）
RING_Z0 = RING_Z1 - 1.6                  # 37.5 燈環 PCB 底面
CLAMP_T = 2.0
CLAMP_Z0 = RING_Z0 - CLAMP_T             # 35.5（C13 20 mm → 34.6，留 0.9）
WIN_R0, WIN_R1 = 27.5, 33.5              # 頂板上的燈光窗
TUBE_R0, TUBE_R1 = AMOLED_D / 2 + 0.2, AMOLED_D / 2 + 1.8   # 螢幕定位筒
TUBE_Z0 = 38.5

# 上蓋插入環（定位用，蓋上時卡進底殼口內，停在平台上方 0.3 mm）
PLUG_R0, PLUG_R1 = 44.2, R_IN - 0.2
PLUG_Z0 = DECK_TOP + 0.3

# 鉸鏈（在 180°，左側）：軸平行 y，在殼外 2.5 mm、分模面高度
HINGE_ANG = 180
HINGE_X = -(R_OUT + 2.5)       # -51.5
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
LATCH_Z0 = 39.0                # 臂長 9 mm，彎曲應變約 1.1%

# 位置（CAD 座標）
H_HOLES = [(sx * 27.6, sy * 27.6) for sx in (-1, 1) for sy in (-1, 1)]
PPG_XY = (29.0, 0.0)
GSR_E = [(25.0, 20.0), (25.0, -20.0)]
MOTOR_XY = (37.0, -16.0)
BATT_C = (-18.5, 0.25)          # 電池口袋中心
BOOST_C = (0.0, -33.4)          # 升壓模組中心（USB-C 朝 −y 外牆）
GSR_C = (9.0, 20.0)
USB_SUPERMINI = dict(ang=90, w=13.0, h=8.0, zc=PCB_Z1 + 10.5)
USB_BOOST = dict(ang=-90, w=12.5, h=7.0, zc=7.2)
SWITCH = dict(ang=110, w=7.5, h=3.2, zc=7.5)
WIRE_GUIDES = [13, -60, 180, 75]  # 牆上走線夾角度
CLAMP_SCREW_ANG = [-30, 90, 225]
CLAMP_SCREW_R = 40.0
LEG_ANG = [40, 150, -80]         # 螢幕背面壓片
USB_NOTCH = (-135, -100)         # AMOLED USB-C 彎頭線出口（朝 J6）
WIRE_NOTCH = (168, 190)          # 燈環三條線穿線槽（正下方就是 J8）
DECK_SCREW_ANG = [45, 165, 285]  # 平台鎖在底殼的 3 顆 M2 螺絲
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
    """環形扇區 a0→a1（度，逆時針）"""
    pts_out = [polar(r1, a0 + (a1 - a0) * i / 24) for i in range(25)]
    pts_in = [polar(r0, a1 - (a1 - a0) * i / 24) for i in range(25)]
    return (cq.Workplane("XY").workplane(offset=z0)
            .polyline(pts_out + pts_in).close().extrude(z1 - z0))


def radial_box(ang, r_mid, tang_w, rad_w, z0, z1):
    b = box(0, 0, 0, rad_w, tang_w, z1 - z0)
    return (b.rotate((0, 0, 0), (0, 0, 1), ang)
            .translate((*polar(r_mid, ang), (z0 + z1) / 2)))


def wall_opening(ang, w, h, zc, r_in=R_IN - 2, r_out=R_OUT + 2):
    """穿牆圓角矩形開口"""
    depth = r_out - r_in
    s = (cq.Workplane("YZ").rect(w, h).extrude(depth)
         .edges("|X").fillet(min(w, h) / 2 - 0.01)
         .translate((r_in, 0, zc)))
    return s.rotate((0, 0, 0), (0, 0, 1), ang)


# ---------------------------------------------------------------- 底殼
def bottom_shell():
    s = cyl(R_OUT, 0, Z_SPLIT).cut(cyl(R_IN, FLOOR, Z_SPLIT + 1))
    s = s.faces("<Z").edges().fillet(2.0)

    # PCB 銅柱（M3 熱熔螺母 Ø4.0×6）
    for xy in H_HOLES:
        s = s.union(cyl(3.5, FLOOR - 0.1, PCB_Z0, xy))
        s = s.cut(cyl(2.0, PCB_Z0 - 6, PCB_Z0 + 1, xy))

    # PPG：內側口袋＋穿底窗＋外側手指槽
    s = s.union(cyl(9.5, FLOOR - 0.1, FLOOR + 4, PPG_XY))
    s = s.cut(cyl(8.3, FLOOR, FLOOR + 5, PPG_XY))
    s = s.cut(cyl(7.0, -1, FLOOR + 1, PPG_XY))
    trough = (cq.Workplane("XY").workplane(offset=-1)
              .center(34.5, 0).slot2D(41, 18).extrude(1 + 1.2))
    s = s.cut(trough)

    # GSR 電極：M3 不鏽鋼圓頭螺絲，外側定位凹窩，內側六角螺母座
    for xy in GSR_E:
        s = s.cut(cyl(5.75, -1, 0.8, xy))
        s = s.union(cyl(4.5, FLOOR - 0.1, FLOOR + 3, xy))
        s = s.cut(cyl(1.65, -1, FLOOR + 4, xy))
        hexnut = (cq.Workplane("XY").workplane(offset=FLOOR + 3 - 2.6)
                  .center(*xy).polygon(6, 6.4).extrude(3))
        s = s.cut(hexnut)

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

    # 牆上走線夾：兩條直肋，頂端有勾，線塞在中間（PCB 外緣與牆之間 3.5 mm 溝）
    for ang in WIRE_GUIDES:
        for side in (-1, 1):
            off = math.degrees(3.6 / R_IN) * side
            s = s.union(radial_box(ang + off, R_IN - 1.1, 1.2, 2.4, FLOOR, 30.0))
            for zc in (8, 19, 27):
                s = s.union(radial_box(ang + off * 0.69, R_IN - 2.0, 1.2, 0.8, zc, zc + 3))

    # 螢幕平台的螺絲柱（貼牆，頂面 = 平台底面，M2 自攻 Ø1.8）
    for a in DECK_SCREW_ANG:
        xy = polar(DECK_SCREW_R, a)
        post = cyl(3.0, AMOLED_Z1 - 8, AMOLED_Z1, xy)
        gus = (cq.Workplane("XY").workplane(offset=AMOLED_Z1 - 14).center(*xy)
               .circle(0.5).workplane(offset=6).circle(3.0).loft())
        p = post.union(gus).union(radial_box(a, DECK_SCREW_R + 2, 6, 4, AMOLED_Z1 - 8, AMOLED_Z1))
        p = p.intersect(cyl(R_IN + 0.5, 0, 60))
        s = s.union(p)
        s = s.cut(cyl(0.9, AMOLED_Z1 - 7, AMOLED_Z1 + 1, xy))

    # 鉸鏈：底殼兩個關節（兩側），中間讓給上蓋關節
    for sgn in (-1, 1):
        y0, y1 = sorted((sgn * (LID_KNUCKLE_HALF + KNUCKLE_GAP), sgn * HINGE_HALF))
        zb = HINGE_Z - 7.0
        blk = box((HINGE_X - 44.0) / 2, (y0 + y1) / 2, (zb + HINGE_Z) / 2,
                  abs(HINGE_X + 44.0), y1 - y0, HINGE_Z - zb)
        # 下方斜撐
        gus = (cq.Workplane("XZ").workplane(offset=-y0)
               .polyline([(HINGE_X, zb), (-46.0, zb), (-46.0, zb - 6.0)]).close()
               .extrude(-(y1 - y0)))
        k = ycyl(KNUCKLE_R, y0, y1).union(blk).union(gus)
        k = k.cut(cyl(R_IN, FLOOR, 60))
        s = s.union(k)
    s = s.cut(ycyl(KNUCKLE_R + 0.4, -LID_KNUCKLE_HALF - KNUCKLE_GAP, LID_KNUCKLE_HALF + KNUCKLE_GAP))
    s = s.cut(ycyl(PIN_D / 2, -HINGE_HALF - 1, HINGE_HALF + 1))

    # 卡扣凹槽（上蓋卡勾卡進來）＋外側拇指凹口
    s = s.cut(radial_box(LATCH_ANG, R_IN + 0.6, LATCH_W + 2, 2.4, LATCH_Z0 + 0.2, LATCH_Z0 + 2.8))
    thumb = (cq.Workplane("YZ").ellipse(9, 3.5).extrude(6).translate((R_OUT - 2.0, 0, Z_SPLIT)))
    s = s.cut(thumb.rotate((0, 0, 0), (0, 0, 1), LATCH_ANG))

    # 底部止滑腳
    for a in (55, 145, 215, 305):
        s = s.union(cyl(4.0, -1.2, 0.5, polar(41, a)))

    # 方向記號：底板內側一個箭頭指向 SuperMini USB-C 開口
    arrow = (cq.Workplane("XY").workplane(offset=FLOOR - 0.1)
             .polyline([(-3, 2), (3, 2), (0, 7)]).close().extrude(0.7)
             .translate((-25, 30, 0)))
    s = s.union(arrow)
    return s


# ---------------------------------------------------------------- 上蓋（素面）
def top_lid():
    s = cyl(R_OUT, Z_SPLIT, Z_TOP)
    s = s.faces(">Z").edges().fillet(2.0)
    # 插入環
    s = s.union(ring(PLUG_R0, PLUG_R1, PLUG_Z0, Z_SPLIT + 0.1))

    # 鉸鏈：上蓋中間關節
    blk = box((HINGE_X - 44.0) / 2, 0, (HINGE_Z + Z_TOP) / 2,
              abs(HINGE_X + 44.0), 2 * LID_KNUCKLE_HALF, Z_TOP - HINGE_Z)
    k = ycyl(KNUCKLE_R, -LID_KNUCKLE_HALF, LID_KNUCKLE_HALF).union(blk)
    k = k.cut(cyl(PLUG_R0, HINGE_Z - 5, HINGE_Z))
    s = s.union(k)
    for sgn in (-1, 1):   # 讓開底殼關節
        y0, y1 = sorted((sgn * LID_KNUCKLE_HALF, sgn * (HINGE_HALF + 1)))
        s = s.cut(ycyl(KNUCKLE_R + 0.4, y0, y1))
    s = s.cut(ycyl(PIN_D / 2, -HINGE_HALF - 1, HINGE_HALF + 1))

    # 卡扣：從上蓋垂下來的彈性臂，穿過平台邊的缺口，底端斜面卡勾扣住底殼內牆
    half_w = LATCH_W / 2
    s = s.cut(radial_box(LATCH_ANG, (PLUG_R0 - 0.2 + PLUG_R1 + 0.2) / 2, LATCH_W + 1.6,
                         PLUG_R1 - PLUG_R0 + 0.4, PLUG_Z0 - 1, Z_SPLIT))
    arm = radial_box(LATCH_ANG, PLUG_R0 + LATCH_T / 2, LATCH_W, LATCH_T, LATCH_Z0, Z_SPLIT + 0.1)
    r_a = PLUG_R0 + LATCH_T
    hook = (cq.Workplane("XZ")
            .polyline([(r_a - 0.1, LATCH_Z0), (R_IN + LATCH_HOOK, LATCH_Z0 + 1.2),
                       (R_IN + LATCH_HOOK, LATCH_Z0 + 1.8), (r_a - 0.1, LATCH_Z0 + 3.0)]).close()
            .extrude(half_w, both=True)
            .rotate((0, 0, 0), (0, 0, 1), LATCH_ANG))
    s = s.union(arm).union(hook)

    # 選配：開蓋偵測磁鐵（Ø6×2 釹磁鐵）凹槽，在上蓋內側，上面留 0.8 mm
    s = s.cut(cyl(3.1, Z_SPLIT - 1, Z_SPLIT + 2.2, polar(HALL_R, HALL_ANG)))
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
    s = s.cut(sector(PLUG_R0 - 0.8, DECK_R + 1, LATCH_ANG - 8.5, LATCH_ANG + 8.5,
                     AMOLED_Z1 - 1, DECK_TOP + 1))
    # 拆平台用的撬口（螺絲起子插這裡往上撬）
    s = s.cut(sector(DECK_R - 1.5, DECK_R + 1, 200, 206, DECK_TOP - 1.2, DECK_TOP + 1))
    # 選配：霍爾感測器（TO-92／SOT-23 小板）凹座，在平台底面，正上方是上蓋磁鐵
    s = s.cut(radial_box(HALL_ANG, HALL_R, 5.0, 4.0, AMOLED_Z1 - 1, AMOLED_Z1 + 1.2))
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
        c = c.union(radial_box(a, 37.5, 6.4, 3, CLAMP_Z0, RING_Z0))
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
    d["amoled"] = cyl(AMOLED_D / 2, AMOLED_Z0, AMOLED_Z1)
    led_r = (RING_ID + RING_OD) / 4
    d["ring"] = ring(RING_ID / 2, RING_OD / 2, RING_Z0, RING_Z1).union(
        ring(led_r - 2.5, led_r + 2.5, RING_Z1 - 0.1, RING_Z1 + 1.6))
    d["battery"] = box(BATT_C[0], BATT_C[1], FLOOR + 3, BATT[0] - 1, BATT[1] - 1, 6)
    d["boost"] = box(BOOST_C[0], BOOST_C[1], FLOOR + 1.5 + 2.5, BOOST[0] - 1, BOOST[1] - 1, 5)
    d["gsr"] = box(GSR_C[0], GSR_C[1], FLOOR + 3, GSR_BOARD[0] - 1, GSR_BOARD[1] - 1, 6)
    d["ppg"] = cyl(8, FLOOR, FLOOR + 3.5, PPG_XY)
    d["motor"] = cyl(5, FLOOR, FLOOR + 2.7, MOTOR_XY)
    return d


PARTS = {
    "bottom_shell": bottom_shell,
    "top_lid": top_lid,
    "display_deck": display_deck,
    "diffuser": diffuser,
    "ring_clamp": ring_clamp,
}

# 列印方向：上蓋、擴散罩翻過來（頂面朝下）
PRINT_FLIP = {"top_lid", "diffuser", "display_deck"}


def build_all():
    return {k: f() for k, f in PARTS.items()}


if __name__ == "__main__":
    parts = build_all()
    os.makedirs(os.path.join(HERE, "stl"), exist_ok=True)
    os.makedirs(os.path.join(HERE, "step"), exist_ok=True)
    asm = cq.Assembly()
    colors = {"bottom_shell": "gray", "top_lid": "gray", "display_deck": "gray",
              "diffuser": "white", "ring_clamp": "black"}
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
        asm_open.add(opened(shape) if name == "top_lid" else shape,
                     name=name, color=cq.Color(colors[name]))
    asm_open.add(pin, name="hinge_pin_ref", color=cq.Color("orange"))
    asm_open.save(os.path.join(HERE, "step", "assembly_open.step"))
