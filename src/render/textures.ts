import { Assets, Texture, type Spritesheet } from 'pixi.js';

let atlas: Record<string, Texture> = {};
const placeholders = new Map<string, Texture>();
export let usingPlaceholders = true;

/** 수채화 바탕 질감. 없는 것은 undefined 이고, 그리는 쪽에서 단색으로 대신한다. */
export interface Paint { grass?: HTMLCanvasElement; path?: HTMLCanvasElement; water?: HTMLCanvasElement; wood?: HTMLCanvasElement }

/** 상하좌우로 뒤집어 이어 붙여, 어떤 그림이든 이음매 없이 반복되는 타일로 만든다. */
function mirrorTile(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = img.width * 2; c.height = img.height * 2;
  const ctx = c.getContext('2d')!;
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    ctx.setTransform(sx, 0, 0, sy, img.width, img.height);
    ctx.drawImage(img, 0, 0);
  }
  return c;
}

function loadPaint(name: string) {
  return new Promise<HTMLCanvasElement | undefined>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(mirrorTile(img));
    img.onerror = () => resolve(undefined);
    img.src = `textures/${name}.jpg`;
  });
}

/** 아틀라스와 바탕 질감을 읽는다. 아틀라스가 없으면 색 도형으로 대신해 그림 없이도 구조를 확인할 수 있다. */
export async function loadTextures(): Promise<Paint> {
  const [grass, path, water, wood] = await Promise.all(['grass', 'path', 'water', 'wood'].map(loadPaint));
  const head = await fetch('sprites/atlas.json', { method: 'HEAD' }).catch(() => null);
  // 개발 서버는 없는 경로에도 index.html 을 200으로 주므로 형식까지 확인한다
  if (head?.ok && head.headers.get('content-type')?.includes('json')) {
    const sheet = (await Assets.load('sprites/atlas.json')) as Spritesheet;
    atlas = sheet.textures;
    usingPlaceholders = false;
  }
  return { grass, path, water, wood };
}

function placeholder(name: string) {
  let t = placeholders.get(name);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const ctx = c.getContext('2d')!;
    let hue = 0;
    for (const ch of name) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
    ctx.fillStyle = `hsl(${hue},55%,60%)`; ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(6, 10, 36, 28, 8); ctx.fill(); ctx.stroke();
    placeholders.set(name, (t = Texture.from(c)));
  }
  return t;
}

export function hasTex(name: string) {
  return name in atlas;
}

export function tex(name: string) {
  return atlas[name] ?? placeholder(name);
}
