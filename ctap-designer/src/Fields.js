import React, { useLayoutEffect, useRef, useState } from "react";
import { operationId, operationLabel } from "./design";
import signatures from "../../signatures.json";
import { CTAP_chanlocs } from "./Data/CTAP_chanlocs";

const operations = Object.keys(signatures)
  .filter((id) => signatures[id].kind === "step")
  .sort((a, b) => operationLabel(a).localeCompare(operationLabel(b)));
export const pretty = (v) => JSON.stringify(v, null, 2);
export function parseObject(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export function Field({ label, value, onChange, ...props }) {
  return (
    <label>
      {label}
      <input {...props} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
export function JsonField({ label, value, onChange }) {
  return (
    <label>
      {label}
      <textarea spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
export function Chips({ label, value, onChange }) {
  const [draft, setDraft] = useState("");
  function add() {
    const names = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length) onChange([...value, ...names]);
    setDraft("");
  }
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="chips">
        {value.map((name, i) => (
          <button
            key={i}
            title={"Remove " + name}
            onClick={() => onChange(value.filter((_, k) => i !== k))}
          >
            {name} ×
          </button>
        ))}
      </div>
      <div className="inline">
        <input
          aria-label={label}
          value={draft}
          placeholder="Channel name"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button onClick={add} disabled={!draft.trim()}>
          Add
        </button>
      </div>
    </fieldset>
  );
}

export function Pair({ value, onChange, label }) {
  return (
    <div className="inline">
      {value.map((n, i) => (
        <input
          key={i}
          aria-label={label + " " + (i ? "end" : "start")}
          type="number"
          step="any"
          value={n}
          onChange={(e) => {
            if (e.target.value !== "")
              onChange(value.map((x, k) => (i === k ? Number(e.target.value) : x)));
          }}
        />
      ))}
    </div>
  );
}

function Parameter({ spec, value, set }) {
  const { key, label = key, control: type, initial, description, choices = [] } = spec;
  const change = (v) => set(key, v);
  const number = typeof value === "number",
    pair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  let control;
  if (value === undefined) control = <button onClick={() => change(initial)}>Set override</button>;
  else if (type === "cutoff" && (number || (Array.isArray(value) && !value.length)))
    control = (
      <div className="inline">
        <input
          aria-label={label}
          type="number"
          step="any"
          placeholder="Empty []"
          value={number ? value : ""}
          onChange={(e) => change(e.target.value === "" ? [] : Number(e.target.value))}
        />
        <button onClick={() => change([])}>Empty []</button>
      </div>
    );
  else if (type === "text" && typeof value === "string")
    control = <input aria-label={label} value={value} onChange={(e) => change(e.target.value)} />;
  else if (type === "boolean" && typeof value === "boolean")
    control = (
      <label className="check">
        <input
          aria-label={label}
          type="checkbox"
          checked={value}
          onChange={(e) => change(e.target.checked)}
        />
        {value ? "On" : "Off"}
      </label>
    );
  else if (type === "number" && number)
    control = (
      <input
        aria-label={label}
        type="number"
        step="any"
        value={value}
        onChange={(e) => {
          if (e.target.value) change(Number(e.target.value));
        }}
      />
    );
  else if (type === "flag" && [0, 1].includes(value))
    control = (
      <select aria-label={label} value={value} onChange={(e) => change(+e.target.value)}>
        <option value="0">Off</option>
        <option value="1">On</option>
      </select>
    );
  else if (type === "choice" && choices.includes(value))
    control = (
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {choices.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    );
  else if (type === "pair" && pair(value))
    control = <Pair {...{ label, value, onChange: change }} />;
  else if (type === "matrix" && Array.isArray(value) && value.every(pair))
    control = (
      <div
        onPaste={(e) => {
          const text = e.clipboardData.getData("text").trim();
          if (!/[\t\n]/.test(text)) return;
          const rows = text.split(/\r?\n/).map((line) =>
            line
              .trim()
              .split(/[\s,]+/)
              .map(Number),
          );
          if (rows.every(pair)) {
            e.preventDefault();
            change(rows);
          }
        }}
      >
        {value.map((r, i) => (
          <div className="inline" key={i}>
            <Pair
              label={label + " row " + (i + 1)}
              value={r}
              onChange={(v) => change(value.map((x, k) => (k === i ? v : x)))}
            />
            <button
              aria-label={"Remove interval " + (i + 1)}
              onClick={() => change(value.filter((_, k) => k !== i))}
            >
              ×
            </button>
          </div>
        ))}
        <button onClick={() => change([...value, [0, 1]])}>Add interval</button>
      </div>
    );
  else if (type === "names" && Array.isArray(value) && value.every((s) => typeof s === "string"))
    control = <Chips label={label} value={value} onChange={change} />;
  else control = <small>Explicit value · edit in Arguments JSON</small>;
  return (
    <section className="parameter" title={description}>
      <div className="between">
        <b>{label}</b>
        {value !== undefined && (
          <button className="link" onClick={() => change(undefined)}>
            Reset to default
          </button>
        )}
      </div>
      {control}
    </section>
  );
}
// A native popover stays above neighboring cards and escapes the zoomed canvas.
function FieldPopover({ label, children, trigger }) {
  const panel = useRef(null);
  function open(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const el = panel.current;
    el.showPopover();
    el.style.left = Math.max(4, Math.min(rect.left, innerWidth - el.offsetWidth - 4)) + "px";
    el.style.top = Math.max(4, Math.min(rect.bottom + 4, innerHeight - el.offsetHeight - 4)) + "px";
  }
  return (
    <>
      <button ref={trigger} className="link" onClick={open}>
        {label}
      </button>
      <div popover="auto" ref={panel} className="field-popover" role="dialog" aria-label={label}>
        {children}
        <button onClick={() => panel.current.hidePopover()}>Done</button>
      </div>
    </>
  );
}

function OperationPicker({ id, close, choose }) {
  const dialog = useRef(null);
  const [selected, select] = useState(operations.includes(id) ? id : "");
  const [custom, setCustom] = useState(selected ? "" : operationLabel(id));
  const signature = signatures[selected];
  const parameters = Object.entries(signature?.arguments || {});
  useLayoutEffect(() => {
    dialog.current.showModal();
  }, []);
  return (
    <dialog
      className="operation-picker"
      ref={dialog}
      aria-label="Choose function"
      onClose={close}
      onKeyDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <h2>Choose function</h2>
      <div className="operation-browser">
        <select
          size={12}
          aria-label="Functions"
          value={selected}
          onChange={(e) => select(e.target.value)}
        >
          {operations.map((op) => (
            <option key={op} value={op}>
              {operationLabel(op)}
            </option>
          ))}
          <option value="">Custom function…</option>
        </select>
        <div className="operation-help" key={selected} tabIndex={0}>
          {signature ? (
            <>
              <h2>{operationLabel(selected)}</h2>
              <p>{signature.description}</p>
              <h3>Parameters</h3>
              {!parameters.length && <p>No parameters listed.</p>}
              <dl>
                {parameters.map(([name, spec]) => (
                  <React.Fragment key={name}>
                    <dt>
                      <code>{name}</code> · {spec.type || "type unspecified"}
                      {signature.required?.includes(name) && " · required"}
                    </dt>
                    <dd>{spec.description}</dd>
                  </React.Fragment>
                ))}
              </dl>
            </>
          ) : (
            <label>
              Custom function
              <input value={custom} onChange={(e) => setCustom(e.target.value)} />
            </label>
          )}
        </div>
      </div>
      <div className="actions">
        <button onClick={() => dialog.current.close()}>Cancel</button>
        <button
          className="primary"
          disabled={!selected && !custom.trim()}
          onClick={() => {
            dialog.current.close();
            choose(selected || (custom === operationLabel(id) ? id : operationId(custom)));
          }}
        >
          Use function
        </button>
      </div>
    </dialog>
  );
}

export function CallFields({ call, mutate }) {
  const jsonTrigger = useRef(null);
  const [picking, setPicking] = useState(false);
  const args = parseObject(call.funcP);
  const id = operationId(call.funcName);
  const signature = Object.hasOwn(signatures, id) ? signatures[id] : undefined;
  const specs = signature?.arguments || {};
  function set(key, value) {
    mutate((c) => {
      const a = JSON.parse(c.funcP);
      if (value === undefined) delete a[key];
      else
        Object.defineProperty(a, key, {
          value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      c.funcP = pretty(a);
    });
  }
  const json = (
    <JsonField
      label="Arguments JSON"
      value={call.funcP}
      onChange={(v) => mutate((c) => (c.funcP = v))}
    />
  );
  const available = Object.entries(specs).filter(([key]) => args && !Object.hasOwn(args, key));
  return (
    <>
      <button
        className="graph-operation between"
        title={signature?.description}
        aria-haspopup="dialog"
        onClick={() => setPicking(true)}
      >
        {operationLabel(id) || "Choose function"} <span aria-hidden="true">▾</span>
      </button>
      {picking && (
        <OperationPicker
          id={id}
          close={() => setPicking(false)}
          choose={(op) => {
            if (op !== id) mutate((c) => (c.funcName = op));
          }}
        />
      )}
      {Object.entries(args || {}).map(([key, value]) => {
        const spec = {
          key,
          ...(Object.hasOwn(specs, key) ? specs[key] : { control: typeof value }),
        };
        if (["matrix", "names"].includes(spec.control))
          return (
            <div key={key} className="parameter">
              <FieldPopover
                label={
                  (spec.label || key) +
                  " · " +
                  (Array.isArray(value) ? value.length + " items" : "value")
                }
              >
                <Parameter spec={spec} value={value} set={set} />
              </FieldPopover>
            </div>
          );
        if (
          value === null ||
          (typeof value === "object" && !["cutoff", "pair"].includes(spec.control))
        )
          return (
            <div className="value-summary" key={key} title={spec.description}>
              <b>{key}</b> <code>{JSON.stringify(value)}</code>
            </div>
          );
        return <Parameter key={key} spec={spec} value={value} set={set} />;
      })}
      <div className="call-options">
        {args && (
          <select
            aria-label="Add parameter"
            value=""
            onChange={(e) => {
              if (e.target.value === "custom") {
                jsonTrigger.current.click();
                return;
              }
              const [key, spec] = available[Number(e.target.value)];
              if (spec) {
                set(key, spec.initial ?? null);
                if (spec.initial === undefined) jsonTrigger.current.click();
              }
            }}
          >
            <option value="" disabled>
              Add parameter
            </option>
            {available.map(([key, spec], i) => (
              <option key={key} value={i} title={spec.description}>
                {spec.label || key}
              </option>
            ))}
            <option value="custom">Custom JSON…</option>
          </select>
        )}
        <FieldPopover trigger={jsonTrigger} label="Arguments JSON">
          {json}
          {!args && <p role="alert">Arguments must be a JSON object.</p>}
        </FieldPopover>
      </div>
      {!args && <small role="alert">Invalid arguments JSON</small>}
    </>
  );
}

export function Study({ form, edit, newRecipe }) {
  const mc = parseObject(form.measurements),
    config = parseObject(form.config);
  const eeg = config?.eeg ?? {};
  function updateEeg(k, v) {
    edit((f) => {
      const c = JSON.parse(f.config);
      c.eeg = { ...c.eeg, [k]: v };
      f.config = pretty(c);
    });
  }
  function rows(fn) {
    edit((f) => {
      const m = JSON.parse(f.measurements);
      const selected = m.measurement.map((r) => [r, f.selectedCases?.includes(r?.casename)]);
      fn(m.measurement);
      if (f.selectedCases)
        f.selectedCases = selected
          .filter(([r, on]) => on && m.measurement.includes(r))
          .map(([r]) => r.casename);
      f.measurements = pretty(m);
    });
  }
  const recipe = form.recipe;
  const args = recipe?.arguments?.data || [];
  function arg(name) {
    const index = args.findIndex((v, i) => !(i % 2) && v === name);
    return index < 0 ? "" : args[index + 1];
  }
  function changeArg(name, value) {
    edit((f) => {
      const a = f.recipe.arguments.data;
      const i = a.findIndex((v, i) => !(i % 2) && v === name);
      if (i < 0) a.push(name, value);
      else a[i + 1] = value;
      f.recipe.arguments.shape = [1, a.length];
    });
  }
  return (
    <div className="study">
      <section>
        <h2>Measurements</h2>
        <label>
          Acquisition
          <select
            value={recipe ? "recipe" : "cases"}
            onChange={(e) => {
              const mode = e.target.value;
              edit((f) => {
                if (mode === "recipe") f.recipe = f.lastRecipe || newRecipe();
                else {
                  f.lastRecipe = f.recipe;
                  delete f.recipe;
                }
              });
            }}
          >
            <option value="cases">Known measurement cases</option>
            <option value="recipe">Bind a dataset later</option>
          </select>
        </label>
        {recipe ? (
          <>
            <Field
              label="Project root"
              value={form.root}
              onChange={(v) => edit((f) => (f.root = v))}
            />
            <Field
              label="Directory or workbook relative to project root"
              value={recipe.source.path}
              onChange={(v) => edit((f) => (f.recipe.source.path = v))}
            />
            <Field
              label="EEG filename pattern"
              value={arg("eeg_ext")}
              placeholder="*.set"
              onChange={(v) => changeArg("eeg_ext", v)}
            />
            <Field
              label="Subject filter"
              value={
                typeof arg("sbj_filt") === "string"
                  ? arg("sbj_filt")
                  : JSON.stringify(arg("sbj_filt"))
              }
              onChange={(v) => {
                let filter = v;
                try {
                  const a = JSON.parse(v);
                  if (Array.isArray(a) && a.every(Number.isFinite)) filter = a;
                } catch {}
                changeArg("sbj_filt", filter);
              }}
            />
            <Field
              label="Measurement filter"
              value={arg("meas_filt")}
              onChange={(v) => changeArg("meas_filt", v)}
            />
            <Field
              label="Repair measurement paths relative to"
              value={recipe.validatePaths?.path}
              placeholder="Optional directory"
              onChange={(v) =>
                edit((f) => {
                  if (v) f.recipe.validatePaths = { $type: "path", root: "project", path: v };
                  else delete f.recipe.validatePaths;
                })
              }
            />
            <small>Case membership is determined when the recipe is bound.</small>
          </>
        ) : (
          <>
            {Array.isArray(mc?.measurement) && (
              <>
                <div className="case-table">
                  {mc.measurement.map((r, i) => (
                    <div className="inline" key={i}>
                      <Field
                        label={"Case " + (i + 1)}
                        value={r?.casename}
                        onChange={(v) =>
                          rows((a) => {
                            if (!a[i] || typeof a[i] !== "object") a[i] = {};
                            a[i].casename = v;
                          })
                        }
                      />
                      {(!r?.physiodata || typeof r.physiodata === "string") && (
                        <Field
                          label="EEG file"
                          value={r?.physiodata}
                          onChange={(v) =>
                            rows((a) => {
                              if (!a[i] || typeof a[i] !== "object") a[i] = {};
                              if (v) a[i].physiodata = v;
                              else delete a[i].physiodata;
                            })
                          }
                        />
                      )}
                      <button onClick={() => rows((a) => a.splice(i, 1))}>Remove</button>
                    </div>
                  ))}
                </div>
                <button onClick={() => rows((a) => a.push({ casename: "case" + (a.length + 1) }))}>
                  Add case
                </button>
                <details>
                  <summary>Case selection</summary>
                  {mc.measurement.map((r, i) => (
                    <label className="check" key={i}>
                      <input
                        type="checkbox"
                        checked={!form.selectedCases || form.selectedCases.includes(r?.casename)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          edit((f) => {
                            const names = mc.measurement.map((row) => row?.casename);
                            const previous = f.selectedCases ?? names;
                            f.selectedCases = names.filter((n) =>
                              n === r?.casename ? checked : previous.includes(n),
                            );
                            if (f.selectedCases.length === names.length) delete f.selectedCases;
                          });
                        }}
                      />
                      {r?.casename}
                    </label>
                  ))}
                </details>
              </>
            )}
            <JsonField
              label="Measurement metadata JSON"
              value={form.measurements}
              onChange={(v) => edit((f) => (f.measurements = v))}
            />
          </>
        )}
      </section>
      <section>
        <h2>Shared EEG configuration</h2>
        {config && (
          <>
            <Field
              label="Channel locations file"
              list="montages"
              value={typeof eeg.chanlocs === "string" ? eeg.chanlocs : ""}
              onChange={(v) => updateEeg("chanlocs", v)}
            />
            <datalist id="montages">
              {CTAP_chanlocs.filter(Boolean).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </datalist>
            {[
              ["reference", "Reference channels"],
              ["heogChannelNames", "HEOG channels"],
              ["veogChannelNames", "VEOG channels"],
            ].map(
              ([key, label]) =>
                (!eeg[key] ||
                  (Array.isArray(eeg[key]) && eeg[key].every((x) => typeof x === "string"))) && (
                  <Chips
                    key={key}
                    label={label}
                    value={eeg[key] || []}
                    onChange={(v) => updateEeg(key, v)}
                  />
                ),
            )}
          </>
        )}
        <JsonField
          label="Shared configuration JSON"
          value={form.config}
          onChange={(v) => edit((f) => (f.config = v))}
        />
      </section>
    </div>
  );
}
