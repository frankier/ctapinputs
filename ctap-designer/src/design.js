// The form keeps text until export so incomplete JSON remains editable.
export function operationId(name) {
  const op = name.trim().replace(/\.m$/, "");
  return !op || op.includes(":") ? op : "ctap:" + op.replace(/^CTAP_/, "");
}

export function operationLabel(name) {
  return operationId(name).replace(/^(ctap|ctapinputs):/, "");
}

export function newCall(operation = "CTAP_load_data", args = {}) {
  return { fid: crypto.randomUUID(), funcName: operation, funcP: JSON.stringify(args) };
}

export function newSet(id, calls = [newCall()]) {
  return { uid: crypto.randomUUID(), stepID: id, save: true, funcsSettings: calls };
}

export function newPipe(id) {
  return {
    uid: crypto.randomUUID(),
    pipeSegmentID: id,
    sources: [],
    linearSettings: [newSet("1_load")],
  };
}

export function example() {
  const pipe = newPipe("demo");
  pipe.linearSettings = [
    newSet("prepare", [newCall("ctapinputs:scale", { factor: 2 })]),
    newSet("finish", [newCall("ctapinputs:scale", { factor: 3 })]),
  ];
  return {
    pipes: [pipe],
    config: "{}",
    measurements: JSON.stringify(
      {
        measurement: [
          { casename: "A", input: { samples: [1] } },
          { casename: "B", input: { samples: [2] } },
        ],
      },
      null,
      2,
    ),
  };
}

function checkValues(value, label) {
  if (typeof value === "number" && !Number.isFinite(value))
    throw Error(label + " contains a non-finite JSON number");
  if (!value || typeof value !== "object") return;
  if (["array", "cell", "struct"].includes(value.$type)) {
    if (
      !Array.isArray(value.shape) ||
      !value.shape.length ||
      !value.shape.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !Array.isArray(value.data) ||
      value.data.length !== value.shape.reduce((a, b) => a * b, 1)
    )
      throw Error(label + " contains a typed value whose shape does not match its data");
  }
  Object.values(value).forEach((item) => checkValues(item, label));
}

export function object(text, label) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error(label + " requires valid JSON");
  }
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw Error(label + " requires an object");
  checkValues(value, label);
  return value;
}

function unique(names, label) {
  if (names.some((n) => typeof n !== "string" || !n.trim()) || new Set(names).size !== names.length)
    throw Error(label + " must be nonempty and unique");
}

