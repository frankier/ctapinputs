import test from "node:test";
import assert from "node:assert/strict";
import {
  example,
  makeDesign,
  newCall,
  newPipe,
  newRecipe,
  openDesign,
  operationLabel,
} from "../src/design.js";

function branched() {
  const f = example(),
    first = f.pipes[0],
    second = newPipe("second"),
    child = newPipe("child");
  child.sources = [first, second].map((p) => ({ pipeId: p.uid, setId: p.linearSettings[0].uid }));
  child.linearSettings[0].funcsSettings = [
    newCall("CTAP_scale", { factor: 0 }),
    newCall("CTAP_scale", { factor: 3 }),
  ];
  f.pipes.push(second, child);
  return f;
}

test("checkpoint rename survives export and reopening with separate child runs", () => {
  const f = branched();
  f.pipes[0].pipeSegmentID = "renamed";
  f.pipes[0].linearSettings[0].stepID = "prepared";
  const job = makeDesign(f);
  assert.deepEqual(makeDesign(openDesign(job)), job);
  assert.deepEqual(
    job.design.instances.slice(2).map((i) => i.source),
    [
      { kind: "checkpoint", instanceId: "renamed", stepSetId: "prepared" },
      { kind: "checkpoint", instanceId: "second", stepSetId: "1_load" },
    ],
  );
  assert.deepEqual(
    job.design.pipelines[2].stepSets[0].calls.map((c) => c.args.factor),
    [0, 3],
  );
});

test("imported instance settings and typed values survive a parameter edit", () => {
  const job = makeDesign(branched());
  job.design.instances[2].options = { debug: false };
  job.design.instances[2].selected = ["1_load"];
  job.design.instances[2].config = {
    custom: { $type: "array", dtype: "uint64", shape: [1, 1], data: ["1152921504606846976"] },
  };
  job.provenance = { profile: "test" };
  const form = openDesign(job);
  form.pipes[2].linearSettings[0].funcsSettings[1].funcP = '{"factor":4}';
  job.design.pipelines[2].stepSets[0].calls[1].args.factor = 4;
  assert.deepEqual(makeDesign(form), job);
});

test("a deferred recipe retains roots and imported extensions without freezing measurements", () => {
  const form = example();
  form.recipe = newRecipe();
  const job = makeDesign(form);
  job.extensions = { samplecode: { hydra: "off" } };
  assert.equal(job.design.measurements, undefined);
  assert.deepEqual(makeDesign(openDesign(job)), job);
});

test("import does not silently drop unsupported source semantics", () => {
  const job = makeDesign(example());
  job.design.instances[0].source = { kind: "external", path: "custom" };
  assert.throws(() => openDesign(job), /unsupported/);
});

test("short function labels preserve operation IDs on export", () => {
  const form = example();
  form.pipes[0].linearSettings[1].funcsSettings = [newCall("CTAP_load_data.m")];
  const ids = makeDesign(form).design.pipelines[0].stepSets.map((s) => s.calls[0].operation);
  assert.deepEqual(ids, ["ctapinputs:scale", "ctap:load_data"]);
  assert.deepEqual(ids.map(operationLabel), ["scale", "load_data"]);
  assert.equal(operationLabel("CTAP_load_data.m"), "load_data");
});
