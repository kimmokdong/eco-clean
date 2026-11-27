// 설정: 게임 저장과 따로 이 브라우저에 적는다("처음부터 하기"를 해도 남는다)
import { HATS } from './hats';

const KEY = 'lake.settings.v1';


export interface Settings {
  /** 효과음과 자연 소리(물·새)의 크기(0~1) */
  sfx: number; nature: number;
  /** 건지거나 비울 때 화면 흔들기 */
  shake: boolean;
  /** 가벼운 화면: 물 굴절, 구름·바람·햇살, 색 보정을 끈다 */
  light: boolean;
  /** 내 캐릭터의 모자(HATS 의 이름) */
  hat: string;
}

function load(): Settings {
  let s: Partial<Settings> = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 저장소가 막혔거나 깨졌으면 처음 값으로 */ }
  const vol = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  return { sfx: vol(s.sfx, 0.7), nature: vol(s.nature, 0.5), shake: s.shake !== false, light: s.light === true, hat: Object.hasOwn(HATS, s.hat ?? '') ? s.hat! : 'hatStraw' };
}
export const settings = load();
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 저장소가 막힌 곳에서도 이번 판에는 적용된다 */ }
}