export function makeDesign(form) {
  const measurements = form.recipe
    ? { measurement: [] }
    : object(form.measurements, "Measurement configuration");
  if (!Array.isArray(measurements.measurement)) throw Error("Provide a measurement array");
  const cases = measurements.measurement.map((row) => row?.casename);
  unique(cases, "Case names");
  if (
    form.recipe &&
    (!form.recipe.source?.path ||
      form.recipe.source.path.startsWith("/") ||
      form.recipe.source.path.split("/").includes(".."))
  )
    throw Error("Measurement recipe needs a path inside the project root");
  if (
    form.recipe &&
    (form.recipe.source.root !== "project" ||
      form.recipe.arguments?.$type !== "cell" ||
      !Array.isArray(form.recipe.arguments.data) ||
      form.recipe.arguments.data.length % 2)
  )
    throw Error("Measurement recipe needs a project-relative source and name/value arguments");
  if (form.recipe) checkValues(form.recipe, "Measurement recipe");
  const config = object(form.config, "Configuration");
  const pipelines = [],
    instances = [];
  unique(
    form.pipes.map((p) => p.pipeSegmentID),
    "Pipeline IDs",
  );
  let setOffset = 0;
  for (const pipe of form.pipes) {
    const id = pipe.pipeSegmentID;
    if (!/^[\w.-]+$/.test(id) || id === "." || id === "..")
      throw Error("Use a folder name for the pipeline ID");
    unique(
      pipe.linearSettings.map((s) => s.stepID),
      "Step set IDs",
    );
    for (const s of pipe.linearSettings) {
      if (
        s.sourceSet &&
        !pipe.linearSettings
          .slice(0, pipe.linearSettings.indexOf(s))
          .some((row) => row.uid === s.sourceSet && row.save)
      )
        throw Error(s.stepID + " requires its earlier saved checkpoint");
      if (typeof s.save !== "boolean") throw Error("Save checkpoint must be a boolean");
      unique(
        s.funcsSettings.map((c) => c.fid),
        "Call IDs",
      );
    }
    const stepSets = pipe.linearSettings.map((s) => ({
      id: s.stepID,
      save: s.save,
      ...s.extra,
      ...(s.sourceSet && {
        srcID: pipe.linearSettings.find((row) => row.uid === s.sourceSet)?.stepID,
      }),
      calls: s.funcsSettings.map((c) => {
        const operation = operationId(c.funcName);
        if (!operation) throw Error("Select an operation");
        if (operation.startsWith("ctap:CTAP_"))
          throw Error("CTAP operation IDs omit the MATLAB CTAP_ prefix");
        try {
          return {
            id: c.fid,
            operation,
            args: object(c.funcP || "{}", operationLabel(operation) + " arguments"),
          };
        } catch (error) {
          error.focus = { pipe: pipe.uid, set: s.uid, call: c.fid };
          throw error;
        }
      }),
    }));
    const parents = [];
    for (const source of pipe.sources) {
      const ref = sourceNames(form, source);
      const parent = pipelines.find((p) => p.id === ref.pipeline);
      if (!parent?.stepSets.some((s) => s.id === ref.step && s.save))
        throw Error("Choose a saved step in an earlier pipeline");
      for (const instance of instances.filter((i) => i.pipeline === parent.id))
        parents.push({ instance, step: ref.step });
    }
    if (!parents.length && stepSets.length > 1 && !stepSets[0].save) {
      const error = Error(id + " needs a saved checkpoint before its second step set");
      error.focus = { pipe: pipe.uid, set: pipe.linearSettings[0].uid };
      throw error;
    }
    const pipeConfig = { ...pipe.config, ...config };
    pipelines.push({
      id,
      ...(!pipe.omitConfig || Object.keys(pipeConfig).length ? { config: pipeConfig } : {}),
      stepSets,
    });
    if (!parents.length)
      instances.push({
        id,
        pipeline: id,
        analysisRoot: form.pipes.length === 1 ? id : id + "/tppd",
        setOffset,
      });
    for (const { instance, step } of parents) {
      const base = instance.id + "/" + id;
      const duplicate = parents.filter((p) => p.instance === instance).length > 1;
      const name = duplicate ? base + "/src-" + step : base;
      instances.push({
        id: name,
        pipeline: id,
        analysisRoot: base + "/tppd" + (duplicate ? "/src-" + step : ""),
        setOffset,
        source: { kind: "checkpoint", instanceId: instance.id, stepSetId: step },
      });
    }
    setOffset += stepSets.length;
  }
  unique(
    instances.map((i) => i.id),
    "Instance IDs",
  );
  const keys = new Map();
  for (const i of instances) {
    const key = instanceKey(i, form.pipes, instances, keys);
    const saved = form.instanceSettings?.[key];
    if (saved) {
      Object.assign(i, saved.extra);
      if (saved.selected) {
        const sets = form.pipes.find((p) => p.pipeSegmentID === i.pipeline).linearSettings;
        i.selected = saved.selected.flatMap((id) =>
          sets.filter((s) => s.uid === id).map((s) => s.stepID),
        );
      }
    }
  }
  const roots = { ...form.roots };
  if (form.recipe) roots.project = form.root ?? ("project" in roots ? roots.project : "");
  const data = form.recipe
    ? { recipe: form.recipe }
    : { measurements, cases: form.selectedCases ?? cases };
  if (!form.recipe && data.cases.some((c) => !cases.includes(c)))
    throw Error("Selected cases must exist in the measurement table");
  const job = {
    format: "ctap-job",
    schemaVersion: 1,
    ...form.documentExtra,
    design: {
      ...form.designExtra,
      pipelines,
      instances,
      ...data,
      ...(Object.keys(roots).length ? { roots } : {}),
    },
  };
  return job;
}

export function sourceNames(form, ref) {
  if (!ref.setId) return ref;
  const pipe = form.pipes.find((p) => p.uid === ref.pipeId);
  const set = pipe?.linearSettings.find((s) => s.uid === ref.setId);
  if (!set) throw Error("A source checkpoint no longer exists");
  return { pipeline: pipe.pipeSegmentID, step: set.stepID };
}

