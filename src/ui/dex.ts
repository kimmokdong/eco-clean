// 쓰레기 도감: 펼친 책. 왼쪽 장에서 그림을 고르면 오른쪽 장에 설명이 나온다. 책갈피: 모두, 분리수거통 여덟, 보물, 내 기록.
// 찾은 것 = 한 번이라도 분리수거한 종류, 한 번이라도 찾은 보물. 아직 펼쳐 보지 않은 것에는 "새로!" 가 붙는다.
import { GRADES, TREASURES } from '../growth';
import { totalEco, type Tally } from '../achievements';
import { BINS } from '../recycle';
import { TRASH_TYPES, ecoOf } from '../state/slots';
import { Win, closeButton, el, icon, num } from './dom';
import type { ClassMsg } from '../protocol';

const BIN_NAMES = ['플라스틱', '캔·고철', '유리', '종이', '종이팩', '비닐', '일반 쓰레기', '대형·폐가전'];
// 종류마다 우리나라 분리배출 기준(환경부 분리배출 가이드라인)에 맞춘 버리는 법. 통은 여덟(대형 폐기물과 폐가전은 한 통)이라 그 안의 차이는 글로 알린다
const SAY: Record<string, string> = {
  bottle: '투명 페트병은 라벨을 떼고 비운 뒤 납작하게 눌러 뚜껑을 닫아 따로 내요.',
  glass: '뚜껑은 떼고 속을 비워요. 깨진 유리는 신문지에 싸서 종량제 봉투에 넣어요.',
  can: '속을 비우고 헹군 뒤 찌그러뜨려요. 안에 담배꽁초 같은 것을 넣으면 안 돼요.',
  bag: '음식물이 묻지 않은 깨끗한 비닐만 재활용돼요. 물고기가 먹이인 줄 알고 삼키기도 해요.',
  cup: '일회용품이지만 일반 쓰레기가 아니에요. 헹궈서 우유갑과 함께 종이팩 통에 내요. 커피 자국이 안 지워지면 일반 쓰레기예요. 텀블러를 쓰면 더 좋아요.',
  foam: '배달 용기는 남은 음식과 양념을 깨끗이 닦아서 플라스틱으로 내요. 양념이 배어 안 지워지면 종량제 봉투에 넣어요.',
  box: '테이프와 송장을 떼고 펼쳐서 납작하게 접어 내요.',
  snack: '과자 봉지도 비닐로 재활용돼요. 부스러기를 털어 내고 내요.',
  tire: '타이어는 종량제 봉투에 넣을 수 없어요. 타이어 가게나 폐기물 업체에 맡겨요.',
  plank: '큰 나무는 대형 폐기물로 신고하고 내요. 못이 박혀 있을 수 있으니 조심해요.',
  chair: '의자 같은 큰 가구는 대형 폐기물로 신고하고 스티커를 붙여 내요.',
  drum: '안에 무엇이 들었는지 모르니 만지지 말고 어른께 알려요. 빈 통은 고철로 다시 써요.',
  jug: '뚜껑을 열어 속을 비우고 헹군 뒤 라벨을 떼고 플라스틱으로 내요.',
  shoe: '아직 신을 수 있으면 의류 수거함에, 다 낡았으면 종량제 봉투에 넣어요.',
  carton: '우유갑은 종이팩이에요. 헹궈서 펼쳐 말린 뒤 종이팩 통에 내요. 주민센터에서 휴지로 바꿔 주기도 해요.',
  net: '물새와 물고기가 걸려 다칠 수 있어요. 재활용이 어려워 일반 쓰레기로 내요.',
  tin: '속을 비우고 헹궈서 캔으로 내요. 뚜껑 가장자리가 날카로우니 조심해요.',
  newspaper: '젖거나 더러워진 종이는 재활용이 어려워요. 물기 없이 말려서 묶어 내요.',
  toy: '여러 재료가 섞여 있어서 재활용이 어려워요. 고장 나지 않았다면 나눔도 좋아요.',
  jar: '쇠 뚜껑은 떼어 고철로, 병은 속을 헹궈서 유리로 내요.',
  pot: '냄비는 고철로 다시 써요. 플라스틱 손잡이는 떼면 더 좋아요.',
  umbrella: '살이 휘어서 못 써요. 여러 재료가 섞여 있어 일반 쓰레기로 내요.',
  ball: '바람이 빠져서 물에 둥둥 떠다녀요. 고무와 가죽이 섞여 일반 쓰레기로 내요.',
  plate: '접시와 도자기는 유리가 아니에요. 유리 통에 넣지 말고 싸서 일반 쓰레기로 내요.',
  suitcase: '여행 가방은 대형 폐기물로 신고하고 내요.',
  cooler: '큰 생수통도 플라스틱이에요. 속을 비우고 헹궈서 내요.',
  bicycle: '자전거는 대형 폐기물로 신고하고 내요. 고칠 수 있으면 다시 타요.',
  cart: '가게로 돌아가지 못한 쇼핑카트예요. 쇠로 되어 있어 고철로 다시 써요.',
  tv: '텔레비전 같은 전자 제품은 폐가전 무료 방문 수거로 가져가요.',
  fridge: '냉장고는 폐가전 무료 방문 수거로 내요. 아주 무거워서 힘을 많이 키워야 들 수 있어요.',
  washer: '세탁기도 폐가전 무료 방문 수거로 내요. 누가 이런 것까지 호수에 버렸을까요?',
  sofa: '소파는 대형 폐기물로 신고하고 내요. 물을 잔뜩 먹어서 엄청나게 무거워요.',
};
const GEM_SAY: Record<string, string> = {
  coin: '아주 오래전에 쓰던 동전이에요.', marble: '누군가 가지고 놀던 유리구슬이에요.', spoon: '반짝반짝 닦으면 다시 빛나요.',
  watch: '쓰레기가 두껍게 쌓인 곳에서 나와요.', pearl: '더 깊은 곳에서 나오는 귀한 보물이에요.', chest: '가장 깊은 곳에 숨어 있는 보물이에요.',
};

