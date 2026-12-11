import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BaseEdge,
  ReactFlow,
  useNodesState,
  useViewport,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import ELK from "elkjs/lib/elk.bundled.js";
import { TERMS, type Term } from "../lib/types";
import { formatUnits, TERM_UNITS, termLoad, type PlanGraph, type TermLoad } from "../lib/graph";
import { catalog } from "../data";
import type { Model } from "../model";
import { CourseNode, courseData, NODE_H, NODE_W, specReqIds, type CourseNodeData } from "./CourseNode";
import { focusSubgraph, type FocusRole, type FocusTone } from "../lib/focusLayout";
import { routeLanes } from "../lib/laneRoute";
import { HelpButton } from "./HelpButton";
import { DragOver, dragClasses, useCourseDrag } from "./courseDrag";
import { useSize } from "./useSize";
import { clearOfPanel, MIN_READABLE, type Box } from "./viewLimits";

// Gaps wide enough for the Focus view's lines to run side by side: a 56px lane between columns,
// a 24px track between rows.
const COL_W = 172;
const ROW_H = 72;
const PAD = 16;
const TOP = 64;
const BAND_PAD = 12;

const elk = new ELK();

/** Order nodes within each term column. Columns are fixed by term; ELK's layered crossing
 * minimisation (with one partition per term) decides the vertical order to keep lines from crossing. */
async function elkOrder(graph: PlanGraph): Promise<Record<string, number>> {
  const ids = [...graph.nodes.keys()];
  const res = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.partitioning.activate": "true",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.spacing.nodeNode": "14",
    },
    children: ids.map((id) => ({
      id,
      width: NODE_W,
      height: NODE_H,
      layoutOptions: {
        "elk.partitioning.partition": String(
          TERMS.indexOf(graph.nodes.get(id)!.term),
        ),
      },
    })),
    edges: graph.edges
      .filter((e) => e.from !== e.to)
      .map((e, i) => ({ id: `e${i}`, sources: [e.from], targets: [e.to] })),
  });
  const y: Record<string, number> = {};
  for (const c of res.children ?? []) y[c.id] = (c.y ?? 0) + (c.x ?? 0) / 1000;
  return y;
}

/** Fallback order before ELK answers: average row of each node's prerequisites (barycentre). */
function baryOrder(graph: PlanGraph): Record<string, number> {
  const pos: Record<string, number> = {};
  for (const t of TERMS) {
    const col = [...graph.nodes.values()].filter((n) => n.term === t);
    const scored = col.map((n) => {
      const pre = graph.edges
        .filter((e) => e.to === n.id && pos[e.from] !== undefined)
        .map((e) => pos[e.from]);
      return {
        id: n.id,
        b: pre.length ? pre.reduce((a, b) => a + b, 0) / pre.length : 1e6,
      };
    });
    scored.sort((a, b) => a.b - b.b).forEach((s, i) => (pos[s.id] = i));
  }
  return pos;
}

/**
 * Order after a move or a pick within the same plan: courses that stay in their term keep their
 * rows; a course dropped into a new term goes to the row it was dropped at; anything else that is
 * new to a column (an added prerequisite, a pick, a course that followed its prerequisite) goes
 * at the bottom. Nothing else is reshuffled.
 */
function keepOrder(
  prev: PlanGraph,
  next: PlanGraph,
  order: Record<string, number>,
  drops: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of TERMS) {
    const ids = [...next.nodes.values()].filter((n) => n.term === t).map((n) => n.id);
    const moved = (id: string) => prev.nodes.get(id)?.term !== t;
    const dropped = ids.filter((id) => moved(id) && drops[id] !== undefined).sort((a, b) => drops[a] - drops[b]);
    const col = ids.filter((id) => !moved(id)).sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
    for (const id of dropped) col.splice(Math.min(drops[id], col.length), 0, id);
    col.push(...ids.filter((id) => moved(id) && drops[id] === undefined));
    col.forEach((id, i) => (out[id] = i));
  }
  return out;
}

const colX = (i: number) => PAD + i * COL_W;
/** Width of all eight term columns. */
const CONTENT_W = colX(TERMS.length - 1) + NODE_W + BAND_PAD + PAD;
const colAt = (x: number) =>
  Math.max(0, Math.min(TERMS.length - 1, Math.round((x - PAD) / COL_W)));


interface BandData extends Record<string, unknown> {
  term: Term;
  index: number;
  current: boolean;
  height: number;
}

const BandNode = memo(function BandNode({ data }: NodeProps<Node<BandData>>) {
  const drag = useContext(DragOver);
  return (
    <div
      className={`band${data.current ? " current" : ""}${dragClasses(drag, data.index)}`}
      style={{ width: NODE_W + BAND_PAD * 2, height: data.height }}
    />
  );
});

