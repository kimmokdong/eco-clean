import { Container, Sprite } from 'pixi.js';
import { TRASH_TYPES, typeAt, type Slots } from '../state/slots';
import { tex } from './textures';

/**
 * 구역 한 칸의 크기(게임 단위). 쓰레기를 구역별로 따로 묶어 그린다.
 * 한 덩어리로 그리면 쓰레기 하나만 바뀌어도 전체(수만 개)를 다시 올려서 개수에 비례해 느려진다.
 * 구역으로 나누면 수거한 구역만 다시 올린다 (2026-11-24 개발 PC 측정: 5만 개에서 수거 프레임 74ms → 2ms).
 * 같은 이유로 쓰레기 하나하나를 출렁이게 하지 않는다(매 프레임 화면 안의 구역이 전부 다시 올라간다).
 */
const CHUNK = 100;
/**
 * 구역마다 쓰레기를 그림 한 장으로 미리 합쳐 두고(캐시) 그 한 장만 그린다. 수거한 구역만 다시 합친다.
 * 쓰레기는 서로 겹쳐 놓여서 하나씩 그리면 화면을 8번쯤 덧칠한다. 플레이 시점 한 프레임의 절반 이상이 이 덧칠이었다(2026-11-24 측정).
 * 합친 그림의 해상도(px/게임 단위)는 화면 배율 이상인 가장 가까운 단계로 맞춘다. 0.36 × 2ⁿ: 플레이 시점 1.44, 최대 확대 2.88.
 * 개발 PC 플레이 시점 한 프레임: 하나씩 그리면 15.8ms, 합치면 10.5ms.
 */
const RES_BASE = 0.36;
/** 낱개 쓰레기를 나눠 담는 칸의 크기(게임 단위) */
const LOOSE_CELL = 300;
/**
 * 낱개로 까딱이는 쓰레기의 비율. 이것들만 합친 그림에서 빼서 맨 위에 따로 그리고 물결 따라 움직인다.
 * 전부 움직이면 프레임 시간이 두 배가 되지만(9.9ms → 21.7ms), 몇 개만 움직여도 눈은 전체가 떠 있다고 느낀다.
 * 비율과 세기는 디버그 패널에서 바꿔 가며 정한다 [임시].
 */

interface Chunk { c: Container; x: number; y: number; res: number }

export class TrashView {
  // 구역을 켜고 끌 때 이 묶음의 그리기 목록만 다시 짜도록 따로 묶는다
  readonly container = new Container({ isRenderGroup: true });
  private sprites: Sprite[] = [];
  private chunks: Chunk[] = [];
  private looseCells: { c: Container; x: number; y: number }[] = [];
  private chunkOf = new Uint16Array(0); // 슬롯 → 구역 번호
  private dirty = new Set<number>(); // 쓰레기가 바뀌어 다시 합쳐야 하는 구역
  private loose: number[] = []; // 낱개로 움직이는 슬롯 번호
  private isLoose = new Uint8Array(0);
  /** 낱개로 까딱이는 비율(0~1). 바꾼 뒤 build 를 다시 불러야 한다. */
  looseShare = 0.1; // 2026-11-24 사용자가 눈으로 보고 정한 값
  /** 까딱임 세기 배수. 1 = 위아래 1.6, 좌우 0.9 단위, 돌기 ±0.08 */
  bobAmp = 0.5; // 2026-11-24 사용자가 눈으로 보고 정한 값
  private slots!: Slots;
  sizeMul = 1;
  /** 합친 그림 쓰기(성능 비교용으로 끌 수 있다) */
  cache = true;
  /** 쓰레기 모습이 바뀌었다(지도 화면이 그림을 다시 찍을지 정할 때 본다) */
  changed = false;

