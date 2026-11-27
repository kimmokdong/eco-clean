import '@fontsource/jua'; // 글씨체 Jua (SIL OFL 1.1, 무료·재배포 가능)
import { Application, Container, Graphics } from 'pixi.js';
import { Camera } from './camera';
import { Panel } from './debug/panel';
import { RANGE_W, RECYCLE_SPOTS, WORLD, checkReach, isWater, isWalkable } from './map/lakeMap';
import { generateProps } from './map/props';
import { newBadges, type Tally } from './achievements';
import { sfx, startAudio, updateNature } from './audio';
import { GOLDEN, GOLD_RADIUS, REFUND, TREASURES, ability, cleanLevels, nextPrice, spentOf, startLevels, statsOf, throwCycle, type AbilityId } from './growth';
import { Player } from './player';
import { Recycle } from './recycle';
import { Robots } from './robot';
import { saveSettings, settings } from './settings';
import { Friends } from './friends';
import { Online, loadTicket, saveTicket, serverOn } from './online';
import { canRename } from './protocol';
import type { HaulMsg, Me } from './protocol';
import { clearSave, loadSave, packBytes, unpackBytes, writeSave } from './save';
import { Life } from './render/life';
import { Ambient } from './render/ambient';
import { Animals } from './render/animals';
import { PropsView } from './render/props';
import { buildTerrain } from './render/terrain';
import { loadTextures, usingPlaceholders } from './render/textures';
import { TrashView } from './render/trash';
import { Water } from './render/water';
import type { Haul } from './tools/fx';
import { NetTool } from './tools/net';
import { TreasureFx } from './tools/treasure';
import './ui/ui.css';
import { BadgeCase } from './ui/badges';
import { Cursor, type Aim } from './ui/cursor';
import { Dex } from './ui/dex';
import { closeWins, num, winOpen } from './ui/dom';
import { GrowthPanel, affordable } from './ui/growth';
import { Hud } from './ui/hud';
import { MapSheet } from './ui/map';
import { cheerBadge, cheerLake, party } from './ui/party';
import { SettingsPanel } from './ui/settings';
import { closeStart, showJoin, showPause } from './ui/join';
import { showStart } from './ui/start';
import { hats } from './ui/hats';
import { TouchPad } from './ui/touch';
import { FIELD_H, FIELD_W, amountIn, TRASH_TYPES, collect, computeField, generateSlots, selfCheck, setGlobalPurity, totalPurity, typeAt, treasureAt, slotsKey } from './state/slots';

const START_COUNT = 100000;

// 로딩 단계별 시간(ms). 콘솔과 window.__laps 에 남긴다. 어디가 느린지 찾는 용도다.
const laps: Record<string, number> = {};
let lapT = performance.now();
function lap(name: string) { const now = performance.now(); laps[name] = Math.round(now - lapT); lapT = now; }

