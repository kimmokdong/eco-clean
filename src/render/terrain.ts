// 육상 바닥(풀밭, 둘레길, 섬, 다리)을 캔버스에 한 번 그려 텍스처 몇 장(조각)으로 만든다.
// 호수와 물길 자리는 뚫어 두어 아래의 물 레이어가 비친다.
// 수채화 느낌은 모두 여기서 미리 구워 넣는다(질감 타일, 번진 가장자리, 물감 고임, 종이 결).
// 실행 중에는 그림 몇 장을 그릴 뿐이라 크롬북에 부담이 없다.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { BRIDGES, BRIDGE_HALF, FORDS, ISLANDS, PATHS, PLAZA, RANGE, RANGE_H, RANGE_W, RECYCLE_SPOTS, SHORE, STREAMS, STREAM_HALF, TRAIL, TRAIL_LINE, islandEdge, mulberry32, pushOut, type Line } from '../map/lakeMap';
import type { Prop } from '../map/props';
import type { Paint } from './textures';

// 텍스처 픽셀 밀도와 조각 수. 6400×3700 단위를 2×2 조각으로 나눠 굽는다(조각 하나 3200×1850px, 기기 최대 텍스처 4096 이내).
// 통째로 한 장에 구우면 굽는 동안 캔버스 두 장이 200MB 가까이 잡힌다. 조각마다 같은 그림을 다시 그리되 그 조각만 남긴다.
const PX = 1, COLS = 2, ROWS = 2;
// 조각 둘레에 덧그리는 여백(px). 흐림 효과와 확대 보간이 이음매에서 끊기지 않게 한다.
const PAD = 16;
// 옛 맵(3400×2100) 대비 넓이. 얼룩과 붓 자국 개수를 같은 밀도로 맞춘다.
const AREA = (RANGE_W * RANGE_H) / (3400 * 2100);
type Ctx = CanvasRenderingContext2D;

/** 손으로 그린 듯 살짝 흔들리는 닫힌 윤곽선. begin = false 면 지금 경로에 이어 붙인다(여러 윤곽을 한 번에 칠할 때). */
function outline(ctx: Ctx, l: Line, begin = true) {
  if (begin) ctx.beginPath();
  const w = pushOut(l, (i) => 2.6 * Math.sin(i * 1.9 + 1) + 1.8 * Math.sin(i * 3.7 + 2)), n = w.length;
  // 점 사이의 가운데를 지나는 부드러운 곡선으로 잇는다
  ctx.moveTo((w[n - 2] + w[0]) / 2, (w[n - 1] + w[1]) / 2);
  for (let i = 0; i < n; i += 2) ctx.quadraticCurveTo(w[i], w[i + 1], (w[i] + w[(i + 2) % n]) / 2, (w[i + 1] + w[(i + 3) % n]) / 2);
  ctx.closePath();
}

/** 질감 타일을 채움 무늬로 만든다. tileUnits = 원본 그림 한 장이 덮는 게임 단위. 질감이 없으면 단색. */
function wash(ctx: Ctx, tile: HTMLCanvasElement | undefined, fallback: string, tileUnits: number) {
  if (!tile) return fallback;
  const p = ctx.createPattern(tile, 'repeat')!;
  p.setTransform(new DOMMatrix().scale(tileUnits / (tile.width / 2)));
  return p;
}

