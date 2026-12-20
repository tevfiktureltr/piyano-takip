import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTemplate } from './template';
import { measureIndexAt, totalBeats, type Score } from './types';

const tiny: Score = {
  version: 1, title: 't', tempo: 60, pages: [{ image: 'p' }],
  measures: [
    { n: 1, page: 0, box: [0, 0, 0.5, 0.1], beats: 2, start: 0, notes: [{ t: 0, d: 2, midi: 60 }, { t: 0, d: 2, midi: 64 }] },
    { n: 2, page: 0, box: [0.5, 0, 0.5, 0.1], beats: 2, start: 2, notes: [] },
    { n: 3, page: 0, box: [0, 0.2, 0.5, 0.1], beats: 2, start: 4, notes: [{ t: 0, d: 1, midi: 69 }] },
  ],
};
const argmax = (a: Float32Array) => a.indexOf(Math.max(...a));

describe('buildTemplate', () => {
  it('süre ve vuruş eşlemesi', () => {
    const t = buildTemplate(tiny, 0.05);
    expect(t.chroma.length).toBe(Math.ceil(6 / 0.05));
    expect(t.beatAt(20)).toBeCloseTo(1, 5);
  });
  it('çalan notalar baskın, es ölçüsü sessiz', () => {
    const t = buildTemplate(tiny, 0.05);
    expect([0, 4]).toContain(argmax(t.chroma[5]));
    expect(t.silent[Math.round(3.5 / 0.05)]).toBe(1);
    expect(t.silent[5]).toBe(0);
    expect(argmax(t.chroma[Math.round(4.2 / 0.05)])).toBe(9);
  });
  it('measureIndexAt sınırlarda doğru', () => {
    expect(measureIndexAt(tiny, 0)).toBe(0);
    expect(measureIndexAt(tiny, 1.999)).toBe(0);
    expect(measureIndexAt(tiny, 2)).toBe(1);
    expect(measureIndexAt(tiny, 99)).toBe(2);
    expect(totalBeats(tiny)).toBe(6);
  });
  const real = new URL('../../data/i-have-nothing/score.json', import.meta.url);
  it.runIf(existsSync(real))('gerçek notada ölçü 1: Re, Fa diyez, Sol öne çıkar', () => {
    const s = JSON.parse(readFileSync(real, 'utf8')) as Score;
    const t = buildTemplate(s, 0.0464);
    const sum = new Float32Array(12);
    const end = Math.round((6 * 60) / s.tempo / 0.0464);
    for (let i = 0; i < end; i++) for (let p = 0; p < 12; p++) sum[p] += t.chroma[i][p];
    const top3 = [...sum].map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]).sort((a, b) => a - b);
    expect(top3).toEqual([2, 6, 7]);
  });
});
