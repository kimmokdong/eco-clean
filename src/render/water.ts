// 물: 맑은 바탕 + 천천히 흐르는 수채화 질감 두 겹 + 일렁이는 빛 그물 + 잔물결 + 물가 거품 + 오염 덮개 + 반짝임.
// 굴절(화면 왜곡 필터)만 화면을 한 번 더 칠하는 비용이 든다. 디버그 패널에서 끌 수 있고, 크롬북 실측 뒤 기본값을 정한다.
// 오염 덮개가 위에 있어 더러운 물은 탁하고 잠잠하게, 맑아진 물은 살아 움직이게 보인다.
import { Container, DisplacementFilter, Sprite, Texture, TilingSprite } from 'pixi.js';
import { ISLANDS, RANGE, RANGE_H, RANGE_W, SHORE, WORLD, distToLand, mulberry32, pushOut, type Line } from '../map/lakeMap';
import { FIELD_CELL, FIELD_H, FIELD_W, purityAt } from '../state/slots';
import type { Paint } from './textures';

// 얕은 곳에서 깊은 곳으로 230단위에 걸쳐 번지는 색이라 20단위 칸이면 충분하다(10일 때보다 계산이 4분의 1)
const BASE_CELL = 20;
const SHALLOW = [112, 222, 204], DEEP = [30, 150, 182];
// 오염된 물: 레퍼런스처럼 어둡고 탁한 녹색
const MURKY = [40, 66, 44];

function baseTexture() {
  const w = RANGE_W / BASE_CELL, h = RANGE_H / BASE_CELL;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = distToLand(RANGE.x0 + (x + 0.5) * BASE_CELL, RANGE.y0 + (y + 0.5) * BASE_CELL);
    const t = Math.max(0, Math.min(1, d / 230)) ** 0.8;
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) img.data[o + c] = SHALLOW[c] + (DEEP[c] - SHALLOW[c]) * t;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return Texture.from(canvas);
}

/** 잔물결: 짧고 흰 붓 자국 */
function rippleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rnd = mulberry32(5);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = rnd() * size, y = rnd() * size, len = 14 + rnd() * 26, bend = (rnd() - 0.5) * 8;
    ctx.lineWidth = 1.5 + rnd() * 1.5;
    // 타일 이음매가 보이지 않게 경계 너머로도 한 번씩 더 그린다
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(x + ox - len / 2, y + oy);
      ctx.quadraticCurveTo(x + ox, y + oy + bend, x + ox + len / 2, y + oy);
      ctx.stroke();
    }
  }
  return Texture.from(canvas);
}

/**
 * 빛 그물: 햇빛이 물결에 굴절되어 생기는 밝은 그물 무늬.
 * 흩어 놓은 점들 사이의 경계선(가장 가까운 점과 둘째로 가까운 점의 거리 차가 작은 곳)을 밝게 칠한다.
 */
function causticTexture() {
  const size = 256, n = 22;
  const rnd = mulberry32(17);
  const px: number[] = [], py: number[] = [];
  for (let i = 0; i < n; i++) { px.push(rnd() * size); py.push(rnd() * size); }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const w = (Math.PI * 2) / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // 좌표를 물결처럼 휘어 직선 그물이 아니라 일렁이는 곡선이 되게 한다 (정수 배 주기라 타일이 이어진다)
    const wx = x + 9 * Math.sin(y * w * 2) + 5 * Math.sin(y * w * 5 + 1), wy = y + 9 * Math.sin(x * w * 3 + 2) + 5 * Math.sin(x * w * 4);
    let d1 = 1e9, d2 = 1e9;
    for (let i = 0; i < n; i++) {
      // 타일이 이어지도록 가장자리를 넘어 감기는 거리로 잰다
      let dx = Math.abs(wx - px[i]) % size, dy = Math.abs(wy - py[i]) % size;
      if (dx > size / 2) dx = size - dx;
      if (dy > size / 2) dy = size - dy;
      const d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const edge = Math.max(0, 1 - (d2 - d1) / 16);
    const o = (y * size + x) * 4;
    img.data[o] = img.data[o + 1] = 255; img.data[o + 2] = 240;
    img.data[o + 3] = 255 * edge ** 3;
  }
  ctx.putImageData(img, 0, 0);
  return Texture.from(canvas);
}

