import sys,json,pcbnew
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import GROUPS,ICS,HOLES,DNP,BOARD_D,POWER_NETS,TRACK_POWER,TRACK_SIGNAL,CONN_LABELS
out=sys.argv[1]; uu=json.load(open(sys.argv[2]))
MM=pcbnew.FromMM; V=lambda x,y: pcbnew.VECTOR2I(MM(x),MM(y))
b=pcbnew.BOARD()
ds=b.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.m_TrackMinWidth=MM(0.25); ds.m_MinClearance=MM(0.25)
nc=ds.m_NetSettings.m_DefaultNetClass
nc.SetTrackWidth(MM(TRACK_SIGNAL)); nc.SetClearance(MM(0.25)); nc.SetViaDrill(MM(0.4)); nc.SetViaDiameter(MM(0.8))
pwr=pcbnew.NETCLASS('Power')
pwr.SetTrackWidth(MM(TRACK_POWER)); pwr.SetClearance(MM(0.25)); pwr.SetViaDrill(MM(0.5)); pwr.SetViaDiameter(MM(1.0))
ds.m_NetSettings.m_NetClasses['Power']=pwr
nets={}
def net(n):
    if n not in nets:
        ni=pcbnew.NETINFO_ITEM(b,n); b.Add(ni); nets[n]=ni
        ni.SetNetClass(pwr if n in POWER_NETS else nc)
    return nets[n]
# 圓形板：直徑 BOARD_D，座標從外接正方形左上角算起（圓心在 (R,R)）
W=Hh=BOARD_D; R=BOARD_D/2; X0,Y0=100,100; CX,CY=X0+R,Y0+R
e=pcbnew.PCB_SHAPE(b); e.SetShape(pcbnew.SHAPE_T_CIRCLE); e.SetCenter(V(CX,CY)); e.SetEnd(V(CX+R,CY)); e.SetLayer(pcbnew.Edge_Cuts); e.SetWidth(MM(0.1)); b.Add(e)
parts=[]
for _,ps in GROUPS: parts+=list(ps)
parts+=list(ICS)
import math
hr=R-3.5  # M3 孔中心離板邊 3.5 mm，放在 45°、135°、225°、315°
fixed={ # ref:(x,y,rot)
 **{h:(R+hr*math.cos(math.radians(a)),R+hr*math.sin(math.radians(a)),0) for h,a in zip(HOLES,(225,315,135,45))},
 'J4':(R-7.62,12,0),'J5':(R+7.62,12,0),           # SuperMini 置中，USB-C 朝上緣
 'J1':(R+14.5,9.0,0),                                 # 電源 JST-XH，右上緣
 'J2':(W-6,36,0),'J3':(W-6,48,0),                 # 感測器，右緣
 'J8':(4,40,0),'J7':(4,52,0),                     # 燈環、馬達，左緣
 'J6':(24,74.2,0),                                  # AMOLED 供電 JST-XH，左下緣
 'R23':(9,40.0,0),'R21':(9,43.8,0),'R22':(9,47.6,0),'D2':(9,51.6,0),
 'Q2':(21.5,45,0),'C13':(11,60.5,0),
 **{f'TP{i+1}':(R-1.5+3.8*i,Hh-16,0) for i in range(6)},  # 測試點一排（GND 測試點自動擺）
 'U1':(30,42,0),'U2':(R+16,42,0),'U3':(30,60,0),
 'C1':(30,37.5,0),'C2':(R+16,37.5,0),'C3':(30,55.5,0),
}
fixed={k:(X0+x,Y0+y,r) for k,(x,y,r) in fixed.items()}
KEEPOUT=[(X0+R-11,Y0,X0+R+11,Y0+10.5),   # SuperMini USB-C 插頭路徑：不放零件
         (X0+R-11,Y0+9,X0+R+11,Y0+35),    # SuperMini 模組正下方：量不到、插件會頂到
         (X0+R-4,Y0+Hh-20,X0+R+20,Y0+Hh-12)]  # 測試點與標籤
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
        f.SetAttributes(f.GetAttributes()|pcbnew.FP_EXCLUDE_FROM_BOM)
        t=pcbnew.FP_TEXT(f); t.SetText(ref+' DNP'); t.SetLayer(pcbnew.F_SilkS); t.SetPos0(V(5.08,0)); t.SetTextSize(V(0.9,0.9)); t.SetTextThickness(MM(0.15)); f.Add(t)
        f.Reference().SetLayer(pcbnew.F_Fab)
    return f
