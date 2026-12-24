// 建模和 .stp 轉檔在背景執行緒跑，頁面不會卡住。每次都用新的 Manifold 實例，跑完整個丟掉，記憶體不會累積。
import Module from '../../vendor/manifold/manifold.js';
import { buildPrint } from './engine.js?v=5';
import { lighten, toSTEP } from './step.js';

self.onmessage = async ({ data }) => {
  const { id, input, opts, step } = data;
  try {
    const M = await Module({ locateFile: (f) => new URL(`../../vendor/manifold/${f}`, import.meta.url).href });
    M.setup();
    if (step) { // { pieces, title }：把建好的零件轉成 .stp
      const { pieces, tol } = lighten(M, step.pieces), { text, faces, colors } = toSTEP(pieces, step.title);
      self.postMessage({ id, step: { blob: new Blob([text], { type: 'model/step' }), faces, colors, tol } });
      return;
    }
    const t = performance.now();
    const res = buildPrint(M, input, opts, (text, k) => self.postMessage({ id, progress: text, k }));
    res.ms = performance.now() - t;
    self.postMessage({ id, res });
  } catch (e) {
    self.postMessage({ id, error: e?.message || String(e) });
  }
};