interface Item { id: string; sprite: string; label: string; n: number; type: number; gem: number }
const TABS = ['모두', ...BINS, 'coin', '기록'] as const;

export class Dex {
  readonly win = new Win(document.getElementById('dex')!);
  private tab = 0; private pick = TRASH_TYPES[0].name;
  private readonly marks: HTMLButtonElement[] = [];
  private readonly left: HTMLElement; private readonly right: HTMLElement;
  private leftKey = ''; private rightKey = '';
  private last: Tally | null = null;
  private cls: ClassMsg | null = null;

  /** seen: 펼쳐 본 것들의 이름(저장된다). onSeen: 새로 본 것이 생겼다. askClass: 함께 하기일 때 우리 반 기록을 서버에 묻는다 */
  constructor(private readonly seen: Set<string>, private readonly onSeen: () => void, private readonly askClass?: () => void) {
    const stage = el('div', this.win.root, '', 'stage');
    const cover = el('div', stage, '', 'cover');
    TABS.forEach((t, k) => {
      const b = el('button', cover, k === 0 || k === TABS.length - 1 ? t : '', `mark m${k}`);
      if (k && k < TABS.length - 1) icon(b, t, 42);
      b.setAttribute('aria-label', k === 0 ? '모두' : k <= BINS.length ? BIN_NAMES[k - 1] : k === BINS.length + 1 ? '보물' : '내 기록');
      b.onclick = () => { b.blur(); this.tab = k; if (k === TABS.length - 1) this.askClass?.(); this.leftKey = this.rightKey = ''; const first = this.items().find((i) => i.n) ?? this.items()[0]; if (first && !this.items().some((i) => i.id === this.pick)) this.pick = first.id; if (this.last) this.sync(this.last); };
      this.marks.push(b);
    });
    this.left = el('div', cover, '', 'leaf l'); this.right = el('div', cover, '', 'leaf r');
    closeButton(stage, () => this.win.toggle(false));
    this.win.onToggle = (open) => { if (!open) return; if (this.tab === TABS.length - 1) this.askClass?.(); this.leftKey = this.rightKey = ''; if (this.last) this.sync(this.last); };
  }

