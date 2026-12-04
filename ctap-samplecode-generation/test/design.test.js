import test from "node:test";
import assert from "node:assert/strict";
import {example, makeDesign, newPipe} from "../src/design.js";

test("two different arguments survive repeated operation calls", () => {
  const {design} = makeDesign(example());
  assert.deepEqual(design.cases, ["A","B"]);
  assert.deepEqual(design.pipelines[0].stepSets.map(s=>s.calls[0].args.factor),[2,3]);
});
test("each selected parent checkpoint creates its own instance", () => {
  const form=example();
  const second=newPipe("second"), child=newPipe("child");
  child.sources=[{pipeline:"demo",step:"finish"},{pipeline:"second",step:"1_load"}];
  form.pipes.push(second,child);
  const runs=makeDesign(form).design.instances;
  assert.deepEqual(runs.slice(2).map(i=>i.source.instanceId),["demo","second"]);
  assert.equal(runs[2].setOffset,3);
  form.pipes[0].linearSettings[1].save=false;
  assert.throws(()=>makeDesign(form), /saved step/);
});
