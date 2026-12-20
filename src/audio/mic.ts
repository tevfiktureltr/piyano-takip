// Tablet mikrofonunu açar ve gelen sesi kare kare özelliklere çevirir.
import { FeatureExtractor, type Frame } from './features';

export type Mic = {
  /** Teşhis kaydı açıksa şimdiye kadar duyulan ses (16 bit WAV). */
  recording(): Blob | null;
  sampleRate: number;
  frameSec: number;
  /** Ortam gürültüsünü ölçüp sessizlik eşiğini ayarlar. */
  calibrate(seconds: number): Promise<number>;
  stop(): void;
};

export class MicError extends Error {
  constructor(readonly kind: 'denied' | 'unsupported' | 'other', message: string) {
    super(message);
  }
}

const MAX_RECORD_SEC = 300;

export async function startMic(onFrame: (f: Frame) => void, record = false): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new MicError('unsupported', 'Bu tarayıcı mikrofona erişemiyor. Sayfa HTTPS üzerinden açılmalı.');
  }
  // iPad Safari ses motorunu yalnız doğrudan bir dokunmanın içinde açar: önce onu kur.
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const resumed = ctx.resume();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch (e) {
    void ctx.close();
    const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    throw new MicError(denied ? 'denied' : 'other', String(e));
  }
  await resumed;
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklet.js`);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 0 });
  src.connect(node);
  const fx = new FeatureExtractor(ctx.sampleRate);

  let measuring = false;
  const chunks: Float32Array[] = [];
  let recorded = 0;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (record && recorded < MAX_RECORD_SEC * ctx.sampleRate) {
      chunks.push(e.data.slice());
      recorded += e.data.length;
    }
    for (const f of fx.push(e.data)) if (!measuring) onFrame(f);
  };

  return {
    sampleRate: ctx.sampleRate,
    frameSec: fx.frameSec,
    async calibrate(seconds) {
      measuring = true;
      fx.startNoiseCapture();
      await new Promise(r => setTimeout(r, seconds * 1000));
      measuring = false;
      return fx.endNoiseCapture();
    },
    recording() {
      return record ? toWav(chunks, ctx.sampleRate) : null;
    },
    stop() {
      node.port.onmessage = null;
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
      void ctx.close();
    },
  };
}

function toWav(chunks: Float32Array[], sampleRate: number): Blob {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks)
    for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 32767, true);
  return new Blob([buf], { type: 'audio/wav' });
}
