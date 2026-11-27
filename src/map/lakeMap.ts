// 숲속 호수의 지형 원본. 물, 걷는 곳, 슬롯, 프롭 위치는 모두 여기서 나온다.
// 수치는 전부 임시값이다 (docs/MAP_DESIGN.md).
// 2026-11-25: 타원을 버리고 손으로 찍은 점을 잇는 곡선으로 바꿨다. 호수는 허리가 잘록한 땅콩 모양이고 곶과 만이 있다.
// 둘레길도 호안을 일정하게 따라가지 않는 따로 그린 곡선이고, 다리는 섬을 잇는 3개뿐이다.

export const WORLD = { w: 5800, h: 3000 };
// 장식 여백 포함 범위
export const RANGE = { x0: -300, y0: -350, x1: 6100, y1: 3350 };
export const RANGE_W = RANGE.x1 - RANGE.x0;
export const RANGE_H = RANGE.y1 - RANGE.y0;

/** 호수 한가운데(허리). 화면 기준점으로만 쓴다 */
export const LAKE = { cx: 2960, cy: 1480 };
export const TRAIL = { half: 36 };
export const BRIDGE_HALF = 30;
export const STREAM_HALF = 28;
/** 다 키운 사거리(src/growth.ts). 모든 물이 이 안에 들어와야 한다 */
export const REACH = 550;

/** 점을 이은 선. [x, y, x, y, …] */
export type Line = number[];
type Pts = [number, number][];
export interface Spot { x: number; y: number }

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 곡선 ----------
/** 찍은 점을 부드럽게 잇고(캣멀·롬) 길이가 고르게 다시 나눈다 */
function smooth(p: Pts, closed: boolean, step: number): Line {
  const n = p.length, at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  const raw: Line = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      for (const q of [0, 1]) raw.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3));
    }
  }
  if (closed) raw.push(raw[0], raw[1]); else raw.push(...p[n - 1]);
  let len = 0;
  for (let i = 2; i < raw.length; i += 2) len += Math.hypot(raw[i] - raw[i - 2], raw[i + 1] - raw[i - 1]);
  const count = Math.max(1, Math.round(len / step)), out: Line = [];
  for (let i = 2, k = 0, done = 0; i < raw.length; i += 2) {
    const d = Math.hypot(raw[i] - raw[i - 2], raw[i + 1] - raw[i - 1]);
    while (k <= count && (k / count) * len <= done + d + 1e-6) {
      const f = d ? ((k / count) * len - done) / d : 0;
      out.push(raw[i - 2] + (raw[i] - raw[i - 2]) * f, raw[i - 1] + (raw[i + 1] - raw[i - 1]) * f);
      k++;
    }
    done += d;
  }
  if (closed) out.length -= 2; // 처음 점과 같은 끝 점
  return out;
}
/** 닫힌 선의 i 번째 점과 바깥 방향. 선은 시계 방향(화면 기준)이어야 한다 */
function normalAt(l: Line, i: number, reach: number) {
  const n = l.length / 2, q = (i + n - reach) % n, r = (i + reach) % n;
  const dx = l[r * 2] - l[q * 2], dy = l[r * 2 + 1] - l[q * 2 + 1], d = Math.hypot(dx, dy) || 1;
  return { nx: dy / d, ny: -dx / d };
}
/** 닫힌 선을 바깥쪽으로 e(i) 만큼 민 것 */
export function pushOut(l: Line, e: (i: number) => number, reach = 1): Line {
  const out: Line = [];
  for (let i = 0; i < l.length / 2; i++) { const { nx, ny } = normalAt(l, i, reach), k = e(i); out.push(l[i * 2] + nx * k, l[i * 2 + 1] + ny * k); }
  return out;
}
/** 물가가 매끈하지 않게 크고 작은 굴곡을 준다 */
function rough(l: Line, amps: number[], seed: number): Line {
  const n = l.length / 2, rnd = mulberry32(seed);
  const waves = [0.012, 0.023, 0.047, 0.09].map((f, k) => ({ c: Math.max(2, Math.round(n * f * 2)), p: rnd() * 6.28, a: amps[k] }));
  return pushOut(l, (i) => waves.reduce((t, w) => t + w.a * Math.sin((i / n) * 6.2832 * w.c + w.p), 0));
}
/** 닫힌 선 위의 점. u(0~1) = 한 바퀴 가운데 어디, e = 바깥쪽으로 민 거리. nx, ny = 바깥 방향 */
export function pointOn(l: Line, u: number, e = 0) {
  const n = l.length / 2, i = ((Math.floor(u * n) % n) + n) % n, { nx, ny } = normalAt(l, i, 2);
  return { x: l[i * 2] + nx * e, y: l[i * 2 + 1] + ny * e, nx, ny };
}

