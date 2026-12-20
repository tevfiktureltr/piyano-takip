// Nota paketlerini (.zip) açar ve tabletin kendi tarayıcı deposunda (IndexedDB) saklar.
import { unzipSync } from 'fflate';
import type { Score } from '../score/types';

const DB = 'piyano-takip';
const STORE = 'scores';

export class PackageError extends Error {}

type Stored = { id: string; title: string; score: Score; pages: Blob[]; added: number };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

function slug(s: string): string {
  return s.toLocaleLowerCase('tr').replace(/[^a-z0-9ğüşıöç]+/g, '-').replace(/^-|-$/g, '') || 'eser';
}

function validate(x: unknown): Score {
  const s = x as Score;
  if (!s || typeof s.title !== 'string' || !(s.tempo > 0) || !Array.isArray(s.pages) || !Array.isArray(s.measures) || !s.measures.length) {
    throw new PackageError('Nota paketindeki score.json beklenen biçimde değil.');
  }
  return s;
}

export async function importPackage(file: Blob): Promise<string> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new PackageError('Bu dosya bir nota paketi (.zip) değil ya da bozuk.');
  }
  if (!files['score.json']) throw new PackageError('Paket içinde score.json bulunamadı.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(files['score.json']));
  } catch {
    throw new PackageError('Paketteki score.json okunamadı.');
  }
  const score = validate(parsed);
  const pages = score.pages.map(p => {
    const data = files[p.image];
    if (!data) throw new PackageError(`Paket içinde ${p.image} sayfası eksik.`);
    return new Blob([data as Uint8Array<ArrayBuffer>], { type: 'image/webp' });
  });
  const id = slug(score.title);
  const item: Stored = { id, title: score.title, score, pages, added: Date.now() };
  await tx('readwrite', s => s.put(item));
  if (navigator.storage?.persist) void navigator.storage.persist().catch(() => {});
  return id;
}

export async function listScores(): Promise<{ id: string; title: string }[]> {
  const all = await tx<Stored[]>('readonly', s => s.getAll() as IDBRequest<Stored[]>);
  return all.sort((a, b) => a.title.localeCompare(b.title, 'tr')).map(({ id, title }) => ({ id, title }));
}

export async function loadScore(id: string): Promise<{ score: Score; pages: Blob[] }> {
  const item = await tx<Stored | undefined>('readonly', s => s.get(id) as IDBRequest<Stored | undefined>);
  if (!item) throw new PackageError('Eser bulunamadı.');
  return { score: item.score, pages: item.pages };
}

export async function deleteScore(id: string): Promise<void> {
  await tx('readwrite', s => s.delete(id));
}
