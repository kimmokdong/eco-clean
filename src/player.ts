// 캐릭터. 육지(섬, 다리, 둘레길)만 걷는다. 걸을 때는 가는 쪽에 맞춰 앞(playerWalk)·옆(playerSide, 왼쪽은 뒤집기)·뒤(playerBack) 4컷을 돌린다.
// 몸 그림은 하나이고 모자를 따로 머리에 얹는다: 몸의 동작을 더 그려도 모자는 다시 그리지 않는다.
// 캐릭터 그림에는 도구를 그려 넣지 않는다. 도구는 따로 떨어진 그림으로 손 위치에 붙이고,
// 쓰는 몸짓(젖히기, 내뻗기)은 그림이 아니라 몸의 기울임으로 만든다. 그래야 어떤 도구에도 같은 캐릭터를 쓴다.
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { PLAZA, REACH, isWalkable } from './map/lakeMap';
import { hasTex, tex } from './render/textures';

const SIZE = 52; // 모자를 뺀 몸의 키(게임 단위)
const FOOT = 0.94; // 발을 축으로 기울인다
// 모자 밑단이 놓이는 높이(몸 위에서부터의 비율)와 크기. 밀짚모자는 몸과 같은 시트라 그대로 얹는다
const HAT = { y: 0.2, scale: 0.78 }, STRAW = { y: 0.165, scale: 1 };
/** 모자가 머리에 얹히는 자리. 시작 화면의 미리보기도 같은 값을 쓴다 */
export const hatFit = (name: string) => (name === 'hatStraw' ? STRAW : HAT);
export const FOOT_AT = FOOT;
// 몸짓별 기울임: 음수 = 뒤로 젖힘, 양수 = 앞으로 내뻗음
const LEAN = { rest: 0, wind: -1, throw: 1 };
export type Pose = keyof typeof LEAN;
type Dir = 'front' | 'side' | 'back';
/** 가는 방향에 맞는 모습. 비스듬히 갈 때는 옆모습을 먼저 쓴다 */
const dirOf = (dx: number, dy: number): Dir => (Math.abs(dy) > Math.abs(dx) * 1.3 ? (dy < 0 ? 'back' : 'front') : 'side');

export class Player {
  readonly container = new Container();
  x = PLAZA.x;
  y = PLAZA.y;
  /** 바라보는 쪽: 1 = 오른쪽, -1 = 왼쪽 */
  face = 1;
  /** 마지막으로 걸어간 방향(라디안). 키보드·터치로 던질 때 이쪽을 먼저 본다 */
  heading = 0;
  /** 도구가 정하는 몸짓 */
  pose: Pose = 'rest';
  /** 이동 속도(게임 단위/초)와 뜰채 사거리. 성장(src/growth.ts)이 정한다 */
  speed = 130;
  reach = REACH;
  private body: Sprite;
  private hat = new Sprite();
  private figure = new Container(); // 몸과 모자. 기울이고 튀는 것은 이 묶음으로 한다
  private ring = new Graphics().circle(0, 0, REACH).stroke({ color: 0xffffff, width: 3, alpha: 0.55 });
  private flashT = 9; // 사거리를 키운 뒤 지난 시간
  private label: Text | null = null;
  private walk = 0;
  private squash = 0;
  private lean = 0;
  private scale: number;
  private stand: number; // 서 있는 몸의 높이(그림 단위). 걷기 컷은 머리 꼭대기를 여기에 맞춘다
  private steps = { front: 'playerWalk', side: 'playerSide', back: 'playerBack' } as Record<Dir, string>;
  private dir: Dir = 'front';
  private hatName = 'hatStraw';

  constructor() {
    const t = tex('player');
    this.body = new Sprite(t);
    this.body.anchor.set(0.5, FOOT); this.hat.anchor.set(0.5, 1);
    this.figure.addChild(this.body, this.hat);
    this.scale = SIZE / Math.max(t.width, t.height);
    this.stand = t.height;
    this.ring.visible = false;
    this.container.addChild(this.ring, this.figure);
    this.container.position.set(this.x, this.y);
  }

  /** name = hats.ts 의 HATS 에 있는 이름 */
  setHat(name: string) {
    const h = hatFit(name);
    this.hatName = name;
    this.hat.texture = tex(name);
    this.hat.y = (h.y - FOOT) * this.stand;
    this.hat.scale.set(h.scale);
  }

  /** 머리 위 이름표 */
  setName(name: string, color: number) {
    this.label?.destroy();
    this.label = new Text({ text: name, resolution: 2, style: { fontFamily: '"Jua", "Malgun Gothic", sans-serif', fontSize: 30, fill: color, stroke: { color: 0x26401c, width: 7, join: 'round' } } });
    this.label.anchor.set(0.5, 1); this.label.scale.set(0.55); this.label.y = -SIZE * 1.32;
    this.container.addChild(this.label);
  }

