import { memo } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { formatUnits, minGradeText, nodeUnits, type GraphNode } from "../lib/graph";
import { catalog } from "../data";
import type { FocusRole } from "../lib/focusLayout";
import type { Model, Role } from "../model";

export const NODE_W = 116;
export const NODE_H = 48;

export interface CourseNodeData extends Record<string, unknown> {
  label: string;
  sub: string;
  role: Role | FocusRole;
  status: string;
  slot: boolean;
  /** A specialization elective: the slot itself, or a course picked into one. */
  spec: boolean;
  added: boolean;
  picked: boolean;
  moved: boolean;
  /** Warnings shown as an amber "!" (restricted course, same-term prerequisite). */
  warn: string[];
  /** Other categories the course could also count toward, e.g. "Upper-year CS elective". */
  also: string[];
  /** Units, when not the usual 0.5 (CS 136L is 0.25): shown as a small tag. */
  units: number | null;
  /** Minimum prerequisite grade, e.g. 60 for CS 136 on a CS 135 path; tooltip in minTip. */
  minGrade: number | null;
  minTip: string;
  id: string;
}

/** Requirement ids of the plan's specialization pools: their slots and picks get the violet look. */
export function specReqIds(model: Model): Set<string> {
  return new Set(
    model.plan.requirements
      .filter((r) => r.kind === "pool" && r.electiveGroup === "specialization")
      .map((r) => r.id),
  );
}

/** What a box shows for a course or slot. */
export function courseData(
  n: GraphNode,
  model: Model,
  specReqs: Set<string>,
  role: Role | FocusRole = model.role(n.id),
  /** Min. grade tags show only in the Focus view, not on the Board. */
  withMinGrade = false,
): CourseNodeData {
  return {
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
    role,
    status: model.status(n.id),
    slot: n.kind === "slot",
    spec: specReqs.has((n.slot ?? n.fills)?.reqId ?? ""),
    added: n.origin === "prereq",
    picked: !!n.fills,
    moved: !!n.moved,
    warn: model.warnings(n.id),
    also: model.overlaps(n.id).map((a) => a.label),
    units: nodeUnits(catalog, n) === 0.5 ? null : nodeUnits(catalog, n),
    ...(withMinGrade ? minData(model, n.id) : { minGrade: null, minTip: "" }),
  };
}

function minData(model: Model, id: string) {
  const m = model.minGrade(id);
  return { minGrade: m ? m.grade : null, minTip: m ? minGradeText(m) : "" };
}

export const CourseNode = memo(function CourseNode({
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
    data.warn.length > 0 && "warn",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle id="top-in" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="bottom-in" type="target" position={Position.Bottom} isConnectable={false} />
      <Handle id="right-in" type="target" position={Position.Right} isConnectable={false} />
      <button
        type="button"
        className={cls}
        title={[
          `${data.label} · ${data.sub}`,
          ...data.warn,
          ...(data.also.length ? [`Also counts for: ${data.also.join(", ")}`] : []),
          ...(data.minGrade !== null ? [data.minTip] : []),
        ].join("\n")}
        aria-pressed={data.role === "sel"}
      >
        {data.also.length > 0 && (
          <span className="also-badge" aria-label={`Also counts for ${data.also.join(", ")}`}>
            ×2
          </span>
        )}
        {data.units !== null && (
          <span className="units-tag" title={`${formatUnits(data.units)} units (most courses are 0.5)`}>
            {formatUnits(data.units)}
          </span>
        )}
        {data.minGrade !== null && (
          <span className="min-tag" title={data.minTip}>
            Min. {data.minGrade}%
          </span>
        )}
        {data.label}
        <small>{data.sub}</small>
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
      <Handle id="top-out" type="source" position={Position.Top} isConnectable={false} />
      <Handle id="bottom-out" type="source" position={Position.Bottom} isConnectable={false} />
    </>
  );
});