/** 넓게 번진 색 얼룩 */
function blotches(ctx: Ctx, rnd: () => number, count: number, x0: number, y0: number, w: number, h: number, rMin: number, rMax: number) {
  const colors = ['214,232,120', '66,146,78', '92,182,150', '238,216,132'];
  for (let i = 0; i < count; i++) {
    const x = x0 + rnd() * w, y = y0 + rnd() * h, r = rMin + rnd() * (rMax - rMin);
    const c = colors[Math.floor(rnd() * colors.length)];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c},${0.1 + rnd() * 0.08})`); g.addColorStop(0.7, `rgba(${c},0.06)`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function shadows(ctx: Ctx, props: Prop[], onIsland: boolean) {
  ctx.fillStyle = 'rgba(24,62,58,0.36)';
  for (const p of props) {
    if ((islandEdge(p.x, p.y) < 0) !== onIsland) continue;
    ctx.beginPath();
    // 해가 왼쪽 위에 있으므로 그림자는 오른쪽 아래로 길게 눕는다
    ctx.ellipse(p.x + p.size * 0.24, p.y + p.size * 0.05, p.size * 0.46, p.size * 0.15, 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 수채화 선: 번진 진한 테두리(물감 고임) 위에 본색을 칠한다. 현재 경로를 쓴다. */
function paintStroke(ctx: Ctx, style: string | CanvasPattern, width: number, edge: string) {
  ctx.filter = 'blur(3px)';
  ctx.strokeStyle = edge; ctx.lineWidth = width + 9; ctx.stroke();
  ctx.filter = 'blur(1.2px)';
  ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
  ctx.filter = 'none';
}

type Soft = (blur: number, draw: (c: Ctx) => void) => void;
interface Plank { line: Line; half: number }

/**
 * 다리를 겹 순서로 그린다: 물에 드리운 그림자 → 나무 바탕 → 판자 결 → 난간과 말뚝.
 * 흐림은 겹마다 한 번만 건다. 흐림 필터는 도형 크기와 상관없이 한 번에 15ms 안팎이 들어서,
 * 말뚝마다 걸면 2천 번이 넘어 바닥 굽기에만 20초 넘게 걸린다(2026-11-24 측정).
 */
function planks(ctx: Ctx, soft: Soft, list: Plank[], wood: string | CanvasPattern, rnd: () => number) {
  // 휘어진 다리: 선의 점마다 양옆 난간 자리를 구해 두고, 이웃한 두 점 사이를 판자 하나로 본다
  const sides = list.map(({ line, half }) => {
    const n = line.length / 2, l: number[][] = [], r: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = line[b * 2] - line[a * 2], dy = line[b * 2 + 1] - line[a * 2 + 1], d = Math.hypot(dx, dy) || 1;
      l.push([line[i * 2] + (dy / d) * half, line[i * 2 + 1] - (dx / d) * half]); r.push([line[i * 2] - (dy / d) * half, line[i * 2 + 1] + (dx / d) * half]);
    }
    return { l, r };
  });
  const deck = (c: Ctx, dy = 0) => { c.beginPath(); for (const { l, r } of sides) { [...l, ...[...r].reverse()].forEach(([x, y], i) => (i ? c.lineTo(x, y + dy) : c.moveTo(x, y + dy))); c.closePath(); } };
  soft(5, (c) => { c.fillStyle = 'rgba(16,52,62,0.35)'; deck(c, 10); c.fill(); });
  soft(0.8, (c) => { c.fillStyle = wood; deck(c); c.fill(); });
  // 판자마다 농담을 달리해 손으로 칠한 느낌을 낸다
  for (const { l, r } of sides) for (let i = 0; i + 1 < l.length; i++) {
    ctx.beginPath(); ctx.moveTo(l[i][0], l[i][1]); ctx.lineTo(l[i + 1][0], l[i + 1][1]); ctx.lineTo(r[i + 1][0], r[i + 1][1]); ctx.lineTo(r[i][0], r[i][1]); ctx.closePath();
    ctx.fillStyle = rnd() < 0.5 ? `rgba(255,236,190,${rnd() * 0.16})` : `rgba(96,56,24,${rnd() * 0.16})`; ctx.fill();
    ctx.strokeStyle = `rgba(104,62,28,${0.35 + rnd() * 0.3})`; ctx.lineWidth = 1 + rnd();
    ctx.beginPath(); ctx.moveTo(l[i][0] + rnd() - 0.5, l[i][1]); ctx.lineTo(r[i][0] + rnd() - 0.5, r[i][1]); ctx.stroke();
  }
  soft(0.8, (c) => {
    c.strokeStyle = 'rgba(128,78,38,0.92)'; c.lineWidth = 7; c.lineCap = 'butt';
    for (const { l, r } of sides) for (const side of [l, r]) {
      c.beginPath(); side.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      for (let i = 0; i < side.length; i += i + 5 < side.length || i === side.length - 1 ? 4 : side.length - 1 - i) {
        const [x, y] = side[i];
        c.fillStyle = '#74471f'; c.beginPath(); c.arc(x, y, 6.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#cf9a62'; c.beginPath(); c.arc(x - 1.5, y - 1.5, 3, 0, Math.PI * 2); c.fill();
      }
    }
  });
}

/** 종이 결과 물감 알갱이: 어둡고 밝은 반투명 점 무늬 */
function grain(rnd: () => number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const dark = rnd() < 0.5;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = dark ? 40 : 255;
    img.data[i + 3] = rnd() ** 2 * (dark ? 46 : 38);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function buildTerrain(props: Prop[], paint: Paint): Container {
  const out = new Container();
  const tw = RANGE_W / COLS, th = RANGE_H / ROWS;
  const scratch = document.createElement('canvas'), paper = grain(mulberry32(12));
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const x0 = RANGE.x0 + col * tw, y0 = RANGE.y0 + row * th;
    const canvas = bakeTile(props, paint, scratch, paper, x0, y0, tw, th);
    const sprite = new Sprite(new Texture({ source: Texture.from(canvas).source, frame: new Rectangle(PAD, PAD, tw * PX, th * PX) }));
    sprite.position.set(x0, y0);
    sprite.scale.set(1 / PX);
    out.addChild(sprite);
  }
  return out;
}

/** 조각 하나를 굽는다. 좌표는 전부 게임 단위 그대로 쓰고 캔버스가 조각 밖을 잘라 낸다. 난수 순서가 같아 조각끼리 그림이 이어진다. */
function bakeTile(props: Prop[], paint: Paint, scratch: HTMLCanvasElement, paper: HTMLCanvasElement, x0: number, y0: number, tw: number, th: number) {
  const canvas = document.createElement('canvas');
  canvas.width = tw * PX + PAD * 2; canvas.height = th * PX + PAD * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(PX, 0, 0, PX, PAD - x0 * PX, PAD - y0 * PX);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const rnd = mulberry32(11);
  const grass = wash(ctx, paint.grass, '#7fc65b', 620);
  const sand = wash(ctx, paint.path, '#ecd8a0', 420);
  const wood = wash(ctx, paint.wood, '#d6a063', 150);
  const lake = () => outline(ctx, SHORE);
  // 같은 붓질은 한 경로에 모아 한 번에 칠한다(흐림 필터 횟수를 줄인다)
  const lines = (list: Line[]) => { ctx.beginPath(); for (const l of list) { ctx.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) ctx.lineTo(l[i], l[i + 1]); } };
  const ovals = (list: { x: number; y: number }[], rx: number, ry: number) => { ctx.beginPath(); for (const o of list) { ctx.moveTo(o.x + rx, o.y); ctx.ellipse(o.x, o.y, rx, ry, 0, 0, Math.PI * 2); } };
  // 작은 도형 수천 개에 하나씩 흐림 필터를 걸면 몇 초씩 걸린다. 보조 캔버스에 모아 그린 뒤 한 번에 흐려서 얹는다.
  scratch.width = canvas.width; scratch.height = canvas.height;
  const sctx = scratch.getContext('2d')!;
  const soft: Soft = (blur, draw) => {
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, scratch.width, scratch.height);
    sctx.setTransform(ctx.getTransform());
    draw(sctx);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(${blur * PX}px)`;
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
  };

  // 풀밭: 질감 타일 위에 넓은 색 얼룩과 작은 붓 자국
  ctx.fillStyle = grass;
  ctx.fillRect(RANGE.x0, RANGE.y0, RANGE_W, RANGE_H);
  blotches(ctx, rnd, Math.round(520 * AREA), RANGE.x0, RANGE.y0, RANGE_W, RANGE_H, 70, 260);
  soft(1, (c) => {
    for (let i = 0; i < 3200 * AREA; i++) {
      const x = RANGE.x0 + rnd() * RANGE_W, y = RANGE.y0 + rnd() * RANGE_H;
      c.fillStyle = `rgba(48,124,62,${0.1 + rnd() * 0.16})`;
      c.beginPath(); c.ellipse(x, y, 3 + rnd() * 7, 2 + rnd() * 4, rnd() * 3, 0, Math.PI * 2); c.fill();
    }
    for (let i = 0; i < 2200 * AREA; i++) {
      c.fillStyle = ['rgba(255,251,232,0.85)', 'rgba(255,226,122,0.85)', 'rgba(255,196,214,0.85)', 'rgba(255,255,255,0.85)'][i & 3];
      c.beginPath();
      c.arc(RANGE.x0 + rnd() * RANGE_W, RANGE.y0 + rnd() * RANGE_H, 1.6 + rnd() * 1.6, 0, Math.PI * 2);
      c.fill();
    }
  });

  // 흙길의 테두리는 둘레길 밑에 깔아, 만나는 자리에 길 끝이 자국으로 남지 않게 한다
  lines(PATHS); ctx.filter = 'blur(3px)'; ctx.strokeStyle = 'rgba(128,94,44,0.45)'; ctx.lineWidth = 53; ctx.stroke(); ctx.filter = 'none';
  // 둘레길
  outline(ctx, TRAIL_LINE);
  paintStroke(ctx, sand, TRAIL.half * 2, 'rgba(128,94,44,0.55)');
  ctx.filter = 'blur(9px)';
  ctx.strokeStyle = 'rgba(255,248,220,0.4)'; ctx.lineWidth = TRAIL.half; ctx.stroke();
  ctx.filter = 'none';

  // 호안과 물길의 흙·모래 띠 (안쪽 절반은 아래에서 잘려 나간다)
  lake(); paintStroke(ctx, sand, 20, 'rgba(104,80,44,0.85)');
  lines(STREAMS); paintStroke(ctx, sand, STREAM_HALF * 2 + 12, 'rgba(104,80,44,0.85)');
  soft(4, (c) => shadows(c, props, false));

  // 호수와 물길을 뚫는다. 가장자리를 살짝 번지게 해 물이 스며든 듯 보이게 한다.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = ctx.strokeStyle = '#000'; // 불투명해야 완전히 뚫린다
  ctx.filter = 'blur(2px)';
  lake(); ctx.fill();
  ctx.lineWidth = STREAM_HALF * 2;
  lines(STREAMS); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  lake();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.filter = 'none';

  // 섬: 모래 테두리, 풀밭, 얼룩. 이어서 다리 끝에서 둘레길로 가는 흙길의 모래(섬에는 길이 없다)
  ctx.beginPath();
  for (const is of ISLANDS) outline(ctx, is.pts, false);
  paintStroke(ctx, sand, 14, 'rgba(104,80,44,0.85)');
  ctx.fillStyle = grass; ctx.fill();
  ctx.save();
  ctx.clip();
  for (const is of ISLANDS) blotches(ctx, rnd, Math.round(is.size ** 2 / 2200), is.cx - is.size, is.cy - is.size, is.size * 2, is.size * 2, 50, 150);
  ctx.restore();
  lines(PATHS); ctx.filter = 'blur(1.2px)'; ctx.strokeStyle = sand; ctx.lineWidth = 44; ctx.stroke(); ctx.filter = 'none';
  // 분리수거장 바닥과 출발 광장: 번진 테두리 위에 모래색
  const pads = RECYCLE_SPOTS.map((c) => ({ x: c.x, y: c.y - 10 })), plaza = PLAZA;
  ctx.fillStyle = 'rgba(128,94,44,0.48)'; ctx.filter = 'blur(2.5px)';
  ovals(pads, 108, 26); ctx.fill();
  ovals([plaza], 66, 42); ctx.fill();
  ctx.fillStyle = sand; ctx.filter = 'blur(1px)';
  ovals(pads, 104, 23); ctx.fill();
  ovals([plaza], 63, 39); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 6;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3 + 0.25;
    ctx.moveTo(plaza.x + Math.cos(a) * 30, plaza.y + Math.sin(a) * 19);
    ctx.ellipse(plaza.x, plaza.y, 30, 19, 0, a, ((k + 1) * 2 * Math.PI) / 3 - 0.25);
  }
  ctx.stroke();
  ctx.filter = 'none';
  soft(4, (c) => shadows(c, props, true));

  // 다리: 물길을 넘는 둘레길의 작은 다리와 섬을 잇는 다리
  planks(ctx, soft, [...FORDS.map((line) => ({ line, half: TRAIL.half - 2 })), ...BRIDGES.map((line) => ({ line, half: BRIDGE_HALF }))], wood, rnd);

  // 종이 결: 이미 칠해진 곳에만 얹는다(뚫린 호수는 그대로 둔다)
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createPattern(paper, 'repeat')!;
  g.setTransform(new DOMMatrix().scale(1 / PX));
  ctx.fillStyle = g;
  ctx.fillRect(RANGE.x0, RANGE.y0, RANGE_W, RANGE_H);

  return canvas;
}
