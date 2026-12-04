"""One trusted Octave job per process. Exchange only encoded text with Python."""

import json
import sys
from importlib.metadata import version
from pathlib import Path

from oct2py import octave


def main():
    job = json.loads(sys.stdin.read())
    base = Path(__file__).with_name("octave")
    try:
        for folder in [*job["paths"], base / "profile", base / "bridge"]:
            octave.feval("addpath", str(folder), nout=0)
        data = octave.feval(
            "ctapi_invoke", job["entry"], json.dumps(job["args"]), job["mode"]
        )
        runtime = {
            "octave": str(octave.feval("version")),
            "oct2py": version("oct2py"),
            "ctapinputs": version("ctapinputs"),
        }
        Path(job["output"]).write_text(
            json.dumps({"runs": json.loads(str(data)), "runtime": runtime})
        )
    finally:
        octave.exit()


if __name__ == "__main__":
    main()
