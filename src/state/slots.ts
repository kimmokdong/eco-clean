// 쓰레기 슬롯(고정 위치 + 겹)과 거기서 계산하는 정화 필드.
// 바뀌는 상태는 layers 배열 하나뿐이다. 나중에 서버가 이 배열을 갖는다.
import { GRADES, RECYCLE_BONUS, TREASURES, TREASURE_CHANCE } from '../growth';
import { PLAZA, RANGE, RANGE_H, RANGE_W, RECYCLE_SPOTS, WORLD, distToLand, mulberry32, walkDist } from '../map/lakeMap';

/**
 * 종류별 이름(label = 화면에 적는 이름), 크기(게임 단위, 긴 변), 같은 등급 안에서의 등장 비중, 들어갈 분리수거통(src/recycle.ts 의 BINS 순서), 무게 등급(0~4).
 * 무게는 종류와 따로다: 재활용품에도 무거운 것이 있다. 배분은 docs/GROWTH_PLAN.md 5.1. 앞의 16개가 1차 그림, 뒤의 16개가 2차 그림이다.
 * 새 종류는 끝에만 덧붙인다: 저장(src/save.ts)이 종류별 개수를 이 순서로 적는다.
 */
export const TRASH_TYPES = [
  { name: 'bottle', label: '페트병', size: 14, weight: 10, bin: 0, grade: 0 },
  { name: 'glass', label: '유리병', size: 13, weight: 7, bin: 2, grade: 1 },
  { name: 'can', label: '캔', size: 10, weight: 10, bin: 1, grade: 0 },
  { name: 'bag', label: '비닐봉지', size: 17, weight: 8, bin: 5, grade: 0 },
  { name: 'cup', label: '종이컵', size: 13, weight: 8, bin: 4, grade: 0 },
  { name: 'foam', label: '배달 용기', size: 22, weight: 4, bin: 0, grade: 0 },
  { name: 'box', label: '종이 상자', size: 23, weight: 4, bin: 3, grade: 1 },
  { name: 'snack', label: '과자 봉지', size: 14, weight: 8, bin: 5, grade: 0 },
  { name: 'tire', label: '타이어', size: 30, weight: 3, bin: 7, grade: 3 },
  { name: 'plank', label: '폐목재', size: 33, weight: 4, bin: 7, grade: 2 },
  { name: 'chair', label: '의자', size: 37, weight: 3, bin: 7, grade: 2 },
  { name: 'drum', label: '드럼통', size: 34, weight: 3, bin: 1, grade: 3 },
  { name: 'jug', label: '플라스틱 통', size: 18, weight: 5, bin: 0, grade: 1 },
  { name: 'shoe', label: '신발', size: 14, weight: 5, bin: 6, grade: 1 },
  { name: 'carton', label: '우유갑', size: 12, weight: 7, bin: 4, grade: 0 },
  { name: 'net', label: '그물 뭉치', size: 25, weight: 2, bin: 6, grade: 1 },
  { name: 'tin', label: '통조림통', size: 10, weight: 8, bin: 1, grade: 0 },
  { name: 'newspaper', label: '신문지 뭉치', size: 16, weight: 6, bin: 3, grade: 0 },
  { name: 'toy', label: '장난감', size: 13, weight: 5, bin: 6, grade: 0 },
  { name: 'jar', label: '유리잼병', size: 12, weight: 6, bin: 2, grade: 1 },
  { name: 'pot', label: '찌그러진 냄비', size: 17, weight: 4, bin: 1, grade: 1 },
  { name: 'umbrella', label: '망가진 우산', size: 24, weight: 3, bin: 6, grade: 1 },
  { name: 'ball', label: '축구공', size: 14, weight: 4, bin: 6, grade: 1 },
  { name: 'plate', label: '깨진 접시', size: 13, weight: 4, bin: 6, grade: 1 },
  { name: 'suitcase', label: '여행 가방', size: 30, weight: 3, bin: 7, grade: 2 },
  { name: 'cooler', label: '큰 생수통', size: 28, weight: 4, bin: 0, grade: 2 },
  { name: 'bicycle', label: '자전거', size: 40, weight: 2, bin: 7, grade: 3 },
  { name: 'cart', label: '쇼핑카트', size: 38, weight: 2, bin: 1, grade: 3 },
  { name: 'tv', label: '텔레비전', size: 32, weight: 2, bin: 7, grade: 3 },
  { name: 'fridge', label: '냉장고', size: 54, weight: 1, bin: 7, grade: 4 },
  { name: 'washer', label: '세탁기', size: 48, weight: 1, bin: 7, grade: 4 },
  { name: 'sofa', label: '소파', size: 56, weight: 1, bin: 7, grade: 4 },
];
/** 등급이 놓이기 시작하는 물의 깊이(걷는 곳에서의 거리). 무거울수록 깊은 물에 있어서 힘과 사거리를 함께 키워야 한다 */
const GRADE_DEPTH = [0, 60, 150, 200, 260];
/** 출발 광장과 분리수거장에서 이 거리 안에는 0등급만 둔다. 처음 온 사람이 힘을 키우지 않고도 건질 것이 있게 */
const EASY_RADIUS = 380;
const easy = (x: number, y: number) => [PLAZA, ...RECYCLE_SPOTS].some((c) => Math.hypot(c.x - x, c.y - y) < EASY_RADIUS);
// 등급별 종류 표: 등장 비중만큼 되풀이해 담아 두고 아무 칸이나 고른다
const BY_GRADE: number[][] = GRADES.map(() => []);
TRASH_TYPES.forEach((t, k) => { for (let c = 0; c < t.weight; c++) BY_GRADE[t.grade].push(k); });

