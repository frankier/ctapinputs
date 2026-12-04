"""Portable path references and validation for values crossing the Octave boundary."""

import math
from pathlib import Path, PurePosixPath


def portable(value, roots):
    if isinstance(value, dict):
        return {k: portable(v, roots) for k, v in value.items()}
    if isinstance(value, list):
        return [portable(v, roots) for v in value]
    if isinstance(value, str) and value.startswith("/"):
        for key, base in sorted(roots.items(), key=lambda pair: -len(pair[1])):
            path = Path(value)
            if path.is_relative_to(base):
                return {
                    "$type": "path",
                    "root": key,
                    "path": path.relative_to(base).as_posix(),
                }
    return value


def bind(value, roots):
    if isinstance(value, list):
        return [bind(v, roots) for v in value]
    if not isinstance(value, dict):
        return value
    kind = value.get("$type")
    if kind == "path":
        path = PurePosixPath(value["path"])
        if path.is_absolute() or ".." in path.parts:
            raise ValueError(f"invalid relative resource path {path}")
        return str(Path(roots[value["root"]]) / path)
    if kind in {"array", "cell", "struct"}:
        shape = value["shape"]
        if (
            not shape
            or any(type(n) is not int or n < 0 for n in shape)
            or math.prod(shape) != len(value["data"])
        ):
            raise ValueError("invalid shape or data length for " + kind)
    elif kind not in {None, "function", "complex", "record"}:
        raise ValueError("unsupported tagged value " + str(kind))
    return {k: bind(v, roots) for k, v in value.items()}


def runtime_files(plan):
    """Report concrete selected inputs the backend needs before it starts processing."""
    missing = {}
    selected = set(plan["cases"])
    for row in plan["measurements"].get("measurement", []):
        if row["casename"] not in selected:
            continue
        for key in ("physiodata", "measurementlog"):
            value = row.get(key)
            if (
                isinstance(value, str)
                and value not in ("", "NA", "NULL")
                and not Path(value).is_file()
            ):
                missing.setdefault(value, []).append(row["casename"])
    return missing


def requirement_locations(plan):
    from .model import callbacks

    locations = {}
    for run in plan["instances"]:
        for step in run["stepSets"]:
            for call in step["calls"]:
                location = [run["id"], step["id"], call["id"]]
                for key in (call["operation"], *callbacks(call["args"])):
                    locations.setdefault(key, []).append(location)
    return locations
