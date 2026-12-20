import { readFileSync } from 'node:fs';

/** 16 bit PCM mono WAV okur. */
export function readWav(path: string): { sampleRate: number; data: Float32Array } {
  const b = readFileSync(path);
  let p = 12;
  let sampleRate = 0;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4);
    const size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') sampleRate = b.readUInt32LE(p + 12);
    if (id === 'data') {
      const n = size / 2;
      const data = new Float32Array(n);
      for (let i = 0; i < n; i++) data[i] = b.readInt16LE(p + 8 + i * 2) / 32768;
      return { sampleRate, data };
    }
    p += 8 + size;
  }
  throw new Error('WAV veri bölümü yok');
}
