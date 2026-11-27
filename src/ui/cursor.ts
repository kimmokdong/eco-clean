// 마우스 커서: 뜰채가 담는 원과, 지금 던질 수 있는지를 보여 주는 뜰채 그림. 게임 화면 위에서만 보인다.
import { el, icon, paintIcon } from './dom';

/** ok 던질 수 있음, far 너무 멂(또는 땅), heavy 너무 무거움, full 봉투가 가득 */
export type Aim = 'ok' | 'far' | 'land' | 'heavy' | 'full';
const NETS = ['netEmpty', 'netEmpty2', 'netEmpty3', 'netEmpty4'];
const SIZE = 46;

export class Cursor {
  private readonly root = document.getElementById('cur')!;
  private readonly ring: HTMLElement; private readonly arc: HTMLElement;
  private readonly hold: HTMLElement; private readonly pic: HTMLElement;
  private shown = ''; private art = ''; private arcKey = -1; private r = 0;

  constructor(canvas: HTMLElement) {
    this.ring = el('span', this.root, '', 'ring'); this.arc = el('span', this.root, '', 'arc'); el('span', this.root, '', 'dot');
    this.hold = el('span', this.root, '', 'hold'); this.pic = icon(this.hold, NETS[0], SIZE);
    icon(this.hold, 'icoWeight', 26).classList.add('w'); el('b', this.hold, '', 'no');
    canvas.addEventListener('pointerenter', () => { this.root.hidden = false; });
    canvas.addEventListener('pointerleave', () => { this.root.hidden = true; });
  }

  /** r = 원의 반지름(px), ready = 다시 던질 준비가 된 정도(0~1) */
  sync(x: number, y: number, r: number, aim: Aim, ready: number, tier: number) {
    this.root.style.transform = `translate(${x}px, ${y}px)`;
    const cooling = ready < 1 && aim !== 'far' && aim !== 'land', key = `${aim}|${cooling}`;
    if (key !== this.shown) { this.shown = key; this.root.className = `${aim} ${cooling ? 'cool' : ''} t${tier}`; }
    const art = aim === 'full' ? 'bagFull' : NETS[tier] ?? NETS[0];
    if (art !== this.art) { this.art = art; paintIcon(this.pic, art, SIZE); this.shown = ''; }
    const rr = Math.round(r);
    if (rr !== this.r) {
      this.r = rr;
      for (const e of [this.ring, this.arc]) { e.style.width = e.style.height = `${rr * 2}px`; e.style.left = e.style.top = `${-rr}px`; }
      this.hold.style.left = this.hold.style.top = `${rr * 0.6}px`;
    }
    const deg = cooling ? Math.round(ready * 60) * 6 : 0;
    if (deg !== this.arcKey) { this.arcKey = deg; this.arc.style.setProperty('--a', `${deg}deg`); }
  }
}
