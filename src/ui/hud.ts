// 플레이 화면에 늘 떠 있는 것: 왼쪽 위 에코와 봉투, 가운데 호수 게이지, 오른쪽 위 그림 단추, 봉투가 가득 찼을 때의 길 안내.
// 숫자는 main.ts 가 프레임마다 넘기고, 여기서는 보이는 값이 바뀌었을 때만 화면을 고친다.
import { SHORE } from '../map/lakeMap';
import { el, icon, num } from './dom';

export interface HudView {
  eco: number; bag: number; capacity: number;
  /** 호수 전체 정화율(0~1) */
  purity: number;
  /** 단추에 붙는 빨간 숫자: 지금 키울 수 있는 능력, 도감에서 아직 안 본 것, 아직 안 본 배지 */
  can: number; newDex: number; newBadges: number;
}
export interface HudHooks { map(): void; grow(): void; dex(): void; badges(): void; settings(): void }


export const FLAGS = [25, 50, 75];

/** 호수 게이지: 진짜 호수 모양이고, 깨끗해진 만큼 왼쪽부터 맑은 물이 찬다 */
export class LakeGauge {
  private readonly water: SVGRectElement;
  private readonly label: SVGTextElement;
  private readonly flags: SVGPathElement[];
  private shown = -1;
  private readonly w: number;

  constructor(parent: HTMLElement) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, d = '';
    for (let i = 0; i < SHORE.length; i += 8) {
      const x = Math.round(SHORE[i]), y = Math.round(SHORE[i + 1]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      d += `${i ? 'L' : 'M'}${x} ${y}`;
    }
    d += 'Z';
    this.w = x1 - x0;
    const id = `lk${Math.random().toString(36).slice(2)}`, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let junk = '';
    for (let k = 0; k < 150; k++) junk += `<rect x="${x0 + ((k * 739) % this.w)}" y="${y0 + ((k * 433) % (y1 - y0))}" width="${90 + (k % 5) * 14}" height="${70 + (k % 4) * 12}" rx="22" fill="${['#8d9486', '#b7b29a', '#6f8fb0', '#b0674d', '#c2a44c'][k % 5]}" transform="rotate(${k * 37} ${x0 + ((k * 739) % this.w)} ${y0 + ((k * 433) % (y1 - y0))})"/>`;
    const box = el('div', parent, '', 'gauge');
    box.setAttribute('role', 'img'); box.setAttribute('aria-label', '호수가 깨끗해진 정도');
    box.innerHTML = `<svg viewBox="${x0 - 190} ${y0 - 260} ${this.w + 380} ${y1 - y0 + 450}"><defs><clipPath id="${id}"><path d="${d}"/></clipPath></defs>
      <g stroke-linejoin="round"><path d="${d}" fill="#4d5648" stroke="#2c1908" stroke-width="300"/><path d="${d}" fill="#4d5648" stroke="#b98e4c" stroke-width="200"/></g>
      <g clip-path="url(#${id})"><rect x="${x0}" y="${y0}" width="${this.w}" height="${y1 - y0}" fill="#4d5648"/>${junk}<rect class="w" x="${x0}" y="${y0}" width="0" height="${y1 - y0}" fill="#2fa9b8"/></g>
      ${FLAGS.map((f) => { const x = x0 + (this.w * f) / 100; return `<path d="M${x} ${y0 + 20}V${y1 - 120}" stroke="#fff6da" stroke-width="34" stroke-dasharray="70 70" opacity=".6"/><path class="f" d="M${x} ${y0 - 240}l330 120-330 120Z" stroke="#2c1908" stroke-width="40" stroke-linejoin="round"/>`; }).join('')}
      <text x="${cx}" y="${cy + 230}" text-anchor="middle" font-size="640" font-weight="900" fill="#fff" stroke="#173b3c" stroke-width="130" stroke-linejoin="round" paint-order="stroke">0%</text></svg>`;
    this.water = box.querySelector('.w')!; this.label = box.querySelector('text')!; this.flags = [...box.querySelectorAll<SVGPathElement>('.f')];
  }

  set(purity: number) {
    const p = Math.floor(purity * 1000 + 1e-6) / 10;
    if (p === this.shown) return;
    this.shown = p;
    this.water.setAttribute('width', String((this.w * p) / 100));
    this.label.textContent = `${Math.floor(p)}%`;
    this.flags.forEach((f, k) => f.setAttribute('fill', p >= FLAGS[k] ? '#ffc93c' : '#d8ccb0'));
  }
}

export class Hud {
  private readonly root = document.getElementById('hud')!;
  private readonly sign: HTMLElement;
  private readonly ecoIcon: HTMLElement;
  private readonly ecoText: HTMLElement;
  private readonly bagFill: HTMLElement;
  private readonly bagText: HTMLElement;
  private readonly bagBox: HTMLElement;
  private readonly gauge: LakeGauge;
  private readonly dots: HTMLElement[] = [];
  private readonly arrow: HTMLElement;
  private readonly post: HTMLElement;
  private readonly postText: HTMLElement;
  private readonly guideBox = document.getElementById('guide')!;
  private readonly tipBox = document.getElementById('tip')!;
  private ecoAt = { x: 60, y: 40 };
  private shown = ''; private guideKey = '';

