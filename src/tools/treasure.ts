// 숨은 보물을 찾았을 때의 연출: 물에서 솟아올라 반짝이며 이름과 에코를 보여 준 뒤, 왼쪽 위 에코 표시로 날아간다.
// 에코와 기록은 찾은 순간 main.ts 가 이미 올렸다. 여기는 보여 주기만 한다. 설계: docs/GROWTH_PLAN.md 6번
import { Container, Graphics, Sprite } from 'pixi.js';
import type { Camera } from '../camera';
import { TREASURES } from '../growth';
import { tex } from '../render/textures';
import { Popup } from './fx';

// 단계별 시간(초) [임시]: 솟아오르기 → 보여 주기 → 에코 표시로 날아가기
const T = { rise: 0.35, show: 0.95, fly: 0.45 };
const TOTAL = T.rise + T.show + T.fly;
const POOL = 5; // 한꺼번에 보이는 보물 수. 넘치면 가장 오래된 것을 다시 쓴다
const GAP = T.rise + T.show; // 한 번에 여러 개를 찾으면 글자가 겹치지 않게 차례로 떠오른다
const SIZE = 64; // 화면에서의 크기(px)

interface Found { view: Container; glow: Graphics; body: Sprite; label: Popup; t: number; x: number; y: number; big: boolean; landed: boolean }

export class TreasureFx {
  readonly container = new Container();
  private pool: Found[] = [];
  private nextAt = 0; // 앞서 찾은 것이 떠오른 뒤 다음 것까지 남은 시간

  /** onLand: 에코 표시에 닿을 때 불린다. target: 에코 표시의 화면 자리 */
  constructor(private camera: Camera, private onLand: () => void, private target: () => { x: number; y: number }) {
    for (let i = 0; i < POOL; i++) {
      const view = new Container(), glow = new Graphics(), body = new Sprite(), label = new Popup();
      body.anchor.set(0.5);
      for (let k = 0; k < 12; k++) { // 사방으로 뻗는 햇살
        const a = (k * Math.PI) / 6, r = SIZE * 1.35;
        glow.poly([0, 0, Math.cos(a - 0.13) * r, Math.sin(a - 0.13) * r, Math.cos(a + 0.13) * r, Math.sin(a + 0.13) * r]).fill({ color: 0xfff0a8, alpha: k % 2 ? 0.45 : 0.85 });
      }
      label.visible = true; label.y = SIZE * 0.92; label.scale.set(0.8);
      view.addChild(glow, body, label);
      view.visible = false;
      this.container.addChild(view);
      this.pool.push({ view, glow, body, label, t: TOTAL, x: 0, y: 0, big: false, landed: true });
    }
  }

  /** (x, y)에서 kind 번 보물이 나왔다 */
  show(kind: number, x: number, y: number) {
    const tr = TREASURES[kind], f = this.pool.reduce((a, b) => (b.t > a.t ? b : a)), t = tex(tr.id);
    f.body.texture = t;
    f.body.scale.set(SIZE / Math.max(t.width, t.height));
    f.label.show('gem', `${tr.label} +${tr.value}`, tex('icoEco'));
    f.t = -this.nextAt; f.x = x; f.y = y; f.landed = false;
    f.big = tr.value >= 100; // 귀한 보물은 더 크게 축하한다
    f.view.visible = false;
    this.nextAt += GAP;
  }

  update(dt: number) {
    this.nextAt = Math.max(0, this.nextAt - dt);
    for (const f of this.pool) {
      if (f.t >= TOTAL) continue;
      const before = f.t;
      f.t += dt;
      if (f.t < 0) continue;
      if (before <= 0) this.camera.kick(f.big ? 9 : 4);
      const k = (f.big ? 1.35 : 1) / this.camera.scale; // 확대와 상관없이 화면에서 같은 크기
      if (f.t >= TOTAL) {
        f.view.visible = false;
        if (!f.landed) { f.landed = true; this.onLand(); }
        continue;
      }
      f.view.visible = true;
      const up = 95 / this.camera.scale, rise = Math.min(1, f.t / T.rise), r = 1 - (1 - rise) ** 3;
      let x = f.x, y = f.y - up * r, s = 0.3 + 0.7 * r + 0.25 * Math.sin(Math.PI * rise);
      const fly = Math.max(0, (f.t - T.rise - T.show) / T.fly);
      if (fly > 0) { // 에코 표시로 빨려 들어간다
        const to = this.camera.toWorld(this.target().x, this.target().y), e = fly * fly;
        x += (to.x - x) * e; y += (to.y - y) * e; s *= 1 - 0.6 * e;
      } else if (rise >= 1) y += (Math.sin(f.t * 5) * 3) / this.camera.scale; // 떠 있는 동안 둥실
      f.view.position.set(x, y);
      f.view.scale.set(k * s);
      f.label.alpha = 1 - Math.min(1, fly * 4);
      f.glow.rotation = f.t * 0.5;
      f.glow.scale.set(1 + 0.08 * Math.sin(f.t * 9));
      f.glow.alpha = 0.85 * (1 - fly);
    }
  }
}
