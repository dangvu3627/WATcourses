/** Smallest zoom that stays readable: below it the board or tree pans instead of shrinking. */
export const MIN_READABLE = 0.55;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** A fixed view: zoom, the pan extent (flow units) and where it starts. */
export interface BoardView {
  zoom: number;
  extent: [[number, number], [number, number]];
  start: { x: number; y: number; zoom: number };
}

/**
 * Keep the focused tree clear of the side panel. The panel sits bottom-right, below the board's
 * rows, so usually nothing changes. When it would still cover part of the tree (a tall plan, a
 * short or narrow window), the board shrinks just enough to sit above it or beside it, whichever
 * keeps it larger, and the view is locked there. Nothing is pushed off screen: the board only
 * gets smaller. On a phone the panel is a bottom sheet and the board pans as usual.
 */
export function clearOfPanel(
  base: BoardView,
  box: Box | null,
  panel: Box | null,
  size: { w: number; h: number },
  contentW: number,
): BoardView {
  if (!box || !panel || size.w <= 640) return base;
  const GAP = 10;
  const onScreen = (v: BoardView["start"]): Box => ({
    x0: v.x + box.x0 * v.zoom,
    y0: v.y + box.y0 * v.zoom,
    x1: v.x + box.x1 * v.zoom,
    y1: v.y + box.y1 * v.zoom,
  });
  const hits = (b: Box) =>
    b.x1 + GAP > panel.x0 && b.x0 - GAP < panel.x1 && b.y1 + GAP > panel.y0 && b.y0 - GAP < panel.y1;
  if (!hits(onScreen(base.start))) return base;
  const zAbove = (panel.y0 - GAP) / box.y1;
  const zBeside = (panel.x0 - GAP) / box.x1;
  const zoom = Math.max(MIN_READABLE, Math.min(base.zoom, Math.max(zAbove, zBeside)));
  const x = zAbove >= zBeside ? Math.max(0, (size.w - contentW * zoom) / 2) : 0;
  const start = { x, y: 0, zoom };
  return {
    zoom,
    // Locked: the extent is exactly what is on screen.
    extent: [
      [-x / zoom, 0],
      [(size.w - x) / zoom, size.h / zoom],
    ],
    start,
  };
}

