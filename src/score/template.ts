// Notadan, nominal tempoda "beklenen" ses dizisini üretir.
import { PITCHES, PITCH_HI, PITCH_LO } from '../audio/features';
import { totalBeats, type Score } from './types';

export type Template = {
  frameSec: number;
  chroma: Float32Array[]; // her kare için 12 boyutlu, birim uzunlukta
  pitch: Float32Array[]; // her kare için PITCHES boyutlu, birim uzunlukta
  attack: Float32Array[]; // nota başlangıçları (yoksa sıfır vektör)
  silent: Uint8Array; // 1: bu karede notada hiçbir ses yok (es)
  beatAt(frame: number): number;
  frameAt(beat: number): number;
};

// Piyano sesi sönümlenir ve pedal sesi uzatır: nota bittikten sonra da bir süre duyulur.
const DECAY_SEC = 2.0;
const RELEASE_SEC = 0.6;
// Üst harmonikler (yarım ses aralığı, ağırlık).
const HARMONICS: [number, number][] = [[0, 1], [12, 0.6], [19, 0.4], [24, 0.3], [28, 0.2], [31, 0.15]];
const ATTACK_HARMONICS = HARMONICS.slice(0, 3);
// Canlı özellik log-sıkıştırılmış olduğu için şablon da sıkıştırılır.
const COMPRESS = 4;

function normalize(v: Float32Array) {
  let s = 0;
  for (const x of v) s += x * x;
  if (s > 0) {
    const k = 1 / Math.sqrt(s);
    for (let i = 0; i < v.length; i++) v[i] *= k;
  }
}

export function buildTemplate(score: Score, frameSec: number): Template {
  const secPerBeat = 60 / score.tempo;
  const frames = Math.ceil((totalBeats(score) * secPerBeat) / frameSec);
  const chroma = Array.from({ length: frames }, () => new Float32Array(12));
  const pitch = Array.from({ length: frames }, () => new Float32Array(PITCHES));
  const attack = Array.from({ length: frames }, () => new Float32Array(PITCHES));
  const silent = new Uint8Array(frames);
  const sounding = new Uint8Array(frames);

  for (const m of score.measures) {
    for (const n of m.notes) {
      const on = (m.start + n.t) * secPerBeat;
      const end = on + n.d * secPerBeat;
      const f0 = Math.max(0, Math.ceil(on / frameSec));
      const f1 = Math.min(frames, Math.ceil((end + RELEASE_SEC) / frameSec));
      for (let f = f0; f < f1; f++) {
        const age = f * frameSec - on;
        const w = Math.exp(-Math.max(0, age) / DECAY_SEC);
        for (const [iv, hw] of HARMONICS) {
          const midi = n.midi + iv;
          chroma[f][midi % 12] += w * hw;
          if (midi >= PITCH_LO && midi <= PITCH_HI) pitch[f][midi - PITCH_LO] += w * hw;
        }
        if (f * frameSec < end) sounding[f] = 1;
      }
      for (let f = f0; f < Math.min(frames, f0 + 2); f++)
        for (const [iv, hw] of ATTACK_HARMONICS) {
          const midi = n.midi + iv;
          if (midi >= PITCH_LO && midi <= PITCH_HI) attack[f][midi - PITCH_LO] += hw;
        }
    }
  }
  for (let f = 0; f < frames; f++) {
    for (let p = 0; p < PITCHES; p++) pitch[f][p] = Math.log1p(COMPRESS * pitch[f][p]);
    normalize(chroma[f]);
    normalize(pitch[f]);
    normalize(attack[f]);
    silent[f] = sounding[f] ? 0 : 1;
  }
  const beatsPerFrame = frameSec / secPerBeat;
  return {
    frameSec,
    chroma,
    pitch,
    attack,
    silent,
    beatAt: f => f * beatsPerFrame,
    frameAt: b => Math.max(0, Math.min(frames - 1, Math.round(b / beatsPerFrame))),
  };
}
