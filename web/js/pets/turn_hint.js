// 角色下方的小提示：可以點、可以左右拖曳。拖過一次就收起來，之後不再出現
const KEY = 'magicTurnHint';

export function mountTurnHint(stage) {
  let seen = false;
  try { seen = !!localStorage.getItem(KEY); } catch {}
  if (seen) return;
  const el = document.createElement('p');
  el.className = 'turn-hint';
  el.textContent = '點一下看表演・來回摸摸牠・左右拖曳看造型';
  stage.container.appendChild(el);
  let done = false;
  stage.on('turn', () => {
    if (done) return;
    done = true;
    try { localStorage.setItem(KEY, '1'); } catch {}
    el.classList.add('gone');
    setTimeout(() => el.remove(), 600);
  });
}
