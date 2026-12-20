"""Takip motorunu sınamak için nota paketinden sentezlenmiş piyano kayıtları üretir.

Kullanım:
    python synth_tests.py ../data/i-have-nothing/score.json ../data/i-have-nothing/score.mxl ../test/fixtures

Her senaryo için:
    <ad>.wav   44,1 kHz mono, 16 bit
    <ad>.json  {"times": [...], "beats": [...]}: kayıttaki saniye → notadaki dörtlük eşlemesi
"""
import json
import math
import random
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import mido
import music21 as m21
import numpy as np

SF2 = "/usr/share/sounds/sf2/FluidR3_GM.sf2"
SR = 44100
TPB = 480  # MIDI tick / dörtlük


def tempo_factor(kind):
    """Dörtlük → tempo çarpanı işlevi (1: nominal)."""
    if kind == "slow":
        return lambda b: 0.8
    if kind == "fast":
        return lambda b: 1.2
    if kind == "rubato":
        return lambda b: 1 + 0.15 * math.sin(2 * math.pi * b / 18) + 0.05 * math.sin(2 * math.pi * b / 5)
    return lambda b: 1.0


def warp(score, kind, pauses):
    """Dörtlük → saniye eşlemesi (ince adımlarla sayısal integral). pauses: {dörtlük: saniye}."""
    spb = 60 / score["tempo"]
    f = tempo_factor(kind)
    last = score["measures"][-1]
    total = last["start"] + last["beats"] + 4
    step = 1 / 64
    beats = np.arange(0, total + step, step)
    secs = np.zeros_like(beats)
    for i in range(1, len(beats)):
        secs[i] = secs[i - 1] + step * spb / f(beats[i - 1])
        for pb, ps in pauses.items():
            if beats[i - 1] < pb <= beats[i]:
                secs[i] += ps
    return beats, secs


def voice_notes(mxl, score):
    s = m21.converter.parse(str(mxl))
    voice = [p for p in s.parts if (p.partName or "").lower() == "voice"]
    out = []
    if not voice:
        return out
    ms = list(voice[0].getElementsByClass("Measure"))
    for meas, info in zip(ms, score["measures"]):
        beats = info["beats"]
        actual = float(meas.duration.quarterLength) or beats
        scale = beats / actual if actual > beats + 1e-6 else 1.0
        for el in meas.recurse().notes:
            t = float(el.getOffsetInHierarchy(meas)) * scale
            if t >= beats:
                continue
            for p in el.pitches:
                out.append((info["start"] + t, float(el.duration.quarterLength) * scale, int(p.midi)))
    return out


