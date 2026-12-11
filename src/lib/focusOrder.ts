// TEMPORARY (Focus view trial, variant "reorder"): while a course is focused, the courses in its
// tree move up to the top of their term columns, ordered to keep their lines from crossing; every
// other course follows below in its usual order. The board's own order is never changed, so the
// rows come back exactly when the focus closes.

export interface OrderNode {
  id: string;
  col: number;
  /** Row on the board, without focus. */
  row: number;
}

/**
 * Rows while focused. `focus` holds the ids in the tree; `links` are its lines (either direction);
 * `pairs` are same-term partners (a course and its corequisite) kept next to each other.
 */
export function focusRows(
  nodes: OrderNode[],
  focus: Set<string>,
  links: { from: string; to: string }[],
  pairs: [string, string][] = [],
  /** The clicked course: it keeps its own row, so it doesn't jump away from the pointer. */
  anchor?: string,
): Record<string, number> {
  const cols = new Map<number, OrderNode[]>();
  for (const n of nodes) (cols.get(n.col) ?? cols.set(n.col, []).get(n.col)!).push(n);
  const nbrs = new Map<string, string[]>();
  for (const { from, to } of links) {
    if (!focus.has(from) || !focus.has(to)) continue;
    (nbrs.get(from) ?? nbrs.set(from, []).get(from)!).push(to);
    (nbrs.get(to) ?? nbrs.set(to, []).get(to)!).push(from);
  }
  // Start from the board's order, then a few barycentre sweeps over the focused courses only.
  const pos = new Map<string, number>();
  const place = () => {
    for (const col of cols.values()) {
      const f = col.filter((n) => focus.has(n.id));
      f.sort((a, b) => pos.get(a.id)! - pos.get(b.id)! || a.row - b.row);
      f.forEach((n, i) => pos.set(n.id, i));
    }
  };
  for (const n of nodes) pos.set(n.id, n.row);
  place();
  const colIds = [...cols.keys()].sort((a, b) => a - b);
  for (let iter = 0; iter < 6; iter++) {
    const order = iter % 2 === 0 ? colIds : [...colIds].reverse();
    for (const c of order) {
      for (const n of cols.get(c)!) {
        if (!focus.has(n.id)) continue;
        const ns = (nbrs.get(n.id) ?? []).filter((m) => {
          const col = nodes.find((x) => x.id === m)!.col;
          return iter % 2 === 0 ? col < c : col > c;
        });
        if (ns.length) pos.set(n.id, ns.reduce((s, m) => s + pos.get(m)!, 0) / ns.length - 0.001);
      }
      const f = cols.get(c)!.filter((n) => focus.has(n.id));
      f.sort((a, b) => pos.get(a.id)! - pos.get(b.id)! || a.row - b.row);
      f.forEach((n, i) => pos.set(n.id, i));
    }
  }
  const out: Record<string, number> = {};
  for (const col of cols.values()) {
    const f = col.filter((n) => focus.has(n.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    for (const [a, b] of pairs) {
      const ia = f.findIndex((n) => n.id === a);
      const ib = f.findIndex((n) => n.id === b);
      if (ia < 0 || ib < 0 || Math.abs(ia - ib) === 1) continue;
      const [moved] = f.splice(ib, 1);
      f.splice(f.findIndex((n) => n.id === a) + 1, 0, moved);
    }
    const rest = col.filter((n) => !focus.has(n.id)).sort((a, b) => a.row - b.row);
    const at = anchor ? f.findIndex((n) => n.id === anchor) : -1;
    const skip = at < 0 ? 0 : Math.max(0, Math.min(rest.length, f[at].row - at));
    [...rest.slice(0, skip), ...f, ...rest.slice(skip)].forEach((n, i) => (out[n.id] = i));
  }
  return out;
}