/** Header tooltip: the load, and the courses that aren't 0.5 units. */
function loadTitle(l: TermLoad): string {
  const head = `${formatUnits(l.units)} of the usual ${formatUnits(TERM_UNITS)} units`;
  if (!l.odd.length) return `${head}. Every course is 0.5 units.`;
  return `${head}. Not 0.5 units: ${l.odd.map((o) => `${o.label} (${o.units})`).join(", ")}.`;
}

/** Height of the pinned header strip, in canvas units (it scales with zoom). */
const HEAD_H = 52;

/**
 * Term headers pinned to the top of the graph: they follow the canvas sideways and with zoom, but
 * not when it scrolls down, so the term and its course count stay in view.
 */
function TermHeaders({ loads, current }: { loads: Record<Term, TermLoad>; current: Term }) {
  const { x, zoom } = useViewport();
  const drag = useContext(DragOver);
  return (
    <div className="term-heads" style={{ height: HEAD_H * zoom }}>
      <div style={{ transform: `translateX(${x}px) scale(${zoom})`, transformOrigin: "0 0" }}>
        {TERMS.map((t, i) => {
          const cls = `band-head${t === current ? " current" : ""}${dragClasses(drag, i)}`;
          return (
            <div
              key={t}
              className={cls}
              data-term={t}
              style={{ left: colX(i) - BAND_PAD, width: NODE_W + BAND_PAD * 2, height: HEAD_H }}
            >
              <strong className="display">{t}</strong>
              <span
                className={loads[t].units > TERM_UNITS ? "load over-limit" : "load"}
                title={loadTitle(loads[t])}
              >
                {formatUnits(loads[t].units)} units · {loads[t].courses} course{loads[t].courses === 1 ? "" : "s"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const nodeTypes = { course: CourseNode, band: BandNode };

const STROKE: Record<FocusTone, string> = { anc: "#C2410C", desc: "#1D4ED8", coreq: "#CA8A04" };

interface LaneData extends Record<string, unknown> {
  d: string;
}
/** A Focus view line, already routed between the boxes (see laneRoute). */
const LaneEdge = memo(function LaneEdge({ id, data, style }: EdgeProps<Edge<LaneData>>) {
  return <BaseEdge id={id} path={data?.d ?? ""} style={style} interactionWidth={0} />;
});
const edgeTypes = { lane: LaneEdge };

/**
 * The board's view: zoom fixed at the width that fits all eight terms (at most 1, at least
 * MIN_READABLE), and panning only within the board, so nothing can be pushed off screen. On a
 * screen wide enough the extent is narrower than the view and React Flow keeps the board centred;
 * the extent is at least a screen tall, so a short board stays at the top and can't move.
 */
export function boardView(size: { w: number; h: number }, bandH: number) {
  const w = size.w || CONTENT_W;
  const h = size.h || bandH;
  const zoom = Math.max(MIN_READABLE, Math.min(1, w / CONTENT_W));
  return {
    zoom,
    extent: [
      [0, 0],
      [CONTENT_W, Math.max(bandH, h / zoom)],
    ] as [[number, number], [number, number]],
    /** Where the view starts: top-left, or centred when the board is narrower than the screen. */
    start: { x: Math.max(0, (w - CONTENT_W * zoom) / 2), y: 0, zoom },
  };
}

/** The side panel's box, relative to the board, while it is open (null otherwise). */
function useSidePanelRect(
  wrap: React.RefObject<HTMLDivElement | null>,
  openFor: string | null,
  size: { w: number; h: number },
): Box | null {
  const [rect, setRect] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const el = openFor ? document.querySelector<HTMLElement>("aside.side") : null;
    if (!el || !wrap.current) {
      setRect(null);
      return;
    }
    const measure = () => {
      const p = el.getBoundingClientRect();
      const w = wrap.current!.getBoundingClientRect();
      const next = { x0: p.left - w.left, y0: p.top - w.top, x1: p.right - w.left, y1: p.bottom - w.top };
      setRect((r) =>
        r && Math.abs(r.x0 - next.x0) < 1 && Math.abs(r.y0 - next.y0) < 1 && Math.abs(r.x1 - next.x1) < 1 && Math.abs(r.y1 - next.y1) < 1
          ? r
          : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [wrap, openFor, size.w, size.h]);
  return rect;
}

interface Props {
  model: Model;
  current: Term;
  /** Changes when the user resets their choices: the order is then worked out afresh. */
  resetKey: number;
  onSelect: (id: string) => void;
  /** Move a course to a term, or swap it with another course. */
  onMove: (id: string, term: Term, swapWith?: string) => void;
  /** Leave the Focus view. */
  onClose: () => void;
}

export function GraphView({ model, current, resetKey, onSelect, onMove, onClose }: Props) {
  const { graph, selection } = model;
  const planId = model.plan.id;
  const [order, setOrder] = useState<Record<string, number>>(() =>
    baryOrder(graph),
  );
  /** Row each course was dropped at, for the next graph (cleared once used). */
  const drops = useRef<Record<string, number>>({});

  // A new program or specialization, or a reset, gets a fresh order; a move or pick in the same
  // plan keeps every row it can (see keepOrder). Done during render so no frame shows a stale
  // order.
  const [seen, setSeen] = useState({ graph, planId, resetKey });
  if (seen.graph !== graph || seen.resetKey !== resetKey) {
    const fresh = seen.planId !== planId || seen.resetKey !== resetKey;
    setOrder(fresh ? baryOrder(graph) : keepOrder(seen.graph, graph, order, drops.current));
    setSeen({ graph, planId, resetKey });
  }
  // Drop rows are used once, by the layout that follows the drop. Cleared after the render, not
  // during it: React may run a render twice.
  useEffect(() => {
    drops.current = {};
  }, [graph]);

  // ELK's crossing-minimised order, once per plan and after a reset. It is dropped if the
  // student already changed something, so it never reshuffles the board after a drop.
  const graphRef = useRef(graph);
  graphRef.current = graph;
  useEffect(() => {
    let live = true;
    const asked = graphRef.current;
    elkOrder(asked)
      .then((o) => live && graphRef.current === asked && setOrder(o))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [planId, resetKey]);

  // The Focus view, on the board itself: the selected course, what it needs, what it leads to and
  // its corequisites stay lit; everything else fades.
  const focus = useMemo(() => {
    if (!selection || !graph.nodes.has(selection.id)) return null;
    const sub = focusSubgraph(graph, selection.id, selection.anc, selection.desc);
    return { ...sub, roles: new Map<string, FocusRole>(sub.nodes.map((n) => [n.id, n.role])) };
  }, [selection, graph]);

  const { nodes, edges, load, bandH, focusBox } = useMemo(() => {
    const rows: Record<string, number> = {};
    let maxRows = 0;
    for (const t of TERMS) {
      const col = [...graph.nodes.values()].filter((n) => n.term === t);
      col.sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0));
      col.forEach((n, i) => (rows[n.id] = i));
      maxRows = Math.max(maxRows, col.length);
    }
    const colOf = (id: string) => TERMS.indexOf(graph.nodes.get(id)!.term);
    const specReqs = specReqIds(model);
    const load = termLoad(graph, catalog);
    // One spare row so there is always room to drop into a column.
    const bandH = TOP + (maxRows + 1) * ROW_H;
    const nodes: Node[] = [
      ...TERMS.map((t, i): Node<BandData> => ({
        id: `band:${t}`,
        type: "band",
        position: { x: colX(i) - BAND_PAD, y: 0 },
        data: {
          term: t,
          index: i,
          current: t === current,
          height: bandH,
        },
        draggable: false,
        selectable: false,
        focusable: false,
        zIndex: -1,
        style: { pointerEvents: "none" },
      })),
      ...[...graph.nodes.values()].map((n): Node<CourseNodeData> => ({
        id: n.id,
        type: "course",
        position: {
          x: colX(TERMS.indexOf(n.term)),
          y: TOP + rows[n.id] * ROW_H,
        },
        data: focus
          ? courseData(n, model, specReqs, focus.roles.get(n.id) ?? "dim", focus.roles.has(n.id))
          : courseData(n, model, specReqs, "none"),
        draggable: true,
        selectable: false,
      })),
    ];
    // Lines only for the focused tree, each routed in its own lane between the boxes.
    let edges: Edge[] = [];
    if (focus) {
      const routed = routeLanes(
        focus.nodes.map((n) => ({ id: n.id, col: colOf(n.id), row: rows[n.id] })),
        focus.edges.map((e, i) => ({ id: `${selection!.id}:${i}`, from: e.from, to: e.to })),
        {
          colLeft: colX,
          rowTop: (r) => TOP + r * ROW_H,
          nodeW: NODE_W,
          nodeH: NODE_H,
          colPitch: COL_W,
          rowPitch: ROW_H,
        },
      );
      const byId = new Map(routed.map((r) => [r.id, r]));
      edges = focus.edges.flatMap((e, i): Edge<LaneData>[] => {
        const id = `${selection!.id}:${i}`;
        const r = byId.get(id);
        if (!r) return [];
        return [
          {
            id,
            type: "lane",
            source: e.from,
            target: e.to,
            data: { d: r.d },
            zIndex: 0,
            className: `lane-edge tone-${e.tone}`,
            style: {
              stroke: STROKE[e.tone],
              strokeWidth: 2.25,
              strokeDasharray: e.tone === "coreq" ? "1 5" : undefined,
              strokeLinecap: e.tone === "coreq" ? "round" : undefined,
            },
            ariaLabel: `${e.from} ${e.kind === "coreq" ? "is a corequisite of" : "is a prerequisite of"} ${e.to}`,
          },
        ];
      });
    }
    // The focused tree's extent on the board, so the view can keep it clear of the side panel.
    let focusBox: Box | null = null;
    if (focus) {
      const xs = focus.nodes.map((n) => colX(colOf(n.id)));
      const ys = focus.nodes.map((n) => TOP + rows[n.id] * ROW_H);
      focusBox = {
        x0: Math.min(...xs),
        y0: Math.min(...ys),
        x1: Math.max(...xs) + NODE_W,
        y1: Math.max(...ys) + NODE_H,
      };
    }
    return { nodes, edges, load, bandH, focusBox };
  }, [graph, order, model, current, focus, selection]);

  // Esc leaves the Focus view (the help box, when open, takes Esc first).
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, onClose]);

  // React Flow moves the dragged node in this local copy; every drop snaps back to the layout
  // computed from the plan, which then reflects the move if it was allowed.
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>(nodes);
  useEffect(() => setRfNodes(nodes), [nodes, setRfNodes]);

  // The view is fixed in zoom and kept on the board (see boardView); it is placed again when the
  // screen changes size or a new plan opens.
  const wrap = useRef<HTMLDivElement>(null);
  const size = useSize(wrap);
  const panel = useSidePanelRect(wrap, selection?.id ?? null, size);
  const view = clearOfPanel(boardView(size, bandH), focusBox, panel, size, CONTENT_W);
  const rf = useRef<ReactFlowInstance | null>(null);
  const onInit = useCallback((inst: ReactFlowInstance) => {
    rf.current = inst;
    const w = wrap.current?.clientWidth ?? 0;
    const h = wrap.current?.clientHeight ?? 0;
    inst.setViewport(boardView({ w, h }, 0).start);
  }, []);
  const startKey = `${view.start.x.toFixed(1)}:${view.start.y.toFixed(1)}:${view.start.zoom.toFixed(4)}`;
  const lastStart = useRef(startKey);
  useEffect(() => {
    if (!size.w) return;
    // A new screen size jumps; making room for the side panel (or giving it back) glides.
    const glide = lastStart.current !== startKey && rf.current !== null;
    lastStart.current = startKey;
    rf.current?.setViewport(view.start, glide ? { duration: 220 } : undefined);
    // Only when the target view changes; view.start follows from startKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h, startKey]);

  const snapBack = useCallback(() => setRfNodes(nodes), [nodes, setRfNodes]);
  const rowOf = (y: number) => Math.max(0, Math.round((y - TOP) / ROW_H));
  const { drag, onNodeDrag, onNodeDragStop } = useCourseDrag({
    model,
    nodes,
    columnAt: colAt,
    onMove,
    snapBack,
    // Remember where it was dropped, so the new layout puts it there and leaves the rest alone.
    // In a swap the two courses take each other's row.
    onDrop: useCallback(
      (id: string, d: { swapWith?: string; target?: { y: number } }, at: { y: number }) => {
        const home = nodes.find((n) => n.id === id);
        drops.current =
          d.swapWith && d.target
            ? { [id]: rowOf(d.target.y), [d.swapWith]: rowOf(home?.position.y ?? TOP) }
            : { [id]: rowOf(at.y) };
      },
      [nodes],
    ),
  });

  return (
    <DragOver.Provider value={drag}>
      <div
        ref={wrap}
        className={`graph-fill${focus ? " focused" : ""}`}
      >
        <ReactFlow
          key={model.plan.id}
          nodes={rfNodes}
          edges={edges}
          proOptions={{ hideAttribution: true }}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={() => (drops.current = {})}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          // A click handler also keeps pointer events on nodes; the button's click bubbles up here.
          onNodeClick={(_e, n) => n.type === "course" && onSelect(n.id)}
          onPaneClick={() => focus && onClose()}
          nodeDragThreshold={4}
          onInit={onInit}
          minZoom={view.zoom}
          maxZoom={view.zoom}
          translateExtent={view.extent}
          zoomOnPinch={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnScroll
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
        >
          <TermHeaders loads={load} current={current} />
        </ReactFlow>
        <HelpButton
          specTitle={model.plan.specialization !== "none" ? model.plan.specializationTitle : null}
        />
      </div>
    </DragOver.Provider>
  );
}
