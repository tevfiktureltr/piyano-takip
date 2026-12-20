// Nota paketindeki score.json'un biçimi (tools/build_package.py üretir).
export type Note = { t: number; d: number; midi: number }; // ölçü içi dörtlük
export type Measure = {
  n: number;
  page: number; // 0'dan başlar
  box: [number, number, number, number]; // x, y, w, h (sayfa oranı 0–1)
  beats: number; // ölçü süresi, dörtlük
  start: number; // eser başından, dörtlük
  notes: Note[];
};
export type Score = {
  version: number;
  title: string;
  tempo: number; // dakikada dörtlük
  pages: { image: string }[];
  measures: Measure[];
};

export function totalBeats(s: Score): number {
  const last = s.measures[s.measures.length - 1];
  return last.start + last.beats;
}

/** Verilen vuruştaki ölçünün dizini (0'dan). */
export function measureIndexAt(s: Score, beat: number): number {
  const ms = s.measures;
  let lo = 0;
  let hi = ms.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ms[mid].start <= beat) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