// Keep instance-specific settings attached to their lineage when names change.
function instanceKey(i, pipes, instances, keys) {
  const pipe = pipes.find((p) => p.pipeSegmentID === i.pipeline);
  let key = pipe.uid;
  if (i.source?.kind === "checkpoint") {
    const parent = instances.find((p) => p.id === i.source.instanceId);
    const def = pipes.find((p) => p.pipeSegmentID === parent.pipeline);
    const step = def.linearSettings.find((s) => s.stepID === i.source.stepSetId);
    key = keys.get(parent.id) + "/" + step.uid + "/" + key;
  }
  keys.set(i.id, key);
  return key;
}

// Import only documents we can reproduce. In particular, hand-authored instance
// selections and external inputs must never be flattened into generated branches.
export function openDesign(job) {
  if (job?.format !== "ctap-job" || job.schemaVersion !== 1)
    throw Error("Choose a ctap-job v1 design");
  const { design: d, format, schemaVersion, plan, ...documentExtra } = job;
  const { pipelines, instances, recipe, roots, measurements, cases, ...designExtra } = d;
  if (plan) throw Error("Open a design-only document before resolving it");
  const config = pipelines[0]?.config ?? {};
  const sameConfig = pipelines.every(
    (p) => JSON.stringify(p.config ?? {}) === JSON.stringify(config),
  );
  const pipes = d.pipelines.map((p) => {
    const pipe = newPipe(p.id);
    pipe.omitConfig = !p.config;
    if (!sameConfig) pipe.config = p.config;
    pipe.linearSettings = p.stepSets.map((s) => ({
      ...newSet(s.id),
      save: s.save ?? true,
      extra: s.srcID ? { srcID: s.srcID } : {},
      funcsSettings: s.calls.map((c) => ({ ...newCall(c.operation, c.args), fid: c.id })),
    }));
    pipe.linearSettings.forEach((s, index) => {
      s.sourceSet = pipe.linearSettings
        .slice(0, index)
        .find((row) => row.stepID === s.extra.srcID && row.save)?.uid;
    });
    if (!pipe.linearSettings.length || pipe.linearSettings.some((s) => !s.funcsSettings.length))
      throw Error("Each editable pipeline needs a step set and a call");
    return pipe;
  });
  for (const i of d.instances) {
    if (!i.source || i.source.kind === "raw") continue;
    const dest = pipes.find((p) => p.pipeSegmentID === i.pipeline);
    const parent = d.instances.find((p) => p.id === i.source.instanceId);
    const pipe = pipes.find((p) => p.pipeSegmentID === parent?.pipeline);
    const set = pipe?.linearSettings.find((s) => s.stepID === i.source.stepSetId);
    if (!set || !dest) throw Error("This design contains an unsupported instance source");
    if (!dest.sources.some((s) => s.setId === set.uid))
      dest.sources.push({ pipeId: pipe.uid, setId: set.uid });
  }
  const keys = new Map(),
    instanceSettings = {};
  for (const i of instances) {
    const key = instanceKey(i, pipes, instances, keys);
    const pipe = pipes.find((p) => p.pipeSegmentID === i.pipeline);
    const { config, options, selected } = i;
    instanceSettings[key] = {
      extra: { ...(config && { config }), ...(options && { options }) },
      selected: selected?.map((id) => pipe.linearSettings.find((s) => s.stepID === id)?.uid),
    };
  }
  const allCases = measurements?.measurement.map((r) => r.casename);
  const form = {
    pipes,
    config: JSON.stringify(sameConfig ? config : {}, null, 2),
    measurements: JSON.stringify(measurements ?? { measurement: [] }, null, 2),
    selectedCases: JSON.stringify(cases) === JSON.stringify(allCases) ? undefined : cases,
    recipe,
    roots,
    root: roots?.project ?? undefined,
    designExtra,
    documentExtra,
    instanceSettings,
  };
  const ordered = (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v;
  if (JSON.stringify(makeDesign(form), ordered) !== JSON.stringify(job, ordered))
    throw Error(
      "This document contains settings outside the editable sample-code format. Open a design exported by this editor.",
    );
  return form;
}

export function uniqueId(base, used) {
  let name = base,
    n = 2;
  while (used.includes(name)) name = base + "_" + n++;
  return name;
}

export function newRecipe() {
  return {
    source: { $type: "path", root: "project", path: "data" },
    arguments: { $type: "cell", shape: [1, 4], data: ["eeg_ext", "*.set", "sbj_filt", "all"] },
  };
}
