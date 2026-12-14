import React, { useEffect, useReducer, useRef, useState } from "react";
import Outline from "./Outline";
import Graph from "./Graph";
import { Field, Study, pretty } from "./Fields";
import {
  example,
  makeDesign,
  newCall,
  newPipe,
  newRecipe,
  newSet,
  openDesign,
  uniqueId,
} from "./design";

const draftKey = "ctapinputs.designer.v1";
function initial() {
  let form;
  try {
    form = JSON.parse(localStorage.getItem(draftKey));
  } catch {}
  return { form: form?.pipes?.length ? form : example(), past: [], future: [] };
}
function history(state, action) {
  const { form, past, future } = state;
  if (action === "undo")
    return past.length
      ? { form: past.at(-1), past: past.slice(0, -1), future: [form, ...future] }
      : state;
  if (action === "redo")
    return future.length
      ? { form: future[0], past: [...past, form], future: future.slice(1) }
      : state;
  const next = structuredClone(form);
  action(next);
  return { form: next, past: [...past.slice(-79), form], future: [] };
}
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function reorder(array, index, delta) {
  [array[index], array[index + delta]] = [array[index + delta], array[index]];
}
function Move({ index, length, move, label }) {
  return (
    <div className="actions">
      <button aria-label={"Move " + label + " up"} disabled={!index} onClick={() => move(-1)}>
        ↑
      </button>
      <button
        aria-label={"Move " + label + " down"}
        disabled={index === length - 1}
        onClick={() => move(1)}
      >
        ↓
      </button>
    </div>
  );
}

