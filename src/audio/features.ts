// Mikrofon sesinden kare kare perde özellikleri (kroma) çıkarır.
// Her HOP örnekte bir, son N örneklik pencereden bir kare üretilir.

export const N = 4096;
export const HOP = 2048;
const MIN_HZ = 60;
const MAX_HZ = 5000;
const SILENCE_RMS = 0.004;

export type Frame = {
  chroma: Float32Array; // 12 perde sınıfı, birim uzunlukta (sessizse sıfır)
  onset: number; // yeni basılan tuşların gücü (spektral akı)
  rms: number;
  voiced: boolean; // sessizlik eşiğinin üstünde mi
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

export class FeatureExtractor {
  readonly frameSec: number;
  private buf = new Float32Array(N);
  private filled = 0; // HOP içinde biriken yeni örnek
  private total = 0;
  private win = new Float64Array(N);
  private re = new Float64Array(N);
  private im = new Float64Array(N);
  private binPc: Int8Array; // her FFT kutusunun perde sınıfı (-1: kullanılmaz)
  private prevLog: Float64Array;

  constructor(readonly sampleRate: number) {
    this.frameSec = HOP / sampleRate;
    for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    this.binPc = new Int8Array(N / 2).fill(-1);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sampleRate) / N;
      if (f < MIN_HZ || f > MAX_HZ) continue;
      const midi = Math.round(69 + 12 * Math.log2(f / 440));
      this.binPc[k] = ((midi % 12) + 12) % 12;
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
    const chroma = new Float32Array(12);
    let flux = 0;
    for (let k = 1; k < N / 2; k++) {
      const mag = Math.hypot(re[k], im[k]) / N;
      const lg = Math.log1p(1000 * mag);
      const d = lg - this.prevLog[k];
      if (d > 0) flux += d;
      this.prevLog[k] = lg;
      const pc = this.binPc[k];
      if (pc >= 0) chroma[pc] += lg;
    }
    const voiced = rms > SILENCE_RMS;
    let norm = 0;
    for (const v of chroma) norm += v * v;
    norm = Math.sqrt(norm);
    if (voiced && norm > 0) for (let p = 0; p < 12; p++) chroma[p] /= norm;
    else chroma.fill(0);
    return { chroma, onset: flux, rms, voiced, time: this.total / this.sampleRate };
  }
}