  /** 그 자리로 옮긴다(저장된 위치에서 이어 하기) */
  place(x: number, y: number) { this.x = x; this.y = y; this.container.position.set(x, y); }

  /** 도구 사거리 원을 보여 줄지 */
  set showReach(v: boolean) { this.ring.visible = v; }

  /** 사거리를 키웠을 때 원이 금빛으로 반짝인다 */
  flashReach() { this.flashT = 0; }

  // 크기를 늘이면 선 굵기도 같이 변해서 다시 그린다(능력을 키울 때만 불린다)
  setReach(r: number) { this.reach = r; this.ring.clear().circle(0, 0, r).stroke({ color: 0xffffff, width: 3, alpha: 0.55 }); }

  /** 도구를 쥔 손의 위치. 몸을 기울이면 손도 따라간다. */
  get hand() { return { x: this.x + this.face * (15 + this.lean * 9), y: this.y - 22 - Math.abs(this.lean) * 4 }; }

  /** 건져 올린 것을 받았을 때 몸이 살짝 눌렸다 펴진다 */
  bump() { this.squash = 1; }

  inReach(x: number, y: number) { return Math.hypot(x - this.x, y - this.y) <= this.reach; }

  /** stick = 조이스틱(길이 0~1). 키보드와 더한다 */
  update(dt: number, keys: Set<string>, stick = { x: 0, y: 0 }) {
    if (this.flashT < 1.2) {
      this.flashT += dt;
      const p = Math.min(1, this.flashT / 1.2);
      this.ring.tint = p < 1 ? 0xffd84a : 0xffffff;
      this.ring.alpha = p < 1 ? 1.8 - 0.8 * p : 1;
      this.ring.scale.set(1 - 0.12 * Math.exp(-p * 7)); // 안에서 밖으로 퍼진다
    }
    let dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + stick.x;
    let dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0) + stick.y;
    const len = Math.hypot(dx, dy), moving = len > 0.15; // 조이스틱을 살짝 건드린 것은 멈춤으로 본다
    if (moving) {
      this.heading = Math.atan2(dy, dx);
      const step = (this.speed * dt * Math.min(1, len)) / len; // 조이스틱을 덜 밀면 천천히
      dx *= step; dy *= step;
      // 막히면 한 축씩만 움직여 가장자리를 따라 미끄러지게 한다
      if (isWalkable(this.x + dx, this.y + dy)) { this.x += dx; this.y += dy; }
      else if (isWalkable(this.x + dx, this.y)) this.x += dx;
      else if (isWalkable(this.x, this.y + dy)) this.y += dy;
      if (dx && this.pose === 'rest') this.face = dx < 0 ? -1 : 1;
      this.dir = dirOf(dx, dy);
      this.container.position.set(this.x, this.y);
    }
    this.animate(dt, moving);
  }

  /** 친구: 서버가 알려 준 자리로 부드럽게 옮겨 간다 */
  glide(dt: number, x: number, y: number, face: number) {
    const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy), k = d > 400 ? 1 : 1 - Math.exp(-dt * 10);
    if (d > 0.1) this.place(this.x + dx * k, this.y + dy * k);
    if (d > 4) this.dir = dirOf(dx, dy);
    if (this.pose === 'rest') this.face = face;
    this.animate(dt, d > 4);
  }

  private animate(dt: number, moving: boolean) {
    if (moving) this.walk += dt * 12;
    // 걷기 컷: 한 바퀴(2π)에 네 컷. 멈추면 그 방향으로 서 있는 그림(앞은 원래 그림, 옆·뒤는 2번 컷)
    const name = this.steps[this.dir];
    const t = moving ? tex(`${name}${(Math.floor(this.walk / (Math.PI / 2)) % 4) + 1}`) : this.dir === 'front' ? tex('player') : tex(`${name}2`);
    // 모자도 가는 쪽 모습으로(뒷모습·옆모습 그림이 없는 모자는 앞모습 그대로)
    const hn = this.dir === 'front' ? this.hatName : `${this.hatName}${this.dir === 'back' ? 'Back' : 'Side'}`, ht = tex(hasTex(hn) ? hn : this.hatName);
    if (this.hat.texture !== ht) this.hat.texture = ht;
    if (this.body.texture !== t) { this.body.texture = t; this.body.anchor.y = (FOOT * this.stand) / t.height; }
    this.figure.y = moving ? -Math.abs(Math.sin(this.walk)) * 1.5 : 0;
    this.lean += (LEAN[this.pose] - this.lean) * Math.min(1, dt * 28);
    this.squash = Math.max(0, this.squash - dt * 6);
    const q = Math.sin(this.squash * Math.PI) * 0.14 - Math.max(0, this.lean) * 0.06; // 내뻗을 때는 몸이 살짝 늘어난다
    this.figure.rotation = this.face * this.lean * 0.24;
    this.figure.scale.set(this.face * this.scale * (1 + q), this.scale * (1 - q));
  }
}
