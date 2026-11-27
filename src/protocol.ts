// 게임(src/online.ts)과 서버(server/)가 주고받는 말. 모두 JSON 이고, 호수의 겹 배열만 이진으로 따로 보낸다(join 바로 다음).
import type { AbilityId, Levels } from './growth';

/** 한 사람의 기록(서버에 이름으로 저장된다) */
export interface Me {
  name: string; hat: string; x: number; y: number;
  levels: Levels; extraEco: number; lostEco: number;
  recycle: { earned: number; deposited: number; byType: number[]; bag: number[] };
  record: { throws: number; goldens: number; best: number; treasures: number[]; badges: string[]; seen: string[] };
  /** 만든 때(ms). 이름은 만든 뒤 하루 안에 한 번만 바꿀 수 있다(오타 고치기). 예전 캐릭터는 made 가 없어 한 번 바꿀 수 있다 */
  made?: number; renamed?: boolean;
}
/** 이름을 바꿀 수 있는 때: 만든 뒤 이만큼 */
export const RENAME_MS = 24 * 3600 * 1000;
export const canRename = (m: Pick<Me, 'made' | 'renamed'>, now: number) => !m.renamed && (!m.made || now - m.made < RENAME_MS);
/** 다른 사람에게 보이는 모습 */
export interface Other { id: number; name: string; hat: string; x: number; y: number; tier: number; radius: number; robots: number }

export type ToServer =
  | { t: 'enter'; code: string; token?: string } // 참가 코드. token = 이 기기에서 전에 쓰던 캐릭터
  | { t: 'make'; name: string; hat: string } | { t: 'pick'; name: string }
  | { t: 'mv'; x: number; y: number; f: number } | { t: 'hb' }
  | { t: 'cast'; x: number; y: number }
  | { t: 'dump'; counts: number[] } | { t: 'robot'; counts: number[] } // 봉투에서 빠진 종류별 개수
  | { t: 'buy'; id: AbilityId } | { t: 'undo' } | { t: 'refund' }
  | { t: 'hat'; hat: string } | { t: 'seen'; badges: string[]; seen: string[] }
  | { t: 'class' } // 우리 반 기록을 달라
  | { t: 'rename'; name: string }; // 내 이름 고치기

/** 던진 결과. hits = [자리, 걷은 개수, 남은 개수] 를 이어 붙인 것 */
export interface HaulMsg { t: 'haul'; id: number; x: number; y: number; r: number; gold: boolean; hits: number[]; heavy: number; need: number }

export type ToClient =
  | { t: 'lobby'; chars: { name: string; hat: string; on: boolean }[] }
  | { t: 'no'; why: string; code?: boolean } // code = 참가 코드부터 다시
  | { t: 'join'; id: number; token: string; me: Me; others: Other[]; key: string }
  | { t: 'in'; who: Other } | { t: 'out'; id: number }
  | { t: 'mv'; p: [number, number, number, number][] } // [id, x, y, 보는 쪽]
  | { t: 'look'; id: number; hat: string; tier: number; radius: number; robots: number }
  | HaulMsg
  | { t: 'miss' } // 던질 수 없었다
  | { t: 'finish'; x: number; y: number }
  | { t: 'pos'; x: number; y: number } // 서버가 아는 자리로 되돌린다
  | { t: 'sync'; me: Me } // 내 기록이 서버와 어긋났다
  | ClassMsg
  | { t: 'rename'; ok: boolean; why?: string; name?: string } // 내 이름 고치기의 답
  | { t: 'name'; id: number; name: string }; // 친구가 이름을 고쳤다
/** 우리 반 모두를 더한 기록 */
export interface ClassMsg { t: 'class'; n: number; deposited: number; eco: number; throws: number; goldens: number; gems: number; kinds: number; purity: number }

export const NAME_RULE = /^[가-힣a-zA-Z0-9]{2,6}$/;
export const cleanName = (s: string) => s.normalize('NFC').replace(/\s+/g, '');