  constructor(hooks: HudHooks) {
    this.sign = el('div', this.root, '', 'wood sign');
    this.ecoIcon = icon(this.sign, 'icoEco', 50);
    this.ecoText = el('b', this.sign, '0', 'eco');
    this.bagBox = el('div', this.sign, '', 'bag');
    icon(this.bagBox, 'bagEmpty', 62);
    this.bagFill = el('span', this.bagBox);
    icon(this.bagFill, 'bagFull', 62);
    this.bagText = el('em', this.bagBox);
    this.gauge = new LakeGauge(this.root);
    const row = el('nav', this.root, '', 'wood');
    ([['mapBtn', 'icoMap', '지도', 'M', hooks.map], ['growBtn', 'icoGrow', '키우기', 'T', hooks.grow], ['dexBtn', 'icoDex', '도감', 'B', hooks.dex], ['badgeBtn', 'icoMedal', '업적', 'N', hooks.badges], ['setBtn', '', '설정', 'Esc', hooks.settings]] as const).forEach(([id, name, label, key, run]) => {
      const b = el('button', row);
      b.id = id; b.title = `${label} (${key})`;
      icon(b, name || 'icoGear', 48);
      el('span', b, label);
      const dot = el('em', b); dot.hidden = true; this.dots.push(dot);
      b.onclick = () => { b.blur(); run(); };
    });
    // 봉투가 가득 찼을 때: 가까운 분리수거장을 가리키는 화살표와 팻말
    this.arrow = el('div', this.guideBox, '', 'arrow');
    icon(this.arrow, 'arrowGuide', 78);
    this.post = el('div', this.guideBox, '', 'wood post'); icon(this.post, 'binPlastic', 34); this.postText = el('b', this.post);
    el('p', this.guideBox, '봉투가 가득 찼어요. 화살표를 따라가서 비우세요.', 'paper say');
    window.addEventListener('resize', () => this.measure());
    this.measure();
  }

  /** 에코 그림의 화면 자리. 찾은 보물이 여기로 날아온다 */
  get ecoSpot() { return this.ecoAt; }
  private measure() {
    const r = this.ecoIcon.getBoundingClientRect();
    if (r.width) this.ecoAt = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }

  sync(v: HudView) {
    const eco = Math.floor(v.eco), bag = Math.round(v.bag), full = bag >= v.capacity;
    this.gauge.set(v.purity);
    const key = `${eco}|${bag}|${v.capacity}|${v.can}|${v.newDex}|${v.newBadges}`;
    if (key === this.shown) return;
    this.shown = key;
    this.ecoText.textContent = num(eco);
    this.bagText.textContent = full ? '가득!' : `${bag}/${v.capacity}`;
    this.bagFill.style.height = `${bag ? Math.max(18, Math.min(1, v.capacity ? bag / v.capacity : 0) * 100) : 0}%`;
    this.sign.classList.toggle('full', full);
    [0, v.can, v.newDex, v.newBadges].forEach((n, k) => { this.dots[k].hidden = !n; this.dots[k].textContent = n > 99 ? '99+' : String(n); });
    this.measure();
  }

  tip(text: string) { if (text !== this.tipBox.textContent) this.tipBox.textContent = text; }

  /** 무언가 담거나 벌었을 때 톡 튄다 */
  bump() { this.bagBox.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 140); }
  bumpEco() { this.ecoIcon.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], 260); }
  /** 봉투가 꽉 차서 못 던질 때 흔든다 */
  shake() { this.sign.animate([{ transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }], 220); }

  /** 길 안내: 캐릭터의 화면 자리(sx, sy)에서 (dx, dy) 쪽으로 dist 만큼. null 이면 감춘다 */
  guide(g: { sx: number; sy: number; dx: number; dy: number; dist: number } | null) {
    const key = g ? `${Math.round(g.sx)}|${Math.round(g.sy)}|${Math.round(g.dx)}|${Math.round(g.dy)}` : '';
    if (key === this.guideKey) return;
    if (!g !== !this.guideKey) { this.guideBox.classList.toggle('on', !!g); document.body.classList.toggle('bagfull', !!g); }
    this.guideKey = key;
    if (!g) return;
    const d = Math.hypot(g.dx, g.dy) || 1, ux = g.dx / d, uy = g.dy / d, far = 118;
    this.arrow.style.transform = `translate(${g.sx + ux * far}px, ${g.sy + uy * far}px) rotate(${Math.atan2(uy, ux)}rad)`;
    this.post.style.transform = `translate(${g.sx + ux * (far + 72 + Math.abs(ux) * 96)}px, ${g.sy + uy * (far + 78)}px) translate(-50%, -50%)`;
    this.postText.textContent = `분리수거장 ${Math.max(1, Math.round(g.dist / 25))}걸음`;
  }
}
