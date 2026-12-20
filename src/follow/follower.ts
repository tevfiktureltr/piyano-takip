// Canlı kroma karelerini notanın beklenen dizisiyle anlık olarak hizalar.
//
// Yöntem: soldan sağa ilerleyen, pencereli bir dinamik zaman bükme (DTW) / Viterbi.
// Her canlı kare, notada 0, 1 ya da 2 kare ilerlemeyi gerektirir; bu sayede
// piyanist yarı tempodan çift tempoya kadar her hızda takip edilir. Bütün yollar
// aynı sayıda canlı kare içerdiği için birikmiş maliyetler doğrudan karşılaştırılabilir.
// Unutma katsayısı eski kanıtın etkisini azaltır; böylece takip hatadan toparlanabilir.
import type { Template } from '../score/template';

export type LiveFrame = { chroma: Float32Array; voiced: boolean };
export type Position = { beat: number; confidence: number };

export type FollowerOptions = {
  windowSec: number; // konumun etrafında aranan alan (ileri ve geri)
  forget: number; // kare başına unutma katsayısı
  stayPenalty: number; // notada ilerlememenin ek maliyeti
  skipPenalty: number; // 2 kare birden ilerlemenin ek maliyeti
  backHoldFrames: number; // geri gitmeyi kabul etmeden önce beklenecek kare
};

export const DEFAULTS: FollowerOptions = {
  windowSec: 8,
  forget: 0.97,
  stayPenalty: 0.06,
  skipPenalty: 0.06,
  backHoldFrames: 15,
};

export class Follower {
  private D: Float64Array;
  private next: Float64Array;
  private lo = 0;
  private hi = 0;
  private best = 0;
  private shown = 0;
  private behind = 0;
  private recentCost = 0.5;
  private opt: FollowerOptions;
  private W: number;

  constructor(private tpl: Template, opt: Partial<FollowerOptions> = {}) {
    this.opt = { ...DEFAULTS, ...opt };
    const n = tpl.chroma.length;
    this.D = new Float64Array(n);
    this.next = new Float64Array(n);
    this.W = Math.round(this.opt.windowSec / tpl.frameSec);
    this.reset(0);
  }

  jumpTo(beat: number) {
    this.reset(this.tpl.frameAt(beat));
  }

  private reset(frame: number) {
    this.D.fill(Infinity);
    this.D[frame] = 0;
    this.best = frame;
    this.shown = frame;
    this.behind = 0;
    this.setWindow();
  }

  private setWindow() {
    const n = this.tpl.chroma.length;
    this.lo = Math.max(0, this.best - this.W);
    this.hi = Math.min(n - 1, this.best + this.W);
  }

  private cost(x: LiveFrame, j: number): number {
    const silentHere = this.tpl.silent[j] === 1;
    if (!x.voiced) return silentHere ? 0 : 1;
    if (silentHere) return 0.8;
    const t = this.tpl.chroma[j];
    let dot = 0;
    for (let p = 0; p < 12; p++) dot += x.chroma[p] * t[p];
    return 1 - dot;
  }

  update(x: LiveFrame): Position {
    // Piyanist susuyorsa ve notada es yoksa bu bir duraklamadır: konum beklenir.
    if (!x.voiced && this.tpl.silent[this.best] !== 1) return this.position();

    const { D, next, opt } = this;
    const { lo, hi } = this;
    const newHi = Math.min(this.tpl.chroma.length - 1, hi + 2);
    let minV = Infinity;
    let minJ = this.best;
    for (let j = lo; j <= newHi; j++) {
      const stay = D[j] + opt.stayPenalty;
      const step = j >= 1 ? D[j - 1] : Infinity;
      const skip = j >= 2 ? D[j - 2] + opt.skipPenalty : Infinity;
      const prev = Math.min(stay, step, skip);
      if (prev === Infinity) {
        next[j] = Infinity;
        continue;
      }
      const v = opt.forget * prev + this.cost(x, j);
      next[j] = v;
      if (v < minV) {
        minV = v;
        minJ = j;
      }
    }
    // Pencere dışı hücreleri temizle ve yeni değerleri yaz.
    for (let j = lo; j <= newHi; j++) D[j] = next[j];
    // Değerleri küçük tut (karşılaştırma göreli).
    if (Number.isFinite(minV)) for (let j = lo; j <= newHi; j++) D[j] -= minV;

    this.best = minJ;
    const oldLo = this.lo;
    const oldHi = newHi;
    this.setWindow();
    for (let j = oldLo; j < this.lo; j++) D[j] = Infinity;
    for (let j = this.hi + 1; j <= oldHi; j++) D[j] = Infinity;

    this.recentCost = 0.9 * this.recentCost + 0.1 * this.cost(x, minJ);

    // Gösterilen konum ileri hemen gider; geri ancak bir süre ısrar ederse.
    if (minJ >= this.shown) {
      this.shown = minJ;
      this.behind = 0;
    } else if (++this.behind > opt.backHoldFrames) {
      this.shown = minJ;
      this.behind = 0;
    }
    return this.position();
  }

  position(): Position {
    return {
      beat: this.tpl.beatAt(this.shown),
      confidence: Math.max(0, Math.min(1, 1 - this.recentCost)),
    };
  }
}