function segDist(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
}
function lineDist(l: Line, x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) best = Math.min(best, segDist(l[i], l[i + 1], l[i + 2], l[i + 3], x, y));
  return best;
}

// ---------- 거리 지도 ----------
// 물가까지의 거리를 격자에 미리 재 두고 이어 읽는다. 쓰레기 10만 자리를 놓고 물 색을 칠할 때 수십만 번 묻는다.
const CELL = 16, GW = Math.ceil(RANGE_W / CELL) + 1, GH = Math.ceil(RANGE_H / CELL) + 1;
/** 가장 가까운 선까지의 거리를 읽는 함수를 만든다. closed 면 안쪽이 음수다 */
function distField(lines: Line[], closed: boolean) {
  const seg: number[] = [];
  for (const l of lines) for (let i = 0, n = l.length; i < (closed ? n : n - 2); i += 2) seg.push(l[i], l[i + 1], l[(i + 2) % n], l[(i + 3) % n]);
  const near = new Int32Array(GW * GH).fill(-1), best = new Float32Array(GW * GH).fill(1e9);
  const test = (c: number, k: number) => {
    if (k < 0 || k === near[c]) return;
    const d = segDist(seg[k], seg[k + 1], seg[k + 2], seg[k + 3], RANGE.x0 + (c % GW) * CELL, RANGE.y0 + Math.floor(c / GW) * CELL);
    if (d < best[c]) { best[c] = d; near[c] = k; }
  };
  // 선이 지나는 칸 둘레에 그 선을 적고, 이웃이 아는 가장 가까운 선을 물려받으며 네 방향으로 훑는다
  for (let k = 0; k < seg.length; k += 4) {
    const m = Math.ceil(Math.hypot(seg[k + 2] - seg[k], seg[k + 3] - seg[k + 1]) / CELL) + 1;
    for (let j = 0; j <= m; j++) {
      const gx = Math.round((seg[k] + ((seg[k + 2] - seg[k]) * j) / m - RANGE.x0) / CELL), gy = Math.round((seg[k + 1] + ((seg[k + 3] - seg[k + 1]) * j) / m - RANGE.y0) / CELL);
      for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) if (x >= 0 && y >= 0 && x < GW && y < GH) test(y * GW + x, k);
    }
  }
  for (const [dx, dy] of [[1, 1], [-1, -1], [-1, 1], [1, -1]]) {
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = dx > 0 ? i : GW - 1 - i, y = dy > 0 ? j : GH - 1 - j, c = y * GW + x;
      const inX = x - dx >= 0 && x - dx < GW, inY = y - dy >= 0 && y - dy < GH;
      if (inX) test(c, near[c - dx]);
      if (inY) test(c, near[c - dy * GW]);
      if (inX && inY) test(c, near[c - dx - dy * GW]);
      if (inY && x + dx >= 0 && x + dx < GW) test(c, near[c + dx - dy * GW]);
    }
  }
  if (closed) for (let y = 0; y < GH; y++) {
    const wy = RANGE.y0 + y * CELL + 0.001, xs: number[] = [];
    for (let k = 0; k < seg.length; k += 4) if ((seg[k + 1] > wy) !== (seg[k + 3] > wy)) xs.push(seg[k] + ((wy - seg[k + 1]) / (seg[k + 3] - seg[k + 1])) * (seg[k + 2] - seg[k]));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil((xs[k] - RANGE.x0) / CELL)); x < GW && RANGE.x0 + x * CELL <= xs[k + 1]; x++) best[y * GW + x] *= -1;
  }
  return (x: number, y: number) => {
    const fx = Math.max(0, Math.min(GW - 1.001, (x - RANGE.x0) / CELL)), fy = Math.max(0, Math.min(GH - 1.001, (y - RANGE.y0) / CELL));
    const ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, c = iy * GW + ix;
    return (best[c] * (1 - u) + best[c + 1] * u) * (1 - v) + (best[c + GW] * (1 - u) + best[c + GW + 1] * u) * v;
  };
}

// ---------- 지형 ----------
/** 호안선(서쪽 끝에서 시계 방향). 큰 서쪽 물과 작은 동쪽 물이 잘록한 허리로 이어지고, 남쪽에 완만한 곶이 하나 있다 */
export const SHORE: Line = rough(smooth([
  [400, 1820], [450, 1400], [720, 1000], [1180, 740], [1700, 680], [2160, 780], [2560, 990], [2960, 1080], [3360, 930], [3740, 660], [4220, 450], [4760, 440], [5180, 680],
  [5360, 1080], [5310, 1520], [5080, 1830], [4770, 1890], [4560, 1720], [4400, 1490], [4220, 1400], [4050, 1490], [3900, 1680], [3660, 1800], [3360, 1830], [3110, 2020], [2840, 2330], [2360, 2580], [1740, 2660], [1180, 2600],
  [890, 2420], [740, 2260], [540, 2150],
], true, 25), [20, 13, 5, 3], 8);

