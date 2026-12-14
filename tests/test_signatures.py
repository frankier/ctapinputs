import json
from pathlib import Path

import pytest
from test_model import design

from ctapinputs.api import SIGNATURES, validate_api
from ctapinputs.cli import main
from ctapinputs.model import resolve


def test_catalog_coverage():
    catalog = Path(__file__).parents[1] / "src/ctapinputs/catalog.json"
    assert set(json.loads(catalog.read_text())) <= SIGNATURES.keys()
    for signature in SIGNATURES.values():
        assert signature["description"].strip()
        assert all(
            arg["description"].strip() for arg in signature["arguments"].values()
        )


@pytest.mark.parametrize(
    ("op", "args", "message"),
    [
        ("ctap:load_dtaa", {}, "unknown operation"),
        ("ctap:pipeline_looper", {}, "not a step"),
        ("ctap:load_data", {"typo": 12}, "unknown argument typo"),
        ("ctapinputs:scale", {}, "missing required argument factor"),
        ("ctap:resample_data", {"newsrate": True}, "expected number"),
        ("ctap:load_events", {"method": "handle"}, "missing required argument handle"),
        ("ctap:epoch_data", {"match": "substring"}, "expected choice"),
        ("ctap:epoch_data", {"timelim": [1]}, "expected pair"),
        ("ctap:fir_filter", {"locutoff": []}, "set at least one"),
    ],
)
def test_validate_reports_call_location(tmp_path, capsys, op, args, message):
    doc = design()
    call = doc["design"]["pipelines"][0]["stepSets"][0]["calls"][0]
    call.update(operation=op, args=args)
    path = tmp_path / "job.json"
    path.write_text(json.dumps(resolve(doc)))
    with pytest.raises(SystemExit) as exc:
        main(["validate", str(path)])
    error = capsys.readouterr().err
    assert exc.value.code == 2 and message in error and call["id"] in error


def test_tagged_parameters_and_unselected_steps():
    d = design()["design"]
    step = d["pipelines"][0]["stepSets"][0]
    d["instances"][0]["selected"] = []
    call = step["calls"][0]
    call.update(
        operation="ctap:epoch_data",
        args={
            "timelim": {
                "$type": "array",
                "dtype": "int32",
                "shape": [1, 2],
                "data": ["-500", "500"],
            }
        },
    )
    validate_api(d)
    call["args"]["timelim"]["data"][1] = "wrong"
    with pytest.raises(ValueError):
        validate_api(d)
