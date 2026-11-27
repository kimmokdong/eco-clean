// 줄 달린 뜰채. 물 위를 클릭하면 던져서 내리꽂고, 범위 안의 쓰레기를 담아 끌어온다.
// 뜰채는 캐릭터 그림과 따로 떨어진 그림이다. 쉬는 동안에는 캐릭터의 손 위치에 붙여 들고 있는 것처럼 보인다.
// 여기는 연출만 맡는다. 실제 수거(슬롯 겹 깎기)는 내리꽂히는 순간 onImpact 로 바깥에 맡긴다(나중에 서버 응답 자리).
import { Container, Sprite, Texture } from 'pixi.js';
import type { Camera } from '../camera';
import type { Player } from '../player';
import { hasTex, tex } from '../render/textures';
import { Popup, type Haul } from './fx';
import { GOLD_RADIUS } from '../growth';

// 단계별 시간(초) [임시]: 젖히기 → 날아가기 → 꽂혀서 담기 → 끌어오기
const T = { wind: 0.1, fly: 0.22, hold: 0.26, back: 0.26 };
const MAX_FLY = 30; // 한 번에 움직이는 쓰레기 사본 상한 (docs/GAME_DESIGN.md 5번)
const SPLASH = ['splash1', 'splash2', 'splash3', 'splash4'];
const SPLASH_TIME = 0.36;
const HELD = 20; // 손에 들고 있을 때의 그물 테 지름(게임 단위). 범위가 커지면 같이 커진다
const START_RADIUS = 26; // 처음 범위
// 물보라의 크기 단계(0~3): 뜰채의 모습을 따라가고, 황금 뜰채는 한 단계 크게 친다
const RIPPLES = [0, 1, 2, 3], DROPS = [0, 6, 12, 20];
const RIPPLE_TIME = 0.5, DROP_TIME = 0.55, CHEER_TIME = 1.5;

// 범위·건지는 개수·쿨다운은 성장(src/growth.ts)이 정하고 main.ts 가 넘겨준다. T 의 합은 growth.ts 의 NET_ANIM 과 같아야 한다.
const GOLD = 0xffd84a;

type Phase = 'idle' | 'wind' | 'fly' | 'hold' | 'back';

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!, g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(10,40,50,0.6)'); g.addColorStop(1, 'rgba(10,40,50,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return Texture.from(c);
}

export class NetTool {
  readonly container = new Container();
  private phase: Phase = 'idle';
  private t = 0;
  private tx = 0; private ty = 0; private radius = 0; private spin = 0;
  private onImpact: () => Haul | null = () => ({ items: [], score: 0 });
  private cool = 0;
  /** 뜰채가 돌아온 뒤 다시 던질 수 있을 때까지(초) */
  cooldown = 1.2;
  private golden = false;
  private tier = 0; // 뜰채의 모습(0 나무, 1 은빛, 2 수정, 3 별빛)
  private heldSize = HELD;
  private got = 0;
  private texEmpty = tex('netEmpty'); private texOpen = tex('netOpen'); private texFull = tex('netFull');
  private shadow = new Sprite(shadowTexture());
  private rope = new Sprite(Texture.WHITE);
  private splash = new Sprite(tex(SPLASH[0]));
  private net = new Sprite(this.texEmpty);
  private star = new Sprite(tex('star'));
  private pieces: { sprite: Sprite; x: number; y: number; scale: number }[] = [];
  private popup = new Popup();
  private ripples = [0, 1, 2].map(() => new Sprite(tex('splash4')));
  private drops = Array.from({ length: 20 }, () => ({ sprite: new Sprite(tex('splash1')), a: 0, far: 0, up: 0, size: 0 }));
  private burst = 0; // 이번 물보라의 크기 단계
  private cheer = new Popup();
  private cheerStar = new Sprite(tex('star'));
  private cheerT = 9;
  private splashSize = Math.max(tex(SPLASH[3]).width, tex(SPLASH[3]).height);
  private splashT = 9; private starT = 9; private popT = 9;

