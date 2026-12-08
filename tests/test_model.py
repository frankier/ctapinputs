import json

import pytest

from ctapinputs.executor import execute
from ctapinputs.manifest import Job
from ctapinputs.model import checked_plan, resolve


def design():
    return {
        "format": "ctap-job",
        "schemaVersion": 1,
        "design": {
            "pipelines": [
                {
                    "id": "demo",
                    "stepSets": [
                        {
                            "id": "prepare",
                            "calls": [
                                {
                                    "id": "one",
                                    "operation": "ctapinputs:scale",
                                    "args": {"factor": 2},
                                }
                            ],
                        },
                        {
                            "id": "finish",
                            "calls": [
                                {
                                    "id": "two",
                                    "operation": "ctapinputs:scale",
                                    "args": {"factor": 3},
                                }
                            ],
                        },
                    ],
                }
            ],
            "instances": [{"id": "demo", "pipeline": "demo", "analysisRoot": "demo"}],
            "cases": ["A", "B"],
            "measurements": {
                "measurement": [
                    {"casename": "A", "input": {"samples": [1]}},
                    {"casename": "B", "input": {"samples": [2]}},
                ]
            },
        },
    }


def test_state_and_resume(tmp_path):
    doc = design()
    counts = []

    def scale(eeg, cfg, args):
        counts.append(cfg.get("n", 0))
        cfg["n"] = counts[-1] + 1
        return {"samples": [x * args["factor"] for x in eeg["samples"]]}, cfg

    result = execute(doc, tmp_path, {"ctapinputs:scale": scale})
    assert counts == [0, 1, 0, 1]
    from pathlib import Path

    assert [
        json.loads(Path(s["checkpoint"]).read_text())["samples"]
        for s in result["steps"]
    ] == [[2], [6], [4], [12]]
    spec = doc["design"]["instances"][0]
    spec.update(selected=["finish"], options={"overwrite": True})
    resumed = execute(doc, tmp_path)
    assert [s["calls"] for s in resumed["steps"]] == [["two"], ["two"]]


def test_stale_plan():
    doc = resolve(design())
    doc["design"]["cases"].pop()
    with pytest.raises(ValueError, match="stale"):
        checked_plan(doc)


def test_rebind_paths_and_reject_invalid_array_shape(tmp_path):
    doc = design()
    doc["design"]["roots"] = {"data": str(tmp_path)}
    args = doc["design"]["pipelines"][0]["stepSets"][0]["calls"][0]["args"]
    args["source"] = {"$type": "path", "root": "data", "path": "raw/record.bdf"}
    resolved = resolve(doc)["plan"]["instances"][0]["stepSets"][0]["calls"][0]
    assert resolved["args"]["source"] == str(tmp_path / "raw/record.bdf")
    args["limits"] = {"$type": "array", "dtype": "double", "shape": [2, 1], "data": [1]}
    with pytest.raises(ValueError, match="shape"):
        resolve(doc)


def test_failed_plugin_records_call(tmp_path):
    doc = design()

    def fail(eeg, cfg, args):
        raise RuntimeError("invalid input")

    with pytest.raises(RuntimeError, match="invalid input"):
        execute(doc, tmp_path, {"ctapinputs:scale": fail})
    record = json.loads((tmp_path / "ctap-run.json").read_text())
    assert record["steps"][0]["failedCall"] == "one"


def test_manifest_models_read_resolver_output():
    job = Job.model_validate_json(json.dumps(resolve(design())))
    (run,) = job.plan.instances
    assert job.plan.cases == ["A", "B"]
    assert run.analysisRoot == "demo"
    assert [(step.id, step.qcSet, step.calls[0].args) for step in run.stepSets] == [
        ("prepare", 1, {"factor": 2}),
        ("finish", 2, {"factor": 3}),
    ]


def test_legacy_wrapper_names_and_frozen_digest():
    from ctapinputs.model import digest

    doc = design()
    first = doc["design"]["pipelines"][0]["stepSets"][0]["calls"][0]
    first["operation"] = "ctap:scale"
    old = resolve(doc)
    old["design"]["pipelines"][0]["stepSets"][0]["calls"][0]["operation"] = (
        "ctap:CTAP_scale"
    )
    plan = old["plan"]
    plan["designDigest"] = digest(old["design"])
    plan["instances"][0]["stepSets"][0]["calls"][0]["operation"] = "ctap:CTAP_scale"
    plan["requirements"] = ["ctap:CTAP_scale", "ctapinputs:scale"]
    assert checked_plan(old)["requirements"] == ["ctap:scale", "ctapinputs:scale"]
    assert (
        resolve(old)["design"]["pipelines"][0]["stepSets"][0]["calls"][0]["operation"]
        == "ctap:scale"
    )
    plan["instances"][0]["stepSets"][0]["calls"][0]["args"]["factor"] = 42
    with pytest.raises(ValueError, match="stale"):
        checked_plan(old)
