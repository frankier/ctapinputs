import pytest

from ctapinputs.parameters import compact, expand_parameters


def test_interval_matrix_is_written_in_row_order():
    matrix = {
        "$type": "array",
        "dtype": "double",
        "shape": [2, 3],
        "data": [1, 4, 2, 5, 3, 6],
    }
    assert compact({"time": matrix}, "ctap:select_data") == {
        "time": [[1, 2, 3], [4, 5, 6]]
    }
    assert compact(matrix) == matrix


def test_ambiguous_values_remain_exact():
    for value in [
        {"$type": "array", "dtype": "double", "shape": [2, 1], "data": [1, 2]},
        {"$type": "array", "dtype": "single", "shape": [1, 2], "data": [1, 2]},
        {"$type": "array", "dtype": "double", "shape": [1, 2], "data": [1, "Inf"]},
        {"$type": "cell", "shape": [1, 2], "data": [1, 2]},
        {"$type": "cell", "shape": [2, 1], "data": ["A", "B"]},
        {"$type": "cell", "shape": [0, 0], "data": []},
    ]:
        assert compact({"channels": value}, "ctap:run_ica") == {"channels": value}
    empty = {"$type": "array", "dtype": "double", "shape": [0, 0], "data": []}
    assert compact({"nested": {"hicutoff": empty}}, "ctap:fir_filter") == {
        "nested": {"hicutoff": empty}
    }


@pytest.mark.parametrize(
    ("context", "key", "original"),
    [
        (
            "ctap:epoch_data",
            "timelim",
            {"$type": "array", "dtype": "double", "shape": [1, 2], "data": [-390, 600]},
        ),
        (
            "ctap:fir_filter",
            "hicutoff",
            {"$type": "array", "dtype": "double", "shape": [0, 0], "data": []},
        ),
        (
            "ctap:select_data",
            "time",
            {
                "$type": "array",
                "dtype": "double",
                "shape": [2, 2],
                "data": [1, 3, 2, 4],
            },
        ),
        ("eeg", "reference", {"$type": "cell", "shape": [1, 1], "data": ["average"]}),
    ],
)
def test_backend_recovers_original_parameter(context, key, original):
    args = {key: original}
    shorthand = compact(args, context)
    assert shorthand != args
    assert expand_parameters(shorthand, context) == args


def test_ragged_interval_matrix():
    with pytest.raises(ValueError, match="rectangular"):
        expand_parameters({"time": [[0, 1], [3]]}, "ctap:select_data")