  /** lite = 친구의 뜰채: 글자와 별 반짝임을 빼고, 다시 던지는 것은 막지 않는다 */
  constructor(private player: Player, private camera: Pick<Camera, 'kick' | 'scale'>, private lite = false) {
    if (lite) this.cooldown = 0;
    this.rope.anchor.set(0, 0.5); this.rope.tint = 0xd9c49a;
    for (const s of [this.shadow, this.splash, this.net, this.star, this.cheerStar, ...this.ripples, ...this.drops.map((d) => d.sprite)]) s.anchor.set(0.5);
    this.container.addChild(this.shadow, ...this.ripples, this.splash, this.rope, this.cheerStar, this.net);
    for (let i = 0; i < (lite ? 6 : MAX_FLY); i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5); sprite.visible = false;
      this.pieces.push({ sprite, x: 0, y: 0, scale: 1 });
      this.container.addChild(sprite);
    }
    this.container.addChild(...this.drops.map((d) => d.sprite), this.star, this.popup, this.cheer);
    for (const c of this.container.children) c.visible = false;
    this.net.visible = true;
  }

  /** 성장에 맞춰 뜰채의 모습과 손에 든 크기를 바꾼다. 그림이 없으면 나무 뜰채로 둔다 */
  setLook(tier: number, radius: number) {
    this.tier = tier;
    this.heldSize = HELD * (radius / START_RADIUS) ** 0.6;
    const pick = (name: string) => tex(tier && hasTex(name + (tier + 1)) ? name + (tier + 1) : name);
    this.texEmpty = pick('netEmpty'); this.texOpen = pick('netOpen'); this.texFull = pick('netFull');
  }

  /** 능력을 키운 순간: 캐릭터 위에 글자가 뜨고 손에 든 뜰채가 반짝 커진다 */
  celebrate(text: string) { this.cheerT = 0; this.cheer.show('cheer', text, tex('icoGrow')); }

  get busy() { return this.phase !== 'idle' || this.cool > 0; }

  /** 다시 던질 준비가 된 정도(0~1). 던져 놓은 동안은 0, 돌아온 뒤 쿨다운 동안 차오른다. */
  get ready() { return this.phase !== 'idle' ? 0 : this.cooldown ? 1 - this.cool / this.cooldown : 1; }

  /** (tx, ty)로 던진다. 내리꽂히는 순간 onImpact 를 불러 실제로 걷힌 것과 점수를 받는다(null 이면 아직 모르는 것이라 물 위에서 기다린다). golden = 황금 뜰채(금빛으로 날아간다). */
  cast(tx: number, ty: number, radius: number, onImpact: () => Haul | null, golden = false) {
    if (this.busy) return;
    this.gild(golden);
    this.tx = tx; this.ty = ty; this.radius = radius; this.onImpact = onImpact;
    this.player.face = tx < this.player.x ? -1 : 1;
    this.player.pose = 'wind';
    this.phase = 'wind'; this.t = 0;
  }

  /** 황금 뜰채인지(던진 뒤에 알게 되기도 한다) */
  /** 물보라 크기: 황금 뜰채는 더 넓게 친다(서버가 판정하는 넓이와 같다) */
  private get r() { return this.golden ? this.radius * GOLD_RADIUS : this.radius; }
  gild(golden: boolean) { this.golden = golden; this.net.tint = golden ? GOLD : 0xffffff; }

  // 그림에서 그물 테는 위쪽, 손잡이는 아래쪽이다. 테의 지름 = 그림 너비.
  private useNet(t: Texture, withHandle: boolean) {
    this.net.texture = t;
    this.net.anchor.set(0.5, withHandle ? Math.min(0.5, t.width / 2 / t.height) : 0.5);
    return (this.radius * 2) / t.width;
  }

  /** 손에 든 모습. 손잡이 끝을 쥐고, w(0~1)만큼 어깨 뒤로 들어 올린다(던지려고 젖히는 동작). */
  private held(w: number) {
    const p = this.player, hand = p.hand, t = this.texEmpty;
    this.net.texture = t;
    this.net.anchor.set(0.5, 0.93);
    const c = this.cheerT / CHEER_TIME; // 키운 순간에는 크게 튀었다가 돌아온다
    this.net.scale.set((this.heldSize / t.width) * (c < 1 ? 1 + 0.9 * Math.exp(-c * 7) : 1));
    this.net.rotation = p.face * (0.45 - 1.15 * w);
    this.net.position.set(hand.x + (p.x - p.face * 14 - hand.x) * w, hand.y + 6 + (p.y - 40 - hand.y - 6) * w);
  }

  private impact() {
    const haul = this.onImpact();
    if (!haul) return false;
    const { items, score, need, grade = 0 } = haul;
    this.got = items.length;
    items.slice(0, this.pieces.length).forEach((it, i) => {
      const p = this.pieces[i];
      p.sprite.texture = it.tex; p.sprite.rotation = it.rot; p.sprite.tint = it.tint; p.sprite.visible = true; p.sprite.alpha = 1;
      p.x = it.x; p.y = it.y; p.scale = it.scale;
    });
    this.splashT = 0;
    this.splash.position.set(this.tx, this.ty);
    this.splash.rotation = Math.random() * 6.28;
    // 많이 건질수록, 무거운 것을 건질수록 세게 흔든다
    this.camera.kick(2 + Math.min(7, this.got * 0.7) + grade * 1.2 + (this.golden ? 9 : 0)); // 황금 뜰채는 쾅 하고 크게 흔든다
    // 물보라: 단계가 오를수록 물결이 겹치고 물방울이 튄다. 황금 뜰채는 금빛
    this.burst = Math.min(3, this.tier + (this.golden ? 1 : 0));
    for (const r of this.ripples) { r.position.set(this.tx, this.ty); r.rotation = Math.random() * 6.28; r.tint = this.golden ? GOLD : 0xffffff; }
    this.drops.forEach((d, i) => {
      d.a = ((i + Math.random()) / DROPS[this.burst]) * 6.28; d.far = 1.1 + Math.random() * 0.9; d.up = 0.5 + Math.random() * 0.8; d.size = 0.2 + Math.random() * 0.22;
      d.sprite.tint = this.golden ? GOLD : 0xffffff;
    });
    if (this.lite) return true;
    if (!this.got) { // 못 건진 까닭을 알려 준다(너무 무거움)
      if (need) { this.popT = 0; this.popup.show('heavy', `힘 ${need}등급이 필요해요`, tex('icoWeight')); this.popup.position.set(this.tx, this.ty); }
      return true;
    }
    if (this.golden) this.popup.show('gold', `황금 뜰채! 세 배로 건졌어요 +${score}`, tex('star')); else this.popup.show('pick', `+${score}`, items[0].tex);
    this.starT = 0; this.star.position.set(this.tx, this.ty); this.star.rotation = Math.random() * 6.28;
    this.popT = 0; this.popup.position.set(this.tx, this.ty);
    return true;
  }

  update(dt: number) {
    this.effects(dt);
    if (this.phase === 'idle' || this.phase === 'wind') this.held(this.phase === 'wind' ? Math.min(1, (this.t + dt) / T.wind) : 0);
    if (this.phase === 'idle') { this.cool = Math.max(0, this.cool - dt); return; }
    this.t += dt;
    const hand = this.player.hand, net = this.net;
    let nx = this.tx, ny = this.ty;

    if (this.phase === 'wind' && this.t >= T.wind) {
      this.phase = 'fly'; this.t = 0; this.spin = Math.random() < 0.5 ? -1 : 1;
      this.player.pose = 'throw';
      this.rope.visible = this.shadow.visible = true;
    }
    if (this.phase === 'fly') {
      const p = Math.min(1, this.t / T.fly), e = 1 - (1 - p) ** 2; // 처음에 빠르고 끝에 느려진다
      const dx = this.tx - hand.x, dy = this.ty - hand.y, lift = Math.sin(Math.PI * p) * Math.max(20, Math.min(80, Math.hypot(dx, dy) * 0.25));
      nx = hand.x + dx * e; ny = hand.y + dy * e;
      // 손에 든 크기에서 시작해 날아가며 커진다
      const small = this.heldSize / this.texEmpty.width, k = small + (this.useNet(this.texEmpty, true) * 0.8 - small) * p;
      net.scale.set(k * (1 + lift / 250));
      net.rotation = Math.atan2(dy, dx) + Math.PI / 2 + this.spin * (1 - p) * 2.6; // 빙글 돌며 날아가다 테가 앞을 향한다
      net.position.set(nx, ny - lift);
      this.shadow.position.set(nx, ny + 3);
      this.shadow.scale.set((k * this.texEmpty.width * 1.3) / 64);
      this.shadow.alpha = 0.5 * (1 - lift / 160);
      if (p >= 1 && this.impact()) { this.phase = 'hold'; this.t = 0; this.shadow.visible = false; }
    }
    if (this.phase === 'hold') {
      const p = Math.min(1, this.t / T.hold);
      // 꽂히는 순간 크게 벌어졌다가 출렁이며 제자리로
      net.scale.set(this.useNet(this.texOpen, false) * 1.08 * (1 + 0.4 * Math.exp(-p * 7) * Math.cos(p * 16)));
      net.rotation = 0;
      net.position.set(this.tx, this.ty);
      for (let i = 0; i < Math.min(this.got, this.pieces.length); i++) {
        const c = this.pieces[i], s = c.sprite;
        if (p < 0.3) { // 건져진 것이 톡 튀어 오르고
          s.position.set(c.x, c.y - Math.sin((p / 0.3) * Math.PI) * 6);
          s.scale.set(c.scale * (1 + 0.5 * Math.sin((p / 0.3) * Math.PI)));
        } else { // 그물 한가운데로 빨려 든다
          const q = ((p - 0.3) / 0.7) ** 2;
          s.position.set(c.x + (this.tx - c.x) * q, c.y + (this.ty - c.y) * q);
          s.scale.set(c.scale * (1 - 0.45 * q));
          s.rotation += dt * 9;
        }
      }
      if (p >= 1) {
        this.phase = 'back'; this.t = 0;
        for (const c of this.pieces) c.sprite.visible = false;
      }
    }
    if (this.phase === 'back') {
      const p = Math.min(1, this.t / T.back), e = p * p; // 줄을 홱 당기듯 점점 빨라진다
      const dx = hand.x - this.tx, dy = hand.y - this.ty, lift = Math.sin(Math.PI * p) * 22;
      nx = this.tx + dx * e; ny = this.ty + dy * e;
      const full = this.got ? this.texFull : this.texEmpty, small = this.heldSize / full.width;
      net.scale.set(small + (this.useNet(full, true) * 0.8 - small) * (1 - e));
      net.rotation = Math.atan2(dy, dx) - Math.PI / 2; // 손잡이가 앞장서 끌려온다
      net.position.set(nx, ny - lift);
      if (p >= 1) {
        this.phase = 'idle'; this.cool = this.cooldown;
        this.net.tint = 0xffffff;
        this.rope.visible = false;
        this.player.pose = 'rest';
        this.held(0);
        if (this.got) this.player.bump();
        return;
      }
    }
    if (this.rope.visible) {
      const dx = net.x - hand.x, dy = net.y - hand.y;
      this.rope.position.set(hand.x, hand.y);
      this.rope.rotation = Math.atan2(dy, dx);
      this.rope.width = Math.hypot(dx, dy); this.rope.height = 1.4;
    }
  }

  /** 단계와 따로 흘러가는 연출: 물보라, 반짝임, 점수 */
  private effects(dt: number) {
    this.splashT += dt; this.starT += dt; this.popT += dt;
    const sp = this.splashT / SPLASH_TIME;
    if ((this.splash.visible = sp < 1)) {
      const t = tex(SPLASH[Math.min(3, Math.floor(sp * 4))]);
      this.splash.texture = t;
      // 네 컷은 같은 비율로 줄여 둔 그림이라, 가장 큰 마지막 컷을 기준으로 한 배율을 모두에 쓴다(컷 자체가 점점 커진다)
      this.splash.scale.set((this.r * 3.4) / this.splashSize);
      this.splash.alpha = sp < 0.7 ? 1 : (1 - sp) / 0.3;
    }
    const st = this.starT / 0.16;
    if ((this.star.visible = st < 1)) {
      this.star.scale.set((this.r * (1.2 + 1.4 * st)) / Math.max(this.star.texture.width, this.star.texture.height));
      this.star.alpha = 1 - st * st;
    }
    this.ripples.forEach((r, i) => {
      const p = (this.splashT - 0.08 - i * 0.13) / RIPPLE_TIME;
      if (!(r.visible = i < RIPPLES[this.burst] && p > 0 && p < 1)) return;
      r.scale.set((this.r * (2.4 + (2.2 + 0.8 * i) * (1 - (1 - p) ** 2))) / this.splashSize);
      r.alpha = 0.9 * (1 - p);
    });
    const dp = this.splashT / DROP_TIME;
    this.drops.forEach((d, i) => {
      if (!(d.sprite.visible = i < DROPS[this.burst] && dp < 1)) return;
      const far = this.r * (0.4 + d.far * dp), lift = this.r * d.up * Math.sin(Math.PI * dp);
      d.sprite.position.set(this.tx + Math.cos(d.a) * far, this.ty + Math.sin(d.a) * far - lift);
      d.sprite.scale.set((this.r * d.size * (1 - 0.4 * dp)) / Math.max(d.sprite.texture.width, d.sprite.texture.height));
      d.sprite.alpha = dp < 0.7 ? 1 : (1 - dp) / 0.3;
    });
    this.cheerT += dt;
    const c = this.cheerT / CHEER_TIME;
    if ((this.cheer.visible = this.cheerStar.visible = c < 1)) {
      const p = this.player, hand = p.hand;
      this.cheer.scale.set((0.9 / this.camera.scale) * (1 + 0.5 * Math.exp(-c * 12)));
      this.cheer.position.set(p.x, p.y - 62 - this.heldSize - (26 * (1 - (1 - c) ** 2)) / this.camera.scale);
      this.cheer.alpha = c < 0.75 ? 1 : (1 - c) / 0.25;
      this.cheerStar.position.set(hand.x + p.face * 5, hand.y - 8);
      this.cheerStar.rotation = c * 3;
      this.cheerStar.scale.set((this.heldSize * 2.6 * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, c * 2)))) / Math.max(this.cheerStar.texture.width, this.cheerStar.texture.height));
      this.cheerStar.alpha = Math.max(0, 1 - c * 1.6);
    }
    const pp = this.popT / 0.85;
    if ((this.popup.visible = pp < 1)) {
      // 화면에서 늘 비슷한 크기로 보이게 하고, 뜨는 순간 크게 튀었다 줄어든다
      this.popup.scale.set((1.1 / this.camera.scale) * (1 + 0.6 * Math.exp(-pp * 14)));
      this.popup.y = this.ty - this.r * 0.6 - (34 * (1 - (1 - pp) ** 2)) / this.camera.scale;
      this.popup.alpha = pp < 0.7 ? 1 : (1 - pp) / 0.3;
    }
  }
}
