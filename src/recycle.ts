// 쓰레기봉투와 분리수거장.
// 건진 쓰레기는 내 봉투에 담긴다. 봉투가 꽉 차면 더 건질 수 없고, 분리수거장에 가면
// 봉투 속 쓰레기가 종류에 맞는 통으로 촤르륵 날아 들어간다. 점수는 이때 오른다.
import { Container, Sprite } from 'pixi.js';
import { sfx } from './audio';
import type { Camera } from './camera';
import { GRADES } from './growth';
import { RECYCLE_SPOTS } from './map/lakeMap';
import type { Player } from './player';
import { tex } from './render/textures';
import { RECYCLE_BINS, TRASH_TYPES, ecoOf, slotsOf } from './state/slots';
import { Popup } from './tools/fx';

/** 분리수거통 그림 이름. TRASH_TYPES 의 bin 값이 이 순서를 가리킨다. */
export const BINS = ['binPlastic', 'binCan', 'binGlass', 'binPaper', 'binPack', 'binVinyl', 'binGeneral', 'binBulky'];
const NEAR = 85; // 이 거리 안에 들어오면 봉투를 비운다
const BIN_SIZE = 32, BIN_GAP = 28;
// 아무리 많이 담아 와도 날아가는 그림은 이 개수까지, 시간은 이만큼만 걸린다. 그림 하나가 여러 개 몫을 한다.
const MAX_FLY = 40, DUMP_TIME = 1.5, FLY_TIME = 0.42;

/** 로봇이 봉투에서 덜어 간 것: 종류별 개수(TRASH_TYPES 순서), 차지하던 칸, 받을 에코, 개수 */
export interface Cargo { counts: Float64Array; slots: number; eco: number; pieces: number }
// 로봇은 무거운 것부터 가져간다(칸이 가장 빨리 빈다)
const HEAVY_FIRST = TRASH_TYPES.map((_, k) => k).sort((a, b) => TRASH_TYPES[b].grade - TRASH_TYPES[a].grade);

// worth = 봉투에서 빠지는 칸, pieces = 개수, eco = 통에 들어갈 때 받는 에코, grade = 무게 등급(무거울수록 쿵 떨어진다)
interface Fly { sprite: Sprite; t: number; bin: number; worth: number; pieces: number; eco: number; grade: number; scale: number; spin: number; left: boolean }

export class Recycle {
  /** 땅 위에 놓이는 것: 분리수거통, 내 봉투 */
  readonly container = new Container();
  /** 캐릭터보다 위에 그리는 것: 날아가는 쓰레기, 점수 */
  readonly above = new Container();
  /** 봉투 용량(칸) */
  capacity = 100;
  /** 봉투에 찬 칸. 무거운 등급은 한 개가 여러 칸을 차지한다 */
  total = 0;
  /** 지금까지 분리수거한 개수 */
  deposited = 0;
  /** 지금까지 분리수거로 번 에코 */
  earned = 0;
  /** 종류별로 분리수거한 개수(내 기록용) */
  readonly byType = new Float64Array(TRASH_TYPES.length);
  /** 내가 봉투를 비우기 시작한 횟수(왕복 시간 실측용) */
  dumps = 0;
  /** 봉투에서 나간 것을 알린다: 내가 비웠다 / 로봇이 덜어 갔다(함께 하기에서 서버에 전한다) */
  onOut: (how: 'dump' | 'robot', counts: number[]) => void = () => {};
  /** 분리수거장 가까이에 있다(다시 찍기는 여기서만 한다) */
  near = false;
  private counts = new Float64Array(TRASH_TYPES.length); // 봉투 속 종류별 개수
  private out = new Float64Array(TRASH_TYPES.length); // 로봇이 나르는 중인 종류별 개수
  private bins: Sprite[] = []; // 분리수거장마다 통 여덟 개씩 이어 붙인다
  private at = 0; // 지금 비우고 있는(가장 최근에 비운) 분리수거장
  private pulse = new Float32Array(BINS.length);
  private shine = new Float32Array(RECYCLE_BINS); private stars: Sprite[] = []; // 재활용 통에 들어갈 때의 반짝임
  private binScale: number;
  private bag = new Sprite(tex('bagEmpty'));
  private flies: Fly[] = [];
  private popup = new Popup();
  private bonusPop = new Popup(); // 재활용 덤
  private bonus = 0;
  private dumping = false; private dumped = 0; private popT = 9;

