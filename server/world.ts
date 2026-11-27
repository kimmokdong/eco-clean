// 호수와 사람들의 기록. 연결(소켓)과 파일은 모른다(main.ts 가 맡는다). 판정은 모두 여기서 한다: 게임이 보낸 값은 믿지 않는다.
import { GOLDEN, GOLD_RADIUS, REFUND, TREASURES, ability, cleanLevels, nextPrice, spentOf, startLevels, statsOf, throwCycle, type AbilityId, type Levels } from '../src/growth';
import { HATS } from '../src/hats';
import { PLAZA, RECYCLE_SPOTS, isWalkable, isWater } from '../src/map/lakeMap';
import { canRename, type ClassMsg, type Me, type Other } from '../src/protocol';
import { TRASH_TYPES, collect, ecoOf, slotsOf, treasureAt, typeAt, type Slots } from '../src/state/slots';

export const START_COUNT = 100000;
/** 저장되는 사람. tokens = 이 캐릭터로 들어온 기기들 */
export interface Account extends Me { tokens: string[] }
/** 지금 들어와 있는 사람 */
export interface Session { id: number; acc: Account; nextCast: number; moved: number; face: number; robotSaved: number; robotAt: number; lastBuy: { id: AbilityId; at: number } | null }

const NEAR = 85 + 40; // 분리수거장 거리 + 위치가 늦게 오는 몫
const FINISH = 0.95;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const blank = () => TRASH_TYPES.map(() => 0);

export function newAccount(name: string, hat: string): Account {
  return {
    name, hat, x: PLAZA.x + (Math.random() - 0.5) * 160, y: PLAZA.y + (Math.random() - 0.5) * 90, levels: startLevels(), extraEco: 0, lostEco: 0,
    recycle: { earned: 0, deposited: 0, byType: blank(), bag: blank() },
    record: { throws: 0, goldens: 0, best: 0, treasures: TREASURES.map(() => 0), badges: [], seen: [] }, tokens: [], made: Date.now(),
  };
}
/** 저장에서 읽은 사람을 쓸 수 있게 고친다(종류나 보물이 늘었을 때) */
export function readAccount(a: Account): Account {
  const b = newAccount(a.name, Object.hasOwn(HATS, a.hat) ? a.hat : 'hatStraw'), fill = (to: number[], from: number[] | undefined) => to.map((_, k) => Number(from?.[k]) || 0);
  return {
    ...b, made: a.made, ...a, hat: b.hat, levels: cleanLevels(a.levels),
    recycle: { ...b.recycle, ...a.recycle, byType: fill(b.recycle.byType, a.recycle?.byType), bag: fill(b.recycle.bag, a.recycle?.bag) },
    record: { ...b.record, ...a.record, treasures: fill(b.record.treasures, a.record?.treasures) },
  };
}

export class World {
  readonly accounts = new Map<string, Account>();
  readonly sessions = new Map<number, Session>();
  readonly initTotal: number;
  left: number;
  private nextId = 1;

  constructor(readonly slots: Slots, private random = Math.random) {
    this.initTotal = slots.init.reduce((t, v) => t + v, 0);
    this.left = slots.layers.reduce((t, v) => t + v, 0);
  }
  get purity() { return 1 - this.left / this.initTotal; }

