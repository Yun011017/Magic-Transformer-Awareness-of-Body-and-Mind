// 穿搭同步狀態：網頁現在的搭配，和螢幕最後一次確認收下的是不是同一套。
// 螢幕還不會回報自己顯示哪一套，所以只有「這次開著網頁時親眼看到螢幕回覆收完」才算已同步；
// 重新整理網頁或換一塊螢幕（重新接 USB）之後，就退回「尚未確認」。

const KEY = 'screenLastLook';   // { at, sig }
const BUILTIN = 'builtin';      // 螢幕已恢復成內建的貝貝

// 一套搭配的識別：角色＋身上的配件（不分先後）＋背景
export const lookSig = (pet, items, bg) => [pet, [...items].sort().join(','), bg].join('|');

export class LookState {
  constructor() {
    try { this.last = JSON.parse(localStorage.getItem(KEY)); } catch { this.last = null; }
    if (!this.last?.sig) this.last = null;
    this.confirmed = false;
  }

  // 螢幕確認收完 sig 這一套（傳送途中就算又換了搭配，記的也是當時送出的那一套）
  done(sig) {
    this.last = { at: Date.now(), sig };
    this.confirmed = true;
    try { localStorage.setItem(KEY, JSON.stringify(this.last)); } catch {}
  }
  doneBuiltin() { this.done(BUILTIN); }

  // 接上的可能是另一塊螢幕
  newDevice() { this.confirmed = false; }

  // none：沒同步過；dirty：和上次送的不同；builtin：螢幕是預設貝貝；unsure：同一套但無法確認；synced：已同步
  of(sig) {
    if (!this.last) return 'none';
    if (this.last.sig === BUILTIN) return 'builtin';
    if (this.last.sig !== sig) return 'dirty';
    return this.confirmed ? 'synced' : 'unsure';
  }
}

export const LOOK_TEXT = {
  none: ['off', '尚未同步'],
  dirty: ['warn', '有變更，尚未同步'],
  builtin: ['warn', '螢幕是預設貝貝，這套尚未同步'],
  unsure: ['off', '尚未確認同步狀態'],
  synced: ['on', '已同步'],
};
