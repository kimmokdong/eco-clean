// 소리: 파일 없이 브라우저(Web Audio)로 그때그때 만든다. 시작 단추를 누른 뒤부터 난다(브라우저가 누르기 전 소리를 막는다).
// 효과음(sfx)과 자연 소리(잔물결, 찰랑이는 물방울, 새)를 따로 조절한다. 크기는 src/settings.ts
import { settings } from './settings';

let ctx: AudioContext | null = null;
let fx: GainNode, nature: GainNode, noise: AudioBuffer;
let birdIn = 2, lapIn = 1;

export function startAudio() {
  if (ctx) return;
  try { ctx = new AudioContext(); } catch { return; } // 소리를 못 내는 기기에서도 게임은 돌아야 한다
  // 여러 소리가 겹쳐도 깨지지 않게 누른다
  const limit = ctx.createDynamicsCompressor();
  limit.connect(ctx.destination);
  fx = ctx.createGain(); nature = ctx.createGain();
  fx.connect(limit); nature.connect(limit);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolume();
  // 잔물결: 낮게 거른 잡음. 커졌다 작아지는 폭이 크면 바다 파도처럼 들려서 거의 고르게 둔다
  const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), swell = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
  src.buffer = noise; src.loop = true;
  low.type = 'lowpass'; low.frequency.value = 300;
  swell.gain.value = 0.16; lfo.frequency.value = 0.07; depth.gain.value = 0.02;
  lfo.connect(depth).connect(swell.gain);
  src.connect(low).connect(swell).connect(nature);
  src.start(); lfo.start();
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx!.suspend(); else ctx!.resume(); });
}

/** 설정의 크기를 적용한다. 귀에 들리는 크기에 맞게 제곱한다 */
export function applyVolume() {
  if (!ctx) return;
  fx.gain.setTargetAtTime(settings.sfx ** 2, ctx.currentTime, 0.03);
  nature.gain.setTargetAtTime(settings.nature ** 2, ctx.currentTime, 0.1);
}

/** 짧게 커졌다가 사라지는 소리 봉투를 만들어 out 에 잇는다 */
function fade(out: AudioNode, at: number, dur: number, vol: number, attack: number) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(out);
  return g;
}
/** 음 하나: f0 에서 f1 로 미끄러진다 */
function tone(f0: number, f1: number, dur: number, vol: number, delay = 0, type: OscillatorType = 'sine', out: AudioNode = fx) {
  const at = ctx!.currentTime + delay, o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  o.connect(fade(out, at, dur, vol, Math.min(0.012, dur / 3)));
  o.start(at); o.stop(at + dur + 0.02);
}
/** 거른 잡음: 바람 소리, 물 튀는 소리 */
function hiss(f0: number, f1: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass') {
  const at = ctx!.currentTime, s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter();
  s.buffer = noise; s.loop = true;
  f.type = type; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + dur);
  s.connect(f).connect(fade(fx, at, dur, vol, dur * 0.15));
  s.start(at, Math.random()); s.stop(at + dur + 0.02);
}
function notes(list: number[], gap: number, dur: number, vol: number, type: OscillatorType = 'triangle') { list.forEach((f, k) => tone(f, f, dur, vol, k * gap, type)); }
function chord(list: number[], dur: number, vol: number, delay: number) { for (const f of list) tone(f, f, dur, vol, delay, 'triangle'); }

const BIN_NOTES = [523, 587, 659, 784, 698, 880, 392, 330]; // 분리수거통마다 다른 음(BINS 순서). 어느 것이 이어져도 어울린다
const SOUNDS = {
  throw() { hiss(500, 1700, 0.24, 0.7); },
  /** n 개를 건졌다. 무거운 등급일수록 낮게 쿵 울린다 */
  splash(n: number, grade: number) {
    hiss(1700, 300, 0.3 + Math.min(0.2, n * 0.005), 0.4, 'lowpass');
    for (let k = 0; k < 3; k++) tone(340 + Math.random() * 200, 800 + Math.random() * 300, 0.09, 0.12, 0.05 + k * 0.07 + Math.random() * 0.03);
    if (grade >= 2) tone(130, 50, 0.3, 0.2 + grade * 0.06);
  },
  /** 하나도 못 건진 물소리 */
  plop() { hiss(900, 250, 0.22, 0.22, 'lowpass'); tone(300, 560, 0.1, 0.1, 0.04); },
  golden() { notes([523, 784, 988, 1175, 1568, 2093], 0.05, 0.38, 0.17); }, // 한 옥타브 더 넓게, 길게
  heavy() { tone(170, 90, 0.18, 0.3, 0, 'triangle'); tone(140, 70, 0.24, 0.3, 0.14, 'triangle'); },
  full() { tone(260, 200, 0.1, 0.14, 0, 'square'); tone(220, 170, 0.14, 0.14, 0.12, 'square'); },
  bin(bin: number, grade: number) {
    tone(BIN_NOTES[bin], BIN_NOTES[bin], 0.12, 0.16, 0, 'triangle');
    hiss(1200, 500, 0.06, 0.1);
    if (grade >= 2) tone(120, 55, 0.2, 0.14 + grade * 0.05);
  },
  eco() { notes([784, 880, 1175], 0.07, 0.28, 0.18); },
  robot() { notes([660, 880], 0.09, 0.14, 0.08, 'sine'); },
  treasure() { notes([587, 784, 988, 1175, 1480], 0.09, 0.5, 0.12, 'sine'); },
  buy() { notes([523, 659, 880], 0.07, 0.22, 0.18); },
  special() { notes([523, 659, 784, 1047, 1319], 0.08, 0.4, 0.18); },
  page() { hiss(2600, 900, 0.14, 0.4); },
  badge() { notes([523, 659, 784], 0.11, 0.25, 0.2); chord([523, 659, 784, 1047], 0.9, 0.1, 0.34); },
  lake() { notes([392, 523, 659, 784, 1047], 0.12, 0.4, 0.18); chord([523, 659, 784, 1047], 1.6, 0.1, 0.62); },
  /** 지역 완료의 물결이 퍼지는 동안 */
  wave() { hiss(250, 1800, 5, 1.5, 'lowpass'); },
};

/** 소리를 켜기 전이거나 크기가 0이면 아무 일도 하지 않는다 */
export const sfx = Object.fromEntries(Object.entries(SOUNDS).map(([name, play]) => [name, (...a: number[]) => {
  if (ctx?.state === 'running' && settings.sfx > 0) (play as (...a: number[]) => void)(...a);
}])) as unknown as typeof SOUNDS;

/** 물가에 물이 찰랑이고, 새가 가끔 지저귄다. 새는 호수가 맑아질수록(purity 0~1) 자주 */
export function updateNature(dt: number, purity: number) {
  if (ctx?.state !== 'running' || !settings.nature) return;
  if ((lapIn -= dt) <= 0) {
    lapIn = 1.2 + Math.random() * 2.6;
    for (let k = 0, n = 1 + Math.floor(Math.random() * 3); k < n; k++) { const w = 260 + Math.random() * 260; tone(w, w * 1.7, 0.1, 0.05 + Math.random() * 0.05, k * 0.16 + Math.random() * 0.08, 'sine', nature); }
  }
  if ((birdIn -= dt) > 0) return;
  birdIn = (14 - 11 * purity) * (0.6 + Math.random() * 0.8);
  const f = 2000 + Math.random() * 1400, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5 ? 1.25 : 0.8;
  for (let k = 0; k < n; k++) tone(f, f * up, 0.09, 0.05, k * 0.13 + Math.random() * 0.02, 'sine', nature);
}
