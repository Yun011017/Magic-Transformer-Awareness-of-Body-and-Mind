# GND 縫合過孔：在正反面 GND 鋪銅都空著的地方打過孔，把鋪銅碎塊接回主銅面，
# 避免 KiCad 10 判定「熱焊盤連到孤島」（spokes connected to isolated island）。
# 用法：python3 stitch.py board.kicad_pcb [需要改實心的焊盤 REF.PAD ...]
import sys,os,math,pcbnew
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import BOARD_D
pcbf=sys.argv[1]; solid=sys.argv[2:]
b=pcbnew.LoadBoard(pcbf); MM=pcbnew.FromMM; mm=pcbnew.ToMM
R=BOARD_D/2; CX=CY=100+R
gnd=b.FindNet('GND')
# 先移除舊的縫合過孔（重跑時不會越加越多）
KEEP=[]  # 留住被移除物件的參考，避免 SWIG 提早釋放造成當機
old=[t for t in b.GetTracks() if t.Type()==pcbnew.PCB_VIA_T and t.GetNetname()=='GND' and t.IsLocked()]
for t in old: b.Remove(t); KEEP.append(t)
for s in solid:
    ref,num=s.split('.')
    for p in b.FindFootprintByReference(ref).Pads():
        if p.GetNumber()==num: p.SetZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
VR=0.4; CLR=0.35   # 過孔半徑、和其他網路銅的最小距離（比規則 0.25 多留一點）
obst=[]  # (type, geometry, radius, net)
for t in list(b.GetTracks()):
    if t.Type()==pcbnew.PCB_TRACE_T:
        obst.append(('s',(mm(t.GetStart().x),mm(t.GetStart().y),mm(t.GetEnd().x),mm(t.GetEnd().y)),mm(t.GetWidth())/2,t.GetNetname()))
    else: obst.append(('c',(mm(t.GetPosition().x),mm(t.GetPosition().y)),mm(t.GetWidth())/2,t.GetNetname()))
for f in b.GetFootprints():
    for p in f.Pads():
        sz=p.GetSize(); r=max(mm(sz.x),mm(sz.y))/2
        if p.GetDrillSize().x>0 and not p.GetNetname(): r=max(r,mm(p.GetDrillSize().x)/2+2.0)  # 螺絲孔
        obst.append(('c',(mm(p.GetPosition().x),mm(p.GetPosition().y)),r,p.GetNetname()))
    if f.GetReference().startswith('H'):
        obst.append(('c',(mm(f.GetPosition().x),mm(f.GetPosition().y)),4.6,''))  # 孔周圍禁止過孔
def dist(o,x,y):
    if o[0]=='c': return math.hypot(x-o[1][0],y-o[1][1])-o[2]
    ax,ay,ex,ey=o[1]; dx,dy=ex-ax,ey-ay; l2=dx*dx+dy*dy
    u=0 if l2==0 else max(0,min(1,((x-ax)*dx+(y-ay)*dy)/l2))
    return math.hypot(ax+u*dx-x,ay+u*dy-y)-o[2]
n=0; STEP=2.54; placed=[]
k=int(R/STEP)+1
for i in range(-k,k+1):
    for j in range(-k,k+1):
        x,y=CX+i*STEP,CY+j*STEP
        if math.hypot(x-CX,y-CY)>R-1.8: continue
        ok=True
        for o in obst:
            d=dist(o,x,y)-VR
            if (o[3]!='GND' and d<CLR) or (o[3]=='GND' and d<0.2): ok=False; break
        if not ok or any(math.hypot(x-px,y-py)<STEP*1.9 for px,py in placed): continue
        v=pcbnew.PCB_VIA(b); v.SetPosition(pcbnew.VECTOR2I_MM(x,y)); v.SetWidth(MM(0.8)); v.SetDrill(MM(0.4)); v.SetNet(gnd); v.SetLocked(True); b.Add(v)
        placed.append((x,y)); obst.append(('c',(x,y),VR,'GND')); n+=1
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
# 只保留正反面都落在 GND 鋪銅裡的過孔
def inside(layer,pos): return any(z.GetLayerSet().Contains(layer) and z.HitTestFilledArea(layer,pos) for z in b.Zones() if not z.GetIsRuleArea())
drop=[v for v in b.GetTracks() if v.Type()==pcbnew.PCB_VIA_T and v.IsLocked() and v.GetNetname()=='GND'
      and not (inside(pcbnew.F_Cu,v.GetPosition()) and inside(pcbnew.B_Cu,v.GetPosition()))]
for v in drop: b.Remove(v); KEEP.append(v)
if drop: pcbnew.ZONE_FILLER(b).Fill(b.Zones())
b.BuildConnectivity()
pcbnew.SaveBoard(pcbf,b); print('stitch vias',n-len(drop),'solid',solid)
