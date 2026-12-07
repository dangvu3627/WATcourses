import { TERMS, type ReqNode, type Term } from '../lib/types';
import { describe, splitReq } from '../lib/reqTree';
import type { Model } from '../model';
import { catalog } from '../data';
import { openOptions } from './CourseCard';

interface Props {
  model: Model;
  current: Term;
  onSelect: (id: string) => void;
  onChoose: (key: string, code: string) => void;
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

export function SidePanel({ model, current, onSelect, onChoose }: Props) {
  const s = model.selection;
  const next = TERMS[TERMS.indexOf(current) + 1];

  if (!s) {
    return (
      <aside className="side" aria-label="Trace">
        <h2 className="display">Trace a course</h2>
        <p style={{ color: 'var(--ink-2)' }}>
          Click any course to see everything you must take before it, in term order, and what it opens up next.
        </p>
        <div className="stats">
          <div className="stat">
            <strong className="display">{model.counts.required}</strong>
            <span>on your path</span>
          </div>
          <div className="stat">
            <strong className="display">{model.counts.now}</strong>
            <span>taking now</span>
          </div>
          <div className="stat">
            <strong className="display">{model.counts.openNext}</strong>
            <span>open {next ? `in ${next}` : 'next term'}</span>
          </div>
        </div>
        <p style={{ fontSize: 12, color: 'var(--ink-3)' }}>
          Try CS 350{model.plan.specialization === 'digital-hardware' ? ' or ECE 423' : ''} to see a long chain, or a dashed slot to see your options.
        </p>
        {model.restrictedRequired.length > 0 && (
          <div className="warn-box">
            Your plan requires {model.restrictedRequired.map((n) => n.code).join(', ')}, but the Calendar restricts{' '}
            {model.restrictedRequired.length === 1 ? 'it' : 'them'} to other programs. They stay on your path; ask a CS advisor about
            enrolment.
          </div>
        )}
        {model.plan.notes && model.plan.notes.length > 0 && (
          <div className="side-section">
            <h3>Plan notes</h3>
            {model.plan.notes.map((n) => (
              <p key={n} className="kv">
                {n}
              </p>
            ))}
          </div>
        )}
        <div className="side-section">
          <h3>Sources</h3>
          {model.plan.sources.map((src) => (
            <a key={src.url} className="kv" href={src.url} target="_blank" rel="noreferrer">
              {src.title}
            </a>
          ))}
        </div>
      </aside>
    );
  }

  const node = s.node;
  const course = s.course;
  const split = splitReq(course?.req ?? null);
  const slot = node?.kind === 'slot' ? node.slot : undefined;
  const heading = slot ? node!.title : s.id;
  const chip = node ? (node.origin === 'prereq' ? 'Prerequisite of your plan' : node.fills ? `Your pick · ${node.fills.title}` : node.group) : 'Elective option';
  const onPath = (c: string) => model.graph.nodes.has(c);

  let statusLine = '';
  if (slot) statusLine = `Choose ${slot.count > 1 ? `${slot.count} courses` : 'a course'} for this requirement.`;
  else if (s.status === 'done') statusLine = 'Counted as done (an earlier term).';
  else if (s.status === 'now') statusLine = "You're taking this now.";
  else if (s.remaining === 0) statusLine = s.status === 'open' || !node ? `Open to you ${next ? `in ${next}` : 'next term'}.` : 'All prerequisites are on track.';
  else statusLine = `${s.remaining} more course${s.remaining === 1 ? '' : 's'} to finish before you can take this.`;

  const when = s.term
    ? `${node ? 'Suggested term' : 'Earliest term'}: ${s.term}${s.termComputed ? ' (computed from prerequisites)' : ''}`
    : '';

  return (
    <aside className="side" aria-label={`Trace of ${heading}`}>
      <div className="side-section" style={{ gap: 6 }}>
        <span className="chip">{chip}</span>
        <h2 className="display sel-code">{heading}</h2>
        {!slot && <p style={{ fontWeight: 500 }}>{course?.title ?? node?.title}</p>}
        {when && <p style={{ fontSize: 13, color: 'var(--ink-2)' }}>{when}</p>}
        <p className="status-line">{statusLine}</p>
        {!s.onPath && course && (
          <p style={{ fontSize: 12, color: 'var(--ink-3)' }}>Not on your path: the trace adds its prerequisites to your plan.</p>
        )}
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
              <p className="kv">Pick a course to put it on your path and graph, with its prerequisites.</p>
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

          <div className="side-section">
            <h3>Calendar requisite text</h3>
            <pre className="raw">{course.requisiteText || 'None listed.'}</pre>
            {course.url && (
              <a className="kv" href={course.url} target="_blank" rel="noreferrer">
                Open {course.code} in the Undergraduate Calendar
              </a>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
