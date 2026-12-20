import 'fake-indexeddb/auto';
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { deleteScore, importPackage, listScores, loadScore, PackageError } from './library';

const score = {
  version: 1, title: 'Deneme Eseri', tempo: 60, pages: [{ image: 'pages/1.webp' }],
  measures: [{ n: 1, page: 0, box: [0, 0, 1, 0.2], beats: 4, start: 0, notes: [{ t: 0, d: 1, midi: 60 }] }],
};
const pkg = (files: Record<string, Uint8Array>) => new Blob([zipSync(files)]);
const good = () => pkg({ 'score.json': strToU8(JSON.stringify(score)), 'pages/1.webp': new Uint8Array([1, 2, 3]) });

describe('library', () => {
  beforeEach(async () => {
    for (const s of await listScores()) await deleteScore(s.id);
  });

  it('paketi açar, saklar ve listeler', async () => {
    const id = await importPackage(good());
    const list = await listScores();
    expect(list).toEqual([{ id, title: 'Deneme Eseri' }]);
    const loaded = await loadScore(id);
    expect(loaded.score.measures).toHaveLength(1);
    expect(loaded.pages).toHaveLength(1);
    expect(await loaded.pages[0].arrayBuffer()).toEqual(new Uint8Array([1, 2, 3]).buffer);
  });

  it('aynı eser ikinci kez yüklenince çoğalmaz', async () => {
    await importPackage(good());
    await importPackage(good());
    expect(await listScores()).toHaveLength(1);
  });

  it('bozuk dosyada anlaşılır hata verir', async () => {
    await expect(importPackage(new Blob([new Uint8Array([1, 2, 3])]))).rejects.toThrow(PackageError);
    await expect(importPackage(pkg({ 'x.txt': strToU8('a') }))).rejects.toThrow(/score.json/);
    await expect(importPackage(pkg({ 'score.json': strToU8(JSON.stringify(score)) }))).rejects.toThrow(/pages\/1.webp/);
  });
});
