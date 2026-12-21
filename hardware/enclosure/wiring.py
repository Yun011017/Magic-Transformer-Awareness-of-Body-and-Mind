"""
內部走線示意圖（俯視、透視）→ images/07_wiring.png
方向和 PCB README 的尺寸圖一樣：SuperMini USB-C 在上方。
"""
import math
import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Circle, Rectangle, Wedge
from matplotlib import font_manager
import enclosure as E

for f in ("WenQuanYi Zen Hei", "Noto Sans CJK TC", "Microsoft JhengHei"):
    if any(f in x.name for x in font_manager.fontManager.ttflist):
        plt.rcParams["font.family"] = f
        break

HERE = os.path.dirname(os.path.abspath(__file__))
P = E.polar

fig, ax = plt.subplots(figsize=(11, 11), dpi=130)
ax.set_aspect("equal")
ax.set_xlim(-66, 66)
ax.set_ylim(-64, 68)
ax.axis("off")

# 殼與 PCB
ax.add_patch(Circle((0, 0), E.R_RIM, fc="#f8d7e0", ec="#555", lw=2))
# GSR 指套線收納溝（底殼上緣）
for a0, a1 in E.GSR_CH_ARCS:
    ax.add_patch(Wedge((0, 0), E.GSR_CH_R[1], a0, a1, width=E.GSR_CH_R[1] - E.GSR_CH_R[0],
                       fc="#80deea", ec="#006064", alpha=0.7))
ax.text(*P(54.5, 280), "GSR 線收納溝", fontsize=8, color="#006064", ha="center", rotation=10)
ax.plot(*zip(P(E.R_IN - 2, E.GSR_CH_LINK), P(E.GSR_CH_R[0] + 1, E.GSR_CH_LINK)), color="#006064", lw=5)
ax.add_patch(Circle((0, 0), E.R_IN, fc="#f7f8fa", ec="#888", lw=1))
ax.add_patch(Circle((0, 0), E.PCB_D / 2, fc="#dff0e3", ec="#2e7d32", lw=1.2, alpha=0.8))
for xy in E.H_HOLES:
    ax.add_patch(Circle(xy, 3.5, fc="#bbb", ec="#666"))
# 上蓋元件（虛線）
ax.add_patch(Circle((0, 0), E.AMOLED_D / 2, fc="none", ec="#222", ls="--", lw=1.2))
ax.add_patch(Wedge((0, 0), E.RING_OD / 2, 0, 360, width=(E.RING_OD - E.RING_ID) / 2,
                   fc="none", ec="#2e7d32", ls="--", lw=1.2))
ax.text(0, 2, "AMOLED（上蓋內側）", ha="center", fontsize=10)
ax.text(0, -28.5, "WS2812B 燈環（上蓋內側）", ha="center", fontsize=8, color="#2e7d32")

# 底層零件（淡色）
def rect(c, size, color, label):
    ax.add_patch(Rectangle((c[0] - size[0] / 2, c[1] - size[1] / 2), *size,
                           fc=color, ec="#444", alpha=0.35, lw=0.8))
    ax.text(*c, label, ha="center", va="center", fontsize=8)

rect(E.BATT_C, E.BATT, "#f2b84b", "鋰電池\n503040")
rect(E.BOOST_C, E.BOOST, "#d9534f", "充電升壓")
rect(E.GSR_C, E.GSR_BOARD, "#5bc0de", "Grove\nGSR 板")
ax.add_patch(Circle(E.PPG_XY, 8, fc="#c2185b", alpha=0.35, ec="#444"))
ax.text(*E.PPG_XY, "PPG\n（感測平台）", ha="center", va="center", fontsize=7)
cx, cy = E.CUFF_C
ax.add_patch(Rectangle((cx - E.CUFF_SIZE[0] / 2, cy - E.CUFF_SIZE[1] / 2), *E.CUFF_SIZE,
                       fc="#80deea", alpha=0.35, ec="#006064", ls="--"))
ax.text(cx, cy + 8, "GSR 指套\n收納格", ha="center", fontsize=7, color="#006064")
ax.add_patch(Circle(E.GSR_HOLE, 2.6, fc="#006064"))
ax.add_patch(Wedge((0, 0), E.PASS_R[1], E.PASS_ANG[0], E.PASS_ANG[1],
                   width=E.PASS_R[1] - E.PASS_R[0], fc="#ff7043", ec="#bf360c"))
ax.text(-52, -14, "鉸鏈旁\n穿線槽", fontsize=7, color="#bf360c", ha="center")
ax.add_patch(Circle(E.MOTOR_XY, 5, fc="#aaa", alpha=0.5, ec="#444"))
ax.text(*E.MOTOR_XY, "馬達", ha="center", va="center", fontsize=7)
ax.add_patch(Rectangle((-9, 13), 18, 24, fc="#1f3a93", alpha=0.25, ec="#1f3a93"))
ax.text(0, 31, "SuperMini", ha="center", fontsize=8, color="#1f3a93")

# PCB 接頭（CAD 座標 = PCB 座標 y 取負）
J = {"J1": (15.7, 33.5), "J2": (36.5, 4.0), "J3": (36.5, -9.25), "J6": (-17.25, -31.7),
     "J7": (-38.5, -10.75), "J8": (-38.5, 0.0)}
