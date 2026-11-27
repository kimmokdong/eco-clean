// 배달 로봇: 내 옆에 떠 있다가 봉투에서 덜어 받아 가장 가까운 분리수거장으로 날아갔다 온다.
// 에코는 로봇이 분리수거장에 닿을 때 들어온다. 로봇은 내가 주운 것만 나른다. 설계: docs/GROWTH_PLAN.md 8번
// 나르는 양은 능력치(칸/초)가 정한다: 나를 수 있는 몫이 초마다 쌓이고, 로봇은 쌓인 몫만큼만 싣고 떠난다.
// 그래서 수거장이 멀어도 나르는 양은 같다(아주 멀어 왕복이 MAX_SAVE 초를 넘을 때만 줄어든다).
import { Container, Graphics, Sprite } from 'pixi.js';
import { sfx } from './audio';
import type { Camera } from './camera';
import { RECYCLE_SPOTS } from './map/lakeMap';
import type { Player } from './player';
import type { Cargo, Recycle } from './recycle';
import { tex } from './render/textures';
import { Popup } from './tools/fx';

const SPEED = 520; // 날아가는 빠르기(게임 단위/초) [임시]
const BATCH = 5; // 이만큼(초)의 몫이 쌓이면 떠난다
const MAX_SAVE = 12; // 몫은 이만큼(초)까지만 쌓인다
const UNLOAD = 0.4; // 분리수거장에서 내리는 시간(초)
const SIZE = 40; // 게임 안 크기(긴 변). 캐릭터(58)보다 조금 작다
// 내 곁에 떠 있는 자리(캐릭터 기준)
const HOME = [{ x: -32, y: -36 }, { x: 34, y: -60 }, { x: 0, y: -84 }]; // 첫째는 뜰채를 든 손의 반대쪽

interface Bot { view: Container; body: Sprite; x: number; y: number; state: 'home' | 'out' | 'unload' | 'back'; t: number; spot: number; cargo: Cargo | null; phase: number }

export class Robots {
  /** 캐릭터보다 위에 그린다(날아다닌다) */
  readonly container = new Container();
  /** 나르는 양(칸/초) */
  rate = 0;
  private bots: Bot[] = [];
  private saved = 0; // 쌓인 몫(칸)
  private popup = new Popup(); private popT = 9; private popAt = { x: 0, y: 0 };
  private gap = 0; // 다음 로봇이 떠날 수 있을 때까지(초)

  constructor(private player: Player, private recycle: Recycle, private camera: Camera) { this.container.addChild(this.popup); }

  /** 나르던 것을 버리고 모두 곁으로(서버 기록으로 되돌릴 때. 그 몫은 서버가 이미 셌다) */
  reset() { this.saved = 0; for (const b of this.bots) { b.cargo = null; b.state = 'home'; } }

  /** 로봇 대수를 맞춘다. 줄어들 때 나르던 것은 바로 분리수거한 것으로 친다. */
  setCount(n: number) {
    while (this.bots.length > n) {
      const b = this.bots.pop()!;
      if (b.cargo) this.recycle.credit(b.cargo, b.spot);
      b.view.destroy({ children: true });
    }
    while (this.bots.length < n) {
      const k = this.bots.length, view = new Container(), body = new Sprite(tex('robot'));
      body.anchor.set(0.5);
      // 떠 있는 느낌: 발밑의 옅은 그림자
      view.addChild(new Graphics().ellipse(0, SIZE * 0.85, SIZE * 0.36, SIZE * 0.13).fill({ color: 0x1a2a20, alpha: 0.22 }), body);
      this.container.addChildAt(view, 0); // 알림 글자는 늘 로봇 위에
      this.bots.push({ view, body, x: this.player.x + HOME[k].x, y: this.player.y + HOME[k].y, state: 'home', t: 0, spot: 0, cargo: null, phase: k * 2.1 });
    }
    if (!n) this.saved = 0;
  }

