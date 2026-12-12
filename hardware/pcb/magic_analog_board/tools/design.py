# 變身器類比訊號板：照 docs/report/接線核對.html STEP 19 最終狀態
# (ref, lib_id, value, footprint, {pin: net}, note)
FP_R='Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal'
FP_C='Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm'
FP_CP='Capacitor_THT:CP_Radial_D5.0mm_P2.00mm'
FP_CP100='Capacitor_THT:CP_Radial_D6.3mm_P2.50mm'
FP_DIP='Package_DIP:DIP-8_W7.62mm_Socket'
FP_XH2='Connector_JST:JST_XH_B2B-XH-A_1x02_P2.50mm_Vertical'
FP_D='Diode_THT:D_DO-41_SOD81_P10.16mm_Horizontal'
FP_CP1000='Capacitor_THT:CP_Radial_D10.0mm_P5.00mm'
FP_TP='TestPoint:TestPoint_Loop_D2.50mm_Drill1.0mm'
def H(n): return f'Connector_PinHeader_2.54mm:PinHeader_1x{n:02d}_P2.54mm_Vertical'
R=lambda ref,val,a,b,note='':(ref,'Device:R',val,FP_R,{'1':a,'2':b},note)
C=lambda ref,val,a,b,note='':(ref,'Device:C',val,FP_C,{'1':a,'2':b},note)
CP=lambda ref,val,p,n,note='',fp=FP_CP:(ref,'Device:C_Polarized',val,fp,{'1':p,'2':n},note)
GROUPS=[
 ('1. 電源（STEP 1、14、19）',[
  ('J1','Connector_Generic:Conn_01x02','PWR_5V_IN',FP_XH2,{'1':'+5V_FB','2':'GND'},'電源 5V IN：升壓模組 OUT+ 經開關'),
  R('R20','10R','+5V_FB','+5V_A','類比電源濾波'),
  CP('C10','100uF','+5V_A','GND','類比電源濾波',FP_CP100),
  C('C1','100nF','+5V_A','GND','U1 去耦'),
  C('C2','100nF','+5V_A','GND','U2 去耦'),
  C('C3','100nF','+5V_A','GND','U3 去耦'),
 ]),
 ('2. 1 V 參考電壓與緩衝（STEP 2、3）',[
  R('R1','10k','+5V_A','VREF_S1','VREF 上臂 1/4'),
  R('R2','10k','VREF_S1','VREF_S2','VREF 上臂 2/4'),
  R('R3','10k','VREF_S2','VREF_S3','VREF 上臂 3/4'),
  R('R4','10k','VREF_S3','VREF_DIV','VREF 上臂 4/4'),
  R('R5','10k','VREF_DIV','GND','VREF 下臂'),
  CP('C4','10uF','VREF_DIV','GND','VREF 濾波'),
 ]),
 ('3. PPG 高通、放大、低通（STEP 4–6）',[
  CP('C5','1uF','PPG_RAW','PPG_HPF','HPF 電容'),
  R('R6','330k','PPG_HPF','VREF','HPF 電阻'),
  R('R7','100k','PPG_AMP','PPG_FB','Rf'),
  R('R8','10k','PPG_FB','VREF','Rg'),
  R('R9','33k','PPG_AMP','PPG_OUT','LPF 電阻'),
  CP('C6','1uF','PPG_OUT','GND','LPF 電容'),
 ]),
 ('4. 比較器與 LED 驅動（STEP 7、8、19）',[
  ('RV1','Device:R_Potentiometer_Trim','10k','Potentiometer_THT:Potentiometer_Bourns_3296W_Vertical',{'1':'+5V_A','2':'VTH','3':'GND'},'VTH 門檻'),
  R('R10','1M','PULSE_OUT','PPG_OUT','遲滯'),
  R('R11','4.7k','PULSE_OUT','3V3','上拉到 3V3'),
  R('R12','10k','PULSE_OUT','LED_B','基極電阻：STEP 10 已拔除，預設不焊'),
  ('Q1','Device:Q_NPN_EBC','H9013','Package_TO_SOT_THT:TO-92_Inline_Wide',{'1':'GND','2':'LED_B','3':'LED_C'},''),
  ('D1','Device:LED','LED','LED_THT:LED_D5.0mm',{'1':'LED_C','2':'LED_ANODE'},''),
  R('R13','1k','LED_ANODE','+5V_A','LED 限流'),
 ]),
 ('5. GSR 低通與緩衝（STEP 9）',[
  R('R14','100k','GSR_RAW','GSR_FILTER','GSR 低通'),
  CP('C7','10uF','GSR_FILTER','GND','GSR 低通'),
 ]),
 ('6. ADC 分壓、感測器與 ESP32（STEP 10、16–19）',[
  R('R15','100k','PPG_OUT','PPG_ADC','PPG 分壓上臂'),
  R('R16','100k','PPG_ADC','GND','PPG 分壓下臂'),
  C('C8','100nF','PPG_ADC','GND','PPG ADC 濾波'),
  R('R17','100k','GSR_OUT','GSR_ADC','GSR 分壓上臂'),
  R('R18','100k','GSR_ADC','GND','GSR 分壓下臂'),
  C('C9','100nF','GSR_ADC','GND','GSR ADC 濾波'),
  C('C11','100nF','3V3','GND','PPG 感測器去耦'),
  CP('C12','10uF','3V3','GND','PPG 感測器去耦'),
  ('J2','Connector_Generic:Conn_01x03','PPG_SENSOR',H(3),{'1':'PPG_RAW','2':'3V3','3':'GND'},'S / + / −'),
  ('J3','Connector_Generic:Conn_01x04','GSR_SENSOR',H(4),{'1':'GSR_RAW','2':None,'3':'+5V_A','4':'GND'},'SIG / NC / VCC / GND'),
  ('J4','Connector_Generic:Conn_01x09','SuperMini_L','Connector_PinSocket_2.54mm:PinSocket_1x09_P2.54mm_Vertical',
     {'1':None,'2':None,'3':'GPIO1','4':None,'5':'GPIO3','6':'PPG_ADC','7':'GSR_ADC','8':'PULSE_OUT','9':'GPIO7'},'TX RX G1 G2 G3 G4 G5 G6 G7'),
  ('J5','Connector_Generic:Conn_01x09','SuperMini_R','Connector_PinSocket_2.54mm:PinSocket_1x09_P2.54mm_Vertical',
     {'1':'+5V_FB','2':'GND','3':'3V3','4':'GPIO13','5':'GPIO12','6':'GPIO11','7':'GPIO10','8':'GPIO9','9':'GPIO8'},'5V GND 3V3 G13 G12 G11 G10 G9 G8'),
  ('J6','Connector_Generic:Conn_01x10','DISPLAY',H(10),{'1':'+5V_FB','2':'3V3','3':'GND','4':'GPIO10','5':'GPIO11','6':'GPIO12','7':'GPIO13','8':'GPIO3','9':'GPIO1','10':'GPIO8'},'螢幕預留：5V 3V3 GND CS/G10 SDA/G11 SCL/G12 DC/G13 RES/G3 BLK/G1，G8 備用（喇叭已取消）'),
 ]),
 ('7. 回饋：震動馬達、WS2812B 燈環（STEP 11、12；喇叭已由螢幕取代）',[
  R('R21','330R','GPIO7','MOTOR_B','馬達基極電阻'),
  R('R22','10k','MOTOR_B','GND','馬達基極下拉'),
  ('Q2','Device:Q_NPN_EBC','H9013','Package_TO_SOT_THT:TO-92_Inline_Wide',{'1':'GND','2':'MOTOR_B','3':'MOTOR_LOW'},'馬達低側開關'),
  ('D2','Diode:1N4007','1N4007',FP_D,{'1':'+5V_FB','2':'MOTOR_LOW'},'馬達續流二極體（色環 K 接 5V）'),
  ('J7','Connector_Generic:Conn_01x02','MOTOR',H(2),{'1':'+5V_FB','2':'MOTOR_LOW'},'M+ / M−'),
  R('R23','330R','GPIO9','LED_DATA','燈環資料電阻'),
  CP('C13','1000uF','+5V_FB','GND','燈環電源電容',FP_CP1000),
  ('J8','Connector_Generic:Conn_01x03','LED_RING',H(3),{'1':'LED_DATA','2':'+5V_FB','3':'GND'},'DIN / 5V / GND'),
 ]),
 ('8. 測試點（ADALM2000 量測用）',[
  *[(f'TP{i+1}','Connector:TestPoint',n,FP_TP,{'1':n},'測試點') for i,n in enumerate(['VREF','PPG_AMP','PPG_OUT','VTH','PULSE_OUT','GSR_OUT','GND','GND'])],
 ]),
]
# IC：(ref, lib, value, fp, {pin:net})
ICS=[
 ('U1','Amplifier_Operational:LM358','LM358',FP_DIP,{'1':'PPG_AMP','2':'PPG_FB','3':'PPG_HPF','4':'GND','5':'VREF_DIV','6':'VREF','7':'VREF','8':'+5V_A'},'PPG 放大 + VREF 緩衝'),
 ('U2','Comparator:LM393','LM393',FP_DIP,{'1':'PULSE_OUT','2':'VTH','3':'PPG_OUT','4':'GND','5':'GND','6':'GND','7':None,'8':'+5V_A'},'比較器（B 通道閒置）'),
 ('U3','Amplifier_Operational:LM358','LM358',FP_DIP,{'1':'GSR_OUT','2':'GSR_OUT','3':'GSR_FILTER','4':'GND','5':'GND','6':'U3B_OUT','7':'U3B_OUT','8':'+5V_A'},'GSR 緩衝（B 通道閒置）'),
]
HOLES=['H1','H2','H3','H4']
DNP={'R12'}
# 走線寬度（mm）：電源與地用 Power 網路類別
POWER_NETS={'+5V_FB','+5V_A','3V3','GND','MOTOR_LOW'}
TRACK_POWER=1.0
TRACK_SIGNAL=0.5
# 接頭腳位絲印：ref: (各腳名稱, dx, dy, 旋轉, 對齊 -1 右/0 中/1 左)
CONN_LABELS={
 'J1':(['5V','GND'],0,1.9,0,0),
 'J2':(['S','+','-'],-1.6,0,0,-1),
 'J3':(['SIG','NC','VCC','GND'],-1.6,0,0,-1),
 'J4':(['TX','RX','G1','G2','G3','G4','G5','G6','G7'],-1.8,0,0,-1),
 'J5':(['5V','GND','3V3','G13','G12','G11','G10','G9','G8'],1.8,0,0,1),
 'J6':(['5V','3V3','GND','G10','G11','G12','G13','G3','G1','G8'],0,-1.6,90,1),
 'J7':(['M+','M-'],1.6,0,0,1),
 'J8':(['DIN','5V','GND'],1.6,0,0,1),
}
# 板子外形：圓形，直徑（mm）
BOARD_D=85
