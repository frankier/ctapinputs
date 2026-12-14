import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { freePosition, panToShow, placeSegment, rightOf } from "./layout";
import { CallFields } from "./Fields";
import { ClassicPreset, NodeEditor } from "rete";
import { AreaExtensions, AreaPlugin } from "rete-area-plugin";
import { ConnectionPlugin, Presets as Connections } from "rete-connection-plugin";
import { ReactPlugin, Presets } from "rete-react-plugin";

const socket = new ClassicPreset.Socket("checkpoint");
const { RefSocket } = Presets.classic;

// Rete owns node placement. A portal keeps controlled inputs in the designer's
// React tree so a keystroke and its undo history update in the same render.
function NodeMount({ data, emit }) {
  const ref = useRef(null);
  useLayoutEffect(() => data.mount(ref.current, emit), [data]);
  return <div ref={ref} />;
}

function Segment({
  pipe,
  sourceLabel,
  active,
  emit,
  select,
  settings,
  destination,
  reveal,
  editSet,
  callAction,
  addStep,
}) {
  const [collapsed, setCollapsed] = useState({});
  const root = useRef(null);
  const [settingsId, setSettingsId] = useState(null);
  function toggleSettings(id) {
    select(pipe.uid, id === pipe.uid ? undefined : id);
    setSettingsId((old) => (old === id ? null : id));
  }
  useLayoutEffect(() => {
    if (!destination) return;
    if (destination.call) setCollapsed((old) => ({ ...old, [destination.set]: false }));
    const frame = requestAnimationFrame(() => {
      const find = (parent, attr, value) =>
        [...parent.querySelectorAll("[" + attr + "]")].find(
          (el) => el.getAttribute(attr) === value,
        );
      const step = destination.set && find(root.current, "data-step", destination.set);
      const call = step && destination.call && find(step, "data-call", destination.call);
      const target =
        call?.querySelector(".graph-operation") ||
        step?.querySelector(".node-step") ||
        root.current.querySelector(".segment-settings");
      reveal(target);
    });
    return () => cancelAnimationFrame(frame);
  }, [destination]);
  const port = (side, key) => (
    <RefSocket
      name="checkpoint"
      emit={emit}
      nodeId={pipe.uid}
      side={side}
      socketKey={key}
      payload={socket}
    />
  );
  const stop = (e) => e.stopPropagation();
  return (
    <div ref={root} className={"segment" + (active ? " selected" : "")}>
      <div className="card-title">
        <strong onClick={() => select(pipe.uid)}>{pipe.pipeSegmentID || "Untitled segment"}</strong>
        <button
          className="link segment-settings"
          aria-label="Segment settings"
          aria-expanded={settingsId === pipe.uid}
          onPointerDown={stop}
          onClick={() => toggleSettings(pipe.uid)}
        >
          Settings
        </button>
      </div>
      {settingsId === pipe.uid && (
        <div className="card-settings" onPointerDown={stop} onDoubleClick={stop} onWheel={stop}>
          {settings(pipe)}
        </div>
      )}
      <div className="segment-input">
        {port("input", "input")}
        <small>Input · {sourceLabel || "Raw measurements"}</small>
      </div>
      {pipe.linearSettings.map((s) => (
        <section key={s.uid} data-step={s.uid}>
          <div className="segment-step">
            <button
              className="node-step"
              aria-expanded={!collapsed[s.uid]}
              onPointerDown={stop}
              onClick={() => {
                select(pipe.uid, s.uid);
                setCollapsed((old) => ({ ...old, [s.uid]: !old[s.uid] }));
              }}
            >
              {collapsed[s.uid] ? "▸" : "▾"} {s.stepID || "Untitled step"}{" "}
              <small>({s.funcsSettings.length})</small>
            </button>
            <button
              className="link"
              aria-label={"Settings for " + s.stepID}
              onPointerDown={stop}
              aria-expanded={settingsId === s.uid}
              onClick={() => toggleSettings(s.uid)}
            >
              Settings
            </button>
            {s.save && port("output", s.uid)}
          </div>
          {settingsId === s.uid && (
            <div className="card-settings" onPointerDown={stop} onDoubleClick={stop} onWheel={stop}>
              {settings(pipe, s)}
            </div>
          )}
          {!collapsed[s.uid] && (
            <div
              className="graph-calls"
              onPointerDown={stop}
              onDoubleClick={stop}
              onWheel={(e) => {
                if (e.target.closest("input,textarea,select,[popover]")) stop(e);
              }}
            >
              {s.funcsSettings.map((c, index) => (
                <div
                  data-call={c.fid}
                  key={c.fid}
                  className="graph-call"
                  onFocus={() => select(pipe.uid, s.uid, c.fid)}
                >
                  <div className="call-toolbar">
                    <button
                      aria-label="Move call up"
                      disabled={!index}
                      onClick={() => callAction(pipe.uid, s.uid, c.fid, -1)}
                    >
                      ↑
                    </button>
                    <button
                      aria-label="Move call down"
                      disabled={index === s.funcsSettings.length - 1}
                      onClick={() => callAction(pipe.uid, s.uid, c.fid, 1)}
                    >
                      ↓
                    </button>
                    <button onClick={() => callAction(pipe.uid, s.uid, c.fid, "duplicate")}>
                      Duplicate
                    </button>
                    <button
                      disabled={s.funcsSettings.length === 1}
                      onClick={() => callAction(pipe.uid, s.uid, c.fid, "remove")}
                    >
                      Remove
                    </button>
                  </div>
                  <CallFields
                    call={c}
                    mutate={(fn) =>
                      editSet(pipe.uid, s.uid, (row) =>
                        fn(row.funcsSettings.find((call) => call.fid === c.fid)),
                      )
                    }
                  />
                </div>
              ))}
              <button className="link" onClick={() => callAction(pipe.uid, s.uid, null, "add")}>
                + Add call
              </button>
            </div>
          )}
        </section>
      ))}
      <button className="link" onPointerDown={stop} onClick={() => addStep(pipe.uid)}>
        + Add step set
      </button>
    </div>
  );
}

