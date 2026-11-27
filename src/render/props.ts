import { Container, Sprite } from 'pixi.js';
import type { Prop } from '../map/props';
import { tex } from './textures';

const STIFF = new Set(['rock1', 'rock2', 'rock3', 'bench', 'sign', 'fence', 'mushroom']);

/** 육상 프롭. props 는 y 순으로 정렬되어 있어 아래쪽 것이 앞에 그려진다. */
export class PropsView {
  readonly container = new Container();
  private sway: { sprite: Sprite; x: number; y: number; amp: number; phase: number }[] = [];

  constructor(props: Prop[]) {
    for (const p of props) {
      const t = tex(p.kind);
      const s = new Sprite(t);
      s.anchor.set(0.5, 0.93); // 밑동이 배치 좌표에 오도록
      s.position.set(p.x, p.y);
      const k = p.size / Math.max(t.width, t.height);
      s.scale.set(p.flip ? -k : k, k);
      this.container.addChild(s);
      // 나무는 크게 천천히, 풀과 꽃은 작게 빨리 흔들린다. 위치에서 위상을 정해 바람이 훑고 지나가는 듯 보이게 한다.
      if (!STIFF.has(p.kind)) this.sway.push({ sprite: s, x: p.x, y: p.y, amp: p.size > 100 ? 0.028 : 0.06, phase: p.x * 0.006 + p.y * 0.004 });
    }
  }

  /** 바람: 밑동을 고정한 채 위쪽만 기울인다. 화면 안에 있는 것만 계산한다. */
  update(time: number, view: { x0: number; y0: number; x1: number; y1: number }, on: boolean) {
    for (const w of this.sway) {
      if (w.x < view.x0 - 200 || w.x > view.x1 + 200 || w.y < view.y0 - 50 || w.y > view.y1 + 350) continue;
      w.sprite.skew.x = on ? (Math.sin(time * 1.1 - w.phase) + 0.5 * Math.sin(time * 2.3 - w.phase * 1.7)) * w.amp : 0;
    }
  }
}
