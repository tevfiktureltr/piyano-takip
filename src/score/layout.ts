import type { Score } from './types';

/** Sayfadaki ölçülerin dizinleri. */
export function measuresOnPage(s: Score, page: number): number[] {
  return s.measures.flatMap((m, i) => (m.page === page ? [i] : []));
}

/**
 * Yarım sayfa çevirmenin tetiklendiği ölçünün dizini: sayfanın alt yarısındaki ilk ölçü.
 * Takip bu ölçüye ulaşınca, çalınmış üst yarının yerine sonraki sayfanın üst yarısı gösterilir.
 * Alt yarıda ölçü yoksa son satırın ilk ölçüsü. Son sayfa için -1.
 */
export function turnIndex(s: Score, page: number): number {
  if (page >= s.pages.length - 1) return -1;
  const idx = measuresOnPage(s, page);
  if (idx.length === 0) return -1;
  const lower = idx.find(i => s.measures[i].box[1] + s.measures[i].box[3] / 2 >= 0.5);
  if (lower !== undefined) return lower;
  const lastY = Math.max(...idx.map(i => s.measures[i].box[1]));
  return idx.find(i => Math.abs(s.measures[i].box[1] - lastY) < 1e-4)!;
}
