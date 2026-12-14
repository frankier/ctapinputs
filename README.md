# CTAP inputs

The idea of this repo is:

 1. That we can convert Matlab CTAP v1 jobs to JSON
 2. That at some point these will get consumed directly by Python CTAP (presumed as CTAP v2)
    * One possibility is that this becomes the main/only input format for CTAP v2
 3. There's a visual editor which is a work in progress, which might become the main way by which CTAP jobs are authored.

The rest is a bit sloppy at the moment, but will continue to be improved.

🤖 Robot text below 🤖

---

Import a trusted MATLAB/Octave CTAP job, author a design in the browser, or consume a resolved job from Python. The bundled compatibility profile tracks CTAP revision `e3b391b`. Octave is needed only for importing an M-file.

## Export a design before the data arrive

From the repository root, export the tACS-EEG pipeline using just its job and
configuration M-files. This uses the same Octave installation and importer extra
as a full import.

```bash
uv run --extra importer ctapinputs design download/tacseeg/runctap_branch_Test.m -o design.json
uv run ctapinputs validate design.json
```

The designer and `ctapinputs validate` share the top-level
[function signatures](signatures.json). Edit this file to add an operation or
parameter. Each CTAP entry names its MATLAB source file. Step signatures describe
per-call overrides, while job helpers also list their positional arguments.
The wheel build copies the file into the Python package.

Validation checks every defined call, including calls in unselected step sets,
post-processing calls and measurement recipe keywords. It reports unknown names,
missing required arguments and incompatible values where the signature specifies
a type. Editor initial values are suggestions for a new override. CTAP supplies
omitted defaults at execution time. Custom backend operations need a signature
to pass this check.

The design preserves the pipeline definitions, source-specific instances,
arguments and checkpoint selections. Its measurement recipe records the
directory scan or workbook, filters, and any path repair. Measurement rows,
selected cases and the execution plan are deferred. The `--args`,
`--arg-NAME`, `--path`, `--script` and `--read-only` options work as for
`import`.

When the dataset is available, bind the edited design and evaluate its recipe:

```bash
uv run --extra importer ctapinputs bind design.json --root project="$PWD/download/tacseeg" -o ctap-job.json
```

For these three designs, bind `project` to the study directory itself
(`tacseeg`, `vigilance` or `PSICAT`). The binder uses the packaged CTAP
resources and assumes job-local helpers live in the study directory. Override
those bindings with `--root resources=PATH` or `--root job=PATH`. Binding
uses the stored pipeline definitions and does not rerun the original M-file.

Design export defers a single acquisition through `get_meas_cfg_MC`. Accessing
measurement rows or counting selected cases during configuration reports that
metadata is required. Configuration code still executes in Octave: if a job
directly probes the filesystem or reads EEG headers, use a full import with
the necessary inputs to capture that data-dependent configuration.

## Import and inspect

Install GNU Octave and run the following from the repository. The public test job only reads filenames, so two empty files are enough to exercise its measurement discovery.

```bash
uv sync --locked --extra importer
mkdir -p ~/.scratch/ctapinputs-demo/input
touch ~/.scratch/ctapinputs-demo/input/A.set ~/.scratch/ctapinputs-demo/input/B.set
uv run ctapinputs import tests/jobs/runctap_fixture.m \
  --arg-proj_root "$HOME/.scratch/ctapinputs-demo/input" \
  -o ~/.scratch/ctapinputs-demo/ctap-job.json
uv run ctapinputs inspect ~/.scratch/ctapinputs-demo/ctap-job.json
```

Use `--arg-NAME VALUE` for string arguments and `--args` for a JSON object with typed values. You can combine them, for example `--args '{"runps":3}' --arg-proj_root "$PWD/download/tacseeg"`. A string flag overrides the same key in the JSON object regardless of option order.

Pass project helpers using repeatable `--path` options. Use `--script` for script entry points. JSON number arrays are passed as row vectors. For heterogeneous MATLAB cells, use an explicit value such as `{"$type":"cell","shape":[1,2],"data":[1,2]}`. The entry point executes as code with the importing user's permissions. The shipped adapter omits processing, directory creation, logging and export side effects from the intercepted CTAP calls. It uses a private working directory under `~/.scratch`. On Linux, pass `--read-only` to mount the host filesystem read-only with bubblewrap and give the worker write access to its scratch directory.

For the supplied downloads, pass the directory **above** `vigilance` to `runctap_VIGI` and the `tacseeg` directory itself to `runctap_branch_Test`. PSICAT expects a directory named `psicat`. On a case-sensitive filesystem create a lowercase symlink under a scratch project root and pass that root to the entry point. The importer resolves root symlinks for the resulting manifest.

## Produce and consume JSON

The copied [graphical editor](ctap-designer/README.md) emits design-only documents. Resolve a download and exercise its default two-measurement example with Python alone.

```bash
uv run ctapinputs resolve ctap-job.design.json -o ctap-job.json
uv run ctapinputs run ctap-job.json --directory demo-output
```