def bbox(f):
    bb=f.GetBoundingBox(False,False); return (pcbnew.ToMM(bb.GetLeft()),pcbnew.ToMM(bb.GetTop()),pcbnew.ToMM(bb.GetRight()),pcbnew.ToMM(bb.GetBottom()))
def ok(bx,m=0.8):
    if m is None: m=0.8
    for px in (bx[0],bx[2]):
        for py in (bx[1],bx[3]):
            if math.hypot(px-CX,py-CY)>R-1.2: return False
    for p in placed:
        if not(bx[2]+m<p[0] or bx[0]-m>p[2] or bx[3]+m<p[1] or bx[1]-m>p[3]): return False
    return True
fps={}
for ref in HOLES:
    lp,n=lib_of('MountingHole:MountingHole_3.2mm_M3'); f=pcbnew.FootprintLoad(lp,n); f.SetReference(ref); f.SetValue('M3')
    f.SetFPID(pcbnew.LIB_ID('MountingHole','MountingHole_3.2mm_M3'))
    if ref in uu['sym']: f.SetPath(pcbnew.KIID_PATH('/'+uu['sym'][ref]))
    fps[ref]=f
for ref,lib,val,fpid,nm,note in parts: fps[ref]=mk(ref,val,fpid,nm)
def grow(bx,m): return (bx[0]-m,bx[1]-m,bx[2]+m,bx[3]+m)
for ref,(x,y,r) in fixed.items():
    f=fps[ref]; f.SetOrientationDegrees(r); f.SetPosition(V(x,y)); b.Add(f)
    placed.append(grow(bbox(f),2.0 if ref.startswith('J') else 1.0 if ref in HOLES else 0))  # 接頭四周多留空間給杜邦頭／JST 頭和絲印
placed+=KEEPOUT
for ref,lib,val,fpid,nm,note in parts:
    if ref in fixed: continue
    f=fps[ref]; b.Add(f); done=False
    for y in [Y0+4+i*1.27 for i in range(int((Hh-6)/1.27))]:
        xs=X0+5
        for x in [xs+i*1.27 for i in range(int((X0+W-xs)/1.27))]:
            f.SetPosition(V(x,y)); bx=bbox(f)
            m=1.5 if ref.startswith('TP') else 0.6
            if ok(bx,m): placed.append(bx); done=True; break
        if done: break
    if not done: print('NO ROOM',ref)
def silk(txt,x,y,rot=0,just=0,size=0.8):
    t=pcbnew.PCB_TEXT(b); t.SetText(txt); t.SetLayer(pcbnew.F_SilkS); t.SetPosition(V(x,y))
    t.SetTextSize(V(size,size)); t.SetTextThickness(MM(0.15)); t.SetTextAngleDegrees(rot)
    t.SetHorizJustify({-1:pcbnew.GR_TEXT_H_ALIGN_RIGHT,0:pcbnew.GR_TEXT_H_ALIGN_CENTER,1:pcbnew.GR_TEXT_H_ALIGN_LEFT}[just]); b.Add(t)
# 接頭腳位名稱：(dx,dy,rot,just) 相對每個焊盤
for ref,(names,dx,dy,rot,just) in CONN_LABELS.items():
    f=fps[ref]
    for p in f.Pads():
        i=int(p.GetNumber())-1
        if i<len(names) and names[i]:
            q=p.GetPosition(); silk(names[i],pcbnew.ToMM(q.x)+dx,pcbnew.ToMM(q.y)+dy,rot,just)
# 電阻、陶瓷電容、二極體的編號印在本體中間，避免跟上一排零件的外框重疊
for f in b.GetFootprints():
    r=f.GetReference()
    fpn=f.GetFPID().GetLibItemName().wx_str()
    if r not in DNP and (fpn.startswith('R_Axial') or fpn.startswith('C_Disc') or fpn.startswith('D_DO-41')):
        f.BuildCourtyardCaches(); cy=f.GetCourtyard(pcbnew.F_CrtYd)
        bb=cy.BBox() if cy.OutlineCount() else f.GetBoundingBox(False,False)
        f.Reference().SetPosition(bb.Centre())
        f.Reference().SetTextSize(V(1.0,1.0)); f.Reference().SetTextThickness(MM(0.15)); f.Reference().SetTextAngleDegrees(0)