// 한 자리에 쌓이는 최대 개수. 2시간 분량(학급 전체 약 100만 개)을 10만 자리에 담으려면 자리당 평균 10개쯤 쌓여야 한다 (tools/pacing.mjs)
export const MAX_LAYERS = 20;
export const FIELD_CELL = 50;
export const FIELD_W = RANGE_W / FIELD_CELL;
export const FIELD_H = RANGE_H / FIELD_CELL;
const SHORE_MARGIN = 14;

/** BINS(src/recycle.ts)의 앞 여섯(플라스틱·캔과 고철·유리·종이·종이팩·비닐)이 재활용 통이다. 뒤의 둘은 일반 쓰레기, 대형 폐기물·폐가전 */
export const RECYCLE_BINS = 6;
/** 쓰레기 한 개를 분리수거했을 때의 에코: 무게 등급의 값, 재활용 통에 들어가면 덤이 붙는다 */
export const ecoOf = (type: number) => GRADES[TRASH_TYPES[type].grade].value * (TRASH_TYPES[type].bin < RECYCLE_BINS ? 1 + RECYCLE_BONUS : 1);
/** 봉투에서 차지하는 칸 */
export const slotsOf = (type: number) => GRADES[TRASH_TYPES[type].grade].slots;

export interface Slots {
  n: number;
  x: Float32Array; y: Float32Array;
  type: Uint8Array;
  /** 그 자리의 무게 등급. 한 자리에 쌓인 것은 바닥까지 같은 등급이다 */
  grade: Uint8Array;
  rot: Float32Array; scale: Float32Array; shade: Float32Array;
  /** 정화율 미리보기에서 슬롯마다 사라지는 순서를 흩는 값 (0~1) */
  u: Float32Array;
  init: Uint8Array;
  layers: Uint8Array;
}

/**
 * 물 위에 자연스럽게 흩는다: 넓은 얼룩 무늬로 빽빽한 곳과 성긴 곳을 만들고, 일부는 앞서 놓인 것 곁에 붙여 무더기를 만든다.
 * 격자를 쓰지 않으므로 일정한 간격이 보이지 않는다. 같은 개수와 시드면 항상 같은 결과다.
 */
