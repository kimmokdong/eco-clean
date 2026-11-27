// 육상 프롭(나무, 바위, 꽃 등)의 배치 데이터. 시드가 같으면 항상 같은 숲이 나온다.
import { ISLAND, ISLANDS, PLAZA, RANGE, RECYCLE_SPOTS, SHORE, STREAMS, TRAIL, TRAIL_LINE, bridgeDist, distToLand, islandEdge, lakeEdge, mulberry32, pathDist, pointOn, streamDist, trailEdge } from './lakeMap';

/** 종류별 크기(게임 단위, 긴 변) */
export const PROP_SIZE: Record<string, number> = {
  tree1: 190, tree2: 200, tree3: 140, pine: 215, cherry: 180, bigtree: 330,
  rock1: 70, rock2: 50, rock3: 38,
  flowerY: 46, flowerW: 46, flowerP: 50, grass: 40, fern: 48,
  bench: 70, sign: 64, fence: 80, mushroom: 30,
};

export interface Prop { kind: string; x: number; y: number; size: number; flip: boolean }

const TREES = ['tree1', 'tree1', 'tree1', 'tree2', 'tree2', 'tree2', 'tree3', 'tree3', 'pine', 'pine', 'cherry'];
const LOW = ['flowerY', 'flowerW', 'flowerP', 'grass', 'grass', 'fern', 'rock3', 'mushroom'];

