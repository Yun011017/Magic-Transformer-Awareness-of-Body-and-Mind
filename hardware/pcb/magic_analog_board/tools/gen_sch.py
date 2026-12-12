import sys, uuid, copy
import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from design import GROUPS, ICS, HOLES, DNP
from kiutils.symbol import SymbolLib
LIBDIR='/usr/share/kicad/symbols/'
_libs={}
def getsym(libid):
    lib,name=libid.split(':')
    if lib not in _libs: _libs[lib]=SymbolLib.from_file(LIBDIR+lib+'.kicad_sym')
    syms={s.entryName:s for s in _libs[lib].symbols}
    s=syms[name]
    if s.extends:
        base=copy.deepcopy(syms[s.extends])
        for p in s.properties:
            for bp in base.properties:
                if bp.key==p.key: bp.value=p.value
        base.entryName=name
        for u in base.units: u.entryName=name
        s=base
    else: s=copy.deepcopy(s)
    s.extends=None
    s.libraryNickname=lib
    return s
def pins(sym,unit):
    out=[]
    for u in sym.units:
        if u.unitId in (0,unit) and u.styleId in (0,1):
            for p in u.pins: out.append((p.number,p.position.X,p.position.Y,p.position.angle or 0))
    return out
U=lambda: str(uuid.uuid4())
ROOT=U()
G=lambda v: round(round(v/1.27)*1.27,2)
items=[]; used_lib={}; SYMU={}
def label_angle(a): return {0:180,180:0,90:270,270:90}[int(a)%360]
def place(ref,libid,value,fp,netmap,x,y,unit=1,note='',dnp=False):
    sym=getsym(libid); used_lib[libid]=sym
    props=[('Reference',ref,(x+5.08,y-3.81)),('Value',value,(x+5.08,y+3.81)),('Footprint',fp,None),('Datasheet','~',None),('說明',note,None)]
    su=U()
    if unit==1: SYMU[ref]=su
    s=f'  (symbol (lib_id "{libid}") (at {x} {y} 0) (unit {unit})\n    (in_bom yes) (on_board yes) (dnp {"yes" if dnp else "no"})\n    (uuid {su})\n'
    for i,(k,v,pos) in enumerate(props):
        hide='' if pos else ' hide'
        px,py=pos if pos else (x,y)
        s+=f'    (property "{k}" "{v}" (at {px} {py} 0)\n      (effects (font (size 1.27 1.27)) (justify left){hide})\n    )\n'
    for (num,px,py,a) in pins(sym,unit):
        s+=f'    (pin "{num}" (uuid {U()}))\n'
    s+=f'    (instances (project "magic_analog_board" (path "/{ROOT}" (reference "{ref}") (unit {unit}))))\n  )\n'
    items.append(s)
    for (num,px,py,a) in pins(sym,unit):
        if num not in netmap: continue
        X,Y=round(x+px,2),round(y-py,2)
        net=netmap[num]
        if net is None:
            items.append(f'  (no_connect (at {X} {Y}) (uuid {U()}))\n')
        else:
            items.append(f'  (label "{net}" (at {X} {Y} {label_angle(a)}) (fields_autoplaced)\n    (effects (font (size 1.27 1.27)) (justify {"left" if label_angle(a) in (0,90) else "right"}))\n    (uuid {U()})\n  )\n')
def text(t,x,y,size=2.0):
    items.append(f'  (text "{t}" (at {x} {y} 0)\n    (effects (font (size {size} {size}) bold) (justify left))\n    (uuid {U()})\n  )\n')
# layout: groups in columns
x0,y0=25.4,30.48
col_w=66.04
positions={}
cols=[[0],[1],[2],[3],[4,5]]  # group index per column (group 5 big -> own area)
gx=x0
for gi,(title,parts) in enumerate(GROUPS):
    if gi<5:
        gx=x0+gi*col_w; gy=y0
    else:
        gx=x0; gy=y0+150+{5:0,6:110,7:170}[gi]
    text(title,gx-5.08,gy-12.7)
    js=[r[0] for r in parts if r[0].startswith('J')]
    ks=[r[0] for r in parts if not r[0].startswith('J')]
    for (ref,lib,val,fp,nm,note) in parts:
        if gi<5:
            k=[r[0] for r in parts].index(ref)
            x=G(gx+ (k%2)*25.4); y=G(gy+(k//2)*30.48)
        else:
            if ref.startswith('J'):
                jx=js.index(ref)
                x=G(gx+40+jx*40.64); y=G(gy+(60 if gi==5 else 30))
            else:
                k=ks.index(ref); x=G(gx+(k%8)*30.48); y=G(gy+(k//8)*22.86)
        place(ref,lib,val,fp,nm,x,y,note=note,dnp=ref in DNP)
# ICs: separate column
ix=x0+5*col_w+10.16
text('運算放大器／比較器',ix-5.08,y0-12.7)
for i,(ref,lib,val,fp,nm,note) in enumerate(ICS):
    for unit in (1,2,3):
        place(ref,lib,val,fp,nm,G(ix+(unit-1)*30.48),G(y0+i*30.48),unit=unit,note=note)
for i,h in enumerate(HOLES):
    place(h,'Mechanical:MountingHole','M3','MountingHole:MountingHole_3.2mm_M3',{},G(ix+i*15.24),G(y0+105))
# PWR_FLAGs
for i,net in enumerate(['+5V_FB','+5V_A','GND','3V3']):
    place(f'#FLG0{i+1}','power:PWR_FLAG','PWR_FLAG','',{'1':net},G(ix+i*20.32),G(y0+125))
libsyms=''.join('    '+'\n    '.join(s.to_sexpr().strip().splitlines())+'\n' for s in used_lib.values())
out=f'''(kicad_sch (version 20230121) (generator eeschema)
  (uuid {ROOT})
  (paper "A2")
  (title_block (title "Magic Transformer 類比訊號板") (comment 1 "依 docs/report/接線核對.html STEP 19 最終接線＋STEP 11、12 回饋電路"))
  (lib_symbols
{libsyms}  )
{''.join(items)}  (sheet_instances (path "/" (page "1")))
)
'''
open(sys.argv[1],'w').write(out)
import json; json.dump({'root':ROOT,'sym':SYMU},open(sys.argv[1]+'.uuids.json','w')); print('ok',len(items))
