# 產生外殼設計用的尺寸圖 images/dimensions.png：板子外形、M3 孔、接頭、測試點、高零件
# 座標原點＝板子圓心，x 往右、y 往下（USB-C 在上方），單位 mm
import sys,os,math,pcbnew,cairosvg
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from design import BOARD_D
b=pcbnew.LoadBoard(sys.argv[1]); out=sys.argv[2]; mm=pcbnew.ToMM
R=BOARD_D/2; C=100+R; S=9; M=150  # 每 mm 9 px，四周留白
def P(x,y): return (M+(x+R)*S, M+(y+R)*S)
W=int(2*M+BOARD_D*S)
svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{W-60}" font-family="WenQuanYi Zen Hei" font-size="15">',
     f'<rect width="100%" height="100%" fill="white"/>']
cx,cy=P(0,0)
svg.append(f'<circle cx="{cx}" cy="{cy}" r="{R*S}" fill="#eef5ee" stroke="#222" stroke-width="2"/>')
svg.append(f'<line x1="{cx-12}" y1="{cy}" x2="{cx+12}" y2="{cy}" stroke="#888"/><line x1="{cx}" y1="{cy-12}" x2="{cx}" y2="{cy+12}" stroke="#888"/>')
svg.append(f'<text x="{cx+6}" y="{cy+20}" fill="#666">(0,0) 圓心</text>')
TALL={'C13':'最高','C10':'','J4':'','J5':'','RV1':'','C4':'','C5':'','C6':'','C7':'','C12':''}
def rect(f,fill,stroke):
    f.BuildCourtyardCaches(); s=f.GetCourtyard(pcbnew.F_CrtYd)
    bb=s.BBox() if s.OutlineCount() else f.GetBoundingBox(False,False)
    x0,y0=P(mm(bb.GetLeft())-C,mm(bb.GetTop())-C); x1,y1=P(mm(bb.GetRight())-C,mm(bb.GetBottom())-C)
    svg.append(f'<rect x="{x0}" y="{y0}" width="{x1-x0}" height="{y1-y0}" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>')
    return x0,y0,x1,y1
NAMES={'J1':'J1 電源 5V','J2':'J2 PPG','J3':'J3 GSR','J6':'J6 AMOLED 5V','J7':'J7 馬達','J8':'J8 燈環','J4':'J4','J5':'J5'}
for f in b.GetFootprints():
    r=f.GetReference(); p=f.GetPosition(); x,y=mm(p.x)-C,mm(p.y)-C
    if r.startswith('H'):
        X,Y=P(x,y); svg.append(f'<circle cx="{X}" cy="{Y}" r="{1.6*S}" fill="white" stroke="#000" stroke-width="2"/>')
        svg.append(f'<circle cx="{X}" cy="{Y}" r="{2.75*S}" fill="none" stroke="#999" stroke-dasharray="4 3"/>')
        svg.append(f'<text x="{X+(-150 if x<0 else 30)}" y="{Y+(-28 if y<0 else 40)}">{r} M3 ({x:+.1f}, {y:+.1f})</text>')
    elif r.startswith('J'):
        x0,y0,x1,y1=rect(f,'#ffe9b3','#c78a00')
        q=f.Pads()[0].GetPosition(); qx,qy=mm(q.x)-C,mm(q.y)-C
        tx=x1+6 if x>0 or r in('J4',) else x0-6; anchor='start' if x>0 else 'end'
        ty=(y0+y1)/2+5
        if r in('J4','J5'): tx=(x0+x1)/2; anchor='middle'; ty=y1+20
        if r=='J6': tx=x1+6; anchor='start'
        svg.append(f'<text x="{tx}" y="{ty}" text-anchor="{anchor}">{NAMES[r]}</text>')
        if r not in('J4','J5'): svg.append(f'<text x="{tx}" y="{ty+18}" text-anchor="{anchor}" font-size="12" fill="#666">腳1 ({qx:+.1f}, {qy:+.1f})</text>')
    elif r in TALL:
        x0,y0,x1,y1=rect(f,'#f9d0d0','#c33')
        svg.append(f'<text x="{(x0+x1)/2}" y="{(y0+y1)/2+5}" text-anchor="middle" font-size="12">{r}</text>')
    elif r.startswith('TP'):
        X,Y=P(x,y); svg.append(f'<circle cx="{X}" cy="{Y}" r="{1.25*S}" fill="#cde" stroke="#369"/>')
# SuperMini 模組外框與 USB-C
x0,y0=P(-9,-33.5); x1,y1=P(9,-9.5)
svg.append(f'<rect x="{x0}" y="{y0}" width="{x1-x0}" height="{y1-y0}" fill="none" stroke="#36c" stroke-width="2" stroke-dasharray="6 4"/>')
ux0,uy0=P(-4.5,-36); ux1,uy1=P(4.5,-33)
svg.append(f'<rect x="{ux0}" y="{uy0}" width="{ux1-ux0}" height="{uy1-uy0}" fill="#36c"/>')
svg.append(f'<text x="{(ux0+ux1)/2}" y="{uy0-8}" text-anchor="middle" fill="#36c">SuperMini USB-C（燒錄線從這邊插）</text>')
# 直徑標註
a,bq=P(-R,R+6); c,d=P(R,R+6)
svg.append(f'<line x1="{a}" y1="{bq}" x2="{c}" y2="{d}" stroke="#000"/><line x1="{a}" y1="{bq-8}" x2="{a}" y2="{bq+8}" stroke="#000"/><line x1="{c}" y1="{d-8}" x2="{c}" y2="{d+8}" stroke="#000"/>')
svg.append(f'<text x="{(a+c)/2}" y="{bq+24}" text-anchor="middle" font-size="18">直徑 {BOARD_D:g} mm，板厚 1.6 mm</text>')
svg.append(f'<text x="20" y="30" font-size="18">座標：原點在圓心，x 往右、y 往下（USB-C 在上方），單位 mm</text>')
svg.append(f'<text x="20" y="55" font-size="14" fill="#666">黃＝接頭　紅＝高零件　藍點＝測試點　虛線圈＝M3 螺絲頭 Ø5.5</text>')
svg.append('</svg>')
cairosvg.svg2png(bytestring='\n'.join(svg).encode(),write_to=out)
print('saved',out)
