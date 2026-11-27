// 수생식물과 생물. 자리마다 등장 문턱값이 있고, 그 자리의 정화율이 문턱을 넘으면 서서히 나타난다.
import { Container, Sprite } from 'pixi.js';
import { BRIDGE_HALF, ISLANDS, LAKE, SHORE, WORLD, bridgeDist, distToLand, mulberry32, pointOn, streamDist } from '../map/lakeMap';
import { purityAt } from '../state/slots';
import { tex } from './textures';

const SIZE: Record<string, number> = { lilypad: 28, lotus: 34, reed: 84, weed: 52, duck: 50, fish: 30, frog: 17, dragonfly: 32 };
type Motion = 'still' | 'sway' | 'swim' | 'paddle' | 'hover';

interface Item {
  sprite: Sprite; x: number; y: number; threshold: number; base: number;
  motion: Motion; phase: number; radius: number; speed: number; shown: number;
}

export class Life {
  /** 물속(쓰레기 아래) */
  readonly under = new Container();
  /** 수면 식물(쓰레기 위) */
  readonly plants = new Container();
  /** 수면 위 생물(맨 위) */
  readonly above = new Container();
  private items: Item[] = [];

  constructor(seed = 21) {
    const rnd = mulberry32(seed);
    const add = (layer: Container, kind: string, x: number, y: number, threshold: number, motion: Motion, radius = 0, speed = 0) => {
      const t = tex(kind);
      const sprite = new Sprite(t);
      sprite.anchor.set(0.5, motion === 'sway' ? 0.95 : 0.5);
      sprite.position.set(x, y);
      sprite.alpha = 0; sprite.visible = false;
      layer.addChild(sprite);
      const base = (SIZE[kind] * (0.85 + rnd() * 0.3)) / Math.max(t.width, t.height);
      this.items.push({ sprite, x, y, threshold, base, motion, phase: rnd() * 6.28, radius, speed, shown: 0 });
    };
    const waterPoint = (minD: number, maxD: number) => {
      for (let i = 0; i < 200; i++) {
        const x = rnd() * WORLD.w, y = rnd() * WORLD.h, d = distToLand(x, y);
        if (d >= minD && d <= maxD) return { x, y };
      }
      return { x: LAKE.cx - 900, y: LAKE.cy };
    };

    // 수련과 연꽃: 물가 근처에 무리 지어, 일부에는 개구리
    for (let c = 0; c < 110; c++) {
      const p = waterPoint(28, 170), thr = 0.3 + rnd() * 0.5;
      const n = 2 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const x = p.x + (rnd() - 0.5) * 60, y = p.y + (rnd() - 0.5) * 46;
        if (distToLand(x, y) < 20) continue;
        add(this.plants, rnd() < 0.3 ? 'lotus' : 'lilypad', x, y, thr + rnd() * 0.1, 'still');
        if (k === 0 && c % 4 === 0) add(this.above, 'frog', x, y - 2, Math.min(0.95, thr + 0.2), 'still');
      }
    }
    // 갈대와 수초: 호안과 섬 가장자리 물 쪽
    for (let i = 0; i < 330; i++) {
      const is = i % 4 === 0 ? ISLANDS[Math.floor(rnd() * ISLANDS.length)] : null;
      const { x, y } = is ? pointOn(is.pts, rnd(), 6 + rnd() * 16) : pointOn(SHORE, rnd(), -8 - rnd() * 22);
      if (bridgeDist(x, y) < BRIDGE_HALF + 25 || streamDist(x, y) < 45) continue;
      add(this.plants, rnd() < 0.7 ? 'reed' : 'weed', x, y, 0.2 + rnd() * 0.45, 'sway');
    }
    // 물고기 (물속), 오리, 잠자리
    for (let i = 0; i < 120; i++) { const p = waterPoint(70, 999); add(this.under, 'fish', p.x, p.y, 0.45 + rnd() * 0.4, 'swim', 22 + rnd() * 34, (0.35 + rnd() * 0.5) * (rnd() < 0.5 ? 1 : -1)); }
    for (let i = 0; i < 16; i++) { const p = waterPoint(120, 999); add(this.above, 'duck', p.x, p.y, 0.7 + rnd() * 0.22, 'paddle', 55 + rnd() * 50, (0.1 + rnd() * 0.08) * (rnd() < 0.5 ? 1 : -1)); }
    for (let i = 0; i < 30; i++) { const p = waterPoint(30, 999); add(this.above, 'dragonfly', p.x, p.y, 0.5 + rnd() * 0.4, 'hover', 30 + rnd() * 40, 0.8 + rnd() * 0.8); }
    this.plants.children.sort((a, b) => a.y - b.y);
    this.under.alpha = 0.8;
  }

  update(time: number, dt: number, field: Float32Array) {
    for (const it of this.items) {
      const target = purityAt(field, it.x, it.y) >= it.threshold ? 1 : 0;
      if (it.shown === target && target === 0) continue;
      it.shown += Math.sign(target - it.shown) * Math.min(Math.abs(target - it.shown), dt * 1.6);
      const s = it.sprite;
      s.visible = it.shown > 0.01;
      if (!s.visible) continue;
      s.alpha = it.shown;
      const k = it.base * (0.55 + 0.45 * it.shown);
      const a = time * it.speed + it.phase;
      if (it.motion === 'sway') s.rotation = Math.sin(time * 1.2 + it.phase) * 0.06;
      else if (it.motion === 'swim' || it.motion === 'paddle') {
        // 물고기와 오리 그림은 위에서 본 모습이고 머리가 아래(+y)를 향한다. 진행 방향으로 돌린다.
        const squash = it.motion === 'swim' ? 0.6 : 0.5;
        s.position.set(it.x + Math.cos(a) * it.radius, it.y + Math.sin(a) * it.radius * squash);
        s.rotation = Math.atan2(Math.cos(a) * squash * it.speed, -Math.sin(a) * it.speed) - Math.PI / 2;
      } else if (it.motion === 'hover') {
        s.position.set(it.x + Math.sin(a) * it.radius, it.y + Math.sin(a * 2.3) * it.radius * 0.4);
        s.rotation = Math.sin(a * 0.7) * 0.8;
      }
      s.scale.set(k);
    }
  }
}
