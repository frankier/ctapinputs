"""One trusted Octave job per process. Exchange only encoded text with Python."""

import json
import sys
from importlib.metadata import version
from pathlib import Path

from oct2py import Oct2PyError, octave


def main():
    job = json.loads(sys.stdin.read())
    base = Path(__file__).with_name("octave")
    try:
        for folder in [*job["paths"], base / "profile", base / "bridge"]:
            octave.feval("addpath", str(folder), nout=0)
        if job.get("designOnly"):
            octave.feval("addpath", str(base / "design"), nout=0)
        if "recipe" in job:
            data = octave.feval("ctapi_bind_recipe", json.dumps(job["recipe"]))
        else:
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
    except Oct2PyError as exc:
        Path(job["output"]).write_text(json.dumps({"error": str(exc)}))
    finally:
        octave.exit()


if __name__ == "__main__":
    main()
