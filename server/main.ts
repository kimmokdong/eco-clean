// 게임 서버: 화면 파일을 내주고, 접속을 받아 world.ts 의 판정을 모두에게 전하고, 몇 초마다 파일에 적는다.
// 실행: npm run server  (환경 변수: PORT 기본 5190, LAKE_CODE 참가 코드, LAKE_DATA 저장 폴더)
import { randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { HATS } from '../src/hats';
import { NAME_RULE, cleanName, type ToClient } from '../src/protocol';
import { generateSlots, slotsKey } from '../src/state/slots';
import { START_COUNT, World, newAccount, readAccount, type Account, type Session } from './world';

const PORT = Number(process.env.PORT) || 5190, CODE = process.env.LAKE_CODE ?? '', DATA = resolve(process.env.LAKE_DATA ?? 'data'), DIST = resolve(process.env.LAKE_DIST ?? 'dist');
if (!CODE) { console.error('참가 코드(LAKE_CODE)를 정해 주세요.'); process.exit(1); }
const FILE = join(DATA, 'world.json');
const MAX_ACCOUNTS = 60, MAX_ONLINE = 40, MAX_TOKENS = 5;
const SAVE_MS = 4000, SEND_MS = 100, SILENT_MS = 20000; // 저장, 위치 알리기, 말이 없으면 끊긴 것으로 보는 시간
const MAX_MSGS = 60; // 한 사람이 1초에 보낼 수 있는 말

// ── 저장 ──
mkdirSync(DATA, { recursive: true });
const slots = generateSlots(START_COUNT), key = slotsKey(slots);
const accounts: Account[] = [];
if (existsSync(FILE)) {
  // 읽을 수 없거나 지금 호수와 맞지 않으면 덮어쓰지 않고 멈춘다
  const d = JSON.parse(readFileSync(FILE, 'utf8')) as { key: string; layers: string; accounts: Account[] };
  const layers = Buffer.from(d.layers, 'base64');
  if (d.key !== key || layers.length !== slots.n) throw new Error(`저장된 호수(${d.key})가 지금 호수(${key})와 다릅니다. ${FILE} 을 옮긴 뒤 다시 켜 주세요.`);
  slots.layers.set(layers);
  accounts.push(...d.accounts.map(readAccount));
}
const world = new World(slots);
for (const a of accounts) world.accounts.set(a.name, a);

// ── 타임랩스 기록 ──
// 정화율이 1% 오를 때마다 호수 모습(겹 배열, gzip)과 그때의 사람들 기록을 data/timelapse/NNN.json 에 한 장씩 남긴다.
// 게임 화면에는 보여 주지 않는다. 나중에 영상으로 만들 재료다(읽는 법: docs/TIMELAPSE.md)
const LAPSE = join(DATA, 'timelapse');
mkdirSync(LAPSE, { recursive: true });
let lapse = Math.max(-1, ...readdirSync(LAPSE).map((f) => /^(\d{3})\.json$/.exec(f)).filter((x) => x).map((x) => Number(x![1])));
/** 누가 언제 들어왔는지(차시·출석): 한 줄에 하나씩 덧붙인다 */
function logJoin(name: string) { try { appendFileSync(join(LAPSE, 'joins.log'), `${new Date().toISOString()}	${name}
`); } catch { /* 기념 기록일 뿐이라 게임은 계속한다 */ } }
/** by = 이 %를 넘긴 사람 */
function shoot(by = '') {
  const p = Math.floor(world.purity * 100);
  if (p <= lapse) return;
  lapse = p;
  const shot = {
    percent: p, purity: world.purity, at: new Date().toISOString(), by, key,
    layers: gzipSync(slots.layers).toString('base64'),
    online: [...world.sessions.values()].map((s) => ({ name: s.acc.name, hat: s.acc.hat, x: Math.round(s.acc.x), y: Math.round(s.acc.y) })),
    people: [...world.accounts.values()].map((a) => ({
      name: a.name, hat: a.hat, deposited: a.recycle.deposited, earned: Math.round(a.recycle.earned), throws: a.record.throws, goldens: a.record.goldens,
      best: a.record.best, treasures: a.record.treasures.reduce((t, v) => t + v, 0), badges: a.record.badges, made: a.made, levels: a.levels, byType: a.recycle.byType,
    })),
    class: world.classTally(),
  };
  try { writeFileSync(join(LAPSE, `${String(p).padStart(3, '0')}.json`), JSON.stringify(shot)); } catch (e) { console.error('타임랩스 저장 실패', e); }
}
shoot(); // 처음 모습(0%) 한 장
let dirty = false;
function save() {
  if (!dirty) return;
  dirty = false;
  // 하루에 한 번, 그날 처음 적기 전의 것을 남겨 둔다
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), old = join(DATA, 'backup', `world-${day}.json`);
  if (existsSync(FILE) && !existsSync(old)) { mkdirSync(join(DATA, 'backup'), { recursive: true }); copyFileSync(FILE, old); }
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ key, layers: Buffer.from(slots.layers).toString('base64'), accounts: [...world.accounts.values()] }));
  renameSync(`${FILE}.tmp`, FILE); // 적다가 꺼져도 앞의 것이 남는다
}
function trySave() { try { save(); } catch (e) { dirty = true; console.error('저장 실패', e); } }
setInterval(trySave, SAVE_MS);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { save(); process.exit(0); });

