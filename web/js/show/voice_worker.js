// 在背景把唱歌的單音算好，畫面才不會卡住
import { render, RATE } from '../sound/synth.js';
import { layersOf } from './song.js';
self.onmessage = ({ data }) => { const pcm = render(layersOf(data)); self.postMessage({ key: data.key, pcm, rate: RATE }, [pcm.buffer]); };
