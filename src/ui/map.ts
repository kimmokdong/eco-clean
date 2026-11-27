// 지도 화면에 덧입히는 두루마리: 호수 전체의 깨끗해진 정도, 분리수거장 팻말, 무거운 쓰레기가 많은 곳, 내 자리.
// 호수 그림은 게임이 그대로 그린다(main.ts 의 setMap). 여기는 그 위의 글과 표시만 맡는다.
import type { Camera } from '../camera';
import { RECYCLE_SPOTS, WORLD } from '../map/lakeMap';
import type { Slots } from '../state/slots';
import { settings } from '../settings';
import { closeButton, el, icon, paintIcon } from './dom';

const CELL = 300, HEAPS = 4, HEAP_GAP = 800; // 무거운 무더기: 이 칸마다 세어, 이만큼 떨어진 가장 많은 곳들

interface Mark { box: HTMLElement; x: number; y: number }

export class MapSheet {
  private readonly layer: HTMLElement;
  private readonly whole: HTMLElement; private readonly wholeText: HTMLElement;
  private readonly heaps: Mark[];
  private readonly stations: Mark[];
  private readonly me: HTMLElement;
  private readonly myHats: [HTMLElement, number][] = [];
  private readonly pals = new Map<number, HTMLElement>();
  private key = '';

  constructor(close: () => void) {
    const root = document.getElementById('mapFrame')!;
    el('div', root, '', 'sheet');
    this.layer = el('div', root, '', 'marks');
    el('div', root, '', 'rod top'); el('div', root, '', 'rod bottom');
    const head = el('header', root);
    el('b', head, '호수 지도');
    const w = el('div', head); el('span', w, '호수 전체'); this.whole = el('i', el('span', w, '', 'bar')); this.wholeText = el('b', w);
    const legend = el('footer', root), item = (name: string, text: string, size = 30) => { const s = el('span', legend); icon(s, name, size); s.append(text); };
    const mine = el('span', legend); this.myHats.push([el('i', mine), 30]); mine.append('나');
    item('binPaper', '분리수거장'); item('icoWeight', '무거운 쓰레기가 많은 곳');
    closeButton(root, close);

    const mark = (cls: string) => ({ box: el('div', this.layer, '', `mark ${cls}`), x: 0, y: 0 });
    this.heaps = Array.from({ length: HEAPS }, () => { const m = mark('heap'); icon(el('div', m.box), 'icoWeight', 34); return m; });
    this.stations = RECYCLE_SPOTS.map((c) => {
      const m = mark('station'), s = el('span', m.box, '', 'wood');
      icon(s, 'binPaper', 30); s.append('분리수거장'); el('u', m.box);
      return { ...m, x: c.x, y: c.y - 20 };
    });
    this.me = el('div', this.layer, '', 'mark pin');
    icon(this.me, 'pin', 58).className = 'p';
    this.myHats.push([el('i', el('span', this.me)), 28]);
    this.syncHat();
  }

  /** 내 표시를 지금 쓴 모자로 */
  syncHat() { for (const [e, size] of this.myHats) paintIcon(e, settings.hat, size); }

  /** 남은 쓰레기를 다시 세어 표시를 고친다(지도를 열 때와, 열어 둔 동안 가끔) */
  shoot(s: Slots, purity: number) {
    this.whole.style.width = `${purity * 100}%`; this.wholeText.textContent = `${Math.floor(purity * 100 + 1e-6)}%`;
    const cols = Math.ceil(WORLD.w / CELL), cells = new Map<number, { w: number; n: number; x: number; y: number }>();
    for (let i = 0; i < s.n; i++) {
      const n = s.layers[i];
      if (!n || s.grade[i] < 3) continue;
      const c = Math.floor(s.y[i] / CELL) * cols + Math.floor(s.x[i] / CELL), h = cells.get(c) ?? { w: 0, n: 0, x: 0, y: 0 };
      const w = n * (s.grade[i] === 4 ? 4 : 1);
      h.w += w; h.n++; h.x += s.x[i]; h.y += s.y[i];
      cells.set(c, h);
    }
    // 서로 떨어진 가장 무거운 무더기들
    const picked: { x: number; y: number }[] = [];
    const best = [...cells.values()].sort((a, b) => b.w - a.w).filter((h) => {
      const at = { x: h.x / h.n, y: h.y / h.n };
      if (picked.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < HEAP_GAP)) return false;
      picked.push(at);
      return true;
    }).slice(0, HEAPS);
    this.heaps.forEach((m, k) => {
      const h = best[k];
      m.box.hidden = !h;
      if (!h) return;
      m.x = h.x / h.n; m.y = h.y / h.n;
    });
    this.key = '';
  }

  /** 함께 하는 친구들의 자리 */
  friends(camera: Camera, list: Iterable<{ o: { id: number; name: string; hat: string }; p: { x: number; y: number } }>) {
    const left = new Set(this.pals.keys());
    for (const { o, p } of list) {
      let e = this.pals.get(o.id);
      if (!e) { e = el('div', this.layer, '', 'mark pal'); el('i', e); el('b', e, o.name); this.pals.set(o.id, e); }
      left.delete(o.id);
      if (e.dataset.hat !== o.hat) { e.dataset.hat = o.hat; paintIcon(e.firstElementChild as HTMLElement, o.hat, 26); }
      const at = camera.toScreen(p.x, p.y);
      e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    }
    for (const id of left) { this.pals.get(id)!.remove(); this.pals.delete(id); }
  }

  /** 프레임마다: 화면 크기나 내 자리가 바뀌었으면 표시를 옮긴다 */
  place(camera: Camera, player: { x: number; y: number }) {
    const a = camera.toScreen(0, 0), key = `${a.x.toFixed(1)}|${a.y.toFixed(1)}|${camera.scale}`, put = (e: HTMLElement, p: { x: number; y: number }) => { e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; };
    const me = camera.toScreen(player.x, player.y);
    put(this.me, me);
    // 화면 끝에 걸리는 팻말은 안쪽으로 당긴다
    const v = camera.view, pad = 100 / camera.scale, screen = (m: Mark) => camera.toScreen(Math.max(v.x0 + pad, Math.min(v.x1 - pad, m.x)), m.y);
    for (const m of this.stations) {
      const p = screen(m);
      if (key !== this.key) put(m.box, p);
      m.box.classList.toggle('under', Math.abs(me.x - p.x) <= 70 && Math.abs(me.y - p.y) <= 60);
    }
    if (key === this.key) return;
    this.key = key;
    for (const m of this.heaps) put(m.box, screen(m));
  }
}
