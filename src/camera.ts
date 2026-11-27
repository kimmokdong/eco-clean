import type { Container } from 'pixi.js';
import { settings } from './settings';
import { RANGE, RANGE_H, RANGE_W, WORLD } from './map/lakeMap';

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
// 전체 보기 대비 플레이 배율. 배율은 두 가지뿐이다: 플레이(확대, 캐릭터를 따라감)와 지도(전체 보기, 고정).
// 자유 확대·축소는 뺐다(2026-11-24): 배율이 바뀔 때마다 쓰레기 구역을 다시 합쳐 프레임이 떨어진다.
export const PLAY_ZOOM = 4;

/**
 * 화면 중앙이 바라보는 월드 좌표(x, y)와 배율을 관리한다.
 * 전체 보기에서는 맵 중앙에 고정되고, 확대하면 대상(내 캐릭터)을 따라간다. 여백 밖은 보여 주지 않는다.
 * 손으로 화면을 끄는 기능은 일부러 없다: 클릭이 드래그로 읽혀 화면이 밀리는 일을 막는다.
 */
export class Camera {
  x = WORLD.w / 2;
  y = WORLD.h / 2;
  scale = 0;
  /** 플레이 영역 전체가 들어오는 배율 */
  fitScale = 1;
  minScale = 1;
  private vw = 1;
  private vh = 1;
  private shake = 0;

  constructor(private world: Container) {}

  get isFit() { return this.scale <= this.minScale * 1.001; }

  resize(vw: number, vh: number) {
    const wasFit = this.isFit;
    this.vw = vw; this.vh = vh;
    this.fitScale = Math.min(vw / WORLD.w, vh / WORLD.h);
    // 아주 넓거나 긴 화면에서도 여백 밖이 보이지 않게 최소 배율을 올린다
    this.minScale = Math.max(this.fitScale, vw / RANGE_W, vh / RANGE_H);
    if (wasFit) this.fit(); else this.play(this.x, this.y);
  }

  fit() {
    this.x = WORLD.w / 2; this.y = WORLD.h / 2;
    this.scale = this.minScale;
    this.apply();
  }

  /** 플레이 시점: (x, y)를 가운데 두고 기본 배율로 확대한다. */
  play(x: number, y: number) {
    this.x = x; this.y = y;
    this.scale = this.fitScale * PLAY_ZOOM;
    this.apply();
  }

  /** 화면을 px 만큼 짧게 흔든다(타격감). */
  kick(px: number) { if (settings.shake) this.shake = Math.max(this.shake, px); }

  /** 매 프레임 부른다. 전체 보기면 맵 중앙, 확대 중이면 (tx, ty)를 화면 중앙에 두도록 부드럽게 따라간다. */
  follow(tx: number, ty: number, dt: number, lead = { x: 0, y: 0 }) {
    const gx = this.isFit ? WORLD.w / 2 : tx + lead.x, gy = this.isFit ? WORLD.h / 2 : ty + lead.y;
    this.shake *= Math.exp(-dt * 16);
    const k = Math.min(1, dt * 8);
    this.x += (gx - this.x) * k; this.y += (gy - this.y) * k;
    this.apply();
  }

  /** 사거리가 화면보다 길 때만: 마우스를 화면 가장자리로 가져가면 사거리 끝이 보일 만큼 화면이 그쪽으로 밀린다 */
  leadFor(sx: number, sy: number, reach: number) {
    const axis = (p: number, size: number) => {
      const f = (p - size / 2) / (size / 2), need = Math.max(0, reach + 40 - size / 2 / this.scale);
      return Math.sign(f) * need * Math.max(0, Math.min(1, (Math.abs(f) - 0.6) / 0.35));
    };
    return { x: axis(sx, this.vw), y: axis(sy, this.vh) };
  }

  toWorld(sx: number, sy: number) {
    return { x: this.x + (sx - this.vw / 2) / this.scale, y: this.y + (sy - this.vh / 2) / this.scale };
  }

  toScreen(x: number, y: number) {
    return { x: (x - this.x) * this.scale + this.vw / 2, y: (y - this.y) * this.scale + this.vh / 2 };
  }

  /** 전체 보기 대비 배율 (1 = 전체 보기) */
  get zoom() { return this.scale / this.fitScale; }

  get view() {
    const hw = this.vw / 2 / this.scale, hh = this.vh / 2 / this.scale;
    return { x0: this.x - hw, y0: this.y - hh, x1: this.x + hw, y1: this.y + hh };
  }

  private apply() {
    const hw = this.vw / 2 / this.scale, hh = this.vh / 2 / this.scale;
    this.x = clamp(this.x, RANGE.x0 + hw, RANGE.x1 - hw);
    this.y = clamp(this.y, RANGE.y0 + hh, RANGE.y1 - hh);
    this.world.scale.set(this.scale);
    const sx = this.shake > 0.3 ? (Math.random() - 0.5) * 2 * this.shake : 0, sy = this.shake > 0.3 ? (Math.random() - 0.5) * 2 * this.shake : 0;
    this.world.position.set(this.vw / 2 - this.x * this.scale + sx, this.vh / 2 - this.y * this.scale + sy);
  }
}
