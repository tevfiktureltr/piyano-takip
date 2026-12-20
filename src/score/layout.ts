import type { Score } from './types';

/** Sayfadaki ölçülerin dizinleri. */
export function measuresOnPage(s: Score, page: number): number[] {
  return s.measures.flatMap((m, i) => (m.page === page ? [i] : []));
}

/**
 * Yarım sayfa çevirmenin tetiklendiği ölçünün dizini: sayfanın alt yarısındaki ilk ölçü.
 * Takip bu ölçüye ulaşınca, çalınmış üst yarının yerine sonraki sayfanın üst yarısı gösterilir.
 * Alt yarıda ölçü yoksa son satırın ilk ölçüsü. Son sayfa için -1.
 * Çevirme hiçbir zaman sayfanın ilk ölçüsünde başlamaz (örneğin kapaklı ilk sayfada
 * tek satır alt yarıdadır); o durumda sayfanın ikinci ölçüsü kullanılır.
 */
export function turnIndex(s: Score, page: number): number {
  if (page >= s.pages.length - 1) return -1;
  const idx = measuresOnPage(s, page);
  if (idx.length < 2) return -1;
  let t = idx.find(i => s.measures[i].box[1] + s.measures[i].box[3] / 2 >= 0.5);
  if (t === undefined) {
    const lastY = Math.max(...idx.map(i => s.measures[i].box[1]));
    t = idx.find(i => Math.abs(s.measures[i].box[1] - lastY) < 1e-4)!;
  }
  return t === idx[0] ? idx[1] : t;
}
