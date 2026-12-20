// Canlı kroma karelerini notanın beklenen dizisiyle anlık olarak hizalar.
//
// Yöntem: soldan sağa ilerleyen, pencereli bir dinamik zaman bükme (DTW) / Viterbi.
// Her canlı kare, notada 0, 1 ya da 2 kare ilerlemeyi gerektirir; bu sayede
// piyanist yarı tempodan çift tempoya kadar her hızda takip edilir. Bütün yollar
// aynı sayıda canlı kare içerdiği için birikmiş maliyetler doğrudan karşılaştırılabilir.
// Unutma katsayısı eski kanıtın etkisini azaltır; pencere içinde cezalı "atlama"
// geçişi de takibin bir yere yanlışlıkla takılırsa toparlanmasını sağlar.
import type { Template } from '../score/template';

export type LiveFrame = { pitch: Float32Array; attack: Float32Array; voiced: boolean };
export type Position = { beat: number; confidence: number };

export type FollowerOptions = {
  backSec: number; // konumun gerisinde aranan alan
  aheadSec: number; // konumun ilerisinde aranan alan
  forget: number; // kare başına unutma katsayısı
  stayPenalty: number; // notada ilerlememenin ek maliyeti
  skipPenalty: number; // 2 kare birden ilerlemenin ek maliyeti
  jumpPenalty: number; // başka bir yere atlamanın maliyeti
  jumpBackSec: number; // atlanabilecek en geri nokta
  jumpAheadSec: number; // atlanabilecek en ileri nokta
  restLookSec: number; // sessizlikte, bu kadar ileride es varsa duraklama sayılmaz
  backHoldFrames: number; // geri gitmeyi kabul etmeden önce beklenecek kare
  attackWeight: number; // nota başlangıcı eşleşmesinin maliyetteki payı
  activeSec: number; // son tuş vuruşundan bu kadar süre sonrasına kadar "çalıyor" sayılır
  idleStepPenalty: number; // çalmıyorken ilerlemenin ek maliyeti (yerinde kalmak tercih edilir)
};

export const DEFAULTS: FollowerOptions = {
  backSec: 4,
  aheadSec: 6,
  forget: 0.985,
  stayPenalty: 0.06,
  skipPenalty: 0.06,
  jumpPenalty: 4,
  jumpBackSec: 3,
  jumpAheadSec: 2,
  restLookSec: 2,
  backHoldFrames: 15,
  attackWeight: 0.35,
  activeSec: 1.5,
  idleStepPenalty: 0.03,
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
  private back: number;
  private ahead: number;
  private restLook: number;
  private jumpBack: number;
  private jumpAhead: number;
  private activeFrames: number;
  private sinceAttack = Infinity;
  private started = false;

  constructor(private tpl: Template, opt: Partial<FollowerOptions> = {}) {
    this.opt = { ...DEFAULTS, ...opt };
    const n = tpl.chroma.length;
    this.D = new Float64Array(n);
    this.next = new Float64Array(n);
    this.back = Math.round(this.opt.backSec / tpl.frameSec);
    this.ahead = Math.round(this.opt.aheadSec / tpl.frameSec);
    this.restLook = Math.round(this.opt.restLookSec / tpl.frameSec);
    this.jumpBack = Math.round(this.opt.jumpBackSec / tpl.frameSec);
    this.jumpAhead = Math.round(this.opt.jumpAheadSec / tpl.frameSec);
    this.activeFrames = Math.round(this.opt.activeSec / tpl.frameSec);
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
    this.lo = Math.max(0, this.best - this.back);
    this.hi = Math.min(n - 1, this.best + this.ahead);
  }

  private cost(x: LiveFrame, j: number): number {
    const silentHere = this.tpl.silent[j] === 1;
    if (!x.voiced) return silentHere ? 0 : 1;
    if (silentHere) return 0.8;
    const sim = dot(x.pitch, this.tpl.pitch[j]);
    const ta = this.tpl.attack[j];
    const liveHit = hasAny(x.attack);
    const tplHit = hasAny(ta);
    // İkisinde de yeni nota yoksa ritim uyumlu sayılır; yalnız birinde varsa uyumsuz.
    const att = liveHit && tplHit ? dot(x.attack, ta) : liveHit === tplHit ? 1 : 0;
    const w = this.opt.attackWeight;
    return 1 - ((1 - w) * sim + w * att);
  }

  private restAhead(): boolean {
    const { silent } = this.tpl;
    const end = Math.min(silent.length, this.best + this.restLook);
    for (let j = this.best; j < end; j++) if (silent[j]) return true;
    return false;
  }

  update(x: LiveFrame): Position {
    const hit = x.voiced && hasAny(x.attack);
    this.sinceAttack = hit ? 0 : this.sinceAttack + 1;
    // İlk tuş vuruşu duyulana kadar (odadaki uğultu, konuşma) konum kıpırdamaz.
    if (!this.started) {
      if (!hit) return this.position();
      this.started = true;
    }
    // Piyanist susuyor ve notada yakında es yoksa bu bir duraklamadır: konum beklenir.
    if (!x.voiced && !this.restAhead()) return this.position();

    const { D, next, opt, lo, hi } = this;
    // Yakın zamanda tuş vuruşu yoksa "nominal tempoda ilerle" eğilimi kaldırılır:
    // konum ancak duyulan ses ilerisine gerçekten daha iyi uyuyorsa ilerler.
    const active = this.sinceAttack <= this.activeFrames;
    const stayPen = active ? opt.stayPenalty : 0;
    const stepPen = active ? 0 : opt.idleStepPenalty;
    const skipPen = active ? opt.skipPenalty : opt.skipPenalty + 2 * opt.idleStepPenalty;
    let minPrev = Infinity;
    for (let j = lo; j <= hi; j++) if (D[j] < minPrev) minPrev = D[j];
    const jump = minPrev + opt.jumpPenalty;

    let minV = Infinity;
    let minJ = this.best;
    for (let j = lo; j <= hi; j++) {
      const stay = D[j] + stayPen;
      const step = j - 1 >= lo ? D[j - 1] + stepPen : Infinity;
      const skip = j - 2 >= lo ? D[j - 2] + skipPen : Infinity;
      const canJump = j >= this.best - this.jumpBack && j <= this.best + this.jumpAhead;
      const prev = Math.min(stay, step, skip, canJump ? jump : Infinity);
      const v = opt.forget * prev + this.cost(x, j);
      next[j] = v;
      if (v < minV) {
        minV = v;
        minJ = j;
      }
    }
    // Değerleri küçük tut (karşılaştırma göreli).
    for (let j = lo; j <= hi; j++) D[j] = next[j] - minV;

    // Pencereyi yeni konuma kaydır; dışarıda kalanları sil.
    this.best = minJ;
    this.setWindow();
    for (let j = lo; j < this.lo; j++) D[j] = Infinity;
    for (let j = this.hi + 1; j <= hi; j++) D[j] = Infinity;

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

function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function hasAny(v: Float32Array): boolean {
  for (let i = 0; i < v.length; i++) if (v[i] !== 0) return true;
  return false;
}
