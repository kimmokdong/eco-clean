// 물 마시러 오는 초식동물. 호숫가 물이 맑아지면(그 자리 정화율 90% 이상) 숲에서 걸어 나와 물을 마시고 돌아간다.
// 걷는 동작은 여러 컷을 이동 거리에 맞춰 넘긴다(시간이 아니라 거리 기준이라 발이 미끄러지지 않는다).
import { Container, Sprite, type Texture } from 'pixi.js';
import { RECYCLE_SPOTS, SHORE, TRAIL, bridgeDist, lakeEdge, mulberry32, pointOn, streamDist, trailEdge } from '../map/lakeMap';
import { purityAt } from '../state/slots';
import { hasTex, tex } from './textures';

const CLEAN = 0.9;
const KINDS = {
  // size = 서 있는 그림의 긴 변, walk = 걷는 컷 중 가장 큰 것의 긴 변(다리를 뻗어 조금 더 길다)
  // stride = 한 컷 동안 나아가는 거리(몸 크기 대비), hop = 한 걸음 주기 동안 튀어 오르는 높이(몸 크기 대비)
  deer: { size: 78, walk: 86, speed: 44, stride: 0.25, hop: 0.02, frames: ['deerWalk1', 'deerWalk2', 'deerWalk3', 'deerWalk4'] },
  fawn: { size: 52, walk: 56, speed: 48, stride: 0.25, hop: 0.03, frames: ['fawnWalk1', 'fawnWalk2', 'fawnWalk3', 'fawnWalk4'] },
  rabbit: { size: 26, walk: 36, speed: 66, stride: 0.5, hop: 0.4, frames: ['rabbitHop1', 'rabbitHop2', 'rabbitHop3', 'rabbitHop4'] },
};
type Kind = keyof typeof KINDS;
type Phase = 'away' | 'coming' | 'drinking' | 'leaving';

interface Animal {
  sprite: Sprite; stand: Texture; drink: Texture; walk: Texture[]; kind: Kind; base: number; walkBase: number; moved: number;
  hx: number; hy: number; sx: number; sy: number; wx: number; wy: number;
  x: number; y: number; phase: Phase; timer: number;
}

export class Animals {
  readonly container = new Container();
  private list: Animal[] = [];
  private rnd = mulberry32(77);

  constructor() {
    const rnd = this.rnd;
    // u = 호안을 한 바퀴 도는 위치(0~1). 물가에서 바깥으로 곧게 나가 둘레길 너머 숲에 닿는 자리를 집으로 삼는다
    const forest = (u: number) => {
      for (let d = 60; d < 900; d += 20) {
        const p = pointOn(SHORE, u, d);
        if (lakeEdge(p.x, p.y) < 0 || streamDist(p.x, p.y) < 60) return 0;
        if (trailEdge(p.x, p.y) > TRAIL.half + 170) return d;
      }
      return 0;
    };
    const add = (kind: Kind, u: number) => {
      const at = (d: number) => pointOn(SHORE, u, d);
      const shore = at(12), home = at((forest(u) || 300) + rnd() * 80), sip = at(-60);
      const stand = tex(kind), drink = tex(kind + 'Drink');
      // 걷는 컷이 아직 없으면 서 있는 그림으로 대신한다
      const walk = KINDS[kind].frames.filter(hasTex).map(tex);
      const sprite = new Sprite(stand);
      sprite.anchor.set(0.5, 0.95); sprite.alpha = 0;
      this.container.addChild(sprite);
      const base = KINDS[kind].size / Math.max(stand.width, stand.height);
      this.list.push({
        sprite, stand, drink, walk: walk.length ? walk : [stand], kind, moved: 0, base,
        // 걷는 컷은 한 비율로 통일해야 컷이 바뀔 때 몸이 커졌다 작아졌다 하지 않는다
        walkBase: walk.length ? KINDS[kind].walk / Math.max(...walk.map((w) => Math.max(w.width, w.height))) : base,
        hx: home.x, hy: home.y, sx: shore.x, sy: shore.y, wx: sip.x, wy: sip.y,
        x: home.x, y: home.y, phase: 'away', timer: 2 + rnd() * 12,
      });
    };
    // 물가 자리를 고른다: 다리, 물길, 분리수거장 근처는 피한다
    const spot = () => {
      for (let i = 0; i < 300; i++) {
        const u = rnd(), { x, y } = pointOn(SHORE, u);
        if (bridgeDist(x, y) > 110 && streamDist(x, y) > 130 && forest(u) && RECYCLE_SPOTS.every((c) => Math.hypot(x - c.x, y - c.y) > 320)) return u;
      }
      return 0.03;
    };
    // 호안 한 바퀴가 1 이다: 새끼는 어미 곁(약 90 단위)
    for (let g = 0; g < 8; g++) { const u = spot(); add('deer', u); if (g % 4 < 3) add('fawn', u + 0.005); }
    for (let i = 0; i < 12; i++) add('rabbit', spot());
  }

  update(dt: number, field: Float32Array) {
    for (const a of this.list) {
      const k = KINDS[a.kind], s = a.sprite;
      const clean = purityAt(field, a.wx, a.wy) >= CLEAN;
      let tx = a.x, ty = a.y;
      if (a.phase === 'away') {
        a.timer -= dt;
        if (a.timer <= 0 && clean) a.phase = 'coming';
        continue;
      }
      if (a.phase === 'drinking') {
        a.timer -= dt;
        // 대부분 고개를 숙이고 마시다가 가끔 고개를 들어 주위를 살핀다
        s.texture = a.timer % 4.5 < 0.9 ? a.stand : a.drink;
        s.scale.set(a.base * (a.wx < a.x ? -1 : 1), a.base);
        if (a.timer <= 0 || !clean) { a.phase = 'leaving'; s.texture = a.stand; }
        continue;
      }
      if (a.phase === 'coming') { tx = a.sx; ty = a.sy; } else { tx = a.hx; ty = a.hy; }
      const dx = tx - a.x, dy = ty - a.y, dist = Math.hypot(dx, dy), step = k.speed * dt;
      if (dist <= step) {
        a.x = tx; a.y = ty;
        if (a.phase === 'coming') { a.phase = 'drinking'; a.timer = 9 + this.rnd() * 9; }
        else { a.phase = 'away'; a.timer = 6 + this.rnd() * 16; s.alpha = 0; continue; }
      } else { a.x += (dx / dist) * step; a.y += (dy / dist) * step; a.moved += step; }
      // 숲 가장자리에서 서서히 나타나고 사라진다
      s.alpha = Math.min(1, Math.hypot(a.x - a.hx, a.y - a.hy) / 70);
      const frameLen = k.size * k.stride, cycle = frameLen * a.walk.length;
      s.texture = a.walk[Math.floor(a.moved / frameLen) % a.walk.length];
      s.position.set(a.x, a.y - Math.abs(Math.sin((Math.PI * (a.moved % cycle)) / cycle)) * k.size * k.hop);
      s.scale.set(a.walkBase * (dx < 0 ? -1 : 1), a.walkBase);
    }
  }
}
