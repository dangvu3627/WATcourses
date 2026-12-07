import { useCallback } from 'react';
import { TERMS, type Term } from './lib/types';
import { catalog, programs, specializationsFor } from './data';
import { useUrlState, type View } from './urlState';
import { useModel } from './model';
import { PathView } from './components/PathView';
import { GraphView } from './components/GraphView';
import { ElectivesView } from './components/ElectivesView';
import { SidePanel } from './components/SidePanel';

const HINTS: Record<View, string> = {
  path: 'Suggested order, term by term',
  graph: 'Lines run from a prerequisite (left) to what it unlocks (right)',
  electives: 'Choose-from lists, kept off the main path',
};

export default function App() {
  const [state, update] = useUrlState();
  const model = useModel(state);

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

  const specs = specializationsFor(state.program);
  const tabs: { view: View; label: string }[] = [
    { view: 'path', label: `Degree path · ${model.counts.required} required` },
    { view: 'graph', label: 'Tree graph' },
    { view: 'electives', label: `Electives · ${model.electiveCount} open to you` },
  ];

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="5" cy="6" r="2.5" />
              <circle cx="19" cy="6" r="2.5" />
              <circle cx="12" cy="18" r="2.5" />
              <path d="M6.5 8l4.5 8M17.5 8L13 16" />
            </svg>
          </div>
          <div>
            <h1 className="display">UW Course Path</h1>
            <p>What to take, and in what order, for your plan</p>
          </div>
        </div>
        <p className="header-note">{model.plan.calendarYear} Undergraduate Calendar · not an official degree audit</p>
      </header>

      <section className="profile" aria-label="Your profile">
        <div className="field">
          <span className="field-label">Faculty</span>
          <span className="field-value">Mathematics</span>
        </div>
        <label className="field">
          <span className="field-label">Program</span>
          <select
            value={state.program}
            onChange={(e) => {
              const program = e.target.value;
              const ok = specializationsFor(program).some((s) => s.key === state.specialization);
              update({ program, specialization: ok ? state.specialization : 'none', sel: null });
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
          <select value={state.specialization} onChange={(e) => update({ specialization: e.target.value })}>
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
        <p className="hidden-note">{model.hiddenNote}</p>
      </section>

      <div className="tabs" role="tablist" aria-label="Views">
        {tabs.map((t) => (
          <button
            key={t.view}
            type="button"
            role="tab"
            className="tab"
            aria-selected={state.view === t.view}
            onClick={() => update({ view: t.view })}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="layout">
        <main className="board" role="tabpanel" aria-label={tabs.find((t) => t.view === state.view)!.label}>
          <div className="legend">
            <span className="legend-title">{HINTS[state.view]}</span>
            <span className="legend-item">
              <span className="swatch anc" />
              Take first
            </span>
            <span className="legend-item">
              <span className="swatch desc" />
              Unlocked by it
            </span>
            <span className="legend-item">
              <span className="swatch slot" />
              Choice slot
            </span>
            {state.view === 'graph' && (
              <span className="legend-item">
                <span className="swatch coreq" />
                Corequisite
              </span>
            )}
            {state.sel && (
              <button type="button" className="btn" onClick={() => update({ sel: null })}>
                Clear selection
              </button>
            )}
          </div>
          {state.view === 'path' && <PathView model={model} current={state.term} onSelect={select} onChoose={choose} />}
          {state.view === 'graph' && <GraphView model={model} current={state.term} onSelect={select} />}
          {state.view === 'electives' && <ElectivesView model={model} onSelect={select} />}
        </main>
        <SidePanel model={model} current={state.term} onSelect={select} onChoose={choose} />
      </div>

      <p className="footer">
        Requirements from the {model.plan.calendarYear} Undergraduate Calendar and the Cheriton School of Computer Science checklists;
        term placement from the CS school&apos;s suggested course sequences. Course data: {catalog.sourceDetail}. This is a planning
        view, not a degree audit: the Undergraduate Calendar and CS advisors decide graduation.
      </p>
    </div>
  );
}
