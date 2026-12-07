import { memo, useEffect, useMemo, useState } from 'react';
import { ReactFlow, Controls, Handle, Position, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import ELK from 'elkjs/lib/elk.bundled.js';
import { TERMS, type Term } from '../lib/types';
import type { PlanGraph } from '../lib/graph';
import type { Model, Role } from '../model';

const NODE_W = 116;
const NODE_H = 48;
const COL_W = 156;
const ROW_H = 62;
const PAD = 16;
const TOP = 44;

const elk = new ELK();

/** Order nodes within each term column. Columns are fixed by term; ELK's layered crossing
 * minimisation (with one partition per term) decides the vertical order to keep lines from crossing. */
async function elkOrder(graph: PlanGraph): Promise<Record<string, number>> {
  const ids = [...graph.nodes.keys()];
  const res = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.partitioning.activate': 'true',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.spacing.nodeNode': '14',
    },
    children: ids.map((id) => ({
      id,
      width: NODE_W,
      height: NODE_H,
      layoutOptions: { 'elk.partitioning.partition': String(TERMS.indexOf(graph.nodes.get(id)!.term)) },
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
      const pre = graph.edges.filter((e) => e.to === n.id && pos[e.from] !== undefined).map((e) => pos[e.from]);
      return { id: n.id, b: pre.length ? pre.reduce((a, b) => a + b, 0) / pre.length : 1e6 };
    });
    scored.sort((a, b) => a.b - b.b).forEach((s, i) => (pos[s.id] = i));
  }
  return pos;
}

interface CourseNodeData extends Record<string, unknown> {
  label: string;
  sub: string;
  role: Role;
  status: string;
  slot: boolean;
  added: boolean;
  picked: boolean;
  id: string;
}

const CourseNode = memo(function CourseNode({ data }: NodeProps<Node<CourseNodeData>>) {
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle id="top-in" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="bottom-in" type="target" position={Position.Bottom} isConnectable={false} />
      <button
        type="button"
        className={`gnode role-${data.role} ${data.status}${data.slot ? ' slot' : ''}${data.added ? ' added' : ''}${data.picked ? ' picked' : ''}`}
        title={`${data.label} · ${data.sub}`}
        aria-pressed={data.role === 'sel'}
      >
        {data.label}
        <small>{data.sub}</small>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
      <Handle id="top-out" type="source" position={Position.Top} isConnectable={false} />
      <Handle id="bottom-out" type="source" position={Position.Bottom} isConnectable={false} />
    </>
  );
});

const HeadNode = memo(function HeadNode({ data }: NodeProps<Node<{ term: string; current: boolean }>>) {
  return <div className={`col-head display${data.current ? ' current' : ''}`}>{data.term}</div>;
});

const nodeTypes = { course: CourseNode, head: HeadNode };

function useNarrow(): boolean {
  const q = '(max-width: 700px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

interface Props {
  model: Model;
  current: Term;
  onSelect: (id: string) => void;
}

export function GraphView({ model, current, onSelect }: Props) {
  const { graph, selection } = model;
  const [order, setOrder] = useState<Record<string, number>>(() => baryOrder(graph));
  const narrow = useNarrow();

  useEffect(() => {
    let live = true;
    setOrder(baryOrder(graph));
    elkOrder(graph)
      .then((o) => live && setOrder(o))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [graph]);

  const { nodes, edges, width, height } = useMemo(() => {
    const rows: Record<string, number> = {};
    let maxRows = 0;
    for (const t of TERMS) {
      const col = [...graph.nodes.values()].filter((n) => n.term === t);
      col.sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0));
      col.forEach((n, i) => (rows[n.id] = i));
      maxRows = Math.max(maxRows, col.length);
    }
    const nodes: Node[] = [
      ...TERMS.map((t, i) => ({
        id: `head:${t}`,
        type: 'head',
        position: { x: PAD + i * COL_W, y: 10 },
        data: { term: t, current: t === current },
        draggable: false,
        selectable: false,
        focusable: false,
      })),
      ...[...graph.nodes.values()].map((n) => ({
        id: n.id,
        type: 'course',
        position: { x: PAD + TERMS.indexOf(n.term) * COL_W, y: TOP + rows[n.id] * ROW_H },
        data: {
          id: n.id,
          label: n.kind === 'slot' ? (n.slot!.count > 1 ? `${n.title.split(' or ')[0]} (${n.slot!.index + 1}/${n.slot!.count})` : n.title.split(',')[0]) : n.choice ? `${n.code} ▾` : n.code!,
          sub: n.kind === 'slot' ? 'choice slot' : n.fills ? `your pick · ${n.title}` : n.title,
          role: model.role(n.id),
          status: model.status(n.id),
          slot: n.kind === 'slot',
          added: n.origin === 'prereq',
          picked: !!n.fills,
        } satisfies CourseNodeData,
        draggable: false,
        selectable: false,
      })),
    ];
    const sel = selection?.id;
    const anc = selection?.anc ?? new Set<string>();
    const desc = selection?.desc ?? new Set<string>();
    const edges: Edge[] = graph.edges.map((e, i) => {
      const toAnc = sel && (e.to === sel || anc.has(e.to)) && anc.has(e.from);
      const toDesc = sel && (e.from === sel || desc.has(e.from)) && desc.has(e.to);
      const stroke = toAnc ? '#C2410C' : toDesc ? '#1D4ED8' : '#B9B9B1';
      // Same-term links (corequisites, or prerequisites taken together with consent) run
      // vertically inside the column instead of looping around it.
      const a = graph.nodes.get(e.from)!;
      const b = graph.nodes.get(e.to)!;
      const sameTerm = a.term === b.term;
      const down = sameTerm && rows[e.from] < rows[e.to];
      return {
        id: `e${i}`,
        source: e.from,
        target: e.to,
        sourceHandle: sameTerm ? (down ? 'bottom-out' : 'top-out') : undefined,
        targetHandle: sameTerm ? (down ? 'top-in' : 'bottom-in') : undefined,
        type: sameTerm ? 'straight' : 'default',
        zIndex: toAnc || toDesc ? 2 : 0,
        style: {
          stroke,
          strokeWidth: toAnc || toDesc ? 2.5 : 1.5,
          strokeDasharray: e.kind === 'coreq' ? '5 4' : undefined,
          opacity: sel && !toAnc && !toDesc ? 0.25 : 1,
        },
        ariaLabel: `${e.from} ${e.kind === 'coreq' ? 'is a corequisite of' : 'is a prerequisite of'} ${e.to}`,
      };
    });
    return {
      nodes,
      edges,
      width: PAD * 2 + (TERMS.length - 1) * COL_W + NODE_W,
      height: TOP + maxRows * ROW_H + PAD,
    };
  }, [graph, order, model, selection, current]);

  // The canvas keeps its full width and scrolls sideways (on a phone, too); on wider screens
  // React Flow also pans and zooms.
  return (
    <div className="graph-scroll">
      <div className="graph-canvas" style={{ width, height: Math.max(height, 320) }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          defaultViewport={{ x: 0, y: 0, zoom: 1 }}
          minZoom={0.4}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnDrag={!narrow}
          zoomOnScroll={false}
          panOnScroll={false}
          zoomOnPinch={!narrow}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          // A click handler keeps pointer events on nodes (React Flow turns them off for nodes
          // that are neither selectable nor draggable). The button's click bubbles up to here.
          onNodeClick={(_e, n) => n.type === 'course' && onSelect(n.id)}
        >
          {!narrow && <Controls showInteractive={false} />}
        </ReactFlow>
      </div>
    </div>
  );
}
