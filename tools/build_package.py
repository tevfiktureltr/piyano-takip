"""Audiveris çıktısından (score.mxl + score.omr) ve PDF'ten nota paketi (.zip) üretir.

Kullanım:
    python build_package.py score.pdf score.mxl score.omr cikti.zip --title "Eser" --tempo 75

Paket içeriği:
    score.json    ölçüler (sayfa, kutu, zaman, piyano notaları), sayfalar, tempo
    pages/N.webp  sayfa görüntüleri
"""
import argparse
import json
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import music21 as m21

PAGE_WIDTH_PX = 1600


def read_layout(omr_path):
    """Her sayfa için ölçü kutularını döndürür: [[(x, y, w, h), ...], ...] (0–1 oranında)."""
    pages = []
    with zipfile.ZipFile(omr_path) as z:
        sheets = sorted(
            (n for n in z.namelist() if n.endswith(".xml") and n.startswith("sheet#")),
            key=lambda n: int(n.split("#")[1].split("/")[0]),
        )
        for name in sheets:
            root = ET.fromstring(z.read(name))
            pic = root.find(".//picture")
            pw, ph = float(pic.get("width")), float(pic.get("height"))
            boxes = []
            for system in root.find(".//page").findall("system"):
                ys = [
                    int(p.get("y"))
                    for staff in system.iter("staff")
                    for line in staff.find("lines")
                    for p in line.findall("point")
                ]
                top, bottom = min(ys), max(ys)
                pad = (bottom - top) * 0.22
                top, bottom = max(0, top - pad), min(ph, bottom + pad)
                # Aynı kimlikli yığınlar (ör. satır sonundaki uyarı ton işareti) tek ölçüdür.
                stacks = {}
                for st in system.iter("stack"):
                    sid = st.get("id")
                    l, r = int(st.get("left")), int(st.get("right"))
                    if sid in stacks:
                        stacks[sid] = (min(stacks[sid][0], l), max(stacks[sid][1], r))
                    else:
                        stacks[sid] = (l, r)
                for l, r in stacks.values():
                    boxes.append((l / pw, top / ph, (r - l) / pw, (bottom - top) / ph))
            pages.append(boxes)
    return pages


def read_measures(mxl_path):
    """Piyano partilerinden ölçü süreleri ve notaları (dörtlük cinsinden)."""
    score = m21.converter.parse(str(mxl_path))
    piano = [p for p in score.parts if (p.partName or "").lower() != "voice"]
    if not piano:
        raise ValueError("Piyano partisi bulunamadı")
    ref = list(piano[0].getElementsByClass("Measure"))
    out = []
    for i, meas in enumerate(ref):
        beats = float(meas.barDuration.quarterLength)
        notes = []
        for part in piano:
            pm = list(part.getElementsByClass("Measure"))[i]
            actual = float(pm.duration.quarterLength) or beats
            # Audiveris ritmi yanlış okuduysa notaları ölçüye sığdır.
            scale = beats / actual if actual > beats + 1e-6 else 1.0
            for el in pm.recurse().notes:
                t = float(el.getOffsetInHierarchy(pm)) * scale
                d = max(float(el.duration.quarterLength) * scale, 0.125)
                if t >= beats:
                    continue
                for p in el.pitches:
                    notes.append({"t": round(t, 4), "d": round(d, 4), "midi": int(p.midi)})
        notes.sort(key=lambda n: (n["t"], n["midi"]))
        out.append({"beats": beats, "notes": notes})
    return out


def render_pages(pdf_path, count):
    images = []
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            ["pdftoppm", "-png", "-scale-to-x", str(PAGE_WIDTH_PX), "-scale-to-y", "-1",
             str(pdf_path), f"{tmp}/p"],
            check=True,
        )
        pngs = sorted(Path(tmp).glob("p-*.png"), key=lambda p: int(p.stem.split("-")[1]))
        if len(pngs) != count:
            raise ValueError(f"PDF {len(pngs)} sayfa, Audiveris {count} sayfa")
        for png in pngs:
            webp = png.with_suffix(".webp")
            subprocess.run(["cwebp", "-quiet", "-q", "80", str(png), "-o", str(webp)], check=True)
            images.append(webp.read_bytes())
    return images


def build(pdf_path, mxl_path, omr_path, out_path, title, tempo):
    layout = read_layout(omr_path)
    measures = read_measures(mxl_path)
    flat = [(pi, box) for pi, boxes in enumerate(layout) for box in boxes]
    if len(flat) != len(measures):
        raise ValueError(f"Sayfadaki ölçü sayısı {len(flat)}, MusicXML'de {len(measures)}")
    images = render_pages(pdf_path, len(layout))

    start = 0.0
    items = []
    for n, ((page, box), meas) in enumerate(zip(flat, measures), start=1):
        items.append({
            "n": n,
            "page": page,
            "box": [round(v, 5) for v in box],
            "beats": meas["beats"],
            "start": start,
            "notes": meas["notes"],
        })
        start += meas["beats"]

    pages = []
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_STORED) as z:
        for i, img in enumerate(images, start=1):
            name = f"pages/{i}.webp"
            z.writestr(name, img)
            pages.append({"image": name})
        z.writestr("score.json", json.dumps(
            {"version": 1, "title": title, "tempo": tempo, "pages": pages, "measures": items},
            ensure_ascii=False,
        ))
    return out_path


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf")
    ap.add_argument("mxl")
    ap.add_argument("omr")
    ap.add_argument("out")
    ap.add_argument("--title", required=True)
    ap.add_argument("--tempo", type=float, required=True, help="dakikada dörtlük")
    a = ap.parse_args()
    build(a.pdf, a.mxl, a.omr, a.out, a.title, a.tempo)
    print(a.out)


if __name__ == "__main__":
    main()
