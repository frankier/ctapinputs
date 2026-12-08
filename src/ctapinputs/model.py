"""Version 1 job resolver. All ordinals in legacy coordinates are one-based."""

import json
from copy import deepcopy
from hashlib import sha256
from pathlib import Path

from jsonschema import Draft202012Validator

from .operations import canonical_operation
from .values import bind

SCHEMA = json.loads(Path(__file__).with_name("schema.json").read_text())
PROFILE = "ctap-e3b391b/v1"


def index(rows, key="id"):
    result = {}
    for row in rows:
        name = row[key]
        if name in result:
            raise ValueError(f"duplicate {key}: {name}")
        result[name] = row
    return result


def digest(value):
    return sha256(
        json.dumps(
            value, sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    ).hexdigest()


def callbacks(value):
    if isinstance(value, dict):
        if value.get("$type") == "function":
            yield value["id"]
        else:
            for field in value.values():
                yield from callbacks(field)
    elif isinstance(value, list):
        for item in value:
            yield from callbacks(item)


def _resolve(document):
    original = document["design"]
    design = bind(original, original.get("roots", {}))
    defs = index(design["pipelines"])
    instances = index(design["instances"])
    cases = index(design["measurements"].get("measurement", []), "casename")
    if (
        len(set(design["cases"])) != len(design["cases"])
        or set(design["cases"]) - cases.keys()
    ):
        raise ValueError("duplicate or unknown selected measurement")
    for pipe in defs.values():
        for step in index(pipe["stepSets"]).values():
            index(step["calls"])
    runs = []
    requirements = {p["operation"] for p in design.get("postprocess", [])}
    seen = set()
    for name, spec in instances.items():
        pipe = defs[spec["pipeline"]]
        sets = index(pipe["stepSets"])
        selected = spec.get("selected", list(sets))
        if set(selected) - sets.keys() or len(set(selected)) != len(selected):
            raise ValueError(f"{name}: invalid step set selection")
        source = spec.get("source", {"kind": "raw"})
        if source["kind"] == "checkpoint":
            parent = source["instanceId"]
            if parent not in seen:
                raise ValueError(f"{name}: checkpoint source must precede consumer")
            parent_sets = index(defs[instances[parent]["pipeline"]]["stepSets"])
            if not parent_sets[source["stepSetId"]].get("save", True):
                raise ValueError(f"{name}: source checkpoint is unsaved")
        elif source["kind"] not in ("raw", "external"):
            raise ValueError(f"{name}: unknown source kind")
        bound = []
        previous = source
        for ordinal, step in enumerate(sets.values(), 1):
            index(step["calls"])
            checkpoint = previous
            if step.get("srcID"):
                src = step["srcID"]
                checkpoint = (
                    {"kind": "checkpoint", "instanceId": name, "stepSetId": src}
                    if src in sets
                    and src in list(sets)[: ordinal - 1]
                    and sets[src].get("save", True)
                    else {"kind": "external", "srcID": src}
                )
            if step["id"] in selected:
                if ordinal > 1 and checkpoint["kind"] == "raw":
                    raise ValueError(
                        f"{name}/{step['id']}: no preceding saved checkpoint"
                    )
                calls = []
                for pos, call in enumerate(step["calls"], 1):
                    requirements.add(call["operation"])
                    requirements.update(callbacks(call["args"]))
                    calls.append({**call, "funAtSet": pos})
                bound.append(
                    {
                        **step,
                        "save": step.get("save", True),
                        "calls": calls,
                        "input": checkpoint,
                        "qcSet": ordinal + spec.get("setOffset", 0),
                    }
                )
            if step.get("save", True):
                previous = {
                    "kind": "checkpoint",
                    "instanceId": name,
                    "stepSetId": step["id"],
                }
        seen.add(name)
        runs.append(
            {
                **spec,
                "config": {**pipe.get("config", {}), **spec.get("config", {})},
                "options": {**design.get("options", {}), **spec.get("options", {})},
                "stepSets": bound,
            }
        )
    plan = {
        "profile": PROFILE,
        "designDigest": digest(original),
        "instances": runs,
        "requirements": sorted(requirements),
        "cases": design["cases"],
        "measurements": design["measurements"],
        "roots": design.get("roots", {}),
        "postprocess": design.get("postprocess", []),
    }
    return {**document, "plan": deepcopy(plan)}


def _operations(design):
    yield from design.get("postprocess", [])
    for pipeline in design["pipelines"]:
        for step in pipeline["stepSets"]:
            yield from step["calls"]


def resolve(document):
    Draft202012Validator(SCHEMA).validate(document)
    if any(
        call["operation"].startswith("ctap:CTAP_")
        for call in _operations(document["design"])
    ):
        design = deepcopy(document["design"])
        for call in _operations(design):
            call["operation"] = canonical_operation(call["operation"])
        document = {**document, "design": design}
    return _resolve(document)


def checked_plan(document):
    result = resolve(document)
    if "plan" not in document or document["plan"] == result["plan"]:
        return result["plan"]
    # Verify a legacy freeze against its original design and digest before migration.
    if (
        result["design"] is not document["design"]
        and document["plan"] == _resolve(document)["plan"]
    ):
        return result["plan"]
    raise ValueError("stale or modified execution plan")
