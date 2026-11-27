// 도구들이 함께 쓰는 연출 조각
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';

/** 수거 연출용으로 날려 보내는 쓰레기 한 개의 모습 */
export interface Caught { tex: Texture; x: number; y: number; rot: number; scale: number; tint: number }

/** 수거 결과: 화면에 날릴 것들과 건진 개수. need = 하나도 못 건졌을 때 모자란 힘의 등급, grade = 건진 것 가운데 가장 무거운 등급 */
export interface Haul { items: Caught[]; score: number; need?: number; grade?: number }

export type PopStyle = 'pick' | 'eco' | 'bonus' | 'robot' | 'heavy' | 'gold' | 'gem' | 'cheer';
// fill·line = 글자와 글자 테두리, bg·edge = 판과 판 테두리(없으면 글자만)
const STYLES: Record<PopStyle, { fill: number; line?: number; size: number; bg?: number; edge?: number; round?: number }> = {
  pick: { fill: 0xffffff, line: 0x1f5d8a, size: 34 },
  eco: { fill: 0xffe04f, line: 0x6a3f06, size: 36 },
  gold: { fill: 0xffe04f, line: 0x8a4a05, size: 44 },
  cheer: { fill: 0xfff3b0, line: 0x5a3a14, size: 32 },
  bonus: { fill: 0xffffff, size: 22, bg: 0x57a537, edge: 0xffffff, round: 24 },
  robot: { fill: 0x1d4f75, size: 24, bg: 0xeaf6ff, edge: 0x3d7fae, round: 16 },
  heavy: { fill: 0xffffff, size: 22, bg: 0x4c5358, edge: 0x25292c, round: 10 },
  gem: { fill: 0xfff3d3, size: 24, bg: 0x9a6230, edge: 0x4a2c14, round: 11 },
};

/** 떠오르는 알림 하나: 그림과 글자, 뜻에 따라 판을 깐다 */
export class Popup extends Container {
  private plate = new Graphics();
  private pic = new Sprite();
  private words = new Text({ text: '', resolution: 2, style: { fontFamily: '"Jua", "Malgun Gothic", sans-serif', fontSize: 30 } });

  constructor() {
    super();
    this.pic.anchor.set(0.5); this.words.anchor.set(0, 0.5);
    this.addChild(this.plate, this.pic, this.words);
    this.visible = false;
  }

  show(style: PopStyle, text: string, pic?: Texture) {
    const s = STYLES[style], st = this.words.style;
    st.fontSize = s.size; st.fill = s.fill;
    st.stroke = s.line === undefined ? { color: 0, width: 0 } : { color: s.line, width: 7, join: 'round' };
    this.words.text = text;
    const box = s.size * 1.35, gap = pic ? s.size * 0.18 : 0;
    let pw = 0;
    if ((this.pic.visible = !!pic) && pic) {
      const k = box / Math.max(pic.width, pic.height);
      this.pic.texture = pic; this.pic.scale.set(k); pw = pic.width * k;
    }
    const w = pw + gap + this.words.width;
    this.pic.x = -w / 2 + pw / 2; this.words.x = -w / 2 + pw + gap;
    this.plate.clear();
    if (s.bg !== undefined) this.plate.roundRect(-w / 2 - 12, -box / 2 - 5, w + 26, box + 10, s.round).fill(s.bg).stroke({ color: s.edge, width: 4 });
  }
}