/** 굴절용 변위 지도: 빨강·초록 채널에 부드러운 물결 무늬. 정수 배 주기라 타일이 이어진다. */
function displacementTexture() {
  const size = 256, w = (Math.PI * 2) / size;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    img.data[o] = 128 + 60 * Math.sin(x * w * 2 + 2 * Math.sin(y * w * 3)) + 50 * Math.sin(y * w * 5 + x * w);
    img.data[o + 1] = 128 + 60 * Math.sin(y * w * 3 + 2 * Math.sin(x * w * 2 + 1)) + 50 * Math.sin(x * w * 4 - y * w * 2);
    img.data[o + 2] = 128; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = Texture.from(canvas);
  t.source.addressMode = 'repeat';
  return t;
}

const FOAM_PX = 0.6;
const FOAM_LINES: [number, number, number, number[]][] = [[1, 5, 0.75, [34, 16, 70, 24]], [2.6, 3, 0.45, [18, 30, 44, 38]]];
/**
 * 물가를 따라 끊어진 흰 거품 띠. 중심을 기준으로 살짝 커졌다 작아지게 해서 밀려왔다 빠지는 물결을 흉내 낸다.
 * 섬마다 한 장씩이라 그 섬 크기만큼만 만든다. offset = 물 쪽으로 민 거리(호안은 음수, 섬은 양수).
 */
function foamSprite(l: Line, offset: number) {
  const xs = l.filter((_, i) => i % 2 === 0), ys = l.filter((_, i) => i % 2 === 1), pad = 40;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, hw = (Math.max(...xs) + pad - x0) / 2, hh = (Math.max(...ys) + pad - y0) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = hw * 2 * FOAM_PX; canvas.height = hh * 2 * FOAM_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(FOAM_PX, 0, 0, FOAM_PX, -x0 * FOAM_PX, -y0 * FOAM_PX);
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.filter = 'blur(1.2px)';
  for (const [mul, width, alpha, dash] of FOAM_LINES) {
    const w = pushOut(l, (i) => offset * mul + 2.5 * Math.sin(i * 1.7), 2);
    ctx.beginPath();
    for (let i = 0; i < w.length; i += 2) ctx.lineTo(w[i], w[i + 1]);
    ctx.closePath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = 'rgba(255,255,255,' + alpha + ')'; ctx.lineWidth = width; ctx.stroke();
  }
  const s = new Sprite(Texture.from(canvas));
  s.anchor.set(0.5);
  s.position.set(x0 + hw, y0 + hh);
  return s;
}

/**
 * 호수 바닥: 맑은 물 아래로 비치는 돌과 모래 물결. 깊을수록 흐려진다.
 * 오염 덮개 아래에 있어서 정화된 자리에서만 드러나고, 굴절 필터를 받아 물결 따라 일렁인다.
 */
function bedSprite() {
  // 물은 플레이 영역 안에만 있으므로 여백은 그리지 않는다 (3480×1800px)
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.w * FOAM_PX; canvas.height = WORLD.h * FOAM_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(FOAM_PX, 0, 0, FOAM_PX, 0, 0);
  const rnd = mulberry32(23);
  ctx.lineCap = 'round';
  for (let i = 0; i < 10400; i++) {
    const x = rnd() * WORLD.w, y = rnd() * WORLD.h, d = distToLand(x, y);
    if (d < 6) continue;
    const fade = 1 - 0.65 * Math.min(1, d / 260);
    if (i % 4 === 0) {
      // 모래 물결 자국
      const len = 20 + rnd() * 50;
      ctx.strokeStyle = 'rgba(232,244,226,' + 0.22 * fade + ')'; ctx.lineWidth = 2 + rnd() * 2;
      ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.quadraticCurveTo(x, y + (rnd() - 0.5) * 12, x + len / 2, y); ctx.stroke();
      continue;
    }
    const rx = 5 + rnd() * rnd() * 22, ry = rx * (0.55 + rnd() * 0.3), rot = rnd() * 3;
    ctx.fillStyle = 'rgba(24,70,88,' + 0.26 * fade + ')';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(170,214,206,' + 0.2 * fade + ')';
    ctx.beginPath(); ctx.ellipse(x - rx * 0.15, y - ry * 0.25, rx * 0.6, ry * 0.5, rot, 0, Math.PI * 2); ctx.fill();
  }
  const s = new Sprite(Texture.from(canvas));
  s.scale.set(1 / FOAM_PX);
  return s;
}

