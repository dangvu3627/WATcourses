import { memo, useEffect, useMemo } from "react";
import {
  BaseEdge,
  Controls,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import type { Term } from "../lib/types";
import { focusLayout, focusSubgraph, type FocusTone } from "../lib/focusLayout";
import type { Model } from "../model";
import { CourseNode, courseData, NODE_W, specReqIds } from "./CourseNode";

const STROKE: Record<FocusTone, string> = { anc: "#C2410C", desc: "#1D4ED8", coreq: "#CA8A04" };
/** Card padding around the tree, and the height of its term labels. */
const PAD_X = 22;
const PAD_Y = 18;
const HEAD = 34;
const BAND = 10;

interface CardData extends Record<string, unknown> {
  width: number;
  height: number;
  heads: { term: Term; x: number; current: boolean }[];
}

/** White card behind the tree, with a faint band and a label for each term it spans. */
const FocusCard = memo(function FocusCard({ data }: NodeProps<Node<CardData>>) {
  return (
    <div className="focus-card" style={{ width: data.width, height: data.height }}>
      {data.heads.map((h) => (
        <div
          key={h.term}
          className={`focus-band${h.current ? " current" : ""}`}
          style={{ left: h.x - BAND, width: NODE_W + BAND * 2 }}
        >
          <strong className="display">{h.term}</strong>
        </div>
      ))}
    </div>
  );
});

interface RouteData extends Record<string, unknown> {
  mode: "curve" | "vertical" | "arc";
  /** Free lanes the line crosses: centre of each, left edge x. */
  lanes: { x: number; y: number }[];
}

/**
 * The board's line style: a smooth curve between neighbouring terms (control points halfway, as
 * React Flow's default edge), straight across the empty lane of any term it skips; a short vertical
 * line between neighbours in one term, and a small loop on the right when they are further apart.
 */
const RouteEdge = memo(function RouteEdge({ id, sourceX, sourceY, targetX, targetY, data, style }: EdgeProps<Edge<RouteData>>) {
  let d: string;
  if (data?.mode === "vertical") d = `M${sourceX},${sourceY} L${targetX},${targetY}`;
  else if (data?.mode === "arc") {
    const b = 36;
    d = `M${sourceX},${sourceY} C${sourceX + b},${sourceY} ${targetX + b},${targetY} ${targetX},${targetY}`;
  } else {
    const curve = (x1: number, y1: number, x2: number, y2: number) => {
      const h = (x2 - x1) / 2;
      return ` C${x1 + h},${y1} ${x2 - h},${y2} ${x2},${y2}`;
    };
    d = `M${sourceX},${sourceY}`;
    let x = sourceX;
    let y = sourceY;
    for (const l of data?.lanes ?? []) {
      d += curve(x, y, l.x, l.y) + ` L${l.x + NODE_W},${l.y}`;
      x = l.x + NODE_W;
      y = l.y;
    }
    d += curve(x, y, targetX, targetY);
  }
  return <BaseEdge id={id} path={d} style={style} />;
});

const nodeTypes = { course: CourseNode, focusCard: FocusCard };
const edgeTypes = { route: RouteEdge };

interface Props {
  model: Model;
  current: Term;
  /** Row of each course on the board, so the tree starts from a familiar order. */
  rank: (id: string) => number;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/**
 * The selected course's tree on its own layer above the shaded board: prerequisites (orange),
 * what it leads to (blue) and corequisites (yellow, dotted), laid out so nothing overlaps.
 */
export function FocusTree({ model, current, rank, onSelect, onClose }: Props) {
  const sel = model.selection!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { nodes, edges } = useMemo(() => {
    const g = sel.traceGraph;
    const sub = focusSubgraph(g, sel.id, sel.anc, sel.desc);
    const ordered = [...sub.nodes].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
    const lay = focusLayout(ordered, sub.edges);
    const specReqs = specReqIds(model);
    const nodes: Node[] = [
      {
        id: "focus:card",
        type: "focusCard",
        position: { x: -PAD_X, y: -PAD_Y - HEAD },
        data: {
          width: lay.width + PAD_X * 2,
          height: lay.height + HEAD + PAD_Y * 2,
          heads: lay.terms.map((t, i) => ({ term: t, x: lay.colX[i] + PAD_X, current: t === current })),
        } satisfies CardData,
        draggable: false,
        selectable: false,
        focusable: false,
        zIndex: -1,
      },
      ...sub.nodes.map((n): Node => ({
        id: n.id,
        type: "course",
        position: lay.pos[n.id],
        data: courseData(g.nodes.get(n.id)!, model, specReqs, n.role),
        draggable: false,
        selectable: false,
      })),
    ];
    const edges: Edge[] = lay.routes.map((r, i): Edge<RouteData> => {
      const { tone, kind, from, to } = r.edge;
      const mode = !r.sameTerm ? "curve" : r.adjacent ? "vertical" : "arc";
      return {
        id: `f${i}`,
        type: "route",
        source: r.a,
        target: r.b,
        sourceHandle: mode === "vertical" ? "bottom-out" : undefined,
        targetHandle: mode === "vertical" ? "top-in" : mode === "arc" ? "right-in" : undefined,
        data: { mode, lanes: r.lanes },
        zIndex: 0,
        style: {
          stroke: STROKE[tone],
          strokeWidth: 2.5,
          strokeDasharray: tone === "coreq" ? "1 6" : undefined,
          strokeLinecap: tone === "coreq" ? "round" : undefined,
        },
        ariaLabel: `${from} ${kind === "coreq" ? "is a corequisite of" : "is a prerequisite of"} ${to}`,
      };
    });
    return { nodes, edges };
  }, [sel, model, current, rank]);

  return (
    <div className="focus-layer">
      <div className="focus-shade" />
      <div className="focus-flow">
        <ReactFlow
          key={sel.id}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_e, n) => n.type === "course" && onSelect(n.id)}
          onPaneClick={onClose}
          fitView
          fitViewOptions={{ padding: 0.06, maxZoom: 1, minZoom: 0.3 }}
          minZoom={0.3}
          maxZoom={1.6}
          nodesConnectable={false}
          nodesDraggable={false}
          elementsSelectable={false}
          panOnScroll
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
        >
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>
    </div>
  );
}