  /** onDeposit: 로봇이 분리수거장에 내려놓을 때 불린다(에코 표시 갱신용). */
  update(dt: number, time: number, onDeposit: () => void) {
    this.popT += dt;
    const pp = this.popT / 1.2;
    if ((this.popup.visible = pp < 1)) {
      this.popup.scale.set(1 / this.camera.scale);
      // 로봇은 내가 멀리 있을 때 떠나므로 분리수거장은 대개 화면 밖이다: 그쪽 화면 가장자리에 띄운다
      const v = this.camera.view, k = this.camera.scale;
      const x = Math.max(v.x0 + 110 / k, Math.min(v.x1 - 110 / k, this.popAt.x)), y = Math.max(v.y0 + 190 / k, Math.min(v.y1 - 80 / k, this.popAt.y - 70));
      this.popup.position.set(x, y - (26 * pp) / k);
      this.popup.alpha = pp < 0.75 ? 1 : (1 - pp) / 0.25;
    }
    if (!this.bots.length) return;
    const p = this.player;
    this.saved = Math.min(this.rate * MAX_SAVE, this.saved + this.rate * dt);
    this.gap -= dt;
    // 떠나기: 몫이 한 묶음만큼 쌓였고, 봉투에 든 것이 있고, 내가 직접 비울 수 있는 자리가 아닐 때
    if (this.gap <= 0 && this.saved >= this.rate * BATCH && this.recycle.total > 0 && !this.recycle.near) {
      const b = this.bots.find((x) => x.state === 'home');
      const cargo = b && this.recycle.takeOut(this.saved);
      if (b && cargo) {
        this.saved -= cargo.slots;
        b.cargo = cargo; b.state = 'out';
        b.spot = RECYCLE_SPOTS.reduce((best, c, i) => (Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(RECYCLE_SPOTS[best].x - p.x, RECYCLE_SPOTS[best].y - p.y) ? i : best), 0);
        this.gap = BATCH / this.bots.length;
        onDeposit(); // 봉투가 줄었다
      } else this.gap = 0.3; // 실을 수 있는 것이 없다: 조금 뒤에 다시 본다
    }

    this.bots.forEach((b, k) => {
      const home = { x: p.x + HOME[k].x, y: p.y + HOME[k].y };
      if (b.state === 'home') { // 내 곁을 부드럽게 따라온다
        const f = Math.min(1, dt * 7);
        b.x += (home.x - b.x) * f; b.y += (home.y - b.y) * f;
      } else if (b.state === 'unload') {
        if ((b.t -= dt) <= 0) b.state = 'back';
      } else {
        const spot = RECYCLE_SPOTS[b.spot], to = b.state === 'out' ? { x: spot.x, y: spot.y - 44 } : home;
        const dx = to.x - b.x, dy = to.y - b.y, d = Math.hypot(dx, dy), step = SPEED * dt;
        if (dx) b.body.scale.x = Math.sign(dx) * Math.abs(b.body.scale.x);
        if (d > step) { b.x += (dx / d) * step; b.y += (dy / d) * step; }
        else {
          b.x = to.x; b.y = to.y;
          if (b.state === 'out') { // 분리수거장에 닿았다: 이때 에코가 들어온다
            this.recycle.credit(b.cargo!, b.spot);
            this.popup.show('robot', `+${Math.round(b.cargo!.eco).toLocaleString()}`, tex('robotFull'));
            this.popT = 0; this.popAt = spot;
            sfx.robot();
            b.cargo = null; b.state = 'unload'; b.t = UNLOAD;
            onDeposit();
          } else b.state = 'home';
        }
      }
      const t = tex(b.cargo ? 'robotFull' : 'robot');
      if (b.body.texture !== t) b.body.texture = t;
      const s = SIZE / Math.max(t.width, t.height);
      b.body.scale.set(Math.sign(b.body.scale.x || 1) * s, s);
      b.body.y = Math.sin(time * 3.2 + b.phase) * 2.5; // 둥실둥실
      b.view.position.set(b.x, b.y);
    });
  }
}