/** 둘레길. 물가로 붙었다가 숲으로 물러나고, 곶에서는 밑동을 가로지른다 */
export const TRAIL_LINE: Line = smooth([
  [270, 1840], [310, 1340], [540, 900], [900, 690], [1200, 500], [1560, 440], [1960, 560], [2260, 680], [2560, 760], [2880, 890], [3170, 860], [3420, 640], [3640, 420],
  [4040, 270], [4420, 300], [4840, 220], [5240, 400], [5500, 760], [5510, 1160], [5500, 1540], [5300, 1900], [5040, 2050], [4740, 2110], [4460, 2030], [4200, 1880], [3940, 1880], [3660, 1970],
  [3440, 2000], [3270, 2180], [3080, 2400], [2760, 2560], [2420, 2780], [2000, 2860], [1680, 2800], [1300, 2810], [960, 2660], [700, 2460], [480, 2360], [310, 2220],
], true, 25);

/** 섬: 가장자리 선과 중심. size = 중심에서 가장 먼 가장자리 */
export interface Island { cx: number; cy: number; pts: Line; size: number }
function island(p: Pts, seed: number): Island {
  const pts = rough(smooth(p, true, 14), [3, 2, 1.5, 1], seed), n = pts.length / 2;
  let cx = 0, cy = 0, size = 0;
  for (let i = 0; i < n; i++) { cx += pts[i * 2] / n; cy += pts[i * 2 + 1] / n; }
  for (let i = 0; i < n; i++) size = Math.max(size, Math.hypot(pts[i * 2] - cx, pts[i * 2 + 1] - cy));
  return { cx, cy, pts, size };
}
/** 출발 광장. 허리 섬의 한가운데 */
export const PLAZA = { x: 3290, y: 1450 };
/** 0 = 허리의 큰 나무 섬(출발점), 1 = 서쪽 호수의 세모난 섬 */
export const ISLANDS: Island[] = [
  island([[2980, 1420], [3060, 1300], [3220, 1260], [3390, 1300], [3530, 1370], [3550, 1490], [3440, 1590], [3270, 1610], [3090, 1560]], 1),
  island([[1630, 1270], [1750, 1235], [1870, 1310], [1990, 1450], [2140, 1580], [2160, 1690], [2030, 1750], [1760, 1720], [1480, 1750], [1270, 1760], [1170, 1670], [1230, 1540], [1400, 1430], [1530, 1340]], 2),
];
/** 가운데 큰 섬 */
export const ISLAND = ISLANDS[0];

// ---------- 거리 (땅) ----------
/** 호안선까지의 거리. 음수면 호수 안쪽. */
export const lakeEdge = distField([SHORE], true);
/** 둘레길 중심선까지의 거리. 음수면 호수 쪽(안쪽) */
export const trailEdge = distField([TRAIL_LINE], true);
/** 가장 가까운 섬의 가장자리까지의 거리. 음수면 섬 안쪽. */
export const islandEdge = distField(ISLANDS.map((i) => i.pts), true);

/** 다리 3개. 허리 섬의 북쪽·남쪽, 북쪽 곶에서 서쪽 섬으로. 똑바르지 않고 조금씩 휜다 */
const CROSSINGS: Pts[] = [
  [[3230, 1310], [3190, 1190], [3200, 975]],
  [[3320, 1560], [3360, 1690], [3320, 1920]],
  [[1720, 1320], [1660, 1140], [1740, 900], [1700, 620]],
];
/** 다리는 물가까지만: 양 끝에서 널의 두 모서리가 모두 땅에 걸치는 첫 자리까지 잘라 낸다 */
function trim(l: Line): Line {
  const onLand = (x: number, y: number) => lakeEdge(x, y) > 5 || islandEdge(x, y) < -5, n = l.length / 2;
  const solid = (i: number) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = l[b * 2] - l[a * 2], dy = l[b * 2 + 1] - l[a * 2 + 1], d = Math.hypot(dx, dy) || 1, px = (dy / d) * BRIDGE_HALF, py = (-dx / d) * BRIDGE_HALF, x = l[i * 2], y = l[i * 2 + 1];
    return onLand(x, y) && onLand(x + px, y + py) && onLand(x - px, y - py);
  };
  let a = 0, b = n - 1;
  while (a < b && solid(a + 1)) a++;
  while (b > a && solid(b - 1)) b--;
  return l.slice(a * 2, b * 2 + 2);
}
export const BRIDGES: Line[] = CROSSINGS.map((p) => trim(smooth(p, false, 13)));
const tip = (k: number, last: boolean): [number, number] => { const b = BRIDGES[k]; return last ? [b[b.length - 2], b[b.length - 1]] : [b[0], b[1]]; };