  private trash(t: Tally): Item[] { return TRASH_TYPES.map((x, k) => ({ id: x.name, sprite: x.name, label: x.label, n: Math.round(t.byType[k] ?? 0), type: k, gem: -1 })); }
  private gems(t: Tally): Item[] { return TREASURES.map((x, k) => ({ id: `gem:${x.id}`, sprite: x.id, label: x.label, n: t.record.treasures[k], type: -1, gem: k })); }
  private items(t = this.last): Item[] {
    if (!t || this.tab === TABS.length - 1) return [];
    if (this.tab === BINS.length + 1) return this.gems(t);
    const all = this.trash(t);
    return this.tab ? all.filter((i) => TRASH_TYPES[i.type].bin === this.tab - 1) : all;
  }
  /** 서버가 보낸 우리 반 기록 */
  setClass(c: ClassMsg) { this.cls = c; this.leftKey = ''; if (this.last) this.sync(this.last); }
  /** 찾았지만 아직 펼쳐 보지 않은 것의 수 */
  fresh(t: Tally) { return [...this.trash(t), ...this.gems(t)].filter((i) => i.n && !this.seen.has(i.id)).length; }

  sync(t: Tally) {
    this.last = t;
    if (!this.win.open) return;
    if (this.tab === TABS.length - 1) return this.syncRecord(t);
    const items = this.items(t), picked = items.find((i) => i.id === this.pick) ?? items[0];
    const key = `${this.tab}|${picked.id}|${items.map((i) => (i.n ? (this.seen.has(i.id) ? 1 : 2) : 0)).join('')}`;
    if (key !== this.leftKey) { this.leftKey = key; this.drawLeft(items, picked); }
    const rk = `${picked.id}|${picked.n}`;
    if (rk !== this.rightKey) { this.rightKey = rk; this.drawRight(picked); }
  }

  private drawLeft(items: Item[], picked: Item) {
    this.marks.forEach((m, k) => m.classList.toggle('on', k === this.tab));
    this.left.textContent = '';
    const head = el('header', this.left);
    el('b', head, this.tab === 0 ? '쓰레기 도감' : this.tab <= BINS.length ? `${BIN_NAMES[this.tab - 1]} 통` : '숨은 보물');
    el('span', head, `${items.filter((i) => i.n).length} / ${items.length}종`);
    const grid = el('div', this.left, '', 'grid');
    for (const i of items) {
      const b = el('button', grid, '', `${i.id === picked.id ? 'on' : ''} ${i.n ? '' : 'no'}`);
      icon(b, i.sprite, items.length > 12 ? 60 : 92);
      b.setAttribute('aria-label', i.n ? i.label : '아직 못 찾음');
      if (i.n && !this.seen.has(i.id)) el('em', b, '새로!');
      b.onclick = () => { b.blur(); this.pick = i.id; if (this.last) this.sync(this.last); };
    }
    grid.classList.toggle('few', items.length <= 12);
  }

