import React, {useState} from "react";
import {CTAP_funcs} from "./Data/CTAP_funcs";
import {example, makeDesign, newCall, newPipe, newSet} from "./design";

function Field({label,value,onChange,area=false,list}) {
  const props={value,onChange:e=>onChange(e.target.value)};
  return <label>{label}{area?<textarea {...props}/>:<input {...props} list={list}/>}</label>;
}

export default function App() {
  const [form,setForm] = useState(example);
  const [active,setActive] = useState(0);
  const pipe=form.pipes[active];
  function edit(fn) { setForm(previous=>{const next=structuredClone(previous);fn(next);return next;}); }
  const modify=fn=>edit(f=>fn(f.pipes[active]));
  let job,error;
  try {job=makeDesign(form);} catch(e) {error=e.message;}
  function download() {
    const url=URL.createObjectURL(new Blob([JSON.stringify(job,null,2)+"\n"],{type:"application/json"}));
    const a=document.createElement("a"); a.href=url; a.download="ctap-job.design.json"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <><header><h1>CTAP pipeline designer</h1><button className="primary" disabled={!job} onClick={download}>Download JSON</button></header>
    <div className="layout"><aside><h2>Pipelines</h2>{form.pipes.map((p,i)=><button key={p.uid} aria-current={active===i} onClick={()=>setActive(i)}>{p.pipeSegmentID || "Untitled"}</button>)}
      <button onClick={()=>{edit(f=>f.pipes.push(newPipe("pipe"+(f.pipes.length+1))));setActive(form.pipes.length);}}>Add pipeline</button>
      <details><summary>Dataset and configuration</summary><Field area label="Measurement configuration (JSON)" value={form.measurements} onChange={v=>edit(f=>f.measurements=v)}/>
        <Field area label="Shared configuration (JSON)" value={form.config} onChange={v=>edit(f=>f.config=v)}/></details></aside>
    <section><Field label="Pipeline ID" value={pipe.pipeSegmentID} onChange={v=>modify(p=>p.pipeSegmentID=v)}/>
    {active>0 && <fieldset><legend>Input checkpoints</legend>{pipe.sources.length>0 && <button onClick={()=>modify(p=>p.sources=[])}>Clear sources</button>}<p>Select one checkpoint per execution, or leave empty for raw measurements.</p>
    {form.pipes.slice(0,active).flatMap(p=>p.linearSettings.filter(s=>s.save).map(s=>{
      const matches=r=>r.pipeline===p.pipeSegmentID && r.step===s.stepID;
      return <label key={s.uid} className="check"><input type="checkbox" checked={pipe.sources.some(matches)}
        onChange={e=>{const checked=e.target.checked;modify(dest=>dest.sources=checked?[...dest.sources,{pipeline:p.pipeSegmentID,step:s.stepID}]:dest.sources.filter(r=>!matches(r)));}}/>
        {p.pipeSegmentID} / {s.stepID}</label>;}))}</fieldset>}
    {pipe.linearSettings.map((s,i)=>{
      const change=fn=>modify(p=>fn(p.linearSettings[i]));
      return <article key={s.uid}><h2>Step set {i+1}</h2><Field label="Step set ID" value={s.stepID} onChange={v=>change(t=>t.stepID=v)}/>
        <label className="check"><input type="checkbox" checked={s.save} onChange={e=>{const v=e.target.checked;change(t=>t.save=v);}}/>Save checkpoint</label>
        {s.funcsSettings.map((c,k)=><div className="call" key={c.fid}><Field label={"Operation "+(k+1)} list="operations" value={c.funcName} onChange={v=>change(t=>t.funcsSettings[k].funcName=v)}/>
          <Field label="Arguments (JSON)" value={c.funcP} onChange={v=>change(t=>t.funcsSettings[k].funcP=v)}/>
          <button disabled={s.funcsSettings.length===1} onClick={()=>change(t=>t.funcsSettings.splice(k,1))}>Remove call</button></div>)}
        <button onClick={()=>change(t=>t.funcsSettings.push(newCall()))}>Add call</button>
        <button disabled={pipe.linearSettings.length===1} onClick={()=>modify(p=>p.linearSettings.splice(i,1))}>Remove set</button></article>;
    })}
    <button onClick={()=>modify(p=>p.linearSettings.push(newSet((p.linearSettings.length+1)+"_step")))}>Add step set</button>
    <button disabled={!active} onClick={()=>{edit(f=>f.pipes.splice(active,1));setActive(active-1);}}>Remove pipeline</button>
    {error && <p role="alert">{error}</p>}
    {job && <details><summary>Preview JSON</summary><pre>{JSON.stringify(job,null,2)}</pre></details>}
    </section></div><datalist id="operations">{[...CTAP_funcs.filter(Boolean),"ctapinputs:scale"].map(op=><option key={op} value={op.replace(/\.m$/,"")}/>)}</datalist></>;
}