  open(acc: Account, now: number): Session {
    const s: Session = { id: this.nextId++, acc, nextCast: 0, moved: now, face: 1, robotSaved: 0, robotAt: now, lastBuy: null };
    this.sessions.set(s.id, s);
    return s;
  }
  online(name: string) { for (const s of this.sessions.values()) if (s.acc.name === name) return s; return null; }
  stats(s: Session) { return statsOf(s.acc.levels); }
  other(s: Session): Other {
    const st = this.stats(s), a = s.acc;
    return { id: s.id, name: a.name, hat: a.hat, x: Math.round(a.x), y: Math.round(a.y), tier: st.netTier, radius: st.radius, robots: st.robots };
  }
  me(s: Session): Me { const { tokens: _, ...me } = s.acc; return me; }
  /** 이름 고치기(만든 뒤 하루 안에 한 번). name 은 이미 규칙을 거친 것. 실패하면 까닭을 돌려준다 */
  rename(s: Session, name: string, now: number): string | null {
    const a = s.acc;
    if (!canRename(a, now)) return '이름은 만든 날 한 번만 바꿀 수 있어요. 선생님께 말씀드려요.';
    if (name === a.name) return '지금 이름과 같아요.';
    if (this.accounts.has(name)) return '이미 있는 이름이에요. 다른 이름을 써 주세요.';
    this.accounts.delete(a.name); a.name = name; a.renamed = true; this.accounts.set(name, a);
    return null;
  }
  /** 우리 반 기록: 모든 캐릭터를 더한다. 찾은 종류는 누구라도 한 번 분리수거한 종류 */
  classTally(): ClassMsg {
    const c: ClassMsg = { t: 'class', n: this.accounts.size, deposited: 0, eco: 0, throws: 0, goldens: 0, gems: 0, kinds: 0, purity: this.purity };
    const found = blank();
    for (const a of this.accounts.values()) {
      const gems = a.record.treasures.reduce((t, v) => t + v, 0);
      c.deposited += a.recycle.deposited; c.throws += a.record.throws; c.goldens += a.record.goldens; c.gems += gems;
      c.eco += a.recycle.earned + TREASURES.reduce((t, x, k) => t + x.value * a.record.treasures[k], 0);
      a.recycle.byType.forEach((v, k) => { if (v >= 1) found[k] = 1; });
    }
    c.kinds = found.reduce((t, v) => t + v, 0);
    return c;
  }
  eco(a: { recycle: { earned: number }; extraEco: number; lostEco: number; levels: Levels }) { return a.recycle.earned + a.extraEco - spentOf(a.levels) - a.lostEco; }
  bagSlots(a: Account) { return a.recycle.bag.reduce((t, n, k) => t + n * slotsOf(k), 0); }

  /** 걸었다. 너무 멀리 뛰었거나 걸을 수 없는 곳이면 false */
  move(s: Session, x: unknown, y: unknown, face: unknown, now: number) {
    const nx = num(x), ny = num(y), a = s.acc;
    if (!isWalkable(nx, ny)) return false;
    const far = this.stats(s).speed * 1.5 * ((now - s.moved) / 1000) + 80; // 늦게 몰려 오는 것을 봐주는 몫
    if (!(Math.hypot(nx - a.x, ny - a.y) <= far)) return false;
    a.x = nx; a.y = ny; s.face = face === -1 ? -1 : 1; s.moved = now;
    return true;
  }

  /** 던졌다: 바로 걷어 내고 결과를 돌려준다. 던질 수 없으면 null */
  cast(s: Session, tx: unknown, ty: unknown, now: number) {
    const x = num(tx), y = num(ty), st = this.stats(s), a = s.acc, free = st.bag - Math.round(this.bagSlots(a));
    if (!isWater(x, y) || !(Math.hypot(x - a.x, y - a.y) <= st.reach + 40) || now < s.nextCast - 250 || free <= 0) return null;
    s.nextCast = Math.max(now, s.nextCast) + throwCycle(st) * 1000;
    const gold = this.random() < st.luck;
    const { hits, heavy, need } = collect(this.slots, x, y, gold ? st.radius * GOLD_RADIUS : st.radius, gold ? st.haul * GOLDEN : st.haul, st.power, gold ? Infinity : free);
    const flat: number[] = [];
    let pieces = 0;
    for (const { i, take } of hits) {
      const left = this.slots.layers[i], gem = treasureAt(this.slots, i);
      for (let l = left + take; l > left; l--) a.recycle.bag[typeAt(this.slots, i, l)]++;
      if (gem && gem.layer > left && gem.layer <= left + take) { a.extraEco += TREASURES[gem.kind].value; a.record.treasures[gem.kind]++; }
      pieces += take;
      flat.push(i, take, left);
    }
    this.left -= pieces;
    a.record.throws++; if (gold) a.record.goldens++;
    a.record.best = Math.max(a.record.best, pieces);
    return { x, y, r: st.radius, gold, hits: flat, heavy, need };
  }

