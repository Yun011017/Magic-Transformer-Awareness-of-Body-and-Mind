// 情境探索的判斷規則：node tools/tests/explore_test.mjs
import assert from 'node:assert/strict';
import { StateJudge } from '../../web/js/explore.js';

const baseline = { bpm: 70, gsr: 0.5 };
// 先餵幾秒，再看判斷結果
function run(...parts) {
  const j = new StateJudge();
  let t = 1000;
  for (const [sec, f] of parts) for (let i = 0; i < sec; i++) j.tick(t += 1000, { ok: true, bpm: 70, gsr: 0.5, baseline, ...f });
  return j;
}
const is = (name, got, want) => { assert.equal(got, want, name); console.log('✓', name); };
is('平穩', run([20, {}]).kind, 'calm');
is('都變：可能緊張', run([20, {}], [20, { bpm: 82, gsr: 0.55 }]).kind, 'both');
is('變化不到 12 秒不算', run([20, {}], [9, { bpm: 82, gsr: 0.55 }]).kind, 'calm');
is('膚電往下也算變化', run([20, {}], [20, { gsr: 0.38 }]).kind, 'gsr');
is('只有心率', run([20, {}], [20, { bpm: 80 }]).kind, 'bpm');
is('心率快 9 下不算', run([20, {}], [20, { bpm: 79 }]).kind, 'calm');
is('膚電小變化', run([20, {}], [20, { gsr: 0.54 }]).kind, 'some');
is('心率空白、膚電平穩：不是緊張', run([20, { bpm: null }]).kind, 'calm');
is('心率空白、膚電變化：只看膚電', run([20, { bpm: null }], [20, { bpm: null, gsr: 0.62 }]).kind, 'gsr');
is('緊張時心率突然空白，不再說心率快', run([20, { bpm: 90 }], [20, { bpm: null }]).kind, 'calm');
is('沒有基準不判斷', run([30, { bpm: 95, baseline: null }]).kind, null);
is('手指離開就清掉', run([20, { bpm: 90 }], [1, { ok: false }]).kind, null);
is('手指移動造成的跳動要重新算', run([20, { bpm: 90 }], [1, { gsr: 1.2 }]).kind, null);
is('基準沒有心率：先補 10 秒', run([10, { baseline: { bpm: null, gsr: 0.5 } }], [20, { bpm: 85, baseline: { bpm: null, gsr: 0.5 } }]).kind, 'bpm');