  build(slots: Slots) {
    this.slots = slots;
    for (const k of this.chunks) this.release(k);
    this.container.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.sprites = []; this.chunks = []; this.dirty.clear();
    this.chunkOf = new Uint16Array(slots.n);
    this.loose = []; this.isLoose = new Uint8Array(slots.n);
    // 낱개 쓰레기는 한 묶음에 따로 담는다: 매 프레임 움직여도 이 묶음(2천여 개)만 다시 올라간다
    // 한 묶음에 다 담으면 화면 안 몇 백 개만 움직여도 1만 개짜리 묶음 전체가 다시 올라간다(12%에서 +4ms). 큰 칸으로 나눠 화면 안 칸만 그리고 올린다.
    const looseLayer = new Container(), cells = new Map<number, Container>();
    this.looseCells = [];
    const cellOf = (x: number, y: number) => {
      const gx = Math.floor(x / LOOSE_CELL), gy = Math.floor(y / LOOSE_CELL), key = gx + gy * 1000;
      let c = cells.get(key);
      if (!c) {
        cells.set(key, (c = new Container({ isRenderGroup: true })));
        c.visible = false;
        looseLayer.addChild(c);
        this.looseCells.push({ c, x: gx * LOOSE_CELL, y: gy * LOOSE_CELL });
      }
      return c;
    };
    const index = new Map<number, number>();
    for (let i = 0; i < slots.n; i++) {
      const gx = Math.floor(slots.x[i] / CHUNK), gy = Math.floor(slots.y[i] / CHUNK), key = gx + gy * 1000;
      let k = index.get(key);
      if (k === undefined) {
        index.set(key, (k = this.chunks.length));
        const c = new Container({ isRenderGroup: true });
        c.visible = false; // cull 이 화면 안의 것만 켠다
        this.container.addChild(c);
        this.chunks.push({ c, x: gx * CHUNK, y: gy * CHUNK, res: 0 });
      }
      const s = new Sprite();
      s.anchor.set(0.5);
      s.position.set(slots.x[i], slots.y[i]);
      const v = Math.round(255 * slots.shade[i]);
      s.tint = (v << 16) | (v << 8) | Math.round(v * 0.96);
      this.sprites.push(s);
      this.chunkOf[i] = k;
      // 슬롯 번호를 흩어서 고른다(같은 맵이면 늘 같은 것이 뽑힌다)
      if (((i * 2654435761) >>> 0) % 1000 < this.looseShare * 1000) { this.isLoose[i] = 1; this.loose.push(i); cellOf(slots.x[i], slots.y[i]).addChild(s); }
      else this.chunks[k].c.addChild(s);
    }
    this.container.addChild(looseLayer); // 구역들 위에 그린다: 무더기 위에 얹혀 떠 있는 것처럼 보인다
    this.syncAll();
  }

  /**
   * 화면 밖으로 나간 구역은 합치기를 끈다. 켜 둔 채 감추면 Pixi 가 "다시 합쳐야 함" 상태로 보고
   * 매 프레임 크기 계산과 그림 할당을 되풀이한다(구역 600개에 프레임당 9ms, 2026-11-24 측정).
   * 끄면 쥐고 있던 그림도 다음 프레임에 돌려준다.
   */
  private release(k: Chunk) {
    if (k.res > 0) k.c.cacheAsTexture(false);
    k.res = 0;
  }

  /**
   * 매 프레임 부른다. 화면 밖 구역은 끄고(확대 시점에서는 전체의 10%쯤만 그린다),
   * 화면 안 구역은 지금 배율(px = 화면 픽셀/게임 단위)에 맞는 해상도로 합쳐 둔다.
   */
  cull(view: { x0: number; y0: number; x1: number; y1: number }, px: number) {
    const m = 60; // 구역 경계에 걸쳐 놓인 큰 쓰레기 몫
    for (const k of this.looseCells) {
      const on = k.x + LOOSE_CELL + m > view.x0 && k.x - m < view.x1 && k.y + LOOSE_CELL + m > view.y0 && k.y - m < view.y1;
      if (k.c.visible !== on) k.c.visible = on;
    }
    // 전체 보기처럼 멀리서 볼 때는 합치지 않는다: 쓰레기가 몇 픽셀뿐이라 덧칠 부담이 없고, 구역 700장을 따로 그리는 쪽이 더 느리다
    const res = this.cache && px > RES_BASE ? RES_BASE * 2 ** Math.ceil(Math.log2(px / RES_BASE)) : -1;
    // 한 프레임에 새로 합치는 구역 수를 묶어 둔다. 걸어가다 새 구역 한 줄(10개쯤)이 한꺼번에 들어오면 그 프레임만 9ms 튄다.
    // 차례를 기다리는 구역은 그동안 하나씩 그려서 보이는 모습은 같다.
    let budget = 3;
    for (const k of this.chunks) {
      const on = k.x + CHUNK + m > view.x0 && k.x - m < view.x1 && k.y + CHUNK + m > view.y0 && k.y - m < view.y1;
      if (k.c.visible !== on) { k.c.visible = on; if (!on) this.release(k); }
      if (!on || k.res === res) continue;
      if (res > 0) { if (budget-- <= 0) continue; k.c.cacheAsTexture({ resolution: res, antialias: false }); k.res = res; }
      else this.release(k);
    }
    this.flush();
  }

