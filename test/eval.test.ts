// Sentezlenmiş kayıtlarla uçtan uca takip testi (önce tools/synth_tests.py çalıştırılmalı).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../src/audio/features';
import { Follower, type FollowerOptions } from '../src/follow/follower';
import { turnIndex } from '../src/score/layout';
import { buildTemplate } from '../src/score/template';
import { measureIndexAt, type Score } from '../src/score/types';
import { readWav } from './wav';

const DIR = new URL('./fixtures/', import.meta.url);
const SCORE = new URL('../data/i-have-nothing/score.json', import.meta.url);
const SCENARIOS = ['nominal', 'slow', 'fast', 'rubato', 'pause', 'vocal', 'noise', 'room', 'hum', 'hum2'];
// Başında çalınmayan süre olan kayıtlarda, uygulamadaki gibi önce 1,5 s ortam ölçülür.
const CALIBRATE = new Set(['hum', 'hum2']);

function interp(xs: number[], ys: number[], x: number) {
  if (x <= xs[0]) return ys[0];
  const i = Math.min(xs.length - 1, Math.ceil(x / (xs[1] - xs[0])));
  const a = i - 1;
  const t = (x - xs[a]) / (xs[i] - xs[a]);
  return ys[a] + t * (ys[i] - ys[a]);
}

export function run(score: Score, name: string, opt: Partial<FollowerOptions> = {}) {
  const { sampleRate, data } = readWav(new URL(`${name}.wav`, DIR).pathname);
  const truth = JSON.parse(readFileSync(new URL(`${name}.json`, DIR), 'utf8')) as { times: number[]; beats: number[] };
  const fx = new FeatureExtractor(sampleRate);
  const fol = new Follower(buildTemplate(score, fx.frameSec), opt);
  let ok = 0;
  let exact = 0;
  let total = 0;
  const lags: number[] = [];
  const reached = new Map<number, number>(); // ölçü dizini → takibin ilk ulaştığı saniye
  let i0 = 0;
  if (CALIBRATE.has(name)) {
    fx.startNoiseCapture();
    i0 = Math.round(1.5 * sampleRate);
    fx.push(data.subarray(0, i0));
    fx.endNoiseCapture();
  }
  for (let i = i0; i < data.length; i += 128) {
    for (const f of fx.push(data.subarray(i, i + 128))) {
      const pos = fol.update(f);
      const tb = interp(truth.times, truth.beats, f.time);
      const tm = measureIndexAt(score, tb);
      const pm = measureIndexAt(score, pos.beat);
      if (!reached.has(pm)) for (let k = 0; k <= pm; k++) if (!reached.has(k)) reached.set(k, f.time);
      if (f.time > 2 && tm < score.measures.length) {
        total++;
        if (Math.abs(pm - tm) <= 1) ok++;
        if (pm === tm) exact++;
        lags.push(tb - pos.beat);
      }
    }
  }
  // Sayfa çevirme: takip yarım çevirme ölçüsüne, sayfanın son ölçüsü gerçekte başlamadan önce ulaşmalı.
  const turns = score.pages.slice(0, -1).map((_, p) => {
    const ti = turnIndex(score, p);
    const lastIdx = score.measures.map((m, i) => (m.page === p ? i : -1)).filter(i => i >= 0).pop()!;
    // Çevirme sayfanın son ölçüsünde başlıyorsa (kapaklı ilk sayfa) o ölçü bitmeden ulaşılması yeterli.
    const deadline = ti === lastIdx ? score.measures[lastIdx + 1].start : score.measures[lastIdx].start;
    const lastStart = truth.times[truth.beats.findIndex(b => b >= deadline)];
    const got = reached.get(ti) ?? Infinity;
    return { page: p + 1, early: lastStart - got };
  });
  lags.sort((a, b) => a - b);
  const secPerBeat = 60 / score.tempo;
  return {
    accuracy: ok / total,
    exact: exact / total,
    medianLagSec: lags[lags.length >> 1] * secPerBeat,
    turns,
  };
}

describe.runIf(existsSync(SCORE))('sentez kayıtlarıyla takip', () => {
  const score = existsSync(SCORE) ? (JSON.parse(readFileSync(SCORE, 'utf8')) as Score) : (null as never);
  for (const name of SCENARIOS) {
    it.runIf(existsSync(new URL(`${name}.wav`, DIR)))(name, () => {
      const r = run(score, name);
      console.log(name, 'doğruluk', (r.accuracy * 100).toFixed(1) + '%', 'tam', (r.exact * 100).toFixed(1) + '%', 'gecikme', r.medianLagSec.toFixed(2) + 's',
        'çevirme (sn önce)', r.turns.map(t => t.early.toFixed(1)).join(' '));
      expect(r.accuracy).toBeGreaterThanOrEqual(0.9);
      expect(Math.abs(r.medianLagSec)).toBeLessThan(0.5);
      for (const t of r.turns) expect(t.early, `sayfa ${t.page}`).toBeGreaterThan(0);
    });
  }
});
