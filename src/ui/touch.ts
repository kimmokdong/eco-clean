// 태블릿·터치 화면: 왼쪽 아래 조이스틱으로 걷고, 오른쪽 아래 단추로 던진다(누르고 있으면 연사 능력이 있을 때 계속).
// 터치 화면이거나 화면을 손가락으로 한 번 누르면 나타난다. 마우스·키보드만 쓰면 보이지 않는다.
import { el, icon } from './dom';

export class TouchPad {
  /** 조이스틱이 민 방향(길이 0~1) */
  readonly stick = { x: 0, y: 0 };
  onThrow: (down: boolean) => void = () => {};
  private root = el('div', document.body, '', 'pad'); // 지도와 창이 열리면 CSS 가 가린다

  constructor() {
    const base = el('div', this.root, '', 'stick'), knob = el('div', base, '', 'knob');
    const go = el('button', this.root, '', 'throw');
    go.setAttribute('aria-label', '뜰채 던지기');
    icon(go, 'netEmpty', 64);
    el('span', go, '던지기');

    let id = -1;
    const move = (e: PointerEvent) => {
      const r = base.getBoundingClientRect(), R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      this.stick.x = x; this.stick.y = y;
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    };
    const stop = () => { id = -1; this.stick.x = this.stick.y = 0; knob.style.transform = ''; };
    base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture(id); move(e); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) base.addEventListener(ev, (e) => { if (e.pointerId === id) stop(); });

    go.addEventListener('pointerdown', (e) => { e.preventDefault(); go.classList.add('down'); this.onThrow(true); try { go.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 손가락 */ } });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) go.addEventListener(ev, () => { go.classList.remove('down'); this.onThrow(false); });
    go.addEventListener('contextmenu', (e) => e.preventDefault()); // 길게 누르면 뜨는 메뉴 막기

    const show = () => document.body.classList.add('touch');
    if (matchMedia('(pointer: coarse)').matches) show();
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') show(); }, { passive: true });
  }
}
