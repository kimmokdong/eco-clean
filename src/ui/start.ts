// 시작 화면: 제목과 배경은 index.html 에 있어 불러오는 동안 먼저 보이고, 첫 화면을 그리고 나면 여기서 단추를 단다.
import { button, el } from './dom';
import { hatPicker } from './hats';

/** summary = 이어 할 것이 있으면 그 요약, 없으면 빈 글 */
export function showStart(summary: string, play: () => void, wipe: () => void) {
  const root = document.getElementById('start')!, menu = root.querySelector<HTMLElement>('.menu')!;
  const go = () => {
    root.classList.add('off');
    root.inert = true;
    setTimeout(() => root.remove(), 500);
    play();
  };
  const main = () => {
    menu.textContent = '';
    hatPicker(menu, 36, true);
    const b = button(menu, go, summary ? '이어 하기' : '시작하기', 'go');
    if (summary) {
      el('p', menu, summary);
      button(menu, ask, '처음부터 하기', 'sub');
    }
    b.focus({ preventScroll: true });
  };
  // 저장은 되돌릴 수 없으므로 한 번 더 묻는다
  const ask = () => {
    menu.textContent = '';
    el('p', menu, '모은 에코와 능력, 깨끗해진 호수가 모두 사라져요. 처음부터 할까요?');
    const row = el('div', menu, '', 'row'), back = button(row, main, '돌아가기', 'sub');
    button(row, wipe, '모두 지우고 처음부터', 'sub danger');
    back.focus({ preventScroll: true });
  };
  main();
}