function CheckpointPicker({ p, parents, connect, disconnect }) {
  const [query, setQuery] = useState("");
  return (
    <fieldset>
      <legend>Input checkpoints</legend>
      {parents.length > 0 && (
        <input
          type="search"
          aria-label="Filter checkpoints"
          placeholder="Filter checkpoints"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {parents.flatMap((parent) =>
        parent.linearSettings
          .filter(
            (s) =>
              s.save &&
              (parent.pipeSegmentID + " / " + s.stepID).toLowerCase().includes(query.toLowerCase()),
          )
          .map((s) => (
            <label className="check" key={s.uid}>
              <input
                type="checkbox"
                checked={p.sources.some((r) => r.setId === s.uid)}
                onChange={(e) =>
                  e.target.checked ? connect(parent.uid, s.uid, p.uid) : disconnect(p.uid, s.uid)
                }
              />
              {parent.pipeSegmentID} / {s.stepID}
            </label>
          )),
      )}
      <small>
        {p.sources.length
          ? "Runs separately from each selected checkpoint."
          : "Starts from raw measurements."}
      </small>
    </fieldset>
  );
}

export default function App() {
  const [{ form, past, future }, dispatch] = useReducer(history, null, initial);
  const [view, setView] = useState("Editor"),
    [focus, select] = useState({}),
    [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(() => !matchMedia("(max-width: 720px)").matches);
  const [returnRequest, setReturnRequest] = useState(0);
  const [destination, setDestination] = useState(null);
  const outlineButton = useRef(null);
  const graphApi = useRef(null);
  function closeOutline() {
    setOutlineOpen(false);
    requestAnimationFrame(() => outlineButton.current?.focus());
  }
  function returnToOutline() {
    setOutlineOpen(true);
    setReturnRequest((n) => n + 1);
  }
  function navigate(path) {
    select(path);
    setDestination({ ...path });
    if (matchMedia("(max-width: 720px)").matches) setOutlineOpen(false);
  }
  useEffect(() => {
    const media = matchMedia("(max-width: 720px)");
    const resize = () => setOutlineOpen(!media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const positions = useRef(null);
  if (!positions.current) {
    try {
      positions.current = JSON.parse(localStorage.getItem(draftKey + ".positions")) || {};
    } catch {
      positions.current = {};
    }
  }
  const file = useRef(null);
  const pipes = form.pipes;
  const activePipe = pipes.find((p) => p.uid === focus.pipe) || pipes[0];
  const activeSet = activePipe.linearSettings.find((s) => s.uid === focus.set);
  const selectedCall = activeSet?.funcsSettings.find((c) => c.fid === focus.call);
  const selection = React.useMemo(
    () => ({ pipe: activePipe.uid, set: activeSet?.uid, call: selectedCall?.fid }),
    [focus, activePipe.uid, activeSet?.uid, selectedCall?.fid],
  );
  function selectPipe(id, setId, callId) {
    select({ pipe: id, set: setId, call: callId });
    setDestination(null);
  }
  function edit(fn) {
    setNotice("");
    dispatch(fn);
  }
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(form));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [form]);
  useEffect(() => {
    function saveLayout() {
      try {
        localStorage.setItem(draftKey + ".positions", JSON.stringify(positions.current));
      } catch {}
    }
    window.addEventListener("pagehide", saveLayout);
    const keys = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || !["z", "y"].includes(e.key.toLowerCase()))
        return;
      e.preventDefault();
      dispatch(e.shiftKey || e.key.toLowerCase() === "y" ? "redo" : "undo");
    };
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("pagehide", saveLayout);
    };
  }, []);
  let job, error, errorFocus;
  try {
    job = makeDesign(form);
  } catch (e) {
    error = e.message;
    errorFocus = e.focus;
  }
  function replace(next) {
    edit((f) => {
      for (const key of Object.keys(f)) delete f[key];
      Object.assign(f, next);
    });
    selectPipe(next.pipes[0].uid);
    setView("Editor");
  }
  async function load(e) {
    const input = e.target,
      source = input.files[0];
    input.value = "";
    if (!source) return;
    try {
      replace(openDesign(JSON.parse(await source.text())));
    } catch (err) {
      setNotice(err.message);
    }
  }
  function addPipeline(pipeId, source) {
    const next = newPipe(
      uniqueId(
        source ? "branch" : "pipeline",
        pipes.map((x) => x.pipeSegmentID),
      ),
    );
    if (source) next.sources.push({ pipeId, setId: source.uid });
    positions.current[next.uid] = { pending: true };
    edit((f) => f.pipes.push(next));
    selectPipe(next.uid);
  }
  function connect(from, id, to) {
    const source = pipes.find((x) => x.uid === from),
      dest = pipes.find((x) => x.uid === to);
    if (
      !source?.linearSettings.some((s) => s.uid === id && s.save) ||
      !dest ||
      pipes.indexOf(source) >= pipes.indexOf(dest)
    ) {
      setNotice("Connect a saved checkpoint to a later pipeline.");
      return;
    }
    if (!dest.sources.some((s) => s.setId === id))
      edit((f) => f.pipes.find((x) => x.uid === to).sources.push({ pipeId: from, setId: id }));
  }
  function disconnect(to, id) {
    edit((f) => {
      const dest = f.pipes.find((x) => x.uid === to);
      dest.sources = dest.sources.filter((s) => s.setId !== id);
    });
  }
  function dependents(s) {
    return pipes.filter((x) => x.sources.some((r) => r.setId === s.uid));
  }
  function addStep(pipeId) {
    const pipe = pipes.find((x) => x.uid === pipeId);
    const s = newSet(
      uniqueId(
        "step",
        pipe.linearSettings.map((x) => x.stepID),
      ),
    );
    edit((f) => f.pipes.find((x) => x.uid === pipeId).linearSettings.push(s));
    selectPipe(pipeId, s.uid);
  }
  function editSet(pipeId, setId, fn) {
    edit((f) => {
      const row = f.pipes
        .find((x) => x.uid === pipeId)
        ?.linearSettings.find((x) => x.uid === setId);
      if (row) fn(row);
    });
  }
  function callAction(pipeId, setId, callId, action) {
    const pipe = pipes.find((x) => x.uid === pipeId);
    const row = pipe.linearSettings.find((s) => s.uid === setId);
    const index = row.funcsSettings.findIndex((c) => c.fid === callId);
    let next = callId;
    if (action === "add" || action === "duplicate") {
      const c =
        action === "add" ? newCall() : { ...row.funcsSettings[index], fid: crypto.randomUUID() };
      editSet(pipeId, setId, (s) =>
        s.funcsSettings.splice(action === "add" ? s.funcsSettings.length : index + 1, 0, c),
      );
      next = c.fid;
    } else if (action === "remove") {
      if (row.funcsSettings.length === 1) return;
      editSet(pipeId, setId, (s) => s.funcsSettings.splice(index, 1));
      next = undefined;
    } else {
      editSet(pipeId, setId, (s) => reorder(s.funcsSettings, index, action));
    }
    select({ pipe: pipeId, set: setId, call: next });
  }
  function settings(p, set) {
    const pi = pipes.indexOf(p);
    const change = (fn) => edit((f) => fn(f.pipes.find((x) => x.uid === p.uid)));
    const step = (fn) => editSet(p.uid, set.uid, fn);
    return set ? (
      <>
        <Field
          label="Step set ID"
          value={set.stepID}
          onChange={(v) => step((s) => (s.stepID = v))}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={set.save}
            disabled={!!dependents(set).length}
            onChange={(e) => {
              const v = e.target.checked;
              step((s) => (s.save = v));
            }}
          />
          Save checkpoint
        </label>
        {!!dependents(set).length && (
          <small>
            Disconnect{" "}
            {dependents(set)
              .map((x) => x.pipeSegmentID)
              .join(", ")}{" "}
            before removing this checkpoint.
          </small>
        )}
        <Move
          label="step set"
          index={p.linearSettings.indexOf(set)}
          length={p.linearSettings.length}
          move={(delta) =>
            change((x) => reorder(x.linearSettings, p.linearSettings.indexOf(set), delta))
          }
        />
        <button disabled={!set.save} onClick={() => addPipeline(p.uid, set)}>
          Add branch from here
        </button>
        <button
          disabled={p.linearSettings.length === 1 || !!dependents(set).length}
          onClick={() => {
            change((x) => (x.linearSettings = x.linearSettings.filter((s) => s.uid !== set.uid)));
            selectPipe(p.uid);
          }}
        >
          Remove step set
        </button>
      </>
    ) : (
      <>
        <Field
          label="Pipeline ID"
          value={p.pipeSegmentID}
          onChange={(v) => change((x) => (x.pipeSegmentID = v))}
        />
        <CheckpointPicker
          p={p}
          parents={pipes.slice(0, pi)}
          connect={connect}
          disconnect={disconnect}
        />
        <button onClick={() => addStep(p.uid)}>Add step set</button>
        <button
          disabled={pipes.length === 1 || p.linearSettings.some((s) => dependents(s).length)}
          onClick={() => edit((f) => f.pipes.splice(pi, 1))}
        >
          Remove segment
        </button>
      </>
    );
  }
  return (
    <>
      <header>
        <div className="brand">
          <span className="mark" aria-hidden="true">
            ⌁
          </span>
          <h1>
            CTAP <span>Pipeline designer</span>
          </h1>
        </div>
        <div className="tools">
          <button
            onClick={() => {
              const next = example();
              next.pipes = [newPipe("pipeline")];
              next.recipe = newRecipe();
              next.config = pretty({ eeg: { reference: ["asis"] } });
              replace(next);
            }}
          >
            New design
          </button>
          <button onClick={() => file.current.click()}>Open design</button>
          <input ref={file} type="file" accept=".json" hidden onChange={load} />
          <button className="primary" onClick={() => setView("Review")}>
            Review &amp; export
          </button>
        </div>
      </header>
      <nav aria-label="Workspace">
        {["Editor", "Study", "Review"].map((v) => (
          <button key={v} aria-current={v === view} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
        <div className="history">
          <button disabled={!past.length} onClick={() => dispatch("undo")}>
            Undo
          </button>
          <button disabled={!future.length} onClick={() => dispatch("redo")}>
            Redo
          </button>
        </div>
      </nav>
      {(notice || storageError || error) && (
        <div role="alert">
          {notice || error || "Draft storage is unavailable. Download your design to save it."}
          {error && (
            <button
              className="link"
              onClick={() => {
                if (errorFocus) navigate(errorFocus);
                setView(/measurement|case names|configuration/i.test(error) ? "Study" : "Editor");
              }}
            >
              Go to issue
            </button>
          )}
        </div>
      )}
      {view === "Editor" ? (
        <main className={"workspace" + (outlineOpen ? " has-outline" : "")}>
          <Outline
            pipes={pipes}
            focus={selection}
            navigate={navigate}
            open={outlineOpen}
            onClose={closeOutline}
            returnRequest={returnRequest}
          />
          <section
            className="editor"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.target.closest("[popover]")) {
                e.preventDefault();
                returnToOutline();
              }
            }}
          >
            <div className="section-title">
              <button
                ref={outlineButton}
                hidden={outlineOpen}
                aria-controls="editor-outline"
                aria-expanded={outlineOpen}
                onClick={returnToOutline}
              >
                Outline <span aria-hidden="true">&gt;&gt;</span>
              </button>
              <button className="fit" onClick={() => graphApi.current?.fit()}>
                <svg
                  aria-hidden="true"
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                >
                  <path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3Z" />
                </svg>
                Fit
              </button>
              <button onClick={() => addPipeline()}>+ Add segment</button>
            </div>
            <Graph
              api={graphApi}
              {...{
                pipes,
                settings,
                editSet,
                callAction,
                addStep,
                connect,
                disconnect,
                positions,
                destination,
              }}
              active={selection}
              select={selectPipe}
            />
          </section>
        </main>
      ) : view === "Study" ? (
        <main className="page">
          <h1>Study setup</h1>
          <Study {...{ form, edit, newRecipe }} />
        </main>
      ) : (
        <main className="page">
          <h1>Review design</h1>
          {job ? (
            <>
              <div className="summary">
                <b>{pipes.length} pipeline segments</b>
                <b>{job.design.instances.length} instances</b>
                <b>
                  {job.design.cases ? job.design.cases.length + " cases" : "Cases await binding"}
                </b>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Instance</th>
                    <th>Input</th>
                    <th>Analysis directory</th>
                  </tr>
                </thead>
                <tbody>
                  {job.design.instances.map((i) => (
                    <tr key={i.id}>
                      <td>{i.id}</td>
                      <td>
                        {i.source
                          ? i.source.instanceId + " / " + i.source.stepSetId
                          : "Raw measurements"}
                      </td>
                      <td>{i.analysisRoot}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {job.design.pipelines.some((x) =>
                x.stepSets.some((s) => s.calls.some((c) => c.operation !== "ctapinputs:scale")),
              ) && (
                <p>
                  Running these operations requires a backend that implements them. The bundled
                  Python executor provides scale.
                </p>
              )}
              <h2>Export</h2>
              <button
                className="primary"
                onClick={() =>
                  download("ctap-job.design.json", pretty(job) + "\n", "application/json")
                }
              >
                Download JSON
              </button>
              <pre>{pretty(job)}</pre>
            </>
          ) : (
            <button
              onClick={() =>
                setView(/measurement|case|configuration/i.test(error) ? "Study" : "Editor")
              }
            >
              Edit design
            </button>
          )}
        </main>
      )}
    </>
  );
}