export default function Graph({
  pipes,
  active,
  select,
  settings,
  destination,
  editSet,
  callAction,
  addStep,
  connect,
  disconnect,
  positions,
}) {
  const host = useRef(null),
    api = useRef(null),
    latest = useRef(null);
  const [mounts, setMounts] = useState({});
  latest.current = { connect, disconnect, pipes };
  useEffect(() => {
    const editor = new NodeEditor(),
      area = new AreaPlugin(host.current);
    const connections = new ConnectionPlugin(),
      renderer = new ReactPlugin();
    connections.addPreset(Connections.classic.setup());
    renderer.addPreset(Presets.classic.setup({ customize: { node: () => NodeMount } }));
    editor.use(area);
    area.use(connections);
    area.use(renderer);
    let disposed = false,
      queue = Promise.resolve();
    editor.addPipe((ctx) => {
      if (ctx.type === "connectioncreate" && !ctx.data.projected) {
        latest.current.connect(ctx.data.source, ctx.data.sourceOutput, ctx.data.target);
        return;
      }
      if (ctx.type === "connectionremove" && !ctx.data.removing) {
        latest.current.disconnect(ctx.data.target, ctx.data.sourceOutput);
        return;
      }
      return ctx;
    });
    function viewport() {
      const { x, y, k } = area.area.transform;
      return {
        x: -x / k,
        y: -y / k,
        width: host.current.clientWidth / k,
        height: host.current.clientHeight / k,
        padding: 32 / k,
      };
    }
    let panFrame;
    function stopPan() {
      cancelAnimationFrame(panFrame);
    }
    function showNewCard(element, card) {
      stopPan();
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.animate(
        [{ boxShadow: "0 0 0 5px #1688c280" }, { boxShadow: "0 0 0 5px transparent" }],
        { duration: 1100, easing: "ease-in" },
      );
      const delta = panToShow(card, viewport());
      if (!delta.x && !delta.y) return;
      const { x, y, k } = area.area.transform;
      let start;
      function tick(now) {
        start ??= now;
        const progress = reduced ? 1 : Math.min(1, (now - start) / 300);
        const ease = 1 - (1 - progress) ** 3;
        area.area.translate(x + delta.x * k * ease, y + delta.y * k * ease);
        if (progress < 1) panFrame = requestAnimationFrame(tick);
      }
      panFrame = requestAnimationFrame(tick);
    }
    function arrange() {
      const cards = new Map(),
        levels = new Map(),
        bottoms = new Map();
      for (const p of latest.current.pipes) {
        const level = Math.max(0, ...p.sources.map((s) => (levels.get(s.pipeId) ?? 0) + 1));
        levels.set(p.uid, level);
        const view = area.nodeViews.get(p.uid);
        if (!view) continue;
        const size = { width: view.element.offsetWidth, height: view.element.offsetHeight };
        const y = bottoms.get(level) || 24;
        let pos = positions.current[p.uid] || { x: 24 + level * 430, y };
        const added = pos.pending;
        if (added || pos.auto) {
          if (!size.width || !size.height) continue;
          const previous = [...cards.values()];
          const last = previous.at(-1);
          previous.sort((a, b) => a.y - b.y);
          if (added) {
            const parent = cards.get(p.sources[0]?.pipeId);
            const anchor = parent
              ? rightOf(parent)
              : placeSegment(size, previous, viewport(), last);
            pos = positions.current[p.uid] = { ...anchor, auto: true };
          }
          pos = freePosition(pos, size, previous);
        }
        cards.set(p.uid, { ...pos, ...size });
        if (view.position.x !== pos.x || view.position.y !== pos.y) area.translate(p.uid, pos);
        if (added) showNewCard(view.element.querySelector(".segment"), cards.get(p.uid));
        bottoms.set(level, Math.max(y, pos.y + size.height + 36));
      }
    }
    const observer = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const { target } of entries)
        area.emit({ type: "noderesized", data: { id: target.dataset.nodeId } });
      arrange();
    });
    area.addPipe((ctx) => {
      if (ctx.type === "pointerdown" || ctx.type === "zoom") stopPan();
      if (ctx.type === "nodedragged")
        positions.current[ctx.data.id] = { ...area.nodeViews.get(ctx.data.id).position };
      return ctx;
    });
    async function sync(pipes) {
      if (disposed) return;
      const edges = pipes.flatMap((p) =>
        p.sources.map((s) => ({ from: s.pipeId, set: s.setId, to: p.uid })),
      );
      for (const edge of editor.getConnections()) {
        if (!edges.some((e) => e.to === edge.target && e.set === edge.sourceOutput)) {
          edge.removing = true;
          await editor.removeConnection(edge.id);
        }
      }
      for (const node of editor.getNodes())
        if (!pipes.some((p) => p.uid === node.id)) await editor.removeNode(node.id);
      for (const p of pipes) {
        if (disposed) return;
        let node = editor.getNode(p.uid);
        const fresh = !node;
        if (fresh) {
          node = new ClassicPreset.Node(p.pipeSegmentID);
          node.id = p.uid;
          node.mount = (element, emit) => {
            if (disposed) return;
            element.dataset.nodeId = p.uid;
            observer.observe(element);
            setMounts((prev) => ({ ...prev, [p.uid]: { element, emit } }));
            return () => {
              observer.unobserve(element);
              if (!disposed)
                setMounts((prev) => {
                  const next = { ...prev };
                  delete next[p.uid];
                  return next;
                });
            };
          };
          node.addInput("input", new ClassicPreset.Input(socket, "Input", true));
        }
        for (const key of Object.keys(node.outputs))
          if (!p.linearSettings.some((s) => s.uid === key && s.save)) node.removeOutput(key);
        for (const s of p.linearSettings)
          if (s.save && !node.outputs[s.uid])
            node.addOutput(s.uid, new ClassicPreset.Output(socket, s.stepID));
        if (fresh) await editor.addNode(node);
      }
      arrange();
      for (const e of edges) {
        if (
          disposed ||
          editor.getConnections().some((c) => c.target === e.to && c.sourceOutput === e.set)
        )
          continue;
        const source = editor.getNode(e.from),
          target = editor.getNode(e.to);
        if (!source?.outputs[e.set] || !target) continue;
        const line = new ClassicPreset.Connection(source, e.set, target, "input");
        line.projected = true;
        await editor.addConnection(line);
      }
    }
    api.current = {
      sync: (...args) => {
        queue = queue.then(() => sync(...args));
      },
      reveal: async (target) => {
        stopPan();
        if (!target?.isConnected) return;
        const canvas = host.current.getBoundingClientRect();
        await area.area.zoom(Math.min(1, canvas.width / 360));
        if (!target.isConnected) return;
        const field = target.getBoundingClientRect(),
          card = target.closest(".segment").getBoundingClientRect(),
          t = area.area.transform;
        const offset =
          field.bottom - card.top < canvas.height - 48
            ? 24 + field.top - card.top
            : canvas.height / 2 - field.height / 2;
        await area.area.translate(
          t.x + canvas.left + (canvas.width - field.width) / 2 - field.left,
          t.y + canvas.top + offset - field.top,
        );
        target.focus({ preventScroll: true });
      },
      fit: () => AreaExtensions.zoomAt(area, editor.getNodes()),
    };
    return () => {
      stopPan();
      disposed = true;
      observer.disconnect();
      api.current = null;
      queue.finally(() => area.destroy());
    };
  }, [positions]);
  useEffect(() => {
    api.current?.sync(pipes);
  }, [pipes]);
  return (
    <div className="graph-wrap">
      <div className="graph" ref={host} aria-label="Pipeline branch graph" />
      {pipes.map(
        (pipe) =>
          mounts[pipe.uid] &&
          createPortal(
            <Segment
              {...{ pipe, select, settings, editSet, callAction, addStep }}
              sourceLabel={pipe.sources
                .map((ref) => {
                  const parent = pipes.find((p) => p.uid === ref.pipeId);
                  const step = parent?.linearSettings.find((s) => s.uid === ref.setId);
                  return parent?.pipeSegmentID + " / " + step?.stepID;
                })
                .join(", ")}
              destination={destination?.pipe === pipe.uid ? destination : null}
              reveal={(target) => api.current?.reveal(target)}
              active={active.pipe === pipe.uid}
              emit={mounts[pipe.uid].emit}
            />,
            mounts[pipe.uid].element,
            pipe.uid,
          ),
      )}
      <button className="fit" onClick={() => api.current?.fit()}>
        Fit graph
      </button>
    </div>
  );
}
