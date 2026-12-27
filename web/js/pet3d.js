// 首頁的 3D 夥伴舞台：把九款魔法生物（貝貝＋八款新角色）（js/pets/）接上生理訊號。
// - 每一次心跳：水晶亮一下、身體微微脹一下
// - GSR 相對基準的變化程度 level：0 平穩、1 有變化 → 平靜（動作幅度跟著變大），2 變化明顯 → 安撫（鬧彆扭臉、縮起來）
// - 完成基準或情境、點角色：開心
// - 訊號強度 intensity → 激發程度 arousal（動作幅度與速度）

import { PetStage } from './pets/stage.js';
import { mountTurnHint } from './pets/turn_hint.js';
import { PETS, petById } from './pets/data.js';
import { BACKGROUNDS, bgCss } from './backgrounds.js';
import { mountBgFx } from './bgfx.js';

export class Pet3D {
  constructor(container) {
    this.container = container;
    // 搭配存在 magicPetOutfit，和 pets.html 共用
    this.stage = new PetStage(container, { transparent: true, insets: { top: 0.27, bottom: 0.16 }, storeKey: 'magicPetOutfit', live: true });
    this.bgFx = mountBgFx(container, { posY: 0.78 }); // 背景動態（和 .pet-canvas 的 background-position 一致）
    this.happyUntil = 0;
    this.onPoke = null;
    mountTurnHint(this.stage);
    window.petAPI = {
      setPetState: (v) => this.stage.setPetState(v),
      setHeartRate: (bpm) => this.stage.setHeartRate(bpm),
      triggerHeartbeat: () => this.stage.triggerHeartbeat(),
      setArousalLevel: (v) => this.stage.setArousalLevel(v),
    };
    this.stage.on('poke', () => { this.happyUntil = performance.now() + 1500; this.onPoke?.(); });
  }
  get character() { return petById(this.stage.def.id); }

  setCharacter(id) { this.stage.setPet(petById(id).id, { keepScene: true }); }
  setBackground(id) {
    const bg = BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];
    this.container.style.backgroundImage = bgCss(bg);
    this.container.dataset.bg = bg.id;
    this.bgFx.set(bg);
    this.stage.setLight(bg.light);
  }
  beat() { this.stage.triggerHeartbeat(); }
  celebrate() { this.happyUntil = performance.now() + 4000; }

  // waiting：訊號來源已連線、但還沒放手指 → 打瞌睡
  setState({ intensity = 0, active = false, level = 0, scenario = null, waiting = false } = {}) {
    const now = performance.now();
    let s = 'calm';
    if (active && level >= 2) s = 'comfort';
    else if (now < this.happyUntil || (active && (scenario === 'happy' || scenario === 'music'))) s = 'happy';
    if (s !== this.stage.petState) this.stage.setPetState(s);
    this.stage.pet.setMood(waiting ? 'sleep' : active && level === 1 ? 'curious' : null);
    this.stage.setArousalLevel(active ? 0.2 + Math.min(1, intensity) * 0.7 + (level === 1 ? 0.1 : 0) : 0.1);
  }

  static renderThumbs() { return PetStage.renderThumbs(112); }
}

export { PETS, BACKGROUNDS };