  private flush() {
    for (const i of this.dirty) if (this.chunks[i].res > 0) this.chunks[i].c.updateCacheTexture();
    this.dirty.clear();
  }

  /**
   * 지도 화면용: 구역을 전부 켠다. 합쳐 둔 구역 그림은 그대로 둔다.
   * 풀어 버리면 지도를 닫을 때 화면 안 구역 190개를 다시 합치느라 1초쯤 버벅인다(2026-11-24 측정).
   */
  showAll() {
    for (const k of this.looseCells) k.c.visible = true;
    for (const k of this.chunks) k.c.visible = true;
    this.flush();
  }

  /** 낱개 쓰레기를 물결 따라 까딱인다(오르내림, 좌우 흔들림, 살짝 돌기). 화면 안의 것만 움직인다. */
  bob(time: number, view: { x0: number; y0: number; x1: number; y1: number }) {
    const sl = this.slots, k = this.bobAmp;
    for (const i of this.loose) {
      const x = sl.x[i], y = sl.y[i];
      if (!sl.layers[i] || x < view.x0 - 40 || x > view.x1 + 40 || y < view.y0 - 40 || y > view.y1 + 40) continue;
      // 쓰레기마다 박자와 빠르기가 조금씩 다르다
      const a = time * (0.9 + (i % 7) * 0.08) + i * 1.618, s = this.sprites[i];
      s.position.set(x + Math.sin(a * 0.7 + 1) * 0.9 * k, y + Math.sin(a) * 1.6 * k);
      s.rotation = sl.rot[i] + (sl.init[i] - sl.layers[i]) * 2.4 + Math.sin(a * 0.8 + 2) * 0.08 * k;
    }
  }

  /** 슬롯 하나의 지금 상태를 화면에 반영한다: 맨 위에 보이는 쓰레기를 그리고, 다 걷혔으면 감춘다. */
  sync(i: number) {
    const s = this.sprites[i], layers = this.slots.layers[i];
    this.changed = true;
    if (!this.isLoose[i]) this.dirty.add(this.chunkOf[i]);
    // visible 을 끄면 그리기 목록 전체를 다시 짜므로 크기 0으로 감춘다
    if (!layers) { s.scale.set(0); return; }
    const type = TRASH_TYPES[typeAt(this.slots, i, layers)], t = tex(type.name);
    if (s.texture !== t) s.texture = t;
    s.rotation = this.slots.rot[i] + (this.slots.init[i] - layers) * 2.4; // 밑에서 드러난 것은 다른 방향으로 누워 있다
    s.scale.set((type.size * this.slots.scale[i] * this.sizeMul) / Math.max(t.width, t.height));
  }

  /** 수거 연출용: 이 슬롯에서 지금 맨 위에 보이는 쓰레기의 모습 */
  snapshot(i: number) {
    const s = this.sprites[i];
    return { tex: s.texture, x: s.x, y: s.y, rot: s.rotation, scale: s.scale.x, tint: s.tint };
  }

  syncAll() {
    for (let i = 0; i < this.sprites.length; i++) this.sync(i);
  }

  get visibleCount() {
    let n = 0;
    for (const l of this.slots.layers) if (l) n++;
    return n;
  }
}
