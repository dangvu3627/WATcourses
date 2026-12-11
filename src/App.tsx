import { useCallback, useEffect, useState } from 'react';
import { TERMS, type Term } from './lib/types';
import { catalog, programs, specializationsFor } from './data';
import { checkMoves, resolvePlan, termLoad, TERM_LIMIT } from './lib/graph';

type Notice = { text: string; kind: 'error' | 'info' };
import { useUrlState } from './urlState';
import { useModel } from './model';
import { GraphView } from './components/GraphView';
import { SidePanel } from './components/SidePanel';

export default function App() {
  const [state, update] = useUrlState();
  const model = useModel(state);
  // Bumped by Reset, so the graph lays itself out afresh instead of keeping rows.
  const [resetKey, setResetKey] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const close = useCallback(() => update({ sel: null }), [update]);
  const select = useCallback((id: string) => update({ sel: state.sel === id ? null : id }), [state.sel, update]);

  const choose = useCallback(
    (key: string, code: string) => {
      const choices = { ...state.choices };
      if (code) choices[key] = code;
      else delete choices[key];
      // Keep the selection on the same requirement after a switch: a "one of" moves to the new
      // course; a slot moves to its pick, or back to the open slot when the pick is cleared.
      const selNode = state.sel ? model.graph.nodes.get(state.sel) : undefined;
      const sameReq = selNode && (selNode.choice?.key === key || selNode.fills?.slotId === key || selNode.id === key);
      update({ choices, sel: sameReq ? code || key : state.sel });
    },
    [state.choices, state.sel, model.graph, update],
  );

  /** Drag-and-drop: move a course to a term, or swap two courses. Refused moves explain why. */
  const move = useCallback(
    (id: string, term: Term, swapWith?: string) => {
      const after = { ...state.moves, [id]: term };
      if (swapWith) after[swapWith] = model.graph.nodes.get(id)!.term;
      const problems = checkMoves(model.plan, catalog, state.choices, state.moves, after);
      if (problems.length) {
        setNotice({ text: problems[0], kind: 'error' });
        return;
      }
      // Allowed but earlier than the plan suggests: say so, without calling it a problem.
      const early = Object.entries(after).find(([c, t]) => {
        if (state.moves[c] === t) return false;
        const sug = model.suggested(c);
        return sug && TERMS.indexOf(t) < TERMS.indexOf(sug.term);
      });
      // Allowed past the usual load: a light note, the header count turns red.
      const before = termLoad(model.graph);
      const loads = termLoad(resolvePlan(model.plan, catalog, state.choices, { terms: after }));
      const heavy = TERMS.find((t) => loads[t] > TERM_LIMIT && loads[t] > before[t]);
      const heavyText = heavy ? `${heavy} now has ${loads[heavy]} courses (usual load is ${TERM_LIMIT}).` : '';
      if (early) {
        const [c, t] = early;
        const sug = model.suggested(c)!;
        const name = model.graph.nodes.get(c)?.code ?? model.graph.nodes.get(c)?.title ?? c;
        setNotice({
          kind: 'info',
          text: `${name} moved to ${t}. Suggested: ${sug.term}${sug.yearLevel ? ` (${sug.yearLevel}-level course)` : ''}, but nothing in the Calendar stops you taking it earlier.${heavyText ? ` ${heavyText}` : ''}`,
        });
      } else if (heavyText) {
        setNotice({ kind: 'info', text: heavyText });
      } else setNotice(null);
      update({ moves: after });
    },
    [state.moves, state.choices, model, update],
  );

  const moveBack = useCallback(
    (id: string) => {
      const after = { ...state.moves };
      delete after[id];
      const problems = checkMoves(model.plan, catalog, state.choices, state.moves, after);
      if (problems.length) setNotice({ text: problems[0], kind: 'error' });
      else update({ moves: after });
    },
    [state.moves, state.choices, model.plan, update],
  );

  const specs = specializationsFor(state.program);
  // Everything the user changed: moved courses plus course picks (slots and "one of" choices).
  const changes = Object.keys(state.moves).length + Object.keys(state.choices).length;

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="display brand-name">
          <span className="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="5" cy="6" r="2.5" />
              <circle cx="19" cy="6" r="2.5" />
              <circle cx="12" cy="18" r="2.5" />
              <path d="M6.5 8l4.5 8M17.5 8L13 16" />
            </svg>
          </span>
          UW Course Path
        </h1>
        <label className="field">
          <span className="field-label">Program</span>
          <select
            value={state.program}
            onChange={(e) => {
              const program = e.target.value;
              const ok = specializationsFor(program).some((s) => s.key === state.specialization);
              update({ program, specialization: ok ? state.specialization : 'none', sel: null, moves: {} });
            }}
          >
            {programs.map((p) => (
              <option key={p.key} value={p.key}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Specialization</span>
          <select value={state.specialization} onChange={(e) => update({ specialization: e.target.value, sel: null, moves: {} })}>
            {specs.map((s) => (
              <option key={s.key} value={s.key}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Current term</span>
          <select value={state.term} onChange={(e) => update({ term: e.target.value as Term })}>
            {TERMS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {changes > 0 && (
          <button
            type="button"
            className="btn"
            title="Clear your course picks and move every course back to its suggested term"
            onClick={() => {
              setResetKey((k) => k + 1);
              update({ moves: {}, choices: {}, sel: null });
            }}
          >
            Reset {changes} change{changes === 1 ? '' : 's'}
          </button>
        )}
      </header>

      <main className="stage">
        <GraphView
          model={model}
          current={state.term}
          resetKey={resetKey}
          onSelect={select}
          onMove={move}
          onClose={close}
        />
        {notice && (
          <div className={`toast ${notice.kind}`} role="status">
            {notice.text}
            <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
              ×
            </button>
          </div>
        )}
        <SidePanel
          model={model}
          current={state.term}
          onSelect={select}
          onChoose={choose}
          onClose={close}
          onMoveBack={moveBack}
        />
      </main>
    </div>
  );
}