export function generateSlots(target: number, seed = 1): Slots {
  const rnd = mulberry32(seed);
  const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  // 0~1 의 부드러운 얼룩 무늬 (서로 다른 방향의 물결 세 개를 섞는다)
  const patch = (x: number, y: number) =>
    0.5 + 0.2 * Math.sin(x * 0.0061 + y * 0.0027 + ph[0]) + 0.17 * Math.sin(y * 0.0093 - x * 0.0041 + ph[1]) + 0.13 * Math.sin((x + y) * 0.017 + ph[2]) * Math.sin((x - y) * 0.013 + ph[3]);
  const items: Item[] = [];
  for (let guard = 0; items.length < target && guard < target * 60; guard++) {
    let x: number, y: number;
    const near = items.length && rnd() < 0.22 ? items[Math.floor(rnd() * items.length)] : null;
    if (near) {
      // 무더기: 이미 놓인 것 가까이에 붙인다
      const a = rnd() * 6.28, r = 8 + rnd() * rnd() * 70;
      x = near.x + Math.cos(a) * r; y = near.y + Math.sin(a) * r;
    } else {
      x = rnd() * WORLD.w; y = rnd() * WORLD.h;
      if (rnd() > 0.32 + 0.68 * Math.max(0, patch(x, y)) ** 1.6) continue;
    }
    const d = distToLand(x, y);
    if (d <= SHORE_MARGIN) continue;
    // 깊은 곳과 빽빽한 곳일수록 두껍게 쌓인다
    const base = 2 + 12 * Math.min(1, d / 260) ** 1.2 + 6 * patch(x, y) + (rnd() * 2 - 1);
    items.push({ x, y, w: walkDist(x, y), type: 0, grade: 0, init: Math.max(1, Math.min(MAX_LAYERS, Math.round(base))) });
  }
  assignGrades(items, rnd);
  // 놓인 순서 = 쌓인 순서. 나중에 놓인 것이 위에 겹치고, 수거도 위에 놓인 것부터 한다.
  const n = items.length;
  const s: Slots = {
    n, x: Float32Array.from(items, (i) => i.x), y: Float32Array.from(items, (i) => i.y), type: Uint8Array.from(items, (i) => i.type), grade: Uint8Array.from(items, (i) => i.grade),
    rot: new Float32Array(n), scale: new Float32Array(n), shade: new Float32Array(n), u: new Float32Array(n),
    init: Uint8Array.from(items, (i) => i.init), layers: Uint8Array.from(items, (i) => i.init),
  };
  for (let i = 0; i < n; i++) {
    s.rot[i] = rnd() * Math.PI * 2;
    // 대부분 작고 가끔 큰 것 (레퍼런스처럼 크기 차이를 크게). 큰 물건(2등급 이상)은 크기 차이를 좁힌다
    s.scale[i] = 0.9 + rnd() ** 2 * (s.grade[i] >= 2 ? 0.3 : 1.6);
    s.shade[i] = 0.8 + rnd() * 0.2;
    s.u[i] = rnd();
  }
  return s;
}

interface Item { x: number; y: number; w: number; type: number; grade: number; init: number }

/**
 * 자리마다 무게 등급을 정한다. 무거운 등급부터, 그 등급이 놓일 수 있는 깊이의 자리 가운데 얼룩 무늬 값이 높은 곳을 차례로 골라
 * 개수가 GRADES[].share 에 닿을 때까지 채운다. 그래서 무거운 것은 깊은 물에 무더기로 모이고(포인트), 물가와 출발 광장·분리수거장 둘레(easy)는 0등급만 남는다.
 * 걷는 길 어디에서나 처음 힘과 사거리로 건질 것이 있어야 한다.
 */
function assignGrades(items: Item[], rnd: () => number) {
  const total = items.reduce((t, i) => t + i.init, 0);
  for (let g = GRADES.length - 1; g >= 1; g--) {
    const px = rnd() * 6.28, py = rnd() * 6.28;
    // 1등급의 경계는 흩뜨려서 물가를 따라 줄이 보이지 않게 한다
    const cand = items.filter((i) => i.grade === 0 && i.w >= GRADE_DEPTH[g] + (g === 1 ? rnd() * 40 : 0) && !easy(i.x, i.y))
      .map((i) => ({ i, s: Math.sin(i.x * 0.004 + px) * Math.sin(i.y * 0.005 + py) + rnd() * 0.5 }))
      .sort((a, b) => b.s - a.s);
    let left = total * GRADES[g].share;
    for (const c of cand) { if (left <= 0) break; c.i.grade = g; left -= c.i.init; }
  }
  for (const i of items) i.type = BY_GRADE[i.grade][Math.floor(rnd() * BY_GRADE[i.grade].length)];
}

