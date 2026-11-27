// 업적(배지): 기록이 조건을 넘으면 받는다. 보상은 배지뿐이다(에코를 주면 가격표가 흔들리고 못 딴 사람이 뒤처진다).
// 한 번 받은 배지는 다시 찍기를 해도 사라지지 않는다(받은 목록을 저장한다). 설계: docs/GROWTH_PLAN.md 10.1, 조건은 전부 [임시]
import { TREASURES, statsOf, type Levels } from './growth';
import { RECYCLE_BINS, TRASH_TYPES } from './state/slots';

/** 업적을 셀 때 보는 기록 */
export interface Tally {
  levels: Levels; deposited: number; earned: number;
  /** TRASH_TYPES 순서의 분리수거한 개수 */
  byType: ArrayLike<number>;
  record: { throws: number; goldens: number; best: number; treasures: number[]; badges: string[] };
}
export interface Badge {
  /** 저장에 적히는 이름. 바꾸면 이미 받은 배지가 사라진다 */
  id: string;
  name: string; desc: string;
  /** 아틀라스 그림 */
  icon: string;
  goal: number;
  value: (t: Tally) => number;
}

const of = (name: string) => TRASH_TYPES.findIndex((x) => x.name === name);
const count = (t: Tally, pick: (x: (typeof TRASH_TYPES)[number]) => boolean) => TRASH_TYPES.reduce((a, x, k) => a + (pick(x) ? t.byType[k] : 0), 0);
const kinds = (t: Tally) => TRASH_TYPES.filter((_, k) => t.byType[k] >= 1).length;
const gems = (t: Tally) => t.record.treasures.reduce((a, b) => a + b, 0);
/** 번 에코 전체(보물 포함) */
export const totalEco = (t: Tally) => t.earned + TREASURES.reduce((a, x, k) => a + x.value * t.record.treasures[k], 0);

export const BADGES: Badge[] = [
  { id: 'first', name: '첫걸음', desc: '처음으로 분리수거하기', icon: 'bagFull', goal: 1, value: (t) => t.deposited },
  { id: 'dep1', name: '호수 도우미', desc: '쓰레기 1,000개 분리수거', icon: 'binGeneral', goal: 1000, value: (t) => t.deposited },
  { id: 'dep2', name: '호수 지킴이', desc: '쓰레기 10,000개 분리수거', icon: 'binGlass', goal: 10000, value: (t) => t.deposited },
  { id: 'dep3', name: '호수의 영웅', desc: '쓰레기 40,000개 분리수거', icon: 'player', goal: 40000, value: (t) => t.deposited },
  { id: 'recycle', name: '재활용 박사', desc: '재활용품 5,000개 분리수거', icon: 'binPlastic', goal: 5000, value: (t) => count(t, (x) => x.bin < RECYCLE_BINS) },
  { id: 'bottle', name: '페트병 사냥꾼', desc: '페트병 1,000개 분리수거', icon: 'bottle', goal: 1000, value: (t) => t.byType[of('bottle')] },
  { id: 'paper', name: '종이 수집가', desc: '종이 통에 1,500개 넣기', icon: 'binPaper', goal: 1500, value: (t) => count(t, (x) => x.bin === 3) },
  { id: 'kind1', name: '도감 절반', desc: '쓰레기 16종 찾기', icon: 'newspaper', goal: 16, value: kinds },
  { id: 'kind2', name: '도감 완성', desc: '쓰레기 32종 모두 찾기', icon: 'tv', goal: TRASH_TYPES.length, value: kinds },
  { id: 'heavy1', name: '번쩍', desc: '4등급 쓰레기 처음 분리수거', icon: 'fridge', goal: 1, value: (t) => count(t, (x) => x.grade === 4) },
  { id: 'heavy2', name: '천하장사', desc: '4등급 쓰레기 100개 분리수거', icon: 'sofa', goal: 100, value: (t) => count(t, (x) => x.grade === 4) },
  { id: 'throw', name: '던지기 달인', desc: '뜰채 500번 던지기', icon: 'netEmpty', goal: 500, value: (t) => t.record.throws },
  { id: 'best', name: '한 방에', desc: '한 번에 100개 건지기', icon: 'netFull', goal: 100, value: (t) => t.record.best },
  { id: 'gold1', name: '금빛 손', desc: '황금 뜰채 10번', icon: 'star', goal: 10, value: (t) => t.record.goldens },
  { id: 'gold2', name: '황금 손', desc: '황금 뜰채 100번', icon: 'coin', goal: 100, value: (t) => t.record.goldens },
  { id: 'gem1', name: '보물 발견', desc: '숨은 보물 처음 찾기', icon: 'marble', goal: 1, value: gems },
  { id: 'gem2', name: '보물 사냥꾼', desc: '숨은 보물 20개 찾기', icon: 'watch', goal: 20, value: gems },
  { id: 'gem3', name: '보물 도감 완성', desc: '보물 6종 모두 찾기', icon: 'chest', goal: TREASURES.length, value: (t) => t.record.treasures.filter((n) => n > 0).length },
  { id: 'eco1', name: '에코 부자', desc: '에코 모두 10,000 벌기', icon: 'tree1', goal: 10000, value: totalEco },
  { id: 'eco2', name: '에코 왕', desc: '에코 모두 100,000 벌기', icon: 'bigtree', goal: 100000, value: totalEco },
  { id: 'net', name: '수정 뜰채', desc: '뜰채를 수정 뜰채로 키우기', icon: 'netEmpty3', goal: 2, value: (t) => statsOf(t.levels).netTier },
  { id: 'robot', name: '로봇 대장', desc: '배달 로봇 3대 거느리기', icon: 'robot', goal: 3, value: (t) => statsOf(t.levels).robots },
];

/** 조건을 채웠는데 아직 받지 않은 배지 */
export const newBadges = (t: Tally) => BADGES.filter((b) => !t.record.badges.includes(b.id) && b.value(t) >= b.goal);
