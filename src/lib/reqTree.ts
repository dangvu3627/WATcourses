import type { Catalog, CourseCode, ReqNode } from './types';

/** Flatten nested all/oneOf of the same kind and collapse single-item groups. */
export function simplify(node: ReqNode): ReqNode {
  if (node.kind === 'coreq') return { kind: 'coreq', req: simplify(node.req) };
  if (node.kind !== 'all' && node.kind !== 'oneOf') return node;
  const items: ReqNode[] = [];
  for (const raw of node.items) {
    const child = simplify(raw);
    const flattenable =
      child.kind === node.kind && (child.kind === 'all' || (child.count ?? 1) === 1) && (node.kind === 'all' || (node.count ?? 1) === 1);
    if (flattenable) items.push(...(child as { items: ReqNode[] }).items);
    else items.push(child);
  }
  if (items.length === 1 && (node.kind === 'all' || (node.count ?? 1) === 1)) return items[0];
  if (node.kind === 'oneOf' && node.count && node.count > 1) return { kind: 'oneOf', items, count: node.count };
  return { kind: node.kind, items } as ReqNode;
}

/** True if any `raw` node remains. */
export function hasRaw(node: ReqNode | null): boolean {
  if (!node) return false;
  switch (node.kind) {
    case 'raw':
      return true;
    case 'all':
    case 'oneOf':
      return node.items.some(hasRaw);
    case 'coreq':
      return hasRaw(node.req);
    default:
      return false;
  }
}

/** Every `raw` text in the tree. */
export function rawTexts(node: ReqNode | null): string[] {
  if (!node) return [];
  switch (node.kind) {
    case 'raw':
      return [node.text];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(rawTexts);
    case 'coreq':
      return rawTexts(node.req);
    default:
      return [];
  }
}

export interface SplitReq {
  /** Prerequisite structure: all / oneOf / course / level / external / raw, without the rest. */
  prereq: ReqNode | null;
  coreq: ReqNode[];
  antireqs: string[];
  restrictions: Extract<ReqNode, { kind: 'restriction' }>[];
  levels: Extract<ReqNode, { kind: 'level' }>[];
}

/** Pull coreqs, antireqs and top-level restrictions out of a course's tree. */
export function splitReq(node: ReqNode | null): SplitReq {
  const out: SplitReq = { prereq: null, coreq: [], antireqs: [], restrictions: [], levels: [] };
  if (!node) return out;
  const top = node.kind === 'all' ? node.items : [node];
  const pre: ReqNode[] = [];
  for (const item of top) {
    if (item.kind === 'coreq') out.coreq.push(item.req);
    else if (item.kind === 'antireq') out.antireqs.push(...item.courses);
    else if (item.kind === 'restriction') out.restrictions.push(item);
    else if (item.kind === 'level') {
      out.levels.push(item);
    } else pre.push(item);
  }
  out.prereq = pre.length === 0 ? null : simplify({ kind: 'all', items: pre });
  return out;
}

/** All course codes mentioned in a tree (prereq, coreq and antireq alike). */
export function allCodes(node: ReqNode | null): string[] {
  if (!node) return [];
  switch (node.kind) {
    case 'course':
      return [node.code];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(allCodes);
    case 'coreq':
      return allCodes(node.req);
    case 'antireq':
      return node.courses;
    default:
      return [];
  }
}

/** Course codes that are prerequisites or corequisites (not antirequisites). */
export function requisiteCodes(node: ReqNode | null): string[] {
  if (!node) return [];
  switch (node.kind) {
    case 'course':
      return [node.code];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(requisiteCodes);
    case 'coreq':
      return requisiteCodes(node.req);
    default:
      return [];
  }
}

/** Readable one-line rendering of a tree, for the side panel and the parse report. */
export function describe(node: ReqNode | null, opts: { grades?: boolean } = {}): string {
  if (!node) return 'None';
  switch (node.kind) {
    case 'course':
      return node.minGrade && opts.grades !== false ? `${node.code} (≥${node.minGrade}%)` : node.code;
    case 'all':
      return node.items.map((i) => wrap(i, opts)).join(' and ');
    case 'oneOf': {
      const inner = node.items.map((i) => wrap(i, opts)).join(', ');
      return node.count && node.count > 1 ? `${node.count} of ${inner}` : node.items.length > 2 ? `one of ${inner}` : node.items.map((i) => wrap(i, opts)).join(' or ');
    }
    case 'coreq':
      return `coreq ${describe(node.req, opts)}`;
    case 'antireq':
      return `antireq ${node.courses.join(', ')}`;
    case 'restriction':
      return node.text;
    case 'level':
      return node.text;
    case 'external':
      return node.text;
    case 'raw':
      return `“${node.text}”`;
  }
}

function wrap(n: ReqNode, opts: { grades?: boolean } = {}): string {
  const s = describe(n, opts);
  return n.kind === 'all' || (n.kind === 'oneOf' && n.items.length <= 2) ? `(${s})` : s;
}

/** Split a list of programs on commas and "or"/"and", keeping parenthesised lists intact. */
export function restrictionGroupsFromText(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  const flush = () => {
    const t = cur.replace(/^[\s,]+|[\s,.:]+$/g, '').replace(/^(or|and)\s+/i, '');
    if (t) out.push(t);
    cur = '';
  };
  const words = body.split(/(\s+|,|\(|\))/).filter((w) => w !== '');
  for (const w of words) {
    if (w === '(') depth++;
    if (w === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (w === ',' || /^(or|and|&)$/i.test(w.trim()))) {
      flush();
      continue;
    }
    cur += w;
  }
  flush();
  return out;
}


/** One corequisite of a course: the courses that satisfy it, and which side lists it. */
export interface CoreqGroup {
  /** Any one of these satisfies the group (a single code for a plain corequisite). */
  codes: CourseCode[];
  /** 'own': the course's Calendar entry lists it; 'reverse': the other course lists this one. */
  from: 'own' | 'reverse';
}

const reverseCoreqs = new WeakMap<Catalog, Map<CourseCode, CourseCode[]>>();

/**
 * A course's corequisites in both directions: those its own Calendar entry lists, then courses
 * that list it as a corequisite but that it does not list back (shown as "Taken with").
 */
export function corequisites(code: CourseCode, catalog: Catalog): CoreqGroup[] {
  let index = reverseCoreqs.get(catalog);
  if (!index) {
    index = new Map();
    for (const [other, c] of Object.entries(catalog.courses)) {
      for (const co of splitReq(c.req).coreq) {
        for (const target of new Set(requisiteCodes(co))) {
          if (!index.has(target)) index.set(target, []);
          index.get(target)!.push(other);
        }
      }
    }
    reverseCoreqs.set(catalog, index);
  }
  const own: CoreqGroup[] = splitReq(catalog.courses[code]?.req ?? null)
    .coreq.map((co) => ({ codes: [...new Set(requisiteCodes(co))], from: 'own' as const }))
    .filter((g) => g.codes.length);
  const listed = new Set(own.flatMap((g) => g.codes));
  const reverse = (index.get(code) ?? [])
    .filter((o) => o !== code && !listed.has(o))
    .map((o) => ({ codes: [o], from: 'reverse' as const }));
  return [...own, ...reverse];
}
