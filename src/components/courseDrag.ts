import { createContext, useCallback, useState } from "react";
import type { Node } from "@xyflow/react";
import { TERMS, type Term } from "../lib/types";
import { resolveDrop, type Drop } from "../lib/drop";
import type { Model } from "../model";
import { NODE_H, NODE_W } from "./CourseNode";

/** While dragging: the term column the course is over, and the first column it may go to. */
export interface DragState {
  over: number;
  first: number;
}
export const DragOver = createContext<DragState | null>(null);

/** Band classes for a term column while a course is dragged (board columns and tree columns). */
export function dragClasses(drag: DragState | null, index: number): string {
  if (!drag) return "";
  const over = drag.over === index;
  const blocked = index < drag.first;
  return `${over ? " over" : ""}${over && blocked ? " full" : ""}${blocked ? " blocked" : ""}`;
}

/**
 * Drag and drop of course boxes, the same on the board and in the focus tree: the column under
 * the box lights up, columns before the earliest allowed term are striped, and a drop moves the
 * course or swaps it with the course it lands on. The move itself goes through onMove, which
 * applies the Calendar rules and reports a refusal.
 */
export function useCourseDrag(opts: {
  model: Model;
  /** Laid-out nodes (where every box sits before the drag). */
  nodes: Node[];
  /** Column index under a box whose left edge is at x. */
  columnAt: (x: number) => number;
  onMove: (id: string, term: Term, swapWith?: string) => void;
  /** Put the boxes back where the layout has them. */
  snapBack: () => void;
  /** Called with the drop before the move, e.g. to remember the row. */
  onDrop?: (id: string, drop: Drop, at: { x: number; y: number }) => void;
}) {
  const { model, nodes, columnAt, onMove, snapBack, onDrop } = opts;
  const [drag, setDrag] = useState<DragState | null>(null);

  const onNodeDrag = useCallback(
    (_e: unknown, node: Node) => {
      if (node.type !== "course") return;
      const e = model.earliest(node.id);
      const first = e ? TERMS.indexOf(e.term) : 0;
      const over = columnAt(node.position.x);
      setDrag((d) => (d && d.over === over && d.first === first ? d : { over, first }));
    },
    [model, columnAt],
  );

  const onNodeDragStop = useCallback(
    (_e: unknown, node: Node) => {
      setDrag(null);
      snapBack();
      if (node.type !== "course") return;
      const drop = resolveDrop({
        id: node.id,
        at: node.position,
        boxes: nodes.filter((n) => n.type === "course").map((n) => ({ id: n.id, ...n.position })),
        size: { w: NODE_W, h: NODE_H },
        termAt: (x) => TERMS[columnAt(x)],
        termOf: (id) => model.graph.nodes.get(id)?.term,
      });
      if (!drop) return;
      onDrop?.(node.id, drop, node.position);
      onMove(node.id, drop.term, drop.swapWith);
    },
    [nodes, model, columnAt, onMove, snapBack, onDrop],
  );

  return { drag, onNodeDrag, onNodeDragStop };
}
