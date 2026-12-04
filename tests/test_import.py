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