  constructor(private player: Player, private camera: Camera) {
    const t0 = tex(BINS[0]);
    this.binScale = BIN_SIZE / Math.max(t0.width, t0.height);
    for (const c of RECYCLE_SPOTS) BINS.forEach((name, b) => {
      const s = new Sprite(tex(name));
      s.anchor.set(0.5, 0.9);
      s.position.set(c.x + (b - (BINS.length - 1) / 2) * BIN_GAP, c.y);
      this.bins.push(s);
      this.container.addChild(s);
    });
    this.bag.anchor.set(0.5, 0.92);
    this.container.addChild(this.bag);
    for (let i = 0; i < MAX_FLY; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5); sprite.visible = false;
      this.flies.push({ sprite, t: 9, bin: 0, worth: 0, pieces: 0, eco: 0, grade: 0, scale: 1, spin: 0, left: true });
      this.above.addChild(sprite);
    }
    for (let b = 0; b < RECYCLE_BINS; b++) {
      const s = new Sprite(tex('star'));
      s.anchor.set(0.5); s.visible = false;
      this.stars.push(s);
    }
    this.above.addChild(...this.stars, this.bonusPop, this.popup);
  }

  /** 저장할 상태. 통으로 날아가는 중인 것은 이미 들어간 것으로 친다(중간에 창을 닫아도 에코를 잃지 않게) */
  state() {
    let earned = this.earned, deposited = this.deposited;
    for (const f of this.flies) if (f.t < FLY_TIME) { earned += f.eco; deposited += f.pieces; }
    const byType = [...this.byType];
    this.out.forEach((n, k) => { earned += n * ecoOf(k); deposited += n; byType[k] += n; }); // 로봇이 나르는 중인 것도
    return { earned, deposited: Math.round(deposited), byType, bag: [...this.counts] };
  }
  restore(s: { earned: number; deposited: number; byType: number[]; bag: number[] }) {
    this.earned = Number(s.earned) || 0; this.deposited = Number(s.deposited) || 0;
    this.total = 0; this.dumping = false; this.out.fill(0);
    for (const f of this.flies) { f.t = FLY_TIME; f.sprite.visible = false; }
    for (let k = 0; k < TRASH_TYPES.length; k++) {
      this.byType[k] = Number(s.byType?.[k]) || 0;
      this.counts[k] = Number(s.bag?.[k]) || 0;
      this.total += this.counts[k] * slotsOf(k);
    }
  }

  /** 로봇이 봉투에서 덜어 간다: 무거운 것부터, budget 칸 안에서 온 개수만. 내가 비우는 중이거나 실을 것이 없으면 null */
  takeOut(budget: number): Cargo | null {
    if (this.dumping) return null;
    const cargo: Cargo = { counts: new Float64Array(TRASH_TYPES.length), slots: 0, eco: 0, pieces: 0 };
    for (const k of HEAVY_FIRST) {
      const n = Math.min(Math.floor(this.counts[k]), Math.floor((budget - cargo.slots) / slotsOf(k)));
      if (n <= 0) continue;
      this.counts[k] -= n; this.out[k] += n;
      cargo.counts[k] = n; cargo.slots += n * slotsOf(k); cargo.eco += n * ecoOf(k); cargo.pieces += n;
    }
    if (!cargo.pieces) return null;
    this.onOut('robot', [...cargo.counts]);
    this.total = Math.max(0, this.total - cargo.slots);
    return cargo;
  }
  /** 로봇이 spot 번 분리수거장에 내려놓았다: 이때 에코와 기록이 오른다 */
  credit(cargo: Cargo, spot: number) {
    if (!this.busy) this.moveTo(spot); // 내가 비우는 중이거나 받은 에코가 떠 있으면 통의 들썩임은 내 쪽에 둔다
    cargo.counts.forEach((n, k) => {
      if (!n) return;
      this.byType[k] += n; this.out[k] -= n;
      if (this.at === spot) this.hit(TRASH_TYPES[k].bin);
    });
    this.deposited += cargo.pieces; this.earned += cargo.eco;
  }

  /** 봉투를 비우는 중이거나 받은 에코를 보여 주는 중 */
  get busy() { return this.dumping || this.popT < 1.6; }

  /** 봉투에 남은 칸 */
  get free() { return Math.max(0, this.capacity - Math.round(this.total)); }

  /** 건진 쓰레기 n 개를 봉투에 담는다. */
  add(type: number, n: number) { this.counts[type] += n; this.total += n * slotsOf(type); }

  /** 들썩이고 반짝이는 통을 spot 번 분리수거장으로 옮긴다. 앞 자리에 남은 반짝임은 끈다 */
  private moveTo(spot: number) { if (spot !== this.at) { this.at = spot; this.pulse.fill(0); this.shine.fill(0); } }
  /** 통에 쓰레기가 들어갔다 */
  private hit(bin: number) { this.pulse[bin] = 1; if (bin < RECYCLE_BINS) this.shine[bin] = 1; }

  private startDump() {
    this.onOut('dump', [...this.counts]);
    this.dumps++; this.dumping = true; this.dumped = 0; this.bonus = 0;
    let pieces = 0, eco = 0;
    this.counts.forEach((c, type) => { pieces += c; eco += c * ecoOf(type); this.bonus += c * (ecoOf(type) - GRADES[TRASH_TYPES[type].grade].value); this.byType[type] += c; });
    const n = Math.min(MAX_FLY, Math.ceil(pieces));
    // 종류별 비율대로 그림 수를 나눈다. 그림 하나가 n 개 몫이다.
    const order: { type: number; n: number }[] = [];
    this.counts.forEach((c, type) => {
      if (!c) return;
      const k = Math.max(1, Math.round((c / pieces) * n));
      for (let j = 0; j < k; j++) order.push({ type, n: c / k });
    });
    order.sort(() => Math.random() - 0.5); // 종류가 뒤섞여 여러 통으로 흩어져 날아간다
    order.length = Math.min(order.length, MAX_FLY);
    const gap = (DUMP_TIME - FLY_TIME) / Math.max(1, order.length);
    order.forEach((o, i) => {
      const f = this.flies[i], type = TRASH_TYPES[o.type], t = tex(type.name);
      f.sprite.texture = t; f.t = -i * gap; f.bin = type.bin; f.grade = type.grade; f.left = false;
      f.pieces = o.n; f.worth = o.n * slotsOf(o.type); f.eco = o.n * ecoOf(o.type);
      f.scale = (Math.min(34, type.size * 1.1)) / Math.max(t.width, t.height); f.spin = (Math.random() - 0.5) * 14;
    });
    // 상한에 걸려 그림이 못 된 몫은 마지막 그림에 얹는다
    const last = this.flies[order.length - 1], shown = this.flies.slice(0, order.length);
    last.worth += this.total - shown.reduce((a, f) => a + f.worth, 0);
    last.pieces += pieces - shown.reduce((a, f) => a + f.pieces, 0);
    last.eco += eco - shown.reduce((a, f) => a + f.eco, 0);
    this.counts.fill(0);
  }

  /** onDeposit: 통에 들어갈 때마다 불린다(점수 표시 갱신용). */
  update(dt: number, onDeposit: () => void) {
    const p = this.player, fill = Math.min(1, this.total / this.capacity);
    // 내 봉투: 캐릭터 뒤쪽에 놓이고 찰수록 커진다. 꽉 차면 들썩인다.
    this.bag.texture = tex(fill > 0.45 ? 'bagFull' : 'bagEmpty');
    const size = 15 + 13 * fill, wobble = fill >= 1 ? 1 + 0.08 * Math.sin(performance.now() / 90) : 1;
    this.bag.scale.set((size * wobble) / Math.max(this.bag.texture.width, this.bag.texture.height));
    this.bag.position.set(p.x - p.face * 17, p.y + 1);

    const near = RECYCLE_SPOTS.findIndex((c) => Math.hypot(p.x - c.x, p.y - c.y) < NEAR);
    this.near = near >= 0;
    if (!this.dumping && this.total > 0 && near >= 0) { this.moveTo(near); this.startDump(); }

    let busy = false;
    for (const f of this.flies) {
      if (f.t >= FLY_TIME) continue;
      busy = true;
      f.t += dt;
      if (f.t < 0) continue;
      if (!f.left) { f.left = true; this.total = Math.max(0, this.total - f.worth); f.sprite.visible = true; } // 봉투에서 빠져나가는 순간
      const bin = this.bins[this.at * BINS.length + f.bin], u = Math.min(1, f.t / FLY_TIME);
      const sx = this.bag.x, sy = this.bag.y - 12, ex = bin.x, ey = bin.y - BIN_SIZE * 0.55;
      f.sprite.position.set(sx + (ex - sx) * u, sy + (ey - sy) * u - Math.sin(Math.PI * u) * 46);
      f.sprite.scale.set(f.scale * (1 - 0.35 * u));
      f.sprite.rotation += dt * f.spin;
      if (u >= 1) { // 통에 쏙
        f.sprite.visible = false;
        this.deposited += f.pieces; this.dumped += f.eco; this.earned += f.eco;
        this.hit(f.bin);
        sfx.bin(f.bin, f.grade);
        this.camera.kick(1 + f.grade * 1.5); // 무거운 것은 쿵 떨어진다
        onDeposit();
      }
    }
    if (this.dumping && !busy) {
      this.dumping = false; this.total = 0;
      this.deposited = Math.round(this.deposited);
      this.popup.show('eco', `+${Math.round(this.dumped).toLocaleString()}`, tex('icoEco')); this.popT = 0;
      sfx.eco();
      if (this.bonus >= 1) this.bonusPop.show('bonus', `재활용 덤 +${Math.round(this.bonus).toLocaleString()}`, tex('icoEco'));
      onDeposit();
    }
    // 통은 쓰레기가 들어올 때마다 들썩인다
    this.pulse.forEach((v, b) => { this.pulse[b] = Math.max(0, v - dt * 7); });
    this.bins.forEach((s, k) => {
      const v = Math.floor(k / BINS.length) === this.at ? this.pulse[k % BINS.length] : 0;
      s.scale.set(this.binScale * (1 + 0.16 * v), this.binScale * (1 - 0.1 * v));
    });
    this.stars.forEach((s, b) => {
      const v = (this.shine[b] = Math.max(0, this.shine[b] - dt * 3));
      if (!(s.visible = v > 0)) return;
      const bin = this.bins[this.at * BINS.length + b];
      s.position.set(bin.x, bin.y - BIN_SIZE * 0.8);
      s.scale.set((BIN_SIZE * (1.1 + 0.6 * (1 - v))) / Math.max(s.texture.width, s.texture.height));
      s.alpha = Math.sqrt(v);
    });
    this.popT += dt;
    const pp = this.popT / 1.6;
    this.bonusPop.visible = pp < 1 && this.bonus >= 1;
    if ((this.popup.visible = pp < 1)) {
      this.popup.scale.set((1.3 / this.camera.scale) * (1 + 0.6 * Math.exp(-pp * 12)));
      const c = RECYCLE_SPOTS[this.at];
      this.popup.position.set(c.x, c.y - BIN_SIZE - 14 - (30 * pp) / this.camera.scale);
      this.popup.alpha = this.bonusPop.alpha = pp < 0.75 ? 1 : (1 - pp) / 0.25;
      // 덤은 조금 늦게, 합계 바로 위에 붙는다
      this.bonusPop.scale.set((1 / this.camera.scale) * Math.min(1, pp * 6));
      this.bonusPop.position.set(c.x, this.popup.y - 52 / this.camera.scale);
    }
  }
}
