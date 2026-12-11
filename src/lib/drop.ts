// Where a dragged course lands, shared by the board and the focus tree.
import type { Term } from './types';

export interface Box {
  id: string;
  x: number;
  y: number;
}

export interface Drop {
  /** Term to move to (in a swap: the other course's term). */
  term: Term;
  /** Dropped onto a course in another term: the two swap. */
  swapWith?: string;
  /** The box it was dropped on, if any. */
  target?: Box;
}

/**
 * Resolve a drop: onto another course in another term swaps the two; otherwise the course goes to
 * the term under it. Null when nothing changes (same term, or dropped on a course in its own term).
 */
export function resolveDrop(args: {
  id: string;
  /** Top-left of the dragged box where it was let go. */
  at: { x: number; y: number };
  /** Other course boxes, where they sit in the layout. */
  boxes: Box[];
  size: { w: number; h: number };
  /** Term under the dragged box, from its top-left x. */
  termAt: (x: number) => Term;
  termOf: (id: string) => Term | undefined;
}): Drop | null {
  const { id, at, boxes, size, termAt, termOf } = args;
  const cx = at.x + size.w / 2;
  const cy = at.y + size.h / 2;
  const target = boxes.find(
    (b) => b.id !== id && cx >= b.x && cx <= b.x + size.w && cy >= b.y && cy <= b.y + size.h,
  );
  const from = termOf(id);
  if (target && termOf(target.id) !== from) return { term: termOf(target.id)!, swapWith: target.id, target };
  const term = termAt(at.x);
  return term !== from ? { term, target } : null;
}

/**
 * A refused move in a few words, for the pop-up: "CS 341 needs CS 240 first." or "AI electives
 * can't go before 2B." The full reason (which term each would be in, the chain behind a floor)
 * goes in the pop-up's tooltip.
 */
export function shortProblem(text: string): string {
  const cut = text.match(/^(.*?can't go before \S+?):/) ?? text.match(/^(.*? needs .*? first), but /);
  return cut ? `${cut[1]}.` : text;
}
