import type { Term } from '../lib/types';
import type { Model } from '../model';
import { catalog } from '../data';
import type { SlotInfo } from '../lib/graph';
import { alsoText } from '../lib/overlap';

/** Options a slot can still take: its own pick plus anything not already on the path. */
function openOptions(slot: SlotInfo, current: string | undefined, onPath: (code: string) => boolean): string[] {
  return slot.options.filter((o) => o === current || !onPath(o));
}

interface Props {
  model: Model;
  current: Term;
  onSelect: (id: string) => void;
  onChoose: (key: string, code: string) => void;
  onClose: () => void;
  onMoveBack: (id: string) => void;
}

/**
 * The side panel: only what the boxes can't show. Title, warnings behind the amber "!",
 * the published requirements when the app couldn't read them all, the picker for a choice or slot, and the other categories a course could count toward.
 * Prerequisites, grades, units and terms are on the board and in the Focus view.
 */
export function SidePanel({ model, onChoose, onClose }: Props) {
  const s = model.selection;
  if (!s) return null;

  const node = s.node;
  const slot = node?.kind === 'slot' ? node.slot : undefined;
  const heading = slot ? node!.title : s.id;
  const title = slot ? slot.rule && slot.rule !== heading ? slot.rule : '' : (s.course?.title ?? node?.title ?? '');
  const onPath = (c: string) => model.graph.nodes.has(c);
  const sameTerm = node ? model.warnings(node.id).filter((w) => w.startsWith('Same term')) : [];
  const also = node ? model.overlaps(node.id) : [];
  const optionLabel = (o: string, info: SlotInfo) => {
    const a = alsoText(model.alsoFor(o, info.reqId));
    const restricted = info.restricted?.includes(o);
    return `${o}${a ? ' ×2' : ''}${restricted ? ' ⚠' : ''} · ${catalog.courses[o]?.title ?? ''}${restricted ? ' · restricted' : ''}${a ? ` · ${a}` : ''}`;
  };

  return (
    <aside className="side" aria-label={`Details of ${heading}`}>
      <div className="side-section" style={{ gap: 6 }}>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <h2 className="display sel-code">{heading}</h2>
        {title && <p style={{ fontWeight: 500 }}>{title}</p>}
      </div>

      {(node?.restrictedNote || sameTerm.length > 0) && (
        <div className="warn-box">
          {node?.restrictedNote && <p>Restricted: {node.restrictedNote.join('; ')}. Ask a CS advisor.</p>}
          {sameTerm.map((w) => (
            <p key={w}>{w} ({node!.term}); needs consent.</p>
          ))}
        </div>
      )}

      {s.course && !s.course.fullyParsed && (
        <div className="side-section">
          <h3>Requirements, as published</h3>
          <p className="kv">{s.course.requisiteText}</p>
          <p className="kv muted">The app couldn't read all of this, so its lines may be incomplete.</p>
        </div>
      )}

      {node?.choice && (
        <div className="side-section">
          <h3>One of</h3>
          <select
            className="side-select"
            aria-label="Choose which course to take"
            value={node.choice.chosen}
            onChange={(e) => onChoose(node.choice!.key, e.target.value)}
          >
            {node.choice.options.map((o) => {
              const restricted = node.choice!.restricted?.includes(o);
              const a = node.choice!.from === 'plan' ? alsoText(model.alsoFor(o, node.reqId)) : '';
              return (
                <option key={o} value={o}>
                  {o}
                  {a ? ' ×2' : ''}
                  {restricted ? ' ⚠' : ''} · {catalog.courses[o]?.title ?? ''}
                  {restricted ? ' · restricted' : ''}
                  {a ? ` · ${a}` : ''}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {slot && (
        <div className="side-section">
          <h3>Pick a course</h3>
          <select
            className="side-select"
            aria-label={`Pick a course for ${heading}`}
            value=""
            onChange={(e) => e.target.value && onChoose(s.id, e.target.value)}
          >
            <option value="" disabled>
              Choose 1 of {openOptions(slot, undefined, onPath).length}…
            </option>
            {openOptions(slot, undefined, onPath).map((o) => (
              <option key={o} value={o}>
                {optionLabel(o, slot)}
              </option>
            ))}
          </select>
        </div>
      )}

      {node?.fills && (
        <div className="side-section">
          <h3>Your pick</h3>
          <div className="pick-row">
            <select
              className="side-select"
              aria-label={`Change your pick for ${node.fills.title}`}
              value={node.code}
              onChange={(e) => onChoose(node.fills!.slotId, e.target.value)}
              title={node.fills.rule}
            >
              {openOptions(node.fills, node.code, onPath).map((o) => (
                <option key={o} value={o}>
                  {optionLabel(o, node.fills!)}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => onChoose(node.fills!.slotId, '')}>
              Clear
            </button>
          </div>
        </div>
      )}

      {also.length > 0 && (
        <div className="side-section" title="The Calendar may not let one course count twice; check with an advisor.">
          <h3>Also counts toward</h3>
          <div className="pill-list">
            {also.map((a) => (
              <span key={a.label} className="pill also" title={a.detail.join('\n')}>
                {a.label}
              </span>
            ))}
          </div>
          <p className="kv muted">Counted once here; ask an advisor if it can count twice.</p>
        </div>
      )}
    </aside>
  );
}
