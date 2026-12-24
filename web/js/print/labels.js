// 風險清單用的零件中文名稱
const L = {
  coral: '珊瑚', straw: '吸管', wheel: '輪子', tank: '水箱', cloth: '布料', flower: '花', bow: '蝴蝶結', streamer: '飄帶', pendant: '墜飾', stone: '小石', chain: '鏈珠', drop: '水滴墜',
  halo_pivot: '光環', petal: '花瓣', skirt_petal: '裙瓣', pearl_lamp: '珍珠燈', jelly_clip: '水母夾', conch: '海螺', tassel: '流蘇', fan_veil: '扇形紗', conch_lantern: '海螺燈', hanging_drop: '垂墜水滴', dewdrop: '露珠', dewdrop_trim: '露珠滾邊',
  foam_clip: '浪花夾', fin: '鰭片', btn: '鈕扣', ribbon_tails: '緞帶尾', cameo: '浮雕墜', ring: '環圈', horn_band: '角環', set_gem: '鑲嵌寶石', seg: '分節', petal_badge: '花瓣徽章', crown_body: '皇冠', bag: '背包', popcorn_cup: '爆米花杯', spoon: '湯匙', spoon_body: '湯匙',
  tray: '托盤', ice_cuff: '冰晶袖口', hem_pt: '裙襬尖端', leaf_motif: '葉形紋樣', side_knot: '側邊結', pv: '花綵珠', mic: '麥克風', mic_head: '麥克風頭', antenna: '天線', panel: '面板', clip: '夾子', hat: '帽子', calyx_cuff: '花萼袖口', dew_charm: '露珠吊飾', sepal: '花萼', dew_brooch: '露珠胸針',
  spool: '線軸', ruler_clip: '尺夾', scissors: '剪刀', cushion: '軟墊', medal: '勳章', strand: '細鏈', ear_wrap: '耳飾', buckle: '扣環', moon_buckle: '月牙扣', clamp: '夾具', lamp: '頭燈', wrench: '扳手', cape: '披風', sheet: '薄片', fin_sleeve_soft: '鰭袖', tail_tassel: '尾部流蘇', clasp: '扣件',
  crystal_pin: '水晶別針', ribbon: '緞帶', wave: '波浪飾', compass: '羅盤', astrolabe: '星盤', page: '書頁', star_map: '星圖', dew_cuff: '露珠袖口', seed_btn: '種子扣', sprig: '枝芽', fern_mantle: '蕨葉披覆', case: '展示盒', awning: '遮棚', oven_door: '烤箱門', leaf_cap: '葉帽', mail_bag: '郵差包', charm: '吊飾',
  bootie: '小靴', berries: '莓果', autumn_brooch: '秋葉胸針', boot: '雨靴', bottle: '瓶子', acorn: '橡果',
  body: '身體', tail: '尾巴', crystal: '水晶', blush: '腮紅', shell: '貝殼', shell_bottom: '下貝殼', shell_lid: '上貝殼', pearl: '珍珠', belly: '肚子', horn: '角', crest: '背棘', wing: '翅膀', tail_skin: '尾巴', tail_crystal: '尾端水晶', foot: '腳', bell: '傘體', bell_dome: '傘體', bell_rim: '傘緣', tentacle: '觸手', crystal_hanger: '水晶吊座',
  moon: '月牙', paw: '手', head: '頭', head_tip: '頭尖', stem: '莖', leaf: '葉子', collar: '領口', root: '根', gill: '外鰓', leg: '腿', eye: '眼睛', ear: '耳朵',
  eyes_happy: '笑眼', eyelid: '眼皮', eye_half: '眼睛', brow: '眉毛', mouth: '嘴巴', lid_line: '眼皮線', glint: '眼睛高光',
};
export function partLabel(name) {
  if (!name || name.startsWith('acc_')) return '主體與細節';
  return L[name] || L[name.replace(/_(-?[\d.]+|[LR]\d?|[FBUL][LR])$/, '')] || '細節';
}