const app = new Application();
await app.init({
  resizeTo: window,
  background: '#4f9a45',
  antialias: false,
  // 크롬북 채움 부하를 막으려고 픽셀 비율 상한을 둔다
  resolution: Math.min(window.devicePixelRatio || 1, 1.5),
  autoDensity: true,
});
document.getElementById('game')!.appendChild(app.canvas);
lap('화면 준비');
// 글씨체(Jua)를 먼저 받아 둔다: 픽시 글자는 처음 그릴 때의 글씨체로 굳는다. 학교 망이 느려도 3초 뒤엔 그냥 간다
const fontReady = Promise.race([document.fonts.load('30px Jua', '가나다0'), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
const [paint, hasServer] = await Promise.all([loadTextures(), serverOn(), fontReady]);
// 함께 하기: 게임 서버가 있으면 호수와 기록은 서버에 있고, 판정도 서버가 한다. 없으면 혼자 한다(null)
const online = hasServer ? new Online() : null;
// 함께 하기에서는 서버가 판정하므로 디버그 패널(내 화면만 바꾼다)을 학생에게 보이지 않는다
if (online) document.getElementById('panel')?.style.setProperty('display', 'none');
document.body.classList.toggle('online', hasServer);
lap('그림 불러오기');

if (import.meta.env.DEV) { selfCheck(); console.log('가장 먼 물까지의 거리', checkReach().toFixed(0)); }
lap('자체 점검');

// 레이어 (아래 → 위). docs/MAP_DESIGN.md 3번
const world = new Container();
app.stage.addChild(world);
const props = generateProps();
lap('숲 배치');
const water = new Water(paint);
lap('물');
const life = new Life();
lap('수생 생물');
const trash = new TrashView();
const player = new Player();
player.setHat(settings.hat);
// shortcut: 캐릭터를 프롭 위에 통째로 올린다. 나무 뒤로 걸어 들어가는 표현이 필요해지면 프롭과 함께 y 정렬한다.
const propsView = new PropsView(props);
const ambient = new Ambient(props, water.hazeTex);
const animals = new Animals();
lap('숲·분위기·동물 그림');
const camera = new Camera(world);
const net = new NetTool(player, camera);
const recycle = new Recycle(player, camera);
const robots = new Robots(player, recycle, camera);
const friends = new Friends(camera);
const treasure = new TreasureFx(camera, () => { showBag(); hud.bumpEco(); }, () => hud.ecoSpot);
if (import.meta.env.DEV) Object.assign(window, { __dbg: { app, world, water, life, trash, player, animals, net, recycle, robots, treasure, camera, get slots() { return slots; }, get levels() { return levels; }, eco: () => eco(), addEco: (n: number) => { extraEco += n; }, save: () => saveNow(), get record() { return record; }, get ground() { return ground; }, get pad() { return pad; }, setMap: (on: boolean) => setMap(on) } });
const terrain = buildTerrain(props, paint);
lap('바닥 굽기');
// 바닥·쓰레기·수초·숲은 한 묶음에 둔다: 지도 화면에서 이 묶음을 그림 한 장으로 찍어 쓴다
const ground = new Container();
const finishRing = new Graphics();
ground.addChild(terrain, trash.container, life.plants, propsView.container);
world.addChild(water.container, life.under, ground, animals.container, life.above, recycle.container, friends.container, player.container, robots.container, ambient.container, friends.nets, net.container, recycle.above, treasure.container, finishRing);

// 상태
let slots = generateSlots(START_COUNT);
lap('쓰레기 자리 만들기');
const sum = (a: Uint8Array) => a.reduce((t, v) => t + v, 0);
let initTotal = sum(slots.init);
// 저장된 것 이어 하기. 호수는 자리 수와 처음 쌓인 양이 지금 만든 것과 같을 때만 되살린다(자리를 만드는 규칙이 바뀌면 호수만 처음부터).
const saved = online ? null : loadSave();
if (saved) {
  const layers = saved.lake.n === slots.n && saved.lake.initTotal === initTotal ? unpackBytes(saved.lake.layers) : null;
  if (layers?.length === slots.n) slots.layers.set(layers);
  recycle.restore(saved.recycle);
  if (isWalkable(saved.player.x, saved.player.y)) player.place(saved.player.x, saved.player.y);
}
const field = new Float32Array(FIELD_W * FIELD_H);
let fieldDirty = true;
trash.build(slots);
lap('쓰레기 그림 만들기');

const resize = () => camera.resize(app.screen.width, app.screen.height);
app.renderer.on('resize', resize);
resize();
camera.play(player.x, player.y);

// 지도 화면(보기 전용): 카메라를 전체 보기로 빼고, 바닥·쓰레기·수초·숲은 찍어 둔 그림 한 장으로 바꿔 그린다(Pixi cacheAsTexture).
// 그림은 열 때 한 번 찍고, 열어 둔 동안에는 MAP_REFRESH 초마다 쓰레기가 바뀌었을 때만 다시 찍는다. 물·물고기·오리·동물은 그대로 움직인다.
const MAP_REFRESH = 10;
const sheet = new MapSheet(() => setMap(false));
let mapOpen = false, mapTimer = 0, refraction = true, ambientOn = true;
function shootMap() {
  trash.showAll();
  ground.updateCacheTexture();
  trash.changed = false; mapTimer = 0;
  sheet.shoot(slots, totalPurity(slots));
}
/** 무거운 효과: 설정의 가벼운 화면, 디버그 패널, 지도(멀리서는 굴절이 보이지 않는다)에 따라 켜고 끈다 */
function applyEffects() {
  water.refraction = refraction && !settings.light && !mapOpen;
  ambient.container.visible = ambientOn && !settings.light && !mapOpen;
  document.body.classList.toggle('lite', settings.light);
}
applyEffects();
function setMap(open: boolean) {
  if (open === mapOpen) return;
  mapOpen = open;
  if (open) markGuide('map'); // 지도가 열리면 게임 루프가 쉬어서 여기서 적는다
  document.body.classList.toggle('map', open);
  if (open) camera.fit(); else camera.play(player.x, player.y);
  // shortcut: 찍는 그림의 가로를 2048px 로 묶는다(한 장 16MB). 큰 화면에서 지도가 흐려 보이면 올린다.
  const res = Math.min(camera.scale * app.renderer.resolution, 2048 / (RANGE_W + 400));
  ground.cacheAsTexture(open ? { resolution: res, antialias: false } : false);
  applyEffects();
  water.light = open;
  for (const c of [net.container, friends.nets, treasure.container]) c.visible = !open;
  player.showReach = !open; // 사거리 원은 플레이 중에 늘 보인다
  if (open) { closeWins(); holding = false; shootMap(); }
}

const panel = new Panel({
  onPurity(p) { stopFinish(); saveDirty = true; setGlobalPurity(slots, p); trash.syncAll(); fieldDirty = true; mapTimer = MAP_REFRESH; },
  onCount(n) {
    stopFinish();
    const p = totalPurity(slots);
    slots = generateSlots(n);
    initTotal = sum(slots.init);
    saveDirty = true;
    setGlobalPurity(slots, p);
    trash.build(slots);
    fieldDirty = true; mapTimer = MAP_REFRESH;
  },
  onSizeMul(m) { trash.sizeMul = m; trash.syncAll(); mapTimer = MAP_REFRESH; },
  onRefraction(on) { refraction = on; applyEffects(); },
  onAmbient(on) { ambientOn = on; applyEffects(); },
  onLoose(share) { trash.looseShare = share; trash.build(slots); mapTimer = MAP_REFRESH; },
  onBobAmp(a) { trash.bobAmp = a; },
  onReset() { stopFinish(); saveDirty = true; setGlobalPurity(slots, 0); trash.syncAll(); fieldDirty = true; panel.showPurity(0); mapTimer = MAP_REFRESH; },
  onEco(n) { extraEco += n; saveDirty = true; },
  onGrowthReset() { levels = startLevels(); lostEco = 0; lastBuy = null; applyStats(); },
  onWipe: wipe,
}, START_COUNT);

// 성장: 분리수거로 번 에코로 능력을 키운다 (docs/GROWTH_PLAN.md).
// 에코 잔액 = 분리수거로 번 것 + 그 밖에 얻은 것 − 능력에 쓴 것 − 다시 찍으며 깎인 것. 이 브라우저에 저장된다.
let levels = saved ? cleanLevels(saved.levels) : startLevels(), abil = statsOf(levels);
let extraEco = Number(saved?.extraEco) || 0, lostEco = Number(saved?.lostEco) || 0;
// 내 기록 가운데 분리수거와 상관없는 것. 종류별 개수와 번 에코는 recycle 이 갖고 있다
const record = { throws: Number(saved?.record?.throws) || 0, goldens: Number(saved?.record?.goldens) || 0, best: Number(saved?.record?.best) || 0, treasures: TREASURES.map((_, k) => Number(saved?.record?.treasures?.[k]) || 0), badges: Array.isArray(saved?.record?.badges) ? saved.record.badges.map(String) : [] as string[] };
// 도감과 진열장에서 펼쳐 본 것. 이 기록이 없던 때의 저장이면 지금 가진 것은 모두 본 것으로 친다
const seen = new Set<string>(Array.isArray(saved?.record?.seen) ? saved.record.seen.map(String) : [...record.badges, ...TRASH_TYPES.filter((_, k) => recycle.byType[k] >= 1).map((t) => t.name), ...TREASURES.filter((_, k) => record.treasures[k]).map((t) => `gem:${t.id}`)]);

// 저장: 바뀐 것이 있으면 몇 초마다, 그리고 창을 닫거나 가릴 때 이 브라우저에 적는다(src/save.ts)
const SAVE_EVERY = 5;
let saveDirty = false, saveTimer = 0, saveOff = !!online;
let seenDirty = false, seenTimer = 0;
function onSeen() { saveDirty = seenDirty = true; } // 배지를 받았거나 도감을 펼쳐 봤다
function saveNow() {
  if (saveOff) return;
  saveDirty = false; saveTimer = 0;
  writeSave({ v: 1, levels, extraEco, lostEco, recycle: recycle.state(), record: { ...record, seen: [...seen] }, player: { x: player.x, y: player.y }, lake: { n: slots.n, initTotal, layers: packBytes(slots.layers) } });
}
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
function wipe() { saveOff = true; clearSave(); location.reload(); }
let lastBuy: { id: AbilityId; t: number } | null = null;
const UNDO_SECONDS = 6; // 방금 키운 것은 이 시간 안에 깎이지 않고 취소할 수 있다
const eco = () => recycle.earned + extraEco - spentOf(levels) - lostEco;
const tally = (): Tally => ({ levels, deposited: recycle.deposited, earned: recycle.earned, byType: recycle.byType, record });
/** 업적: 조건을 채운 배지를 준다. 이어 하기로 막 시작했을 때는 알리지 않는다(예전 기록으로 한꺼번에 쏟아진다) */
function checkBadges(quiet = false) {
  for (const b of newBadges(tally())) { record.badges.push(b.id); onSeen(); if (!quiet) cheerBadge(b, () => badges.win.toggle(true)); else if (!saved?.record?.seen) seen.add(b.id); }
}
checkBadges(true);
function applyStats() {
  abil = statsOf(levels);
  recycle.capacity = abil.bag; player.speed = abil.speed; player.setReach(abil.reach); net.cooldown = abil.cooldown; net.setLook(abil.netTier, abil.radius);
  robots.rate = abil.robot; robots.setCount(abil.robots);
  showBag();
}
const growth = new GrowthPanel({
  buy(id) {
    const p = nextPrice(levels, id);
    if (p === null || eco() < p || (online && !online.live)) return;
    levels[id]++; lastBuy = { id, t: time };
    online?.send({ t: 'buy', id });
    applyStats();
    const a = ability(id), special = a.special?.[levels[id]];
    if (special) sfx.special(); else sfx.buy();
    net.celebrate(special ? `${special}!` : `${a.name} ${a.show(a.values[levels[id]])}`);
    if (id === 'reach') player.flashReach();
  },
  undo() {
    if (!lastBuy || time - lastBuy.t > UNDO_SECONDS) return;
    levels[lastBuy.id]--; lastBuy = null;
    online?.send({ t: 'undo' });
    applyStats();
  },
  // 다시 찍기: 분리수거장에서만. 쓴 에코의 일부를 깎고 돌려받아 처음부터 다시 키운다
  refund() {
    if (!recycle.near || !spentOf(levels)) return;
    lostEco += spentOf(levels) * (1 - REFUND);
    levels = startLevels(); lastBuy = null;
    online?.send({ t: 'refund' });
    applyStats();
  },
});

const dex = new Dex(seen, onSeen, online ? () => online.send({ t: 'class' }) : undefined), badges = new BadgeCase(seen, onSeen);
const hud = new Hud({ map: () => setMap(true), grow: () => growth.win.toggle(), dex: () => dex.win.toggle(), badges: () => badges.win.toggle(), settings: () => options.win.toggle() });
/** 함께 하기의 내 이름과 고치기 가능 여부(join·rename 으로 바뀐다) */
const me = { name: '', made: undefined as number | undefined, renamed: false as boolean | undefined };
const options = new SettingsPanel(applyEffects, online ? () => { saveTicket(null); location.reload(); } : undefined,
  online ? { name: () => me.name, can: () => canRename(me, Date.now()), done: () => !!me.renamed, send: (name) => online.send({ t: 'rename', name }) } : undefined);
const wearHat = () => { player.setHat(settings.hat); sheet.syncHat(); };
hats.onPick = () => { wearHat(); online?.send({ t: 'hat', hat: settings.hat }); };
party.wait = () => mapOpen || winOpen() || recycle.busy;
// 호수 전체가 25·50·75·100% 를 넘는 순간 축하한다. 이어 하기로 시작했을 때 이미 넘은 것은 건너뛴다
let lakeStep = -1;
function checkLake() {
  const step = Math.floor(purityNow * 4 + 1e-6);
  if (lakeStep >= 0 && step > lakeStep) {
    const summary = step === 4 ? `내가 분리수거한 쓰레기 ${num(recycle.deposited)}개 · 번 에코 ${num(recycle.earned)} · 찾은 보물 ${num(record.treasures.reduce((a, b) => a + b, 0))}개 · 배지 ${num(record.badges.length)}개` : '';
    cheerLake(step * 25, Math.round(purityNow * initTotal), summary);
  }
  // 함께 하기에서 마무리 때 없었던 사람도 처음 들어왔을 때 한 번 축하한다
  else if (online && lakeStep < 0 && step === 4 && !seen.has('lake:100')) cheerLake(100, initTotal, '');
  if (step === 4 && !seen.has('lake:100')) { seen.add('lake:100'); onSeen(); }
  lakeStep = step;
}

// 지역 완료: 95%를 넘으면 캐릭터에서 퍼지는 물결이 남은 쓰레기를 걷어 내고 100%로 마무리한다. 에코와 기록에는 들어가지 않는다
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let finish: { left: { i: number; dist: number }[]; at: number; elapsed: number; nextField: number; reach: number } | null = null;
/** 마무리를 멈춘다(끝났거나, 디버그 패널이 호수를 바꿨을 때) */
function stopFinish() { finish = null; finishRing.clear(); }
function startFinish(x = player.x, y = player.y) {
  const left: { i: number; dist: number }[] = [];
  // 프레임마다 전체를 훑지 않도록 처음에 남은 자리만 모은다.
  for (let i = 0; i < slots.n; i++) if (slots.layers[i]) left.push({ i, dist: Math.hypot(slots.x[i] - x, slots.y[i] - y) });
  left.sort((a, b) => a.dist - b.dist);
  finishRing.position.set(x, y);
  sfx.wave();
  finish = { left, at: 0, elapsed: 0, nextField: 0.2, reach: Math.hypot(Math.max(x, WORLD.w - x), Math.max(y, WORLD.h - y)) };
}
function updateFinish(dt: number) {
  if (!finish) return;
  const progress = Math.min(1, (finish.elapsed += dt) / 5), radius = finish.reach * progress;
  while (finish.at < finish.left.length && finish.left[finish.at].dist <= radius) {
    const { i } = finish.left[finish.at++];
    if (!slots.layers[i]) continue;
    slots.layers[i] = 0; trash.sync(i); saveDirty = true;
  }
  if (progress === 1) { stopFinish(); fieldDirty = true; mapTimer = MAP_REFRESH; return; }
  if (finish.elapsed >= finish.nextField) { finish.nextField = finish.elapsed + 0.2; fieldDirty = true; }
  finishRing.clear();
  if (!reducedMotion.matches) finishRing.circle(0, 0, radius).stroke({ color: 0xaef5ff, width: 14, alpha: 0.8 });
}

// 입력: WASD/방향키·조이스틱 이동, 왼쪽 버튼(마우스)·스페이스·던지기 단추는 도구 전용, M 지도, T 키우기, B 도감, N 업적
const gainLog: { t: number; n: number }[] = []; // 최근 수거 기록 (초당 수거량 표시용)

/** 봉투나 에코가 바뀌었다. 표시는 프레임마다 hud.sync 가 고친다 */
function showBag(bump = false) {
  saveDirty = true; // 건지거나, 분리수거하거나, 능력을 바꿀 때마다 여기를 지난다
  if (bump) hud.bump();
}
applyStats();
player.showReach = true; // 사거리 원은 플레이 중에 늘 보인다

/**
 * 원 안에서 위에 놓인 것부터 power 개를 실제로 걷어 내 봉투에 담고, 날려 보낼 모습과 개수를 돌려준다.
 * 내 힘으로 들 수 있는 등급만, 봉투에 칸이 남아 있는 동안만 건진다. 황금 뜰채(golden)는 봉투 한도를 넘겨 담는다.
 */
function take(x: number, y: number, radius: number, power: number, golden = false): Haul {
  const { hits, heavy, need } = collect(slots, x, y, radius, power, abil.power, golden ? Infinity : recycle.free);
  return gather(hits.map((h) => ({ ...h, left: slots.layers[h.i] })), heavy, need, golden);
}
/** 걷힌 것(left = 그 자리에 남은 개수)을 봉투와 기록에 넣고 화면을 고친다 */
function gather(hits: { i: number; take: number; left: number }[], heavy: number, need: number, golden: boolean): Haul {
  const items = hits.map((h) => trash.snapshot(h.i)); // 걷히기 전 맨 위 모습을 날려 보낸다
  let pieces = 0, grade = 0;
  for (const h of hits) {
    grade = Math.max(grade, slots.grade[h.i]);
    const left = h.left, gem = treasureAt(slots, h.i);
    slots.layers[h.i] = Math.min(slots.layers[h.i], left);
    for (let l = left + h.take; l > left; l--) recycle.add(typeAt(slots, h.i, l), 1);
    // 숨은 보물: 그 겹을 걷어 내면 나온다. 봉투에 들어가지 않고 바로 에코가 오른다
    if (gem && gem.layer > left && gem.layer <= left + h.take) {
      extraEco += TREASURES[gem.kind].value;
      record.treasures[gem.kind]++;
      treasure.show(gem.kind, slots.x[h.i], slots.y[h.i]);
      sfx.treasure();
    }
    pieces += h.take;
    trash.sync(h.i);
  }
  if (pieces) {
    fieldDirty = true;
    gainLog.push({ t: time, n: pieces });
    record.best = Math.max(record.best, pieces);
    if (!online) panel.showPurity(totalPurity(slots));
    showBag(true);
  }
  if (pieces) sfx.splash(pieces, grade); else if (heavy) sfx.heavy(); else sfx.plop();
  if (pieces && golden) sfx.golden();
  return { items, score: pieces, grade, need: !pieces && heavy ? need : undefined };
}
const canvas = app.canvas, cursor = new Cursor(canvas);
const keys = new Set<string>();
let pointer = { x: 0, y: 0 };
canvas.addEventListener('pointermove', (e) => { pointer = { x: e.offsetX, y: e.offsetY }; });
// 계산기의 두 가정(뜰채 사용 60%, 왕복 시간)을 실제 플레이에서 잰다. 던지기와 던지기 사이를 한 구간으로 보고, 그사이 봉투를 비웠으면 왕복이다
const real = { since: Infinity, dumps: 0, use: 0, idle: 0, trip: 0, trips: 0 };
function measure() {
  const { since } = real;
  if (since <= 60) { // 더 길면 자리를 비운 것으로 보고 버린다
    const cycle = Math.min(since, throwCycle(abil));
    real.use += cycle;
    if (recycle.dumps > real.dumps) { real.trip += since - cycle; real.trips++; } else real.idle += since - cycle;
  }
  real.since = 0; real.dumps = recycle.dumps;
}
/** 키보드·터치로 던질 곳: 건질 것이 가장 많은 물. 걸어온 쪽(바라보는 쪽)을 먼저 친다. 물이 없으면 null */
function autoAim() {
  const spots: { x: number; y: number; w: number; n: number }[] = [];
  for (let i = -6; i <= 6; i++) for (const f of [0.95, 0.7, 0.45]) {
    const a = player.heading + (i * Math.PI) / 6, x = player.x + Math.cos(a) * player.reach * f, y = player.y + Math.sin(a) * player.reach * f;
    if (isWater(x, y)) spots.push({ x, y, w: 1 - (Math.abs(i) / 6) * 0.7, n: 0 });
  }
  if (!spots.length) return null;
  // 슬롯을 한 번만 훑어 사거리 안의 것을 후보마다 센다(후보마다 amountIn 을 부르면 10만 자리를 여러 번 돈다)
  const R = player.reach + abil.radius, r2 = abil.radius * abil.radius;
  for (let i = 0; i < slots.n; i++) {
    if (!slots.layers[i] || slots.grade[i] > abil.power) continue;
    const x = slots.x[i], y = slots.y[i];
    if (Math.abs(x - player.x) > R || Math.abs(y - player.y) > R) continue;
    for (const s of spots) if ((x - s.x) ** 2 + (y - s.y) ** 2 <= r2) s.n++;
  }
  return spots.reduce((a, b) => ((b.n + 0.01) * b.w > (a.n + 0.01) * a.w ? b : a));
}
let holdBy: 'mouse' | 'key' | 'pad' | null = null; // 누르고 있는 것(마우스는 가리킨 곳, 나머지는 autoAim)
function holdThrow(by: 'key' | 'pad', down: boolean) {
  if (!down) { if (holdBy === by) holding = false; return; }
  if (!started || mapOpen) return;
  if (recycle.free === 0) { hud.shake(); sfx.full(); return; }
  holding = true; holdBy = by;
  const w = net.busy ? null : autoAim();
  if (w) throwAt(w);
}
const pad = new TouchPad();
pad.onThrow = (down) => holdThrow('pad', down);
/** 게임 자리 w로 던진다. 던질 수 없는 곳이거나 아직 준비되지 않았으면 아무 일도 없다 */
function throwAt(w: { x: number; y: number }) {
  if (net.busy || !isWater(w.x, w.y) || !player.inReach(w.x, w.y) || (online && !online.live)) return;
  if (online) {
    const at = performance.now();
    measure(); sfx.throw();
    reply = null; waiting = true;
    tellMove(); online.send({ t: 'cast', x: w.x, y: w.y });
    // 결과는 서버가 정한다. 꽂히는 순간까지 오지 않았으면 물 위에서 기다린다
    net.cast(w.x, w.y, abil.radius, () => {
      if (!reply && performance.now() - at < 4000) return null;
      const m = reply;
      waiting = false; reply = null;
      return m && m !== 'miss' ? land(m) : { items: [], score: 0 };
    });
    return;
  }
  // 황금 뜰채: 가끔 금빛으로 날아가 세 배로, 더 넓게 건진다
  const golden = Math.random() < abil.luck, { radius, haul } = abil;
  record.throws++; if (golden) record.goldens++;
  measure();
  sfx.throw();
  // 뜰채가 물에 꽂히는 순간에 실제로 걷어 낸다
  net.cast(w.x, w.y, radius, () => take(w.x, w.y, golden ? radius * GOLD_RADIUS : radius, golden ? haul * GOLDEN : haul, golden), golden);
}
// 함께 하기: 내가 던진 결과. 기다리는 중(waiting)에 오면 꽂힐 때 쓰고, 늦게 오면 바로 담는다
let reply: HaulMsg | 'miss' | null = null, waiting = false;
const triples = (f: number[]) => Array.from({ length: f.length / 3 }, (_, k) => ({ i: f[k * 3], take: f[k * 3 + 1], left: f[k * 3 + 2] }));
function land(m: HaulMsg) {
  record.throws++; if (m.gold) record.goldens++;
  return gather(triples(m.hits), m.heavy, m.need, m.gold);
}
/** 친구가 걷은 것을 호수에서 치운다 */
function clear(m: HaulMsg) {
  const hits = triples(m.hits).filter((h) => slots.layers[h.i] > h.left), items = hits.slice(0, 5).map((h) => trash.snapshot(h.i));
  for (const h of hits) { slots.layers[h.i] = h.left; trash.sync(h.i); }
  fieldSoon ||= hits.length > 0;
  return items;
}
let fieldSoon = false, fieldWait = 0; // 친구들이 걷은 것은 모아서 정화율을 다시 센다(전체를 훑어 무겁다)
let told = { x: 0, y: 0, f: 0 }, tellTimer = 0;
function tellMove() {
  if (player.x === told.x && player.y === told.y && player.face === told.f) return;
  told = { x: player.x, y: player.y, f: player.face };
  online?.send({ t: 'mv', ...told });
}
/** 서버에 있는 내 기록으로 맞춘다 */
function loadMe(me: Me) {
  levels = cleanLevels(me.levels); extraEco = me.extraEco; lostEco = me.lostEco; lastBuy = null;
  recycle.restore(me.recycle); robots.reset();
  Object.assign(record, { ...me.record, treasures: [...me.record.treasures], badges: [...me.record.badges] });
  seen.clear(); for (const k of me.record.seen) seen.add(k);
  applyStats(); checkBadges(true);
}
if (online) {
  const leave = () => { holding = false; keys.clear(); app.ticker.stop(); };
  online.busy = () => holding;
  online.onPause = (why) => { leave(); showPause(why, () => online.resume()); };
  recycle.onOut = (how, counts) => { tellMove(); online.send({ t: how, counts }); };
  online.onJoin = (j) => {
    if (j.key !== slotsKey(slots)) { online.quit(); online.onNo('게임이 새로 바뀌었어요. 페이지를 새로 고쳐 주세요.', false); return; }
    stopFinish(); fieldSoon = false; lakeStep = -1;
    slots.layers.set(j.layers); trash.syncAll(); fieldDirty = true; mapTimer = MAP_REFRESH;
    if (waiting) reply = 'miss';
    friends.reset(j.others);
    settings.hat = j.me.hat; saveSettings(); wearHat();
    Object.assign(me, { name: j.me.name, made: j.me.made, renamed: j.me.renamed });
    player.setName(j.me.name, 0xffe04f); player.place(j.me.x, j.me.y); told = { x: j.me.x, y: j.me.y, f: player.face };
    if (!mapOpen) camera.play(player.x, player.y);
    loadMe(j.me);
    closeStart(); showPause(null, () => {});
    started = true; startAudio(); app.ticker.start();
    myId = j.id;
    // 들어간 뒤에 거절되면(참가 코드가 바뀌었거나 캐릭터가 없어졌다) 시작 화면부터
    online.onNo = online.onLobby = () => location.reload();
  };
  online.onMessage = (m) => {
    switch (m.t) {
      case 'in': friends.add(m.who); break;
      case 'out': friends.remove(m.id); break;
      case 'mv': for (const [id, x, y, f] of m.p) friends.move(id, x, y, f); break;
      case 'look': friends.look(m.id, m); break;
      case 'haul':
        if (m.id !== myId) friends.cast(m, !mapOpen && !document.hidden, () => clear(m));
        else if (waiting) { reply = m; net.gild(m.gold); } else land(m);
        break;
      case 'miss': if (waiting) reply = 'miss'; break;
      case 'finish': startFinish(m.x, m.y); break;
      case 'pos': player.place(m.x, m.y); break;
      case 'sync': loadMe(m.me); break;
      case 'class': dex.setClass(m); break;
      case 'name': friends.rename(m.id, m.name); break;
      case 'rename':
        if (m.ok && m.name) {
          me.name = m.name; me.renamed = true; player.setName(m.name, 0xffe04f);
          const t = loadTicket(); if (t) saveTicket({ ...t, name: m.name });
        }
        options.renamed(m.ok, m.why);
        break;
    }
  };
}
let myId = 0;
let holding = false; // 누르고 있는 동안(연사 능력)
canvas.addEventListener('pointerdown', (e) => {
  (document.activeElement as HTMLElement | null)?.blur(); // 슬라이더가 방향키를 가로채지 않게
  if (mapOpen) return; // 지도는 보기 전용
  if (recycle.free === 0) { // 봉투가 꽉 찼다: 표시를 흔들어 알려 준다
    hud.shake(); sfx.full();
    return;
  }
  holding = true; holdBy = 'mouse';
  pointer = { x: e.offsetX, y: e.offsetY };
  throwAt(camera.toWorld(e.offsetX, e.offsetY));
});
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { if (holdBy === 'mouse') holding = false; });
window.addEventListener('blur', () => { holding = false; });
window.addEventListener('keydown', (e) => {
  const k = keyName(e);
  if (!started || (e.target instanceof HTMLInputElement && k !== 'escape')) return;
  if (k === ' ' && !(e.target instanceof HTMLButtonElement)) e.preventDefault(); // 스페이스가 화면을 내리지 않게
  if (e.repeat) { if (k.startsWith('arrow')) e.preventDefault(); return; }
  if (e.code === 'Space') holdThrow('key', true);
  // 한글 입력 상태에서도 되도록 자판 위치로 본다
  if (e.code === 'KeyM' || (k === 'escape' && mapOpen)) setMap(!mapOpen);
  else if (k === 'escape') { if (!closeWins()) options.win.toggle(true); }
  else if (!mapOpen && e.code === 'KeyT') growth.win.toggle();
  else if (!mapOpen && e.code === 'KeyB') dex.win.toggle();
  else if (!mapOpen && e.code === 'KeyN') badges.win.toggle();
  keys.add(k);
  if (k.startsWith('arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys.delete(keyName(e)); if (e.code === 'Space') holdThrow('key', false); });
/** 한글 입력 상태에서도 WASD 가 되도록 글쇠 자리(code)로 이름을 정한다 */
function keyName(e: KeyboardEvent) { return e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase(); }
window.addEventListener('blur', () => keys.clear());

// 화면 전체 분위기: 브라우저가 캔버스 위에 덧입히는 색 보정과 햇살이라 게임 렌더링 비용이 없다.
// 오염 상태는 채도가 조금 낮고, 정화될수록 선명해진다. 어둠은 물 위에만 깐다(water.ts 의 hazeTex): 화면 전체를 어둡게 하면 땅이 밤처럼 보인다.
const sunEl = document.getElementById('sun')!, lightEl = document.getElementById('light')!;
let purityNow = 0, sunny = 0, moodKey = '';
function applyMood(purity: number, sun: number) {
  const key = purity.toFixed(2) + sun.toFixed(2) + settings.light;
  if (key === moodKey) return; // 값이 바뀔 때만 스타일을 건드린다
  moodKey = key;
  // 화창함은 밝기를 올리는 대신 채도와 대비로 낸다(밝기와 빛 막을 겹치면 화면이 뿌옇게 뜬다)
  canvas.style.filter = settings.light ? '' : `saturate(${(0.9 + 0.1 * purity + 0.3 * sun).toFixed(3)}) brightness(${(1 + 0.02 * sun).toFixed(3)}) contrast(${(1 + 0.1 * sun).toFixed(3)})`;
  sunEl.style.opacity = (0.6 * sun).toFixed(2);
  lightEl.style.opacity = (1 - 0.3 * sun).toFixed(2);
}

// 시작 화면: 첫 화면을 그리고 나면 단추를 달고, 누를 때까지 게임을 세워 둔다
let started = false;
function ready() {
  const p = totalPurity(slots), resume = record.throws > 0 || recycle.deposited > 0 || spentOf(levels) > 0;
  app.ticker.stop();
  if (online) { showJoin(online); return; }
  showStart(resume ? `호수 ${Math.floor(p * 100 + 1e-6)}% · 에코 ${num(eco())} · 배지 ${record.badges.length}개` : '', () => { started = true; startAudio(); app.ticker.start(); }, wipe);
}

// 프레임 루프와 성능 표시
let time = 0, frames = 0, msSum = 0, msMax = 0, statTimer = 0, firstFrames = 0, aimTimer = 0, badgeTimer = 0, newDex = 0, newMedals = 0, fullTime = 0, tooHeavy = false;
let waterInReach = false;
app.ticker.add((ticker) => {
  if (firstFrames < 2 && ++firstFrames === 2) { lap('첫 화면 그리기'); ready(); console.log('로딩(ms)', JSON.stringify(laps)); Object.assign(window, { __laps: laps }); }
  const ms = ticker.elapsedMS, dt = Math.min(0.1, ms / 1000);
  time += dt;
  if (mapOpen) {
    sheet.place(camera, player);
    if (online) sheet.friends(camera, friends.list);
    if ((mapTimer += dt) >= MAP_REFRESH) { if (trash.changed) shootMap(); else mapTimer = 0; }
  } else {
    player.update(dt, keys, pad.stick);
    camera.follow(player.x, player.y, dt, camera.leadFor(pointer.x, pointer.y, player.reach));
    trash.cull(camera.view, camera.scale * app.renderer.resolution);
    trash.bob(time, camera.view);
    propsView.update(time, camera.view, ambient.container.visible);
  }
  updateFinish(dt);
  if (online) {
    friends.update(dt, time);
    if ((tellTimer += dt) >= 0.1) { tellTimer = 0; tellMove(); }
    if ((seenTimer += dt) >= 2 && seenDirty) { seenTimer = 0; seenDirty = false; online.send({ t: 'seen', badges: record.badges, seen: [...seen] }); }
    if ((fieldWait -= dt) <= 0 && fieldSoon) { fieldSoon = false; fieldWait = 0.4; fieldDirty = true; }
  }
  if (fieldDirty) {
    computeField(slots, field); water.setField(field); purityNow = totalPurity(slots); fieldDirty = false;
    if (!finish || purityNow < 1) checkLake();
    if (!online && !finish && purityNow >= 0.95 && purityNow < 1) startFinish();
  }
  water.update(time, camera.scale);
  // 화창함: 정화율 55%부터 서서히 올라 100%에서 최대. 화면 전체의 색감과 햇살도 같이 바꾼다.
  const sunTarget = Math.max(0, Math.min(1, (purityNow - 0.55) / 0.45));
  sunny += (sunTarget - sunny) * Math.min(1, dt * 1.5);
  ambient.update(time, sunny);
  applyMood(purityNow, sunny);
  updateNature(dt, purityNow);
  life.update(time, dt, field);
  animals.update(dt, field);
  if (saveDirty && (saveTimer += dt) >= SAVE_EVERY) saveNow();
  if (mapOpen) return stats(ms);
  real.since += dt;
  net.update(dt);
  // 연사: 되감기를 끝까지 키우면 누르고 있는 동안 계속 던진다. 봉투가 차면 멈춘다
  if (holding && abil.auto && recycle.free > 0 && !net.busy) {
    const w = holdBy === 'mouse' ? camera.toWorld(pointer.x, pointer.y) : autoAim();
    if (w) throwAt(w);
  }
  recycle.update(dt, showBag);
  robots.update(dt, time, showBag);
  treasure.update(dt);

  const aim = camera.toWorld(pointer.x, pointer.y), usable = player.inReach(aim.x, aim.y) && isWater(aim.x, aim.y);
  // 조준 원: 건질 수 있는 것은 없고 너무 무거운 것만 있으면 추가 붙는다. 원 안을 세는 일은 무거워서 0.2초에 한 번만 한다
  if ((aimTimer -= dt) <= 0) {
    aimTimer = 0.2; const a = amountIn(slots, aim.x, aim.y, abil.radius, abil.power); tooHeavy = !a.spots && a.heavy > 0;
    if (record.throws === 0) {
      waterInReach = false;
      for (let i = 0; i < 16 && !waterInReach; i++) {
        const a = i * Math.PI / 8, dx = Math.cos(a) * player.reach, dy = Math.sin(a) * player.reach;
        waterInReach = isWater(player.x + dx * 0.95, player.y + dy * 0.95) || isWater(player.x + dx * 0.6, player.y + dy * 0.6);
      }
    }
  }
  const full = recycle.free === 0, state: Aim = full ? 'full' : !isWater(aim.x, aim.y) ? 'land' : !usable ? 'far' : tooHeavy ? 'heavy' : 'ok';
  cursor.sync(pointer.x, pointer.y, abil.radius * camera.scale, state, net.ready, abil.netTier);
  // 봉투가 가득 찬 채로 잠깐 지나면 가까운 분리수거장으로 안내한다(로봇이 금방 덜어 가면 뜨지 않는다)
  fullTime = full && !recycle.near ? fullTime + dt : 0;
  if (fullTime > 0.5) {
    const c = RECYCLE_SPOTS.reduce((a, b) => (Math.hypot(b.x - player.x, b.y - player.y) < Math.hypot(a.x - player.x, a.y - player.y) ? b : a)), me = camera.toScreen(player.x, player.y - 20), dx = c.x - player.x, dy = c.y - player.y;
    hud.guide({ sx: me.x, sy: me.y, dx, dy, dist: Math.hypot(dx, dy) });
  } else hud.guide(null);
  if ((badgeTimer += dt) >= 0.5) { badgeTimer = 0; checkBadges(); const t = tally(); newDex = dex.fresh(t); newMedals = badges.fresh(t); }
  const t = tally(), e = eco(), can = affordable(levels, e);
  hud.sync({ eco: e, bag: recycle.total, capacity: recycle.capacity, purity: purityNow, can, newDex, newBadges: newMedals });
  hud.tip(guideTip(waterInReach, can));
  dex.sync(t); badges.sync(t);
  growth.sync({ levels, eco: e, canUndo: !!lastBuy && time - lastBuy.t <= UNDO_SECONDS, near: recycle.near });
  stats(ms);
});

// 처음 5분 안내: 걷기·던지기 → 봉투와 분리수거장 → 키우기 → 도감 → 지도. 도감과 지도는 한 번 열면 이 브라우저에 적어 둔다
const GUIDE_KEY = 'lake.guide.v1';
const guideSeen: { dex?: boolean; map?: boolean } = (() => { try { return JSON.parse(localStorage.getItem(GUIDE_KEY) ?? '{}') ?? {}; } catch { return {}; } })();
function markGuide(k: 'dex' | 'map') {
  if (guideSeen[k]) return;
  guideSeen[k] = true;
  try { localStorage.setItem(GUIDE_KEY, JSON.stringify(guideSeen)); } catch { /* 막힌 곳에서는 이번 판만 */ }
}
function guideTip(waterInReach: boolean, can: number) {
  const touch = document.body.classList.contains('touch'), key = (k: string, name: string) => (touch ? `${name} 단추` : `${k}(${name})`);
  if (dex.win.open) markGuide('dex');
  if (record.throws === 0) return waterInReach ? `1/5 물 위의 쓰레기를 누르거나 ${touch ? '던지기 단추' : '스페이스'}를 누르세요.` : `1/5 ${touch ? '조이스틱' : 'WASD나 방향키'}로 물가까지 걸어가세요.`;
  if (recycle.deposited === 0) return recycle.total > 0 ? '2/5 봉투가 차면 화살표가 분리수거장으로 안내해요. 먼저 가서 비워도 돼요.' : '2/5 쓰레기를 건져 봉투에 모으세요.';
  if (lostEco === 0 && spentOf(levels) === 0) return can > 0 ? `3/5 에코가 모였어요! ${key('T', '키우기')}로 능력을 키우세요.` : '3/5 분리수거할수록 에코가 쌓여요. 에코로 능력을 키울 수 있어요.';
  if (!guideSeen.dex) return `4/5 ${key('B', '도감')}에서 모은 쓰레기와 버리는 법을 살펴봐요.`;
  if (!guideSeen.map) return `5/5 ${key('M', '지도')}로 호수 전체와 다른 분리수거장을 찾아봐요.`;
  return '';
}

function stats(ms: number) {
  frames++; msSum += ms; msMax = Math.max(msMax, ms); statTimer += ms;
  if (statTimer >= 500) {
    // 균형의 잣대: 도구마다 초당 몇 개를 걷는가, 그리고 커서 자리를 몇 번 만에 깨끗하게 하는가
    const aim = camera.toWorld(pointer.x, pointer.y), perSec = abil.haul / throwCycle(abil), here = amountIn(slots, aim.x, aim.y, abil.radius, abil.power);
    while (gainLog.length && gainLog[0].t < time - 10) gainLog.shift();
    showBag();
    panel.setStats([
      `FPS        ${(1000 / (msSum / frames)).toFixed(0)}`,
      `프레임     평균 ${(msSum / frames).toFixed(1)}ms / 최악 ${msMax.toFixed(1)}ms`,
      `쓰레기     ${trash.visibleCount.toLocaleString()} / ${slots.n.toLocaleString()} 자리`,
      `쌓인 양    처음 ${initTotal.toLocaleString()}개 (자리당 ${(initTotal / slots.n).toFixed(1)})`,
      `정화율     ${(totalPurity(slots) * 100).toFixed(1)}%`,
      `── 뜰채 ──`,
      `힘 ${abil.power}등급 · 범위 ${abil.radius} · 사거리 ${abil.reach}`,
      `${abil.haul}개씩 ${throwCycle(abil).toFixed(2)}초마다 = 초당 ${perSec.toFixed(1)}개`,
      `황금 뜰채 ${Math.round(abil.luck * 100)}%`,
      `── 커서 자리 ──`,
      `${here.spots}곳에 ${here.pieces}개 쌓임${here.heavy ? ` · 너무 무거운 곳 ${here.heavy}` : ''}`,
      `${Math.ceil(here.pieces / abil.haul)}번 던지면 깨끗`,
      `실제 수거 초당 ${(gainLog.reduce((a, g) => a + g.n, 0) / 10).toFixed(1)}개`,
      `실측 뜰채 사용 ${real.use ? Math.round((real.use / (real.use + real.idle)) * 100) : '-'}% (가정 60%)`,
      `실측 왕복 평균 ${real.trips ? (real.trip / real.trips).toFixed(1) : '-'}초 (${real.trips}번)`,
      `── 나르기 ──`,
      `봉투 ${recycle.capacity}칸 · 이동 ${player.speed}`,
      `로봇 ${abil.robots}대 · 초당 ${abil.robot}칸`,
      `── 에코 ──`,
      `잔액 ${Math.floor(eco()).toLocaleString()} · 번 것 ${Math.round(recycle.earned).toLocaleString()}`,
      `쓴 것 ${spentOf(levels).toLocaleString()} · 깎인 것 ${Math.round(lostEco).toLocaleString()}`,
      `분리수거 ${Math.round(recycle.deposited).toLocaleString()}개`,
      `── 화면 ──`,
      `배율       ${camera.zoom.toFixed(2)}배 (${camera.scale.toFixed(2)}px/단위)`,
      `화면       ${app.screen.width}×${app.screen.height} @${app.renderer.resolution}`,
      usingPlaceholders ? '그림       임시 도형 (아틀라스 없음)' : '그림       아틀라스',
    ].join('\n'));
    frames = 0; msSum = 0; msMax = 0; statTimer = 0;
  }
}
