// 圓形預覽用的角色圖：把舞台上的角色連同配件，照同步到螢幕的取景拍成三張透明底的姿勢圖。
// 取景要和 screen_appearance.js 的 appearancePixels() 一樣；背景另外畫，省電模式才能換成黑底。
import { Box3, Sphere, Vector2 } from 'three';

export const POSES = ['calm', 'happy', 'comfort'];

export function lookFrames(stage, size = 466) {
  const model = stage.pet, r = stage.renderer, resume = stage.settle();
  const keep = Object.fromEntries(['state', 'stateT', 'react', 'glow', 'arousal', 'arousalTarget'].map((k) => [k, model[k]]));
  const weights = { ...model.w }, fx = stage.fx.visible, old = r.getSize(new Vector2());

  const cam = stage.camera.clone();
  cam.aspect = 1;
  const ball = new Box3().setFromObject(model.root, true).getBoundingSphere(new Sphere());
  const dir = cam.position.clone().sub(stage.controls.target).normalize();
  cam.position.copy(ball.center).addScaledVector(dir, ball.radius / (0.77 * Math.sin((cam.fov * Math.PI) / 360)));
  cam.lookAt(ball.center);
  cam.updateProjectionMatrix();

  const px = Math.ceil(size / r.getPixelRatio());
  try {
    stage.fx.visible = false;
    r.setSize(px, px, false);
    return POSES.map((state) => {
      model.setState(state);
      model.react = -1;
      model.glow = 0;
      model.setArousal(0.1);
      for (let i = 0; i < 30; i++) model.update(0.05, i * 0.05);
      r.render(stage.scene, cam);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(r.domElement, 0, 0, size, size);
      return c;
    });
  } finally {
    // 舞台換回原本的表情、大小並馬上重畫，畫面不會閃一下
    Object.assign(model, keep);
    Object.assign(model.w, weights);
    model.update(0, stage.clock.elapsedTime);
    resume();
    stage.fx.visible = fx;
    r.setSize(old.x, old.y, false);
    r.render(stage.scene, stage.camera);
  }
}
