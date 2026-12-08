"""Small reference backend for operations on JSON data and per-case configuration."""

import json
import os
import tempfile
from copy import deepcopy
from pathlib import Path

from .model import checked_plan, digest, index
from .operations import canonical_operation


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as file:
        try:
            json.dump(value, file, indent=2, ensure_ascii=False, allow_nan=False)
            file.write("\n")
            file.close()
            os.replace(file.name, path)
        finally:
            Path(file.name).unlink(missing_ok=True)


def scale(eeg, cfg, args):
    cfg["calls"] = cfg.get("calls", 0) + 1
    samples = eeg["samples"]
    if isinstance(samples, dict) and samples.get("$type") == "array":
        samples = samples["data"]
    return {"samples": [sample * args["factor"] for sample in samples]}, cfg


OPERATIONS = {"ctapinputs:scale": scale}


def execute(document, directory, operations=None, *, external=None):
    plan = checked_plan(document)
    operations = (
        OPERATIONS
        if operations is None
        else {canonical_operation(key): fn for key, fn in operations.items()}
    )
    missing = set(plan["requirements"]) - operations.keys()
    if missing:
        raise ValueError(
            "Missing backend implementations: " + ", ".join(sorted(missing))
        )
    if plan["postprocess"]:
        raise ValueError("This backend does not implement branch post-processing")
    mc = index(plan["measurements"]["measurement"], "casename")
    results = []

    def path_for(instance, step, case):
        return (
            Path(directory) / "checkpoints" / (digest([instance, step, case]) + ".json")
        )

    for run in plan["instances"]:
        for case in plan["cases"]:
            measurement = mc[case]
            cfg = deepcopy(run["config"])
            cfg.update(
                measurement=deepcopy(measurement), MC=deepcopy(plan["measurements"])
            )
            cfg["subject"] = [
                s
                for s in cfg["MC"].get("subject", [])
                if s.get("subject") == measurement.get("subject")
            ]
            for step in run["stepSets"]:
                path = path_for(run["id"], step["id"], case)
                row = {
                    "case": case,
                    "instance": run["id"],
                    "stepSet": step["id"],
                    "calls": [],
                }
                results.append(row)
                if (
                    step["save"]
                    and path.exists()
                    and not run["options"].get("overwrite", False)
                ):
                    row.update(status="skipped", checkpoint=str(path))
                    continue
                source = step["input"]
                if source["kind"] == "raw":
                    eeg = deepcopy(measurement.get("input", {}))
                elif source["kind"] == "checkpoint":
                    checkpoint = path_for(
                        source["instanceId"], source["stepSetId"], case
                    )
                    eeg = json.loads(checkpoint.read_text())
                elif external:
                    eeg = external(source, measurement)
                else:
                    raise ValueError(f"External checkpoint requires a loader: {source}")
                for call in step["calls"]:
                    cfg.setdefault("pipe", {})["current"] = {
                        "set": step["qcSet"],
                        "funAtSet": call["funAtSet"],
                    }
                    try:
                        eeg, changes = operations[call["operation"]](
                            eeg, cfg, deepcopy(call["args"])
                        )
                        cfg.update(changes)
                    except Exception as exc:
                        row.update(
                            status="failed", failedCall=call["id"], error=str(exc)
                        )
                        write_json(
                            Path(directory) / "ctap-run.json",
                            {"designDigest": plan["designDigest"], "steps": results},
                        )
                        raise
                    row["calls"].append(call["id"])
                row["status"] = "completed"
                if step["save"]:
                    write_json(path, eeg)
                    row["checkpoint"] = str(path)
    result = {"designDigest": plan["designDigest"], "steps": results}
    write_json(Path(directory) / "ctap-run.json", result)
    return result
