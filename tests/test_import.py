import shutil
from pathlib import Path

import pytest

from ctapinputs.importer import import_job
from ctapinputs.model import resolve

pytestmark = pytest.mark.skipif(
    not shutil.which("octave-cli"), reason="requires GNU Octave"
)
JOBS = Path(__file__).with_name("jobs")
DOWNLOAD = JOBS.parents[1] / "download"


def test_repeated_call_binding(tmp_path):
    for name in ("A", "B"):
        (tmp_path / f"{name}.set").touch()
    job = import_job(
        JOBS / "runctap_fixture.m", {"proj_root": str(tmp_path), "step_sets": 2}
    )
    run = job["plan"]["instances"][0]
    values = run["config"]["custom"]
    assert values["callback"]["id"] == "any"
    assert values["matrix"] == {
        "$type": "array",
        "dtype": "double",
        "shape": [2, 2],
        "data": [1, 3, 2, 4],
    }
    empty, nested = values["nested"]["data"]
    assert empty["shape"] == [0, 0]
    large, special = nested["data"]
    assert large["data"] == [str(2**60)]
    assert special["shape"] == [3, 1] and special["data"] == ["NaN", "Inf", "-Inf"]
    assert len(job["plan"]["cases"]) == 2
    assert [s["calls"][0]["args"] for s in run["stepSets"]] == [{"factor": 3}]
    assert run["stepSets"][0]["input"]["stepSetId"] == "prepare"
    assert [
        s["calls"][0]["args"] for s in job["design"]["pipelines"][0]["stepSets"]
    ] == [{"factor": 2}, {"factor": 3}]


@pytest.mark.skipif(not DOWNLOAD.is_dir(), reason="local acceptance corpus")
@pytest.mark.parametrize("name", ["PSICAT", "vigilance", "tacseeg"])
def test_downloaded_jobs(name, tmp_path):
    folder = DOWNLOAD / name
    entry = next(folder.glob("runctap*.m"))
    root = folder if name == "tacseeg" else folder.parent
    if name == "PSICAT":
        (tmp_path / "psicat").symlink_to(folder)
        root = tmp_path
    args = {"proj_root": str(root)}
    job = import_job(entry, args)
    runs = job["plan"]["instances"]
    steps = runs[0]["stepSets"]
    if name == "PSICAT":
        assert [
            c["args"]["filtorder"]
            for c in steps[0]["calls"]
            if c["operation"].endswith("fir_filter")
        ] == [12480, 1248]
        assert len(steps[3]["calls"]) == 4 and not steps[3]["save"]
        selected = import_job(entry, {**args, "step_sets": 3, "subjects": 1002})
        clean = selected["plan"]["instances"][0]["stepSets"][0]
        assert (
            next(
                c["args"]["method"]
                for c in clean["calls"]
                if c["operation"].endswith("detect_bad_channels")
            )
            == "maha_fast"
        )
    elif name == "vigilance":
        calls = steps[0]["calls"]
        assert [
            c["args"]["newsrate"]
            for c in calls
            if c["operation"].endswith("resample_data")
        ] == [512, 32]
        assert [
            c["args"]["types"]
            for c in calls
            if c["operation"].endswith("extract_signal")
        ] == ["BVP", "EDA"]
        assert len(calls) == 13 and not steps[0]["save"]
    else:
        assert len(job["design"]["pipelines"]) == 5 and len(runs) == 8
        assert runs[-1]["source"]["instanceId"] == "pipe1B"
        assert runs[-2]["stepSets"][0]["qcSet"] == 5
        assert "events_example" not in job["plan"]["measurements"]
        resumed = import_job(entry, {**args, "runps": 5})
        assert all(
            r["source"]["kind"] == "external" for r in resumed["plan"]["instances"]
        )
    assert resolve(job)["plan"] == job["plan"]


def test_editor_and_octave_bind_equivalent_calls(tmp_path):
    import json
    import subprocess

    from ctapinputs.executor import execute, scale

    for name in ("A", "B"):
        (tmp_path / f"{name}.set").touch()
    imported = import_job(JOBS / "runctap_fixture.m", {"proj_root": str(tmp_path)})
    editor = JOBS.parents[1] / "ctap-samplecode-generation"
    script = """import {example, makeDesign} from './src/design.js';
      const form = example();
      for (const s of form.pipes[0].linearSettings) s.funcsSettings[0].funcName = 'CTAP_scale';
      console.log(JSON.stringify(makeDesign(form)));"""
    authored = json.loads(
        subprocess.check_output(
            ["node", "--input-type=module", "-e", script], cwd=editor
        )
    )

    def coordinates(doc):
        return [
            (s["id"], s["qcSet"], c["operation"], c["funAtSet"], c["args"])
            for s in resolve(doc)["plan"]["instances"][0]["stepSets"]
            for c in s["calls"]
        ]

    assert coordinates(authored) == coordinates(imported)
    for name, doc in [("authored", authored), ("imported", imported)]:
        results = execute(doc, tmp_path / name, {"ctap:CTAP_scale": scale})
        assert len(results["steps"]) == 4
        out = json.loads(Path(results["steps"][-1]["checkpoint"]).read_text())
        assert out["samples"][0] == 12


def test_branch_workbook_and_resume(tmp_path):
    import openpyxl

    book = openpyxl.Workbook()
    subject = book.active
    assert subject is not None
    subject.title = "subject"
    subject.append(["subject", "subjectnr"])
    subject.append(["participant", 1])
    sheet = book.create_sheet("measurement")
    sheet.append(
        [
            "subject",
            "session",
            "measurement",
            "casename",
            "physiodata",
            "measurementlog",
        ]
    )
    sheet.append(["participant", 1, "session", "case", "record.easy", "NA"])
    book.create_sheet("events_example")
    book.save(tmp_path / "mc.xlsx")
    (tmp_path / "raw").mkdir()
    (tmp_path / "raw" / "record.easy").touch()
    args = {"proj_root": str(tmp_path)}
    entry = JOBS / "runctap_branches.m"
    full = import_job(entry, args)["plan"]
    assert full["measurements"]["measurement"][0]["physiodata"] == str(
        tmp_path / "raw" / "record.easy"
    )
    assert set(full["measurements"]) == {"subject", "measurement"}
    assert [r["analysisRoot"] for r in full["instances"]] == [
        "a/tppd",
        "b/tppd",
        "a/child/tppd",
        "b/child/tppd",
    ]
    assert [r["stepSets"][0]["qcSet"] for r in full["instances"]] == [1, 2, 3, 3]
    partial = import_job(entry, {**args, "runps": 3})["plan"]
    assert [r["source"]["kind"] for r in partial["instances"]] == [
        "external",
        "external",
    ]
