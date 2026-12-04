import json

import pytest

from ctapinputs.executor import execute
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
