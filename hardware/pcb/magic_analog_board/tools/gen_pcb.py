import sys,json,pcbnew
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import GROUPS,ICS,HOLES,DNP
out=sys.argv[1]; uu=json.load(open(sys.argv[2]))
MM=pcbnew.FromMM; V=lambda x,y: pcbnew.VECTOR2I(MM(x),MM(y))
b=pcbnew.BOARD()
ds=b.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.m_TrackMinWidth=MM(0.25); ds.m_MinClearance=MM(0.2)
nc=ds.m_NetSettings.m_DefaultNetClass
nc.SetTrackWidth(MM(0.4)); nc.SetClearance(MM(0.25)); nc.SetViaDrill(MM(0.4)); nc.SetViaDiameter(MM(0.8))
nets={}
def net(n):
    if n not in nets:
        ni=pcbnew.NETINFO_ITEM(b,n); b.Add(ni); nets[n]=ni
    return nets[n]
W,Hh=90,65; X0,Y0=100,100
def seg(a,c):
    s=pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetStart(V(*a)); s.SetEnd(V(*c)); s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(MM(0.1)); b.Add(s)
pts=[(X0,Y0),(X0+W,Y0),(X0+W,Y0+Hh),(X0,Y0+Hh)]
for i in range(4): seg(pts[i],pts[(i+1)%4])
parts=[]
for _,ps in GROUPS: parts+=list(ps)
parts+=list(ICS)
fixed={ # ref:(x,y,rot)
 'H1':(X0+3.5,Y0+3.5,0),'H2':(X0+W-3.5,Y0+3.5,0),'H3':(X0+3.5,Y0+Hh-3.5,0),'H4':(X0+W-3.5,Y0+Hh-3.5,0),
 'J4':(X0+8,Y0+12,0),'J5':(X0+8+15.24,Y0+12,0),
 'J6':(X0+12,Y0+Hh-4.5,90),'J1':(X0+38,Y0+4.5,-90),
 'J2':(X0+W-4.5,Y0+14,0),'J3':(X0+W-4.5,Y0+32,0),
 'U1':(X0+40,Y0+14,0),'U2':(X0+58,Y0+14,0),'U3':(X0+40,Y0+42,0),
 'C1':(X0+40,Y0+9.5,0),'C2':(X0+58,Y0+9.5,0),'C3':(X0+40,Y0+37.5,0),
}
placed=[]
def lib_of(fp): l,n=fp.split(':'); return '/usr/share/kicad/footprints/'+l+'.pretty',n
def mk(ref,val,fpid,nm):
    lp,n=lib_of(fpid); f=pcbnew.FootprintLoad(lp,n)
    f.SetReference(ref); f.SetValue(val)
    if ref in uu['sym']: f.SetPath(pcbnew.KIID_PATH('/'+uu['sym'][ref]))
    f.SetFPIDAsString(fpid) if hasattr(f,'SetFPIDAsString') else f.SetFPID(pcbnew.LIB_ID(*fpid.split(':')))
    for p in f.Pads():
        n_=nm.get(p.GetNumber())
        if n_: p.SetNet(net(n_))
    if ref in DNP:
        f.SetAttributes(f.GetAttributes()|pcbnew.FP_DNP|pcbnew.FP_EXCLUDE_FROM_BOM) if hasattr(pcbnew,'FP_DNP') else None
    return f
def bbox(f):
    bb=f.GetBoundingBox(False,False); return (pcbnew.ToMM(bb.GetLeft()),pcbnew.ToMM(bb.GetTop()),pcbnew.ToMM(bb.GetRight()),pcbnew.ToMM(bb.GetBottom()))
def ok(bx,m=0.8):
    if bx[0]<X0+1 or bx[1]<Y0+1 or bx[2]>X0+W-1 or bx[3]>Y0+Hh-1: return False
    for p in placed:
        if not(bx[2]+m<p[0] or bx[0]-m>p[2] or bx[3]+m<p[1] or bx[1]-m>p[3]): return False
    return True
fps={}
for ref in HOLES:
    lp,n=lib_of('MountingHole:MountingHole_3.2mm_M3'); f=pcbnew.FootprintLoad(lp,n); f.SetReference(ref); f.SetValue('M3')
    if ref in uu['sym']: f.SetPath(pcbnew.KIID_PATH('/'+uu['sym'][ref]))
    fps[ref]=f
for ref,lib,val,fpid,nm,note in parts: fps[ref]=mk(ref,val,fpid,nm)
for ref,(x,y,r) in fixed.items():
    f=fps[ref]; f.SetOrientationDegrees(r); f.SetPosition(V(x,y)); b.Add(f); placed.append(bbox(f))
for ref,lib,val,fpid,nm,note in parts:
    if ref in fixed: continue
    f=fps[ref]; b.Add(f); done=False
    for y in [Y0+4+i*1.27 for i in range(int((Hh-6)/1.27))]:
        for x in [X0+30+i*1.27 for i in range(int((W-30)/1.27))]:
            f.SetPosition(V(x,y)); bx=bbox(f)
            if ok(bx): placed.append(bx); done=True; break
        if done: break
    if not done: print('NO ROOM',ref)
b.BuildConnectivity()
pcbnew.SaveBoard(out,b)
print('saved',len(list(b.GetFootprints())))
