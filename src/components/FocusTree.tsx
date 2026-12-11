import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  BaseEdge,
  ReactFlow,
  useNodesState,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import { TERMS, type Term } from "../lib/types";
import { formatUnits, TERM_UNITS, type TermLoad } from "../lib/graph";
import { columnAt, FOCUS_DEFAULTS, focusLayout, focusSubgraph, type FocusTone } from "../lib/focusLayout";
import type { Model } from "../model";
import { CourseNode, courseData, NODE_W, specReqIds } from "./CourseNode";
import { DragOver, dragClasses, useCourseDrag } from "./courseDrag";
import { useSize } from "./useSize";
import { MIN_READABLE } from "./viewLimits";

const STROKE: Record<FocusTone, string> = { anc: "#C2410C", desc: "#1D4ED8", coreq: "#CA8A04" };
/** Card padding around the tree, and the height of its term labels. */
const PAD_X = 22;
const PAD_Y = 18;
const HEAD = 46;
const BAND = 10;
/** Width of a term with nothing from the tree in it: still there to drop a course into. */
const EMPTY_W = 70;

interface CardData extends Record<string, unknown> {
  width: number;
  height: number;
  heads: { term: Term; index: number; x: number; w: number; current: boolean; load: TermLoad }[];
}

/**
 * White card behind the tree, with a band for each of the eight terms: its code and units, as on
 * the board; while dragging, the column under the course lights up and too-early ones are striped.
 */