/** 햇빛 반짝임: 네 갈래 별 모양 */
function glintTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,240,0.5)'); g.addColorStop(1, 'rgba(255,255,240,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, rr = i % 2 ? 2.5 : 16; ctx.lineTo(16 + Math.cos(a) * rr, 16 + Math.sin(a) * rr); }
  ctx.fill();
  return Texture.from(canvas);
}

interface Drift { sprite: TilingSprite; vx: number; vy: number }
interface Glint { sprite: Sprite; x: number; y: number; speed: number; phase: number; size: number }

export class Water {
  readonly container = new Container();
  /** 굴절 필터가 걸리는 겹들 */
  private wet = new Container();
  private drifts: Drift[] = [];
  private caustics: TilingSprite[] = [];
  private foams: { sprite: Sprite; amp: number; phase: number }[] = [];
  private glints: Glint[] = [];
  /** 지도 화면에서 빼는 겹들 */
  private extras: Container[] = [];
  private disp: Sprite;
  private filter: DisplacementFilter;
  private field: Float32Array | null = null;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private overlayTex: Texture;
  private hazeCtx: CanvasRenderingContext2D;
  /** 쓰레기 위에 까는 탁한 공기(ambient): 오염 덮개에서 땅을 뺀 것. 땅까지 덮으면 풀밭이 밤처럼 어두워진다 */
  readonly hazeTex: Texture;
  private wetness = new Float32Array(FIELD_W * FIELD_H); // 칸마다 물이면 1, 물가로 갈수록 0
  private jitter = new Float32Array(FIELD_W * FIELD_H);

  constructor(paint: Paint) {
    const base = new Sprite(baseTexture());
    base.position.set(RANGE.x0, RANGE.y0);
    base.scale.set(BASE_CELL);
    this.wet.addChild(base);

    /** 범위 전체를 덮는 타일 겹을 하나 얹는다. vx, vy 는 흐르는 속도(게임 단위/초). */
    const layer = (texture: Texture, tileScale: number, alpha: number, vx: number, vy: number, add = false) => {
      const sprite = new TilingSprite({ texture, width: RANGE_W, height: RANGE_H });
      sprite.position.set(RANGE.x0, RANGE.y0);
      sprite.tileScale.set(tileScale);
      sprite.alpha = alpha;
      if (add) sprite.blendMode = 'add';
      this.drifts.push({ sprite, vx, vy });
      this.wet.addChild(sprite);
      return sprite;
    };

    // 수채화 물 질감 두 겹이 엇갈려 흐르면서 겹치는 무늬가 계속 바뀐다
    if (paint.water) {
      const wash = Texture.from(paint.water), k = 1 / (paint.water.width / 2);
      layer(wash, 760 * k, 0.5, 5, 1.5);
      this.extras.push(layer(wash, 1240 * k, 0.32, -3.5, -2.5));
    }
    // 바닥은 물 질감 위, 빛 그물 아래에 둔다(질감 아래에 두면 묻혀서 보이지 않는다)
    this.extras.push(this.wet.addChild(bedSprite()));
    const caustic = causticTexture();
    this.caustics.push(layer(caustic, 0.9, 0.09, 9, 5, true), layer(caustic, 1.5, 0.07, -7, 6, true));
    const ripple = rippleTexture();
    layer(ripple, 1.6, 0.2, 7, 3);
    this.extras.push(layer(ripple, 2.7, 0.12, -4, 5), ...this.caustics);

    // 밀려왔다 빠지는 폭이 어디서나 4.5단위쯤 되도록 크기에 맞춰 진폭을 정한다
    this.foams.push({ sprite: foamSprite(SHORE, -7), amp: 4.5 / 2500, phase: 0 });
    ISLANDS.forEach((is, k) => this.foams.push({ sprite: foamSprite(is.pts, 7), amp: 4.5 / is.size, phase: 1.7 + k * 1.3 }));
    for (const f of this.foams) this.wet.addChild(f.sprite);

    // 굴절: 변위 지도를 천천히 흘려 물 밑 무늬가 물결 따라 휘어 보이게 한다
    this.disp = new Sprite(displacementTexture());
    this.disp.scale.set(520 / 256);
    this.disp.renderable = false;
    this.filter = new DisplacementFilter({ sprite: this.disp, scale: 10 });
    this.wet.filters = [this.filter];

    this.canvas.width = FIELD_W; this.canvas.height = FIELD_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(FIELD_W, FIELD_H);
    const rnd = mulberry32(9);
    for (let i = 0; i < this.jitter.length; i++) this.jitter[i] = rnd() - 0.5;
    this.overlayTex = Texture.from(this.canvas);
    const haze = document.createElement('canvas');
    haze.width = FIELD_W; haze.height = FIELD_H;
    this.hazeCtx = haze.getContext('2d')!;
    this.hazeTex = Texture.from(haze);
    for (let i = 0; i < this.wetness.length; i++) this.wetness[i] = Math.max(0, Math.min(1, distToLand(RANGE.x0 + ((i % FIELD_W) + 0.5) * FIELD_CELL, RANGE.y0 + (Math.floor(i / FIELD_W) + 0.5) * FIELD_CELL) / 50));
    const overlay = new Sprite(this.overlayTex);
    overlay.position.set(RANGE.x0, RANGE.y0);
    overlay.scale.set(FIELD_CELL);
    this.container.addChild(this.wet, this.disp, overlay);

    // 반짝임: 맑아진 물에서만 깜빡인다
    const glint = glintTexture();
    for (let i = 0; i < 600; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h;
      if (distToLand(x, y) < 24) continue;
      const sprite = new Sprite(glint);
      sprite.anchor.set(0.5); sprite.position.set(x, y); sprite.blendMode = 'add'; sprite.alpha = 0;
      this.glints.push({ sprite, x, y, speed: 0.8 + rnd() * 1.4, phase: rnd() * 6.28, size: (10 + rnd() * 16) / 32 });
      this.container.addChild(sprite);
    }
  }

