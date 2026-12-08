import argparse
import json
import sys
from pathlib import Path

from .executor import OPERATIONS, execute, write_json
from .model import checked_plan, resolve
from .values import requirement_locations, runtime_files


def main(argv: list[str] | None = None):
    if argv is None:
        argv = sys.argv[1:]
    parser = argparse.ArgumentParser(
        description="Import, resolve and inspect CTAP job manifests"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("import", "resolve", "validate", "inspect", "run"):
        cmd = commands.add_parser(name)
        cmd.add_argument("input", type=Path)
        if name in ("resolve", "import"):
            cmd.add_argument("-o", "--output", required=True, type=Path)
        if name == "resolve":
            cmd.add_argument("--root", action="append", default=[], metavar="NAME=PATH")
        if name == "import":
            cmd.epilog = "Use --arg-NAME VALUE for a string argument. It overrides the same key in --args."
            # Register the job-specific flags so argparse handles their values and errors.
            flags = set()
            for token in argv:
                if token == "--":
                    break
                option = token.partition("=")[0]
                if option.startswith("--arg-") and option != "--arg-":
                    flags.add(option)
            for option in sorted(flags):
                cmd.add_argument(option, dest=option, help=argparse.SUPPRESS)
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
            cmd.add_argument(
                "--read-only",
                action="store_true",
                help="Mount inputs read-only with Linux bubblewrap",
            )
        if name == "run":
            cmd.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "import":
        from .importer import import_job

        try:
            job_args = json.loads(args.args)
        except json.JSONDecodeError as exc:
            parser.error(f"--args requires a JSON object: {exc.msg}")
        if not isinstance(job_args, dict):
            parser.error("--args requires a JSON object")
        job_args.update(
            (key.removeprefix("--arg-"), value)
            for key, value in vars(args).items()
            if key.startswith("--arg-") and value is not None
        )
        document = import_job(
            args.input,
            job_args,
            paths=args.path,
            read_only=args.read_only,
            mode="script" if args.script else "function",
        )
        write_json(args.output, document)
        return
    document = json.loads(args.input.read_text())
    if args.command == "resolve":
        for item in args.root:
            key, path = item.split("=", 1)
            if key not in document["design"].get("roots", {}):
                parser.error(f"unknown root {key}")
            document["design"]["roots"][key] = str(Path(path).resolve())
        write_json(args.output, resolve(document))
    elif args.command == "inspect":
        plan = checked_plan(document)
        catalog = json.loads(Path(__file__).with_name("catalog.json").read_text())
        print(
            json.dumps(
                {
                    "profile": plan["profile"],
                    "instances": len(plan["instances"]),
                    "cases": len(plan["cases"]),
                    "missingImplementations": sorted(
                        set(plan["requirements"]) - OPERATIONS.keys()
                    ),
                    "missingInputs": runtime_files(plan),
                    "requiredAt": requirement_locations(plan),
                    "profileOperations": {
                        op: catalog[op] for op in plan["requirements"] if op in catalog
                    },
                },
                indent=2,
            )
        )
    elif args.command == "validate":
        checked_plan(document)
    else:
        execute(document, args.directory)
