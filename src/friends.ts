// 함께 하는 친구들: 모자, 이름표, 걷기, 뜰채 던지기, 로봇 한 대. 위치는 초당 10번쯤 오고 그 사이는 부드럽게 잇는다.
import { Container, Sprite } from 'pixi.js';
import type { Camera } from './camera';
import { Player } from './player';
import type { HaulMsg, Other } from './protocol';
import { tex } from './render/textures';
import type { Caught } from './tools/fx';
import { NetTool } from './tools/net';

const ROBOT = 34; // 친구 로봇의 크기. 여러 대라도 한 대만 보인다
const FLY = 5; // 친구가 건질 때 날아가는 쓰레기 사본

interface Friend { o: Other; p: Player; net: NetTool; robot: Sprite; tx: number; ty: number; f: number; land: (() => void) | null }

export class Friends {
  /** 내 캐릭터 아래에 그린다 */
  readonly container = new Container();
  /** 뜰채와 물보라: 내 뜰채 아래에 그린다 */
  readonly nets = new Container();
  private all = new Map<number, Friend>();

  constructor(private camera: Camera) {}

  get list(): Iterable<{ o: Other; p: Player }> { return this.all.values(); }

  reset(others: Other[]) {
    for (const id of [...this.all.keys()]) this.remove(id);
    for (const o of others) this.add(o);
  }
  add(o: Other) {
    this.remove(o.id);
    const p = new Player(), camera = this.camera;
    const net = new NetTool(p, { kick() {}, get scale() { return camera.scale; } }, true), robot = new Sprite(tex('robot'));
    p.place(o.x, o.y); p.setName(o.name, 0xffffff);
    robot.anchor.set(0.5); robot.scale.set(ROBOT / Math.max(robot.texture.width, robot.texture.height));
    this.all.set(o.id, { o, p, net, robot, tx: o.x, ty: o.y, f: 1, land: null });
    this.container.addChild(p.container, robot); this.nets.addChild(net.container);
    this.look(o.id, o);
  }
  remove(id: number) {
    const f = this.all.get(id);
    if (!f) return;
    f.land?.();
    this.all.delete(id);
    for (const c of [f.p.container, f.robot, f.net.container]) c.destroy({ children: true });
  }
  move(id: number, x: number, y: number, face: number) {
    const f = this.all.get(id);
    if (f) { f.tx = x; f.ty = y; f.f = face; }
  }
  /** 친구가 이름을 고쳤다 */
  rename(id: number, name: string) { const f = this.all.get(id); if (f) { f.o.name = name; f.p.setName(name, 0xffffff); } }
  look(id: number, l: { hat: string; tier: number; radius: number; robots: number }) {
    const f = this.all.get(id);
    if (!f) return;
    Object.assign(f.o, { hat: l.hat, tier: l.tier, radius: l.radius, robots: l.robots });
    f.p.setHat(l.hat); f.net.setLook(l.tier, l.radius);
  }

  /** 친구가 던졌다. land = 꽂히는 순간 호수에서 걷어 내고 날려 보낼 모습을 준다. 보이지 않거나 아직 앞의 것이 날아가는 중이면 바로 걷는다 */
  cast(m: HaulMsg, show: boolean, land: () => Caught[]) {
    const f = this.all.get(m.id);
    if (!f || !show || !this.seen(f, m.x, m.y) || f.net.busy) { land(); return; }
    let done = false;
    const once = () => { if (done) return []; done = true; f.land = null; return land(); };
    f.land = () => { once(); };
    f.net.cast(m.x, m.y, m.r, () => { const items = once().slice(0, FLY); return { items, score: items.length }; }, m.gold);
  }
  private seen(f: Friend, x: number, y: number) {
    const v = this.camera.view, pad = 120, inside = (px: number, py: number) => px > v.x0 - pad && px < v.x1 + pad && py > v.y0 - pad && py < v.y1 + pad;
    return inside(f.p.x, f.p.y) || inside(x, y);
  }

  update(dt: number, time: number) {
    for (const f of this.all.values()) {
      f.p.glide(dt, f.tx, f.ty, f.f);
      f.net.update(dt);
      const on = this.seen(f, f.p.x, f.p.y);
      f.p.container.visible = on; f.net.container.visible = on || f.net.busy;
      if ((f.robot.visible = on && f.o.robots > 0)) f.robot.position.set(f.p.x - f.p.face * 32, f.p.y - 40 + Math.sin(time * 3 + f.o.id) * 2.5);
    }
  }
}
