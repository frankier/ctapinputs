import argparse
import json
from pathlib import Path

from .executor import execute, write_json
from .model import checked_plan, resolve


def main():
    parser = argparse.ArgumentParser(
        description="Import, resolve and inspect CTAP job manifests"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("import", "resolve", "validate", "run"):
        cmd = commands.add_parser(name)
        cmd.add_argument("input", type=Path)
        if name in ("resolve", "import"):
            cmd.add_argument("-o", "--output", required=True, type=Path)
        if name == "import":
            cmd.add_argument(
                "--args",
                default="{}",
                help="JSON object of entry point keyword arguments",
            )
            cmd.add_argument(
                "--path",
                action="append",
                default=[],
                help="extra Octave helper directory",
            )
            cmd.add_argument("--script", action="store_true")
        if name == "run":
            cmd.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "import":
        from .importer import import_job

        document = import_job(
            args.input,
            json.loads(args.args),
            paths=args.path,
            mode="script" if args.script else "function",
        )
        write_json(args.output, document)
        return
    document = json.loads(args.input.read_text())
    if args.command == "resolve":
        write_json(args.output, resolve(document))
    elif args.command == "validate":
        checked_plan(document)
    else:
        execute(document, args.directory)