  /** 95% 를 넘었으면 남은 것을 모두 걷어 내고 true (에코와 기록에는 들어가지 않는다) */
  finish() {
    if (!this.left || this.purity < FINISH) return false;
    this.slots.layers.fill(0); this.left = 0;
    return true;
  }

  /** 봉투에서 빼서 분리수거한다. 가진 것보다 많이 빼려 하면 가진 만큼만 하고 false(게임과 어긋났다) */
  private deposit(a: Account, counts: unknown) {
    let same = Array.isArray(counts);
    const r = a.recycle, list: unknown[] = Array.isArray(counts) ? counts : [];
    TRASH_TYPES.forEach((_, k) => {
      const want = list[k] === undefined ? 0 : num(list[k]);
      if (!Number.isInteger(want) || want < 0) { same = false; return; }
      const n = Math.min(want, r.bag[k]);
      if (n !== want) same = false;
      r.bag[k] -= n; r.byType[k] += n; r.deposited += n; r.earned += n * ecoOf(k);
    });
    return same;
  }
  near(a: Account) { return RECYCLE_SPOTS.some((c) => Math.hypot(c.x - a.x, c.y - a.y) < NEAR); }
  dump(s: Session, counts: unknown) { return this.near(s.acc) && this.deposit(s.acc, counts); }
  /** 로봇이 덜어 갔다. 나를 수 있는 몫(초당 칸)이 쌓인 만큼만 */
  robot(s: Session, counts: unknown, now: number) {
    const rate = this.stats(s).robot;
    s.robotSaved = Math.min(rate * 14, s.robotSaved + (rate * 1.1 * (now - s.robotAt)) / 1000); s.robotAt = now;
    if (!Array.isArray(counts)) return false;
    const load = counts.reduce((t: number, n: unknown, k) => t + Math.max(0, num(n) || 0) * (TRASH_TYPES[k] ? slotsOf(k) : 0), 0);
    if (!(load <= s.robotSaved + 1)) return false;
    s.robotSaved -= load;
    return this.deposit(s.acc, counts);
  }

  buy(s: Session, id: unknown, now: number) {
    const a = s.acc;
    if (typeof id !== 'string' || !Object.hasOwn(a.levels, id)) return false;
    const key = id as AbilityId, p = nextPrice(a.levels, key);
    if (p === null || this.eco(a) < p || ability(key).soon) return false;
    a.levels[key]++; s.lastBuy = { id: key, at: now };
    return true;
  }
  undo(s: Session, now: number) {
    if (!s.lastBuy || now - s.lastBuy.at > 9000) return false;
    s.acc.levels[s.lastBuy.id]--; s.lastBuy = null;
    return true;
  }
  refund(s: Session) {
    const a = s.acc;
    if (!this.near(a) || !spentOf(a.levels)) return false;
    a.lostEco += spentOf(a.levels) * (1 - REFUND);
    a.levels = startLevels(); s.lastBuy = null;
    return true;
  }
  hat(s: Session, hat: unknown) {
    if (typeof hat !== 'string' || !Object.hasOwn(HATS, hat)) return false;
    s.acc.hat = hat;
    return true;
  }
  /** 받은 배지와 펼쳐 본 것. 화면에만 쓰여서 모양만 확인한다 */
  seen(s: Session, badges: unknown, seen: unknown) {
    const list = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length <= 24))].slice(0, max) : []);
    s.acc.record.badges = list(badges, 60); s.acc.record.seen = list(seen, 200);
  }
}
