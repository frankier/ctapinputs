import pytest

from ctapinputs import cli, importer


@pytest.mark.parametrize(
    ("options", "expected"),
    [
        (
            ["--arg-proj_root", "/study data", "--arg-id=001"],
            {"proj_root": "/study data", "id": "001"},
        ),
        (
            ["--arg-name", "false", "--args", '{"name":true,"runps":[2,3]}'],
            {"name": "false", "runps": [2, 3]},
        ),
        (["--args", '{"name":true}', "--arg-name="], {"name": ""}),
    ],
)
def test_import_arguments(tmp_path, monkeypatch, options, expected):
    def capture(entry, args, **kwargs):
        assert args == expected
        return {}

    monkeypatch.setattr(importer, "import_job", capture)
    cli.main(["import", *options, "job.m", "-o", str(tmp_path / "out.json")])
