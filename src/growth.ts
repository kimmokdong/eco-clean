// 성장 데이터: 에코로 키우는 능력, 무게 등급, 가격. 게임과 계산기(tools/growth.mjs)가 같이 쓴다.
// 다른 파일을 불러오지 않는다(계산기가 node 로 바로 읽는다). 수치는 전부 [임시]이고 계산기로 맞춘 출발값이다.
// 설계: docs/GROWTH_PLAN.md

export type AbilityId = 'power' | 'haul' | 'reach' | 'rewind' | 'bag' | 'shoes' | 'robot' | 'luck';
export type Group = 'net' | 'carry' | 'luck';
export interface Ability {
  id: AbilityId; group: Group; name: string; desc: string;
  /** 단계별 값. values[0] 이 처음 상태다 */
  values: number[];
  /** prices[k] = k 단계에서 k + 1 단계로 키우는 데 드는 에코 */
  prices: number[];
  /** 화면에 값을 적는 법 */
  show: (v: number) => string;
  /** 그 단계에서 눈에 띄게 달라지는 것(단계 번호 → 설명). 성장 창과 키운 순간에 알려 준다 */
  special?: Record<number, string>;
  /** 아직 게임에 연결되지 않은 능력. 성장 창에 보이지만 키울 수 없다 */
  soon?: boolean;
}

// 수거량은 뜰채의 모습이 바뀌는 3·6·9단계에서 확 뛰고(범위 +27~33%) 그 사이는 조금씩(+5~8%) 는다
// 싼 능력들이 같이 쓰는 가격 곡선(단계마다 약 2.25배)
const CHEAP = [40, 90, 200, 450, 1000, 2200, 5000, 12000, 26000];

export const ABILITIES: Ability[] = [
  { id: 'power', group: 'net', name: '힘', desc: '더 무거운 쓰레기를 건질 수 있다', values: [0, 1, 2, 3, 4], prices: [500, 2500, 9000, 25000], show: (v) => `${v}등급` },
  { id: 'haul', group: 'net', name: '수거량', desc: '한 번에 더 많이 건지고 뜰채도 커진다', values: [12, 14, 16, 26, 29, 32, 52, 58, 65, 115], prices: [50, 120, 250, 600, 1300, 3000, 6500, 15000, 34000], show: (v) => `${v}개`, special: { 3: '은빛 뜰채로 변신', 6: '수정 뜰채로 변신', 9: '별빛 뜰채로 최종 변신' } },
  { id: 'reach', group: 'net', name: '사거리', desc: '더 먼 물까지 던진다', values: [150, 180, 210, 250, 295, 345, 395, 445, 495, 550], prices: CHEAP, show: (v) => `${v}` },
  { id: 'rewind', group: 'net', name: '되감기', desc: '다시 던지기까지 덜 기다린다', values: [1.2, 1.1, 1.0, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.45], prices: CHEAP, show: (v) => `${v.toFixed(2)}초`, special: { 9: '누르고 있으면 계속 던진다' } },
  { id: 'bag', group: 'carry', name: '봉투', desc: '한 번에 더 많이 담는다', values: [100, 120, 145, 175, 210, 250, 300, 360, 430, 500], prices: CHEAP, show: (v) => `${v}칸` },
  { id: 'shoes', group: 'carry', name: '신발', desc: '더 빨리 걷는다', values: [130, 138, 146, 155, 164, 174, 184, 194, 204, 215], prices: CHEAP, show: (v) => `${v}` },
  { id: 'robot', group: 'carry', name: '로봇', desc: '봉투에서 덜어 대신 버려 준다', values: [0, 0.8, 1.4, 2.2, 3.2, 4.5, 6, 8, 10, 12.5], prices: [130, 270, 600, 1200, 2500, 5000, 11000, 23000, 50000], show: (v) => `초당 ${v}칸` },
  { id: 'luck', group: 'luck', name: '행운', desc: '황금 뜰채가 더 자주 나온다(세 배로, 더 넓게 건지고 봉투가 차도 담긴다)', values: [0.03, 0.05, 0.07, 0.09, 0.11, 0.13, 0.15], prices: [100, 250, 700, 1800, 4800, 12000], show: (v) => `${Math.round(v * 100)}%` },
];
export const GROUP_NAMES: Record<Group, string> = { net: '뜰채', carry: '나르기', luck: '행운' };

export type Levels = Record<AbilityId, number>;
export const startLevels = (): Levels => ({ power: 0, haul: 0, reach: 0, rewind: 0, bag: 0, shoes: 0, robot: 0, luck: 0 });
export const ability = (id: AbilityId) => ABILITIES.find((a) => a.id === id)!;
/** 저장에서 읽은 단계를 쓸 수 있는 값으로 고친다(없는 능력은 0, 범위를 넘으면 끝 단계) */
export function cleanLevels(lv: Partial<Levels> | undefined): Levels {
  const out = startLevels();
  for (const a of ABILITIES) out[a.id] = Math.max(0, Math.min(a.values.length - 1, Math.floor(Number(lv?.[a.id])) || 0));
  return out;
}

