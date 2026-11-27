// 배지 진열장: 유리문 달린 나무 장. 배지를 누르면 아래 종이에 설명과 진행이 나온다. 받았을 때의 축하는 party.ts
import { BADGES, type Tally } from '../achievements';
import { Win, closeButton, el, icon, medal, num } from './dom';

const SHELVES = [BADGES.slice(0, 8), BADGES.slice(8, 15), BADGES.slice(15)];

export class BadgeCase {
  readonly win = new Win(document.getElementById('badges')!);
  private readonly count: HTMLElement;
  private readonly cells = new Map<string, HTMLButtonElement>();
  private readonly card: HTMLElement;
  private pick = BADGES[0].id;
  private last: Tally | null = null;
  private key = '';

  constructor(private readonly seen: Set<string>, private readonly onSeen: () => void) {
    const stage = el('div', this.win.root, '', 'stage'), body = el('div', stage, '', 'wood case');
    const head = el('header', body);
    el('b', head, '배지 진열장');
    const c = el('span', head); icon(c, 'icoMedal', 46); this.count = el('span', c);
    const shelves = el('div', body, '', 'shelves');
    for (const list of SHELVES) {
      const row = el('div', shelves, '', 'shelf');
      for (const b of list) {
        const cell = el('button', row);
        medal(cell, '', b.icon, 58, 98);
        el('small', cell, b.name);
        cell.onclick = () => { cell.blur(); this.pick = b.id; this.key = ''; if (this.last) this.sync(this.last); };
        this.cells.set(b.id, cell);
      }
    }
    this.card = el('div', body, '', 'paper card');
    closeButton(stage, () => this.win.toggle(false));
    this.win.onToggle = (open) => {
      const t = this.last;
      if (!open || !t) return;
      // 아직 안 본 배지가 있으면 그것부터 보여 준다. 열었으면 본 것이다
      const fresh = BADGES.filter((b) => t.record.badges.includes(b.id) && !this.seen.has(b.id));
      if (fresh.length) this.pick = fresh[fresh.length - 1].id;
      for (const b of fresh) this.seen.add(b.id);
      if (fresh.length) this.onSeen();
      this.key = ''; this.sync(t);
    };
  }

  fresh(t: Tally) { return t.record.badges.filter((id) => !this.seen.has(id) && this.cells.has(id)).length; }

  sync(t: Tally) {
    this.last = t;
    if (!this.win.open) return;
    const b = BADGES.find((x) => x.id === this.pick)!, got = t.record.badges.includes(b.id), n = got ? b.goal : Math.min(b.goal, Math.floor(b.value(t)));
    const key = `${this.pick}|${n}|${t.record.badges.length}`;
    if (key === this.key) return;
    this.key = key;
    this.count.textContent = `${BADGES.filter((x) => t.record.badges.includes(x.id)).length} / ${BADGES.length}개`;
    for (const x of BADGES) { const c = this.cells.get(x.id)!; c.classList.toggle('got', t.record.badges.includes(x.id)); c.classList.toggle('on', x.id === b.id); }
    this.card.textContent = '';
    medal(this.card, got ? 'got' : '', b.icon, 52, 88);
    const info = el('div', this.card); el('b', info, b.name); el('small', info, b.desc);
    if (got) el('em', this.card, '받았어요');
    else {
      const p = el('div', this.card, '', 'prog');
      el('span', p, `${num(n)} / ${num(b.goal)}`);
      el('i', el('div', p)).style.width = `${(n / b.goal) * 100}%`;
    }
  }
}