/**
 * 그 자리에 겹이 layer 개 남았을 때 맨 위에 보이는 쓰레기의 종류.
 * 겹 = 그 자리에 쌓인 개수다. 맨 위 것을 걷으면 밑에 깔린 같은 등급의 다른 쓰레기가 드러난다(작아지지 않는다).
 */
export function typeAt(s: Slots, i: number, layer: number) {
  const under = BY_GRADE[s.grade[i]];
  return layer >= s.init[i] ? s.type[i] : under[(i * 7 + layer * 13) % under.length];
}

/** 자리 번호로 정해지는 0~1 값(salt 마다 다른 값). 같은 호수면 보물도 늘 같은 자리에 있다 */
function slotRandom(i: number, salt: number) {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/**
 * 그 자리에 숨은 보물. 없으면 null. layer = 이 겹을 걷어 내면 보물이 나온다(더미의 아래쪽 60% 어딘가).
 * 무작위로 뽑지 않고 자리 번호로 정해서, 새로 고쳐 다시 건져도 보물이 늘지 않고 멀티플레이에서도 모두에게 같다.
 */
export function treasureAt(s: Slots, i: number): { kind: number; layer: number } | null {
  const init = s.init[i];
  if (slotRandom(i, 1) >= TREASURE_CHANCE * init) return null;
  const pool = TREASURES.map((t, k) => ({ k, w: init >= t.deep ? t.weight : 0 }));
  let r = slotRandom(i, 2) * pool.reduce((a, p) => a + p.w, 0);
  const kind = (pool.find((p) => (r -= p.w) < 0) ?? pool[0]).k;
  return { kind, layer: 1 + Math.floor(slotRandom(i, 3) * Math.ceil(init * 0.6)) };
}

/**
 * 수거의 유일한 입구. 원 안에서 위에 놓인 것부터 하나씩, 모두 power 개를 걷어 낸다.
 * 원 안의 맨 위 것을 다 걷고도 수거력이 남으면 그 밑의 것을 이어서 걷는다.
 * maxGrade 보다 무거운 자리는 건지지 못한다. room = 봉투에 남은 칸: 등급마다 차지하는 칸이 달라서, 칸이 남아 있는 동안만 담는다(마지막 하나는 넘칠 수 있다).
 * 바뀐 슬롯 번호와 걷어 낸 개수(hits), 너무 무거워 못 건진 자리 수(heavy)와 그 가운데 가장 가벼운 등급(need)을 돌려준다. 멀티플레이에서는 이 호출이 서버 응답으로 바뀐다.
 */
export function collect(s: Slots, x: number, y: number, radius: number, power: number, maxGrade = GRADES.length, room = Infinity) {
  // shortcut: 전체 탐색(10만 개에 1~2ms). 초당 수백 번 불리게 되면 격자 색인으로 바꾼다.
  let hit: number[] = [], heavy = 0, need = GRADES.length;
  for (let i = s.n - 1; i >= 0; i--) if (s.layers[i] && Math.hypot(s.x[i] - x, s.y[i] - y) <= radius) { if (s.grade[i] <= maxGrade) hit.push(i); else { heavy++; need = Math.min(need, s.grade[i]); } }
  const taken = new Map<number, number>();
  while (power > 0 && room > 0 && hit.length) {
    for (let k = 0; k < hit.length && power > 0 && room > 0; k++, power--) {
      s.layers[hit[k]]--;
      room -= GRADES[s.grade[hit[k]]].slots;
      taken.set(hit[k], (taken.get(hit[k]) ?? 0) + 1);
    }
    hit = hit.filter((i) => s.layers[i] > 0);
  }
  return { hits: [...taken].map(([i, take]) => ({ i, take })), heavy, need };
}

/** 원 안에 남은 양: 건질 수 있는 자리 수와 쌓인 개수, 너무 무거운 자리 수. "이 자리를 몇 번 던져야 깨끗해지나"와 조준 원 표시에 쓴다. */
export function amountIn(s: Slots, x: number, y: number, radius: number, maxGrade = GRADES.length) {
  let spots = 0, pieces = 0, heavy = 0;
  for (let i = 0; i < s.n; i++) if (s.layers[i] && Math.hypot(s.x[i] - x, s.y[i] - y) <= radius) {
    if (s.grade[i] <= maxGrade) { spots++; pieces += s.layers[i]; } else heavy++;
  }
  return { spots, pieces, heavy };
}

/**
 * 디버그 미리보기: 전체 정화율 p(0~1)에 가깝게 모든 슬롯의 겹을 다시 정한다.
 * 슬롯마다 줄어들기 시작하는 시점을 흩어서, 실제 플레이처럼 스프라이트 수가 꾸준히 줄게 한다.
 */
export function setGlobalPurity(s: Slots, p: number) {
  const w = 0.3;
  for (let i = 0; i < s.n; i++) {
    const frac = Math.max(0, Math.min(1, 1 - (p - s.u[i] * (1 - w)) / w));
    s.layers[i] = p <= 0 ? s.init[i] : Math.ceil(s.init[i] * frac - 1e-6);
  }
}

/** 자리 배치가 같은지 견주는 표식. 게임과 서버가 각자 만들므로 다르면 같이 할 수 없다 */
export function slotsKey(s: Slots) {
  let h = 0x811c9dc5;
  for (const a of [s.init, s.grade, s.type]) for (const v of a) h = Math.imul(h ^ v, 0x01000193);
  return `${s.n}-${(h >>> 0).toString(16)}`;
}

export function totalPurity(s: Slots) {
  let init = 0, rem = 0;
  for (let i = 0; i < s.n; i++) { init += s.init[i]; rem += s.layers[i]; }
  return init ? 1 - rem / init : 1;
}

function blur(src: Float32Array, tmp: Float32Array) {
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < FIELD_H; y++) for (let x = 0; x < FIELD_W; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < FIELD_W && yy < FIELD_H) sum += src[yy * FIELD_W + xx];
      }
      tmp[y * FIELD_W + x] = sum;
    }
    src.set(tmp);
  }
}

