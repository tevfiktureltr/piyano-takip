import json
import zipfile
from pathlib import Path

import pytest

from build_package import build

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "i-have-nothing"


@pytest.fixture(scope="module")
def pkg(tmp_path_factory):
    out = tmp_path_factory.mktemp("pkg") / "i-have-nothing.zip"
    build(DATA / "score.pdf", DATA / "score.mxl", DATA / "score.omr", out,
          title="I Have Nothing", tempo=75)
    z = zipfile.ZipFile(out)
    return z, json.loads(z.read("score.json"))


def test_measures_and_pages(pkg):
    z, s = pkg
    assert len(s["measures"]) == 63
    assert [m["n"] for m in s["measures"]] == list(range(1, 64))
    assert len(s["pages"]) == 9
    for p in s["pages"]:
        assert p["image"] in z.namelist()
    assert [m["n"] for m in s["measures"] if m["page"] == 0] == [1, 2]
    assert [m["n"] for m in s["measures"] if m["page"] == 1] == list(range(3, 12))
    assert s["measures"][-1]["page"] == 8


def test_boxes_inside_page(pkg):
    _, s = pkg
    for m in s["measures"]:
        x, y, w, h = m["box"]
        assert 0 <= x < 1 and 0 <= y < 1 and 0 < w <= 1 and 0 < h <= 1
        assert x + w <= 1.0001 and y + h <= 1.0001
    # measure 3 is left of measure 4 on the same system
    m3, m4 = s["measures"][2], s["measures"][3]
    assert m3["box"][0] < m4["box"][0] and abs(m3["box"][1] - m4["box"][1]) < 1e-6


def test_timeline(pkg):
    _, s = pkg
    starts = [m["start"] for m in s["measures"]]
    assert starts[0] == 0
    for a, b in zip(s["measures"], s["measures"][1:]):
        assert b["start"] == pytest.approx(a["start"] + a["beats"])
    assert s["measures"][0]["beats"] == 6  # 12/8 in quarters
    assert s["tempo"] == 75


def test_piano_notes_only(pkg):
    _, s = pkg
    m1 = s["measures"][0]["notes"]
    pcs = {n["midi"] % 12 for n in m1}
    assert {2, 6, 7} <= pcs  # D, F#, G
    for m in s["measures"]:
        for n in m["notes"]:
            assert 0 <= n["t"] < m["beats"] + 1e-6 and n["d"] > 0
            assert 21 <= n["midi"] <= 108
    m19 = {n["midi"] % 12 for n in s["measures"][18]["notes"]}
    assert 10 in m19  # B-flat
    # 5. ölçü notada tam es (6/8); diğer her ölçüde piyano notası var
    assert s["measures"][4]["notes"] == [] and s["measures"][4]["beats"] == 3
    assert all(m["notes"] for m in s["measures"] if m["n"] != 5)
