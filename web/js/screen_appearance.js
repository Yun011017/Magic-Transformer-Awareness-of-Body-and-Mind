import {Box3, Sphere, Vector2} from 'three';
// Generate the three display poses from the same dressed mesh and scene.
export async function appearancePixels(stage, bg) {
  const n = 160;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  const tex = bg.image ? new Image() : null;
  if (tex) tex.src = bg.image;
  const frames = [];
  const pixels = [];
  const model = stage.pet;
  const previous = Object.fromEntries(['state','stateT','react','glow','arousal','arousalTarget']
    .map(key => [key,model[key]]));
  const previousWeights = {...model.w};
  const effectsVisible = stage.fx.visible;
  const camera = stage.camera.clone();
  camera.aspect = 1;
  const bounds=new Box3().setFromObject(stage.pet.root,true).getBoundingSphere(new Sphere());
  const direction=camera.position.clone().sub(stage.controls.target).normalize();
  const distance=bounds.radius/(0.77*Math.sin(camera.fov*Math.PI/360));
  camera.position.copy(bounds.center).addScaledVector(direction,distance);
  camera.lookAt(bounds.center);
  camera.updateProjectionMatrix();
  const renderer = stage.renderer;
  const oldSize = renderer.getSize(new Vector2());
  try {
    stage.fx.visible = false;
    renderer.setSize(320,320,false);
    for (const state of ['calm','happy','comfort']) {
      model.setState(state);
      stage.pet.react = -1;
      stage.pet.glow = 0;
      stage.pet.setArousal(0.1);
      for(let i=0;i<30;i++) stage.pet.update(0.05,i*0.05);
      renderer.render(stage.scene,camera);
      const frame=document.createElement('canvas');
      frame.width=frame.height=n;
      frame.getContext('2d').drawImage(renderer.domElement,0,0,n,n);
      frames.push(frame);
    }
  } finally {
    Object.assign(model,previous);
    Object.assign(model.w,previousWeights);
    model.update(0,stage.clock.elapsedTime);
    stage.fx.visible = effectsVisible;
    renderer.setSize(oldSize.x,oldSize.y,false);
  }
  if(tex) await tex.decode();
  for(const frame of frames){
      const gradient = ctx.createLinearGradient(0,0,n,n);
      gradient.addColorStop(0,'#3a2a6e'); gradient.addColorStop(1,'#141a33');
      ctx.fillStyle = gradient; ctx.fillRect(0,0,n,n);
      if (tex) {
        const side = Math.min(tex.width,tex.height);
        ctx.drawImage(tex,(tex.width-side)/2,(tex.height-side)/2,side,side,0,0,n,n);
      }
      ctx.drawImage(frame,0,0,n,n);
      const rgba = ctx.getImageData(0,0,n,n).data;
      for(let i=0;i<rgba.length;i+=4)
        pixels.push((rgba[i]>>3)<<11 | (rgba[i+1]>>2)<<5 | rgba[i+2]>>3);
  }
  return pixels;
}

// send(obj)：送一筆訊息（Wi-Fi 或 USB）；listen(fn)：登記接收螢幕回覆的函式
export async function sendAppearance(send, pixels, listen, progress) {
  const id = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  for(let offset=0;offset<pixels.length;) {
    const chunk = pixels.slice(offset, offset+192);
    const end = offset + chunk.length;
    await new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>finish(new Error('螢幕未回應，請確認兩塊板的連線與韌體後重試')),4500);
      function finish(error){ clearTimeout(timer); listen(null); error ? reject(error) : resolve(); }
      listen(e=>{
        if(e.evt==='closed' || (e.evt==='screen' && !e.online)) finish(new Error('連線中斷，請重新同步'));
        else if(e.evt==='lookAck' && e.id===id) {
          if(e.next===end) finish();
          else finish(new Error('螢幕無法接收素材，請重試'));
        }
      });
      Promise.resolve(send({cmd:'look',id,offset,data:chunk.map(v=>v.toString(16).padStart(4,'0')).join('')}))
        .catch(()=>finish(new Error('傳送失敗，請確認連線後重試')));
    });
    offset=end; progress(Math.round(100*offset/pixels.length));
  }
}