// ── 화면 파일 ──
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const http = createServer((req, res) => {
  const end = (code: number, text: string, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
  let path: string;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return end(400, '잘못된 주소'); }
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, '');
  if (path === '/api/status') return end(200, JSON.stringify({ online: world.sessions.size, purity: world.purity }), 'application/json');
  const file = resolve(DIST, `.${normalize(path === '/' ? '/index.html' : path)}`);
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) return end(404, '없음');
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' });
  if (req.method === 'HEAD') res.end(); else createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

// ── 접속 ──
interface Link { ws: WebSocket; ok: boolean; s: Session | null; heard: number; count: number; token: string }
const links = new Set<Link>();
const moved = new Set<Session>();
let wrong = 0; // 최근 1분 동안 틀린 참가 코드(학교는 주소가 하나라 사람별로 세지 않는다)
setInterval(() => { wrong = 0; }, 60000);

const send = (l: Link, m: ToClient) => { if (l.ws.readyState === l.ws.OPEN) l.ws.send(JSON.stringify(m)); };
function all(m: ToClient, but?: Link) { const text = JSON.stringify(m); for (const l of links) if (l.s && l !== but && l.ws.readyState === l.ws.OPEN) l.ws.send(text); }
function lobby(l: Link) { send(l, { t: 'lobby', chars: [...world.accounts.values()].map((a) => ({ name: a.name, hat: a.hat, on: !!world.online(a.name) })) }); }
/** 들어와 있던 것을 내보낸다 */
function leave(l: Link) {
  if (!l.s) return;
  world.sessions.delete(l.s.id); moved.delete(l.s);
  const id = l.s.id;
  l.s = null; dirty = true;
  all({ t: 'out', id });
}
function enterAs(l: Link, acc: Account) {
  // 같은 기기에서 다시 들어온 것이면 아직 남아 있는 앞의 연결을 끊는다
  for (const o of links) if (o !== l && o.s?.acc === acc) { leave(o); o.ws.close(); }
  if (world.sessions.size >= MAX_ONLINE) return send(l, { t: 'no', why: '지금은 사람이 너무 많아요. 조금 뒤에 다시 해 주세요.' });
  logJoin(acc.name);
  if (!l.token || !acc.tokens.includes(l.token)) { l.token = randomBytes(18).toString('base64url'); acc.tokens = [...acc.tokens, l.token].slice(-MAX_TOKENS); }
  const s = (l.s = world.open(acc, Date.now()));
  dirty = true;
  send(l, { t: 'join', id: s.id, token: l.token, me: world.me(s), others: [...world.sessions.values()].filter((o) => o !== s).map((o) => world.other(o)), key });
  l.ws.send(slots.layers);
  all({ t: 'in', who: world.other(s) }, l);
}
function look(s: Session) { const { id, hat, tier, radius, robots } = world.other(s); all({ t: 'look', id, hat, tier, radius, robots }); }