/** 흙길: 다리 끝에서 둘레길까지, 곶 끝으로 가는 샛길. 섬 안에는 길을 놓지 않는다 [확정, 2026-11-25] */
export const PATHS: Line[] = ([
  [tip(0, true), [3180, 940], [3170, 860]], [tip(1, true), [3350, 1960], [3440, 2000]], [tip(2, true), [1660, 560], [1700, 470]],
  [[4460, 2030], [4330, 1900], [4280, 1720], [4220, 1520]],
] as Pts[]).map((p) => smooth(p, false, 20));

/** 북동 유입 물길(폭포), 남동 유출 물길. 앞쪽 끝이 호수다 */
export const STREAMS: Line[] = ([
  [[5060, 790], [5270, 600], [5420, 400], [5600, 190], [5700, -80], [5900, -420]],
  [[2700, 2260], [2940, 2440], [3180, 2560], [3440, 2490], [3700, 2620], [3860, 2860], [4160, 3020], [4300, 3420]],
] as Pts[]).map((p) => smooth(p, false, 20));

// ---------- 거리 ----------
export const bridgeDist = distField(BRIDGES, false);
export const streamDist = distField(STREAMS, false);
export const pathDist = distField(PATHS, false);

/** 가장 가까운 육지(호안, 섬, 다리)까지의 거리. 물 위에서만 의미가 있다. */
export function distToLand(x: number, y: number) {
  return Math.min(-lakeEdge(x, y), islandEdge(x, y), bridgeDist(x, y) - BRIDGE_HALF);
}
export function isWater(x: number, y: number, margin = 0) {
  return distToLand(x, y) > margin;
}
/** 걸을 수 있는 곳에서 그 물까지의 거리. 물가까지 걸을 수 있으므로 육지까지의 거리와 같다. */
export const walkDist = distToLand;
/** 섬, 다리, 둘레길, 그리고 둘레길 안쪽의 풀밭(물가와 곶). 물길은 둘레길의 작은 다리로만 건넌다 */
export function isWalkable(x: number, y: number) {
  if (islandEdge(x, y) < 0 || bridgeDist(x, y) < BRIDGE_HALF) return true;
  const t = trailEdge(x, y);
  return Math.abs(t) < TRAIL.half || (t < 0 && lakeEdge(x, y) > 0 && streamDist(x, y) > STREAM_HALF + 4);
}

/** 둘레길이 물길과 만나는 곳: 작은 다리를 놓는다 */
export const FORDS: Line[] = STREAMS.map((s) => {
  let best = 1e9, at = 0;
  for (let i = 0; i < TRAIL_LINE.length; i += 2) { const d = lineDist(s, TRAIL_LINE[i], TRAIL_LINE[i + 1]); if (d < best) { best = d; at = i; } }
  const n = TRAIL_LINE.length, out: Line = [];
  for (let k = -2; k <= 2; k++) out.push(TRAIL_LINE[(at + k * 2 + n) % n], TRAIL_LINE[(at + k * 2 + 1 + n) % n]);
  return out;
});

/**
 * 분리수거장 3곳 [확정 2026-11-24, 자리는 임시]: 북쪽·남서·동쪽의 둘레길 곁. 섬에는 두지 않는다.
 * 걸어서 나르는 일이 생겨야 봉투·신발·로봇을 키울 이유가 있다(docs/GROWTH_PLAN.md 9번). 통은 좌표에서 위쪽으로 서 있다.
 */
export const RECYCLE_SPOTS: Spot[] = [{ x: 2330, y: 800 }, { x: 620, y: 2350 }, { x: 5190, y: 1900 }];

/** 자체 점검: 모든 물이 걷는 곳에서 사거리 안에 있는가. 맵 수치를 고치면 여기서 걸린다. */
export function checkReach() {
  let worst = 0;
  for (let y = 0; y < WORLD.h; y += 25) for (let x = 0; x < WORLD.w; x += 25) if (lakeEdge(x, y) < 0) worst = Math.max(worst, walkDist(x, y));
  console.assert(worst <= REACH, `사거리 ${REACH} 밖의 물이 있음: 최대 ${worst.toFixed(0)}`);
  for (const b of BRIDGES) console.assert(islandEdge(b[0], b[1]) < 0 || lakeEdge(b[0], b[1]) > 0, '다리 끝이 땅에 닿지 않음', b[0], b[1]);
  return worst;
}