const fInit = new Float32Array(FIELD_W * FIELD_H);
const fRem = new Float32Array(FIELD_W * FIELD_H);
const fTmp = new Float32Array(FIELD_W * FIELD_H);

/** 50단위 격자의 정화율(0~1). 처음 겹과 남은 겹을 각각 흐린 뒤 나눠서 경계와 빈 칸을 자연스럽게 메운다. */
export function computeField(s: Slots, out: Float32Array) {
  fInit.fill(0); fRem.fill(0);
  for (let i = 0; i < s.n; i++) {
    const c = Math.floor((s.y[i] - RANGE.y0) / FIELD_CELL) * FIELD_W + Math.floor((s.x[i] - RANGE.x0) / FIELD_CELL);
    fInit[c] += s.init[i]; fRem[c] += s.layers[i];
  }
  blur(fInit, fTmp); blur(fRem, fTmp);
  const fallback = totalPurity(s);
  for (let c = 0; c < out.length; c++) out[c] = fInit[c] > 0 ? 1 - fRem[c] / fInit[c] : fallback;
}

export function purityAt(field: Float32Array, x: number, y: number) {
  const cx = Math.max(0, Math.min(FIELD_W - 1, Math.floor((x - RANGE.x0) / FIELD_CELL)));
  const cy = Math.max(0, Math.min(FIELD_H - 1, Math.floor((y - RANGE.y0) / FIELD_CELL)));
  return field[cy * FIELD_W + cx];
}

/** 개발 중 자체 점검 */
export function selfCheck() {
  const s = generateSlots(500, 7);
  const before = s.layers.reduce((a, b) => a + b, 0);
  collect(s, s.x[0], s.y[0], 200, 10);
  console.assert(before - s.layers.reduce((a, b) => a + b, 0) === 10, 'collect 는 수거력만큼만 걷어야 한다');
  setGlobalPurity(s, 1);
  console.assert(s.layers.every((v) => v === 0), '정화율 100%면 겹이 남지 않아야 한다');
  setGlobalPurity(s, 0);
  console.assert(s.layers.every((v, i) => v === s.init[i]), '정화율 0%면 처음 상태여야 한다');
}