const FocusCard = memo(function FocusCard({ data }: NodeProps<Node<CardData>>) {
  const drag = useContext(DragOver);
  return (
    <div className="focus-card" style={{ width: data.width, height: data.height }}>
      {data.heads.map((h) => (
        <div
          key={h.term}
          className={`focus-band${h.current ? " current" : ""}${dragClasses(drag, h.index)}`}
          data-term={h.term}
          style={{ left: h.x - BAND, width: h.w + BAND * 2 }}
        >
          <strong className="display">{h.term}</strong>
          <span
            className={h.load.units > TERM_UNITS ? "load over-limit" : "load"}
            title={`${formatUnits(h.load.units)} units · ${h.load.courses} course${h.load.courses === 1 ? "" : "s"} this term`}
          >
            {formatUnits(h.load.units)} units
          </span>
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
  /** Units and courses per term, as the board's headers show them. */
  loads: Record<Term, TermLoad>;
  /** Row of each course on the board, so the tree starts from a familiar order. */
  rank: (id: string) => number;
  onSelect: (id: string) => void;
  /** Move a course to a term, or swap it with another course: same rules as the board. */
  onMove: (id: string, term: Term, swapWith?: string) => void;
  onClose: () => void;
}

/** Space kept around the card when it fits on screen. */
const EDGE = 16;

/**
 * The selected course's tree on its own layer above the shaded board: prerequisites (orange),
 * what it leads to (blue) and corequisites (yellow, dotted), laid out so nothing overlaps.
 */
export function FocusTree({ model, current, loads, rank, onSelect, onMove, onClose }: Props) {
  const sel = model.selection!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { nodes, edges, lay } = useMemo(() => {
    const g = sel.traceGraph;
    const sub = focusSubgraph(g, sel.id, sel.anc, sel.desc);
    const ordered = [...sub.nodes].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
    const lay = focusLayout(ordered, sub.edges, { ...FOCUS_DEFAULTS, allTerms: true, emptyW: EMPTY_W });
    const specReqs = specReqIds(model);
    const nodes: Node[] = [
      {
        id: "focus:card",
        type: "focusCard",
        position: { x: -PAD_X, y: -PAD_Y - HEAD },
        data: {
          width: lay.width + PAD_X * 2,
          height: lay.height + HEAD + PAD_Y * 2,
          heads: lay.terms.map((t, i) => ({
            term: t,
            index: TERMS.indexOf(t),
            x: lay.colX[i] + PAD_X,
            w: lay.colW[i],
            current: t === current,
            load: loads[t],
          })),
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
        data: courseData(g.nodes.get(n.id)!, model, specReqs, n.role, true),
        draggable: true,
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
    return { nodes, edges, lay };
  }, [sel, model, current, rank, loads]);

  // Dragging works as on the board: a local copy of the boxes follows the pointer, and every drop
  // snaps back to the layout, which then shows the move if the Calendar allowed it.
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>(nodes);
  useEffect(() => setRfNodes(nodes), [nodes, setRfNodes]);
  const snapBack = useCallback(() => setRfNodes(nodes), [nodes, setRfNodes]);
  const colAt = useCallback(
    (x: number) => TERMS.indexOf(lay.terms[columnAt(lay.colX, lay.colW, x + NODE_W / 2)]),
    [lay],
  );
  const { drag, onNodeDrag, onNodeDragStop } = useCourseDrag({ model, nodes, columnAt: colAt, onMove, snapBack });

  // The view: fitted to the card when the tree opens, zoom only a quarter in from there, and
  // panning kept on the card. After a move the view stays put unless the card no longer fits.
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const cardW = lay.width + PAD_X * 2;
  const cardH = lay.height + HEAD + PAD_Y * 2;
  // Zoom fixed at the size that fits the card (at most 1, at least MIN_READABLE); panning only
  // within the card, so no part of the tree can be pushed off screen. When the card is smaller
  // than the view React Flow keeps it centred; when it is wider (a phone) it pans sideways only.
  const fit = size.w && size.h ? Math.min(1, (size.w - EDGE * 2) / cardW, (size.h - EDGE * 2) / cardH) : 1;
  const zoom = Math.max(MIN_READABLE, fit);
  const extent: [[number, number], [number, number]] = [
    [-PAD_X, -PAD_Y - HEAD],
    [lay.width + PAD_X, lay.height + PAD_Y],
  ];
  const rf = useRef<ReactFlowInstance | null>(null);
  /** Centre the card (or align it to the top-left on the axis where it doesn't fit). */
  const place = useCallback(
    (duration = 0) => {
      const inst = rf.current;
      if (!inst || !size.w) return;
      const at = (view: number, lo: number, len: number) =>
        len * zoom <= view ? (view - len * zoom) / 2 - lo * zoom : -lo * zoom;
      inst.setViewport(
        { zoom, x: at(size.w, extent[0][0], cardW), y: at(size.h, extent[0][1], cardH) },
        { duration },
      );
    },
    // extent follows from the card size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [size.w, size.h, cardW, cardH, zoom],
  );
  // Placed when the tree opens, and again only if the card or the screen changes size; a move that
  // leaves the card's size alone leaves the view alone.
  // React Flow keeps the first onInit it was given, so it only flags readiness; placing happens here.
  // A new tree remounts the flow, so this counts inits: the first placing of each is instant.
  const [inits, setInits] = useState(0);
  const placedFor = useRef(0);
  useEffect(() => {
    if (!inits || !size.w) return;
    place(placedFor.current === inits ? 150 : 0);
    placedFor.current = inits;
  }, [place, inits, size.w]);

  return (
    <DragOver.Provider value={drag}>
      <div className="focus-layer">
        <div className="focus-shade" />
        <div className="focus-flow" ref={box}>
          <ReactFlow
            key={sel.id}
            nodes={rfNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            proOptions={{ hideAttribution: true }}
            onNodesChange={onNodesChange}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            nodeDragThreshold={4}
            // The card always fits on screen, so dragging never needs to scroll it.
            autoPanOnNodeDrag={false}
            onNodeClick={(_e, n) => n.type === "course" && onSelect(n.id)}
            onPaneClick={onClose}
            onInit={(inst) => {
              rf.current = inst;
              setInits((n) => n + 1);
            }}
            minZoom={zoom}
            maxZoom={zoom}
            translateExtent={extent}
            zoomOnPinch={false}
            nodesConnectable={false}
            elementsSelectable={false}
            panOnScroll
            zoomOnScroll={false}
            zoomOnDoubleClick={false}
          />
        </div>
      </div>
    </DragOver.Provider>
  );
}
