import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronsLeft } from "lucide-react";
import { IconButton } from "./IconButton";
import { operationLabel } from "./design";

export default function Outline({ pipes, focus, navigate, open, onClose, returnRequest }) {
  const [collapsed, setCollapsed] = useState({});
  const panel = useRef(null),
    restored = useRef(returnRequest);
  useEffect(() => {
    setCollapsed((old) => ({ ...old, [focus.pipe]: false, [focus.set]: false }));
  }, [focus, returnRequest]);
  useLayoutEffect(() => {
    if (open && returnRequest !== restored.current) {
      if ((focus.call && collapsed[focus.set]) || (focus.set && collapsed[focus.pipe])) return;
      restored.current = returnRequest;
      const current =
        panel.current.querySelector("[aria-current=true]") || panel.current.querySelector("button");
      current?.focus();
    }
  }, [open, returnRequest, collapsed]);
  function row(id, label, path, children) {
    const current = path.pipe === focus.pipe && path.set === focus.set && path.call === focus.call;
    return (
      <li key={id}>
        <div className="outline-row">
          {children && (
            <IconButton
              icon={collapsed[id] ? ChevronRight : ChevronDown}
              label={(collapsed[id] ? "Expand " : "Collapse ") + label}
              aria-expanded={!collapsed[id]}
              onClick={() => setCollapsed((old) => ({ ...old, [id]: !old[id] }))}
            />
          )}
          <button aria-current={current} onClick={() => navigate(path)}>
            {label}
          </button>
        </div>
        {children && !collapsed[id] && <ul>{children}</ul>}
      </li>
    );
  }
  return (
    <aside
      id="editor-outline"
      ref={panel}
      hidden={!open}
      className="outline"
      aria-label="Outline"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="section-title">
        Outline
        <IconButton icon={ChevronsLeft} label="Close Outline" onClick={onClose} />
      </div>
      <ul>
        {pipes.map((p) =>
          row(
            p.uid,
            p.pipeSegmentID || "Untitled segment",
            { pipe: p.uid },
            p.linearSettings.map((s) =>
              row(
                s.uid,
                s.stepID || "Untitled step",
                { pipe: p.uid, set: s.uid },
                s.funcsSettings.map((c, i) =>
                  row(c.fid, i + 1 + ". " + (operationLabel(c.funcName) || "Choose operation"), {
                    pipe: p.uid,
                    set: s.uid,
                    call: c.fid,
                  }),
                ),
              ),
            ),
          ),
        )}
      </ul>
    </aside>
  );
}
