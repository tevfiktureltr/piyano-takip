import { describe, it, expect } from 'vitest';
import { turnIndex } from './layout';
import type { Score } from './types';

const m = (page: number, y: number) => ({ n: 0, page, box: [0.1, y, 0.8, 0.1] as [number, number, number, number], beats: 4, start: 0, notes: [] });

describe('turnIndex', () => {
  it('kapaklı ilk sayfada çevirme ilk ölçüde başlamaz', () => {
    const s = { version: 1, title: 't', tempo: 60, pages: [{ image: 'a' }, { image: 'b' }],
      measures: [m(0, 0.75), m(0, 0.75), m(1, 0.1)] } as unknown as Score;
    expect(turnIndex(s, 0)).toBe(1);
  });
  it('alt yarıdaki ilk ölçüyü seçer', () => {
    const s = { version: 1, title: 't', tempo: 60, pages: [{ image: 'a' }, { image: 'b' }],
      measures: [m(0, 0.1), m(0, 0.3), m(0, 0.6), m(0, 0.8), m(1, 0.1)] } as unknown as Score;
    expect(turnIndex(s, 0)).toBe(2);
    expect(turnIndex(s, 1)).toBe(-1);
  });
});
