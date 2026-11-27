// 디버그 패널. 정식 UI가 아니라 시각 품질과 성능, 도구 수치를 확인하는 도구다.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export interface PanelHooks {
  onPurity(p: number): void;
  onCount(n: number): void;
  onSizeMul(m: number): void;
  onRefraction(on: boolean): void;
  onAmbient(on: boolean): void;
  /** 낱개로 까딱이는 쓰레기의 비율(0~1) */
  onLoose(share: number): void;
  /** 까딱임 세기 배수 */
  onBobAmp(a: number): void;
  onReset(): void;
  /** 시험용: 에코를 그냥 준다 */
  onEco(n: number): void;
  /** 시험용: 능력을 깎지 않고 처음으로 되돌린다 */
  onGrowthReset(): void;
  /** 저장을 지우고 처음부터 다시 시작한다 */
  onWipe(): void;
}

export const COUNT_PRESETS = [30000, 60000, 100000, 150000];

export class Panel {
  private stats = $('stats');
  private purity = $<HTMLInputElement>('purity');

  constructor(hooks: PanelHooks, initialCount: number) {
    $('toggle').onclick = () => {
      const closed = $('panel').classList.toggle('closed');
      $('toggle').textContent = closed ? '펴기' : '접기';
    };

    this.purity.oninput = () => { this.showPurity(+this.purity.value / 100); hooks.onPurity(+this.purity.value / 100); };
    for (const v of [0, 25, 50, 75, 100]) {
      const b = document.createElement('button');
      b.textContent = `${v}`;
      b.onclick = () => { this.showPurity(v / 100); hooks.onPurity(v / 100); };
      $('purityButtons').append(b);
    }

    const countButtons: HTMLButtonElement[] = [];
    for (const n of COUNT_PRESETS) {
      const b = document.createElement('button');
      b.textContent = n.toLocaleString();
      b.classList.toggle('on', n === initialCount);
      b.onclick = () => { countButtons.forEach((o) => o.classList.toggle('on', o === b)); hooks.onCount(n); };
      countButtons.push(b);
      $('countButtons').append(b);
    }

    const bind = (id: string, label: string, apply: (v: number) => string) => {
      const input = $<HTMLInputElement>(id);
      input.oninput = () => { $(label).textContent = apply(+input.value); };
    };
    bind('sizeMul', 'sizeLabel', (v) => { hooks.onSizeMul(v / 100); return (v / 100).toFixed(1); });
    // 쓰레기를 다시 만들어야 해서 손을 뗐을 때만 반영한다
    const loose = $<HTMLInputElement>('loose');
    loose.oninput = () => { $('looseLabel').textContent = `${loose.value}%`; };
    loose.onchange = () => hooks.onLoose(+loose.value / 100);
    bind('bobAmp', 'bobLabel', (v) => { hooks.onBobAmp(v / 10); return (v / 10).toFixed(1); });
    $('ecoPlus').onclick = () => hooks.onEco(1000);
    $('growReset').onclick = hooks.onGrowthReset;
    $('wipe').onclick = hooks.onWipe;

    // 효과 켜기/끄기: 크롬북에서 어느 효과가 무거운지 가려내는 용도
    const toggle = (id: string, label: string, apply: (on: boolean) => void) => {
      const b = $(id);
      let on = true;
      b.onclick = () => { on = !on; b.classList.toggle('on', on); b.textContent = `${label} ${on ? '켜짐' : '꺼짐'}`; apply(on); };
    };
    toggle('refraction', '물 굴절', hooks.onRefraction);
    toggle('ambient', '분위기', (on) => { hooks.onAmbient(on); document.body.classList.toggle('plain', !on); });
    $('reset').onclick = hooks.onReset;
  }

  /** 슬라이더와 숫자만 맞춘다 (상태는 건드리지 않는다). */
  showPurity(p: number) {
    this.purity.value = `${Math.round(p * 100)}`;
    $('purityLabel').textContent = `${Math.round(p * 100)}%`;
  }

  setStats(text: string) { this.stats.textContent = text; }
}
