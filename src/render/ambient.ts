// 깊이와 생기를 주는 분위기 효과: 탁한 공기, 구름 그림자, 벚꽃잎, 나비, 하늘을 나는 새(와 땅에 드리운 그림자).
// 전부 스프라이트 위치·투명도만 바꾸는 값싼 효과다. 디버그 패널에서 통째로 끌 수 있다.
import { Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import { FIELD_CELL } from '../state/slots';
import { RANGE, RANGE_H, RANGE_W, STREAMS, mulberry32 } from '../map/lakeMap';
import type { Prop } from '../map/props';
import { tex } from './textures';

function cloudTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rnd = mulberry32(31);
  for (let i = 0; i < 9; i++) {
    const x = rnd() * size, y = rnd() * size, r = 60 + rnd() * 90;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, 'rgba(28,48,78,0.55)'); g.addColorStop(0.6, 'rgba(28,48,78,0.3)'); g.addColorStop(1, 'rgba(28,48,78,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  return Texture.from(canvas);
}

function petalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 12; canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffd3d9';
  ctx.beginPath(); ctx.ellipse(6, 4, 5.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
  return Texture.from(canvas);
}

/** 햇살 속에 떠다니는 빛 알갱이 */
function moteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, 'rgba(255,252,220,1)'); g.addColorStop(0.4, 'rgba(255,248,200,0.45)'); g.addColorStop(1, 'rgba(255,248,200,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 16);
  return Texture.from(canvas);
}

/** 폭포 위에 걸리는 작은 무지개 */
function rainbowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'blur(2.5px)';
  ['#ff6b6b', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#b197fc'].forEach((c, i) => {
    ctx.strokeStyle = c; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(128, 128, 116 - i * 7, Math.PI, 0); ctx.stroke();
  });
  return Texture.from(canvas);
}

interface Mote { sprite: Sprite; x: number; y: number; phase: number; speed: number; size: number }
interface Petal { sprite: Sprite; x: number; y: number; period: number; offset: number; drift: number }
interface Flyer { sprite: Sprite; x: number; y: number; radius: number; speed: number; phase: number; base: number }
interface Bird { sprite: Sprite; shadow: Sprite; x0: number; y0: number; dx: number; dy: number; period: number; offset: number; base: number }

export class Ambient {
  readonly container = new Container();
  private clouds: TilingSprite;
  private petals: Petal[] = [];
  private butterflies: Flyer[] = [];
  private birds: Bird[] = [];
  private motes: Mote[] = [];
  private rainbow: Sprite;

