// HTML 화면들이 함께 쓰는 조각
import { sfx } from '../audio';
import { hasTex, tex } from '../render/textures';

export const num = (n: number) => Math.floor(n).toLocaleString();
const ICON = 40;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '', cls = '') {
  const e = document.createElement(tag);
  e.textContent = text; if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}

/** 아틀라스의 한 칸을 HTML 에 그린다(배경 그림을 줄이고 밀어서 그 칸만 보이게) */
export function icon(parent: HTMLElement, name: string, size = ICON) {
  const e = el('i', parent);
  paintIcon(e, name, size);
  return e;
}
/** 이미 있는 자리의 그림을 바꾼다 */
export function paintIcon(e: HTMLElement, name: string, size = ICON) {
  if (!hasTex(name)) return;
  const t = tex(name), f = t.frame, k = size / Math.max(f.width, f.height);
  e.style.cssText = `width:${f.width * k}px;height:${f.height * k}px;background:url(sprites/atlas.webp) ${-f.x * k}px ${-f.y * k}px / ${t.source.width * k}px ${t.source.height * k}px no-repeat`;
}
/** 배지 메달: 그린 금메달(받음)·청동 자리(못 받음) 위에 배지 그림. 어느 쪽을 보일지는 CSS 가 got 으로 정한다 */
export function medal(parent: HTMLElement, cls: string, name: string, iconSize: number, size: number) {
  const m = el('span', parent, '', `medal ${cls}`);
  paintIcon(el('b', m, '', 'gold'), 'medalGold', size); paintIcon(el('b', m, '', 'lock'), 'medalLocked', size);
  icon(m, name, iconSize);
  return m;
}
/** 창을 처음 열 때 그림이 비어 보이지 않게 미리 받아 둔다 */
export function preloadIcons() { new Image().src = 'sprites/atlas.webp'; }

// 누른 뒤에 단추가 초점을 쥐고 있으면 스페이스·엔터가 또 눌러 버린다
export function button(parent: HTMLElement, onClick: () => void, text = '', cls = '') {
  const b = el('button', parent, text, cls);
  b.onclick = () => { onClick(); b.blur(); };
  return b;
}
export function closeButton(parent: HTMLElement, onClick: () => void) {
  const b = button(parent, onClick, '', 'x');
  icon(b, 'btnClose', 56);
  b.setAttribute('aria-label', '닫기');
  return b;
}

/** 화면을 덮는 창. 한 번에 하나만 열린다. 게임은 멈추지 않는다 */
const wins: Win[] = [];
export class Win {
  onToggle: (open: boolean) => void = () => {};
  constructor(readonly root: HTMLElement) { wins.push(this); }
  get open() { return this.root.classList.contains('open'); }
  toggle(open = !this.open) {
    if (open === this.open) return;
    if (open) { closeWins(); sfx.page(); }
    this.root.classList.toggle('open', open);
    this.onToggle(open);
  }
}
export const winOpen = () => wins.some((w) => w.open);
/** 열린 창을 닫는다. 닫은 것이 있으면 true */
export function closeWins() {
  const w = wins.filter((x) => x.open);
  for (const x of w) x.toggle(false);
  return w.length > 0;
}

/** 1280×800 을 기준으로 그린 화면들을 창 크기에 맞춘다(--fit: 창 전체, --hud: 플레이 화면의 표시) */
function fit() {
  const k = Math.min(window.innerWidth / 1280, window.innerHeight / 800), s = document.documentElement.style;
  s.setProperty('--fit', String(Math.min(1.5, k)));
  s.setProperty('--hud', String(Math.max(0.5, Math.min(1.05, k * 0.86))));
}
window.addEventListener('resize', fit);
fit();
