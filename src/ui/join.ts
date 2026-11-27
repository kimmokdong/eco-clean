// 함께 하기의 시작 화면: 참가 코드 → 캐릭터 고르기나 만들기(모자, 이름). 이 기기에서 하던 캐릭터가 있으면 바로 이어 하기.
// 이름이 곧 계정이다(비밀번호 없음). 쉬는 중·다시 잇는 중 화면도 여기서 띄운다.
import { loadTicket, saveTicket, type Online, type Pause } from '../online';
import { NAME_RULE, cleanName } from '../protocol';
import { settings } from '../settings';
import { button, el, icon } from './dom';
import { hatPicker } from './hats';

export function showJoin(net: Online) {
  const root = document.getElementById('start')!, menu = root.querySelector<HTMLElement>('.menu')!;
  let back: () => void = code;
  const page = () => { menu.textContent = ''; };
  const say = (text: string) => { const p = menu.querySelector('.say') ?? el('p', menu, '', 'say'); p.textContent = text; };
  const wait = () => { page(); say('들어가는 중이에요…'); };
  const field = (label: string, max: number, go: (v: string) => void) => {
    const f = el('form', menu, '', 'field'), i = el('input', f);
    i.placeholder = label; i.setAttribute('aria-label', label); i.maxLength = max; i.autocomplete = 'off';
    f.onsubmit = (e) => { e.preventDefault(); go(i.value); };
    setTimeout(() => i.focus({ preventScroll: true }));
    return { form: f, input: i };
  };

  function first() {
    const t = loadTicket();
    if (!t) return code();
    page(); back = first;
    const b = button(menu, () => { wait(); net.enter(t.code, t.token); }, '', 'go who');
    icon(b, t.hat, 44); b.append(`${t.name} 이어 하기`);
    button(menu, code, '다른 캐릭터로 하기', 'sub');
    b.focus({ preventScroll: true });
  }
  function code() {
    page(); back = code;
    const go = (v: string) => { if (!v.trim()) return; wait(); net.enter(v.trim()); };
    const { form } = field('참가 코드', 20, go);
    el('button', form, '들어가기', 'go').type = 'submit';
    if (loadTicket()) button(menu, first, '돌아가기', 'sub');
  }
  function lobby(chars: { name: string; hat: string; on: boolean }[]) {
    if (!chars.length) return make([]);
    page(); back = () => lobby(chars);
    el('p', menu, '내 캐릭터를 골라요');
    const box = el('div', menu, '', 'chars');
    for (const c of chars) {
      const b = button(box, () => { wait(); net.send({ t: 'pick', name: c.name }); });
      icon(b, c.hat, 34); b.append(c.name);
      b.disabled = c.on; if (c.on) b.title = '지금 하고 있어요';
    }
    button(menu, () => make(chars), '새 캐릭터 만들기', 'go small');
  }
  function make(chars: { name: string; hat: string; on: boolean }[], typed = '') {
    page(); back = () => make(chars, typed);
    hatPicker(menu, 36, true);
    const go = (v: string) => {
      const name = cleanName(v);
      if (!NAME_RULE.test(name)) return say('이름은 한글, 영어, 숫자로 2~6글자예요.');
      check(chars, name);
    };
    const { form, input } = field('이름 (2~6글자)', 12, go);
    input.value = typed;
    el('button', form, '시작하기', 'go').type = 'submit';
    if (chars.length) button(menu, () => lobby(chars), '돌아가기', 'sub');
  }

  /** 만들기 전에 이름을 한 번 더 보여 준다(오타 막기). 바꾸는 것은 만든 날 한 번뿐이다 */
  function check(chars: { name: string; hat: string; on: boolean }[], name: string) {
    page(); back = () => make(chars, name);
    el('p', menu, '이 이름이 맞나요?');
    const who = el('div', menu, '', 'confirm');
    icon(who, settings.hat, 44); el('b', who, name);
    el('p', menu, '친구들에게 이 이름으로 보여요.', 'say');
    const row = el('div', menu, '', 'row');
    const ok = button(row, () => { wait(); net.send({ t: 'make', name, hat: settings.hat }); }, '맞아요', 'go');
    button(row, () => make(chars, name), '다시 쓸래요', 'sub');
    ok.focus({ preventScroll: true });
  }

  net.onLobby = lobby;
  net.onNo = (why, badCode) => {
    if (badCode) { saveTicket(null); code(); } else back();
    say(why);
  };
  first();
}

/** 들어갔다: 시작 화면을 치운다 */
export function closeStart() {
  const root = document.getElementById('start');
  if (!root) return;
  root.classList.add('off'); root.inert = true;
  setTimeout(() => root.remove(), 500);
}

let pause: HTMLElement | null = null;
/** 끊겼거나 쉬는 동안 화면을 덮는다. null 이면 치운다 */
export function showPause(why: Pause | null, resume: () => void) {
  pause?.remove(); pause = null;
  if (!why) return;
  pause = el('div', document.body, '', 'rest');
  const box = el('div', pause, '', 'paper');
  if (why === 'idle') { el('b', box, '쉬는 중이에요'); button(box, resume, '이어서 하기', 'buy').focus(); } else el('b', box, '다시 연결하고 있어요…');
}
