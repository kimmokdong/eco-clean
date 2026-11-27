// 성장 창: 에코로 능력을 하나씩 키운다. 게임을 멈추지 않는 HTML 패널이다(index.html 의 #grow). 기록은 dex.ts, 업적은 badges.ts
// 무엇을 살 수 있는지와 에코 계산은 main.ts 가 맡고, 여기는 보여 주고 누른 것을 알리기만 한다. 설계: docs/GROWTH_PLAN.md 10번
import { ABILITIES, GROUP_NAMES, REFUND, nextPrice, spentOf, type Ability, type AbilityId, type Levels } from '../growth';
import { TRASH_TYPES } from '../state/slots';
import { Win, button, closeButton, el, icon, num, preloadIcons } from './dom';

export interface GrowthHooks {
  buy(id: AbilityId): void;
  /** 방금 키운 것을 깎지 않고 되돌린다 */
  undo(): void;
  /** 다시 찍기: 전부 처음으로 돌리고 쓴 에코의 일부를 돌려받는다 */
  refund(): void;
}
export interface GrowthView { levels: Levels; eco: number; canUndo: boolean; near: boolean }

/** 지금 에코로 키울 수 있는 능력의 수 */
export const affordable = (lv: Levels, eco: number) => ABILITIES.filter((a) => !a.soon && (nextPrice(lv, a.id) ?? Infinity) <= eco).length;
// 능력마다의 그림과, 눈에 띄게 달라지는 단계의 그림·이름
const ICONS: Record<AbilityId, string> = { power: 'icoPower', haul: 'netFull', reach: 'icoReach', rewind: 'icoRewind', bag: 'bagFull', shoes: 'icoShoes', robot: 'robot', luck: 'icoLuck' };
const STEPS: Partial<Record<AbilityId, Record<number, [string, string]>>> = {
  haul: { 3: ['netEmpty2', '은빛 뜰채'], 6: ['netEmpty3', '수정 뜰채'], 9: ['netEmpty4', '별빛 뜰채'] },
  rewind: { 9: ['star', '연속 던지기'] },
  robot: { 1: ['robot', '로봇 1대'], 4: ['robot', '로봇 2대'], 7: ['robot', '로봇 3대'] },
};
/** 능력 카드에 적을 다음 변화: 그림들과 글 */
function coming(a: Ability, lv: Levels): { icons: string[]; text: string } | null {
  const k = lv[a.id];
  if (k >= a.prices.length) return null;
  if (a.id === 'power') return { icons: TRASH_TYPES.filter((t) => t.grade === a.values[k + 1]).slice(-3).map((t) => t.name), text: '키우면 건져요' };
  const at = Object.keys(STEPS[a.id] ?? {}).map(Number).find((n) => n > k);
  if (!at) return null;
  const [name, label] = STEPS[a.id]![at];
  return { icons: [name], text: at === k + 1 ? `${label}!` : `${at - k}번 뒤 ${label}` };
}

interface Card { box: HTMLElement; now: HTMLElement; next: HTMLElement; pips: HTMLElement[]; note: HTMLElement; buy: HTMLButtonElement; price: HTMLElement; noteKey: string }

export class GrowthPanel {
  readonly win = new Win(document.getElementById('grow')!);
  private readonly ecoEl: HTMLElement;
  private readonly cards = new Map<AbilityId, Card>();
  private last: Levels | null = null;
  private readonly undoBtn: HTMLButtonElement;
  private readonly refundBtn: HTMLButtonElement;
  private readonly note: HTMLElement;
  private shown = '';

