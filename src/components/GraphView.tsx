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
  BaseEdge,
  getBezierPath,
  Handle,
  Panel,
  Position,
  useNodesState,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { TERMS, type Term } from "../lib/types";
import { TERM_LIMIT, termLoad } from "../lib/graph";
import type { Model, Role } from "../model";

import {
  NODE_H,
  NODE_W,
  colAt,
  elkLayout,
  gridLayout,
  roundedPath,
  type Layout,
  type Pt,
} from "./graphLayout";

interface RoutedData extends Record<string, unknown> {
  points?: Pt[];
  /** Top-left of the source and target boxes in the layout the points belong to. */
  from?: Pt;
  to?: Pt;
}

/** A line along its routed points; while a box is being dragged away, a plain curve instead. */
const RoutedEdge = memo(function RoutedEdge(props: EdgeProps<Edge<RoutedData>>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, markerEnd } = props;
  const pts = data?.points;
  // Draw the route only while both boxes are where the layout put them (not mid-drag). ELK may
  // run a line in either direction (it reverses one line of a loop), so compare boxes, not ends.
  const at = (p: Pt | undefined, x: number, y: number) =>
    !!p && Math.abs(p.x + NODE_W - x) < 8 && Math.abs(p.y + NODE_H / 2 - y) < 8;
  const fits = !!pts && at(data?.from, sourceX, sourceY) && at(data?.to, targetX + NODE_W, targetY);
  const path = fits
    ? roundedPath(pts!)
    : getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })[0];
  return <BaseEdge id={props.id} path={path} style={style} markerEnd={markerEnd} />;
});

const edgeTypes = { routed: RoutedEdge };

/** While dragging: the term column the course is over, and the first column it may go to. */
const DragOver = createContext<{ over: number; first: number } | null>(null);

interface CourseNodeData extends Record<string, unknown> {
  label: string;
  sub: string;
  role: Role;
  status: string;
  slot: boolean;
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
  width: number;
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
      style={{ width: data.width, height: data.height }}
    >
      <div className="band-head">
        <strong className="display">{data.term}</strong>
        <span
          className={data.load > TERM_LIMIT ? "load over-limit" : "load"}
          title="Courses this term (labs don't count)"
        >
          {data.load}/{TERM_LIMIT}
        </span>
      </div>
    </div>
  );
});

const nodeTypes = { course: CourseNode, band: BandNode };

interface Props {
  model: Model;
  current: Term;
  onSelect: (id: string) => void;
  /** Move a course to a term, or swap it with another course. */
  onMove: (id: string, term: Term, swapWith?: string) => void;
}

export function GraphView({ model, current, onSelect, onMove }: Props) {
  const { graph, selection } = model;
  const [layout, setLayout] = useState<Layout>(() => gridLayout(graph));
  const [drag, setDrag] = useState<{ over: number; first: number } | null>(null);

  useEffect(() => {
    let live = true;
    setLayout(gridLayout(graph));
    elkLayout(graph)
      .then((l) => live && setLayout(l))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [graph]);

  const { nodes, edges } = useMemo(() => {
    const load = termLoad(graph);
    const bandH = layout.height;
    const nodes: Node[] = [
      ...TERMS.map((t, i): Node<BandData> => ({
        id: `band:${t}`,
        type: "band",
        position: { x: layout.bands[i].x, y: 0 },
        data: {
          term: t,
          index: i,
          current: t === current,
          load: load[t],
          width: layout.bands[i].w,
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
        position: layout.pos[n.id] ?? { x: 0, y: 0 },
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
    const edges: Edge[] = graph.edges.map((e, i) => {
      const toAnc = sel && (e.to === sel || anc.has(e.to)) && anc.has(e.from);
      const toDesc =
        sel && (e.from === sel || desc.has(e.from)) && desc.has(e.to);
      const stroke = toAnc ? "#C2410C" : toDesc ? "#1D4ED8" : "#B9B9B1";
      return {
        id: `e${i}`,
        source: e.from,
        target: e.to,
        type: "routed",
        data: { points: layout.routes[i], from: layout.pos[e.from], to: layout.pos[e.to] },
        zIndex: toAnc || toDesc ? 2 : 0,
        style: {
          stroke,
          strokeWidth: toAnc || toDesc ? 2.5 : 1.5,
          strokeDasharray: e.kind === "coreq" ? "5 4" : undefined,
          opacity: sel && !toAnc && !toDesc ? 0.25 : 1,
        },
        ariaLabel: `${e.from} ${e.kind === "coreq" ? "is a corequisite of" : "is a prerequisite of"} ${e.to}`,
      };
    });
    return { nodes, edges };
  }, [graph, layout, model, selection, current]);

  // React Flow moves the dragged node in this local copy; every drop snaps back to the layout
  // computed from the plan, which then reflects the move if it was allowed.
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>(nodes);
  useEffect(() => setRfNodes(nodes), [nodes, setRfNodes]);

  // Start at the top-left (1A), zoomed to fit the width where that stays readable; on a phone the
  // graph opens at a readable size and pans sideways.
  const wrap = useRef<HTMLDivElement>(null);
  const rf = useRef<ReactFlowInstance | null>(null);
  const fitted = useRef<string | null>(null);
  const fit = useCallback(() => {
    if (!rf.current) return;
    const cw = layout.width;
    const w = wrap.current?.clientWidth ?? cw;
    const zoom = Math.max(0.6, Math.min(1, w / cw));
    const x = cw * zoom < w ? (w - cw * zoom) / 2 : 0;
    rf.current.setViewport({ x, y: 4, zoom });
  }, [layout.width]);
  const onInit = useCallback(
    (inst: ReactFlowInstance) => {
      rf.current = inst;
      fit();
    },
    [fit],
  );
  // Fit again once per program when the routed layout (usually wider) arrives; later layouts
  // after a move keep the user's pan and zoom.
  useEffect(() => {
    if (!layout.routed || fitted.current === model.plan.id) return;
    fitted.current = model.plan.id;
    fit();
  }, [layout, model.plan.id, fit]);

  const onNodeDrag = useCallback(
    (_e: unknown, node: Node) => {
      const e = model.earliest(node.id);
      const first = e ? TERMS.indexOf(e.term) : 0;
      const over = colAt(layout, node.position.x);
      setDrag((d) => (d && d.over === over && d.first === first ? d : { over, first }));
    },
    [model],
  );

  const onNodeDragStop = useCallback(
    (_e: unknown, node: Node) => {
      setDrag(null);
      const term = TERMS[colAt(layout, node.position.x)];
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
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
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
            <span>
              <i className="swatch coreq" />
              Coreq
            </span>
            <span className="hint">
              Drag a course to another term · drop on a course to swap
            </span>
          </Panel>
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>
    </DragOver.Provider>
  );
}
