"""Capture trusted configuration code and bind its invocations to the v1 model."""

import hashlib
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from .model import PROFILE, resolve
from .operations import operation_for_function
from .values import portable


def elements(value):
    if isinstance(value, dict) and value.get("$type") in ("array", "cell", "struct"):
        return value["data"]
    return [value]


def step_sets(raw, cfg):
    bound = Counter()
    complete = Counter()
    result = []
    selected = elements(cfg["pipe"]["runSets"])
    for step in elements(cfg["pipe"]["stepSets"]):
        calls = []
        for pos, fun in enumerate(elements(step["funH"]), 1):
            name = fun["id"]
            key = name.removeprefix("CTAP_").removeprefix("ctapeeg_")
            if step["id"] in selected:
                args = elements(cfg["ctap"][key])[bound[key]]
                bound[key] += 1
            else:
                values = elements(raw["args"].get(key, {}))
                args = values[0 if len(values) == 1 else complete[key]]
            complete[key] += 1
            if args == {key + "_user_params": 0}:
                args = {}
            calls.append(
                {
                    "id": f"{step['id']}.{pos}",
                    "operation": operation_for_function(name),
                    "args": args,
                }
            )
        save = step.get("save", True)
        s = {
            "id": step["id"],
            "save": bool(save) if isinstance(save, (bool, float, int)) else True,
            "calls": calls,
        }
        if isinstance(step.get("srcID"), str):
            s["srcID"] = step["srcID"]
        result.append(s)
    return result


def import_job(
    entry, args=None, *, paths=(), mode="function", scratch=None, read_only=False
):
    entry = Path(entry).resolve(strict=True)
    args = args or {}
    scratch = Path(scratch or Path.home() / ".scratch")
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch, prefix="ctapinputs-") as directory:
        output = Path(directory) / "capture.json"
        request = {
            "entry": str(entry),
            "args": args,
            "mode": mode,
            "paths": [str(Path(p).resolve()) for p in paths],
            "output": str(output),
        }
        env = {
            **os.environ,
            "OCT2PY_TEMP_DIR": directory,
            "TMPDIR": directory,
            "OCT2PY_BACKEND": "disable",
            "OCT2PY_LOAD_OCTAVERC": "false",
            "CTAPI_METADATA_COMMAND": shlex.join(
                [sys.executable, "-m", "ctapinputs.metadata"]
            ),
        }
        command = [sys.executable, "-m", "ctapinputs.worker"]
        if read_only:
            bwrap = shutil.which("bwrap")
            if bwrap is None:
                raise RuntimeError("Read-only imports require bubblewrap on Linux")
            command = [
                bwrap,
                "--die-with-parent",
                "--ro-bind",
                "/",
                "/",
                "--dev",
                "/dev",
                "--proc",
                "/proc",
                "--bind",
                directory,
                directory,
                "--chdir",
                directory,
                *command,
            ]
            if not any(
                env.get(k) for k in ("OCT2PY_EXECUTABLE", "OCTAVE_EXECUTABLE", "OCTAVE")
            ):
                env["OCT2PY_EXECUTABLE"] = shutil.which("octave-cli") or "octave"
            env.update(
                XDG_CACHE_HOME=directory,
                IPYTHONDIR=directory,
                MPLCONFIGDIR=directory,
                OCTAVE_HISTFILE=os.devnull,
            )
        subprocess.run(
            command,
            cwd=directory,
            env=env,
            input=json.dumps(request),
            text=True,
            check=True,
        )
        capture = json.loads(output.read_text())
    job = compile_capture(capture["runs"], entry, args)
    job["provenance"]["runtime"] = capture["runtime"]
    return job