  constructor(hooks: GrowthHooks) {
    const root = this.win.root, head = el('header', root);
    el('b', head, '에코로 능력 키우기');
    icon(head, 'icoEco', 44);
    this.ecoEl = el('span', head, '', 'eco');
    closeButton(head, () => this.win.toggle(false));

    // 능력: 밧줄에 걸린 카드 여덟 장. 카드의 값 단추를 누르면 바로 키운다
    const abil = el('div', root, '', 'page on');
    const rack = el('div', abil, '', 'rack');
    for (const a of ABILITIES) {
      const slot = el('div', rack, '', 'slot');
      const first = ABILITIES.find((x) => x.group === a.group) === a;
      if (first) el('span', slot, GROUP_NAMES[a.group], 'group');
      const box = el('div', slot, '', 'card'), top = el('div', box, '', 'top');
      icon(el('span', top, '', 'pic'), ICONS[a.id], 56);
      const name = el('div', top);
      el('b', name, a.name); el('small', name, a.desc);
      const value = el('div', box, '', 'value'), now = el('span', value), next = el('b', value);
      const row = el('div', box, '', 'pips'), pips = a.prices.map((_, k) => {
        const s = a.id === 'robot' ? undefined : STEPS[a.id]?.[k + 1], pip = el('i', row, '', s ? 'sp' : '');
        if (s) { icon(pip, s[0], 22); pip.title = s[1]; }
        return pip;
      });
      const note = el('div', box, '', 'soon');
      const buy = button(slot, () => hooks.buy(a.id));
      buy.className = 'buy'; icon(buy, 'icoEco', 26);
      this.cards.set(a.id, { box: slot, now, next, pips, note, buy, price: el('span', buy), noteKey: '' });
    }
    const foot = el('footer', abil);
    this.note = el('p', foot, '', 'note');
    this.undoBtn = button(foot, hooks.undo, '방금 것 되돌리기');
    this.refundBtn = button(foot, hooks.refund);

    preloadIcons();
  }

  /** 프레임마다 불린다. 보이는 내용이 바뀌었을 때만 화면을 고친다. */
  sync(v: GrowthView) {
    const eco = Math.floor(v.eco), key = `${eco}|${v.canUndo}|${v.near}|${this.win.open}|${ABILITIES.map((a) => v.levels[a.id]).join()}`;
    if (key === this.shown) return;
    this.shown = key;
    if (!this.win.open) return;
    this.ecoEl.textContent = num(eco);
    this.syncAbilities(v, eco);
  }

  private syncAbilities(v: GrowthView, eco: number) {
    for (const a of ABILITIES) {
      const c = this.cards.get(a.id)!, lv = v.levels[a.id], price = nextPrice(v.levels, a.id), can = price !== null && price <= eco;
      c.now.textContent = a.show(a.values[lv]);
      c.next.textContent = price === null ? '' : a.show(a.values[lv + 1]);
      c.pips.forEach((p, k) => { p.classList.toggle('on', k < lv); p.classList.toggle('next', k === lv); });
      c.price.textContent = price === null ? '끝까지 키웠어요' : num(price);
      c.buy.disabled = !can;
      c.buy.setAttribute('aria-label', price === null ? `${a.name} 끝까지 키움` : `${a.name} 키우기, 에코 ${num(price)}`);
      c.box.classList.toggle('can', can); c.box.classList.toggle('max', price === null);
      const s = coming(a, v.levels), key = s ? s.icons.join() + s.text : '';
      if (key !== c.noteKey) { c.noteKey = key; c.note.textContent = ''; if (s) { for (const n of s.icons) icon(c.note, n, 30); el('span', c.note, s.text); } }
      // 막 키운 카드는 통통 튄다
      if (this.last && lv > this.last[a.id]) c.box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07) rotate(-1deg)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
    }
    this.last = { ...v.levels };
    const spent = spentOf(v.levels);
    this.undoBtn.disabled = !v.canUndo;
    this.refundBtn.textContent = spent ? `다시 찍기 (에코 ${num(spent * REFUND)} 돌려받기)` : '다시 찍기';
    this.refundBtn.disabled = !v.near || !spent;
    this.note.textContent = !spent ? '분리수거로 에코를 모아 능력을 키워요.'
      : v.near ? `다시 찍으면 쓴 에코 ${num(spent)} 가운데 ${Math.round((1 - REFUND) * 100)}%가 사라지고 나머지를 돌려받아요.`
      : '다시 찍기는 분리수거장 옆에서만 할 수 있어요.';
  }
}
