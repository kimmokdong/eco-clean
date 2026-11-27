// 저장: 혼자 하는 버전은 이 브라우저(localStorage)에 넣어 둔다. 멀티플레이가 되면 서버로 옮긴다.
// 무엇을 언제 저장할지는 main.ts 가 정하고, 여기는 넣고 꺼내기만 한다. 설계: docs/GROWTH_PLAN.md 10.1
import type { Levels } from './growth';

const KEY = 'lake.save.v1';

export interface SaveData {
  v: 1;
  levels: Levels;
  /** 분리수거 말고 얻은 에코, 다시 찍으며 깎인 에코 */
  extraEco: number; lostEco: number;
  /** byType, bag 은 TRASH_TYPES 순서다. 종류는 뒤에만 덧붙인다(가운데에 끼우면 옛 저장의 개수가 어긋난다) */
  recycle: { earned: number; deposited: number; byType: number[]; bag: number[] };
  /** treasures 는 TREASURES 순서의 개수다(보물이 없던 때의 저장에는 없다). badges 는 받은 업적, seen 은 도감과 진열장에서 이미 펼쳐 본 것(없던 때의 저장이면 가진 것을 모두 본 것으로 친다) */
  record: { throws: number; goldens: number; best: number; treasures?: number[]; badges?: string[]; seen?: string[] };
  player: { x: number; y: number };
  /** 호수: 자리마다 남은 겹. n 과 initTotal 이 지금 만든 자리와 같을 때만 되살린다 */
  lake: { n: number; initTotal: number; layers: string };
}

/** 저장이 없거나 읽을 수 없으면 null (사생활 보호 창처럼 저장소가 막힌 곳에서도 게임은 돌아야 한다) */
export function loadSave(): SaveData | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s && s.v === 1 && s.recycle && s.lake && s.player ? s : null;
  } catch { return null; }
}
export function writeSave(s: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* 저장소가 막혀 있으면 지울 것도 없다 */ }
}

/** 바이트 배열 ↔ 글자(base64). 10만 자리가 약 133KB 가 된다 */
export function packBytes(a: Uint8Array) {
  let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unpackBytes(s: string) {
  const b = atob(s), a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
}