Use `--root NAME=PATH` on `resolve` to relocate an imported design. Inspect the root names in `design.roots`. When several roots move together, provide each new binding. A resolved manifest named `ctap-job.json` in the TAPPED directory can be read by CTAPdash. Its analysis-root-relative instance paths identify the source viewed in the dashboard.

## v1 contract

The [JSON Schema](src/ctapinputs/schema.json) defines the common document and structural validation. `resolve()` checks IDs, checkpoint sources, selected cases, array shapes and references. `checked_plan()` also detects changes to either a frozen plan or its design.

- The design contains ordered pipeline definitions and instances. Every call has an ID local to its set, an operation and a parameter object. The MATLAB wrapper `CTAP_fir_filter` is encoded as `ctap:fir_filter`. Selectors identify sets and measurements by ID. Definition order determines execution order. Multiple instances may reference the same definition.
- The resolved plan binds paths and arguments, records one-based CTAP set/function coordinates, and includes a SHA-256 digest of the canonicalized design. Inputs identify raw measurements, an earlier checkpoint, or an external source. An unsaved set can still export artifacts. Runner options and arbitrary job configuration accompany their instance.
- The acquisition recipe records the source and MATLAB name/value arguments. The complete measurement configuration and selected case list are frozen separately. Re-import the M-file to rediscover files or run a different conditional configuration. The workbook adapter reads the named subject, measurement, blocks and events sheets. SQLite reads CTAP's mc, subject, blocks and events tables.
- A plain JSON string represents text and a finite number represents a double. A nonempty list of finite numbers represents a double row vector, for example `"timelim": [-390, 600]`. In `ctap:fir_filter`, `"hicutoff": []` and `"locutoff": []` denote the MATLAB 0-by-0 double. An omitted parameter remains absent.
- Use string lists for row cell arrays of channel names in EEG configuration (`reference`, `heogChannelNames`, `veogChannelNames`), ICA `channels` and `channelTypes`, bad-channel and bad-epoch `channels`, and bad-component `match_measures`. A single name in a cell stays a list, for example `"reference": ["average"]`. A MATLAB character row stays a string.
- For `ctap:select_data` interval parameters (`time`, `notime`, `point`, `nopoint`), a rectangular list of numeric rows represents a double matrix, for example `"time": [[0, 1], [3, 5]]`. These parameter conventions apply in designs and resolved plans. Backends that need MATLAB types can call `ctapinputs.parameters.expand_parameters(call["args"], call["operation"])` or pass `"eeg"` for EEG configuration. The acquisition recipe retains the Octave invocation encoding used by the binder.
- Explicit typed arrays retain MATLAB class, shape and column-major element order. Integer elements use decimal strings. Non-finite elements use named strings. Cells and struct arrays retain shape, complex values have real and imaginary parts, and function handles carry their symbol and available source location. Objects with a literal reserved type field are wrapped as records. Unsupported closures or parameter classes stop import with a diagnostic.
- Function defaults that depend on EEG are supplied by the backend at execution time. The [core catalogue](src/ctapinputs/catalog.json) records wrapper source hashes and calling conventions. Named external callbacks such as PSICAT's loadCENTevents require a backend implementation. The inspector reports missing implementations, their call locations and missing selected measurement files. A structurally valid manifest can have unresolved dependencies.
- The reference executor accepts a registry of Python functions with signature `(eeg, cfg, args) -> (eeg, changed_cfg_fields)`. It applies returned fields to the working configuration, isolated per case. Its bundled scale operation covers the runnable editor example. Checkpoints and run records are JSON under the specified output directory. A skipped upstream set can be resumed from its existing checkpoint. Supply an external checkpoint loader through the Python API where needed. Production CTAP/EEGLAB algorithms belong to the separate Python port.

## Compatibility and verification

| Surface | Coverage in this version |
| --- | --- |
| Linear looper, auto-configuration | Executes project configuration in Octave, normalizes with the pinned CTAP algorithm, captures full call definitions and selected bindings, runner options, paths, channel configuration, and callbacks. |
| Brancher | Expands source-specific instances, runPipes and per-pipe runSets, upstream checkpoint paths and cumulative set numbering. Records conditional feature exports. |
| Measurements | Directory, wildcard, XLSX and SQLite sources, selection filters, extra columns and CTAP path repair. Legacy binary XLS needs a separate reader. |
| Wrappers and project functions | Captured by symbolic name, with parameters and versioned CTAP context. Python execution is backend-dependent. |
| HYDRA search, standalone sweeper/post-processing dispatch and arbitrary toolbox classes | Additional adapters and runtime implementations are needed. |

`uv run pytest` includes small public Octave jobs for argument binding, workbook selection and branching, Python checkpoint/resume tests, and an independent editor-to-Python comparison. When the local download directory is present the suite also imports the three original jobs and checks their selected calls. CI runs pytest, ty, Ruff, JavaScript tests and the editor build. The downloads and locally exported study manifests are excluded from Git.