  /** 굴절 필터 켜기/끄기 (성능 비교용) */
  set refraction(on: boolean) { this.wet.filters = on ? [this.filter] : []; }

  /**
   * 지도 화면용 가벼운 물: 물 질감 한 겹, 잔물결 한 겹, 거품, 반짝임만 남긴다.
   * 겹마다 화면 전체를 한 번씩 칠하므로 겹 수가 곧 비용이다(개발 PC 에서 겹당 약 0.5ms).
   */
  set light(on: boolean) { for (const s of this.extras) s.visible = !on; }

  /** 정화 필드(0~1)를 오염 덮개에 반영한다. 상태가 바뀔 때만 부른다. */
  setField(field: Float32Array) {
    this.field = field;
    const d = this.img.data;
    for (let i = 0; i < field.length; i++) {
      const dirt = 1 - field[i], j = this.jitter[i];
      d[i * 4] = MURKY[0] + j * 26;
      d[i * 4 + 1] = MURKY[1] + j * 18;
      d[i * 4 + 2] = MURKY[2] + j * 10;
      d[i * 4 + 3] = 255 * 0.95 * dirt ** 0.8;
    }
    this.ctx.putImageData(this.img, 0, 0);
    this.overlayTex.source.update();
    for (let i = 0; i < field.length; i++) d[i * 4 + 3] *= this.wetness[i];
    this.hazeCtx.putImageData(this.img, 0, 0);
    this.hazeTex.source.update();
  }

  /** scale = 화면 픽셀/게임 단위. 굴절 세기를 화면 배율에 맞춘다. */
  update(time: number, scale: number) {
    for (const d of this.drifts) d.sprite.tilePosition.set(time * d.vx, time * d.vy);
    // 빛 그물 두 겹의 밝기를 엇박자로 숨 쉬게 해 반짝임을 만든다
    this.caustics[0].alpha = 0.09 + 0.04 * Math.sin(time * 0.9);
    this.caustics[1].alpha = 0.07 + 0.035 * Math.sin(time * 0.7 + 2);
    for (const f of this.foams) {
      const wave = Math.sin(time * 0.8 + f.phase);
      f.sprite.scale.set((1 + f.amp * wave) / FOAM_PX);
      f.sprite.alpha = 0.55 + 0.4 * wave;
    }
    this.disp.position.set(time * 14, time * 9);
    this.filter.scale.x = this.filter.scale.y = 9 * scale;
    if (!this.field) return;
    for (const g of this.glints) {
      const tw = Math.max(0, Math.sin(time * g.speed + g.phase)) ** 12;
      g.sprite.alpha = purityAt(this.field, g.x, g.y) > 0.6 ? tw : 0;
      g.sprite.scale.set(g.size * (0.6 + 0.6 * tw));
    }
  }
}
