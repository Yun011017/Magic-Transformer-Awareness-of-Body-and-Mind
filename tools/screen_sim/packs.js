// 拍好圓形螢幕動作預覽頁（web/screen.html）用的角色素材：web/screen/<角色>.bin（示範穿搭）和 <角色>-bare.bin（裸裝），
// 加長動作在同名的 -show.bin。
// 改了角色、配件、screen_appearance.js 或 screen_moves.js 之後重跑，再把 web/js/screen_page.js 的 PACKS 加一。
//
// 需要：Node.js、Playwright（npm i playwright）
// 用法：node tools/screen_sim/packs.js [角色 id…]    不指定就九隻全拍（約三分鐘）
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const WEB = path.resolve(__dirname, '../../web'), OUT = path.join(WEB, 'screen');
const TYPES = { '.js': 'text/javascript', '.jpg': 'image/jpeg', '.html': 'text/html' };
// 只借用主頁的模組版本表，不跑主頁
const blank = `<!doctype html>${fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').match(/<script type="importmap">[\s\S]*?<\/script>/)[0]}<div id="stage" style="width:300px;height:300px"></div>`;
const server = http.createServer((q, r) => {
  const name = decodeURIComponent(q.url.split('?')[0]), file = path.join(WEB, name);
  if (name === '/') return r.setHeader('content-type', 'text/html').end(blank);
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file)) return r.writeHead(404).end();
  r.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream').end(fs.readFileSync(file));
});

(async () => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const all = await page.evaluate(async () => {
    const at = (p) => new URL(p, location.href).href;
    const [{ PetStage, PETS, SETS }, { BACKGROUNDS }, { appearancePixels }] = await Promise.all(['js/pets/stage.js', 'js/backgrounds.js', 'js/screen_appearance.js'].map((p) => import(at(p))));
    const stage = new PetStage(document.getElementById('stage'), { transparent: true });
    stage.renderer.setAnimationLoop(null);
    window.shoot = async (id, dressed) => {
      const bg = BACKGROUNDS.find((b) => b.id === PETS.find((p) => p.id === id).scene);
      stage.clearAccessories();
      stage.setPet(id);
      if (dressed) stage.applySet(SETS.findLast((s) => s.pet === id).id);   // 每隻最新的一套
      stage.setLight(bg.light);
      const { pack, show } = await appearancePixels(stage, bg);
      return [pack, show].map((d) => {
        let s = '';
        for (let i = 0; d && i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192));
        return btoa(s);
      });
    };
    return PETS.map((p) => p.id);
  });
  fs.mkdirSync(OUT, { recursive: true });
  for (const id of process.argv.length > 2 ? process.argv.slice(2) : all) for (const dressed of [true, false]) {
    const [main, show] = await page.evaluate(([i, d]) => window.shoot(i, d), [id, dressed]);
    for (const [b64, more] of [[main, ''], [show, '-show']]) {
      const data = Buffer.from(b64, 'base64'), name = `${id}${dressed ? '' : '-bare'}${more}.bin`;
      if (!data.length) throw new Error(`${name} 放不下`);
      fs.writeFileSync(path.join(OUT, name), data);
      console.log(name, `${Math.round(data.length / 1024)} KB`);
    }
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