  private drawRight(i: Item) {
    const r = this.right, found = i.n > 0, isNew = found && !this.seen.has(i.id);
    r.textContent = ''; r.classList.remove('rec');
    const photo = el('div', r, '', `photo ${found ? '' : 'no'}`);
    icon(photo, i.sprite, 184);
    if (isNew) { el('em', photo, '새로 찾음'); this.seen.add(i.id); this.onSeen(); }
    el('h2', r, found ? i.label : '아직 못 찾았어요');
    const facts = (list: [(e: HTMLElement) => void, string][]) => { const box = el('div', r, '', 'facts'); for (const [draw, text] of list) { const c = el('div', box); draw(el('span', c)); el('small', c, text); } };
    if (i.gem >= 0) {
      const g = TREASURES[i.gem];
      el('p', r, found ? GEM_SAY[g.id] : '쓰레기를 걷어 내다 보면 나와요.');
      facts([[(e) => { icon(e, 'icoEco', 40); el('b', e, num(g.value)); }, '하나 찾으면 에코'], [(e) => el('b', e, g.deep ? '깊은 물' : '어디서나'), '나오는 곳']]);
    } else {
      const t = TRASH_TYPES[i.type], g = GRADES[t.grade];
      el('p', r, found ? SAY[t.name] : t.grade ? `무게 ${t.grade}등급이에요. 힘을 키우면 건질 수 있어요.` : '건져서 분리수거하면 여기에 나타나요.');
      const worth = ecoOf(i.type);
      facts([
        [(e) => icon(e, BINS[t.bin], 62), `${BIN_NAMES[t.bin]} 통`],
        [(e) => { for (let k = 0; k < 4; k++) icon(e, 'icoWeight', 32).style.opacity = k < t.grade ? '1' : '0.2'; }, `${t.grade}등급, 봉투 ${g.slots}칸`],
        [(e) => { icon(e, 'icoEco', 40); el('b', e, worth % 1 ? worth.toFixed(1) : num(worth)); }, '한 개 에코'],
      ]);
    }
    const total = el('div', r, '내가 모은 수 ', 'total');
    el('b', total, num(i.n)); total.append('개');
  }

  private syncRecord(t: Tally) {
    const r = t.record, bins = BIN_NAMES.map(() => 0);
    let found = 0;
    TRASH_TYPES.forEach((x, k) => { const n = Math.round(t.byType[k] ?? 0); bins[x.bin] += n; if (n) found++; });
    const gems = r.treasures.reduce((a, b) => a + b, 0);
    const key = `rec|${Math.round(t.deposited)}|${Math.round(totalEco(t))}|${r.throws}|${r.goldens}|${r.best}|${gems}`;
    if (key === this.leftKey) return;
    this.leftKey = key; this.rightKey = '';
    this.marks.forEach((m, k) => m.classList.toggle('on', k === this.tab));
    const list = (page: HTMLElement, title: string, rows: [string, string, string][]) => {
      page.textContent = '';
      el('b', el('header', page), title);
      for (const [sprite, label, value] of rows) { const d = el('div', page, '', 'line'); icon(el('span', d), sprite, 44); el('span', d, label); el('b', d, value); }
    };
    list(this.left, '내 기록', [
      ['bagFull', '분리수거한 쓰레기', `${num(t.deposited)}개`], ['icoEco', '지금까지 번 에코', num(totalEco(t))], ['icoDex', '찾은 종류', `${found} / ${TRASH_TYPES.length}종`], ['netEmpty', '뜰채를 던진 횟수', `${num(r.throws)}번`],
      ['star', '황금 뜰채', `${num(r.goldens)}번`], ['netFull', '한 번에 가장 많이', `${num(r.best)}개`], ['chest', '찾은 보물', `${num(gems)}개`],
    ]);
    this.right.classList.add('rec');
    const c = this.cls;
    if (this.askClass && c) {
      list(this.right, `우리 반 기록 (${c.n}명)`, [
        ['bagFull', '다 함께 분리수거', `${num(c.deposited)}개`], ['icoEco', '다 함께 번 에코', num(c.eco)], ['icoDex', '찾은 종류', `${c.kinds} / ${TRASH_TYPES.length}종`],
        ['netEmpty', '다 함께 던진 횟수', `${num(c.throws)}번`], ['star', '황금 뜰채', `${num(c.goldens)}번`], ['chest', '찾은 보물', `${num(c.gems)}개`], ['lilypad', '호수 정화율', `${Math.floor(c.purity * 1000) / 10}%`],
      ]);
      el('p', this.right, '반 친구 모두의 기록을 더한 거예요.', 'foot');
    } else {
      list(this.right, '분리수거통', BIN_NAMES.map((n, k): [string, string, string] => [BINS[k], n, `${num(bins[k])}개`]));
      el('p', this.right, this.askClass ? '우리 반 기록을 불러오는 중이에요…' : '기록은 이 브라우저에 자동으로 저장돼요.', 'foot');
    }
  }
}
