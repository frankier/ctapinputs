"""Project exact Octave values onto the job parameter JSON notation."""

from math import isfinite

# A bare [] or string list needs field context to recover its MATLAB type.
STRING_ROWS = {
    "eeg": {"reference", "heogChannelNames", "veogChannelNames"},
    "ctap:run_ica": {"channels", "channelTypes"},
    "ctap:detect_bad_comps": {"match_measures"},
    "ctap:detect_bad_epochs": {"channels"},
    "ctap:detect_bad_channels": {"channels"},
}
EMPTY_DOUBLES = {"ctap:fir_filter": {"locutoff", "hicutoff"}}
MATRICES = {"ctap:select_data": {"time", "notime", "point", "nopoint"}}


def compact(value, context="", field=""):
    """Use shorthand only when the original class and dimensions are recoverable."""
    if isinstance(value, list):
        return [compact(item) for item in value]
    if not isinstance(value, dict):
        return value
    kind = value.get("$type")
    if kind is None:
        return {
            key: compact(item, "" if field else context, key)
            for key, item in value.items()
        }
    if kind in {"array", "cell"}:
        shape, data = value["shape"], value["data"]
        if kind == "cell":
            if (
                field in STRING_ROWS.get(context, ())
                and data
                and shape == [1, len(data)]
                and all(isinstance(item, str) for item in data)
            ):
                return data
        elif value["dtype"] == "double" and all(_finite_number(item) for item in data):
            if shape == [0, 0] and not data and field in EMPTY_DOUBLES.get(context, ()):
                return []
            if data and shape == [1, len(data)]:
                return data
            if len(shape) == 2 and field in MATRICES.get(context, ()):
                rows, cols = shape
                if rows > 1 and cols > 1 and rows * cols == len(data):
                    return [data[row::rows] for row in range(rows)]
    if kind in {"cell", "struct"}:
        return {**value, "data": compact(value["data"])}
    if kind == "record":
        return {**value, "values": compact(value["values"])}
    return value


def expand_parameters(parameters, context=""):
    """Restore shorthand in a call's args (or EEG config) for a typed backend."""
    return {key: _expand(value, context, key) for key, value in parameters.items()}


def _expand(value, context="", field=""):
    if isinstance(value, dict):
        kind = value.get("$type")
        if kind is None:
            return expand_parameters(value)
        if kind in {"cell", "struct", "record"}:
            key = "values" if kind == "record" else "data"
            return {**value, key: [_expand(item) for item in value[key]]}
        return value
    if not isinstance(value, list):
        return value
    if not value:
        if field in EMPTY_DOUBLES.get(context, ()):
            return {"$type": "array", "dtype": "double", "shape": [0, 0], "data": []}
        return value
    if field in STRING_ROWS.get(context, ()) and all(isinstance(v, str) for v in value):
        return {"$type": "cell", "shape": [1, len(value)], "data": value}
    if all(_finite_number(v) for v in value):
        return {
            "$type": "array",
            "dtype": "double",
            "shape": [1, len(value)],
            "data": value,
        }
    if field in MATRICES.get(context, ()) and all(isinstance(v, list) for v in value):
        cols = len(value[0])
        if not cols or any(
            len(row) != cols or not all(_finite_number(v) for v in row) for row in value
        ):
            raise ValueError(f"{context}.{field} requires rectangular numeric rows")
        return {
            "$type": "array",
            "dtype": "double",
            "shape": [len(value), cols],
            "data": [v for column in zip(*value, strict=True) for v in column],
        }
    return [_expand(item) for item in value]


def _finite_number(value):
    return type(value) in (float, int) and isfinite(value)
