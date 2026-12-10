import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ReactFlow,
  Controls,
  Handle,
  Panel,
  Position,
  useNodesState,
  useViewport,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import ELK from "elkjs/lib/elk.bundled.js";
import { TERMS, type Term } from "../lib/types";
import { TERM_LIMIT, termLoad, type PlanGraph } from "../lib/graph";
import type { Model, Role } from "../model";

const NODE_W = 116;
const NODE_H = 48;
const COL_W = 156;
const ROW_H = 62;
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

/** While dragging: the term column the course is over, and the first column it may go to. */
const DragOver = createContext<{ over: number; first: number } | null>(null);

interface CourseNodeData extends Record<string, unknown> {
  label: string;
  sub: string;
  role: Role;
  status: string;
  slot: boolean;
  /** A specialization elective: the slot itself, or a course picked into one. */
  spec: boolean;
  added: boolean;
  picked: boolean;
  moved: boolean;
  id: string;
}

const CourseNode = memo(function CourseNode({
  data,
}: NodeProps<Node<CourseNodeData>>) {
  const cls = [
    "gnode",
    `role-${data.role}`,
    data.status,
    data.slot && "slot",
    data.spec && "spec",
    data.added && "added",
    data.picked && "picked",
    data.moved && "moved",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle
        id="top-in"
        type="target"
        position={Position.Top}
        isConnectable={false}
      />
      <Handle
        id="bottom-in"
        type="target"
        position={Position.Bottom}
        isConnectable={false}
      />
      <button
        type="button"
        className={cls}
        title={`${data.label} · ${data.sub}`}
        aria-pressed={data.role === "sel"}
      >
        {data.label}
        <small>{data.sub}</small>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
      <Handle
        id="top-out"
        type="source"
        position={Position.Top}
        isConnectable={false}
      />
      <Handle
        id="bottom-out"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
      />
    </>
  );
});

interface BandData extends Record<string, unknown> {
  term: Term;
  index: number;
  current: boolean;
  load: number;
  height: number;
}

const BandNode = memo(function BandNode({ data }: NodeProps<Node<BandData>>) {
  const drag = useContext(DragOver);
  const over = drag?.over === data.index;
  const blocked = !!drag && data.index < drag.first;
  const full = data.load >= TERM_LIMIT;
  return (
    <div
      className={`band${data.current ? " current" : ""}${over ? " over" : ""}${over && (full || blocked) ? " full" : ""}${blocked ? " blocked" : ""}`}
      style={{ width: NODE_W + BAND_PAD * 2, height: data.height }}
    />
  );
});

/** Height of the pinned header strip, in canvas units (it scales with zoom). */
const HEAD_H = 52;

/**
 * Term headers pinned to the top of the graph: they follow the canvas sideways and with zoom, but
 * not when it scrolls down, so the term and its course count stay in view.
 */
