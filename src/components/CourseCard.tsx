import type { GraphNode, SlotInfo, Status } from '../lib/graph';
import type { Role } from '../model';
import { catalog } from '../data';

export interface Badge {
  text: string;
  tone: 'sel' | 'anc' | 'desc' | 'now' | 'done' | 'warn' | 'plain';
}

export function roleBadge(role: Role, status: Status | undefined, termLabel?: string): Badge | null {
  if (role === 'sel') return { text: 'Selected', tone: 'sel' };
  if (role === 'anc') return { text: 'Take first', tone: 'anc' };
  if (role === 'desc') return { text: 'Unlocked', tone: 'desc' };
  if (status === 'now') return { text: 'Taking now', tone: 'now' };
  if (status === 'done') return { text: 'Done', tone: 'done' };
  if (status === 'open') return { text: `Open ${termLabel ?? 'next term'}`, tone: 'plain' };
  return null;
}

export function BadgeView({ badge }: { badge: Badge }) {
  return <span className={`badge ${badge.tone === 'plain' ? '' : badge.tone}`}>{badge.text}</span>;
}

/** Options a slot can still take: its own pick plus anything not already on the path. */
export function openOptions(slot: SlotInfo, current: string | undefined, onPath: (code: string) => boolean): string[] {
  return slot.options.filter((o) => o === current || !onPath(o));
}

interface Props {
  onPath: (code: string) => boolean;
  node: GraphNode;
  role: Role;
  status: Status;
  nextTerm?: string;
  onSelect: (id: string) => void;
  onChoose: (key: string, code: string) => void;
}

/** A course or slot on the degree path. A course with alternatives carries a dropdown. */
export function PathCard({ node, role, status, nextTerm, onSelect, onChoose, onPath }: Props) {
  const badges: Badge[] = [];
  const b = roleBadge(role, status, nextTerm);
  if (b) badges.push(b);
  if (node.restrictedNote && role !== 'sel') badges.push({ text: 'Restricted in Calendar', tone: 'warn' });
  if (node.origin === 'prereq' && role === 'none') badges.push({ text: 'Prerequisite', tone: 'plain' });
  if (node.fills && role === 'none') badges.push({ text: 'Your pick', tone: 'plain' });
  const slotInfo = node.slot ?? node.fills;
  const slotKey = node.fills?.slotId ?? node.id;

  const isSlot = node.kind === 'slot';
  const label = isSlot ? node.title : node.code;
  const title = isSlot
    ? `${node.slot!.rule.split('.')[0]}${node.slot!.count > 1 ? ` · slot ${node.slot!.index + 1} of ${node.slot!.count}` : ''}`
    : node.title;

  return (
    <div className={`card role-${role}${isSlot ? ' slot' : ''}${node.fills ? ' picked' : ''}`}>
      <button
        type="button"
        className="card-hit"
        aria-label={`Trace ${label}`}
        aria-pressed={role === 'sel'}
        onClick={() => onSelect(node.id)}
      />
      <div className="card-body">
        {slotInfo && slotInfo.options.length > 0 ? (
          <select
            aria-label={`Pick a course for ${slotInfo.title}`}
            value={node.fills ? node.code : ''}
            onChange={(e) => onChoose(slotKey, e.target.value)}
          >
            <option value="">{node.fills ? 'Clear pick' : 'Choose 1'}</option>
            {openOptions(slotInfo, node.code, onPath).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : node.choice ? (
          <select
            aria-label={`Choose a course for ${node.group}`}
            value={node.choice.chosen}
            onChange={(e) => onChoose(node.choice!.key, e.target.value)}
          >
            {node.choice.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <span className="card-code">{isSlot ? (node.slot!.options.length ? 'Choose 1' : 'Elective') : node.code}</span>
        )}
        <span className="card-title">{isSlot ? node.title : title}</span>
        {isSlot && <span className="card-title">{title}</span>}
        {node.fills && <span className="card-title card-sub">{node.fills.title}</span>}
        {badges.length > 0 && (
          <span className="badges">
            {badges.map((x) => (
              <BadgeView key={x.text} badge={x} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}

interface ElectiveProps {
  code: string;
  after: string;
  role: Role;
  onPath: boolean;
  onSelect: (id: string) => void;
}

/** An elective option in the Electives view. */
export function ElectiveCard({ code, after, role, onPath, onSelect }: ElectiveProps) {
  const course = catalog.courses[code];
  const b = roleBadge(role, undefined);
  return (
    <div className={`card wide role-${role}`}>
      <button type="button" className="card-hit" aria-label={`Trace ${code}`} aria-pressed={role === 'sel'} onClick={() => onSelect(code)} />
      <div className="card-body">
        <span className="card-code">
          {code}
          <span> · {course?.title ?? ''}</span>
        </span>
        <span className="card-title">{after}</span>
        {(b || onPath) && (
          <span className="badges">
            {b && <BadgeView badge={b} />}
            {onPath && <span className="badge">On your path</span>}
          </span>
        )}
      </div>
    </div>
  );
}
