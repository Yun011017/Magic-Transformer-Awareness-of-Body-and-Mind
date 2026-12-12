"""
產生預覽圖（images/*.png）。需要 VTK 離線繪圖（libosmesa6 或 xvfb）。
執行：  python render.py
"""
import os
import vtk
import cadquery as cq
import enclosure as E

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "images")

COL = {
    "bottom_shell": (0.62, 0.66, 0.72),
    "top_lid": (0.55, 0.60, 0.68),
    "display_deck": (0.30, 0.32, 0.36),
    "diffuser": (0.97, 0.97, 0.93),
    "ring_clamp": (0.20, 0.20, 0.22),
    "pcb": (0.15, 0.50, 0.25),
    "supermini": (0.15, 0.25, 0.55),
    "c13": (0.20, 0.25, 0.75),
    "amoled": (0.08, 0.08, 0.10),
    "ring": (0.10, 0.35, 0.15),
    "battery": (0.85, 0.65, 0.20),
    "boost": (0.65, 0.20, 0.20),
    "gsr": (0.25, 0.55, 0.65),
    "ppg": (0.75, 0.15, 0.55),
    "motor": (0.75, 0.75, 0.75),
}


def actor(shape, color, opacity=1.0):
    pd = shape.val().toVtkPolyData(0.05, 0.2, normals=True)
    m = vtk.vtkPolyDataMapper()
    m.SetInputData(pd)
    a = vtk.vtkActor()
    a.SetMapper(m)
    p = a.GetProperty()
    p.SetColor(*color)
    p.SetOpacity(opacity)
    p.SetAmbient(0.35)
    p.SetDiffuse(0.75)
    p.SetSpecular(0.15)
    p.SetSpecularPower(20)
    p.SetInterpolationToPhong()
    return a


def render(items, fname, pos, focal=(0, 0, 20), up=(0, 0, 1), size=(1400, 1050), zoom=1.0):
    r = vtk.vtkRenderer()
    r.SetBackground(1, 1, 1)
    r.SetBackground2(0.88, 0.91, 0.95)
    r.GradientBackgroundOn()
    for shape, color, *op in items:
        r.AddActor(actor(shape, color, *(op or [1.0])))
    w = vtk.vtkRenderWindow()
    w.SetOffScreenRendering(1)
    w.SetSize(*size)
    w.SetMultiSamples(8)
    w.AddRenderer(r)
    cam = r.GetActiveCamera()
    cam.SetPosition(*pos)
    cam.SetFocalPoint(*focal)
    cam.SetViewUp(*up)
    r.ResetCamera()
    cam.Zoom(zoom)
    light = vtk.vtkLight()
    light.SetLightTypeToCameraLight()
    light.SetPosition(0.3, 1, 1)
    light.SetIntensity(0.55)
    r.AddLight(light)
    w.Render()
    f = vtk.vtkWindowToImageFilter()
    f.SetInput(w)
    f.Update()
    png = vtk.vtkPNGWriter()
    png.SetFileName(os.path.join(IMG, fname))
    png.SetInputConnection(f.GetOutputPort())
    png.Write()
    print("wrote", fname)


def moved(s, dz):
    return s.translate((0, 0, dz))


def half(s, keep_y_positive=True):
    """切掉 y<0（或 y>0）那半，看剖面"""
    cut = cq.Workplane("XY").box(300, 150, 300).translate((0, 75 if keep_y_positive else -75, 0))
    return s.intersect(cut)


if __name__ == "__main__":
    os.makedirs(IMG, exist_ok=True)
    P = E.build_all()
    D = E.dummies()
    inner = ["pcb", "supermini", "c13", "battery", "boost", "gsr", "ppg", "motor"]

    # 1. 外觀（蓋上：素面）
    render([(P["bottom_shell"], COL["bottom_shell"]), (P["top_lid"], COL["top_lid"])],
           "01_assembled.png", pos=(160, -200, 170), zoom=1.15)

    # 2. 爆炸圖
    items = [(P["bottom_shell"], COL["bottom_shell"])]
    items += [(moved(D[k], 0), COL[k]) for k in inner]
    items += [(moved(P["ring_clamp"], 40), COL["ring_clamp"]),
              (moved(D["amoled"], 57), COL["amoled"]),
              (moved(D["ring"], 57), COL["ring"]),
              (moved(P["diffuser"], 72), COL["diffuser"]),
              (moved(P["display_deck"], 88), COL["display_deck"]),
              (moved(P["top_lid"], 115), COL["top_lid"], 0.85)]
    render(items, "02_exploded.png", pos=(220, -260, 160), focal=(0, 0, 60),
           size=(1200, 1500), zoom=1.1)

    # 3. 剖面（沿 x 軸切，看 PPG、PCB、螢幕、燈環疊層）
    sec = [(half(P[k]), COL[k]) for k in ("bottom_shell", "top_lid", "display_deck", "diffuser", "ring_clamp")]
    sec += [(half(D[k]), COL[k]) for k in inner + ["amoled", "ring"] if k != "supermini"]
    sec += [(D["supermini"], COL["supermini"])]
    render(sec, "03_section.png", pos=(30, -300, 60), focal=(0, 0, 23), zoom=1.5)

    # 4. 底殼內部（不放 PCB，看電池層與走線夾）
    bay = [(P["bottom_shell"], COL["bottom_shell"])]
    bay += [(D[k], COL[k]) for k in ("battery", "boost", "gsr", "ppg", "motor")]
    render(bay, "04_shell_inside.png", pos=(60, -120, 260), focal=(0, 0, 10), zoom=1.25)

    # 5. 底面（感測器面）
    render([(P["bottom_shell"], COL["bottom_shell"])], "05_bottom.png",
           pos=(60, -110, -230), focal=(0, 0, 10), up=(0, 1, 0), zoom=1.25)

    # 6. 螢幕平台底面（壓環、擴散罩、選配霍爾凹座）
    render([(P["display_deck"], COL["display_deck"]), (P["ring_clamp"], COL["ring_clamp"]),
            (P["diffuser"], COL["diffuser"])],
           "06_deck_underside.png", pos=(70, -120, -200), focal=(0, 0, 40), up=(0, 1, 0), zoom=1.25)

    # 7. 翻開上蓋（100°）
    def opened(s, ang=100):
        return s.rotate((E.HINGE_X, 0, E.HINGE_Z), (E.HINGE_X, 1, E.HINGE_Z), -ang)
    op = [(P["bottom_shell"], COL["bottom_shell"])]
    op += [(P[k], COL[k]) for k in ("display_deck", "diffuser")]
    op += [(D["amoled"], COL["amoled"]), (opened(P["top_lid"]), COL["top_lid"])]
    render(op, "08_open.png", pos=(200, -230, 160), focal=(-20, 0, 40), zoom=1.15)
