import sys,re,pcbnew
pcbf,ses=sys.argv[1],sys.argv[2]
b=pcbnew.LoadBoard(pcbf)
txt=open(ses).read()
# tokenize s-expr
tok=re.findall(r'\(|\)|"[^"]*"|[^\s()]+',txt)
def parse(i):
    out=[]
    while i<len(tok):
        t=tok[i]
        if t=='(':
            sub,i=parse(i+1); out.append(sub)
        elif t==')': return out,i+1
        else: out.append(t.strip('"')); i+=1
    return out,i
tree,_=parse(0); tree=tree[0]
def find(node,key):
    for x in node:
        if isinstance(x,list) and x and x[0]==key: yield x
routes=next(find(tree,'routes'))
res=next(find(routes,'resolution')); scale=float(res[2])  # um*scale
toMM=lambda v: float(v)/scale/1000.0
# remove existing tracks
for t in list(b.GetTracks()): b.Remove(t)
LAY={'F.Cu':pcbnew.F_Cu,'B.Cu':pcbnew.B_Cu}
# via padstacks
vias={}
lib=next(find(routes,'library_out'),None)
if lib:
    for ps in find(lib,'padstack'):
        m=re.search(r'_(\d+):(\d+)_um',ps[1]); vias[ps[1]]=(int(m.group(1))/1000,int(m.group(2))/1000) if m else (0.8,0.4)
nt,nv=0,0
for netn in find(next(find(routes,'network_out')),'net'):
    name=netn[1]; ni=b.FindNet(name)
    for w in find(netn,'wire'):
        for p in find(w,'path'):
            layer=LAY[p[1]]; width=toMM(p[2]); c=p[3:]
            pts=[(toMM(c[k]),-toMM(c[k+1])) for k in range(0,len(c)-1,2)]
            for a,z in zip(pts,pts[1:]):
                t=pcbnew.PCB_TRACK(b); t.SetStart(pcbnew.VECTOR2I_MM(*a)); t.SetEnd(pcbnew.VECTOR2I_MM(*z))
                t.SetWidth(pcbnew.FromMM(width)); t.SetLayer(layer); t.SetNet(ni); b.Add(t); nt+=1
    for v in find(netn,'via'):
        d,dr=vias.get(v[1],(0.8,0.4))
        vv=pcbnew.PCB_VIA(b); vv.SetPosition(pcbnew.VECTOR2I_MM(toMM(v[2]),-toMM(v[3]))); vv.SetWidth(pcbnew.FromMM(d)); vv.SetDrill(pcbnew.FromMM(dr)); vv.SetNet(ni); b.Add(vv); nv+=1
MM=pcbnew.FromMM
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import BOARD_D
X0,Y0,W,Hh=100,100,BOARD_D,BOARD_D  # 鋪銅範圍用外接正方形，KiCad 會沿圓形板邊裁切
pts=[(X0,Y0),(X0+W,Y0),(X0+W,Y0+Hh),(X0,Y0+Hh)]
for z in list(b.Zones()):
    if z.GetIsRuleArea() and z.GetZoneName()=='EDGE_KEEPOUT': b.Remove(z)
# GND zone on both layers
for layer in (pcbnew.B_Cu,pcbnew.F_Cu):
    z=pcbnew.ZONE(b); z.SetLayer(layer); z.SetNetCode(b.FindNet('GND').GetNetCode())
    o=z.Outline(); o.NewOutline()
    for p in pts: o.Append(MM(p[0]+0.5),MM(p[1]+0.5) if False else MM(p[1]))
    z.SetLocalClearance(MM(0.3)); z.SetMinThickness(MM(0.25)); z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    b.Add(z)
f=pcbnew.ZONE_FILLER(b); f.Fill(b.Zones())
b.BuildConnectivity()
print('tracks',nt,'vias',nv,'unrouted',b.GetConnectivity().GetUnconnectedCount(True))
# 熱焊盤：GND 焊盤的放射連接少於 3 根就改成實心連接。
# 用比規則（2 根）更嚴的 3 根來找，因為不同版本 KiCad（例如 10）重新鋪銅的結果會差一點，剛好 2 根的焊盤換版本可能變 1 根。
ds=b.GetDesignSettings(); keep=ds.m_MinResolvedSpokes; ds.m_MinResolvedSpokes=3
pcbnew.WriteDRCReport(b,sys.argv[3],pcbnew.EDA_UNITS_MILLIMETRES,True)
ds.m_MinResolvedSpokes=keep
rep=open(sys.argv[3]).read()
starved=set(re.findall(r'starved_thermal.*?\n.*?\n.*?\n.*?PTH pad (\S+) \[GND\] of (\S+)',rep))
for num,ref in starved:
    for p in b.FindFootprintByReference(ref).Pads():
        if p.GetNumber()==num: p.SetZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
if starved:
    print('solid GND pads',sorted(f'{r}.{n}' for n,r in starved))
    f=pcbnew.ZONE_FILLER(b); f.Fill(b.Zones())
pcbnew.SaveBoard(pcbf,b)
pcbnew.WriteDRCReport(b,sys.argv[3],pcbnew.EDA_UNITS_MILLIMETRES,True)
