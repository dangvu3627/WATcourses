import { TERMS, type ReqNode, type Term } from '../lib/types';
import { corequisites, describe, splitReq } from '../lib/reqTree';
import type { Model } from '../model';
import { catalog } from '../data';
import type { SlotInfo } from '../lib/graph';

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

function grades(node: ReqNode | null): string[] {
  if (!node) return [];
  switch (node.kind) {
    case 'course':
      return node.minGrade ? [`${node.code}: at least ${node.minGrade}%`] : [];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(grades);
    case 'coreq':
      return grades(node.req);
    default:
      return [];
  }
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

  let statusLine = '';
  if (slot) statusLine = `Choose ${slot.count > 1 ? `${slot.count} courses` : 'a course'} for this requirement.`;
  else if (s.status === 'done') statusLine = 'Counted as done (an earlier term).';
  else if (s.status === 'now') statusLine = "You're taking this now.";
  else if (s.remaining === 0) statusLine = s.status === 'open' || !node ? `Open to you ${next ? `in ${next}` : 'next term'}.` : 'All prerequisites are on track.';
  else statusLine = `${s.remaining} more course${s.remaining === 1 ? '' : 's'} to finish before you can take this.`;

  const when = s.term
    ? `${node?.moved ? 'Your term' : node ? 'Suggested term' : 'Earliest term'}: ${s.term}${node?.moved ? ' (moved)' : s.termComputed ? ' (computed from prerequisites)' : ''}`
    : '';
  // A moved course still shows the plan's suggestion; earlier than it is allowed when no Calendar
  // rule stops it (the move went through), so say so.
  const sug = node?.moved ? model.suggested(node.id) : null;
  const sugText =
    sug && sug.term !== s.term
      ? ` · Suggested: ${sug.term}${sug.yearLevel ? ` (${sug.yearLevel}-level course)` : ''}.${
          TERMS.indexOf(s.term!) < TERMS.indexOf(sug.term) ? ' Nothing in the Calendar stops you taking it earlier.' : ''
        }`
      : '';

  return (
    <aside className="side" aria-label={`Trace of ${heading}`}>
      <div className="side-section" style={{ gap: 6 }}>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <span className="chip">{chip}</span>
        <h2 className="display sel-code">{heading}</h2>
        {!slot && <p style={{ fontWeight: 500 }}>{course?.title ?? node?.title}</p>}
        {when && (
          <p style={{ fontSize: 13, color: 'var(--ink-2)' }}>
            {when}
            {sugText}
            {node?.moved && (
              <button type="button" className="link-btn" onClick={() => onMoveBack(node.id)}>
                Move back
              </button>
            )}
          </p>
        )}
        <p className="status-line">{statusLine}</p>
      </div>

      {node?.choice && (
        <div className="side-section">
          <h3>{node.choice.from === 'plan' ? 'Your plan accepts one of' : 'Prerequisite accepts one of'}</h3>
          <label className="kv">
            <select
              aria-label="Choose which course to take"
              value={node.choice.chosen}
              onChange={(e) => onChoose(node.choice!.key, e.target.value)}
              style={{ fontWeight: 700, padding: '6px 10px', borderRadius: 7, border: '1px solid #d9d9d4', minHeight: 36 }}
            >
              {node.choice.options.map((o) => (
                <option key={o} value={o}>
                  {o} · {catalog.courses[o]?.title ?? ''}
                </option>
              ))}
            </select>
          </label>
          <p className="kv">
            Default: {node.choice.defaultCode}
            {node.choice.defaultReason ? `. ${node.choice.defaultReason}` : ' (lowest catalog number).'}
          </p>
        </div>
      )}

      {slot && (
        <div className="side-section">
          <h3>Options for this slot · {openOptions(slot, undefined, onPath).length}</h3>
          <p className="kv">{slot.rule}</p>
          {slot.options.length ? (
            <>
              <div className="pill-list">
                {openOptions(slot, undefined, onPath).map((o) => (
                  <button
                    key={o}
                    type="button"
                    className="pill"
                    title={catalog.courses[o]?.title}
                    onClick={() => onChoose(s.id, o)}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="kv">Any course that meets the rule counts.</p>
          )}
        </div>
      )}

      {node?.fills && (
        <div className="side-section">
          <h3>Your pick for {node.fills.title}</h3>
          <p className="kv">{node.fills.rule}</p>
          <div className="pick-row">
            <select
              aria-label={`Change your pick for ${node.fills.title}`}
              value={node.code}
              onChange={(e) => onChoose(node.fills!.slotId, e.target.value)}
              style={{ fontWeight: 700, padding: '6px 10px', borderRadius: 7, border: '1px solid #d9d9d4', minHeight: 36 }}
            >
              {openOptions(node.fills, node.code, onPath).map((o) => (
                <option key={o} value={o}>
                  {o} · {catalog.courses[o]?.title ?? ''}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => onChoose(node.fills!.slotId, '')}>
              Clear pick
            </button>
          </div>
        </div>
      )}

      {node?.restrictedNote && (
        <div className="warn-box">
          The Calendar restricts this course: {node.restrictedNote.join('; ')}. Your plan requires it, so it stays on the path. Ask a
          CS advisor about enrolment.
        </div>
      )}

      {!slot && course && (
        <>
          <div className="side-section">
            <h3 className="anc">Full chain to get here · {s.chain.length}</h3>
            {s.chain.length === 0 && <p className="kv">No course prerequisites.</p>}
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

          <div className="side-section">
            <h3 className="desc">Leads to · {s.unlocks.length}</h3>
            {s.unlocks.length === 0 && <p className="kv">Nothing on your path requires this directly.</p>}
            <div className="pill-list">
              {s.unlocks.map((u) => (
                <button key={u.id} type="button" className="pill desc" onClick={() => onSelect(u.id)}>
                  {u.code}
                </button>
              ))}
            </div>
            {s.opensElectives.length > 0 && (
              <>
                <p className="kv">Also a prerequisite of these electives in your plan:</p>
                <div className="pill-list">
                  {s.opensElectives.slice(0, 24).map((c) => (
                    <button key={c} type="button" className="pill" onClick={() => onSelect(c)}>
                      {c}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {coreqs.length > 0 && (
            <div className="side-section">
              <h3>Corequisites · {coreqs.length}</h3>
              <p className="kv">Take in the same term or earlier.</p>
              {coreqs.map((g) => (
                <div key={g.codes.join('|')} className="coreq-group">
                  {g.codes.length > 1 && <p className="kv">One of:</p>}
                  {g.from === 'reverse' && <p className="kv">Taken with (it lists {course.code} as a corequisite):</p>}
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

          <div className="side-section">
            <h3>Requisites</h3>
            <p className="kv">
              <strong>Prerequisites:</strong> {split.prereq ? describe(split.prereq) : 'none'}
            </p>
            <p className="kv">
              <strong>Corequisites:</strong> {split.coreq.length ? split.coreq.map(describe).join('; ') : 'none'}
            </p>
            <p className="kv">
              <strong>Antirequisites:</strong> {split.antireqs.length ? split.antireqs.join(', ') : 'none'}
            </p>
            <p className="kv">
              <strong>Grade minimums:</strong> {grades(course.req).length ? grades(course.req).join('; ') : 'none'}
            </p>
            {(split.restrictions.length > 0 || split.levels.length > 0) && (
              <p className="kv">
                <strong>Restrictions:</strong> {[...split.levels.map((l) => l.text), ...split.restrictions.map((r) => r.text)].join('; ')}
              </p>
            )}
            {!course.fullyParsed && (
              <div className="warn-box">Part of this rule could not be read automatically; check the Calendar text below.</div>
            )}
          </div>

          <details className="side-section">
            <summary>Calendar requisite text</summary>
            <pre className="raw">{course.requisiteText || 'None listed.'}</pre>
            {course.url && (
              <a className="kv" href={course.url} target="_blank" rel="noreferrer">
                Open {course.code} in the Undergraduate Calendar
              </a>
            )}
          </details>
        </>
      )}
    </aside>
  );
}