def compile_capture(captures, entry, args):
    definitions = {}
    instances = []
    roots = {
        "resources": str(Path(__file__).with_name("octave") / "profile"),
        "job": str(entry.parent),
    }
    if args.get("proj_root"):
        roots["project"] = str(Path(args["proj_root"]).resolve())
    post = []
    measurements, selected_cases, previous_root = {}, [], None
    for record in captures:
        cfg = record["cfg"]
        raw = record["raw"] or {"cfg": cfg, "args": {}}
        pipe = cfg["pipe"]
        dirs = cfg["env"]["paths"]
        tapped = Path(dirs["ctapRoot"])
        analysis = Path(dirs["analysisRoot"])
        name = os.path.relpath(analysis, tapped).removesuffix("/tppd")
        if any(s["id"] == name for s in instances):
            name += f"@{len(instances) + 1}"
        sets = step_sets(raw, cfg)
        key = cfg["id"]
        if key in definitions and definitions[key]["stepSets"] != sets:
            key = name
        definitions[key] = {"id": key, "stepSets": sets}
        selected = elements(pipe["runSets"])
        config = {k: v for k, v in cfg.items() if k not in ("MC", "pipe")}
        configured_keys = {
            call["operation"].split(":", 1)[1].removeprefix("ctapeeg_")
            for step in sets
            for call in step["calls"]
        }
        config["ctap"] = {
            k: v for k, v in cfg["ctap"].items() if k not in configured_keys
        }
        config["pipe"] = {
            k: v
            for k, v in pipe.items()
            if k not in ("stepSets", "runSets", "runMeasurements")
        }
        instance = {
            "id": name,
            "pipeline": key,
            "analysisRoot": str(analysis.relative_to(tapped)),
            "selected": selected,
            "setOffset": int(pipe["totalSets"]) - len(selected),
            "options": record["options"],
            "config": config,
        }
        if dirs["branchSource"]:
            path = Path(dirs["branchSource"])
            instance["source"] = {"kind": "external", "path": str(path)}
            for parent in instances:
                if tapped / parent["analysisRoot"] == path.parent:
                    instance["source"] = {
                        "kind": "checkpoint",
                        "instanceId": parent["id"],
                        "stepSetId": path.name,
                    }
        instances.append(instance)
        roots["tapped"] = str(tapped)
        if dirs.get("projectRoot"):
            roots["project"] = dirs["projectRoot"]
        if dirs.get("dataRoot"):
            roots["data"] = dirs["dataRoot"]
        if "pipe_src" in cfg and "export" in cfg:
            post.append(
                {
                    "instanceId": name,
                    "operation": "ctap:export_features_CTAP",
                    "args": {
                        "database": cfg["id"] + "_db",
                        "features": ["bandpowers", "PSDindices"],
                        "debug": record["options"]["debug"],
                        "overwrite": cfg["export"]["ovw"],
                        "srcFilt": cfg["export"]["featureSavePoints"],
                    },
                }
            )
        mc = {k: elements(v) for k, v in cfg["MC"].items()}
        cases = elements(pipe["runMeasurements"])
        if len(instances) > 1 and (
            mc != measurements or cases != selected_cases or tapped != previous_root
        ):
            raise ValueError("Multiple datasets or output roots require separate jobs")
        measurements, selected_cases, previous_root = mc, cases, tapped
    design = {
        "pipelines": list(definitions.values()),
        "instances": instances,
        "measurements": measurements,
        "cases": selected_cases,
        "recipe": captures[0]["recipe"],
        "postprocess": post,
    }
    bindings = roots
    design = {
        **portable(design, bindings),
        "roots": {key: str(Path(value).resolve()) for key, value in bindings.items()},
    }
    return resolve(
        {
            "format": "ctap-job",
            "schemaVersion": 1,
            "design": design,
            "provenance": {
                "entry": entry.name,
                "sha256": hashlib.sha256(entry.read_bytes()).hexdigest(),
                "arguments": args,
                "sources": {
                    p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                    for p in sorted(entry.parent.glob("*.m"))
                },
                "profile": PROFILE,
            },
        }
    )
