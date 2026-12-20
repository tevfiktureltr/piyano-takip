import { describe, expect, it } from 'vitest';
import { FeatureExtractor, HOP } from './features';

const SR = 44100;

function tone(freqs: number[], seconds: number, amp = 0.2): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  for (const f of freqs) for (let i = 0; i < n; i++) out[i] += amp * Math.sin((2 * Math.PI * f * i) / SR);
  return out;
}
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const top = (c: Float32Array, k: number) =>
  [...c].map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, k).map(x => x[1]).sort((a, b) => a - b);

describe('FeatureExtractor', () => {
  it('saf La4 sinüsünde en güçlü perde La', () => {
    const fx = new FeatureExtractor(SR);
    const frames = fx.push(tone([440], 1));
    const f = frames[frames.length - 1];
    expect(top(f.chroma, 1)).toEqual([9]);
  });

  it('Do majör akorunda Do, Mi, Sol öne çıkar', () => {
    const fx = new FeatureExtractor(SR);
    const frames = fx.push(tone([hz(60), hz(64), hz(67)], 1));
    expect(top(frames[frames.length - 1].chroma, 3)).toEqual([0, 4, 7]);
  });

  it('sessizlikte enerji eşiğin altında, seste üstünde', () => {
    const fx = new FeatureExtractor(SR);
    const quiet = fx.push(new Float32Array(SR));
    expect(quiet.every(f => !f.voiced)).toBe(true);
    const loud = fx.push(tone([hz(60)], 0.5));
    expect(loud[loud.length - 1].voiced).toBe(true);
  });

  it('ani başlayan seste onset tepe yapar', () => {
    const fx = new FeatureExtractor(SR);
    const a = new Float32Array(SR);
    const frames = fx.push(new Float32Array([...a, ...tone([hz(62), hz(69)], 1)]));
    const onsets = frames.map(f => f.onset);
    const peak = onsets.indexOf(Math.max(...onsets));
    const t = frames[peak].time;
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1.2);
  });

  it('parça parça beslenince aynı sayıda kare üretir', () => {
    const sig = tone([440], 1);
    const a = new FeatureExtractor(SR).push(sig).length;
    const fx = new FeatureExtractor(SR);
    let b = 0;
    for (let i = 0; i < sig.length; i += 128) b += fx.push(sig.subarray(i, i + 128)).length;
    expect(b).toBe(a);
    expect(a).toBe(Math.floor(sig.length / HOP));
  });
});