# 測試點：在旁邊印網路名稱
for f in b.GetFootprints():
    if f.GetReference().startswith('TP'):
        f.Reference().SetLayer(pcbnew.F_Fab)
        n=int(f.GetReference()[2:]); dy=-2.3 if n%2==0 and n<=6 else 2.3
        q=f.GetPosition(); silk(f.GetValue(),pcbnew.ToMM(q.x),pcbnew.ToMM(q.y)+dy,0,0,0.8)
# 自動佈線用：沿圓形板邊放一圈禁止走線區（Freerouting 只會離板邊 0.25 mm），佈線後由 ses_import 刪掉
N=96
for i in range(N):
    a0,a1=2*math.pi*i/N,2*math.pi*(i+1)/N
    z=pcbnew.ZONE(b); z.SetIsRuleArea(True); z.SetDoNotAllowTracks(True); z.SetDoNotAllowVias(True)
    z.SetDoNotAllowPads(False); z.SetDoNotAllowCopperPour(False); z.SetDoNotAllowFootprints(False)
    ls=pcbnew.LSET(); ls.AddLayer(pcbnew.F_Cu); ls.AddLayer(pcbnew.B_Cu); z.SetLayerSet(ls)
    o=z.Outline(); o.NewOutline()
    for rr,a in ((R-0.9,a0),(R+1,a0),(R+1,a1),(R-0.9,a1)): o.Append(MM(CX+rr*math.cos(a)),MM(CY+rr*math.sin(a)))
    z.SetZoneName('EDGE_KEEPOUT'); b.Add(z)
# M3 孔周圍 3 mm（中心 4.6 mm）內不准走線、打孔（GND 鋪銅可以）
for h in HOLES:
    c=fps[h].GetPosition(); z=pcbnew.ZONE(b); z.SetIsRuleArea(True); z.SetDoNotAllowTracks(True); z.SetDoNotAllowVias(True)
    z.SetDoNotAllowPads(False); z.SetDoNotAllowCopperPour(False); z.SetDoNotAllowFootprints(False)
    ls=pcbnew.LSET(); ls.AddLayer(pcbnew.F_Cu); ls.AddLayer(pcbnew.B_Cu); z.SetLayerSet(ls)
    o=z.Outline(); o.NewOutline()
    for i in range(32): a=2*math.pi*i/32; o.Append(c.x+MM(4.6*math.cos(a)),c.y+MM(4.6*math.sin(a)))
    z.SetZoneName('HOLE_KEEPOUT_'+h); b.Add(z)
    fps[h].Reference().SetLayer(pcbnew.F_Fab); fps[h].Value().SetLayer(pcbnew.F_Fab)
# TO-92 編號也放本體中間
for r in [r for r in ('Q1','Q2') if r in fps]:
    f=fps[r]; bb=f.GetBoundingBox(False,False); f.Reference().SetPosition(pcbnew.VECTOR2I(bb.Centre().x,bb.GetBottom()+MM(1.0))); f.Reference().SetTextSize(V(1.0,1.0)); f.Reference().SetTextThickness(MM(0.15))
# J1 在圓形板上緣：編號印在接頭下方，不要超出板邊
f=fps['J1']; bb=f.GetBoundingBox(False,False); f.Reference().SetPosition(pcbnew.VECTOR2I(bb.GetRight()+MM(1.5),bb.Centre().y)); f.Reference().SetTextAngleDegrees(0)
b.BuildConnectivity()
pcbnew.SaveBoard(out,b)
print('saved',len(list(b.GetFootprints())))
# 網路類別指派寫進 .kicad_pro（KiCad 7 用 pattern 指定，重新開檔才會保留）
import json
pro=os.path.splitext(out)[0]+'.kicad_pro'
d=json.load(open(pro))
d['net_settings']['netclass_patterns']=[{'netclass':'Power','pattern':n} for n in sorted(POWER_NETS)]
json.dump(d,open(pro,'w'),indent=2)
