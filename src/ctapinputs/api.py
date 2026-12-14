"""Static checks for calls in a job design, independent of the execution backend."""

import json
from pathlib import Path

from .parameters import _finite_number
from .values import bind

# Wheels contain the build-time copy. Editable installs use the repository source.
_file = Path(__file__).with_name("signatures.json")
if not _file.is_file():
    _file = Path(__file__).resolve().parents[2] / "signatures.json"
SIGNATURES = json.loads(_file.read_text(encoding="utf-8"))


def _plain(value):
    """Project validated MATLAB vectors and matrices into their JSON shorthand."""
    if not isinstance(value, dict) or value.get("$type") not in {"array", "cell"}:
        return value
    data = value["data"]
    shape = value["shape"]
    if len(shape) != 2:
        return value
    rows, cols = shape
    if not data:
        return []
    if value["$type"] == "array":
        dtype = value["dtype"]
        if dtype.startswith(("int", "uint")):
            data = [int(item) for item in data]
        if rows == cols == 1:
            return data[0]
    if rows == 1 or cols == 1:
        return data
    return [data[i::rows] for i in range(rows)]


def _matches(spec, value):
    kind = spec.get("type")
    if kind is None:
        return True
    if isinstance(value, dict) and value.get("$type") == "array":
        dtype = value.get("dtype")
        if dtype not in {
            "double",
            "single",
            "int8",
            "uint8",
            "int16",
            "uint16",
            "int32",
            "uint32",
            "int64",
            "uint64",
            "logical",
        }:
            return False
    if kind == "function":
        return (
            isinstance(value, dict)
            and value.get("$type") == "function"
            and isinstance(value.get("id"), str)
            and bool(value["id"])
        )
    if (
        isinstance(value, dict)
        and value.get("$type") == "cell"
        and kind not in {"channels", "names"}
    ):
        return False
    value = _plain(value)
    number = _finite_number(value)

    def pair(row):
        return isinstance(row, list) and len(row) == 2 and all(map(_finite_number, row))

    match kind:
        case "record":
            return isinstance(value, dict) and value.get("$type") in {
                None,
                "record",
                "struct",
            }
        case "optionalInteger":
            return value == [] or number and value == int(value)
        case "number":
            return number
        case "numericArray":
            if number:
                return True
            return isinstance(value, list) and (
                all(map(_finite_number, value))
                or all(
                    isinstance(row, list)
                    and len(row) == len(value[0])
                    and all(map(_finite_number, row))
                    for row in value
                )
            )
        case "optionalNumber":
            return number or value == []
        case "optionalText":
            return isinstance(value, str) or value == []
        case "text":
            return isinstance(value, str)
        case "boolean":
            return isinstance(value, bool)
        case "flag":
            return value in (0, 1)
        case "choice":
            return value in spec["choices"]
        case "pair":
            return pair(value)
        case "matrix":
            return pair(value) or isinstance(value, list) and all(map(pair, value))
        case "channels" | "names":
            if isinstance(value, str) or kind == "channels" and number:
                return True
            return isinstance(value, list) and (
                all(isinstance(v, str) for v in value)
                or kind == "channels"
                and all(map(_finite_number, value))
            )
        case _:
            raise ValueError(f"Unknown signature type {kind}")


def _arguments(signature, args, location, *, keywords_only=False):
    if not isinstance(args, dict):
        raise TypeError(f"{location}: expected an argument object")
    specs = signature["arguments"]
    required = list(signature.get("required", []))
    for selector, cases in signature.get("requiredWhen", {}).items():
        value = args.get(selector)
        if isinstance(value, str):
            required.extend(cases.get(value, []))
    for key in required:
        if key not in args:
            raise ValueError(f"{location}: missing required argument {key}")
    options = signature.get("nonemptyOneOf", [])
    if options and not any(k in args and _plain(args[k]) != [] for k in options):
        raise ValueError(f"{location}: set at least one of {', '.join(options)}")
    dynamic = signature.get("argumentNamedBy")
    if dynamic and (
        not isinstance(args.get(dynamic), str) or args[dynamic] not in args
    ):
        raise ValueError(
            f"{location}: supply values for the parameter named by {dynamic}"
        )
    for key, value in args.items():
        if dynamic and key == args[dynamic]:
            continue
        if key not in specs or keywords_only and key in signature["positional"]:
            raise ValueError(f"{location}: unknown argument {key}")
        spec = specs[key]
        if not _matches(spec, value):
            raise ValueError(
                f"{location}.{key}: expected {spec['type']}. {spec['description']}"
            )


def validate_api(design):
    # An unbound recipe deliberately has null root paths. Only path syntax matters here.
    roots = dict.fromkeys(design.get("roots", {}), ".")

    def check(call, kind, location):
        op = call["operation"]
        signature = SIGNATURES.get(op)
        if signature is None:
            raise ValueError(f"{location}: unknown operation {op}")
        if signature["kind"] != kind:
            raise ValueError(f"{location}: {op} is not a {kind} operation")
        args = bind(call.get("args", {}), roots)
        _arguments(signature, args, f"{location} ({op})")

    looper = SIGNATURES["ctap:pipeline_looper"]
    _arguments(looper, design.get("options", {}), "design.options", keywords_only=True)
    for instance in design["instances"]:
        _arguments(
            looper,
            instance.get("options", {}),
            f"{instance['id']}.options",
            keywords_only=True,
        )
    for pipeline in design["pipelines"]:
        for step in pipeline["stepSets"]:
            for call in step["calls"]:
                check(call, "step", f"{pipeline['id']}/{step['id']}/{call['id']}")
    for i, call in enumerate(design.get("postprocess", [])):
        check(call, "postprocess", f"postprocess[{i}]")
    recipe = design.get("recipe", {})
    if "arguments" in recipe:
        values = bind(recipe["arguments"], roots)
        if not isinstance(values, dict) or values.get("$type") != "cell":
            raise ValueError("recipe.arguments: expected a cell of name/value pairs")
        data = values["data"]
        if len(data) % 2 or not all(isinstance(k, str) for k in data[::2]):
            raise ValueError("recipe.arguments: expected name/value pairs")
        for key, value in zip(data[::2], data[1::2], strict=True):
            _arguments(
                SIGNATURES["ctap:get_meas_cfg_MC"],
                {key: value},
                "recipe",
                keywords_only=True,
            )
