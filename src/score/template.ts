// Notadan, nominal tempoda "beklenen" kroma dizisini üretir.
import { totalBeats, type Score } from './types';

export type Template = {
  frameSec: number;
  chroma: Float32Array[]; // her kare için 12 boyutlu, birim uzunlukta
  silent: Uint8Array; // 1: bu karede notada hiçbir ses yok (es)
  beatAt(frame: number): number;
  frameAt(beat: number): number;
};

// Piyano sesi sönümlenir ve pedal sesi uzatır: nota bittikten sonra da bir süre duyulur.
const DECAY_SEC = 2.0;
const RELEASE_SEC = 0.6;
// Üst harmonikler: oktav (aynı sınıf), beşli (+7), büyük üçlü (+4).
const HARMONICS: [number, number][] = [[0, 1], [7, 0.25], [4, 0.1]];

export function buildTemplate(score: Score, frameSec: number): Template {
  const secPerBeat = 60 / score.tempo;
  const frames = Math.ceil((totalBeats(score) * secPerBeat) / frameSec);
  const chroma = Array.from({ length: frames }, () => new Float32Array(12));
  const silent = new Uint8Array(frames);
  const sounding = new Float32Array(frames);

  for (const m of score.measures) {
    for (const n of m.notes) {
      const on = (m.start + n.t) * secPerBeat;
      const off = on + n.d * secPerBeat + RELEASE_SEC;
      const f0 = Math.max(0, Math.round(on / frameSec));
      const f1 = Math.min(frames, Math.ceil(off / frameSec));
      // Bas notalar daha uzun ve güçlü duyulur.
      const w0 = n.midi < 55 ? 1.2 : 1;
      for (let f = f0; f < f1; f++) {
        const age = f * frameSec - on;
        const w = w0 * Math.exp(-Math.max(0, age) / DECAY_SEC);
        for (const [iv, hw] of HARMONICS) chroma[f][(n.midi + iv) % 12] += w * hw;
        // Notanın kendi süresi boyunca "ses var" kabul edilir.
        if (f * frameSec < on + n.d * secPerBeat) sounding[f] = 1;
      }
    }
  }
  for (let f = 0; f < frames; f++) {
    const c = chroma[f];
    let norm = 0;
    for (const v of c) norm += v * v;
    norm = Math.sqrt(norm);
    if (norm > 0) for (let p = 0; p < 12; p++) c[p] /= norm;
    silent[f] = sounding[f] ? 0 : 1;
  }
  const beatsPerFrame = frameSec / secPerBeat;
  return {
    frameSec,
    chroma,
    silent,
    beatAt: f => f * beatsPerFrame,
    frameAt: b => Math.max(0, Math.min(frames - 1, Math.round(b / beatsPerFrame))),
  };
}
