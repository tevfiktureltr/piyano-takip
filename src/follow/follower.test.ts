import { describe, expect, it } from 'vitest';
import { buildTemplate } from '../score/template';
import type { Score } from '../score/types';
import { Follower, type LiveFrame } from './follower';

// Her vuruşta (tekrarsız, sözde rastgele) farklı bir akor çalan yapay nota: 16 ölçü, 4/4, 60 bpm.
const CHORDS = [[60, 64, 67], [62, 65, 69], [64, 67, 71], [65, 69, 72], [67, 71, 74], [69, 72, 76], [57, 60, 64], [59, 62, 65]];
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const SEQ = Array.from({ length: 64 }, () => Math.floor(rnd() * 8));
const score: Score = {
  version: 1, title: 'test', tempo: 60, pages: [{ image: 'p' }],
  measures: Array.from({ length: 16 }, (_, i) => ({
    n: i + 1, page: 0, box: [0, 0, 1, 1] as [number, number, number, number], beats: 4, start: i * 4,
    notes: [0, 1, 2, 3].flatMap(b => CHORDS[SEQ[i * 4 + b]].map(midi => ({ t: b, d: 1, midi }))),
  })),
};
const FS = 0.05;
const tpl = buildTemplate(score, FS);
const asLive = (i: number): LiveFrame => ({ pitch: tpl.pitch[i], attack: tpl.attack[i], voiced: !tpl.silent[i] });
const silence: LiveFrame = { pitch: new Float32Array(61), attack: new Float32Array(61), voiced: false };

describe('Follower', () => {
  it('şablonun kendisi verilince konum doğru ilerler', () => {
    const f = new Follower(tpl);
    let beat = 0;
    for (let i = 0; i < 600; i++) beat = f.update(asLive(i)).beat;
    expect(beat).toBeCloseTo(tpl.beatAt(599), 0);
  });

  it('1,5 kat yavaş çalınınca konum doğru kalır', () => {
    const f = new Follower(tpl);
    let beat = 0;
    for (let k = 0; k < 900; k++) beat = f.update(asLive(Math.floor(k / 1.5))).beat;
    expect(Math.abs(beat - tpl.beatAt(599))).toBeLessThan(1);
  });

  it('1,25 kat hızlı çalınınca konum doğru kalır', () => {
    const f = new Follower(tpl);
    let beat = 0;
    for (let k = 0; k < 480; k++) beat = f.update(asLive(Math.floor(k * 1.25))).beat;
    expect(Math.abs(beat - tpl.beatAt(599))).toBeLessThan(1);
  });

  it('duraklamada konum ilerlemez, sonra devam eder', () => {
    const f = new Follower(tpl);
    for (let i = 0; i < 300; i++) f.update(asLive(i));
    const before = f.update(asLive(300)).beat;
    let during = before;
    for (let k = 0; k < 100; k++) during = f.update(silence).beat;
    expect(Math.abs(during - before)).toBeLessThan(0.3);
    let after = 0;
    for (let i = 301; i < 500; i++) after = f.update(asLive(i)).beat;
    expect(Math.abs(after - tpl.beatAt(499))).toBeLessThan(1);
  });

  it('jumpTo sonrası takip oradan sürer', () => {
    const f = new Follower(tpl);
    for (let i = 0; i < 100; i++) f.update(asLive(i));
    f.jumpTo(40);
    const j = tpl.frameAt(40);
    let beat = 0;
    for (let i = j; i < j + 200; i++) beat = f.update(asLive(i)).beat;
    expect(Math.abs(beat - tpl.beatAt(j + 199))).toBeLessThan(1);
  });

  it('başlangıçta sessizlikte yerinde bekler', () => {
    const f = new Follower(tpl);
    let beat = 0;
    for (let k = 0; k < 100; k++) beat = f.update(silence).beat;
    expect(beat).toBe(0);
  });

  it('çalınmadan önce oda uğultusunda (ses var, tuş vuruşu yok) konum kıpırdamaz', () => {
    const f = new Follower(tpl);
    let seed2 = 3;
    const r = () => (seed2 = (seed2 * 1103515245 + 12345) % 2147483648) / 2147483648;
    let beat = 0;
    for (let k = 0; k < 400; k++) {
      const pitch = new Float32Array(61).map(() => 0.5 + 0.5 * r());
      const n = Math.hypot(...pitch);
      beat = f.update({ pitch: pitch.map(v => v / n), attack: new Float32Array(61), voiced: true }).beat;
    }
    expect(beat).toBe(0);
  });

  it('çalma başladıktan sonra uğultuda konum öne kaçmaz', () => {
    const f = new Follower(tpl);
    for (let i = 0; i < 200; i++) f.update(asLive(i));
    const before = f.update(asLive(200)).beat;
    const hum = new Float32Array(61).fill(1 / Math.sqrt(61));
    let beat = before;
    for (let k = 0; k < 300; k++) beat = f.update({ pitch: hum, attack: new Float32Array(61), voiced: true }).beat;
    expect(beat - before).toBeLessThan(1);
  });
});
