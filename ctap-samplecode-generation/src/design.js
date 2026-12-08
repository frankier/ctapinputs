// The form keeps text until export so incomplete JSON remains editable.
export function newCall(operation = "CTAP_load_data", args = {}) {
  return { fid: crypto.randomUUID(), funcName: operation, funcP: JSON.stringify(args) };
}

export function newSet(id, calls = [newCall()]) {
  return { uid: crypto.randomUUID(), stepID: id, save: true, funcsSettings: calls };
}

export function newPipe(id) {
  return { uid: crypto.randomUUID(), pipeSegmentID: id, sources: [], linearSettings: [newSet("1_load")] };
}

export function example() {
  const pipe = newPipe("demo");
  pipe.linearSettings = [newSet("prepare", [newCall("ctapinputs:scale",{factor:2})]),
                         newSet("finish", [newCall("ctapinputs:scale",{factor:3})])];
  return { pipes:[pipe], config:"{}", measurements:JSON.stringify({measurement:[
    {casename:"A",input:{samples:[1]}}, {casename:"B",input:{samples:[2]}}]},null,2) };
}

function object(text, label) {
  let value;
  try { value = JSON.parse(text); } catch { throw Error(label + " requires valid JSON"); }
  if (!value || Array.isArray(value) || typeof value !== "object") throw Error(label+" requires an object");
  return value;
}

function unique(names, label) {
  if (names.some(n => typeof n!=="string" || !n.trim()) || new Set(names).size !== names.length)
    throw Error(label+" must be nonempty and unique");
}

export function makeDesign(form) {
  const measurements = object(form.measurements,"Measurement configuration");
  if (!Array.isArray(measurements.measurement)) throw Error("Provide a measurement array");
  const cases = measurements.measurement.map(row=>row.casename);
  unique(cases,"Case names");
  const config = object(form.config,"Configuration");
  const pipelines = [], instances = [];
  unique(form.pipes.map(p=>p.pipeSegmentID),"Pipeline IDs");
  let setOffset = 0;
  for (const pipe of form.pipes) {
    const id = pipe.pipeSegmentID;
    if (!/^[\w.-]+$/.test(id) || id === "." || id === "..") throw Error("Use a folder name for the pipeline ID");
    unique(pipe.linearSettings.map(s=>s.stepID),"Step set IDs");
    const stepSets = pipe.linearSettings.map(s=>({id:s.stepID,save:s.save,calls:s.funcsSettings.map(c=>{
      const op = c.funcName.trim().replace(/\.m$/,"");
      if (!op) throw Error("Select an operation");
      if (op.startsWith("ctap:CTAP_")) throw Error("CTAP operation IDs omit the MATLAB CTAP_ prefix");
      const operation = op.includes(":") ? op : "ctap:"+op.replace(/^CTAP_/, "");
      return {id:c.fid,operation,args:object(c.funcP || "{}",op+" arguments")};
    })}));
    const parents = [];
    for (const ref of pipe.sources) {
      const parent = pipelines.find(p=>p.id === ref.pipeline);
      if (!parent?.stepSets.some(s=>s.id===ref.step && s.save)) throw Error("Choose a saved step in an earlier pipeline");
      for (const instance of instances.filter(i=>i.pipeline===parent.id)) parents.push({instance,step:ref.step});
    }
    pipelines.push({id,config,stepSets});
    if (!parents.length) instances.push({id,pipeline:id,analysisRoot:form.pipes.length===1?id:id+"/tppd",setOffset});
    for (const {instance,step} of parents) {
      const base = instance.id+"/"+id;
      const duplicate = parents.filter(p=>p.instance===instance).length>1;
      const name = duplicate ? base+"/src-"+step : base;
      instances.push({id:name,pipeline:id,analysisRoot:base+"/tppd"+(duplicate?"/src-"+step:""),setOffset,
        source:{kind:"checkpoint",instanceId:instance.id,stepSetId:step}});
    }
    setOffset += stepSets.length;
  }
  unique(instances.map(i=>i.id),"Instance IDs");
  return {format:"ctap-job",schemaVersion:1,design:{pipelines,instances,measurements,cases}};
}