function handle(l: Link, m: Record<string, unknown>) {
  const now = Date.now();
  if (m.t === 'enter') {
    if (l.s) return;
    if (wrong > 100) return send(l, { t: 'no', why: '잠시 뒤에 다시 해 주세요.', code: true });
    if (typeof m.code !== 'string' || m.code.trim() !== CODE) { wrong++; return send(l, { t: 'no', why: '참가 코드가 달라요.', code: true }); }
    l.ok = true;
    const token = typeof m.token === 'string' && m.token ? m.token : '';
    const acc = token ? [...world.accounts.values()].find((a) => a.tokens.includes(token)) : undefined;
    if (!acc) return lobby(l);
    l.token = token;
    return enterAs(l, acc);
  }
  if (!l.ok) return;
  if (!l.s) {
    if (m.t === 'make') {
      const name = typeof m.name === 'string' ? cleanName(m.name) : '';
      if (!NAME_RULE.test(name)) return send(l, { t: 'no', why: '이름은 한글, 영어, 숫자로 2~6글자예요.' });
      if (world.accounts.has(name)) return send(l, { t: 'no', why: '이미 있는 이름이에요. 다른 이름을 써 주세요.' });
      if (world.accounts.size >= MAX_ACCOUNTS) return send(l, { t: 'no', why: '캐릭터를 더 만들 수 없어요. 선생님께 말씀드려요.' });
      const acc = newAccount(name, typeof m.hat === 'string' && Object.hasOwn(HATS, m.hat) ? m.hat : 'hatStraw');
      world.accounts.set(name, acc);
      return enterAs(l, acc);
    }
    if (m.t === 'pick') {
      const acc = typeof m.name === 'string' ? world.accounts.get(m.name) : undefined;
      if (!acc) return lobby(l);
      if (world.online(acc.name)) { send(l, { t: 'no', why: '지금 다른 곳에서 하고 있는 캐릭터예요.' }); return lobby(l); }
      return enterAs(l, acc);
    }
    return;
  }
  const s = l.s, a = s.acc, check = (ok: boolean) => { dirty = true; if (!ok) send(l, { t: 'sync', me: world.me(s) }); };
  switch (m.t) {
    case 'mv':
      if (world.move(s, m.x, m.y, m.f, now)) moved.add(s); else send(l, { t: 'pos', x: a.x, y: a.y });
      return;
    case 'cast': {
      const h = world.cast(s, m.x, m.y, now);
      if (!h) return send(l, { t: 'miss' });
      dirty = true;
      all({ t: 'haul', id: s.id, ...h });
      shoot(a.name);
      if (world.finish()) all({ t: 'finish', x: a.x, y: a.y });
      return;
    }
    case 'dump': return check(world.dump(s, m.counts));
    case 'robot': return check(world.robot(s, m.counts, now));
    case 'buy': case 'undo': case 'refund':
      check(m.t === 'buy' ? world.buy(s, m.id, now) : m.t === 'undo' ? world.undo(s, now) : world.refund(s));
      return look(s);
    case 'hat': if (world.hat(s, m.hat)) { dirty = true; look(s); } return;
    case 'seen': world.seen(s, m.badges, m.seen); dirty = true; return;
    case 'class': return send(l, world.classTally());
    case 'rename': {
      const name = typeof m.name === 'string' ? cleanName(m.name) : '';
      if (!NAME_RULE.test(name)) return send(l, { t: 'rename', ok: false, why: '이름은 한글, 영어, 숫자로 2~6글자예요.' });
      const why = world.rename(s, name, now);
      if (why) return send(l, { t: 'rename', ok: false, why });
      dirty = true;
      send(l, { t: 'rename', ok: true, name });
      return all({ t: 'name', id: s.id, name }, l);
    }
  }
}

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 });
wss.on('connection', (ws) => {
  const l: Link = { ws, ok: false, s: null, heard: Date.now(), count: 0, token: '' };
  links.add(l);
  ws.on('message', (data, binary) => {
    l.heard = Date.now();
    if (binary || ++l.count > MAX_MSGS) return ws.close();
    let m: unknown;
    try { m = JSON.parse(String(data)); } catch { return ws.close(); }
    if (m && typeof m === 'object') handle(l, m as Record<string, unknown>);
  });
  ws.on('error', () => ws.terminate());
  ws.on('close', () => { leave(l); links.delete(l); });
});
setInterval(() => {
  const now = Date.now();
  for (const l of links) { l.count = 0; if (now - l.heard > SILENT_MS) l.ws.terminate(); }
}, 1000);
setInterval(() => {
  if (!moved.size) return;
  all({ t: 'mv', p: [...moved].map((s) => [s.id, Math.round(s.acc.x), Math.round(s.acc.y), s.face]) });
  moved.clear(); dirty = true;
}, SEND_MS);

http.listen(PORT, () => console.log(`서버 준비됨: http://localhost:${PORT} · 사람 ${accounts.length}명 · 정화율 ${(world.purity * 100).toFixed(1)}%`));
