// Mikrofon sesinden kare kare perde özellikleri çıkarır.
// Her HOP örnekte bir, son N örneklik pencereden bir kare üretilir.

export const N = 4096;
export const HOP = 2048;
/** Yarım ses özelliğinin kapsadığı MIDI aralığı (Do2–Do7). */
export const PITCH_LO = 36;
export const PITCH_HI = 96;
export const PITCHES = PITCH_HI - PITCH_LO + 1;
export const DEFAULT_SILENCE_RMS = 0.004;
const ONSET_MIN = 0.5; // yarım ses akısının "yeni basılan tuş" sayılma eşiği (log birimi)
const ATTACK_MIN_LEVEL = 0.3; // yeni tuş, gürültü izinin en az bu kadar üstünde olmalı
const NOISE_MARGIN = 0.25; // gürültü izine eklenen pay (log birimi)
const TONAL_MIN = 0.5; // gürültü düşüldükten sonra kalan toplam perde enerjisi bunun altındaysa sessizlik

export type Frame = {
  chroma: Float32Array; // 12 perde sınıfı, birim uzunlukta (sessizse sıfır)
  pitch: Float32Array; // PITCHES boyutlu yarım ses enerjisi, birim uzunlukta (sessizse sıfır)
  attack: Float32Array; // yeni basılan yarım sesler, birim uzunlukta (yoksa sıfır)
  onset: number; // toplam spektral akı
  rms: number;
  voiced: boolean;
  time: number; // saniye, ilk örnekten itibaren
};

function fftInPlace(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

function normalize(v: Float32Array): boolean {
  let s = 0;
  for (const x of v) s += x * x;
  if (s <= 0) return false;
  const k = 1 / Math.sqrt(s);
  for (let i = 0; i < v.length; i++) v[i] *= k;
  return true;
}

export class FeatureExtractor {
  readonly frameSec: number;
  private buf = new Float32Array(N);
  private filled = 0;
  private total = 0;
  private win = new Float64Array(N);
  private re = new Float64Array(N);
  private im = new Float64Array(N);
  private binPitch: Int16Array; // her FFT kutusunun MIDI perdesi (-1: kullanılmaz)
  private prevLog: Float64Array;
  private prevPitch = new Float32Array(PITCHES);
  /** Bunun altındaki ses düzeyi sessizlik sayılır; ortam gürültüsüne göre ayarlanabilir. */
  silenceRms = DEFAULT_SILENCE_RMS;
  /** Odanın uğultusunun her yarım sesteki düzeyi (log birimi); canlı sesten düşülür. */
  noiseFloor = new Float32Array(PITCHES);
  private capture: { pitch: Float32Array[]; rms: number[] } | null = null;

  /** Ortam gürültüsünü ölçmeye başlar (bu sırada piyano çalınmamalı). */
  startNoiseCapture() {
    this.capture = { pitch: [], rms: [] };
  }

  /** Ölçümü bitirir; sessizlik eşiğini ve gürültü izini ayarlar. Eşiği döndürür. */
  endNoiseCapture(): number {
    const c = this.capture;
    this.capture = null;
    if (!c || !c.rms.length) return this.silenceRms;
    const pct = (xs: number[], q: number) => {
      const v = [...xs].sort((a, b) => a - b);
      return v[Math.min(v.length - 1, Math.floor(v.length * q))];
    };
    // Gürültünün üst %90'lık değerinin 2,5 katı; çok sessiz odada en az 0,002, en çok 0,015.
    this.silenceRms = Math.min(0.015, Math.max(0.002, pct(c.rms, 0.9) * 2.5));
    for (let p = 0; p < PITCHES; p++) this.noiseFloor[p] = pct(c.pitch.map(v => v[p]), 0.9) + NOISE_MARGIN;
    return this.silenceRms;
  }

  constructor(readonly sampleRate: number) {
    this.frameSec = HOP / sampleRate;
    for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    this.binPitch = new Int16Array(N / 2).fill(-1);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sampleRate) / N;
      const midi = Math.round(69 + 12 * Math.log2(f / 440));
      if (midi >= PITCH_LO - 1 && midi <= PITCH_HI) this.binPitch[k] = midi;
    }
    this.prevLog = new Float64Array(N / 2);
  }

  push(samples: Float32Array): Frame[] {
    const out: Frame[] = [];
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(HOP - this.filled, samples.length - i);
      this.buf.copyWithin(0, take);
      this.buf.set(samples.subarray(i, i + take), N - take);
      this.filled += take;
      this.total += take;
      i += take;
      if (this.filled === HOP) {
        this.filled = 0;
        out.push(this.frame());
      }
    }
    return out;
  }

  private frame(): Frame {
    const { buf, re, im, win } = this;
    let sq = 0;
    for (let i = 0; i < N; i++) {
      sq += buf[i] * buf[i];
      re[i] = buf[i] * win[i];
      im[i] = 0;
    }
    const rms = Math.sqrt(sq / N);
    fftInPlace(re, im);
    // Yarım ses başına en güçlü kutunun genliği (kutular arası sızmayı azaltır).
    const peak = new Float32Array(PITCHES);
    let flux = 0;
    for (let k = 1; k < N / 2; k++) {
      const mag = Math.hypot(re[k], im[k]) / N;
      const lg = Math.log1p(1000 * mag);
      const d = lg - this.prevLog[k];
      if (d > 0) flux += d;
      this.prevLog[k] = lg;
      const m = this.binPitch[k];
      if (m >= PITCH_LO) {
        const p = m - PITCH_LO;
        if (mag > peak[p]) peak[p] = mag;
      }
    }
    const pitch = new Float32Array(PITCHES);
    const attack = new Float32Array(PITCHES);
    const chroma = new Float32Array(12);
    let tonal = 0;
    for (let p = 0; p < PITCHES; p++) {
      const raw = Math.log1p(1000 * peak[p]);
      pitch[p] = raw;
      const lg = Math.max(0, raw - this.noiseFloor[p]);
      tonal += lg;
      chroma[(PITCH_LO + p) % 12] += lg;
      const d = lg - this.prevPitch[p];
      attack[p] = d > ONSET_MIN && lg > ATTACK_MIN_LEVEL ? d : 0;
      this.prevPitch[p] = lg;
    }
    if (this.capture) {
      this.capture.pitch.push(pitch.slice());
      this.capture.rms.push(rms);
    }
    for (let p = 0; p < PITCHES; p++) pitch[p] = Math.max(0, pitch[p] - this.noiseFloor[p]);
    const voiced = rms > this.silenceRms && tonal > TONAL_MIN;
    if (!voiced) {
      pitch.fill(0);
      chroma.fill(0);
      attack.fill(0);
    } else {
      normalize(pitch);
      normalize(chroma);
      normalize(attack);
    }
    return { chroma, pitch, attack, onset: flux, rms, voiced, time: this.total / this.sampleRate };
  }
}
