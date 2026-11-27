// 서버와의 연결. 끊고 잇는 규칙도 여기서 맡는다(docs/TECH_ARCHITECTURE.md 5번):
// 화면을 가리면 30초 뒤, 조작이 없으면 5분 뒤 스스로 끊는다. 돌아오면 묻지 않고 다시 들어간다.
import type { Me, Other, ToClient, ToServer } from './protocol';

const KEY = 'lake.join.v1';
const HIDE_MS = 30000, IDLE_MS = 300000, BEAT_MS = 5000, RETRY_MS = 2000;
const SLEPT_MS = 15000; // 맥박이 이만큼 건너뛰었으면 기기가 잠들었다 깬 것이다: 연결이 살아 보여도 새로 잇는다

/** 이 기기에서 쓰던 캐릭터 */
export interface Ticket { code: string; token: string; name: string; hat: string }
export function loadTicket(): Ticket | null {
  try { const t = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return t && typeof t.code === 'string' && typeof t.token === 'string' ? t : null; } catch { return null; }
}
export function saveTicket(t: Ticket | null) {
  try { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); } catch { /* 저장소가 막히면 다음에 코드를 다시 넣는다 */ }
}

/** 게임 서버가 있는지. 없으면 혼자 하는 게임으로 연다 */
export async function serverOn() {
  try {
    const r = await fetch('api/status', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    return r.ok && !!r.headers.get('content-type')?.includes('json');
  } catch { return false; }
}

export interface Joined { id: number; me: Me; others: Other[]; key: string; layers: Uint8Array }
/** lost = 끊겨서 다시 잇는 중, idle = 조작이 없어 쉬는 중 */
export type Pause = 'lost' | 'idle';

export class Online {
  onLobby: (chars: { name: string; hat: string; on: boolean }[]) => void = () => {};
  onNo: (why: string, code: boolean) => void = () => {};
  onJoin: (j: Joined) => void = () => {};
  onMessage: (m: ToClient) => void = () => {};
  onPause: (why: Pause) => void = () => {};
  /** 누르고 있는 것처럼 손을 떼지 않고 하는 중인지 */
  busy = () => false;
  /** 들어가서 하고 있다 */
  live = false;

  private ws: WebSocket | null = null;
  private code = ''; private token = '';
  private entered = false; // 한 번이라도 들어갔다(끊기면 스스로 다시 잇는다)
  private resting = false;
  private half: Extract<ToClient, { t: 'join' }> | null = null; // 호수가 올 때까지 기다리는 중
  private input = Date.now(); private beat = Date.now();
  private hideTimer = 0; private retry = 0;

  constructor() {
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(ev, () => { this.input = Date.now(); }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      clearTimeout(this.hideTimer);
      if (!this.entered) return;
      if (document.hidden) this.hideTimer = window.setTimeout(() => this.rest(), HIDE_MS);
      else { this.input = Date.now(); if (this.resting || !this.live || Date.now() - this.beat > SLEPT_MS) this.resume(); }
    });
    setInterval(() => {
      const now = Date.now(), slept = now - this.beat > SLEPT_MS;
      this.beat = now;
      if (!this.live) return;
      if (slept) { if (document.hidden) this.rest(); else this.resume(); return; }
      if (this.busy()) this.input = now;
      if (!document.hidden && now - this.input > IDLE_MS) { this.rest(); this.onPause('idle'); return; }
      this.send({ t: 'hb' });
    }, BEAT_MS);
  }

  send(m: ToServer) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  /** 참가 코드로 들어간다. token 이 있으면 그 캐릭터로 바로 */
  enter(code: string, token = '') { this.code = code; this.token = token; this.connect(); }
  /** 쉬다가 돌아왔다 */
  resume() { this.resting = false; this.input = Date.now(); this.connect(); }

  /** 아주 나간다 */
  quit() { this.entered = false; this.drop(); }

  private rest() { this.resting = true; this.drop(); }
  /** 지금 연결을 버린다(닫혔다는 소식도 듣지 않는다) */
  private drop() {
    clearTimeout(this.retry);
    this.live = false; this.half = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  private connect() {
    this.drop();
    if (this.entered) this.onPause('lost');
    const url = new URL('ws', document.baseURI);
    url.protocol = url.protocol.replace('http', 'ws');
    const ws = (this.ws = new WebSocket(url));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => this.send({ t: 'enter', code: this.code, token: this.token || undefined });
    ws.onmessage = (e) => { if (ws === this.ws) this.hear(e.data); };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ws = null; this.live = false;
      if (!this.entered) { this.onNo('서버와 연결하지 못했어요. 다시 해 주세요.', false); return; }
      this.onPause('lost');
      this.retry = window.setTimeout(() => this.connect(), RETRY_MS);
    };
  }

  private hear(data: string | ArrayBuffer) {
    if (typeof data !== 'string') { // 호수: join 바로 다음에 온다
      const j = this.half;
      if (!j) return;
      this.half = null; this.entered = this.live = true;
      this.token = j.token;
      saveTicket({ code: this.code, token: j.token, name: j.me.name, hat: j.me.hat });
      this.onJoin({ id: j.id, me: j.me, others: j.others, key: j.key, layers: new Uint8Array(data) });
      return;
    }
    const m = JSON.parse(data) as ToClient;
    if (m.t === 'join') this.half = m;
    else if (m.t === 'lobby') this.onLobby(m.chars);
    else if (m.t === 'no') this.onNo(m.why, !!m.code);
    else this.onMessage(m);
  }
}