function TermHeaders({ loads, current }: { loads: Record<Term, number>; current: Term }) {
  const { x, zoom } = useViewport();
  const drag = useContext(DragOver);
  return (
    <div className="term-heads" style={{ height: HEAD_H * zoom }}>
      <div style={{ transform: `translateX(${x}px) scale(${zoom})`, transformOrigin: "0 0" }}>
        {TERMS.map((t, i) => {
          const over = drag?.over === i;
          const blocked = !!drag && i < drag.first;
          const full = loads[t] >= TERM_LIMIT;
          const cls = [
            "band-head",
            t === current && "current",
            over && "over",
            over && (full || blocked) && "full",
            blocked && "blocked",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={t}
              className={cls}
              data-term={t}
              style={{ left: colX(i) - BAND_PAD, width: NODE_W + BAND_PAD * 2, height: HEAD_H }}
            >
              <strong className="display">{t}</strong>
              <span
                className={loads[t] > TERM_LIMIT ? "load over-limit" : "load"}
                title="Courses this term (labs don't count)"
              >
                {loads[t]}/{TERM_LIMIT} courses
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const nodeTypes = { course: CourseNode, band: BandNode };

interface Props {
  model: Model;
  current: Term;
  /** Changes when the user resets their choices: the order is then worked out afresh. */
  resetKey: number;
  onSelect: (id: string) => void;
  /** Move a course to a term, or swap it with another course. */
  onMove: (id: string, term: Term, swapWith?: string) => void;
}

export function GraphView({ model, current, resetKey, onSelect, onMove }: Props) {
  const { graph, selection } = model;
  const planId = model.plan.id;
  const [order, setOrder] = useState<Record<string, number>>(() =>
    baryOrder(graph),
  );
  const [drag, setDrag] = useState<{ over: number; first: number } | null>(null);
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

  const { nodes, edges, load } = useMemo(() => {
    const rows: Record<string, number> = {};
    let maxRows = 0;
    for (const t of TERMS) {
      const col = [...graph.nodes.values()].filter((n) => n.term === t);
      col.sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0));
      col.forEach((n, i) => (rows[n.id] = i));
      maxRows = Math.max(maxRows, col.length);
    }
    // Pools of the plan's specialization: their slots, and the courses picked into them, get
    // the specialization colour.
    const specReqs = new Set(
      model.plan.requirements
        .filter((r) => r.kind === "pool" && r.electiveGroup === "specialization")
        .map((r) => r.id),
    );
    const load = termLoad(graph);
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
          load: load[t],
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
        data: {
          id: n.id,
          label:
            n.kind === "slot"
              ? n.slot!.count > 1
                ? `${n.title.split(" or ")[0]} (${n.slot!.index + 1}/${n.slot!.count})`
                : n.title.split(",")[0]
              : n.choice
                ? `${n.code} ▾`
                : n.code!,
          sub: n.kind === "slot" ? "choose 1" : n.title,
          role: model.role(n.id),
          status: model.status(n.id),
          slot: n.kind === "slot",
          spec: specReqs.has((n.slot ?? n.fills)?.reqId ?? ""),
          added: n.origin === "prereq",
          picked: !!n.fills,
          moved: !!n.moved,
        },
        draggable: true,
        selectable: false,
      })),
    ];
    const sel = selection?.id;
    const anc = selection?.anc ?? new Set<string>();
    const desc = selection?.desc ?? new Set<string>();
    // Lines stay hidden until a course is clicked; then only its chain shows: what to take
    // first (orange) and what it unlocks (blue).
    const edges: Edge[] = graph.edges.flatMap((e, i): Edge[] => {
      const toAnc = sel && (e.to === sel || anc.has(e.to)) && anc.has(e.from);
      const toDesc =
        sel && (e.from === sel || desc.has(e.from)) && desc.has(e.to);
      if (!toAnc && !toDesc) return [];
      const stroke = toAnc ? "#C2410C" : "#1D4ED8";
      // Same-term links (corequisites, or prerequisites taken together with consent) run
      // vertically inside the column instead of looping around it.
      const a = graph.nodes.get(e.from)!;
      const b = graph.nodes.get(e.to)!;
      const sameTerm = a.term === b.term;
      const down = sameTerm && rows[e.from] < rows[e.to];
      return [{
        id: `e${i}`,
        source: e.from,
        target: e.to,
        sourceHandle: sameTerm ? (down ? "bottom-out" : "top-out") : undefined,
        targetHandle: sameTerm ? (down ? "top-in" : "bottom-in") : undefined,
        type: sameTerm ? "straight" : "default",
        zIndex: 0,
        style: {
          stroke,
          strokeWidth: 2.5,
          strokeDasharray: e.kind === "coreq" ? "5 4" : undefined,
        },
        ariaLabel: `${e.from} ${e.kind === "coreq" ? "is a corequisite of" : "is a prerequisite of"} ${e.to}`,
      }];
    });
    return { nodes, edges, load };
  }, [graph, order, model, selection, current]);

  // React Flow moves the dragged node in this local copy; every drop snaps back to the layout
  // computed from the plan, which then reflects the move if it was allowed.
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>(nodes);
  useEffect(() => setRfNodes(nodes), [nodes, setRfNodes]);

  // Start at the top-left (1A), zoomed to fit the width where that stays readable; on a phone the
  // graph opens at a readable size and pans sideways.
  const wrap = useRef<HTMLDivElement>(null);
  const onInit = useCallback((rf: ReactFlowInstance) => {
    const w = wrap.current?.clientWidth ?? CONTENT_W;
    const zoom = Math.max(0.6, Math.min(1, w / CONTENT_W));
    const x = CONTENT_W * zoom < w ? (w - CONTENT_W * zoom) / 2 : 0;
    rf.setViewport({ x, y: 4, zoom });
  }, []);

  const onNodeDrag = useCallback(
    (_e: unknown, node: Node) => {
      const e = model.earliest(node.id);
      const first = e ? TERMS.indexOf(e.term) : 0;
      const over = colAt(node.position.x);
      setDrag((d) => (d && d.over === over && d.first === first ? d : { over, first }));
    },
    [model],
  );

  const onNodeDragStop = useCallback(
    (_e: unknown, node: Node) => {
      setDrag(null);
      const term = TERMS[colAt(node.position.x)];
      const cx = node.position.x + NODE_W / 2;
      const cy = node.position.y + NODE_H / 2;
      // Dropped onto another course: swap the two.
      const target = nodes.find(
        (n) =>
          n.type === "course" &&
          n.id !== node.id &&
          cx >= n.position.x &&
          cx <= n.position.x + NODE_W &&
          cy >= n.position.y &&
          cy <= n.position.y + NODE_H,
      );
      setRfNodes(nodes);
      const from = graph.nodes.get(node.id)?.term;
      const swapWith =
        target && graph.nodes.get(target.id)?.term !== from
          ? target.id
          : undefined;
      // Remember where it was dropped, so the new layout puts it there and leaves the rest alone.
      // In a swap the two courses take each other's row.
      const rowOf = (y: number) => Math.max(0, Math.round((y - TOP) / ROW_H));
      const home = nodes.find((n) => n.id === node.id);
      drops.current = swapWith
        ? { [node.id]: rowOf(target!.position.y), [swapWith]: rowOf(home?.position.y ?? TOP) }
        : { [node.id]: rowOf(node.position.y) };
      if (swapWith || term !== from)
        onMove(
          node.id,
          swapWith ? graph.nodes.get(swapWith)!.term : term,
          swapWith,
        );
    },
    [nodes, graph, onMove, setRfNodes],
  );

  return (
    <DragOver.Provider value={drag}>
      <div ref={wrap} className="graph-fill">
        <ReactFlow
          key={model.plan.id}
          nodes={rfNodes}
          proOptions={{ hideAttribution: true }}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={() => (drops.current = {})}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          // A click handler also keeps pointer events on nodes; the button's click bubbles up here.
          onNodeClick={(_e, n) => n.type === "course" && onSelect(n.id)}
          nodeDragThreshold={4}
          onInit={onInit}
          minZoom={0.3}
          maxZoom={1.6}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnScroll
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
        >
          <Panel position="bottom-left" className="legend-panel">
            <span>
              <i className="swatch anc" />
              Take first
            </span>
            <span>
              <i className="swatch desc" />
              Unlocks
            </span>
            <span>
              <i className="swatch slot" />
              Choose 1
            </span>
            {model.plan.specialization !== "none" && (
              <span>
                <i className="swatch spec" />
                {model.plan.specializationTitle} elective
              </span>
            )}
            <span>
              <i className="swatch coreq" />
              Coreq
            </span>
            <span className="hint">
              Click a course to see its lines · drag to another term · drop on a course to swap
            </span>
          </Panel>
          <TermHeaders loads={load} current={current} />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>
    </DragOver.Provider>
  );
}
