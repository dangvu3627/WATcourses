import { TERMS, type Term } from '../lib/types';
import { corequisites, describe, splitReq } from '../lib/reqTree';
import type { Model } from '../model';
import { catalog } from '../data';
import { courseUnits, formatUnits, nodeUnits, type SlotInfo } from '../lib/graph';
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

export function SidePanel({ model, current, onSelect, onChoose, onClose, onMoveBack }: Props) {
  const s = model.selection;
  const next = TERMS[TERMS.indexOf(current) + 1];

  if (!s) return null;

  const node = s.node;
  const course = s.course;
  const split = splitReq(course?.req ?? null);
  const slot = node?.kind === 'slot' ? node.slot : undefined;
  const heading = slot ? node!.title : s.id;
  const chip = node ? (node.origin === 'prereq' ? 'Prerequisite of your plan' : node.fills ? `Your pick · ${node.fills.title}` : node.group) : 'Elective option';
  const onPath = (c: string) => model.graph.nodes.has(c);
  const coreqs = !slot && course ? corequisites(course.code, catalog) : [];
  const units = node ? nodeUnits(catalog, node) : course ? courseUnits(catalog, course.code) : null;

  let statusLine = '';
  if (slot) statusLine = '';
  else if (s.status === 'done') statusLine = 'Done';
  else if (s.status === 'now') statusLine = 'Taking now';
  else if (s.remaining === 0) statusLine = s.status === 'open' || !node ? `Open ${next ? `in ${next}` : 'next term'}` : 'Prerequisites on track';
  else statusLine = `${s.remaining} prerequisite${s.remaining === 1 ? '' : 's'} to go`;

  // A moved course still shows the plan's suggestion; earlier is allowed when no Calendar rule stops it.
  const sug = node?.moved ? model.suggested(node.id) : null;
  const sugTerm = sug && sug.term !== s.term ? sug.term : null;
  const restrictions = [...split.levels.map((l) => l.text), ...split.restrictions.map((r) => r.text)];
  const hasReqs = !!split.prereq || split.antireqs.length > 0 || restrictions.length > 0;

  return (
    <aside className="side" aria-label={`Trace of ${heading}`}>
      <div className="side-section" style={{ gap: 6 }}>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <span className="chip">{chip}</span>
        <h2 className="display sel-code">{heading}</h2>
        {!slot && <p style={{ fontWeight: 500 }}>{course?.title ?? node?.title}</p>}
        {(s.term || statusLine || units !== null) && (
          <p className="side-meta">
            {s.term && <strong>{s.term}</strong>}
            {units !== null && <span className="drawer-units">{formatUnits(units)} units</span>}
            {node?.moved && <span className="tag">moved{sugTerm ? ` · suggested ${sugTerm}` : ''}</span>}
            {node?.moved && (
              <button type="button" className="link-btn" onClick={() => onMoveBack(node.id)}>
                Move back
              </button>
            )}
            {statusLine && <span className="status-line">{statusLine}</span>}
          </p>
        )}
      </div>

      {node?.choice && (
        <div className="side-section">
          <h3>One of</h3>
          <select
            className="side-select"
            aria-label="Choose which course to take"
            value={node.choice.chosen}
            onChange={(e) => onChoose(node.choice!.key, e.target.value)}
            title={node.choice.defaultReason ? `Default: ${node.choice.defaultCode}. ${node.choice.defaultReason}` : `Default: ${node.choice.defaultCode}`}
          >
            {node.choice.options.map((o) => (
              <option key={o} value={o}>
                {o}
                {node.choice!.from === 'plan' && alsoText(model.alsoFor(o, node.reqId)) ? ' ×2' : ''}
                {node.choice!.restricted?.includes(o) ? ' ⚠' : ''} · {catalog.courses[o]?.title ?? ''}
                {o === node.choice!.defaultCode ? ' (default)' : ''}
                {node.choice!.restricted?.includes(o) ? ' · restricted' : ''}
                {node.choice!.from === 'plan' && alsoText(model.alsoFor(o, node.reqId)) ? ` · ${alsoText(model.alsoFor(o, node.reqId))}` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {slot && (
        <div className="side-section">
          <h3>Options · {openOptions(slot, undefined, onPath).length}</h3>
          {slot.rule && slot.rule !== heading && <p className="kv">{slot.rule}</p>}
          {slot.options.length > 0 && (
            <div className="pill-list">
              {openOptions(slot, undefined, onPath).map((o) => (
                <button
                  key={o}
                  type="button"
                  className="pill"
                  title={[catalog.courses[o]?.title, alsoText(model.alsoFor(o, slot.reqId))].filter(Boolean).join(' · ')}
                  onClick={() => onChoose(s.id, o)}
                >
                  {o}
                  {model.alsoFor(o, slot.reqId).length > 0 && <span className="also-badge inline">×2</span>}
                </button>
              ))}
            </div>
          )}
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
                  {o}
                  {alsoText(model.alsoFor(o, node.fills!.reqId)) ? ' ×2' : ''} · {catalog.courses[o]?.title ?? ''}
                  {alsoText(model.alsoFor(o, node.fills!.reqId)) ? ` · ${alsoText(model.alsoFor(o, node.fills!.reqId))}` : ''}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => onChoose(node.fills!.slotId, '')}>
              Clear
            </button>
          </div>
        </div>
      )}

      {node?.restrictedNote && <div className="warn-box">Restricted: {node.restrictedNote.join('; ')}. Ask a CS advisor.</div>}
      {node &&
        model
          .warnings(node.id)
          .filter((w) => w.startsWith('Same term'))
          .map((w) => (
            <div key={w} className="warn-box">
              {w} ({node.term}). Needs consent to take together.
            </div>
          ))}

      {node && model.overlaps(node.id).length > 0 && (
        <div className="side-section" title="The Calendar may not let one course count twice; check with an advisor.">
          <h3>Also counts toward</h3>
          <div className="pill-list">
            {model.overlaps(node.id).map((a) => (
              <span key={a.label} className="pill also" title={a.detail.join('\n')}>
                {a.label}
              </span>
            ))}
          </div>
          <p className="kv muted">Counted once here; ask an advisor if it can count twice.</p>
        </div>
      )}

      {!slot && course && (
        <>
          {s.chain.length > 0 && (
            <div className="side-section">
              <h3 className="anc">Take first · {s.chain.length}</h3>
              {s.chain.map((c) => (
                <button key={c.id} type="button" className="chain-step" onClick={() => onSelect(c.id)}>
                  <span className="t">{c.term}</span>
                  <span className="c">{c.code}</span>
                  <span className="n">{c.title}</span>
                  {c.status === 'now' && <span className="badge now">now</span>}
                  {c.status === 'done' && <span className="badge done">done</span>}
                  {!c.onPath && <span className="badge">added</span>}
                </button>
              ))}
            </div>
          )}

          {(s.unlocks.length > 0 || s.opensElectives.length > 0) && (
            <div className="side-section">
              <h3 className="desc">Leads to · {s.unlocks.length + Math.min(s.opensElectives.length, 24)}</h3>
              <div className="pill-list">
                {s.unlocks.map((u) => (
                  <button key={u.id} type="button" className="pill desc" onClick={() => onSelect(u.id)}>
                    {u.code}
                  </button>
                ))}
                {s.opensElectives.slice(0, 24).map((c) => (
                  <button key={c} type="button" className="pill" title="Elective option" onClick={() => onSelect(c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {coreqs.length > 0 && (
            <div className="side-section">
              <h3>Corequisites · {coreqs.length}</h3>
              {coreqs.map((g) => (
                <div key={g.codes.join('|')} className="coreq-group">
                  {g.codes.length > 1 && <p className="kv">One of:</p>}
                  {g.from === 'reverse' && <p className="kv">Taken with:</p>}
                  {g.codes.map((c) => {
                    const n = model.graph.nodes.get(c);
                    return (
                      <button key={c} type="button" className="chain-step coreq" onClick={() => onSelect(c)}>
                        <span className="t">{n?.term ?? '—'}</span>
                        <span className="c">{c}</span>
                        <span className="n">{catalog.courses[c]?.title ?? ''}</span>
                        {!n && <span className="badge">not on plan</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {(hasReqs || !course.fullyParsed) && (
            <div className="side-section">
              <h3>Requisites</h3>
              {split.prereq && (
                <p className="kv">
                  <strong>Prereq:</strong> {describe(split.prereq, { grades: false })}
                </p>
              )}
              {split.antireqs.length > 0 && (
                <p className="kv">
                  <strong>Antireq:</strong> {split.antireqs.join(', ')}
                </p>
              )}
              {restrictions.length > 0 && (
                <p className="kv">
                  <strong>Restricted:</strong> {restrictions.join('; ')}
                </p>
              )}
              {!course.fullyParsed && <div className="warn-box">Partly unread; see Calendar text.</div>}
            </div>
          )}

          {(course.requisiteText || course.url) && (
            <details className="side-section">
              <summary>Calendar text</summary>
              {course.requisiteText && <pre className="raw">{course.requisiteText}</pre>}
              {course.url && (
                <a className="kv" href={course.url} target="_blank" rel="noreferrer">
                  Open in Calendar
                </a>
              )}
            </details>
          )}
        </>
      )}
    </aside>
  );
}
