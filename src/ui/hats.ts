// 모자 고르기: 시작 화면과 설정 창이 같이 쓴다. 고르면 바로 쓰고 이 브라우저에 남는다.
import { HATS } from '../hats';
import { saveSettings, settings } from '../settings';
import { hatFit } from '../player';
import { tex } from '../render/textures';
import { button, el, icon, paintIcon } from './dom';

/** 모자를 바꾼 것을 게임에 알린다. main.ts 가 정한다 */
export const hats = { onPick: () => {} };

/** preview = 고른 모자를 쓴 내 모습을 옆에 크게 보인다(처음 고르는 화면) */
export function hatPicker(parent: HTMLElement, size: number, preview = false) {
  let wrap = parent, me: (() => void) | null = null;
  if (preview) {
    const pick = el('div', parent, '', 'pick');
    me = figure(el('div', pick, '', 'me'));
    wrap = el('div', pick);
    el('b', wrap, '내 모자를 골라요', 'pickt');
  }
  const box = el('div', wrap, '', 'hats'), all: [string, HTMLElement][] = [];
  const show = () => { for (const [name, b] of all) b.setAttribute('aria-pressed', String(name === settings.hat)); me?.(); };
  for (const [name, label] of Object.entries(HATS)) {
    const b = button(box, () => { settings.hat = name; saveSettings(); show(); hats.onPick(); });
    b.title = label; b.setAttribute('aria-label', `${label} 모자`);
    icon(b, name, size);
    all.push([name, b]);
  }
  show();
  return show;
}

/** 몸 위에 지금 모자를 얹은 그림. 게임의 Player.setHat 과 같은 자리에 둔다 */
function figure(box: HTMLElement) {
  const P = 110, body = tex('player').frame, k = P / body.height, top = 0.22 * P; // 모자가 몸 위로 삐져나갈 몫
  box.style.cssText = `position:relative;width:${P * 0.9}px;height:${P + top}px`;
  const b = icon(box, 'player', P), h = el('i', box);
  b.style.position = 'absolute';
  b.style.left = `${(P * 0.9 - body.width * k) / 2}px`; b.style.top = `${top}px`;
  return () => {
    const fit = hatFit(settings.hat), f = tex(settings.hat).frame, w = f.width * fit.scale * k, hh = f.height * fit.scale * k;
    paintIcon(h, settings.hat, Math.max(w, hh));
    h.style.position = 'absolute'; // paintIcon 이 스타일을 새로 쓰므로 그 뒤에 자리를 준다
    h.style.left = `${(P * 0.9 - w) / 2}px`; h.style.top = `${top + fit.y * P - hh}px`;
  };
}
