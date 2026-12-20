// Tablet mikrofonunu açar ve gelen sesi kare kare özelliklere çevirir.
import { FeatureExtractor, type Frame } from './features';

export type Mic = {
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

export async function startMic(onFrame: (f: Frame) => void): Promise<Mic> {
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

  let measuring: number[] | null = null;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    for (const f of fx.push(e.data)) {
      if (measuring) measuring.push(f.rms);
      else onFrame(f);
    }
  };

  return {
    sampleRate: ctx.sampleRate,
    frameSec: fx.frameSec,
    async calibrate(seconds) {
      measuring = [];
      await new Promise(r => setTimeout(r, seconds * 1000));
      const vals = measuring.sort((a, b) => a - b);
      measuring = null;
      // Gürültünün üst %80'lik değerinin 2,5 katı; çok sessiz odada en az 0,002.
      const noise = vals.length ? vals[Math.floor(vals.length * 0.8)] : 0;
      fx.silenceRms = Math.min(0.015, Math.max(0.002, noise * 2.5));
      return fx.silenceRms;
    },
    stop() {
      node.port.onmessage = null;
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
      void ctx.close();
    },
  };
}