export interface Stats {
  /** 건질 수 있는 가장 무거운 등급 */
  power: number;
  /** 한 번에 건지는 개수와 뜰채 범위(게임 단위) */
  haul: number; radius: number;
  reach: number;
  /** 뜰채가 돌아온 뒤 다시 던질 때까지(초) */
  cooldown: number;
  /** 봉투 용량(칸) */
  bag: number;
  /** 이동 속도(게임 단위/초) */
  speed: number;
  /** 로봇이 나르는 양(칸/초)과 로봇 대수(세 단계마다 한 대) */
  robot: number; robots: number;
  /** 황금 뜰채가 나올 확률(0~1) */
  luck: number;
  /** 뜰채의 모습(0 나무, 1 은빛, 2 수정, 3 별빛)과 연사(누르고 있으면 계속 던진다). ABILITIES 의 special 과 같은 단계다 */
  netTier: number; auto: boolean;
}

/** 건지는 개수는 뜰채 넓이에 비례한다: 범위² × 0.018 (12개 = 범위 26) */
export const radiusOf = (haul: number) => Math.round(Math.sqrt(haul / 0.018));

export function statsOf(lv: Levels): Stats {
  const v = (id: AbilityId) => ability(id).values[lv[id]];
  return { power: v('power'), haul: v('haul'), radius: radiusOf(v('haul')), reach: v('reach'), cooldown: v('rewind'), bag: v('bag'), speed: v('shoes'), robot: v('robot'), robots: Math.ceil(lv.robot / 3), luck: v('luck'), netTier: Math.floor(lv.haul / 3), auto: lv.rewind >= 9 };
}

/** 다음 단계로 키우는 값. 끝까지 키웠으면 null */
export const nextPrice = (lv: Levels, id: AbilityId): number | null => ability(id).prices[lv[id]] ?? null;
/** 지금까지 능력에 쓴 에코 */
export const spentOf = (lv: Levels) => ABILITIES.reduce((t, a) => t + a.prices.slice(0, lv[a.id]).reduce((s, p) => s + p, 0), 0);
/** 다시 찍을 때 돌려받는 비율(나머지는 사라진다) */
export const REFUND = 0.9;

/**
 * 무게 등급. value = 한 개의 에코, slots = 봉투에서 차지하는 칸, share = 호수 전체에서의 개수 비율,
 * reach = 이 등급이 놓이기 시작하는 물의 깊이(육지에서의 거리), recycle = 그 등급에서 재활용 통에 들어가는 것의 비율[가정].
 */
export const GRADES = [
  { value: 1, slots: 1, share: 0.55, reach: 150, recycle: 0.8 },
  { value: 2, slots: 1, share: 0.27, reach: 150, recycle: 0.5 },
  { value: 5, slots: 2, share: 0.12, reach: 200, recycle: 0.25 },
  { value: 12, slots: 3, share: 0.05, reach: 250, recycle: 0.6 },
  { value: 40, slots: 6, share: 0.01, reach: 310, recycle: 0 },
];
/** 재활용 통에 들어가는 것에 붙는 덤 */
export const RECYCLE_BONUS = 0.5;
/** 황금 뜰채가 건지는 배수와 넓이 배수(반지름). 봉투가 차도 담긴다 */
export const GOLDEN = 3, GOLD_RADIUS = 1.5;
/**
 * 숨은 보물. 쓰레기 한 개마다 TREASURE_CHANCE 의 비율로 밑에 깔려 있고, 봉투를 거치지 않고 바로 에코가 된다.
 * weight = 등장 비중, deep = 이만큼(겹) 이상 두껍게 쌓인 자리에서만 나온다(귀한 것일수록 깊은 물). 새 종류는 끝에만 덧붙인다(저장이 이 순서로 적는다).
 */
export const TREASURES = [
  { id: 'coin', label: '옛날 동전', value: 15, weight: 30, deep: 0 },
  { id: 'marble', label: '유리구슬', value: 20, weight: 28, deep: 0 },
  { id: 'spoon', label: '은수저', value: 30, weight: 22, deep: 0 },
  { id: 'watch', label: '회중시계', value: 80, weight: 11, deep: 8 },
  { id: 'pearl', label: '진주조개', value: 120, weight: 6, deep: 10 },
  { id: 'chest', label: '보물상자', value: 400, weight: 3, deep: 13 },
];
export const TREASURE_CHANCE = 0.0017;
/** 던지기 연출 시간(초): 젖히기 0.1 + 날아가기 0.22 + 담기 0.26 + 끌어오기 0.26. src/tools/net.ts 의 T 와 같다 */
export const NET_ANIM = 0.84;
/** 한 번 던지고 다시 던질 수 있을 때까지(초) */
export const throwCycle = (s: Stats) => NET_ANIM + s.cooldown;
