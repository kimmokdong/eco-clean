// 설정 창: 모자, 소리 크기, 화면 흔들림, 가벼운 화면, 전체 화면. 바꾸면 바로 적용되고 이 브라우저에 남는다
import { applyVolume, sfx } from '../audio';
import { saveSettings, settings } from '../settings';
import { Win, button, closeButton, el } from './dom';
import { NAME_RULE, cleanName } from '../protocol';

/** 함께 하기의 내 이름 고치기(만든 날 한 번) */
export interface Rename { name: () => string; can: () => boolean; done: () => boolean; send: (name: string) => void }
import { hatPicker } from './hats';

export class SettingsPanel {
  readonly win = new Win(document.getElementById('settings')!);

  /** onLight: 가벼운 화면을 켜거나 껐다. onLeave: 함께 하기에서 나가기(혼자 할 때는 없다) */
  private renameSay: HTMLElement | null = null;
  private renameShow = () => {};

  constructor(onLight: () => void, onLeave?: () => void, rename?: Rename) {
    const stage = el('div', this.win.root, '', 'stage'), body = el('div', stage, '', 'wood case');
    el('h2', body, '설정');
    const page = el('div', body, '', 'paper page');
    const row = (title: string, hint: string) => {
      const r = el('div', page, '', 'line'), t = el('span', r);
      el('b', t, title); el('small', t, hint);
      return r;
    };
    const volume = (key: 'sfx' | 'nature', title: string, hint: string, done: () => void) => {
      const r = row(title, hint), s = el('input', r), out = el('output', r);
      s.type = 'range'; s.min = '0'; s.max = '100'; s.step = '5'; s.value = `${Math.round(settings[key] * 100)}`;
      s.setAttribute('aria-label', title);
      const show = () => { out.textContent = s.value === '0' ? '끔' : s.value; };
      s.oninput = () => { settings[key] = +s.value / 100; applyVolume(); show(); };
      s.onchange = () => { saveSettings(); done(); };
      show();
    };
    const toggle = (title: string, hint: string, get: () => boolean, set: (on: boolean) => void) => {
      const r = row(title, hint), b = button(r, () => { set(!get()); show(); }, '', 'switch');
      b.setAttribute('role', 'switch'); b.setAttribute('aria-label', title);
      const show = () => { const on = get(); b.textContent = on ? '켜짐' : '꺼짐'; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); };
      show();
      return show;
    };
    if (rename) {
      const r = row('내 이름', '만든 날 한 번 고칠 수 있어요(오타 고치기)'), box = el('span', r, '', 'rename');
      this.renameShow = () => {
        box.textContent = '';
        el('b', box, rename.name());
        if (!rename.can()) { el('small', box, rename.done() ? '이미 한 번 고쳤어요' : '고칠 수 있는 날이 지났어요'); return; }
        button(box, () => {
          box.textContent = '';
          const f = el('form', box), i = el('input', f);
          i.maxLength = 12; i.value = rename.name(); i.setAttribute('aria-label', '새 이름'); i.autocomplete = 'off';
          el('button', f, '바꾸기', 'switch on').type = 'submit';
          button(f, () => this.renameShow(), '그만', 'switch');
          this.renameSay = el('small', box);
          f.onsubmit = (e) => {
            e.preventDefault();
            const name = cleanName(i.value);
            if (!NAME_RULE.test(name)) { this.renameSay!.textContent = '이름은 한글, 영어, 숫자로 2~6글자예요.'; return; }
            rename.send(name); this.renameSay!.textContent = '바꾸는 중…';
          };
          setTimeout(() => i.focus());
        }, '이름 바꾸기', 'switch');
      };
      this.renameShow();
    }
    const showHat = hatPicker(row('모자', '친구들이 나를 알아봐요'), 40);
    volume('sfx', '효과음', '뜰채, 물보라, 분리수거', () => sfx.eco());
    volume('nature', '자연 소리', '물결과 새. 맑아지면 새가 늘어요', () => {});
    toggle('화면 흔들림', '어지러우면 꺼 보세요', () => settings.shake, (on) => { settings.shake = on; saveSettings(); });
    toggle('가벼운 화면', '게임이 느릴 때 켜 보세요', () => settings.light, (on) => { settings.light = on; saveSettings(); onLight(); });
    const full = toggle('전체 화면', '호수를 더 크게 봐요', () => !!document.fullscreenElement, (on) => { (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => {}); });
    document.addEventListener('fullscreenchange', full);
    const last = el('p', body, '설정은 이 브라우저에 저장돼요.');
    if (onLeave) { last.textContent = ''; button(last, onLeave, '다른 캐릭터로 하기', 'leave'); }
    closeButton(body, () => this.win.toggle(false)); // 창 모서리에 붙여 창 높이가 바뀌어도 따라간다
    // 소리 막대가 초점을 쥐고 있으면 걷기 키가 먹지 않는다
    this.win.onToggle = (open) => { showHat(); if (open) this.renameShow(); if (!open) (document.activeElement as HTMLElement | null)?.blur(); };
  }

  /** 서버의 답: 바뀌었으면 새 이름을 보여 주고, 아니면 까닭을 적는다 */
  renamed(ok: boolean, why = '') { if (ok) this.renameShow(); else if (this.renameSay) this.renameSay.textContent = why; }
}
