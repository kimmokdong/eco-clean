// 크게 축하하는 순간: 배지를 받았을 때, 호수가 25·50·75·100% 깨끗해졌을 때.
// 게임을 멈추지도 클릭을 막지도 않는다(단추만 눌린다). 여러 개면 차례로 보여 주고, 밀려 있으면 짧게 지나간다.
import { sfx } from '../audio';
import type { Badge } from '../achievements';
import { button, el, icon, medal, num, paintIcon } from './dom';
import { LakeGauge } from './hud';

const SHOW = 3600, SHORT = 2000, GAP = 260; // 하나를 보여 주는 시간, 뒤에 더 있을 때의 시간, 사이(ms)
/** 이 동안에는 기다린다(봉투를 비우는 중이거나 창을 열어 둔 때). main.ts 가 정한다 */
export const party = { wait: () => false };
type Scene = (stage: HTMLElement, done: () => void) => void | true;

const root = () => document.getElementById('party')!;
const queue: Scene[] = [];
let showing = false, timer = 0;

function next() {
  clearTimeout(timer);
  const r = root();
  r.classList.remove('on');
  showing = queue.length > 0;
  if (showing) timer = window.setTimeout(start, GAP);
}
function start() {
  if (party.wait()) { timer = window.setTimeout(start, 300); return; }
  const scene = queue.shift(), r = root();
  if (!scene) { showing = false; return; }
  r.textContent = ''; r.className = '';
  const hold = scene(el('div', r, '', 'stage'), next);
  r.classList.add('on');
  if (!hold) timer = window.setTimeout(next, queue.length ? SHORT : SHOW);
}
function push(s: Scene) { queue.push(s); if (!showing) next(); }

function rays(stage: HTMLElement, cls: string, n: number) {
  const g = Array.from({ length: n }, (_, k) => `<path d="M0 0L-38-900L38-900Z" opacity="${k % 2 ? 0.12 : 0.28}" transform="rotate(${(k * 360) / n})"/>`).join('');
  el('div', stage, '', `rays ${cls}`).innerHTML = `<svg viewBox="-640 -400 1280 800"><g fill="#ffe9a0">${g}</g></svg>`;
}
/** 흩날리는 잎 */
function leaves(stage: HTMLElement) {
  for (let k = 0; k < 26; k++) {
    const e = el('i', stage, '', 'petal'), z = 18 + (k % 3) * 7;
    paintIcon(e, ['leafG', 'leafY', 'petal'][k % 3], z * 1.6);
    e.style.cssText += `;left:${(k * 211) % 1250}px;top:${((k * 137) % 520) - 60}px;--r:${k * 53}deg;animation-delay:${(k % 7) * -0.5}s`;
  }
}

/** 배지를 받았다고 축하한다. open = "진열장 보기" 를 눌렀을 때 */
export function cheerBadge(b: Badge, open: () => void) {
  push((stage, done) => {
    root().classList.add('gold');
    sfx.badge();
    rays(stage, 'up', 16); leaves(stage);
    icon(el('div', stage, '', 'ribbon'), 'ribbon', 230);
    medal(stage, 'got big', b.icon, 150, 260);
    const sign = el('div', stage, '', 'wood plate');
    el('small', sign, '배지를 받았어요'); el('b', sign, b.name); el('span', sign, b.desc);
    const row = el('div', stage, '', 'row');
    button(row, () => { queue.length = 0; done(); open(); }, '진열장 보기', 'buy');
    button(row, done, '계속 청소하기', 'small');
  });
}

// 호수가 이만큼 깨끗해지면 돌아오는 것
const STEPS: Record<number, { title: string; sub: string; icons: string[] }> = {
  25: { title: '호수가 맑아지기 시작했어요', sub: '갈대와 물풀이 자라기 시작했어요', icons: ['reed', 'weed'] },
  50: { title: '호수가 절반 깨끗해졌어요', sub: '연꽃이 피고 물고기가 돌아왔어요', icons: ['lotus', 'fish'] },
  75: { title: '이제 거의 다 왔어요', sub: '오리와 개구리가 놀러 왔어요', icons: ['duck', 'frog'] },
  100: { title: '호수가 모두 깨끗해졌어요!', sub: '숲속 친구들이 물을 마시러 왔어요', icons: ['deer', 'rabbit'] },
};
const FLOAT: [string, number, number, number][] = [['lotus', 60, 540, 150], ['lilypad', 190, 650, 120], ['lotus', 1040, 600, 160], ['lilypad', 1130, 490, 120], ['lotus', 70, 700, 90], ['lilypad', 930, 700, 110], ['butterfly', 190, 150, 86], ['butterfly', 1040, 130, 100], ['butterfly', 110, 360, 64], ['butterfly', 1140, 320, 76]];

/** 호수 전체가 step%(25·50·75·100)를 넘었다. pieces = 지금까지 건진 개수 */
export function cheerLake(step: number, pieces: number, record: string) {
  const s = STEPS[step];
  if (!s) return;
  push((stage, done) => {
    root().classList.add('lake');
    sfx.lake();
    rays(stage, 'mid', 18);
    for (const [name, x, y, z] of FLOAT) { const e = el('div', stage, '', name === 'butterfly' ? 'fly' : 'pad'); e.style.left = `${x}px`; e.style.top = `${y}px`; icon(e, name, z); }
    const sign = el('div', stage, '', step === 100 ? 'wood board complete' : 'wood board');
    new LakeGauge(sign).set(step / 100);
    el('b', sign, s.title);
    el('span', sign, `지금까지 쓰레기 ${num(pieces)}개를 건졌어요`);
    const row = el('div', sign, '', 'row');
    for (const n of s.icons) icon(row, n, 80);
    el('span', row, s.sub);
    if (step === 100) {
      el('p', sign, record, 'record');
      button(sign, done, '계속 둘러보기', 'buy');
      return true;
    }
  });
}