  /** hazeTex = 물 위의 탁한 공기(water.ts). 더러운 물과 쓰레기만 어둡게 하고 땅은 덮지 않는다. */
  constructor(props: Prop[], hazeTex: Texture) {
    const rnd = mulberry32(41);
    const haze = new Sprite(hazeTex);
    haze.position.set(RANGE.x0, RANGE.y0);
    haze.scale.set(FIELD_CELL);
    haze.alpha = 0.34;
    this.container.addChild(haze);

    const petal = petalTexture();
    const cherries = props.filter((p) => p.kind === 'cherry');
    for (let i = 0; i < 300 && cherries.length; i++) {
      const tree = cherries[Math.floor(rnd() * cherries.length)];
      const sprite = new Sprite(petal);
      sprite.anchor.set(0.5); sprite.alpha = 0;
      this.petals.push({ sprite, x: tree.x + (rnd() - 0.5) * tree.size * 0.7, y: tree.y - tree.size * (0.3 + rnd() * 0.5), period: 5 + rnd() * 5, offset: rnd() * 10, drift: 30 + rnd() * 50 });
      this.container.addChild(sprite);
    }

    const flowers = props.filter((p) => p.kind.startsWith('flower'));
    const wing = tex('butterfly');
    for (let i = 0; i < 60 && flowers.length; i++) {
      const f = flowers[Math.floor(rnd() * flowers.length)];
      const sprite = new Sprite(wing);
      sprite.anchor.set(0.5);
      this.butterflies.push({ sprite, x: f.x, y: f.y - 14, radius: 18 + rnd() * 30, speed: 0.5 + rnd() * 0.6, phase: rnd() * 6.28, base: 17 / Math.max(wing.width, wing.height) });
      this.container.addChild(sprite);
    }

    // 구름 그림자: 땅과 물 전체를 천천히 지나가며 햇빛이 있다는 느낌을 준다
    this.clouds = new TilingSprite({ texture: cloudTexture(), width: RANGE_W, height: RANGE_H });
    this.clouds.position.set(RANGE.x0, RANGE.y0);
    this.clouds.tileScale.set(3.4);
    this.container.addChild(this.clouds);

    // 화창함: 정화가 끝나 갈수록 빛 알갱이가 떠다니고 폭포 위에 무지개가 걸린다
    const mote = moteTexture();
    for (let i = 0; i < 300; i++) {
      const sprite = new Sprite(mote);
      sprite.anchor.set(0.5); sprite.blendMode = 'add'; sprite.alpha = 0;
      this.motes.push({ sprite, x: RANGE.x0 + rnd() * RANGE_W, y: RANGE.y0 + rnd() * RANGE_H, phase: rnd() * 6.28, speed: 0.4 + rnd() * 0.8, size: (8 + rnd() * 14) / 16 });
      this.container.addChild(sprite);
    }
    this.rainbow = new Sprite(rainbowTexture());
    this.rainbow.anchor.set(0.5, 1);
    this.rainbow.position.set(STREAMS[0][0], STREAMS[0][1]);
    this.rainbow.scale.set(1.1);
    this.rainbow.alpha = 0;
    this.container.addChild(this.rainbow);

    // 새: 맵을 가로질러 날고, 떨어진 자리에 그림자가 따라간다. 높이가 있다는 가장 강한 단서다.
    const birdTex = tex('bird');
    for (let i = 0; i < 8; i++) {
      const a = rnd() * Math.PI * 2, base = 46 / Math.max(birdTex.width, birdTex.height);
      const shadow = new Sprite(birdTex), sprite = new Sprite(birdTex);
      shadow.anchor.set(0.5); sprite.anchor.set(0.5);
      shadow.tint = 0x0a1a2a; shadow.alpha = 0.22;
      shadow.rotation = sprite.rotation = a + Math.PI / 2; // 새 그림은 머리가 위쪽
      const cx = RANGE.x0 + RANGE_W * (0.25 + rnd() * 0.5), cy = RANGE.y0 + RANGE_H * (0.25 + rnd() * 0.5), len = 5000;
      this.birds.push({ sprite, shadow, x0: cx - Math.cos(a) * len, y0: cy - Math.sin(a) * len, dx: Math.cos(a) * len * 2, dy: Math.sin(a) * len * 2, period: 50 + rnd() * 36, offset: rnd() * 60, base });
      this.container.addChild(shadow, sprite);
    }
  }

  /** sunny(0~1) = 정화가 끝나 가는 정도. 높을수록 구름 그림자가 옅어지고 빛이 늘어난다. */
  update(time: number, sunny: number) {
    if (!this.container.visible) return;
    this.clouds.tilePosition.set(time * 16, time * 7);
    this.clouds.alpha = 0.24 - 0.08 * sunny;
    this.rainbow.alpha = Math.max(0, (sunny - 0.75) * 4) * 0.6;
    for (const m of this.motes) {
      const a = time * m.speed + m.phase;
      m.sprite.position.set(m.x + Math.sin(a * 0.6) * 40, m.y + Math.cos(a * 0.45) * 26);
      m.sprite.alpha = sunny * (0.25 + 0.55 * Math.max(0, Math.sin(a * 1.7)));
      m.sprite.scale.set(m.size);
    }
    for (const p of this.petals) {
      const u = ((time + p.offset) % p.period) / p.period;
      p.sprite.position.set(p.x + u * p.drift + Math.sin(u * 9 + p.offset) * 10, p.y + u * 150);
      p.sprite.rotation = u * 8 + p.offset;
      p.sprite.alpha = Math.sin(u * Math.PI) * 0.9;
    }
    for (const b of this.butterflies) {
      const a = time * b.speed + b.phase;
      b.sprite.position.set(b.x + Math.sin(a) * b.radius, b.y + Math.sin(a * 1.7) * b.radius * 0.5);
      b.sprite.scale.set(b.base * (0.25 + 0.75 * Math.abs(Math.sin(time * 9 + b.phase))), b.base);
      b.sprite.rotation = Math.sin(a * 0.9) * 0.6;
    }
    for (const b of this.birds) {
      const u = ((time + b.offset) % b.period) / b.period;
      const x = b.x0 + b.dx * u, y = b.y0 + b.dy * u, flap = 0.7 + 0.3 * Math.sin(time * 7 + b.offset);
      b.sprite.position.set(x, y);
      b.shadow.position.set(x + 70, y + 95);
      b.sprite.scale.set(b.base * flap, b.base);
      b.shadow.scale.set(b.base * flap * 0.85, b.base * 0.85);
    }
  }
}