export function generateProps(seed = 3): Prop[] {
  const rnd = mulberry32(seed);
  const props: Prop[] = [];
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)];
  // 분리수거장 자리와 그 아래쪽(나무 수관이 위로 뻗어 통을 가리는 곳)은 비운다
  const blocked = (x: number, y: number) => RECYCLE_SPOTS.some((c) => Math.abs(x - c.x) < 125 && y - c.y > -60 && y - c.y < 200);
  const add = (kind: string, x: number, y: number, scale = 0.85 + rnd() * 0.3) => {
    if (!blocked(x, y)) props.push({ kind, x, y, size: PROP_SIZE[kind] * scale, flip: rnd() < 0.5 });
  };
  // 자리마다 부드럽게 바뀌는 값(0~1): 숲이 빽빽한 곳과 트인 곳, 꽃이 모인 곳을 가른다
  const patch = (x: number, y: number) => 0.5 + 0.25 * Math.sin(x * 0.0031 + y * 0.0017 + 1) + 0.25 * Math.sin(y * 0.0043 - x * 0.0023 + 4) * Math.sin(x * 0.0019 + 2);
  /** 바깥쪽이 화면 아래를 향하는 정도(0~1). 그런 자리의 나무는 수관이 위로 뻗어 길이나 물을 가린다 */
  const south = (edge: (x: number, y: number) => number, x: number, y: number) => Math.max(0, Math.min(1, (edge(x, y + 12) - edge(x, y - 12)) / 24));
  const water = (x: number, y: number) => distToLand(x, y) > 0;

  // 숲: 흩뜨린 격자. 둘레길 바깥은 빽빽하고 군데군데 트인 풀밭이 있다
  const step = 86;
  for (let gy = RANGE.y0; gy < RANGE.y1 + 120; gy += step) {
    for (let gx = RANGE.x0 - 40; gx < RANGE.x1 + 40; gx += step) {
      const x = gx + (rnd() - 0.5) * step * 0.9, y = gy + (rnd() - 0.5) * step * 0.9, p = patch(x, y), e = trailEdge(x, y);
      if (rnd() < 0.12 || streamDist(x, y) < 75 + south(streamDist, x, y) * 60) continue;
      if (e > 0) {
        if (e < TRAIL.half + 30 + south(trailEdge, x, y) * 190 || (p < 0.24 && e < 420)) continue;
        add(pick(TREES), x, y);
      } else if (lakeEdge(x, y) > 70 && e < -TRAIL.half - 45 && rnd() < 0.42 && pathDist(x, y) > 70) {
        // 둘레길 안쪽 풀밭과 곶: 물이나 길을 가리지 않는 자리에만 듬성듬성
        if (water(x, y - 60) || water(x, y - 130) || water(x, y - 190) || Math.abs(trailEdge(x, y - 110)) < TRAIL.half + 40) continue;
        add(pick(TREES), x, y, 0.75 + rnd() * 0.2);
      }
    }
  }

  // 낮은 식생: 호안 곁, 둘레길 안팎. 꽃이 모인 곳은 더 촘촘하다
  for (let i = 0; i < 1500; i++) {
    const near = rnd() < 0.35, o = near ? pointOn(SHORE, rnd(), 16 + rnd() * 60) : pointOn(TRAIL_LINE, rnd(), (rnd() < 0.5 ? -1 : 1) * (TRAIL.half + 14 + rnd() * rnd() * 260));
    if (lakeEdge(o.x, o.y) < 14 || Math.abs(trailEdge(o.x, o.y)) < TRAIL.half + 8 || streamDist(o.x, o.y) < 50 || bridgeDist(o.x, o.y) < 50 || pathDist(o.x, o.y) < 34) continue;
    if (rnd() < 0.55 - patch(o.x, o.y) * 0.5) continue;
    add(pick(LOW), o.x, o.y);
  }

  // 호안의 바위: 몇 군데에 모여 있다
  for (let c = 0; c < 34; c++) {
    const u = rnd(), n = 1 + Math.floor(rnd() * 5);
    for (let k = 0; k < n; k++) {
      const o = pointOn(SHORE, u + (rnd() - 0.5) * 0.012, 2 + rnd() * 14);
      if (bridgeDist(o.x, o.y) > 55 && streamDist(o.x, o.y) > 45) add(pick(['rock1', 'rock2', 'rock2', 'rock3']), o.x, o.y);
    }
  }
  // 폭포(북동 유입구) 주변 바위
  const fall = STREAMS[0];
  for (let i = 0; i < 12; i++) {
    const k = 2 + Math.floor(rnd() * 8) * 2, side = (i % 2 ? 1 : -1) * (42 + rnd() * 22), dx = fall[k + 2] - fall[k], dy = fall[k + 3] - fall[k + 1], d = Math.hypot(dx, dy);
    const x = fall[k] - (dy / d) * side, y = fall[k + 1] + (dx / d) * side;
    if (lakeEdge(x, y) > 0) add(pick(['rock1', 'rock1', 'rock2']), x, y);
  }

  // 벤치: 둘레길 안쪽에서 물이 보이는 곳
  for (const u of [0.04, 0.17, 0.29, 0.4, 0.52, 0.63, 0.74, 0.87]) {
    const o = pointOn(TRAIL_LINE, u, -TRAIL.half - 22);
    if (lakeEdge(o.x, o.y) > 25 && streamDist(o.x, o.y) > 70 && pathDist(o.x, o.y) > 50) add('bench', o.x, o.y, 1);
  }

  // 가운데 섬: 상징 나무와 안내판. 길을 피해 서쪽에 둔다.
  add('bigtree', ISLAND.cx - 150, ISLAND.cy + 40, 0.95);
  add('sign', PLAZA.x + 78, PLAZA.y - 34, 1);
  // 서쪽 섬에는 나무 몇 그루(남쪽 물가 가까이는 수관이 길을 가리지 않는 자리)
  for (const [kind, x, y, k] of [['cherry', 1480, 1560, 0.85], ['tree2', 1590, 1700, 0.75], ['tree3', 1620, 1400, 0.75], ['cherry', 1990, 1590, 0.75], ['tree1', 1860, 1700, 0.7], ['pine', 1290, 1620, 0.7]] as const) add(kind, x, y, k);
  // 모든 섬: 가장자리 바위와 안쪽의 꽃·풀. 다리 끝과 광장은 비운다.
  for (const is of ISLANDS) {
    const n = is.pts.length / 2, total = Math.round(n / 3.2);
    for (let i = 0; i < total; i++) {
      const rim = i < total * 0.4, o = pointOn(is.pts, rnd(), rim ? -4 : -30 - rnd() * 120);
      if (islandEdge(o.x, o.y) > -2 || bridgeDist(o.x, o.y) < 50 || pathDist(o.x, o.y) < 34) continue;
      if (Math.hypot(o.x - PLAZA.x, (o.y - PLAZA.y) * 1.5) < 85) continue;
      add(rim ? pick(['rock2', 'rock3', 'rock1']) : pick(LOW), o.x, o.y);
    }
  }
  props.sort((a, b) => a.y - b.y);
  return props;
}
