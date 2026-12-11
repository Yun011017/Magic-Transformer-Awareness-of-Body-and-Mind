// 九款魔法生物的資料表（貝貝＋八款新角色）：新增或調整角色時只要改這裡。
// cls：角色模型類別；scene：預設背景；floating：浮空角色（下方顯示淡青色光環）
// lines：對話框文字（calm 平靜 / alert 訊號有變化 / happy 開心 / comfort 緊張待安撫 / sleep 沒放手指 / poke 點擊）

import { MoonRabbit } from './species/rabbit.js';
import { BubbleAxolotl } from './species/axolotl.js';
import { CrystalDragon } from './species/dragon.js';
import { StarJelly } from './species/jelly.js';
import { SproutSpirit } from './species/sprout.js';
import { DreamMoth } from './species/moth.js';
import { GlowRay } from './species/ray.js';
import { CrystalSnail } from './species/snail.js';
import { ShellSpirit } from './species/shell.js';

export const PETS = [
  {
    id: 'beibei', no: '00', name: '貝貝', cls: ShellSpirit, scene: 'star_water', floating: false, hover: 0, reactDur: 1.3,
    desc: '貝殼裡的小精靈',
    color: '#ffd9ec',
    lines: {
      calm: ['你的訊號很平穩，我也跟著放鬆了～', '貝殼慢慢開、慢慢闔，跟你一起呼吸', '珍珠在旁邊陪我們'],
      happy: ['好開心！貝殼都打開了！', '耳朵翹起來啦～', '嘿嘿，今天也很棒'],
      comfort: ['我先躲進貝殼一下下，你也慢慢吸氣', '沒關係，我在這裡陪你', '吸氣…吐氣…貝殼慢慢打開'],
      alert: ['我感覺到你的訊號在變化！', '寶石亮了一下，發生什麼事？', '我們一起看看'],
      sleep: ['把手指放上感測區，我們來建立你的基準吧！'],
      poke: ['貝殼被敲了一下！', '嗨～', '嘿嘿，好癢'],
    },
  },
  {
    id: 'rabbit', no: '01', name: '月眠兔', cls: MoonRabbit, scene: 'moon_sea', floating: true, hover: 0.12, reactDur: 1.4,
    desc: '坐在月牙上的淡紫兔',
    color: '#cbbcf0',
    lines: {
      calm: ['月亮慢慢搖，我們一起呼吸～', '雲好軟，好想睡一下', '今晚的月光剛剛好'],
      happy: ['耳朵都豎起來了！', '月亮也在跟我們笑', '好開心，想翻個身'],
      comfort: ['抱緊月亮，慢慢吸氣…', '我在這裡，陪你慢慢來', '先停一下，吐氣～'],
      alert: ['咦？月亮晃了一下，你的訊號在變化', '耳朵感覺到了什麼', '我在旁邊，一起看看'],
      sleep: ['把手指放上來，月眠兔就醒來囉'],
      poke: ['唔…被叫醒了', '耳朵好癢！', '嘿嘿，我在'],
    },
  },
  {
    id: 'axolotl', no: '02', name: '泡泡螈', cls: BubbleAxolotl, scene: 'bubble_pool', floating: false, hover: 0, reactDur: 1.3,
    desc: '吐泡泡的薄荷螈',
    color: '#a9e6cf',
    lines: {
      calm: ['咕嚕咕嚕，泡泡慢慢升起', '水溫剛剛好～', '鰓鰓在輕輕擺動'],
      happy: ['吐一串大泡泡！', '尾巴停不下來啦', '好快樂，咕嚕！'],
      comfort: ['跟著泡泡一起慢慢吐氣', '沒關係，我們躲進水草一下', '一顆泡泡、兩顆泡泡…'],
      alert: ['泡泡變多了，訊號有變化喔', '鰓鰓感覺到你了', '我們一起觀察看看'],
      sleep: ['手指放上來，泡泡螈陪你吐泡泡'],
      poke: ['咕嚕！嚇我一跳', '鰓鰓抖抖～', '要一起吐泡泡嗎？'],
    },
  },
  {
    id: 'dragon', no: '03', name: '晶角龍', cls: CrystalDragon, scene: 'crystal_valley', floating: false, hover: 0, reactDur: 1.5,
    desc: '蜜桃色的小龍',
    color: '#f6c3a8',
    lines: {
      calm: ['水晶在輕輕發亮', '翅膀休息中', '山谷好安靜'],
      happy: ['拍拍翅膀，飛一下下！', '尾巴的水晶閃閃的', '今天是冒險日！'],
      comfort: ['把翅膀收起來，慢慢呼吸', '我幫你守著，別擔心', '深呼吸，像山谷的風'],
      alert: ['水晶亮了一下！訊號在變化', '翅膀豎起來了，發生什麼事？', '別擔心，我在這裡'],
      sleep: ['手指放上來，一起出發冒險吧'],
      poke: ['嗷！是小小的龍吼', '角角不能摸啦', '要一起冒險嗎？'],
    },
  },
  {
    id: 'jelly', no: '04', name: '星鈴水母', cls: StarJelly, scene: 'star_water', floating: true, hover: 0.25, reactDur: 1.4,
    desc: '會叮鈴響的水母',
    color: '#a9c8f5',
    lines: {
      calm: ['一收、一放，慢慢漂', '星光在水裡晃呀晃', '叮鈴～好安靜'],
      happy: ['觸手跳舞中！', '叮鈴叮鈴～', '星星都亮起來了'],
      comfort: ['跟著我收縮，吸…吐…', '小水晶陪你晃一晃', '慢慢漂就好'],
      alert: ['叮鈴！訊號有點不一樣', '觸手感覺到水波了', '我們慢慢看看'],
      sleep: ['手指放上來，星鈴水母就會亮起來'],
      poke: ['叮鈴！', '觸手縮起來了', '水波一圈圈～'],
    },
  },
  {
    id: 'sprout', no: '05', name: '芽芽靈', cls: SproutSpirit, scene: 'morning_forest', floating: false, hover: 0, reactDur: 1.3,
    desc: '頭上長嫩葉的種子',
    color: '#b9e08f',
    lines: {
      calm: ['曬著晨光，慢慢長大', '葉子在呼吸', '泥土的味道好香'],
      happy: ['葉子拍拍手！', '又長高一點點了', '跳一下～'],
      comfort: ['把根扎穩，慢慢吸氣', '我們一起等太陽出來', '像葉子一樣放鬆'],
      alert: ['葉子抖了一下，訊號在變化', '我感覺到你了', '一起看看發生什麼事'],
      sleep: ['手指放上來，芽芽靈要發芽囉'],
      poke: ['呀，好癢！', '葉子抖一抖', '要一起曬太陽嗎？'],
    },
  },
  {
    id: 'moth', no: '06', name: '夢織蛾', cls: DreamMoth, scene: 'dusk_garden', floating: true, hover: 0.2, reactDur: 1.4,
    desc: '暮色花園的小蛾',
    color: '#e7c4ea',
    lines: {
      calm: ['翅膀輕輕扇，織一個夢', '暮色好溫柔', '觸角在聽風'],
      happy: ['在花園裡轉一圈！', '星塵灑下來了', '翅膀好輕盈'],
      comfort: ['收起翅膀，靜靜休息', '我幫你織一個安心的夢', '慢慢吐氣～'],
      alert: ['觸角動了，訊號有變化喔', '翅膀感覺到風了', '我陪你看看'],
      sleep: ['手指放上來，夢織蛾幫你織個夢'],
      poke: ['觸角彈一下！', '撲撲～', '要聽我的夢嗎？'],
    },
  },
  {
    id: 'ray', no: '07', name: '浮光魟', cls: GlowRay, scene: 'star_river', floating: true, hover: 0.15, reactDur: 1.5,
    desc: '星河裡滑行的魟',
    color: '#b5a4ea',
    lines: {
      calm: ['在星河裡慢慢滑行', '尾巴輕輕捲著', '好安靜的夜空'],
      happy: ['翻個身給你看！', '鰭鰭揮揮～', '星星在追我'],
      comfort: ['跟著鰭的波浪呼吸', '慢慢漂，不著急', '我在旁邊陪你'],
      alert: ['星河起波紋了，訊號在變化', '鰭鰭感覺到了', '我們一起看看'],
      sleep: ['手指放上來，一起去星河吧'],
      poke: ['咻～', '尾巴捲起來了', '一起去星河吧'],
    },
  },
  {
    id: 'snail', no: '08', name: '晶殼蝸', cls: CrystalSnail, scene: 'moss_garden', floating: false, hover: 0, reactDur: 1.6,
    desc: '背著水晶殼的蝸牛',
    color: '#e9d9f2',
    lines: {
      calm: ['慢慢走，慢慢看', '苔蘚上有露水', '殼裡的水晶在發光'],
      happy: ['觸角轉圈圈！', '今天走得比較快喔', '露水好甜'],
      comfort: ['先躲一下下，再出來', '慢慢來就好', '跟我一樣慢慢呼吸'],
      alert: ['觸角豎起來了，有變化喔', '殼裡的水晶亮了一下', '慢慢看就好'],
      sleep: ['手指放上來，晶殼蝸就會探出頭'],
      poke: ['縮～', '觸角碰碰', '嗨，慢慢好'],
    },
  },
];

export const petById = (id) => PETS.find((p) => p.id === id) ?? PETS[0];
