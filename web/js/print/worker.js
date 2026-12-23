// 建模在背景執行緒跑，頁面不會卡住。每次都用新的 Manifold 實例，跑完整個丟掉，記憶體不會累積。
import Module from '../../vendor/manifold/manifold.js';
import { buildPrint } from './engine.js';

self.onmessage = async ({ data }) => {
  const { id, input, opts } = data;
  try {
    const M = await Module({ locateFile: (f) => new URL(`../../vendor/manifold/${f}`, import.meta.url).href });
    M.setup();
    const t = performance.now();
    const res = buildPrint(M, input, opts, (text, k) => self.postMessage({ id, progress: text, k }));
    res.ms = performance.now() - t;
    self.postMessage({ id, res });
  } catch (e) {
    self.postMessage({ id, error: e?.message || String(e) });
  }
};