for k, (x, y) in J.items():
    ax.add_patch(Rectangle((x - 2.2, y - 3), 4.4, 6, fc="#ffe082", ec="#b28704"))
    ax.text(x, y, k, ha="center", va="center", fontsize=7, )

# 側牆開口
for o, lab in ((E.USB_SUPERMINI, "SuperMini USB-C\n燒錄口"), (E.USB_BOOST, "充電 USB-C"),
               (E.SWITCH, "電源開關")):
    ax.plot(*zip(P(E.R_IN, o["ang"]), P(E.R_RIM, o["ang"])), color="k", lw=6, solid_capstyle="butt")
    tx, ty = P(E.R_RIM + 6, o["ang"])
    ax.text(tx, ty, lab, ha="center", va="center", fontsize=8)

# 牆上走線夾
for a in E.WIRE_GUIDES:
    ax.plot(*zip(P(E.R_IN - 2.4, a), P(E.R_IN, a)), color="#6a1b9a", lw=5)
    tx, ty = P(E.R_IN - 5.5, a)

# 鉸鏈與卡扣
hx = E.HINGE_X
ax.add_patch(Rectangle((hx - 3, -E.HINGE_HALF), 6, 2 * E.HINGE_HALF, fc="#90a4ae", ec="#37474f"))
ax.text(hx - 4, E.HINGE_HALF + 3, "鉸鏈", fontsize=9, ha="center")
ax.add_patch(Rectangle((E.R_IN - 1.6, -E.LATCH_W / 2), 3.2, E.LATCH_W, fc="#ffb300", ec="#e65100"))
ax.text(E.R_RIM + 5, -E.LATCH_W / 2 - 5, "卡扣＋\n開蓋把手", fontsize=8, ha="center")
for a in E.DECK_SCREW_ANG:
    ax.add_patch(Circle(P(E.DECK_SCREW_R, a), 2.2, fc="#455a64", ec="k"))
ax.text(*P(E.DECK_SCREW_R - 7, 45), "平台螺絲", fontsize=7, ha="center")
hx_, hy_ = P(E.HALL_R, E.HALL_ANG)
ax.add_patch(Rectangle((hx_ - 2.5, hy_ - 2), 5, 4, fc="#00bfa5", ec="#004d40"))
ax.text(57, -22, "選配：霍爾感測器\n（上蓋對應\n位置放磁鐵）", fontsize=7, ha="center", color="#004d40")

def route(pts, color, label, lw=2.2, ls="-"):
    xs, ys = zip(*pts)
    ax.plot(xs, ys, color=color, lw=lw, ls=ls, solid_capstyle="round")
    return ax.plot([], [], color=color, lw=lw, ls=ls, label=label)[0]


def arc(r, a0, a1, n=20):
    return [P(r, a0 + (a1 - a0) * i / n) for i in range(n + 1)]


h = []
h.append(route([P(30, 170), P(38, 172), P(43, 178), P(44.5, 180), J["J8"]],
               "#2e7d32", "燈環 → 束線座 172° → 鉸鏈旁穿線槽 → 走線夾 180° → J8"))
h.append(route([P(24, 205), P(38, 198), P(43, 192), P(41, 205), (-30, -26), J["J6"]], "#000",
               "AMOLED USB-C（90° 彎頭）→ 束線座 198° → 穿線槽 → J6"))
h.append(route([E.PPG_XY, (30, -2), J["J2"]], "#c2185b",
               "PPG（平台背面）→ 平台下方 → J2", ls="--"))
h.append(route([E.GSR_HOLE, (-21.5, 26), P(44.5, 120), P(44.5, 75)] + arc(44.5, 75, 60) + [(15, 38)],
               "#0277bd", "GSR 指套線 → 收納格出線孔 → 走線溝 → 底層 Grove GSR 板", ls="--"))
h.append(route([E.GSR_C, (20, 4), P(44.5, 13), P(44.5, -6), J["J3"]], "#01579b",
               "Grove GSR 輸出 → 走線夾 20° → J3"))
h.append(route([E.MOTOR_XY, P(44.5, -60)] + arc(41, -60, -164) + [J["J7"]], "#7b1fa2",
               "馬達 → 走線溝 -60° 上到 PCB 上方 → 沿板邊 → J7", ls="--"))
h.append(route([(-13, -22.5), (-13, -26)], "#e65100", "電池 → 升壓模組", lw=1.6))
h.append(route([(-10, -36)] + arc(43.5, 235, 110) + [P(44.5, 110), P(44.5, 75), J["J1"]],
               "#e65100", "升壓 OUT → 底層沿牆 → 開關 → 走線溝 75° → J1"))
ax.legend(handles=h, loc="lower center", bbox_to_anchor=(0.5, -0.09), ncol=2, fontsize=8.5,
          frameon=False)
ax.set_title("內部走線示意（俯視透視，SuperMini USB-C 在上方）。螢幕、燈環在上蓋內側，線從鉸鏈旁穿過\n"
             "實線＝底層（PCB 下方）或上蓋內；虛線＝PCB 上方；紫色短條＝牆上走線夾",
             fontsize=11)
fig.savefig(os.path.join(HERE, "images", "07_wiring.png"), bbox_inches="tight")
print("wrote 07_wiring.png")