def render(score, mxl, out_dir, name, kind="nominal", pauses=None, vocal=False, noise=0.0, seed=1,
           reverb=0.0, detune_cents=0.0, hum_lead=False):
    rnd = random.Random(seed)
    beats, secs = warp(score, kind, pauses or {})
    to_sec = lambda b: float(np.interp(b, beats, secs))

    events = []  # (saniye, mesaj)
    for m in score["measures"]:
        # Pedal: her ölçü başında bas, ölçü sonundan hemen önce bırak.
        events.append((to_sec(m["start"]) + 0.02, mido.Message("control_change", control=64, value=127, channel=0)))
        events.append((to_sec(m["start"] + m["beats"]) - 0.03, mido.Message("control_change", control=64, value=0, channel=0)))
        for n in m["notes"]:
            b = m["start"] + n["t"]
            on = to_sec(b) + rnd.gauss(0, 0.015)
            off = to_sec(b + n["d"])
            vel = max(30, min(110, int(rnd.gauss(70 if n["midi"] >= 60 else 62, 10))))
            events.append((max(0, on), mido.Message("note_on", note=n["midi"], velocity=vel, channel=0)))
            events.append((max(on + 0.05, off), mido.Message("note_off", note=n["midi"], velocity=0, channel=0)))
    if vocal:
        events.append((0, mido.Message("program_change", program=52, channel=1)))  # koro "aah"
        for b, d, midi in voice_notes(mxl, score):
            on, off = to_sec(b), to_sec(b + d)
            events.append((on, mido.Message("note_on", note=midi, velocity=95, channel=1)))
            events.append((off, mido.Message("note_off", note=midi, velocity=0, channel=1)))
    events.sort(key=lambda e: (e[0], e[1].type == "note_on"))

    mid = mido.MidiFile(ticks_per_beat=TPB)
    tr = mido.MidiTrack()
    mid.tracks.append(tr)
    tr.append(mido.MetaMessage("set_tempo", tempo=500000))  # 120 bpm: 1 s = 960 tick
    t_prev = 0.0
    for t, msg in events:
        dt = int(round((t - t_prev) * TPB * 2))
        tr.append(msg.copy(time=max(0, dt)))
        t_prev += max(0, dt) / (TPB * 2)

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    wav = out_dir / f"{name}.wav"
    with tempfile.TemporaryDirectory() as tmp:
        mf = Path(tmp) / "x.mid"
        raw = Path(tmp) / "x.wav"
        mid.save(mf)
        subprocess.run(["fluidsynth", "-ni", "-q", "-g", "0.6", "-r", str(SR), "-F", str(raw), SF2, str(mf)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with wave.open(str(raw)) as w:
            ch = w.getnchannels()
            data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if ch == 2:
        data = data.reshape(-1, 2).mean(axis=1)
    if reverb:
        # Yankılı oda: üstel sönümlü gürültüden oluşan dürtü yanıtı.
        rng = np.random.default_rng(seed + 100)
        n_ir = int(SR * reverb)
        ir = rng.standard_normal(n_ir).astype(np.float32) * np.exp(-6.9 * np.arange(n_ir) / n_ir).astype(np.float32)
        ir *= 0.6 / np.sqrt((ir ** 2).sum())
        ir[0] = 1.0
        nfft = 1 << int(np.ceil(np.log2(len(data) + n_ir)))
        data = np.fft.irfft(np.fft.rfft(data, nfft) * np.fft.rfft(ir, nfft), nfft)[: len(data)].astype(np.float32)
    stretch = 1.0
    if detune_cents:
        # Akordu kaymış piyano: yeniden örnekleme (perde ve süre birlikte değişir).
        ratio = 2 ** (detune_cents / 1200)
        src = np.arange(0, len(data) - 1, ratio)
        data = np.interp(src, np.arange(len(data)), data).astype(np.float32)
        stretch = 1 / ratio
    if hum_lead:
        # Gerçek oda: uğultu (50 Hz şebeke harmonikleri, 120 Hz fan) ve otomatik kazanç gibi
        # yavaşça dalgalanan geniş bant gürültü. Çalma başlamadan önce de sürer.
        rng = np.random.default_rng(seed + 7)
        t = np.arange(len(data)) / SR
        tone = sum(a * np.sin(2 * np.pi * f * t) for f, a in ((50, 0.004), (100, 0.003), (150, 0.002), (120, 0.003), (240, 0.0015)))
        pump = 1 + 0.5 * np.sin(2 * np.pi * 0.4 * t) + 0.3 * np.sin(2 * np.pi * 1.3 * t)
        data = data + (tone + 0.004 * rng.standard_normal(len(data)) * pump).astype(np.float32)
    if noise:
        rng = np.random.default_rng(seed)
        white = rng.standard_normal(len(data)).astype(np.float32)
        brown = np.cumsum(white) * 0.02
        brown -= np.convolve(brown, np.ones(4410) / 4410, mode="same")
        data = data + noise * (white * 0.3 + brown)
    data = np.clip(data, -1, 1)
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((data * 32767).astype(np.int16).tobytes())

    secs = secs * stretch
    grid = np.arange(0, secs[-1], 0.05)
    truth = {"times": grid.round(3).tolist(), "beats": np.interp(grid, secs, beats).round(4).tolist()}
    (out_dir / f"{name}.json").write_text(json.dumps(truth))
    return wav


SCENARIOS = {
    "nominal": dict(kind="nominal"),
    "slow": dict(kind="slow"),
    "fast": dict(kind="fast"),
    "rubato": dict(kind="rubato"),
    "pause": dict(kind="nominal", pauses={12.0: 4.0, 180.0: 4.0}),  # 3. ölçü başı ve eserin ortası
    "vocal": dict(kind="rubato", vocal=True),
    "noise": dict(kind="nominal", noise=0.01),
    "room": dict(kind="rubato", reverb=1.2, detune_cents=25, noise=0.006),
    # Başlat'a basıldıktan sonra 8 s yalnız yüksek oda uğultusu, sonra çalma.
    "hum": dict(kind="rubato", pauses={0.001: 8.0}, noise=0.02),
    # Uğultu + dalgalanan gürültü; Başlat'tan sonra 10 s çalınmaz.
    "hum2": dict(kind="rubato", pauses={0.001: 10.0}, hum_lead=True),
}


def main():
    score_path, mxl, out_dir = sys.argv[1:4]
    only = sys.argv[4:] or list(SCENARIOS)
    score = json.loads(Path(score_path).read_text())
    for i, name in enumerate(only):
        print(render(score, mxl, out_dir, name, seed=i + 1, **SCENARIOS[name]))


if __name__ == "__main__":
    main()
